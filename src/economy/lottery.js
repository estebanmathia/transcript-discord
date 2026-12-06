// Loterie quotidienne : la cagnotte (part versée à la banque par chaque /heure du jour) revient à un membre
// tiré au sort, avec autant de chances que de /heure récupérées dans la journée.
const { transfer, balanceOf } = require('./accounts');
const { weightedPick } = require('./games');

function runLottery(db, {
  guildId, bankId, since, random = Math.random, now = Date.now(),
}) {
  const rows = db.prepare(`SELECT receiver_id, COUNT(*) AS n, SUM(amount) AS total FROM transactions
    WHERE guild_id = ? AND kind = 'heure' AND created_at >= ? AND receiver_id IS NOT NULL GROUP BY receiver_id`)
    .all(guildId, since);
  const pot = rows.find((row) => row.receiver_id === bankId)?.total ?? 0;
  const entries = rows.filter((row) => row.receiver_id !== bankId).map((row) => ({ id: row.receiver_id, weight: row.n }));
  const amount = Math.min(pot, balanceOf(db, guildId, bankId));
  if (!entries.length || amount <= 0) return null;
  const winner = weightedPick(entries, random);
  transfer(db, {
    guildId, payerId: bankId, receiverId: winner.id, kind: 'loterie', amount, now,
  });
  return {
    winnerId: winner.id, amount, tickets: winner.weight, participants: entries.length,
  };
}

module.exports = { runLottery };
