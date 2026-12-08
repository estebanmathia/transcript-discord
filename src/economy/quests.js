// Quêtes du jour : trois quêtes par membre et par jour, vérifiées sur les transactions de la journée.
// Chaque quête remplace une requête SQL stockée en base dans La Direction v2 par une fonction JavaScript.
const { GROUPS, RULES, label } = require('./kinds');
const { transfer } = require('./accounts');
const { randomInt } = require('./games');

const FIGHTS = GROUPS.affrontements;
const between = (tx, a, b) => (tx.payer_id === a && tx.receiver_id === b) || (tx.payer_id === b && tx.receiver_id === a);

// text(q, f) : description ; f.money(n) formate un montant, f.name(id) donne le nom d'un membre.
// value(q, day) : progression ; day = { transactions, richest, poorest } pour la journée en cours.
const QUESTS = [
  {
    key: 'victoires',
    name: 'Winner winner chicken dinner',
    gain: 50,
    target: 5,
    group: 'affrontements',
    opponent: true,
    text: (q, f) => `Gagne 5 fois en ${label(q.kind)} contre ${f.name(q.against_id)}.`,
    value: (q, day) => day.transactions.filter((tx) => tx.kind === q.kind
      && tx.payer_id === q.against_id && tx.receiver_id === q.user_id).length,
  },
  {
    key: 'david-goliath',
    name: 'David contre Goliath',
    gain: 10,
    target: 1,
    text: () => 'Affronte le membre le plus riche du serveur en duel ou à pierre-feuille-ciseaux.',
    value: (q, day) => (day.richest && day.richest !== q.user_id
      ? day.transactions.filter((tx) => FIGHTS.includes(tx.kind) && between(tx, q.user_id, day.richest)).length
      : 0),
  },
  {
    key: 'relooking',
    name: 'Relooking',
    gain: 50,
    target: 1,
    text: () => 'Achète une personnalisation avec /description ou /couleur.',
    value: (q, day) => day.transactions.filter((tx) => tx.kind === 'personnalisation' && tx.payer_id === q.user_id).length,
  },
  {
    key: 'amour-du-jeu-1',
    name: 'L’amour du jeu I',
    gain: 30,
    target: 1,
    text: (q, f) => `Perds une mise d’au moins ${f.money(100)} au bounto.`,
    value: (q, day) => day.transactions.filter((tx) => tx.kind === 'bounto' && tx.payer_id === q.user_id && tx.amount >= 100).length,
  },
  {
    key: 'amour-du-jeu-2',
    name: 'L’amour du jeu II',
    gain: 300,
    target: 1,
    text: (q, f) => `Perds une mise d’au moins ${f.money(1000)} au bounto.`,
    value: (q, day) => day.transactions.filter((tx) => tx.kind === 'bounto' && tx.payer_id === q.user_id && tx.amount >= 1000).length,
  },
  {
    key: 'accro-1',
    name: 'Accro aux jeux I',
    gain: 10,
    target: 5,
    group: 'jeux',
    text: (q) => `Joue au moins 5 fois : ${label(q.kind)}.`,
    value: (q, day) => day.transactions.filter((tx) => tx.kind === q.kind
      && (tx.payer_id === q.user_id || tx.receiver_id === q.user_id)).length,
  },
  {
    key: 'accro-2',
    name: 'Accro aux jeux II',
    gain: 50,
    target: 10,
    group: 'jeux',
    text: (q) => `Joue au moins 10 fois : ${label(q.kind)}.`,
    value: (q, day) => day.transactions.filter((tx) => tx.kind === q.kind
      && (tx.payer_id === q.user_id || tx.receiver_id === q.user_id)).length,
  },
  {
    key: 'generosite',
    name: 'Générosité mal placée',
    gain: 50,
    target: 1,
    text: () => 'Perds contre le membre le plus pauvre du serveur en duel ou à pierre-feuille-ciseaux.',
    value: (q, day) => (day.poorest && day.poorest !== q.user_id
      ? day.transactions.filter((tx) => FIGHTS.includes(tx.kind) && tx.payer_id === q.user_id && tx.receiver_id === day.poorest).length
      : 0),
  },
  {
    key: 'bourgeois-1',
    name: 'Bourgeois I',
    gain: 10,
    target: 100,
    text: (q, f) => `Gagne au moins ${f.money(100)} aujourd’hui (bilan de la journée).`,
    value: (q, day) => netGain(day.transactions, q.user_id),
  },
  {
    key: 'bourgeois-2',
    name: 'Bourgeois II',
    gain: 100,
    target: 1000,
    text: (q, f) => `Gagne au moins ${f.money(1000)} aujourd’hui (bilan de la journée).`,
    value: (q, day) => netGain(day.transactions, q.user_id),
  },
  {
    key: 'main-sur-le-coeur',
    name: 'Main sur le cœur',
    gain: 200,
    target: 200,
    text: (q, f) => `Donne au moins ${f.money(200)} à d’autres membres avec /payer.`,
    value: (q, day) => day.transactions.filter((tx) => tx.kind === 'don' && tx.payer_id === q.user_id)
      .reduce((sum, tx) => sum + tx.amount, 0),
  },
  {
    key: 'rattus',
    name: 'Rattus',
    gain: 50,
    target: 7,
    text: () => 'Récupère plus de 6 gains dans la journée (/daily, /heure…).',
    value: (q, day) => day.transactions.filter((tx) => GROUPS.gains.includes(tx.kind) && tx.receiver_id === q.user_id).length,
  },
];

const byKey = new Map(QUESTS.map((quest) => [quest.key, quest]));

function netGain(transactions, userId) {
  return transactions.reduce((sum, tx) => {
    if (tx.receiver_id === userId) return sum + tx.amount;
    if (tx.payer_id === userId) return sum - tx.amount;
    return sum;
  }, 0);
}

function questsOf(db, guildId, userId, day) {
  return db.prepare('SELECT * FROM daily_quests WHERE guild_id = ? AND user_id = ? AND day = ? ORDER BY id')
    .all(guildId, userId, day);
}

// Tire les quêtes du jour d'un membre s'il n'en a pas encore (quêtes distinctes, adversaire parmi les membres).
function generateQuests(db, {
  guildId, userId, day, players, random = Math.random,
}) {
  if (questsOf(db, guildId, userId, day).length) return false;
  const others = players.filter((id) => id !== userId);
  const pool = QUESTS.filter((quest) => !quest.opponent || others.length);
  const insert = db.prepare('INSERT INTO daily_quests (guild_id, user_id, day, quest_key, kind, against_id) VALUES (?, ?, ?, ?, ?, ?)');
  for (let i = 0; i < RULES.questsPerDay && pool.length; i++) {
    const [quest] = pool.splice(randomInt(0, pool.length - 1, random), 1);
    const kinds = quest.group ? GROUPS[quest.group] : null;
    const kind = kinds ? kinds[randomInt(0, kinds.length - 1, random)] : null;
    const against = quest.opponent ? others[randomInt(0, others.length - 1, random)] : null;
    insert.run(guildId, userId, day, quest.key, kind, against);
  }
  return true;
}

function ensureDailyQuests(db, {
  guildId, day, players, random,
}) {
  for (const userId of players) {
    generateQuests(db, {
      guildId, userId, day, players, random,
    });
  }
}

// Données de la journée partagées par toutes les quêtes du serveur.
function loadDay(db, { guildId, since, bankId }) {
  const transactions = db.prepare('SELECT * FROM transactions WHERE guild_id = ? AND created_at >= ? ORDER BY created_at, id')
    .all(guildId, since);
  const ranked = db.prepare('SELECT user_id FROM accounts WHERE guild_id = ? AND user_id <> ? ORDER BY balance DESC, created_at')
    .all(guildId, bankId ?? '');
  return {
    transactions,
    richest: ranked[0]?.user_id ?? null,
    poorest: ranked.length > 1 ? ranked[ranked.length - 1].user_id : null,
  };
}

// Quête enregistrée + définition + progression.
function evaluate(row, day) {
  const quest = byKey.get(row.quest_key);
  if (!quest) return null;
  const value = quest.value(row, day);
  return {
    row, quest, value, target: quest.target, complete: Boolean(row.done) || value >= quest.target,
  };
}

// Valide les quêtes terminées (toutes celles du serveur, ou d'un seul membre) et verse leur récompense.
// Renvoie la liste des quêtes validées à l'instant.
function settleQuests(db, {
  guildId, day, since, bankId, userId, now = Date.now(),
}) {
  const rows = userId
    ? questsOf(db, guildId, userId, day).filter((row) => !row.done)
    : db.prepare('SELECT * FROM daily_quests WHERE guild_id = ? AND day = ? AND done = 0').all(guildId, day);
  if (!rows.length) return [];
  const today = loadDay(db, { guildId, since, bankId });
  const completed = [];
  const lastOf = new Map(); // membre → dernière quête validée à l'instant
  for (const row of rows) {
    const result = evaluate(row, today);
    if (!result?.complete) continue;
    if (!db.prepare('UPDATE daily_quests SET done = 1 WHERE id = ? AND done = 0').run(row.id).changes) continue;
    transfer(db, {
      guildId, receiverId: row.user_id, kind: 'quete', amount: result.quest.gain, now,
    });
    completed.push(result);
    lastOf.set(row.user_id, result);
  }
  // Bonus des quêtes du jour : versé par l'appel qui valide la dernière quête restante, donc une seule fois
  // (une quête ne passe à done qu'une fois, et les appels suivants ne valident plus rien pour ce membre).
  for (const [userId, result] of lastOf) {
    if (!questsOf(db, guildId, userId, day).every((row) => row.done)) continue;
    transfer(db, {
      guildId, receiverId: userId, kind: 'quete', amount: RULES.questBonus, now,
    });
    result.bonus = RULES.questBonus;
  }
  return completed;
}

// Quêtes du jour d'un membre avec leur progression (pour /quetes).
function questBoard(db, {
  guildId, userId, day, since, bankId,
}) {
  const today = loadDay(db, { guildId, since, bankId });
  return questsOf(db, guildId, userId, day).map((row) => evaluate(row, today)).filter(Boolean);
}

module.exports = {
  QUESTS, generateQuests, ensureDailyQuests, settleQuests, questBoard, questsOf, netGain,
};
