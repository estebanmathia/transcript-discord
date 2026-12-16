const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/economy/db');
const { ensureAccount, transfer } = require('../src/economy/accounts');
const { GROUPS } = require('../src/economy/kinds');
const { recordStart, recordParticipants } = require('../src/session/archive');
const {
  ACHIEVEMENTS, unlockAchievement, settleAchievements, achievementsOf, achievementsByMember, unannounced, markAnnounced,
} = require('../src/economy/achievements');

const G = 'serveur';
const BANK = 'bot';

let clock = 1000;
const tx = (db, fields) => transfer(db, {
  guildId: G, amount: 1, allowDebt: true, now: clock++, ...fields,
});
const repeat = (count, fn) => {
  for (let i = 0; i < count; i++) fn(i);
};

function setup() {
  const db = openDatabase(':memory:');
  for (const id of ['alice', 'bob', BANK]) ensureAccount(db, G, id, id);
  return db;
}

function roll(db, userId, { natural = null, inSession = 0 } = {}) {
  db.prepare(`INSERT INTO dice_rolls (guild_id, user_id, name, notation, total, min, max, luck, natural, tier, dice, in_session, created_at)
    VALUES (?, ?, ?, '1d20', 10, 1, 20, 0.5, ?, 'moyen', '[]', ?, ?)`).run(G, userId, userId, natural, inSession, clock++);
}

const keysOf = (db, userId) => achievementsOf(db, G, userId).map((achievement) => achievement.key).sort();

test('les succès calculés sont débloqués d’après l’historique, banque exclue', () => {
  const db = setup();
  tx(db, { receiverId: 'alice', kind: 'maxroulette', amount: 990 });
  tx(db, { payerId: 'bob', kind: 'maxroulette', amount: 10 });
  repeat(30, () => tx(db, { receiverId: 'alice', kind: 'daily', amount: 50 }));
  repeat(29, () => tx(db, { receiverId: 'bob', kind: 'daily', amount: 50 }));
  repeat(40, () => tx(db, { receiverId: BANK, kind: 'daily', amount: 50 }));
  tx(db, { payerId: 'alice', receiverId: 'bob', kind: 'don', amount: 600 });
  tx(db, { payerId: 'alice', receiverId: 'bob', kind: 'don', amount: 400 });
  tx(db, { receiverId: 'bob', kind: 'vendredi13', amount: 5000 });
  tx(db, { receiverId: 'bob', kind: 'recompense', amount: 10000 });
  // Anciennes amendes en base : plus aucun succès ne les récompense.
  repeat(10, () => tx(db, { payerId: 'bob', receiverId: BANK, kind: 'amende', amount: 3 }));

  const unlocked = settleAchievements(db, { guildId: G, bankId: BANK, now: 5000 });
  assert.deepEqual(keysOf(db, 'alice'), ['assidu', 'jackpot', 'philanthrope']);
  assert.deepEqual(keysOf(db, 'bob'), ['fortune', 'vendredi-chanceux']);
  assert.deepEqual(keysOf(db, BANK), []);
  assert.equal(unlocked.length, 5);
  // Rien de nouveau au 2ᵉ passage.
  assert.deepEqual(settleAchievements(db, { guildId: G, bankId: BANK }), []);
});

test('le million : solde d’au moins 1 000 000', () => {
  const db = setup();
  tx(db, { receiverId: 'alice', kind: 'recompense', amount: 999999 });
  settleAchievements(db, { guildId: G, bankId: BANK });
  assert.deepEqual(keysOf(db, 'alice'), ['fortune']);
  tx(db, { receiverId: 'alice', kind: 'recompense', amount: 1 });
  settleAchievements(db, { guildId: G, bankId: BANK });
  assert.deepEqual(keysOf(db, 'alice'), ['fortune', 'million']);
});

test('duels : série de 10 victoires et 100 affrontements', () => {
  const db = setup();
  repeat(9, () => tx(db, { payerId: 'bob', receiverId: 'alice', kind: 'duel' }));
  tx(db, { payerId: 'alice', receiverId: 'bob', kind: 'duel' });
  repeat(9, () => tx(db, { payerId: 'bob', receiverId: 'alice', kind: 'duel' }));
  settleAchievements(db, { guildId: G, bankId: BANK });
  assert.deepEqual(keysOf(db, 'alice'), []);
  tx(db, { payerId: 'bob', receiverId: 'alice', kind: 'duel' });
  repeat(80, (i) => tx(db, { payerId: 'alice', receiverId: 'bob', kind: i % 2 ? 'duel' : 'pfc' }));
  settleAchievements(db, { guildId: G, bankId: BANK });
  assert.deepEqual(keysOf(db, 'alice'), ['gladiateur', 'invaincu']);
  // Bob enchaîne ensuite 40 victoires en duel.
  assert.deepEqual(keysOf(db, 'bob'), ['gladiateur', 'invaincu']);
});

test('quêtes, dés, séances et jeux', () => {
  const db = setup();
  const quest = db.prepare('INSERT INTO daily_quests (guild_id, user_id, day, quest_key, done) VALUES (?, ?, ?, ?, ?)');
  repeat(50, (i) => quest.run(G, 'alice', `j${i}`, 'rattus', 1));
  repeat(60, (i) => quest.run(G, 'bob', `j${i}`, 'rattus', i < 49 ? 1 : 0));
  repeat(500, () => roll(db, 'alice'));
  roll(db, 'bob', { natural: 20 });
  roll(db, 'bob', { natural: 19, inSession: 1 });
  roll(db, 'alice', { natural: 20, inSession: 1 });
  repeat(10, () => {
    const id = recordStart(db, {
      guildId: G, voiceChannelName: 'Général', textChannelId: 'salon', file: 'x.txt', startedAt: clock++,
    });
    recordParticipants(db, id, ['bob']);
  });
  for (const kind of GROUPS.jeux) tx(db, { payerId: 'alice', kind });
  for (const kind of GROUPS.jeux.slice(1)) tx(db, { payerId: 'bob', kind }); // tous sauf la roulette
  settleAchievements(db, { guildId: G, bankId: BANK });
  assert.deepEqual(keysOf(db, 'alice'), ['aventurier', 'critique-seance', 'lanceur-fou', 'touche-a-tout']);
  assert.deepEqual(keysOf(db, 'bob'), ['roliste']);
});

test('les succès d’événement sont débloqués une seule fois, puis annoncés une fois', () => {
  const db = setup();
  assert.equal(unlockAchievement(db, {
    guildId: G, userId: 'alice', key: 'nerfs-acier', now: 10,
  }), true);
  assert.equal(unlockAchievement(db, {
    guildId: G, userId: 'alice', key: 'nerfs-acier', now: 20,
  }), false);
  unlockAchievement(db, {
    guildId: G, userId: 'alice', key: 'blackjack', now: 30,
  });
  unlockAchievement(db, {
    guildId: 'autre', userId: 'alice', key: 'blackjack', now: 40,
  });
  assert.throws(() => unlockAchievement(db, { guildId: G, userId: 'alice', key: 'inconnu' }), /Succès inconnu/);

  const [first] = achievementsOf(db, G, 'alice');
  assert.equal(first.key, 'nerfs-acier');
  assert.equal(first.unlockedAt, 10);
  assert.equal(first.emoji, '🚀');
  assert.deepEqual(achievementsByMember(db, G).get('alice').map((achievement) => achievement.key), ['nerfs-acier', 'blackjack']);

  const fresh = unannounced(db, G);
  assert.equal(fresh.length, 2);
  markAnnounced(db, fresh);
  assert.deepEqual(unannounced(db, G), []);
  assert.equal(unannounced(db, 'autre').length, 1);
});

test('chaque succès a une clé unique, un nom, un émoji et une description', () => {
  assert.equal(new Set(ACHIEVEMENTS.map((achievement) => achievement.key)).size, ACHIEVEMENTS.length);
  for (const achievement of ACHIEVEMENTS) {
    assert.ok(achievement.emoji && achievement.name && achievement.description, achievement.key);
  }
});
