// Sécurité des paiements : mot de passe haché (scrypt + sel) et plafond en pourcentage du solde.
const crypto = require('node:crypto');

const DEFAULT_PERCENT = 50;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 32);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(salt, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// Un paiement doit être confirmé quand un mot de passe est défini et que le montant atteint le plafond.
function needsPassword(account, amount) {
  if (!account?.security_hash) return false;
  return amount >= (account.balance * account.security_percent) / 100;
}

// Pourcentage saisi dans la modale : entier de 0 à 100, sinon la valeur par défaut.
function parsePercent(text) {
  const value = String(text ?? '').trim();
  if (!/^\d{1,3}$/.test(value) || Number(value) > 100) return { percent: DEFAULT_PERCENT, valid: false };
  return { percent: Number(value), valid: true };
}

module.exports = {
  DEFAULT_PERCENT, hashPassword, verifyPassword, needsPassword, parsePercent,
};
