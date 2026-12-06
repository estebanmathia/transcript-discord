const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/economy/db');
const { ensureAccount, transfer } = require('../src/economy/accounts');
const {
  summarize, streaks, gameStats, memberGameStats, record, leaderboard,
} = require('../src/economy/stats');

test('résumé comme pandas.describe (écart type d’échantillon)', () => {
  const result = summarize([20, -20, 20, 40]);
  assert.equal(result.count, 4);
  assert.equal(result.mean, 15);
  assert.equal(result.min, -20);
  assert.equal(result.max, 40);
  assert.equal(result.median, 20);
  assert.ok(Math.abs(result.std - 25.1661) < 1e-4);
  assert.equal(summarize([5]).std, null);
  assert.equal(summarize([]), null);
});

test('séries : meilleure et en cours', () => {
  assert.deepEqual(streaks([true, true, false, true, true, true, false]), { best: 3, current: 0 });
  assert.deepEqual(streaks([false, true, true]), { best: 2, current: 2 });
  assert.deepEqual(streaks([]), { best: 0, current: 0 });
});

test('statistiques d’un membre : reçu = victoire, payé = défaite, détail par adversaire', () => {
  const rows = [
    { payer_id: 'bob', receiver_id: 'alice', amount: 20 },
    { payer_id: 'alice', receiver_id: 'carol', amount: 10 },
    { payer_id: 'bob', receiver_id: 'alice', amount: 30 },
    { payer_id: null, receiver_id: 'alice', amount: 5 },
  ];
  const stats = gameStats(rows, 'alice');
  assert.equal(stats.win, 3);
  assert.equal(stats.lose, 1);
  assert.equal(stats.total, 4);
  assert.equal(stats.gains.mean, 11.25);
  assert.deepEqual(stats.streak, { best: 2, current: 2 });
  assert.deepEqual(stats.opponents, [
    {
      id: 'bob', win: 2, lose: 0, total: 2,
    },
    {
      id: 'carol', win: 0, lose: 1, total: 1,
    },
  ]);
});

test('base : bilan V/D/T et classement hors banque avec le bilan du jour', () => {
  const db = openDatabase(':memory:');
  const G = 'g';
  for (const [id, name] of [['alice', 'Alice'], ['bob', 'Bob'], ['bot', 'Bot']]) ensureAccount(db, G, id, name);
  transfer(db, { guildId: G, receiverId: 'alice', kind: 'daily', amount: 100, now: 1000 });
  transfer(db, { guildId: G, receiverId: 'bob', kind: 'daily', amount: 100, now: 1000 });
  transfer(db, { guildId: G, receiverId: 'bot', kind: 'heure', amount: 400, now: 1000 });
  transfer(db, {
    guildId: G, payerId: 'bob', receiverId: 'alice', kind: 'duel', amount: 50, now: 5000,
  });

  assert.deepEqual(record(db, G, 'alice', 'duel'), { win: 1, lose: 0, total: 1 });
  assert.deepEqual(record(db, G, 'carol', 'duel'), { win: 0, lose: 0, total: 0 });
  assert.equal(memberGameStats(db, G, 'bob', 'duel').gains.mean, -50);

  const rows = leaderboard(db, G, 'bot', 2000);
  assert.deepEqual(rows.map((row) => [row.user_id, row.balance, row.diff, row.rank, row.share]), [
    ['alice', 150, 50, 1, 0.75],
    ['bob', 50, -50, 2, 0.25],
  ]);
});
