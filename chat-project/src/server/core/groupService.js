const { MSG_TYPES } = require('../../shared/constants');
const { buildMessage } = require('../../shared/messageBuilder');
const { dbAsync } = require('../db/database');
const chatService = require('./chatService');

class GroupService {
  sendToUser(username, payload) {
    const fn = chatService.clients.get(username);
    if (fn) fn(payload);
  }

  async notifyGroup(groupName, message, excludeUser = null) {
    const members = await dbAsync.all('SELECT username FROM group_members WHERE group_name = ?', [groupName]);
    const payload = buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: groupName, message });
    for (const row of members) {
      if (row.username !== excludeUser) this.sendToUser(row.username, payload);
    }
  }

  async logEvent(groupName, text) {
    await dbAsync.run('INSERT INTO group_events (group_name, event_text) VALUES (?, ?)', [groupName, text]);
  }

  async createGroup(creator, groupName, visibility = 'public') {
    const existing = await dbAsync.get('SELECT name FROM groups WHERE name = ?', [groupName]);
    if (existing) {
      return this.sendToUser(creator, buildMessage(MSG_TYPES.ERROR, { message: `Le groupe '${groupName}' existe déjà` }));
    }
    const isPrivate = visibility === 'private' ? 1 : 0;
    await dbAsync.run('INSERT INTO groups (name, creator, is_private) VALUES (?, ?, ?)', [groupName, creator, isPrivate]);
    await dbAsync.run('INSERT INTO group_members (group_name, username) VALUES (?, ?)', [groupName, creator]);
    await this.logEvent(groupName, `Groupe (${isPrivate ? 'privé' : 'public'}) créé par ${creator}`);
    this.sendToUser(creator, buildMessage(MSG_TYPES.GROUP_NOTIFY, {
      group: groupName,
      message: `Groupe '${groupName}' (${isPrivate ? 'privé' : 'public'}) créé`
    }));
  }

  async joinGroup(user, groupName) {
    const group = await dbAsync.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!group) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Groupe '${groupName}' introuvable` }));
    const banned = await dbAsync.get('SELECT 1 FROM group_bans WHERE group_name = ? AND username = ?', [groupName, user]);
    if (banned) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Banni de '${groupName}'` }));
    const member = await dbAsync.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, user]);
    if (member) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Déjà membre de '${groupName}'` }));

    if (group.is_private === 1) {
      const invite = await dbAsync.get(
        "SELECT id FROM group_invitations WHERE group_name = ? AND invitee = ? AND status = 'pending'",
        [groupName, user]
      );
      if (!invite) {
        return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Groupe privé : invitation requise pour '${groupName}'` }));
      }
      await dbAsync.run("UPDATE group_invitations SET status = 'accepted' WHERE id = ?", [invite.id]);
    }

    await dbAsync.run('INSERT INTO group_members (group_name, username) VALUES (?, ?)', [groupName, user]);
    await this.logEvent(groupName, `${user} a rejoint le groupe`);
    this.sendToUser(user, buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: groupName, message: `Vous avez rejoint '${groupName}'` }));
    await this.notifyGroup(groupName, `${user} a rejoint le groupe`, user);
  }

  async listGroups(user) {
    const rows = await dbAsync.all(
      `SELECT g.name, g.is_private, g.creator FROM groups g
       WHERE g.is_private = 0 OR EXISTS (
         SELECT 1 FROM group_members gm WHERE gm.group_name = g.name AND gm.username = ?
       )`,
      [user]
    );
    const formatted = rows.map(r => `${r.name}${r.is_private ? ' [privé]' : ''}`);
    this.sendToUser(user, buildMessage(MSG_TYPES.GROUP_LIST_RES, { groups: formatted, rawGroups: rows }));
  }

  async listMembers(user, groupName) {
    const group = await dbAsync.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!group) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Groupe '${groupName}' introuvable` }));
    const rows = await dbAsync.all('SELECT username FROM group_members WHERE group_name = ?', [groupName]);
    this.sendToUser(user, buildMessage(MSG_TYPES.GROUP_MEMBERS_RES, { group: groupName, members: rows.map(r => r.username) }));
  }

  async broadcastGroup(sender, groupName, message) {
    const group = await dbAsync.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!group) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: `Groupe '${groupName}' introuvable` }));
    const member = await dbAsync.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, sender]);
    if (!member) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: `Non membre de '${groupName}'` }));

    await dbAsync.run('INSERT INTO messages (sender, target, content, is_group) VALUES (?, ?, ?, 1)', [sender, groupName, message]);
    const members = await dbAsync.all('SELECT username FROM group_members WHERE group_name = ?', [groupName]);
    const payload = buildMessage(MSG_TYPES.GROUP_BROADCAST, { group: groupName, sender, message });
    for (const row of members) {
      if (row.username !== sender) this.sendToUser(row.username, payload);
    }
  }

  async getMessages(user, groupName) {
    if (groupName === "Global") {
      const rows = await dbAsync.all(
        "SELECT sender, content AS message, created_at AS time FROM messages WHERE is_group = 1 AND target = ? ORDER BY id ASC",
        ["Global"]
      );
      return this.sendToUser(user, buildMessage(MSG_TYPES.GROUP_MESSAGES_RES, { group: "Global", messages: rows }));
    }
    const group = await dbAsync.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!group) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Groupe '${groupName}' introuvable` }));
    const member = await dbAsync.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, user]);
    if (!member) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Accès refusé à '${groupName}'` }));
    const rows = await dbAsync.all(
      'SELECT sender, content AS message, created_at AS time FROM messages WHERE is_group = 1 AND target = ? ORDER BY id ASC',
      [groupName]
    );
    this.sendToUser(user, buildMessage(MSG_TYPES.GROUP_MESSAGES_RES, { group: groupName, messages: rows }));
  }

  async leaveGroup(user, groupName) {
    const member = await dbAsync.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, user]);
    if (!member) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Impossible de quitter '${groupName}'` }));
    await dbAsync.run('DELETE FROM group_members WHERE group_name = ? AND username = ?', [groupName, user]);
    await this.logEvent(groupName, `${user} a quitté le groupe`);
    this.sendToUser(user, buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: groupName, message: `Vous avez quitté '${groupName}'` }));
    await this.notifyGroup(groupName, `${user} a quitté le groupe`);
  }

  async inviteUser(sender, groupName, target) {
    const group = await dbAsync.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!group) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: `Groupe '${groupName}' introuvable` }));
    const member = await dbAsync.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, sender]);
    if (!member) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: 'Réservé aux membres' }));
    if (group.is_private === 1 && group.creator !== sender) {
      return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: `Groupe privé : seul le créateur (${group.creator}) peut inviter` }));
    }
    const targetUser = await dbAsync.get('SELECT username FROM users WHERE username = ?', [target]);
    if (!targetUser) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: `'${target}' introuvable` }));
    const banned = await dbAsync.get('SELECT 1 FROM group_bans WHERE group_name = ? AND username = ?', [groupName, target]);
    if (banned) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: `'${target}' est banni` }));

    await dbAsync.run('INSERT INTO group_invitations (group_name, inviter, invitee, status) VALUES (?, ?, ?, ?)', [groupName, sender, target, 'pending']);
    await this.logEvent(groupName, `${sender} a invité ${target}`);
    this.sendToUser(target, buildMessage(MSG_TYPES.GROUP_NOTIFY, {
      group: groupName,
      message: `${sender} vous invite dans '${groupName}' (accept;${groupName} ou decline;${groupName})`
    }));
    this.sendToUser(sender, buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: groupName, message: `Invitation envoyée à ${target}` }));
  }

  async listInvitations(user) {
    const rows = await dbAsync.all(
      "SELECT group_name, inviter, created_at FROM group_invitations WHERE invitee = ? AND status = 'pending'",
      [user]
    );
    this.sendToUser(user, buildMessage(MSG_TYPES.INVITATIONS_RES, { invitations: rows }));
  }

  async respondInvitation(user, groupName, accept) {
    const invite = await dbAsync.get(
      "SELECT id FROM group_invitations WHERE group_name = ? AND invitee = ? AND status = 'pending'",
      [groupName, user]
    );
    if (!invite) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Aucune invitation en attente pour '${groupName}'` }));
    if (accept) {
      return this.joinGroup(user, groupName);
    }
    await dbAsync.run("UPDATE group_invitations SET status = 'declined' WHERE id = ?", [invite.id]);
    await this.logEvent(groupName, `${user} a refusé l'invitation`);
    this.sendToUser(user, buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: groupName, message: `Invitation pour '${groupName}' refusée` }));
  }

  async moderate(action, sender, groupName, target) {
    const group = await dbAsync.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!group) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: `Groupe '${groupName}' introuvable` }));
    if (group.creator !== sender) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: `Réservé au créateur (${group.creator})` }));
    if (target === sender) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: 'Action impossible sur vous-même' }));

    if (action === 'kick') {
      const res = await dbAsync.run('DELETE FROM group_members WHERE group_name = ? AND username = ?', [groupName, target]);
      if (!res.changes) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: `'${target}' non membre` }));
      await this.logEvent(groupName, `${target} expulsé par ${sender}`);
      this.sendToUser(target, buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: groupName, message: `Expulsé de '${groupName}'` }));
      await this.notifyGroup(groupName, `${target} a été expulsé`);
    } else if (action === 'ban') {
      await dbAsync.run('DELETE FROM group_members WHERE group_name = ? AND username = ?', [groupName, target]);
      await dbAsync.run('INSERT OR IGNORE INTO group_bans (group_name, username) VALUES (?, ?)', [groupName, target]);
      await this.logEvent(groupName, `${target} banni par ${sender}`);
      this.sendToUser(target, buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: groupName, message: `Banni de '${groupName}'` }));
      await this.notifyGroup(groupName, `${target} a été banni`);
    } else if (action === 'unban') {
      const res = await dbAsync.run('DELETE FROM group_bans WHERE group_name = ? AND username = ?', [groupName, target]);
      if (!res.changes) return this.sendToUser(sender, buildMessage(MSG_TYPES.ERROR, { message: `'${target}' non banni` }));
      await this.logEvent(groupName, `${target} débanni par ${sender}`);
      this.sendToUser(sender, buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: groupName, message: `${target} débanni de '${groupName}'` }));
    }
  }

  async getStates(user, groupName) {
    const group = await dbAsync.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!group) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Groupe '${groupName}' introuvable` }));
    const rows = await dbAsync.all('SELECT event_text AS event, created_at AS time FROM group_events WHERE group_name = ? ORDER BY id ASC', [groupName]);
    this.sendToUser(user, buildMessage(MSG_TYPES.GROUP_STATES_RES, { group: groupName, states: rows }));
  }

  async saveSession(user, sessionName) {
    const groups = await dbAsync.all('SELECT group_name FROM group_members WHERE username = ?', [user]);
    const messages = await dbAsync.all(
      'SELECT sender, target, content, is_group, created_at FROM messages WHERE sender = ? OR target = ? ORDER BY id DESC LIMIT 100',
      [user, user]
    );
    const snapshot = JSON.stringify({ user, savedAt: new Date().toISOString(), groups: groups.map(g => g.group_name), messages });
    await dbAsync.run(
      'INSERT INTO sessions (username, session_name, snapshot_json) VALUES (?, ?, ?) ON CONFLICT(username, session_name) DO UPDATE SET snapshot_json = excluded.snapshot_json, created_at = CURRENT_TIMESTAMP',
      [user, sessionName, snapshot]
    );
    this.sendToUser(user, buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: 'SESSION', message: `Session '${sessionName}' sauvegardée` }));
  }

  async deleteSession(user, sessionName) {
    const res = await dbAsync.run('DELETE FROM sessions WHERE username = ? AND session_name = ?', [user, sessionName]);
    if (!res.changes) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Session '${sessionName}' introuvable` }));
    this.sendToUser(user, buildMessage(MSG_TYPES.GROUP_NOTIFY, { group: 'SESSION', message: `Session '${sessionName}' supprimée` }));
  }

  async downloadSession(user, sessionName) {
    const row = await dbAsync.get('SELECT snapshot_json FROM sessions WHERE username = ? AND session_name = ?', [user, sessionName]);
    if (!row) return this.sendToUser(user, buildMessage(MSG_TYPES.ERROR, { message: `Session '${sessionName}' introuvable` }));
    this.sendToUser(user, buildMessage(MSG_TYPES.SESSION_DATA, { sessionName, snapshot: JSON.parse(row.snapshot_json) }));
  }
}

module.exports = new GroupService();
