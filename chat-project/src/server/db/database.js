const path = require("path");
const debug = require("debug")("chat:db");

const TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS groups (
    name TEXT PRIMARY KEY,
    creator TEXT NOT NULL,
    is_private INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS group_members (
    group_name TEXT NOT NULL,
    username TEXT NOT NULL,
    joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (group_name, username)
  )`,
  `CREATE TABLE IF NOT EXISTS group_bans (
    group_name TEXT NOT NULL,
    username TEXT NOT NULL,
    banned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (group_name, username)
  )`,
  `CREATE TABLE IF NOT EXISTS group_invitations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_name TEXT NOT NULL,
    inviter TEXT NOT NULL,
    invitee TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender TEXT NOT NULL,
    target TEXT NOT NULL,
    content TEXT NOT NULL,
    is_group INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS group_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_name TEXT NOT NULL,
    event_text TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    session_name TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(username, session_name)
  )`
];

let db = null;
let dbAsync;

if (process.env.libsql://chat02-mike-03.aws-eu-central-1.turso.io) {
  const httpUrl = process.env.libsql://chat02-mike-03.aws-eu-central-1.turso.io.trim().replace(/^libsql:\/\//, "https://") + "/v2/pipeline";
  const authToken = (process.env.eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3OTcxOTYzODQsImlkIjoiMDFhMjcxNDAtNDEwMS03MmQ4LTg0NDMtMmZkNGU0ZGNjMTBkIiwia2lkIjoiNXVadHp6TWtKanozV0o4eERUWmQ4TGFyczdQOFl2U2VnQ1RXeDJFQUV6SSIsInJpZCI6IjY3YjcyMzE0LTFjMTktNDA2Ni1hMTlmLWE1M2M2YTIxMDNkNiJ9.K6XT4Gk53Vf5RBZC1-5B_IxReGN04k3Kj8XkWmK2BDYWq4BLkuF8LNJGAES5Z3Ev_ZWppBYv1g8MckzSucrGCQ || "").trim();

  const toArg = (v) => {
    if (v === null || v === undefined) return { type: "null" };
    if (typeof v === "number") return Number.isInteger(v) ? { type: "integer", value: String(v) } : { type: "float", value: v };
    return { type: "text", value: String(v) };
  };

  const fromVal = (cell) => {
    if (!cell || cell.type === "null") return null;
    if (cell.type === "integer" || cell.type === "float") return Number(cell.value);
    return cell.value;
  };

  async function execTurso(sql, params = []) {
    const res = await fetch(httpUrl, {
      method: "POST",
      headers: { Authorization: "Bearer " + authToken, "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: [
          { type: "execute", stmt: { sql, args: params.map(toArg) } },
          { type: "close" }
        ]
      })
    });
    if (!res.ok) throw new Error("Turso HTTP " + res.status + ": " + (await res.text()));
    const data = await res.json();
    const first = data.results?.[0];
    if (first?.type === "error") throw new Error(first.error?.message || "Erreur SQL Turso");
    const result = first?.response?.result || {};
    const cols = (result.cols || []).map((c) => c.name);
    const rows = (result.rows || []).map((row) => {
      const obj = {};
      cols.forEach((col, i) => { obj[col] = fromVal(row[i]); });
      return obj;
    });
    return { rows, lastID: Number(result.last_insert_rowid || 0), changes: Number(result.affected_row_count || 0) };
  }

  const initPromise = (async () => {
    for (const sql of TABLES_SQL) await execTurso(sql);
    debug("Base Turso cloud (8 tables) connectée via HTTP : %s", httpUrl);
  })();

  dbAsync = {
    async run(sql, params = []) {
      await initPromise;
      const { lastID, changes } = await execTurso(sql, params);
      return { lastID, changes };
    },
    async get(sql, params = []) {
      await initPromise;
      const { rows } = await execTurso(sql, params);
      return rows[0];
    },
    async all(sql, params = []) {
      await initPromise;
      const { rows } = await execTurso(sql, params);
      return rows;
    }
  };
} else {
  const sqlite3 = require("sqlite3").verbose();
  const dbPath = path.resolve(__dirname, "../../../chat.sqlite");
  db = new sqlite3.Database(dbPath, (err) => {
    if (err) debug("Erreur ouverture SQLite: %s", err.message);
    else debug("Base SQLite locale 8 tables connectée: %s", dbPath);
  });

  db.serialize(() => {
    for (const sql of TABLES_SQL) db.run(sql);
  });

  dbAsync = {
    run(sql, params = []) {
      return new Promise((resolve, reject) => {
        db.run(sql, params, function (err) {
          if (err) reject(err);
          else resolve({ lastID: this.lastID, changes: this.changes });
        });
      });
    },
    get(sql, params = []) {
      return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
          if (err) reject(err);
          else resolve(row);
        });
      });
    },
    all(sql, params = []) {
      return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        });
      });
    }
  };
}

module.exports = { db, dbAsync };
