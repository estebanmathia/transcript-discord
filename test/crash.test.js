const test = require('node:test');
const assert = require('node:assert/strict');
const {
  crashPoint, crashMultiplierAt, crashTimeOf, multiplied,
} = require('../src/economy/games');
const { RULES } = require('../src/economy/kinds');

// Générateur pseudo-aléatoire reproductible (mulberry32).
function seeded(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('point de crash : crash immédiat, troncature au centième et plafond', () => {
  assert.equal(crashPoint(() => 0), 1); // 0,97 : crash immédiat
  assert.equal(crashPoint(() => 0.02), 1); // 0,9898… : crash immédiat
  assert.equal(crashPoint(() => 0.5), 1.94);
  assert.equal(crashPoint(() => 0.75), 3.88);
  assert.equal(crashPoint(() => 0.98), 48.5);
  assert.equal(crashPoint(() => 0.999), RULES.crash.maxMultiplier);
  assert.equal(crashPoint(() => 0.5, { edge: 0 }), 2);
});

test('la banque garde 3 % quelle que soit la stratégie', () => {
  const random = seeded(42);
  const draws = Array.from({ length: 100000 }, () => crashPoint(random));
  const share = (predicate) => draws.filter(predicate).length / draws.length;
  // P(crash ≥ m) = 0,97 / m
  assert.ok(Math.abs(share((point) => point >= 2) - 0.485) < 0.01);
  assert.ok(Math.abs(share((point) => point >= 10) - 0.097) < 0.005);
  // Crash immédiat : tirage sous ×1,01.
  assert.ok(Math.abs(share((point) => point === 1) - (1 - 0.97 / 1.01)) < 0.005);
  // Espérance d'un encaissement à ×m : m × P(crash ≥ m) ≈ 0,97.
  for (const target of [1.01, 1.5, 2, 5]) {
    const expected = draws.reduce((sum, point) => sum + (point >= target ? target : 0), 0) / draws.length;
    assert.ok(Math.abs(expected - 0.97) < 0.03, `×${target} : ${expected}`);
  }
});

test('le multiplicateur double toutes les 10 secondes, et l’inverse donne le temps', () => {
  assert.equal(crashMultiplierAt(0), 1);
  assert.equal(crashMultiplierAt(-500), 1);
  assert.equal(crashMultiplierAt(10000), 2);
  assert.equal(crashMultiplierAt(20000), 4);
  assert.ok(Math.abs(crashTimeOf(crashMultiplierAt(4321)) - 4321) < 1e-6);
  // Le plafond ×50 est atteint en un peu moins de 57 secondes.
  assert.ok(crashTimeOf(RULES.crash.maxMultiplier) < 57000);
  assert.equal(multiplied(20, 1.87), 37);
});
