// Succès : débloqués une fois pour toutes, avec leur date. Les succès « calculés » sont vérifiés par la tâche minute à
// partir de l'historique (transactions, jets de dés, quêtes, séances) ; les succès « d'événement » sont débloqués par
// le jeu au moment du coup (la mise n'est pas enregistrée en base, donc un ×50 ne se déduit pas de l'historique).
// Chaque nouveau succès est annoncé par la tâche minute (announced = 0 jusque-là).
const { GROUPS } = require('./kinds');
const { streaks } = require('./stats');

// Participation de chaque membre aux transactions des types donnés (payeur ou bénéficiaire).
const PARTICIPATION = (kinds) => `SELECT user_id, kind FROM (
    SELECT payer_id AS user_id, kind FROM transactions WHERE guild_id = :guild AND kind IN (${kinds}) AND payer_id IS NOT NULL
    UNION ALL
    SELECT receiver_id, kind FROM transactions WHERE guild_id = :guild AND kind IN (${kinds}) AND receiver_id IS NOT NULL
  )`;
const quoted = (kinds) => kinds.map((kind) => `'${kind}'`).join(', ');

// Membres qui atteignent un seuil (requête qui renvoie user_id et n).
const atLeast = (sql, threshold) => (db, guildId) => db.prepare(sql).all({ guild: guildId })
  .filter((row) => row.n >= threshold).map((row) => row.user_id);

// Meilleure série de victoires en duel de chaque membre.
function duelStreakHolders(db, guildId) {
  const outcomes = new Map();
  const rows = db.prepare(`SELECT payer_id, receiver_id FROM transactions WHERE guild_id = ? AND kind = 'duel'
    ORDER BY created_at, id`).all(guildId);
  for (const row of rows) {
    for (const [id, won] of [[row.receiver_id, true], [row.payer_id, false]]) {
      if (!id) continue;
      if (!outcomes.has(id)) outcomes.set(id, []);
      outcomes.get(id).push(won);
    }
  }
  return [...outcomes].filter(([, list]) => streaks(list).best >= 10).map(([id]) => id);
}

// key, emoji, nom, description ; `holders(db, guildId)` pour les succès calculés.
const ACHIEVEMENTS = [
  {
    key: 'jackpot', emoji: '🎰', name: 'Jackpot', description: 'Gagner le gros lot de la max roulette.',
    holders: (db, guildId) => db.prepare(`SELECT DISTINCT receiver_id AS user_id FROM transactions
      WHERE guild_id = ? AND kind = 'maxroulette' AND receiver_id IS NOT NULL AND amount > 0`).all(guildId).map((row) => row.user_id),
  },
  { key: 'demineur', emoji: '💎', name: 'Démineur', description: 'Trouver toutes les cases sûres ou atteindre ×50 aux mines.' },
  { key: 'intouchable', emoji: '🎴', name: 'Intouchable', description: 'Atteindre ×50 au quitte ou double.' },
  { key: 'blackjack', emoji: '🃏', name: 'Blackjack !', description: 'Avoir un blackjack d’entrée.' },
  { key: 'nerfs-acier', emoji: '🚀', name: 'Nerfs d’acier', description: 'Encaisser à ×10 ou plus au crash.' },
  {
    key: 'invaincu', emoji: '⚔️', name: 'Invaincu', description: 'Gagner 10 duels d’affilée.', holders: duelStreakHolders,
  },
  {
    key: 'gladiateur', emoji: '🗡️', name: 'Gladiateur', description: 'Disputer 100 duels ou parties de pierre-feuille-ciseaux.',
    holders: atLeast(`SELECT user_id, COUNT(*) AS n FROM (${PARTICIPATION(quoted(GROUPS.affrontements))}) GROUP BY user_id`, 100),
  },
  {
    key: 'assidu', emoji: '📅', name: 'Assidu', description: 'Récupérer 30 fois la récompense /daily.',
    holders: atLeast(`SELECT receiver_id AS user_id, COUNT(*) AS n FROM transactions
      WHERE guild_id = :guild AND kind = 'daily' AND receiver_id IS NOT NULL GROUP BY receiver_id`, 30),
  },
  {
    key: 'philanthrope', emoji: '🤝', name: 'Philanthrope', description: 'Donner au moins 1 000 au total avec /payer.',
    holders: atLeast(`SELECT payer_id AS user_id, SUM(amount) AS n FROM transactions
      WHERE guild_id = :guild AND kind = 'don' AND payer_id IS NOT NULL GROUP BY payer_id`, 1000),
  },
  {
    key: 'fortune', emoji: '💰', name: 'Fortune faite', description: 'Avoir un solde d’au moins 10 000.',
    holders: atLeast('SELECT user_id, balance AS n FROM accounts WHERE guild_id = :guild', 10000),
  },
  {
    key: 'aventurier', emoji: '🏅', name: 'Aventurier', description: 'Accomplir 50 quêtes du jour.',
    holders: atLeast('SELECT user_id, COUNT(*) AS n FROM daily_quests WHERE guild_id = :guild AND done = 1 GROUP BY user_id', 50),
  },
  {
    key: 'lanceur-fou', emoji: '🎲', name: 'Lanceur fou', description: 'Lancer les dés 500 fois.',
    holders: atLeast('SELECT user_id, COUNT(*) AS n FROM dice_rolls WHERE guild_id = :guild GROUP BY user_id', 500),
  },
  {
    key: 'critique-seance', emoji: '✨', name: 'Critique en séance', description: 'Faire un 20 naturel pendant une séance transcrite.',
    holders: atLeast(`SELECT user_id, COUNT(*) AS n FROM dice_rolls
      WHERE guild_id = :guild AND natural = 20 AND in_session = 1 GROUP BY user_id`, 1),
  },
  {
    key: 'roliste', emoji: '🎙️', name: 'Rôliste', description: 'Participer à 10 séances transcrites.',
    holders: atLeast(`SELECT p.user_id, COUNT(*) AS n FROM session_participants p
      JOIN transcription_sessions s ON s.id = p.session_id WHERE s.guild_id = :guild GROUP BY p.user_id`, 10),
  },
  {
    key: 'touche-a-tout', emoji: '🕹️', name: 'Touche-à-tout', description: 'Jouer au moins une fois à chaque jeu.',
    holders: atLeast(`SELECT user_id, COUNT(DISTINCT kind) AS n FROM (${PARTICIPATION(quoted(GROUPS.jeux))}) GROUP BY user_id`,
      GROUPS.jeux.length),
  },
  {
    key: 'casier', emoji: '🚨', name: 'Casier chargé', description: 'Recevoir 10 amendes.',
    holders: atLeast(`SELECT payer_id AS user_id, COUNT(*) AS n FROM transactions
      WHERE guild_id = :guild AND kind = 'amende' AND payer_id IS NOT NULL GROUP BY payer_id`, 10),
  },
  {
    key: 'vendredi-chanceux', emoji: '🍀', name: 'Vendredi chanceux', description: 'Gagner au moins 5 000 un vendredi 13.',
    holders: atLeast(`SELECT receiver_id AS user_id, MAX(amount) AS n FROM transactions
      WHERE guild_id = :guild AND kind = 'vendredi13' AND receiver_id IS NOT NULL GROUP BY receiver_id`, 5000),
  },
];

const ACHIEVEMENT_BY_KEY = new Map(ACHIEVEMENTS.map((achievement) => [achievement.key, achievement]));

// Débloque un succès ; true s'il est nouveau.
function unlockAchievement(db, {
  guildId, userId, key, now = Date.now(),
}) {
  if (!ACHIEVEMENT_BY_KEY.has(key)) throw new Error(`Succès inconnu : ${key}`);
  return db.prepare('INSERT OR IGNORE INTO achievements (guild_id, user_id, key, unlocked_at) VALUES (?, ?, ?, ?)')
    .run(guildId, userId, key, now).changes > 0;
}

// Vérifie les succès calculés du serveur (banque exclue) ; renvoie les nouveaux { userId, key }.
function settleAchievements(db, { guildId, bankId, now = Date.now() }) {
  const unlocked = [];
  for (const achievement of ACHIEVEMENTS) {
    if (!achievement.holders) continue;
    for (const userId of achievement.holders(db, guildId)) {
      if (!userId || userId === bankId) continue;
      if (unlockAchievement(db, {
        guildId, userId, key: achievement.key, now,
      })) unlocked.push({ userId, key: achievement.key });
    }
  }
  return unlocked;
}

// Succès d'un membre, dans l'ordre où il les a débloqués : définition + unlockedAt.
function achievementsOf(db, guildId, userId) {
  return db.prepare('SELECT key, unlocked_at FROM achievements WHERE guild_id = ? AND user_id = ? ORDER BY unlocked_at, rowid')
    .all(guildId, userId)
    .filter((row) => ACHIEVEMENT_BY_KEY.has(row.key))
    .map((row) => ({ ...ACHIEVEMENT_BY_KEY.get(row.key), unlockedAt: row.unlocked_at }));
}

// Succès de tous les membres du serveur : identifiant → définitions, dans l'ordre de déblocage.
function achievementsByMember(db, guildId) {
  const members = new Map();
  const rows = db.prepare('SELECT user_id, key FROM achievements WHERE guild_id = ? ORDER BY unlocked_at, rowid').all(guildId);
  for (const row of rows) {
    const achievement = ACHIEVEMENT_BY_KEY.get(row.key);
    if (!achievement) continue;
    if (!members.has(row.user_id)) members.set(row.user_id, []);
    members.get(row.user_id).push(achievement);
  }
  return members;
}

function unannounced(db, guildId) {
  return db.prepare('SELECT * FROM achievements WHERE guild_id = ? AND announced = 0 ORDER BY unlocked_at, rowid').all(guildId);
}

function markAnnounced(db, rows) {
  const update = db.prepare('UPDATE achievements SET announced = 1 WHERE guild_id = ? AND user_id = ? AND key = ?');
  for (const row of rows) update.run(row.guild_id, row.user_id, row.key);
}

module.exports = {
  ACHIEVEMENTS,
  ACHIEVEMENT_BY_KEY,
  unlockAchievement,
  settleAchievements,
  achievementsOf,
  achievementsByMember,
  unannounced,
  markAnnounced,
};
