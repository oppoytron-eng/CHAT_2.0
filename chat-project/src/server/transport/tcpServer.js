const net = require('net');
const debug = require('debug')('chat:server:tcp');
const { MSG_TYPES, DELIMITER } = require('../../shared/constants');
const { buildMessage } = require('../../shared/messageBuilder');
const { CryptoSession } = require('../../shared/cryptoService');
const chatService = require('../core/chatService');
const groupService = require('../core/groupService');
const authService = require('../core/authService');

function startTcpServer(host, port) {
  const server = net.createServer((socket) => {
    let buffer = '';
    let clientName = null;
    const cryptoSession = new CryptoSession();

    const sendFn = (plainJsonWithDelim) => {
      if (cryptoSession.isReady()) {
        const { iv, data } = cryptoSession.encrypt(plainJsonWithDelim.trim());
        socket.write(buildMessage(MSG_TYPES.ENCRYPTED, { iv, data }));
      } else {
        socket.write(plainJsonWithDelim);
      }
    };

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let boundary = buffer.indexOf(DELIMITER);
      while (boundary !== -1) {
        const rawMsg = buffer.slice(0, boundary).trim();
        buffer = buffer.slice(boundary + 1);
        if (rawMsg) handleRawFrame(rawMsg);
        boundary = buffer.indexOf(DELIMITER);
      }
    });

    function handleRawFrame(rawMsg) {
      let frame;
      try {
        frame = JSON.parse(rawMsg);
      } catch {
        return sendFn(buildMessage(MSG_TYPES.ERROR, { message: 'Format JSON invalide' }));
      }

      if (frame.type === MSG_TYPES.KEY_EXCHANGE) {
        try {
          cryptoSession.computeSecret(frame.publicKey);
          socket.write(buildMessage(MSG_TYPES.KEY_EXCHANGE, { publicKey: cryptoSession.getPublicKeyHex() }));
        } catch {
          socket.write(buildMessage(MSG_TYPES.ERROR, { message: 'Échec échange ECDH' }));
        }
        return;
      }

      if (frame.type === MSG_TYPES.ENCRYPTED) {
        if (!cryptoSession.isReady()) return socket.write(buildMessage(MSG_TYPES.ERROR, { message: 'Clé ECDH non négociée' }));
        try {
          const decryptedJson = cryptoSession.decrypt(frame.iv, frame.data);
          return handleMessage(JSON.parse(decryptedJson));
        } catch {
          return sendFn(buildMessage(MSG_TYPES.ERROR, { message: 'Échec déchiffrement AES' }));
        }
      }

      handleMessage(frame);
    }

    async function handleMessage(msg) {
      if (msg.type === MSG_TYPES.CLIENT_HELLO) {
        return sendFn(buildMessage(MSG_TYPES.SERVER_HELLO, { status: 'ok', message: 'Connecté. Utilisez register;user;pass ou login;user;pass' }));
      }

      if (msg.type === MSG_TYPES.REGISTER) {
        const res = await authService.register(msg.username, msg.password);
        if (!res.ok) return sendFn(buildMessage(MSG_TYPES.ERROR, { message: res.error }));
        return sendFn(buildMessage(MSG_TYPES.AUTH_OK, { action: 'register', message: `Compte '${msg.username}' créé. Connectez-vous avec login;${msg.username};pass` }));
      }

      if (msg.type === MSG_TYPES.LOGIN) {
        const res = await authService.login(msg.username, msg.password);
        if (!res.ok) return sendFn(buildMessage(MSG_TYPES.ERROR, { message: res.error }));
        const reg = chatService.registerClient(msg.username, sendFn);
        if (!reg.ok) return sendFn(buildMessage(MSG_TYPES.ERROR, { message: reg.error }));
        clientName = msg.username;
        return sendFn(buildMessage(MSG_TYPES.AUTH_OK, { action: 'login', username: clientName, message: `Bienvenue ${clientName} !` }));
      }

      if (!clientName) {
        return sendFn(buildMessage(MSG_TYPES.ERROR, { message: 'Accès refusé : authentification requise (login;user;pass)' }));
      }

      switch (msg.type) {
        case MSG_TYPES.SEND: await chatService.sendPrivate(clientName, msg.to, msg.message); break;
        case MSG_TYPES.HISTORY: await chatService.getPrivateHistory(clientName, msg.withUser); break;
        case MSG_TYPES.BROADCAST: chatService.broadcastMessage(clientName, msg.message); break;
        case MSG_TYPES.LIST: chatService.listClients(clientName); break;
        case MSG_TYPES.QUIT: socket.end(); break;
        case MSG_TYPES.GROUP_CREATE: await groupService.createGroup(clientName, msg.group, msg.visibility); break;
        case MSG_TYPES.GROUP_JOIN: await groupService.joinGroup(clientName, msg.group); break;
        case MSG_TYPES.GROUP_LIST: await groupService.listGroups(clientName); break;
        case MSG_TYPES.GROUP_MEMBERS: await groupService.listMembers(clientName, msg.group); break;
        case MSG_TYPES.GROUP_BROADCAST: await groupService.broadcastGroup(clientName, msg.group, msg.message); break;
        case MSG_TYPES.GROUP_MESSAGES: await groupService.getMessages(clientName, msg.group); break;
        case MSG_TYPES.GROUP_LEAVE: await groupService.leaveGroup(clientName, msg.group); break;
        case MSG_TYPES.GROUP_INVITE: await groupService.inviteUser(clientName, msg.group, msg.target); break;
        case MSG_TYPES.INVITATIONS: await groupService.listInvitations(clientName); break;
        case MSG_TYPES.INVITE_ACCEPT: await groupService.respondInvitation(clientName, msg.group, true); break;
        case MSG_TYPES.INVITE_DECLINE: await groupService.respondInvitation(clientName, msg.group, false); break;
        case MSG_TYPES.GROUP_KICK: await groupService.moderate('kick', clientName, msg.group, msg.target); break;
        case MSG_TYPES.GROUP_BAN: await groupService.moderate('ban', clientName, msg.group, msg.target); break;
        case MSG_TYPES.GROUP_UNBAN: await groupService.moderate('unban', clientName, msg.group, msg.target); break;
        case MSG_TYPES.GROUP_STATES: await groupService.getStates(clientName, msg.group); break;
        case MSG_TYPES.SESSION_SAVE: await groupService.saveSession(clientName, msg.sessionName); break;
        case MSG_TYPES.SESSION_DELETE: await groupService.deleteSession(clientName, msg.sessionName); break;
        case MSG_TYPES.SESSION_DOWNLOAD: await groupService.downloadSession(clientName, msg.sessionName); break;
        default: sendFn(buildMessage(MSG_TYPES.ERROR, { message: `Type inconnu: ${msg.type}` }));
      }
    }

    socket.on('close', () => {
      if (clientName) chatService.removeClient(clientName);
    });
    socket.on('error', (err) => debug('Erreur socket: %s', err.message));
  });

  server.listen(port, host, () => debug('Serveur TCP + SQLite prêt sur %s:%d', host, port));
}

module.exports = { startTcpServer };
