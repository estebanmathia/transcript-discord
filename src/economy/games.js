// Règles des jeux, sans Discord : roulette, juste prix, pierre-feuille-ciseaux, mines, course d'escargots, tirages.
// `random()` est injectable pour les tests (Math.random par défaut).
const { RULES } = require('./kinds');

// Entier aléatoire entre min et max inclus.
const randomInt = (min, max, random = Math.random) => min + Math.floor(random() * (max - min + 1));

// Arrondi « au pair le plus proche » comme round() en Python (La Direction) : 0,5 → 0, 2,5 → 2, 4,5 → 4.
// Indispensable au juste prix : avec Math.round, le gain resterait bloqué à 1 au lieu de tomber à 0.
function roundHalfEven(value) {
  const floor = Math.floor(value);
  const rest = value - floor;
  if (rest > 0.5) return floor + 1;
  if (rest < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

const SYMBOLS = ['🍒', '🍋', '🔔', '⭐', '💎', '🍀', '🍇', '7️⃣'];

// Lot gagné : tirage de 0 à 100, puis nombre de seuils dépassés (roulette classique : 60/20/13/7 %).
function rouletteDraw(config, random = Math.random) {
  const draw = randomInt(0, 100, random);
  const lot = config.thresholds.filter((threshold) => threshold < draw).length;
  return { lot, gain: config.gains[lot], net: config.gains[lot] - config.cost };
}

// Une ligne de symboles : identiques si elle est gagnante, sinon les deux derniers diffèrent.
function rouletteLine(items, winning, random) {
  const pick = () => SYMBOLS[randomInt(0, SYMBOLS.length - 1, random)];
  if (winning) return new Array(items).fill(pick());
  const line = Array.from({ length: items }, pick);
  while (line[items - 1] === line[items - 2]) line[items - 1] = pick();
  return line;
}

// Grille affichée : autant de lignes que de seuils, dont `lot` lignes gagnantes, mélangées.
// En vertical, la grille est transposée (les lignes gagnantes deviennent des colonnes).
function rouletteGrid(config, lot, { vertical = false, random = Math.random } = {}) {
  const lines = config.thresholds.map((_, i) => rouletteLine(config.items, i < lot, random));
  for (let i = lines.length - 1; i > 0; i--) {
    const j = randomInt(0, i, random);
    [lines[i], lines[j]] = [lines[j], lines[i]];
  }
  if (!vertical) return lines;
  return lines[0].map((_, column) => lines.map((line) => line[column]));
}

const formatGrid = (grid) => grid.map((line) => `|${line.join('|')}|`).join('\n');

// Juste prix : la moitié du maximum au premier essai, puis moitié du gain précédent à chaque essai.
function justePrixGain(tryNumber, max) {
  let gain = roundHalfEven(max / 2);
  for (let i = 1; i < tryNumber && gain > 0; i++) gain = roundHalfEven(gain / 2);
  return Math.min(gain, RULES.justePrixCap);
}

const justePrixCost = (max) => 2 + Math.floor(max / 100);

const RPS = {
  pierre: { emoji: '🪨', beats: 'ciseaux' },
  feuille: { emoji: '📄', beats: 'pierre' },
  ciseaux: { emoji: '✂️', beats: 'feuille' },
};

// 0 : égalité, 1 : le premier gagne, 2 : le second gagne.
function rpsOutcome(first, second) {
  if (first === second) return 0;
  return RPS[first].beats === second ? 1 : 2;
}

// `count` nombres distincts entre 0 et total - 1 (cases piégées des mines).
function pickDistinct(count, total, random = Math.random) {
  const pool = Array.from({ length: total }, (_, i) => i);
  for (let i = 0; i < count; i++) {
    const j = randomInt(i, total - 1, random);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return new Set(pool.slice(0, count));
}

// Mines : multiplicateur après `revealed` cases sûres parmi `cells` cases dont `bombs` piégées. C'est l'inverse de
// la probabilité d'en arriver là, diminué de la marge de la banque et plafonné.
function minesMultiplier(revealed, bombs, {
  cells = RULES.mines.cells, edge = RULES.mines.edge, cap = RULES.mines.maxMultiplier,
} = {}) {
  if (revealed <= 0) return 1;
  let fair = 1;
  for (let i = 0; i < revealed; i++) fair *= (cells - i) / (cells - bombs - i);
  return Math.min((1 - edge) * fair, cap);
}

// Gain (mise comprise) pour un multiplicateur, arrondi à l'inférieur.
const multiplied = (stake, multiplier) => Math.floor(stake * multiplier + 1e-9);

// Crash : multiplicateur auquel la partie s'arrête, tronqué au centième et plafonné. P(crash ≥ m) = (1 − marge) / m
// pour m ≥ 1,01 : encaisser à n'importe quel multiplicateur rapporte en moyenne (1 − marge) fois la mise. Un tirage
// sous ×1,01 est un crash immédiat (×1,00), avec une probabilité proche de la marge.
function crashPoint(random = Math.random, { edge = RULES.crash.edge, max = RULES.crash.maxMultiplier } = {}) {
  const raw = (1 - edge) / (1 - random());
  return Math.min(Math.max(1, Math.floor(raw * 100 + 1e-9) / 100), max);
}

// Multiplicateur après `ms` millisecondes de partie (il double toutes les `doublingMs`), et l'inverse.
const crashMultiplierAt = (ms, doublingMs = RULES.crash.doublingMs) => 2 ** (Math.max(0, ms) / doublingMs);
const crashTimeOf = (multiplier, doublingMs = RULES.crash.doublingMs) => doublingMs * Math.log2(multiplier);

// Course d'escargots : à chaque image, chaque escargot avance de 1 à 3 cases. Le premier à franchir la ligne
// gagne ; s'ils la franchissent ensemble, le plus avancé, puis tirage au sort.
// frames : positions de tous les escargots après chaque image.
function simulateRace(count, length, random = Math.random) {
  const positions = new Array(count).fill(0);
  const frames = [];
  for (;;) {
    for (let i = 0; i < count; i++) positions[i] += randomInt(1, 3, random);
    frames.push([...positions]);
    const best = Math.max(...positions);
    if (best >= length) {
      const leaders = positions.flatMap((position, i) => (position === best ? [i] : []));
      return { frames, winner: leaders[randomInt(0, leaders.length - 1, random)] };
    }
  }
}

// Répartit `total` entre `count` gagnants : parts égales, le reste distribué une pièce à la fois aux premiers.
function splitPot(total, count) {
  const base = Math.floor(total / count);
  const rest = total % count;
  return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0));
}

// Tirage pondéré : entries = [{ id, weight }].
function weightedPick(entries, random = Math.random) {
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  if (total <= 0) return null;
  let target = random() * total;
  for (const entry of entries) {
    target -= entry.weight;
    if (target < 0) return entry;
  }
  return entries[entries.length - 1];
}

module.exports = {
  SYMBOLS,
  RPS,
  randomInt,
  roundHalfEven,
  rouletteDraw,
  rouletteGrid,
  formatGrid,
  justePrixGain,
  justePrixCost,
  rpsOutcome,
  weightedPick,
  pickDistinct,
  minesMultiplier,
  multiplied,
  crashPoint,
  crashMultiplierAt,
  crashTimeOf,
  simulateRace,
  splitPot,
};
