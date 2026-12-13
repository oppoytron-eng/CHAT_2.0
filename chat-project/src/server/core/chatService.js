const { MSG_TYPES } = require('../../shared/constants');
const { buildMessage } = require('../../shared/messageBuilder');
const { dbAsync } = require('../db/database');

class ChatService {
  constructor() {
    this.clients = new Map(); // nom -> sendFn
  }

  registerClient(name, sendFn) {
    if (!name || this.clients.has(name)) {
      return { ok: false, error: 'Utilisateur déjà connecté' };
    }
    this.clients.set(name, sendFn);
    this.broadcastSystem(MSG_TYPES.NOTIFY_JOIN, { user: name, message: `${name} a rejoint le chat` }, name);
    return { ok: true };
  }

  removeClient(name) {
    if (name && this.clients.has(name)) {
      this.clients.delete(name);
      this.broadcastSystem(MSG_TYPES.NOTIFY_LEAVE, { user: name, message: `${name} a quitté le chat` });
    }
  }

  async sendPrivate(sender, to, message) {
    const targetUser = await dbAsync.get('SELECT username FROM users WHERE username = ?', [to]);
    const senderSend = this.clients.get(sender);
    if (!targetUser) {
      if (senderSend) senderSend(buildMessage(MSG_TYPES.ERROR, { message: `Utilisateur '${to}' inexistant` }));
      return;
    }
    await dbAsync.run('INSERT INTO messages (sender, target, content, is_group) VALUES (?, ?, ?, 0)', [sender, to, message]);
    const targetSend = this.clients.get(to);
    if (targetSend) {
      targetSend(buildMessage(MSG_TYPES.SEND, { sender, to, message }));
    } else if (senderSend) {
      senderSend(buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: 'MP', message: `Message sauvegardé pour ${to} (hors-ligne)` }));
    }
  }

  async getPrivateHistory(user, otherUser) {
    const senderSend = this.clients.get(user);
    if (!senderSend) return;
    const rows = await dbAsync.all(
      `SELECT sender, target, content AS message, created_at AS time FROM messages
       WHERE is_group = 0 AND ((sender = ? AND target = ?) OR (sender = ? AND target = ?))
       ORDER BY id ASC`,
      [user, otherUser, otherUser, user]
    );
    senderSend(buildMessage(MSG_TYPES.HISTORY_RES, { withUser: otherUser, messages: rows }));
  }

  async broadcastMessage(sender, message) {
    await dbAsync.run("INSERT INTO messages (sender, target, content, is_group) VALUES (?, ?, ?, 1)", [sender, "Global", message]);
    const payload = buildMessage(MSG_TYPES.BROADCAST, { sender, message });
    for (const [name, sendFn] of this.clients.entries()) {
      if (name !== sender) sendFn(payload);
    }
  }

  broadcastSystem(type, data, excludeName = null) {
    const payload = buildMessage(type, data);
    for (const [name, sendFn] of this.clients.entries()) {
      if (name !== excludeName) sendFn(payload);
    }
  }

  listClients(sender) {
    const senderSend = this.clients.get(sender);
    if (senderSend) {
      senderSend(buildMessage(MSG_TYPES.LIST_RESPONSE, { users: Array.from(this.clients.keys()) }));
    }
  }
}

module.exports = new ChatService();
