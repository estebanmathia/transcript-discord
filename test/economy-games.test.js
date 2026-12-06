const test = require('node:test');
const assert = require('node:assert/strict');
const { RULES } = require('../src/economy/kinds');
const {
  rouletteDraw, rouletteGrid, justePrixGain, justePrixCost, rpsOutcome, weightedPick, randomInt, roundHalfEven,
} = require('../src/economy/games');

// random() qui renvoie la valeur faisant tomber randomInt(0, 100) sur `n`.
const drawing = (n) => () => n / 101 + 1e-9;

test('roulette classique : 0/5/10/25 selon les seuils 60, 80 et 93', () => {
  const { classique } = RULES.roulettes;
  assert.deepEqual(rouletteDraw(classique, drawing(60)), { lot: 0, gain: 0, net: -5 });
  assert.deepEqual(rouletteDraw(classique, drawing(61)), { lot: 1, gain: 5, net: 0 });
  assert.deepEqual(rouletteDraw(classique, drawing(81)), { lot: 2, gain: 10, net: 5 });
  assert.deepEqual(rouletteDraw(classique, drawing(100)), { lot: 3, gain: 25, net: 20 });
});

test('max roulette : 1000 seulement au-delà de 99', () => {
  const { max } = RULES.roulettes;
  assert.equal(rouletteDraw(max, drawing(99)).gain, 0);
  assert.equal(rouletteDraw(max, drawing(100)).gain, 1000);
});

test('grille : autant de lignes gagnantes que le lot, transposée en vertical', () => {
  const { classique } = RULES.roulettes;
  for (let lot = 0; lot <= 3; lot++) {
    const grid = rouletteGrid(classique, lot);
    assert.equal(grid.length, 3);
    const full = grid.filter((line) => line.every((symbol) => symbol === line[0])).length;
    assert.equal(full, lot);
  }
  const vertical = rouletteGrid(RULES.roulettes.max, 1, { vertical: true });
  assert.equal(vertical.length, 5);
  assert.equal(vertical[0].length, 1);
});

test('arrondi au pair le plus proche, comme Python', () => {
  assert.deepEqual([0.5, 1.5, 2.5, 4.5, 12.5, 2.4, 2.6, 7].map(roundHalfEven), [0, 2, 2, 4, 12, 2, 3, 7]);
});

test('juste prix : moitié du maximum, divisée par deux à chaque essai, plafonnée', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => justePrixGain(n, 100)), [50, 25, 12, 6, 3, 2, 1, 0]);
  assert.equal(justePrixGain(1, 1000000), RULES.justePrixCap);
  assert.equal(justePrixGain(20, 100), 0);
  assert.equal(justePrixCost(100), 3);
  assert.equal(justePrixCost(99), 2);
});

test('pierre-feuille-ciseaux', () => {
  assert.equal(rpsOutcome('pierre', 'pierre'), 0);
  assert.equal(rpsOutcome('pierre', 'ciseaux'), 1);
  assert.equal(rpsOutcome('pierre', 'feuille'), 2);
  assert.equal(rpsOutcome('feuille', 'pierre'), 1);
  assert.equal(rpsOutcome('ciseaux', 'feuille'), 1);
  assert.equal(rpsOutcome('ciseaux', 'pierre'), 2);
});

test('tirage pondéré et entier aléatoire bornés', () => {
  const entries = [{ id: 'a', weight: 1 }, { id: 'b', weight: 3 }];
  assert.equal(weightedPick(entries, () => 0).id, 'a');
  assert.equal(weightedPick(entries, () => 0.3).id, 'b');
  assert.equal(weightedPick(entries, () => 0.999).id, 'b');
  assert.equal(weightedPick([], () => 0), null);
  assert.equal(randomInt(0, 3, () => 0), 0);
  assert.equal(randomInt(0, 3, () => 0.9999), 3);
});
