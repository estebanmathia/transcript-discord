// Types de transactions, groupes et barème de l'économie (montants repris de La Direction v2).

// Clé enregistrée en base → libellé affiché.
const KINDS = {
  daily: 'daily',
  heure: 'heure',
  avent: 'calendrier de l’avent',
  vendredi13: 'vendredi 13',
  loterie: 'loterie',
  don: 'don',
  duel: 'duel',
  pfc: 'pierre-feuille-ciseaux',
  battleroyale: 'battle royale',
  bounto: 'bounto',
  roulette: 'roulette',
  maxroulette: 'max roulette',
  justeprix: 'juste prix',
  amende: 'amende',
  recompense: 'récompense',
  personnalisation: 'personnalisation',
  quete: 'quête',
};

const GROUPS = {
  gains: ['daily', 'heure', 'avent', 'vendredi13', 'loterie'],
  jeux: ['roulette', 'maxroulette', 'bounto', 'battleroyale', 'justeprix'],
  affrontements: ['duel', 'pfc'],
};

// Jeux détaillés dans « /profil complet ».
const STAT_GAMES = ['duel', 'pfc', 'battleroyale', 'bounto', 'roulette', 'maxroulette', 'justeprix'];

const label = (kind) => KINDS[kind] ?? kind;

const RULES = {
  daily: 50,
  heure: 10,
  heureTax: 4, // versé en plus à la banque à chaque /heure : c'est la cagnotte de la loterie
  avent: [50, 100],
  vendredi13: [0, 10000],
  defaultStake: 20,
  bountoMin: 5,
  roulettes: {
    classique: {
      cost: 5, gains: [0, 5, 10, 25], thresholds: [60, 80, 93], items: 3,
    },
    max: {
      cost: 10, gains: [0, 1000], thresholds: [99], items: 5,
    },
  },
  rouletteFrames: 5,
  rouletteDelay: 300,
  justePrixMin: 10,
  justePrixDefault: 100,
  justePrixCap: 10000,
  description: 100,
  descriptionMax: 250,
  couleur: 50,
  questsPerDay: 3,
  cooldowns: { bounto: 6, roulette: 4 },
  timeouts: {
    duel: 30000, battleroyale: 60000, justeprix: 60000, payment: 60000, bug: 60000,
  },
};

module.exports = {
  KINDS, GROUPS, STAT_GAMES, RULES, label,
};
