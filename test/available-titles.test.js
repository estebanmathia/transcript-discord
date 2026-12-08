const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/economy/db');
const {
  ensureAccount, transfer, getAccount, updateProfile,
} = require('../src/economy/accounts');
const { unlockAchievement } = require('../src/economy/achievements');
const { isMastery, bestMastery } = require('../src/economy/titles');
const {
  titleContext, availableTitles, displayedTitle, levelOfMember,
} = require('../src/economy/available-titles');

const G = 'serveur';
const BANK = 'bot';

const repeat = (count, fn) => {
  for (let i = 0; i < count; i++) fn(i);
};

function setup() {
  const db = openDatabase(':memory:');
  for (const id of ['alice', 'bob', BANK]) ensureAccount(db, G, id, id);
  transfer(db, {
    guildId: G, receiverId: 'alice', kind: 'recompense', amount: 150000,
  }); // Roi Midas
  repeat(50, () => transfer(db, {
    guildId: G, payerId: 'alice', kind: 'roulette', amount: 1,
  })); // Apprenti (roulette)
  repeat(10, () => transfer(db, {
    guildId: G, payerId: 'bob', receiverId: 'alice', kind: 'duel', amount: 1, allowDebt: true,
  })); // Novice (duel)
  const quest = db.prepare('INSERT INTO daily_quests (guild_id, user_id, day, quest_key, done) VALUES (?, ?, ?, ?, 1)');
  repeat(90, (i) => quest.run(G, 'alice', `j${i}`, 'rattus')); // 4 500 XP de quêtes
  unlockAchievement(db, { guildId: G, userId: 'alice', key: 'jackpot' });
  return db;
}

test('maîtrises : reconnues et réduites à la meilleure', () => {
  assert.equal(isMastery('Maître (roulette)'), true);
  assert.equal(isMastery('Maître dueliste'), false);
  assert.equal(isMastery('Expert en seum'), false);
  assert.equal(bestMastery(['Novice (duel)', 'Roi Midas', 'Expert (mines)', 'Apprenti (roulette)', 'Expert (hilo)']), 'Expert (mines)');
  assert.equal(bestMastery(['Roi Midas']), null);
});

test('titres disponibles : succès, palier de niveau, titres calculés et meilleure maîtrise', () => {
  const db = setup();
  const ctx = titleContext(db, G, BANK);
  assert.ok(levelOfMember(ctx, 'alice').level >= 10);
  const titles = availableTitles(ctx, 'alice', getAccount(db, G, 'alice').balance);
  assert.equal(titles[0], '🎰 Jackpot');
  assert.equal(titles[1], 'Habitué');
  assert.ok(titles.includes('Roi Midas'));
  assert.ok(titles.includes('Apprenti (roulette)'));
  assert.ok(!titles.includes('Novice (duel)'));
  assert.equal(titles.at(-1), 'Apprenti (roulette)');
  assert.equal(new Set(titles).size, titles.length);
  assert.equal(availableTitles(ctx, 'bob', 0).includes('🎰 Jackpot'), false);
});

test('un titre perdu n’est plus affiché, mais reste choisi', () => {
  const db = setup();
  updateProfile(db, G, 'alice', { title: 'Roi Midas' });
  assert.equal(displayedTitle(titleContext(db, G, BANK), getAccount(db, G, 'alice')), 'Roi Midas');
  transfer(db, {
    guildId: G, payerId: 'alice', receiverId: 'bob', kind: 'don', amount: 149000,
  });
  const account = getAccount(db, G, 'alice');
  assert.equal(displayedTitle(titleContext(db, G, BANK), account), null);
  assert.equal(account.title, 'Roi Midas');
  // Un succès est acquis pour de bon.
  updateProfile(db, G, 'alice', { title: '🎰 Jackpot' });
  assert.equal(displayedTitle(titleContext(db, G, BANK), getAccount(db, G, 'alice')), '🎰 Jackpot');
  updateProfile(db, G, 'alice', { title: null });
  assert.equal(displayedTitle(titleContext(db, G, BANK), getAccount(db, G, 'alice')), null);
  // Un titre jamais obtenu n'est pas affiché.
  updateProfile(db, G, 'bob', { title: '🎰 Jackpot' });
  assert.equal(displayedTitle(titleContext(db, G, BANK), getAccount(db, G, 'bob')), null);
});
