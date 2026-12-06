// Historique des jets de dés en base (table dice_rolls) : enregistrement de chaque jet du serveur,
// statistiques par membre, classement de chance et titres du profil. Sans Discord, pour les tests.
const { luck, naturalD20, tier } = require('./outcome');

// Nombre de jets à partir duquel un membre entre dans le classement de chance (et ses titres).
const MIN_RANKED = 10;

// Dés tirés, terme par terme : { faces, sign, values, kept } (les nombres fixes ne sont pas gardés).
function diceJson(result) {
  return JSON.stringify(result.terms.filter((term) => term.faces).map((term) => ({
    faces: term.faces,
    sign: term.sign,
    values: term.dice.map((die) => die.value),
    kept: term.dice.map((die) => die.kept),
  })));
}

function recordRoll(db, {
  guildId, userId, name, result, label = '', inSession = false, now = Date.now(),
}) {
  db.prepare(`INSERT INTO dice_rolls
      (guild_id, user_id, name, notation, label, total, min, max, luck, natural, tier, dice, in_session, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(guildId, userId, name, result.notation, label ?? '', result.total, result.min, result.max,
      luck(result), naturalD20(result), tier(result), diceJson(result), inSession ? 1 : 0, now);
}

// Une ligne par membre depuis `since`, de la meilleure à la pire chance moyenne :
// { userId, name (le plus récent), count, luck, d20, nat20, nat1 } — la forme attendue par renderLuckChart.
function diceSummary(db, guildId, { since = 0 } = {}) {
  // SQLite : avec MAX(created_at), la colonne « name » est celle du jet le plus récent.
  return db.prepare(`SELECT user_id AS userId, name, MAX(created_at) AS last, COUNT(*) AS count, AVG(luck) AS luck,
      COUNT(natural) AS d20,
      SUM(CASE WHEN natural = 20 THEN 1 ELSE 0 END) AS nat20,
      SUM(CASE WHEN natural = 1 THEN 1 ELSE 0 END) AS nat1
    FROM dice_rolls WHERE guild_id = ? AND created_at >= ? GROUP BY user_id`)
    .all(guildId, since)
    .map(({ last, ...player }) => ({ ...player }))
    .sort((a, b) => b.luck - a.luck || b.count - a.count);
}

const ranked = (summary) => summary.filter((player) => player.count >= MIN_RANKED);

// Notation la plus utilisée ; à égalité, la plus récemment utilisée (rows : ordre chronologique).
function favoriteNotation(rows) {
  const counts = new Map();
  rows.forEach((row, i) => counts.set(row.notation, { notation: row.notation, count: (counts.get(row.notation)?.count ?? 0) + 1, last: i }));
  return [...counts.values()].reduce((best, entry) => (!best || entry.count > best.count
    || (entry.count === best.count && entry.last > best.last) ? entry : best), null);
}

// Statistiques détaillées d'un membre depuis `since`, ou null s'il n'a lancé aucun dé.
function memberDiceStats(db, guildId, userId, { since = 0 } = {}) {
  const rows = db.prepare('SELECT * FROM dice_rolls WHERE guild_id = ? AND user_id = ? AND created_at >= ? ORDER BY created_at, id')
    .all(guildId, userId, since);
  if (!rows.length) return null;
  const count = rows.length;
  const tiers = {};
  for (const row of rows) tiers[row.tier] = (tiers[row.tier] ?? 0) + 1;
  const naturals = rows.filter((row) => row.natural !== null).map((row) => row.natural);
  const rankedPlayers = ranked(diceSummary(db, guildId, { since }));
  const rank = rankedPlayers.findIndex((player) => player.userId === userId) + 1;
  const { notation, count: favoriteCount } = favoriteNotation(rows);
  return {
    name: rows[count - 1].name,
    count,
    luck: rows.reduce((sum, row) => sum + row.luck, 0) / count,
    inSession: rows.filter((row) => row.in_session).length,
    tiers,
    d20: {
      count: naturals.length,
      nat20: naturals.filter((value) => value === 20).length,
      nat1: naturals.filter((value) => value === 1).length,
      average: naturals.length ? naturals.reduce((sum, value) => sum + value, 0) / naturals.length : null,
    },
    // À égalité de chance, le jet le plus récent.
    best: rows.reduce((best, row) => (row.luck >= best.luck ? row : best)),
    worst: rows.reduce((worst, row) => (row.luck <= worst.luck ? row : worst)),
    favorite: { notation, count: favoriteCount },
    rank: rank || null,
    rankedCount: rankedPlayers.length,
  };
}

function recentRolls(db, guildId, userId, limit = 10) {
  return db.prepare('SELECT * FROM dice_rolls WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(guildId, userId, limit);
}

// Titres de dés du profil. Ceux de chance et de nombre de jets demandent au moins MIN_RANKED jets.
function diceTitles(summary, userId) {
  const me = summary.find((player) => player.userId === userId);
  if (!me) return [];
  const titles = [];
  const rankedPlayers = ranked(summary);
  if (me.count >= MIN_RANKED) {
    const luckValues = rankedPlayers.map((player) => player.luck);
    if (me.luck === Math.max(...luckValues)) titles.push('Béni des dés');
    else if (me.luck === Math.min(...luckValues)) titles.push('Maudit des dés');
  }
  const maxOf = (key) => Math.max(...summary.map((player) => player[key]));
  if (me.nat20 > 0 && me.nat20 === maxOf('nat20')) titles.push('Roi du critique');
  if (me.nat1 > 0 && me.nat1 === maxOf('nat1')) titles.push('Abonné au 1');
  if (me.count >= MIN_RANKED && me.count === maxOf('count')) titles.push('Lanceur compulsif');
  return titles;
}

module.exports = {
  MIN_RANKED, recordRoll, diceSummary, memberDiceStats, recentRolls, diceTitles,
};
