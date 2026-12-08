const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/economy/db');
const {
  recordStart, recordEnd, saveSummary, parseSummary, getSession, guildSessions, unfinishedSessions,
} = require('../src/session/archive');

const start = (db, guildId, startedAt) => recordStart(db, {
  guildId, voiceChannelName: 'Général', textChannelId: 'salon', file: `${guildId}-${startedAt}.txt`, startedAt,
});

test('une séance est enregistrée au début, puis terminée', () => {
  const db = openDatabase(':memory:');
  const id = start(db, 'g1', 1000);
  assert.equal(typeof id, 'number');
  assert.deepEqual(unfinishedSessions(db).map((row) => row.id), [id]);
  recordEnd(db, id, 2000);
  assert.equal(getSession(db, id).ended_at, 2000);
  assert.deepEqual(unfinishedSessions(db), []);
  // Une 2ᵉ clôture ne change pas l'heure de fin.
  recordEnd(db, id, 3000);
  assert.equal(getSession(db, id).ended_at, 2000);
});

test('le résumé est stocké en JSON', () => {
  const db = openDatabase(':memory:');
  const id = start(db, 'g1', 1000);
  assert.equal(parseSummary(getSession(db, id)), null);
  saveSummary(db, id, { resume: 'Récit', pnj: ['Kael'] });
  assert.deepEqual(parseSummary(getSession(db, id)), { resume: 'Récit', pnj: ['Kael'] });
  assert.equal(getSession(db, 999), null);
});

test('les séances d’un serveur, de la plus récente à la plus ancienne', () => {
  const db = openDatabase(':memory:');
  const old = start(db, 'g1', 1000);
  const recent = start(db, 'g1', 5000);
  const other = start(db, 'g2', 3000);
  recordEnd(db, old, 2000);
  assert.deepEqual(guildSessions(db, 'g1').map((row) => row.id), [recent, old]);
  assert.deepEqual(guildSessions(db, 'g1', { ended: true }).map((row) => row.id), [old]);
  assert.deepEqual(guildSessions(db, 'g1', { limit: 1 }).map((row) => row.id), [recent]);
  assert.deepEqual(guildSessions(db, 'g2').map((row) => row.id), [other]);
  assert.deepEqual(unfinishedSessions(db).map((row) => row.id), [other, recent]);
});
