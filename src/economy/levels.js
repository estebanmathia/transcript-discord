// Niveaux : l'XP est calculée à partir de l'historique du serveur (parties, /daily, quêtes, jets de dés, séances de
// jeu de rôle et succès), sans compteur à tenir à jour. Chaque passage de niveau rapporte une récompense, versée par la
// tâche minute (settleLevels) ; `accounts.level_rewarded` retient le dernier niveau récompensé.
const { GROUPS, RULES } = require('./kinds');
const { transfer } = require('./accounts');

const GAME_KINDS = [...GROUPS.jeux, ...GROUPS.affrontements];
const DAY = "date(created_at / 1000, 'unixepoch', 'localtime')"; // jour local, comme economy/time.js

// XP nécessaire pour atteindre le niveau `level` (niveau 1 : 0 XP).
const levelThreshold = (level) => RULES.levels.base * level * (level - 1);

// Niveau atteint avec `xp`, bornes du niveau et progression vers le suivant (de 0 à 1).
function levelOf(xp) {
  let level = 1;
  while (xp >= levelThreshold(level + 1)) level++;
  const current = levelThreshold(level);
  const next = levelThreshold(level + 1);
  return {
    level, xp, current, next, progress: (xp - current) / (next - current),
  };
}

// Titre de palier (« Vétéran ») du niveau, ou null avant le premier palier.
function levelTitle(level) {
  return RULES.levels.titles.filter(([minimum]) => level >= minimum).pop()?.[1] ?? null;
}

// « ▰▰▰▰▱▱▱▱▱▱ »
function progressBar(progress, size = 10) {
  const filled = Math.max(0, Math.min(size, Math.floor(progress * size)));
  return '▰'.repeat(filled) + '▱'.repeat(size - filled);
}

const EMPTY = () => ({
  games: 0, daily: 0, quests: 0, dice: 0, sessions: 0, achievements: 0, total: 0,
});

// XP de chaque membre du serveur (banque exclue) : identifiant → détail par source et total.
function xpByMember(db, guildId, bankId) {
  const { xp } = RULES.levels;
  const members = new Map();
  const add = (userId, source, amount) => {
    if (!userId || userId === bankId || !amount) return;
    if (!members.has(userId)) members.set(userId, EMPTY());
    const entry = members.get(userId);
    entry[source] += amount;
    entry.total += amount;
  };
  const kinds = GAME_KINDS.map(() => '?').join(', ');

  // Parties : chaque transaction de jeu compte pour les membres impliqués, avec un plafond par jour.
  const games = db.prepare(`SELECT user_id, COUNT(*) AS n FROM (
      SELECT payer_id AS user_id, ${DAY} AS day FROM transactions WHERE guild_id = ? AND kind IN (${kinds}) AND payer_id IS NOT NULL
      UNION ALL
      SELECT receiver_id, ${DAY} FROM transactions WHERE guild_id = ? AND kind IN (${kinds}) AND receiver_id IS NOT NULL
    ) GROUP BY user_id, day`).all(guildId, ...GAME_KINDS, guildId, ...GAME_KINDS);
  for (const row of games) add(row.user_id, 'games', Math.min(row.n * xp.game, xp.gameDailyCap));

  const daily = db.prepare(`SELECT receiver_id AS user_id, COUNT(*) AS n FROM transactions
    WHERE guild_id = ? AND kind = 'daily' AND receiver_id IS NOT NULL GROUP BY receiver_id`).all(guildId);
  for (const row of daily) add(row.user_id, 'daily', row.n * xp.daily);

  const quests = db.prepare('SELECT user_id, COUNT(*) AS n FROM daily_quests WHERE guild_id = ? AND done = 1 GROUP BY user_id')
    .all(guildId);
  for (const row of quests) add(row.user_id, 'quests', row.n * xp.quest);

  const dice = db.prepare(`SELECT user_id, COUNT(*) AS n FROM dice_rolls WHERE guild_id = ? GROUP BY user_id, ${DAY}`).all(guildId);
  for (const row of dice) add(row.user_id, 'dice', Math.min(row.n * xp.roll, xp.rollDailyCap));

  const sessions = db.prepare(`SELECT p.user_id, COUNT(*) AS n FROM session_participants p
    JOIN transcription_sessions s ON s.id = p.session_id WHERE s.guild_id = ? GROUP BY p.user_id`).all(guildId);
  for (const row of sessions) add(row.user_id, 'sessions', row.n * xp.session);

  const achievements = db.prepare('SELECT user_id, COUNT(*) AS n FROM achievements WHERE guild_id = ? GROUP BY user_id').all(guildId);
  for (const row of achievements) add(row.user_id, 'achievements', row.n * xp.achievement);

  return members;
}

// Récompense totale du passage du niveau `from` au niveau `to` (reward × L pour chaque niveau L gagné).
function levelReward(from, to) {
  let total = 0;
  for (let level = from + 1; level <= to; level++) total += RULES.levels.reward * level;
  return total;
}

// Verse les récompenses des niveaux gagnés par les membres qui ont un compte et renvoie les passages de niveau
// { userId, from, to, gain }. Un compte jamais calculé (level_rewarded à NULL : comptes antérieurs aux niveaux)
// prend son niveau actuel sans récompense ni annonce, pour éviter une avalanche au déploiement.
function settleLevels(db, { guildId, bankId, now = Date.now() }) {
  const xp = xpByMember(db, guildId, bankId);
  const accounts = db.prepare('SELECT user_id, level_rewarded FROM accounts WHERE guild_id = ? AND user_id <> ?')
    .all(guildId, bankId ?? '');
  const update = db.prepare('UPDATE accounts SET level_rewarded = ? WHERE guild_id = ? AND user_id = ? AND level_rewarded IS ?');
  const ups = [];
  for (const account of accounts) {
    const { level } = levelOf(xp.get(account.user_id)?.total ?? 0);
    const from = account.level_rewarded;
    if (from !== null && level <= from) continue;
    // La condition sur l'ancienne valeur évite de payer deux fois si deux calculs se chevauchent.
    if (!update.run(level, guildId, account.user_id, from).changes || from === null) continue;
    const gain = levelReward(from, level);
    transfer(db, {
      guildId, receiverId: account.user_id, kind: 'niveau', amount: gain, now,
    });
    ups.push({
      userId: account.user_id, from, to: level, gain,
    });
  }
  return ups;
}

module.exports = {
  levelThreshold, levelOf, levelTitle, progressBar, xpByMember, levelReward, settleLevels,
};
