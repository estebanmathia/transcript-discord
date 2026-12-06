const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hashPassword, verifyPassword, needsPassword, parsePercent,
} = require('../src/economy/security');

test('mot de passe haché avec un sel, vérifiable', () => {
  const stored = hashPassword('secret');
  assert.notEqual(stored, hashPassword('secret'), 'sel aléatoire');
  assert.equal(verifyPassword('secret', stored), true);
  assert.equal(verifyPassword('Secret', stored), false);
  assert.equal(verifyPassword('secret', null), false);
  assert.equal(verifyPassword('secret', 'abimé'), false);
});

test('confirmation demandée à partir du plafond, seulement avec un mot de passe', () => {
  const account = { balance: 200, security_percent: 50, security_hash: 'x' };
  assert.equal(needsPassword(account, 99), false);
  assert.equal(needsPassword(account, 100), true);
  assert.equal(needsPassword({ ...account, security_hash: null }, 200), false);
  assert.equal(needsPassword({ ...account, security_percent: 0 }, 1), true);
});

test('pourcentage : entier de 0 à 100, sinon 50', () => {
  assert.deepEqual(parsePercent('30'), { percent: 30, valid: true });
  assert.deepEqual(parsePercent(' 100 '), { percent: 100, valid: true });
  assert.deepEqual(parsePercent('101'), { percent: 50, valid: false });
  assert.deepEqual(parsePercent('abc'), { percent: 50, valid: false });
  assert.deepEqual(parsePercent('-5'), { percent: 50, valid: false });
});
