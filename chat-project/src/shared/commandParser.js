const { MSG_TYPES } = require('./constants');

function parseCommand(input, sender) {
  const parts = input.trim().split(';');
  const cmd = parts[0].toLowerCase();
  const arg1 = parts[1] ? parts[1].trim() : '';
  const arg2 = parts.slice(2).join(';').trim();

  switch (cmd) {
    case 'register':
      if (!arg1 || !arg2) return { error: 'Usage: register;utilisateur;motdepasse' };
      return { type: MSG_TYPES.REGISTER, username: arg1, password: arg2 };
    case 'login':
      if (!arg1 || !arg2) return { error: 'Usage: login;utilisateur;motdepasse' };
      return { type: MSG_TYPES.LOGIN, username: arg1, password: arg2 };
    case 's':
      if (!arg1 || !arg2) return { error: 'Usage: s;destinataire;message' };
      return { type: MSG_TYPES.SEND, sender, to: arg1, message: arg2 };
    case 'history':
      if (!arg1) return { error: 'Usage: history;utilisateur' };
      return { type: MSG_TYPES.HISTORY, sender, withUser: arg1 };
    case 'b':
      if (!arg1) return { error: 'Usage: b;message' };
      return { type: MSG_TYPES.BROADCAST, sender, message: parts.slice(1).join(';') };
    case 'ls': return { type: MSG_TYPES.LIST, sender };
    case 'q': return { type: MSG_TYPES.QUIT, sender };
    case 'cg':
      if (!arg1) return { error: 'Usage: cg;nom_groupe[;private]' };
      return { type: MSG_TYPES.GROUP_CREATE, sender, group: arg1, visibility: arg2 || 'public' };
    case 'j':
      if (!arg1) return { error: 'Usage: j;nom_groupe' };
      return { type: MSG_TYPES.GROUP_JOIN, sender, group: arg1 };
    case 'groups': return { type: MSG_TYPES.GROUP_LIST, sender };
    case 'members':
      if (!arg1) return { error: 'Usage: members;nom_groupe' };
      return { type: MSG_TYPES.GROUP_MEMBERS, sender, group: arg1 };
    case 'bg':
      if (!arg1 || !arg2) return { error: 'Usage: bg;nom_groupe;message' };
      return { type: MSG_TYPES.GROUP_BROADCAST, sender, group: arg1, message: arg2 };
    case 'messages':
      if (!arg1) return { error: 'Usage: messages;nom_groupe' };
      return { type: MSG_TYPES.GROUP_MESSAGES, sender, group: arg1 };
    case 'leave':
      if (!arg1) return { error: 'Usage: leave;nom_groupe' };
      return { type: MSG_TYPES.GROUP_LEAVE, sender, group: arg1 };
    case 'invite':
      if (!arg1 || !arg2) return { error: 'Usage: invite;nom_groupe;utilisateur' };
      return { type: MSG_TYPES.GROUP_INVITE, sender, group: arg1, target: arg2 };
    case 'invitations': return { type: MSG_TYPES.INVITATIONS, sender };
    case 'accept':
      if (!arg1) return { error: 'Usage: accept;nom_groupe' };
      return { type: MSG_TYPES.INVITE_ACCEPT, sender, group: arg1 };
    case 'decline':
      if (!arg1) return { error: 'Usage: decline;nom_groupe' };
      return { type: MSG_TYPES.INVITE_DECLINE, sender, group: arg1 };
    case 'kick':
      if (!arg1 || !arg2) return { error: 'Usage: kick;nom_groupe;utilisateur' };
      return { type: MSG_TYPES.GROUP_KICK, sender, group: arg1, target: arg2 };
    case 'ban':
      if (!arg1 || !arg2) return { error: 'Usage: ban;nom_groupe;utilisateur' };
      return { type: MSG_TYPES.GROUP_BAN, sender, group: arg1, target: arg2 };
    case 'unban':
      if (!arg1 || !arg2) return { error: 'Usage: unban;nom_groupe;utilisateur' };
      return { type: MSG_TYPES.GROUP_UNBAN, sender, group: arg1, target: arg2 };
    case 'states':
      if (!arg1) return { error: 'Usage: states;nom_groupe' };
      return { type: MSG_TYPES.GROUP_STATES, sender, group: arg1 };
    case 'session-save':
      if (!arg1) return { error: 'Usage: session-save;nom_session' };
      return { type: MSG_TYPES.SESSION_SAVE, sender, sessionName: arg1 };
    case 'session-delete':
      if (!arg1) return { error: 'Usage: session-delete;nom_session' };
      return { type: MSG_TYPES.SESSION_DELETE, sender, sessionName: arg1 };
    case 'session-download':
      if (!arg1) return { error: 'Usage: session-download;nom_session' };
      return { type: MSG_TYPES.SESSION_DOWNLOAD, sender, sessionName: arg1 };
    default:
      return { error: 'Commande inconnue.' };
  }
}

module.exports = { parseCommand };
