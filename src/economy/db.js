// Base de l'économie : un fichier SQLite local (node:sqlite), avec une économie séparée par serveur Discord.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// payer_id / receiver_id à NULL : monnaie créée ou détruite par le système (gains, mises perdues…).
// dice_rolls : chaque jet de dés (voir dice/history.js) ; natural = valeur du d20 unique du jet, sinon NULL.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  balance INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '57f287',
  description TEXT NOT NULL DEFAULT '',
  locked INTEGER NOT NULL DEFAULT 0,
  security_percent INTEGER NOT NULL DEFAULT 50,
  security_hash TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  payer_id TEXT,
  receiver_id TEXT,
  channel_id TEXT,
  kind TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS transactions_time ON transactions (guild_id, created_at);
CREATE INDEX IF NOT EXISTS transactions_payer ON transactions (guild_id, payer_id, kind);
CREATE INDEX IF NOT EXISTS transactions_receiver ON transactions (guild_id, receiver_id, kind);
CREATE TABLE IF NOT EXISTS daily_quests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  quest_key TEXT NOT NULL,
  kind TEXT,
  against_id TEXT,
  done INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS daily_quests_day ON daily_quests (guild_id, day, user_id);
CREATE TABLE IF NOT EXISTS dice_rolls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  notation TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  total INTEGER NOT NULL,
  min INTEGER NOT NULL,
  max INTEGER NOT NULL,
  luck REAL NOT NULL,
  natural INTEGER,
  tier TEXT NOT NULL,
  dice TEXT NOT NULL,
  in_session INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS dice_rolls_member ON dice_rolls (guild_id, user_id, created_at);
CREATE TABLE IF NOT EXISTS guild_settings (
  guild_id TEXT PRIMARY KEY,
  announce_channel TEXT,
  ideas_channel TEXT,
  bugs_channel TEXT,
  games_role TEXT,
  last_lottery_day TEXT,
  last_fun_fact_day TEXT
);
`;

// Colonnes apparues après la première version : ajoutées aux bases existantes à l'ouverture.
const ADDED_COLUMNS = [['guild_settings', 'last_fun_fact_day', 'TEXT']];

function migrate(db) {
  for (const [table, column, type] of ADDED_COLUMNS) {
    const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((info) => info.name === column);
    if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

let current = null;

// Ouvre (ou crée) la base ; « :memory: » pour les tests.
function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec(SCHEMA);
  migrate(db);
  current = db;
  return db;
}

function getDatabase() {
  if (!current) throw new Error('La base de l’économie n’est pas ouverte.');
  return current;
}

// Exécute `fn` dans une transaction SQL : tout est enregistré, ou rien en cas d'erreur.
function inTransaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

module.exports = { openDatabase, getDatabase, inTransaction };
