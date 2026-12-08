const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { openDatabase } = require('../src/economy/db');
const { ensureAccount, transfer, balanceOf } = require('../src/economy/accounts');
const { unlockAchievement } = require('../src/economy/achievements');
const { recordStart, recordParticipants } = require('../src/session/archive');
const {
  levelThreshold, levelOf, levelTitle, progressBar, xpByMember, levelReward, settleLevels,
} = require('../src/economy/levels');

const G = 'serveur';
const BANK = 'bot';
const NOON = new Date(2026, 10, 21, 12).getTime(); // midi, heure locale : loin d'un changement de jour
const DAY = 24 * 60 * 60 * 1000;

const repeat = (count, fn) => {
  for (let i = 0; i < count; i++) fn(i);
};

function setup() {
  const db = openDatabase(':memory:');
  for (const id of ['alice', 'bob', BANK]) ensureAccount(db, G, id, id);
  return db;
}

const quests = (db, userId, count) => {
  const insert = db.prepare('INSERT INTO daily_quests (guild_id, user_id, day, quest_key, done) VALUES (?, ?, ?, ?, 1)');
  repeat(count, (i) => insert.run(G, userId, `j${i}`, 'rattus'));
};

test('seuils des niveaux, progression, titres de palier et barre', () => {
  assert.deepEqual([1, 2, 3, 10, 20].map(levelThreshold), [0, 100, 300, 4500, 19000]);
  assert.equal(levelOf(0).level, 1);
  assert.equal(levelOf(99).level, 1);
  assert.equal(levelOf(100).level, 2);
  assert.equal(levelOf(299).level, 2);
  assert.equal(levelOf(4500).level, 10);
  assert.deepEqual(levelOf(200), {
    level: 2, xp: 200, current: 100, next: 300, progress: 0.5,
  });
  assert.deepEqual([1, 9, 10, 25, 30, 99].map(levelTitle), [null, null, 'Habitué', 'Vétéran', 'Légende', 'Légende']);
  assert.equal(progressBar(0.42), '▰▰▰▰▱▱▱▱▱▱');
  assert.equal(progressBar(1.5), '▰'.repeat(10));
  assert.equal(progressBar(-1), '▱'.repeat(10));
  assert.equal(levelReward(1, 3), 20 * 2 + 20 * 3);
  assert.equal(levelReward(4, 4), 0);
});

test('XP par source, avec les plafonds par jour, banque exclue', () => {
  const db = setup();
  // Parties : 40 le premier jour (plafond 300 XP), 5 le lendemain.
  repeat(40, (i) => transfer(db, {
    guildId: G, payerId: 'alice', kind: 'roulette', amount: 5, allowDebt: true, now: NOON + i,
  }));
  repeat(5, (i) => transfer(db, {
    guildId: G, receiverId: 'alice', kind: 'mines', amount: 5, now: NOON + DAY + i,
  }));
  // Un duel compte pour les deux joueurs.
  transfer(db, {
    guildId: G, payerId: 'bob', receiverId: 'alice', kind: 'duel', amount: 5, allowDebt: true, now: NOON + 2 * DAY,
  });
  repeat(2, (i) => transfer(db, {
    guildId: G, receiverId: 'alice', kind: 'daily', amount: 50, now: NOON + i * DAY,
  }));
  repeat(3, (i) => transfer(db, {
    guildId: G, receiverId: BANK, kind: 'heure', amount: 4, now: NOON + i,
  }));
  quests(db, 'alice', 1);
  // Dés : 30 jets le même jour (plafond 40 XP).
  const roll = db.prepare(`INSERT INTO dice_rolls (guild_id, user_id, name, notation, total, min, max, luck, tier, dice, created_at)
    VALUES (?, ?, 'x', '1d20', 10, 1, 20, 0.5, 'moyen', '[]', ?)`);
  repeat(30, (i) => roll.run(G, 'alice', NOON + i));
  const session = recordStart(db, {
    guildId: G, voiceChannelName: 'Général', textChannelId: 'salon', file: 'x.txt', startedAt: NOON,
  });
  recordParticipants(db, session, ['alice', 'bob']);
  unlockAchievement(db, { guildId: G, userId: 'alice', key: 'blackjack' });

  const xp = xpByMember(db, G, BANK);
  assert.deepEqual(xp.get('alice'), {
    games: 300 + 50 + 10, daily: 40, quests: 50, dice: 40, sessions: 100, achievements: 100, total: 690,
  });
  assert.equal(xp.get('bob').total, 10 + 100);
  assert.equal(xp.has(BANK), false);
});

test('passage de niveau : récompense versée et annoncée une seule fois', () => {
  const db = setup();
  quests(db, 'alice', 6); // 300 XP : niveau 3
  const before = balanceOf(db, G, 'alice');
  assert.deepEqual(settleLevels(db, { guildId: G, bankId: BANK }), [{
    userId: 'alice', from: 1, to: 3, gain: 100,
  }]);
  assert.equal(balanceOf(db, G, 'alice'), before + 100);
  assert.deepEqual(settleLevels(db, { guildId: G, bankId: BANK }), []);
  quests(db, 'bob', 2); // 100 XP : niveau 2
  assert.deepEqual(settleLevels(db, { guildId: G, bankId: BANK }).map((up) => [up.userId, up.to, up.gain]), [['bob', 2, 40]]);
  // La récompense n'est pas comptée comme une partie : pas de nouvelle XP.
  assert.deepEqual(settleLevels(db, { guildId: G, bankId: BANK }), []);
});

test('un compte antérieur aux niveaux prend son niveau sans récompense ni annonce', () => {
  const db = setup();
  quests(db, 'alice', 20); // 1 000 XP : niveau 5
  db.prepare('UPDATE accounts SET level_rewarded = NULL WHERE user_id = ?').run('alice');
  const before = balanceOf(db, G, 'alice');
  assert.deepEqual(settleLevels(db, { guildId: G, bankId: BANK }), []);
  assert.equal(balanceOf(db, G, 'alice'), before);
  assert.equal(db.prepare('SELECT level_rewarded FROM accounts WHERE user_id = ?').get('alice').level_rewarded, 5);
  quests(db, 'alice', 10); // 1 500 XP : niveau 6
  assert.deepEqual(settleLevels(db, { guildId: G, bankId: BANK }).map((up) => [up.from, up.to, up.gain]), [[5, 6, 120]]);
});

test('migration : les comptes existants n’ont pas de niveau récompensé, les nouveaux partent du niveau 1', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'economie-'));
  const file = path.join(dir, 'economie.sqlite');
  try {
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE accounts (guild_id TEXT NOT NULL, user_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
      balance INTEGER NOT NULL DEFAULT 0, color TEXT NOT NULL DEFAULT '57f287', description TEXT NOT NULL DEFAULT '',
      locked INTEGER NOT NULL DEFAULT 0, security_percent INTEGER NOT NULL DEFAULT 50, security_hash TEXT,
      created_at INTEGER NOT NULL, PRIMARY KEY (guild_id, user_id))`);
    old.prepare('INSERT INTO accounts (guild_id, user_id, created_at) VALUES (?, ?, ?)').run(G, 'ancien', 1);
    old.close();
    const db = openDatabase(file);
    ensureAccount(db, G, 'nouveau', 'Nouveau');
    const levels = Object.fromEntries(db.prepare('SELECT user_id, level_rewarded, title FROM accounts').all()
      .map((row) => [row.user_id, [row.level_rewarded, row.title]]));
    assert.deepEqual(levels, { ancien: [null, null], nouveau: [1, null] });
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
