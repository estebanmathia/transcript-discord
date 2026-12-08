// Base de l'économie : un fichier SQLite local (node:sqlite), avec une économie séparée par serveur Discord.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// payer_id / receiver_id à NULL : monnaie créée ou détruite par le système (gains, mises perdues…).
// dice_rolls : chaque jet de dés (voir dice/history.js) ; natural = valeur du d20 unique du jet, sinon NULL.
// transcription_sessions : séances de transcription (voir session/archive.js) ; ended_at à NULL tant que la séance
// n'est pas terminée (ou si le bot s'est arrêté avant), summary = résumé en JSON une fois généré.
// session_participants : membres qui ont parlé ou lancé les dés pendant une séance (XP et succès « Rôliste »).
// achievements : succès débloqués (voir achievements.js) ; announced = 0 tant que l'annonce n'est pas publiée.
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
CREATE TABLE IF NOT EXISTS transcription_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  voice_channel_name TEXT NOT NULL,
  text_channel_id TEXT NOT NULL,
  file TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  summary TEXT
);
CREATE INDEX IF NOT EXISTS transcription_sessions_guild ON transcription_sessions (guild_id, started_at);
CREATE TABLE IF NOT EXISTS session_participants (
  session_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (session_id, user_id)
);
CREATE TABLE IF NOT EXISTS achievements (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  unlocked_at INTEGER NOT NULL,
  announced INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, key)
);
`;

// Colonnes apparues après la première version : ajoutées aux bases existantes à l'ouverture, avec une requête
// facultative exécutée juste après l'ajout.
// accounts.title : titre choisi avec /titre.
// accounts.level_rewarded : dernier niveau récompensé. Les nouveaux comptes partent du niveau 1 ; les comptes qui
// existaient avant les niveaux sont à NULL : leur niveau actuel sera enregistré sans récompense (voir levels.js).
const ADDED_COLUMNS = [
  ['guild_settings', 'last_fun_fact_day', 'TEXT'],
  ['accounts', 'title', 'TEXT'],
  ['accounts', 'level_rewarded', 'INTEGER DEFAULT 1', 'UPDATE accounts SET level_rewarded = NULL'],
];

function migrate(db) {
  for (const [table, column, type, after] of ADDED_COLUMNS) {
    const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((info) => info.name === column);
    if (exists) continue;
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    if (after) db.exec(after);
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

// Ferme la base (arrêt du bot).
function closeDatabase() {
  if (!current) return;
  const db = current;
  current = null;
  db.close();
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

module.exports = {
  openDatabase, closeDatabase, getDatabase, inTransaction,
};
