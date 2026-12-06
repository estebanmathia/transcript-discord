// Règles des jeux, sans Discord : tirages de la roulette, gains du juste prix, pierre-feuille-ciseaux, loterie.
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
};
