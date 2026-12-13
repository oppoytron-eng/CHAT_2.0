const http = require('http');
const { Server } = require('socket.io');
const debug = require('debug')('chat:server:ws');
const { MSG_TYPES } = require('../../shared/constants');
const { buildMessage } = require('../../shared/messageBuilder');
const chatService = require('../core/chatService');
const groupService = require('../core/groupService');
const authService = require('../core/authService');

function startWsServer(host, wsPort) {
  const httpServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'chat-ws-server' }));
  });

  const io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
  });

  io.on('connection', (socket) => {
    let clientName = null;
    const sendFn = (plainJsonWithDelim) => {
      const obj = JSON.parse(plainJsonWithDelim.trim());
      socket.emit('chat-event', obj);
    };

    socket.emit('chat-event', {
      type: MSG_TYPES.SERVER_HELLO,
      status: 'ok',
      message: 'Connecté en WebSocket (Socket.IO). Utilisez register;user;pass ou login;user;pass'
    });

    socket.on('chat-command', async (msg) => {
      if (!msg || !msg.type) {
        return sendFn(buildMessage(MSG_TYPES.ERROR, { message: 'Commande invalide' }));
      }

      if (msg.type === MSG_TYPES.REGISTER) {
        const res = await authService.register(msg.username, msg.password);
        if (!res.ok) return sendFn(buildMessage(MSG_TYPES.ERROR, { message: res.error }));
        chatService.registerClient(msg.username, sendFn);
        clientName = msg.username;
        chatService.broadcastSystem(MSG_TYPES.SERVER_NOTIFY_JOIN, { username: clientName, message: `${clientName} a rejoint le chat` }, clientName);
        return sendFn(buildMessage(MSG_TYPES.AUTH_OK, {
          action: 'register',
          username: clientName,
          message: `Compte '${clientName}' créé et connecté !`
        }));
      }

      if (msg.type === MSG_TYPES.LOGIN) {
        const res = await authService.login(msg.username, msg.password);
        if (!res.ok) return sendFn(buildMessage(MSG_TYPES.ERROR, { message: res.error }));
        chatService.registerClient(msg.username, sendFn);
        clientName = msg.username;
        debug('Client WS authentifié: %s', clientName);
        chatService.broadcastSystem(MSG_TYPES.SERVER_NOTIFY_JOIN, { username: clientName, message: `${clientName} est en ligne` }, clientName);
        return sendFn(buildMessage(MSG_TYPES.AUTH_OK, {
          action: 'login',
          username: clientName,
          message: `Bienvenue ${clientName} (WebSocket) !`
        }));
      }

      if (!clientName) {
        return sendFn(buildMessage(MSG_TYPES.ERROR, { message: 'Accès refusé : authentification requise' }));
      }

      switch (msg.type) {
        case MSG_TYPES.SEND: await chatService.sendPrivate(clientName, msg.to, msg.message); break;
        case MSG_TYPES.HISTORY: await chatService.getPrivateHistory(clientName, msg.withUser); break;
        case MSG_TYPES.BROADCAST: chatService.broadcastMessage(clientName, msg.message); break;
        case MSG_TYPES.LIST: chatService.listClients(clientName); break;
        case MSG_TYPES.QUIT: socket.disconnect(true); break;
        case MSG_TYPES.GROUP_CREATE: await groupService.createGroup(clientName, msg.group, msg.visibility); break;
        case MSG_TYPES.GROUP_JOIN: await groupService.joinGroup(clientName, msg.group); break;
        case MSG_TYPES.GROUP_LIST: await groupService.listGroups(clientName); break;
        case MSG_TYPES.GROUP_MEMBERS: await groupService.listMembers(clientName, msg.group); break;
        case MSG_TYPES.GROUP_BROADCAST: await groupService.broadcastGroup(clientName, msg.group, msg.message); break;
        case MSG_TYPES.GROUP_MESSAGES: await groupService.getMessages(clientName, msg.group); break;
        case MSG_TYPES.GROUP_LEAVE: await groupService.leaveGroup(clientName, msg.group); break;
        case MSG_TYPES.GROUP_INVITE:
          await groupService.inviteUser(clientName, msg.group, msg.target);
          await groupService.listInvitations(msg.target);
          break;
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
    });

    socket.on('disconnect', () => {
      if (clientName) {
        debug('Client WS déconnecté: %s', clientName);
        chatService.removeClient(clientName);
        chatService.broadcastSystem(MSG_TYPES.SERVER_NOTIFY_LEAVE, { username: clientName, message: `${clientName} s'est déconnecté` }, clientName);
      }
    });
  });

  httpServer.listen(wsPort, host, () => debug('Serveur WebSocket (Socket.IO) prêt sur http://%s:%d', host, wsPort));
}

module.exports = { startWsServer };
