// Titres affichés dans le profil, calculés à partir de l'historique des transactions du serveur.
const { GROUPS, label } = require('./kinds');

const MASTERY = [
  { name: 'Novice', count: 10 },
  { name: 'Apprenti', count: 50 },
  { name: 'Expert', count: 100 },
  { name: 'Maître', count: 500 },
  { name: 'Dieu vivant', count: 1000 },
];

function wealthTitle(balance) {
  if (balance < 0) return 'Endetté';
  if (balance === 0) return 'Flambeur';
  if (balance < 200) return 'Fauché';
  if (balance < 1000) return 'Plébéien';
  if (balance < 2000) return 'Paysan';
  if (balance < 5000) return 'Jeune entrepreneur';
  if (balance < 10000) return 'Bourgeois';
  if (balance < 100000) return 'Ultra riche';
  return 'Roi Midas';
}

function fineTitle(count) {
  if (count === 0) return 'Citoyen modèle';
  if (count < 10) return 'Petite frappe';
  if (count < 50) return 'Récidiviste';
  if (count < 100) return 'Délinquant';
  if (count < 150) return 'Criminel recherché';
  if (count < 200) return 'Danger public';
  return 'Hors de contrôle';
}

// Agrégats SQL : une ligne par (type, payeur, bénéficiaire) avec le nombre et le plus gros montant.
function loadAggregates(db, guildId) {
  return db.prepare(`SELECT kind, payer_id, receiver_id, COUNT(*) AS n, MAX(amount) AS max_amount
    FROM transactions WHERE guild_id = ? GROUP BY kind, payer_id, receiver_id`).all(guildId);
}

// Compteurs par membre pour les types donnés : { paid, received, total }.
function countsByUser(aggregates, kinds, players) {
  const counts = new Map(players.map((id) => [id, { paid: 0, received: 0, total: 0 }]));
  for (const row of aggregates) {
    if (!kinds.includes(row.kind)) continue;
    for (const [id, side] of [[row.payer_id, 'paid'], [row.receiver_id, 'received']]) {
      const entry = id && counts.get(id);
      if (!entry) continue;
      entry[side] += row.n;
      entry.total += row.n;
    }
  }
  return counts;
}

const maxOf = (counts, key) => Math.max(0, ...[...counts.values()].map((entry) => entry[key]));
const minOf = (counts, key) => Math.min(...[...counts.values()].map((entry) => entry[key]));

// Groupe (payeur, bénéficiaire) du plus gros montant d'un type.
function biggest(aggregates, kind) {
  return aggregates.filter((row) => row.kind === kind)
    .reduce((best, row) => (!best || row.max_amount > best.max_amount ? row : best), null);
}

// players : identifiants des membres qui ont un compte (hors banque).
function titlesFor({
  userId, balance, players, aggregates,
}) {
  const titles = [wealthTitle(balance)];

  const donations = [...countsByUser(aggregates, ['don'], players).entries()]
    .filter(([, entry]) => entry.paid > 0)
    .sort((a, b) => b[1].paid - a[1].paid);
  if (donations[0]?.[0] === userId) titles.push('Cœur sur la main');
  else if (donations.length > 1 && donations[donations.length - 1][0] === userId) titles.push('Grippe-sou');

  const duels = countsByUser(aggregates, ['duel'], players);
  const me = duels.get(userId);
  if (me && maxOf(duels, 'total') > 0) {
    if (me.total === maxOf(duels, 'total')) titles.push('Maître dueliste');
    else if (me.total === minOf(duels, 'total')) titles.push('Pacifiste');
    if (maxOf(duels, 'paid') > 0 && me.paid === maxOf(duels, 'paid')) titles.push('Expert en seum');
    else if (maxOf(duels, 'received') > 0 && me.received === maxOf(duels, 'received')) titles.push('Guerrier légendaire');
  }

  const bigDuel = biggest(aggregates, 'duel');
  if (bigDuel?.receiver_id === userId) titles.push('Extorcator');
  else if (bigDuel?.payer_id === userId) titles.push('Ruiné en un jour');

  const bigBounto = biggest(aggregates, 'bounto');
  if (bigBounto && (bigBounto.payer_id === userId || bigBounto.receiver_id === userId)) titles.push('L’audace incarnée');

  const roulette = countsByUser(aggregates, ['roulette', 'maxroulette'], players);
  if (maxOf(roulette, 'total') > 0 && roulette.get(userId)?.total === maxOf(roulette, 'total')) titles.push('Accro au jeu');

  const fines = countsByUser(aggregates, ['amende'], players);
  const myFines = fines.get(userId)?.paid ?? 0;
  const topFined = maxOf(fines, 'paid') > 0 && myFines === maxOf(fines, 'paid');
  titles.push(`${fineTitle(myFines)}${topFined ? ' : Al Capone' : ''}`);

  for (const kind of [...GROUPS.jeux, ...GROUPS.affrontements]) {
    const played = countsByUser(aggregates, [kind], [userId]).get(userId).total;
    const level = MASTERY.filter((step) => played >= step.count).pop();
    if (level) titles.push(`${level.name} (${label(kind)})`);
  }
  return titles;
}

// Rang de maîtrise d'un titre (« Maître (roulette) » → 3), ou -1 si ce n'est pas un titre de maîtrise.
const masteryRank = (title) => MASTERY.findIndex((step) => title.startsWith(`${step.name} (`));
const isMastery = (title) => masteryRank(title) >= 0;

// Plus haute maîtrise parmi les titres (la première en cas d'égalité), ou null.
function bestMastery(titles) {
  return titles.filter(isMastery).reduce((best, title) => (best === null || masteryRank(title) > masteryRank(best) ? title : best), null);
}

module.exports = {
  wealthTitle, fineTitle, loadAggregates, titlesFor, isMastery, bestMastery,
};
