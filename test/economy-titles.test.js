const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/economy/db');
const { ensureAccount, transfer } = require('../src/economy/accounts');
const {
  wealthTitle, fineTitle, loadAggregates, titlesFor,
} = require('../src/economy/titles');

test('titres de richesse et d’amendes selon les paliers', () => {
  assert.deepEqual([-1, 0, 150, 999, 1500, 4000, 9000, 50000, 200000].map(wealthTitle), [
    'Endetté', 'Flambeur', 'Fauché', 'Plébéien', 'Paysan', 'Jeune entrepreneur', 'Bourgeois', 'Ultra riche', 'Roi Midas',
  ]);
  assert.deepEqual([0, 5, 20, 60, 120, 180, 500].map(fineTitle), [
    'Citoyen modèle', 'Petite frappe', 'Récidiviste', 'Délinquant', 'Criminel recherché', 'Danger public', 'Hors de contrôle',
  ]);
});

test('titres calculés sur l’historique du serveur', () => {
  const db = openDatabase(':memory:');
  const G = 'g';
  const players = ['alice', 'bob', 'carol'];
  for (const id of [...players, 'bot']) ensureAccount(db, G, id, id);
  const pay = (payerId, receiverId, kind, amount) => transfer(db, {
    guildId: G, payerId, receiverId, kind, amount, allowDebt: true,
  });
  pay('bob', 'alice', 'duel', 500);
  pay('bob', 'alice', 'duel', 20);
  pay('alice', 'bob', 'duel', 10);
  pay('alice', 'bob', 'don', 5);
  pay('alice', 'carol', 'don', 5);
  pay('carol', 'bob', 'don', 5);
  pay('bob', 'bot', 'amende', 3);
  pay('bob', 'bot', 'amende', 4);
  pay('carol', 'bot', 'amende', 3);
  pay('carol', null, 'bounto', 1000);
  for (let n = 0; n < 10; n++) pay(null, 'carol', 'roulette', 0);

  const titles = (userId) => {
    const balance = db.prepare('SELECT balance FROM accounts WHERE guild_id = ? AND user_id = ?').get(G, userId).balance;
    return titlesFor({
      userId, balance, players, aggregates: loadAggregates(db, G),
    });
  };
  assert.deepEqual(titles('alice'), ['Plébéien','Cœur sur la main', 'Maître dueliste', 'Guerrier légendaire', 'Extorcator', 'Citoyen modèle']);
  assert.deepEqual(titles('bob'), [
    'Endetté', 'Maître dueliste', 'Expert en seum', 'Ruiné en un jour', 'Petite frappe : Al Capone',
  ]);
  assert.deepEqual(titles('carol'), [
    'Endetté', 'Grippe-sou', 'Pacifiste', 'L’audace incarnée', 'Accro au jeu', 'Petite frappe', 'Novice (roulette)',
  ]);
});
