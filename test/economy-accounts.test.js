const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/economy/db');
const {
  ensureAccount, balanceOf, transfer, canPay, setPending, setPlaying, isPlaying, fine, fineCost, removeLastFine, unlock, countTransactions,
  listMembers,
} = require('../src/economy/accounts');
const { runLottery } = require('../src/economy/lottery');

const G = 'serveur';
const BANK = 'bot';

function setup() {
  const db = openDatabase(':memory:');
  ensureAccount(db, G, 'alice', 'Alice');
  ensureAccount(db, G, 'bob', 'Bob');
  ensureAccount(db, G, BANK, 'Bot');
  return db;
}

test('création de compte et mise à jour du nom affiché', () => {
  const db = setup();
  assert.equal(ensureAccount(db, G, 'alice', 'Alice B.').name, 'Alice B.');
  assert.equal(ensureAccount(db, G, 'alice').name, 'Alice B.');
  assert.equal(balanceOf(db, G, 'inconnu'), 0);
  assert.deepEqual(listMembers(db, G, BANK), ['alice', 'bob']);
});

test('les économies de deux serveurs sont séparées', () => {
  const db = setup();
  transfer(db, { guildId: G, receiverId: 'alice', kind: 'daily', amount: 50 });
  assert.equal(balanceOf(db, G, 'alice'), 50);
  assert.equal(balanceOf(db, 'autre', 'alice'), 0);
});

test('transfert : le solde change des deux côtés, refusé si le payeur n’a pas assez', () => {
  const db = setup();
  transfer(db, { guildId: G, receiverId: 'alice', kind: 'daily', amount: 50 });
  assert.equal(transfer(db, {
    guildId: G, payerId: 'alice', receiverId: 'bob', kind: 'don', amount: 30,
  }), true);
  assert.equal(balanceOf(db, G, 'alice'), 20);
  assert.equal(balanceOf(db, G, 'bob'), 30);
  assert.equal(transfer(db, {
    guildId: G, payerId: 'alice', receiverId: 'bob', kind: 'don', amount: 21,
  }), false);
  assert.equal(balanceOf(db, G, 'alice'), 20);
  assert.equal(countTransactions(db, { guildId: G, kind: 'don' }), 1);
  assert.throws(() => transfer(db, { guildId: G, receiverId: 'bob', kind: 'don', amount: -1 }), RangeError);
});

test('un gain de 0 est enregistré (daily chanceux) pour compter comme récupéré', () => {
  const db = setup();
  transfer(db, { guildId: G, receiverId: 'alice', kind: 'daily', amount: 0 });
  assert.equal(countTransactions(db, { guildId: G, receiverId: 'alice', kind: 'daily' }), 1);
});

test('canPay : dette, compte bloqué ou paiement en attente', () => {
  const db = setup();
  assert.equal(canPay(db, G, 'alice'), true);
  setPending(G, 'alice', true);
  assert.equal(canPay(db, G, 'alice'), false);
  setPending(G, 'alice', false);
  assert.equal(canPay(db, G, 'alice'), true);
  setPlaying(G, 'alice', true);
  assert.equal(isPlaying(G, 'alice'), true);
  assert.equal(canPay(db, G, 'alice'), false, 'pas de paiement pendant une partie en cours');
  assert.equal(canPay(db, 'autre', 'alice'), true, 'le verrou ne concerne que ce serveur');
  setPlaying(G, 'alice', false);
  assert.equal(canPay(db, G, 'alice'), true);
});

test('coût progressif des amendes : 3 puis ×1,5 arrondi à chaque étape', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(fineCost), [3, 4, 6, 9, 14, 21]);
});

test('amende : versée à la banque, endettement et verrou, puis annulation', () => {
  const db = setup();
  transfer(db, { guildId: G, receiverId: 'alice', kind: 'daily', amount: 4 });
  const first = fine(db, { guildId: G, userId: 'alice', bankId: BANK });
  assert.deepEqual(first, {
    count: 0, cost: 3, next: 4, inDebt: false,
  });
  const second = fine(db, { guildId: G, userId: 'alice', bankId: BANK });
  assert.equal(second.cost, 4);
  assert.equal(second.inDebt, true);
  assert.equal(balanceOf(db, G, 'alice'), -3);
  assert.equal(balanceOf(db, G, BANK), 7);
  assert.equal(canPay(db, G, 'alice'), false);

  assert.equal(removeLastFine(db, { guildId: G, userId: 'alice' }), true);
  assert.equal(balanceOf(db, G, 'alice'), 1);
  assert.equal(balanceOf(db, G, BANK), 3);
  assert.equal(canPay(db, G, 'alice'), false, 'le verrou reste jusqu’au déblocage');
  unlock(db, G, 'alice');
  assert.equal(canPay(db, G, 'alice'), true);
  assert.equal(removeLastFine(db, { guildId: G, userId: 'bob' }), false);
});

test('loterie : la cagnotte des /heure du jour revient à un participant', () => {
  const db = setup();
  for (const user of ['alice', 'alice', 'bob']) {
    transfer(db, { guildId: G, receiverId: user, kind: 'heure', amount: 10 });
    transfer(db, { guildId: G, receiverId: BANK, kind: 'heure', amount: 4 });
  }
  const result = runLottery(db, {
    guildId: G, bankId: BANK, since: 0, random: () => 0,
  });
  assert.deepEqual(result, {
    winnerId: 'alice', amount: 12, tickets: 2, participants: 2,
  });
  assert.equal(balanceOf(db, G, 'alice'), 32);
  assert.equal(balanceOf(db, G, BANK), 0);
  assert.equal(runLottery(db, { guildId: G, bankId: BANK, since: Date.now() + 1000 }), null);
});
