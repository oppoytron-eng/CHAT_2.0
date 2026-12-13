const bcrypt = require('bcrypt');
const { dbAsync } = require('../db/database');

const SALT_ROUNDS = 10;

class AuthService {
  async register(username, password) {
    if (!username || !password || password.length < 4) {
      return { ok: false, error: 'Pseudo ou mot de passe trop court (min 4 caractères)' };
    }
    try {
      const hash = await bcrypt.hash(password, SALT_ROUNDS);
      const res = await dbAsync.run('INSERT INTO users (username, password_hash) VALUES (?, ?)', [username, hash]);
      return { ok: true, userId: res.lastID };
    } catch {
      return { ok: false, error: 'Ce pseudo est déjà enregistré' };
    }
  }

  async login(username, password) {
    if (!username || !password) return { ok: false, error: 'Identifiants requis' };
    const row = await dbAsync.get('SELECT * FROM users WHERE username = ?', [username]);
    if (!row) return { ok: false, error: 'Utilisateur introuvable' };
    const match = await bcrypt.compare(password, row.password_hash);
    if (!match) return { ok: false, error: 'Mot de passe incorrect' };
    return { ok: true, user: { id: row.id, username: row.username } };
  }
}

module.exports = new AuthService();
