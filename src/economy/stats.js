// Statistiques : victoires/défaites, gains (moyenne, médiane, écart type…), séries, adversaires et classement.

// Transactions d'un type impliquant le membre, de la plus ancienne à la plus récente.
function userTransactions(db, guildId, userId, kind) {
  return db.prepare(`SELECT * FROM transactions WHERE guild_id = ? AND kind = ? AND (payer_id = ? OR receiver_id = ?)
    ORDER BY created_at, id`).all(guildId, kind, userId, userId);
}

// Résumé d'une série de nombres, comme pandas.describe() (écart type d'échantillon). null si vide.
function summarize(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const mean = sorted.reduce((sum, value) => sum + value, 0) / count;
  const middle = Math.floor(count / 2);
  const median = count % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  const std = count > 1
    ? Math.sqrt(sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (count - 1))
    : null;
  return {
    count, mean, min: sorted[0], max: sorted[count - 1], median, std,
  };
}

// Meilleure série de victoires et série en cours (outcomes : booléens dans l'ordre chronologique).
function streaks(outcomes) {
  let best = 0;
  let run = 0;
  for (const won of outcomes) {
    run = won ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { best, current: run };
}

// Statistiques d'un membre sur un type de transaction : reçu = victoire, payé = défaite.
function gameStats(rows, userId) {
  const outcomes = [];
  const amounts = [];
  const opponents = new Map();
  for (const row of rows) {
    const won = row.receiver_id === userId;
    outcomes.push(won);
    amounts.push(won ? row.amount : -row.amount);
    const other = won ? row.payer_id : row.receiver_id;
    if (other && other !== userId) {
      const entry = opponents.get(other) ?? { id: other, win: 0, lose: 0, total: 0 };
      entry[won ? 'win' : 'lose']++;
      entry.total++;
      opponents.set(other, entry);
    }
  }
  const win = outcomes.filter(Boolean).length;
  return {
    win,
    lose: outcomes.length - win,
    total: outcomes.length,
    gains: summarize(amounts),
    streak: streaks(outcomes),
    opponents: [...opponents.values()].sort((a, b) => b.total - a.total),
  };
}

function memberGameStats(db, guildId, userId, kind) {
  return gameStats(userTransactions(db, guildId, userId, kind), userId);
}

// Victoires, défaites et total sans le détail (affiché avant un duel).
function record(db, guildId, userId, kind) {
  const row = db.prepare(`SELECT
      SUM(CASE WHEN receiver_id = ? THEN 1 ELSE 0 END) AS win,
      SUM(CASE WHEN payer_id = ? THEN 1 ELSE 0 END) AS lose
    FROM transactions WHERE guild_id = ? AND kind = ? AND (payer_id = ? OR receiver_id = ?)`)
    .get(userId, userId, guildId, kind, userId, userId);
  const win = row.win ?? 0;
  const lose = row.lose ?? 0;
  return { win, lose, total: win + lose };
}

// Membres du serveur (hors banque) du plus riche au plus pauvre, avec le bilan depuis `since`
// et leur part de la richesse totale.
function leaderboard(db, guildId, bankId, since) {
  const rows = db.prepare(`SELECT a.user_id, a.name, a.balance, a.color, a.title,
      COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.guild_id = a.guild_id AND t.receiver_id = a.user_id AND t.created_at >= ?), 0)
      - COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.guild_id = a.guild_id AND t.payer_id = a.user_id AND t.created_at >= ?), 0) AS diff
    FROM accounts a WHERE a.guild_id = ? AND a.user_id <> ? ORDER BY a.balance DESC, a.created_at`)
    .all(since, since, guildId, bankId ?? '');
  const total = rows.reduce((sum, row) => sum + Math.max(row.balance, 0), 0);
  return rows.map((row, i) => ({
    ...row,
    rank: i + 1,
    share: total > 0 ? Math.max(row.balance, 0) / total : 0,
  }));
}

module.exports = {
  userTransactions, summarize, streaks, gameStats, memberGameStats, record, leaderboard,
};
