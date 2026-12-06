const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/economy/db');
const { parseRoll, rollDice } = require('../src/dice/notation');
const {
  MIN_RANKED, recordRoll, diceSummary, memberDiceStats, recentRolls, diceTitles,
} = require('../src/dice/history');

const G = 'serveur';

// Jet avec des dés imposés (dans l'ordre du tirage).
const roll = (text, ...values) => {
  let i = 0;
  return rollDice(parseRoll(text).expression, () => values[i++]);
};

// Enregistre un jet ; `now` croissant pour garder l'ordre chronologique.
let clock = 1000;
const save = (db, userId, name, result, extra = {}) => recordRoll(db, {
  guildId: G, userId, name, result, now: clock++, ...extra,
});

test('un jet enregistré garde sa chance, son d20 naturel, son palier et ses dés', () => {
  const db = openDatabase(':memory:');
  save(db, 'alice', 'Alice', roll('2d20kh1+5', 3, 20), { label: 'attaque', inSession: true });
  const [row] = recentRolls(db, G, 'alice');
  assert.equal(row.notation, '2d20kh1+5');
  assert.equal(row.label, 'attaque');
  assert.equal(row.total, 25);
  assert.equal(row.min, 6);
  assert.equal(row.max, 25);
  assert.equal(row.luck, 1);
  assert.equal(row.natural, 20);
  assert.equal(row.tier, 'critique');
  assert.equal(row.in_session, 1);
  assert.deepEqual(JSON.parse(row.dice), [{
    faces: 20, sign: 1, values: [3, 20], kept: [false, true],
  }]);

  save(db, 'alice', 'Alice', roll('2d6', 2, 3));
  assert.equal(recentRolls(db, G, 'alice')[0].natural, null);
  assert.equal(recentRolls(db, G, 'alice')[0].in_session, 0);
});

test('résumé par membre : moyenne, 20 et 1 naturels, dernier nom affiché, période', () => {
  const db = openDatabase(':memory:');
  save(db, 'alice', 'Alice', roll('1d20', 20));
  save(db, 'alice', 'Alice', roll('1d20', 1));
  const since = clock;
  save(db, 'alice', 'Alice B.', roll('1d20', 10));
  save(db, 'bob', 'Bob', roll('2d6', 6, 6));
  recordRoll(db, {
    guildId: 'autre', userId: 'carol', name: 'Carol', result: roll('1d20', 5),
  });

  const summary = diceSummary(db, G);
  assert.deepEqual(summary.map((p) => p.userId), ['bob', 'alice']);
  const alice = summary[1];
  assert.equal(alice.name, 'Alice B.');
  assert.equal(alice.count, 3);
  assert.ok(Math.abs(alice.luck - (1 + 0 + 9 / 19) / 3) < 1e-9);
  assert.deepEqual([alice.d20, alice.nat20, alice.nat1], [3, 1, 1]);
  assert.deepEqual([summary[0].d20, summary[0].nat20], [0, 0]);

  const recent = diceSummary(db, G, { since });
  assert.deepEqual(recent.map((p) => [p.userId, p.count]), [['bob', 1], ['alice', 1]]);
});

test('statistiques détaillées d’un membre et rang à partir de 10 jets', () => {
  const db = openDatabase(':memory:');
  save(db, 'alice', 'Alice', roll('1d20+5', 20), { inSession: true });
  save(db, 'alice', 'Alice', roll('1d20+5', 1));
  save(db, 'alice', 'Alice', roll('1d20', 10));
  save(db, 'alice', 'Alice', roll('1d20', 20));

  let stats = memberDiceStats(db, G, 'alice');
  assert.equal(stats.count, 4);
  assert.equal(stats.inSession, 1);
  assert.deepEqual(stats.tiers, { critique: 2, echec: 1, mediocre: 1 });
  assert.deepEqual({ ...stats.d20, average: Math.round(stats.d20.average * 100) / 100 }, {
    count: 4, nat20: 2, nat1: 1, average: 12.75,
  });
  assert.equal(stats.best.notation, '1d20', 'à égalité de chance, le jet le plus récent');
  assert.equal(stats.worst.notation, '1d20+5');
  assert.deepEqual(stats.favorite, { notation: '1d20', count: 2 }, 'à égalité, la notation la plus récente');
  assert.equal(stats.rank, null);
  assert.equal(stats.rankedCount, 0);

  for (let i = 0; i < MIN_RANKED; i++) save(db, 'bob', 'Bob', roll('1d20', 15));
  for (let i = 0; i < MIN_RANKED; i++) save(db, 'alice', 'Alice', roll('1d20', 5));
  stats = memberDiceStats(db, G, 'alice');
  assert.equal(stats.rank, 2);
  assert.equal(stats.rankedCount, 2);
  assert.equal(memberDiceStats(db, G, 'bob').rank, 1);
  assert.equal(memberDiceStats(db, G, 'carol'), null);
});

test('historique : les derniers jets d’abord, limité', () => {
  const db = openDatabase(':memory:');
  for (let value = 1; value <= 12; value++) save(db, 'alice', 'Alice', roll('1d20', value));
  const rows = recentRolls(db, G, 'alice', 10);
  assert.equal(rows.length, 10);
  assert.deepEqual(rows.slice(0, 3).map((row) => row.total), [12, 11, 10]);
});

test('titres de dés : seuil de 10 jets pour la chance et le volume', () => {
  const player = (userId, count, luck, nat20 = 0, nat1 = 0) => ({
    userId, name: userId, count, luck, d20: count, nat20, nat1,
  });
  const summary = [
    player('chanceux', 12, 0.7, 3, 0),
    player('moyen', 15, 0.5, 1, 2),
    player('malchanceux', 10, 0.3, 0, 2),
    player('debutant', 3, 0.95, 0, 0),
  ];
  assert.deepEqual(diceTitles(summary, 'chanceux'), ['Béni des dés', 'Roi du critique']);
  assert.deepEqual(diceTitles(summary, 'moyen'), ['Abonné au 1', 'Lanceur compulsif']);
  assert.deepEqual(diceTitles(summary, 'malchanceux'), ['Maudit des dés', 'Abonné au 1']);
  assert.deepEqual(diceTitles(summary, 'debutant'), []);
  assert.deepEqual(diceTitles(summary, 'inconnu'), []);
  assert.deepEqual(diceTitles([player('seul', 2, 0.5)], 'seul'), [], 'pas de titre de volume sous 10 jets ni de 20 nat. sans 20');
});
