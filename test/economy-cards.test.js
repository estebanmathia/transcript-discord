const test = require('node:test');
const assert = require('node:assert/strict');
const {
  newDeck, formatCard, handValue, isBlackjack, dealerPlay, blackjackOutcome, blackjackNet, hiloStep, hiloOutcome,
} = require('../src/economy/cards');

// Main à partir des rangs (1 = as, 11 à 13 = figures).
const hand = (...ranks) => ranks.map((rank) => ({ rank, suit: '♠' }));

test('paquet : 52 cartes distinctes', () => {
  const deck = newDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map(formatCard)).size, 52);
});

test('affichage des cartes', () => {
  assert.equal(formatCard({ rank: 1, suit: '♠' }), 'A♠');
  assert.equal(formatCard({ rank: 10, suit: '♦' }), '10♦');
  assert.equal(formatCard({ rank: 11, suit: '♥' }), 'V♥');
  assert.equal(formatCard({ rank: 13, suit: '♣' }), 'R♣');
});

test('valeur d’une main : figures à 10, as à 11 ou 1', () => {
  assert.deepEqual(handValue(hand(1, 13)), { total: 21, soft: true });
  assert.deepEqual(handValue(hand(1, 6)), { total: 17, soft: true });
  assert.deepEqual(handValue(hand(1, 1, 9)), { total: 21, soft: true });
  assert.deepEqual(handValue(hand(1, 13, 5)), { total: 16, soft: false });
  assert.deepEqual(handValue(hand(12, 11, 5)), { total: 25, soft: false });
  assert.equal(isBlackjack(hand(1, 12)), true);
  assert.equal(isBlackjack(hand(7, 7, 7)), false);
});

test('le croupier tire jusqu’à 17 et reste sur 17 souple', () => {
  assert.equal(dealerPlay(hand(1, 6), hand(5)).length, 2);
  const deck = hand(9, 5);
  const dealer = dealerPlay(hand(10, 2), deck);
  assert.deepEqual(dealer.map((card) => card.rank), [10, 2, 5]);
  assert.equal(handValue(dealer).total, 17);
  assert.equal(deck.length, 1);
});

test('blackjack : résultat et gain net', () => {
  assert.equal(blackjackOutcome(hand(1, 13), hand(10, 10)), 'blackjack');
  assert.equal(blackjackOutcome(hand(1, 13), hand(1, 12)), 'push');
  assert.equal(blackjackOutcome(hand(10, 10), hand(1, 12)), 'lose');
  assert.equal(blackjackOutcome(hand(10, 10, 5), hand(10, 6, 9)), 'lose', 'le joueur qui saute perd même si le croupier saute');
  assert.equal(blackjackOutcome(hand(10, 8), hand(10, 6, 9)), 'win');
  assert.equal(blackjackOutcome(hand(10, 8), hand(10, 7)), 'win');
  assert.equal(blackjackOutcome(hand(10, 8), hand(9, 9)), 'push');
  assert.equal(blackjackOutcome(hand(10, 7), hand(9, 9)), 'lose');
  assert.equal(blackjackOutcome(hand(5, 5, 1), hand(10, 10)), 'win', '21 en trois cartes n’est pas un blackjack');

  assert.equal(blackjackNet('blackjack', 15), 22);
  assert.equal(blackjackNet('win', 20), 20);
  assert.equal(blackjackNet('push', 20), 0);
  assert.equal(blackjackNet('lose', 20), -20);
});

test('quitte ou double : multiplicateur avec 3 % de marge, paris impossibles exclus', () => {
  assert.equal(hiloStep(13, 'haut'), null);
  assert.equal(hiloStep(1, 'bas'), null);
  assert.ok(Math.abs(hiloStep(7, 'haut') - 1.94) < 1e-9);
  assert.ok(Math.abs(hiloStep(7, 'bas') - 1.94) < 1e-9);
  assert.ok(Math.abs(hiloStep(12, 'haut') - 11.64) < 1e-9);
  assert.ok(Math.abs(hiloStep(1, 'haut') - 0.97) < 1e-9);

  assert.equal(hiloOutcome(5, 9, 'haut'), 'gagné');
  assert.equal(hiloOutcome(5, 3, 'haut'), 'perdu');
  assert.equal(hiloOutcome(5, 3, 'bas'), 'gagné');
  assert.equal(hiloOutcome(5, 5, 'bas'), 'égalité');
});
