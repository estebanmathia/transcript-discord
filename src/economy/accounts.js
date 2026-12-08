// Comptes et transactions : solde, transferts atomiques, amendes, verrou et paiements en attente.
// La banque d'un serveur est le compte du bot dans ce serveur (son identifiant Discord est passé en paramètre).
const { inTransaction } = require('./db');
const { startOfDay } = require('./time');
const { roundHalfEven } = require('./games');

// Paiements confirmés par mot de passe en cours : « serveur:membre ». Gardé en mémoire pour qu'un
// redémarrage du bot ne laisse jamais un compte bloqué.
const pending = new Set();
const pendingKey = (guildId, userId) => `${guildId}:${userId}`;

function setPending(guildId, userId, on) {
  if (on) pending.add(pendingKey(guildId, userId));
  else pending.delete(pendingKey(guildId, userId));
}

const isPending = (guildId, userId) => pending.has(pendingKey(guildId, userId));

// Parties solo en cours (mines, blackjack…) : la mise doit rester disponible jusqu'au règlement, donc le
// joueur ne peut ni payer ni lancer un autre jeu entre-temps. Gardé en mémoire, comme `pending`.
const playing = new Set();

function setPlaying(guildId, userId, on) {
  if (on) playing.add(pendingKey(guildId, userId));
  else playing.delete(pendingKey(guildId, userId));
}

const isPlaying = (guildId, userId) => playing.has(pendingKey(guildId, userId));

// Crée le compte s'il n'existe pas et met à jour le nom affiché quand il est fourni.
function ensureAccount(db, guildId, userId, name, now = Date.now()) {
  db.prepare('INSERT OR IGNORE INTO accounts (guild_id, user_id, name, created_at) VALUES (?, ?, ?, ?)')
    .run(guildId, userId, name ?? '', now);
  if (name) db.prepare('UPDATE accounts SET name = ? WHERE guild_id = ? AND user_id = ? AND name <> ?').run(name, guildId, userId, name);
  return getAccount(db, guildId, userId);
}

function getAccount(db, guildId, userId) {
  return db.prepare('SELECT * FROM accounts WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ?? null;
}

const balanceOf = (db, guildId, userId) => getAccount(db, guildId, userId)?.balance ?? 0;

// Identifiants des membres qui ont un compte sur le serveur, banque exclue.
function listMembers(db, guildId, bankId) {
  return db.prepare('SELECT user_id FROM accounts WHERE guild_id = ? AND user_id <> ? ORDER BY created_at')
    .all(guildId, bankId ?? '').map((row) => row.user_id);
}

// Un membre peut-il miser ou payer ? Pas de dette, compte non bloqué, aucun paiement en attente ni partie en cours.
function canPay(db, guildId, userId) {
  if (isPlaying(guildId, userId)) return false;
  const account = getAccount(db, guildId, userId);
  if (!account) return true;
  return !account.locked && account.balance >= 0 && !isPending(guildId, userId);
}

// Déplace `amount` du payeur vers le bénéficiaire (null = système). Refuse si le payeur n'a pas assez,
// sauf avec `allowDebt` (amendes). Le solde est vérifié et modifié dans la même transaction SQL.
function transfer(db, {
  guildId, payerId = null, receiverId = null, channelId = null, kind, amount, allowDebt = false, now = Date.now(),
}) {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError(`Montant invalide : ${amount}`);
  return inTransaction(db, () => {
    for (const id of [payerId, receiverId]) {
      if (id) db.prepare('INSERT OR IGNORE INTO accounts (guild_id, user_id, created_at) VALUES (?, ?, ?)').run(guildId, id, now);
    }
    if (payerId && !allowDebt && balanceOf(db, guildId, payerId) < amount) return false;
    db.prepare('INSERT INTO transactions (guild_id, payer_id, receiver_id, channel_id, kind, amount, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(guildId, payerId, receiverId, channelId, kind, amount, now);
    if (payerId) db.prepare('UPDATE accounts SET balance = balance - ? WHERE guild_id = ? AND user_id = ?').run(amount, guildId, payerId);
    if (receiverId) db.prepare('UPDATE accounts SET balance = balance + ? WHERE guild_id = ? AND user_id = ?').run(amount, guildId, receiverId);
    return true;
  });
}

// Nombre de transactions correspondant aux critères (depuis `since`, en millisecondes).
function countTransactions(db, {
  guildId, payerId, receiverId, kind, since = 0,
}) {
  const clauses = ['guild_id = ?', 'created_at >= ?'];
  const params = [guildId, since];
  if (payerId !== undefined) { clauses.push('payer_id IS ?'); params.push(payerId); }
  if (receiverId !== undefined) { clauses.push('receiver_id IS ?'); params.push(receiverId); }
  if (kind !== undefined) { clauses.push('kind = ?'); params.push(kind); }
  return db.prepare(`SELECT COUNT(*) AS n FROM transactions WHERE ${clauses.join(' AND ')}`).get(...params).n;
}

// Coût de la (n+1)ᵉ amende du jour : 3, puis ×1,5 à chaque nouvelle amende (arrondi comme en Python).
function fineCost(previousFines) {
  let cost = 3;
  for (let i = 0; i < previousFines; i++) cost = roundHalfEven(cost * 1.5);
  return cost;
}

// Amende versée à la banque, même si elle endette le membre ; un compte endetté est bloqué.
function fine(db, {
  guildId, userId, bankId, channelId = null, now = Date.now(),
}) {
  const count = countTransactions(db, {
    guildId, payerId: userId, kind: 'amende', since: startOfDay(new Date(now)),
  });
  const cost = fineCost(count);
  transfer(db, {
    guildId, payerId: userId, receiverId: bankId, channelId, kind: 'amende', amount: cost, allowDebt: true, now,
  });
  const inDebt = balanceOf(db, guildId, userId) < 0;
  if (inDebt) db.prepare('UPDATE accounts SET locked = 1 WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
  return { count, cost, next: fineCost(count + 1), inDebt };
}

// Annule la dernière amende du jour du membre (et rend l'argent). Renvoie false s'il n'en a pas.
function removeLastFine(db, { guildId, userId, now = Date.now() }) {
  const last = db.prepare(`SELECT * FROM transactions WHERE guild_id = ? AND payer_id = ? AND kind = 'amende' AND created_at >= ?
    ORDER BY created_at DESC, id DESC LIMIT 1`).get(guildId, userId, startOfDay(new Date(now)));
  if (!last) return false;
  inTransaction(db, () => {
    db.prepare('DELETE FROM transactions WHERE id = ?').run(last.id);
    db.prepare('UPDATE accounts SET balance = balance + ? WHERE guild_id = ? AND user_id = ?').run(last.amount, guildId, last.payer_id);
    if (last.receiver_id) db.prepare('UPDATE accounts SET balance = balance - ? WHERE guild_id = ? AND user_id = ?').run(last.amount, guildId, last.receiver_id);
  });
  return true;
}

function unlock(db, guildId, userId) {
  db.prepare('UPDATE accounts SET locked = 0 WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
}

const PROFILE_FIELDS = new Set(['description', 'color', 'security_percent', 'security_hash', 'title']);

function updateProfile(db, guildId, userId, fields) {
  const keys = Object.keys(fields).filter((key) => PROFILE_FIELDS.has(key));
  if (!keys.length) return;
  const assignments = keys.map((key) => key + ' = ?').join(', ');
  db.prepare(`UPDATE accounts SET ${assignments} WHERE guild_id = ? AND user_id = ?`)
    .run(...keys.map((key) => fields[key]), guildId, userId);
}

module.exports = {
  ensureAccount,
  getAccount,
  balanceOf,
  listMembers,
  canPay,
  setPending,
  isPending,
  setPlaying,
  isPlaying,
  transfer,
  countTransactions,
  fineCost,
  fine,
  removeLastFine,
  unlock,
  updateProfile,
};
