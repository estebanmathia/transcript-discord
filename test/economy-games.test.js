const test = require('node:test');
const assert = require('node:assert/strict');
const { RULES } = require('../src/economy/kinds');
const {
  rouletteDraw, rouletteGrid, justePrixGain, justePrixCost, rpsOutcome, weightedPick, randomInt, roundHalfEven,
  pickDistinct, minesMultiplier, multiplied, simulateRace, splitPot,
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

test('mines : multiplicateur avec 3 % de marge, plafonné', () => {
  assert.equal(minesMultiplier(0, 3), 1);
  assert.ok(Math.abs(minesMultiplier(1, 1) - (0.97 * 20) / 19) < 1e-9);
  assert.ok(Math.abs(minesMultiplier(2, 3) - 0.97 * (20 / 17) * (19 / 16)) < 1e-9);
  assert.equal(minesMultiplier(17, 3), RULES.mines.maxMultiplier);
  const traps = pickDistinct(3, 20);
  assert.equal(traps.size, 3);
  assert.ok([...traps].every((cell) => cell >= 0 && cell < 20));
  assert.equal(pickDistinct(20, 20).size, 20);
});

test('gain multiplié arrondi à l’inférieur, sans erreur d’arrondi', () => {
  assert.equal(multiplied(20, minesMultiplier(1, 1)), 20);
  assert.equal(multiplied(50, 1.94), 97);
  assert.equal(multiplied(20, 0.97), 19);
});

test('course d’escargots : le plus rapide gagne, égalité départagée au sort', () => {
  let call = 0;
  const fastThird = () => (call++ % 5 === 2 ? 0.99 : 0); // le 3ᵉ escargot avance de 3, les autres de 1
  const race = simulateRace(5, 15, fastThird);
  assert.equal(race.winner, 2);
  assert.equal(race.frames.length, 5);
  assert.deepEqual(race.frames[0], [1, 1, 3, 1, 1]);

  const tie = simulateRace(5, 15, () => 0);
  assert.equal(tie.frames.length, 15);
  assert.equal(tie.winner, 0);
});

test('partage du pot : la somme est conservée', () => {
  assert.deepEqual(splitPot(10, 3), [4, 3, 3]);
  assert.deepEqual(splitPot(1, 3), [1, 0, 0]);
  assert.deepEqual(splitPot(40, 1), [40]);
});
