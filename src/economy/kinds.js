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
  blackjack: 'blackjack',
  mines: 'mines',
  hilo: 'quitte ou double',
  course: 'course d’escargots',
  crash: 'crash',
  amende: 'amende',
  recompense: 'récompense',
  personnalisation: 'personnalisation',
  quete: 'quête',
  niveau: 'niveau',
};

const GROUPS = {
  gains: ['daily', 'heure', 'avent', 'vendredi13', 'loterie'],
  jeux: ['roulette', 'maxroulette', 'bounto', 'battleroyale', 'justeprix', 'blackjack', 'mines', 'hilo', 'course', 'crash'],
  affrontements: ['duel', 'pfc'],
};

// Jeux détaillés dans « /profil complet ».
const STAT_GAMES = ['duel', 'pfc', 'battleroyale', 'bounto', 'roulette', 'maxroulette', 'justeprix', 'blackjack', 'mines', 'hilo',
  'course', 'crash'];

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
  // Mines : grille de 4 × 5 cases. La marge de la banque réduit le multiplicateur équitable de 3 %.
  mines: {
    cells: 20, defaultBombs: 3, minBombs: 1, maxBombs: 10, edge: 0.03, maxMultiplier: 50,
  },
  // Quitte ou double : multiplicateur d'un pari plus haut / plus bas, même marge.
  hilo: { edge: 0.03, maxMultiplier: 50 },
  // Course d'escargots : longueur de la piste (en cases) et délai entre deux images de l'animation.
  course: { length: 15, frameDelay: 1000 },
  // Crash : même marge et même plafond que les mines ; le multiplicateur double toutes les `doublingMs`.
  crash: {
    edge: 0.03, maxMultiplier: 50, doublingMs: 6000, frameDelay: 1000,
  },
  // Niveaux : XP par source (plafonds par jour pour les parties et les jets), seuil du niveau L : base × L × (L − 1),
  // récompense du passage au niveau L : reward × L, et titres de palier.
  levels: {
    xp: {
      game: 10, gameDailyCap: 300, daily: 20, quest: 50, roll: 2, rollDailyCap: 40, session: 100, achievement: 100,
    },
    base: 50,
    reward: 20,
    titles: [[10, 'Habitué'], [20, 'Vétéran'], [30, 'Légende']],
  },
  description: 100,
  descriptionMax: 250,
  couleur: 50,
  questsPerDay: 3,
  questBonus: 100, // versé en plus quand toutes les quêtes du jour d'un membre sont accomplies
  cooldowns: { bounto: 6, roulette: 4 },
  timeouts: {
    duel: 30000, battleroyale: 60000, justeprix: 60000, payment: 60000, bug: 60000,
    blackjack: 60000, mines: 60000, hilo: 60000, course: 60000,
  },
};

module.exports = {
  KINDS, GROUPS, STAT_GAMES, RULES, label,
};
