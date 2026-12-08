const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/economy/db');
const { ensureAccount, transfer, balanceOf } = require('../src/economy/accounts');
const {
  QUESTS, generateQuests, settleQuests, questBoard, questsOf, netGain,
} = require('../src/economy/quests');
const { GROUPS, RULES } = require('../src/economy/kinds');

const G = 'g';
const BANK = 'bot';
const DAY = '2026-12-06';

function setup(players = ['alice', 'bob', 'carol']) {
  const db = openDatabase(':memory:');
  ensureAccount(db, G, BANK, 'Bot');
  for (const id of players) ensureAccount(db, G, id, id);
  return db;
}

// Ajoute une quête précise à un membre (au lieu d'un tirage).
function give(db, userId, key, { kind = null, against = null } = {}) {
  db.prepare('INSERT INTO daily_quests (guild_id, user_id, day, quest_key, kind, against_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(G, userId, DAY, key, kind, against);
}

const settle = (db) => settleQuests(db, {
  guildId: G, day: DAY, since: 0, bankId: BANK,
});

test('tirage : trois quêtes distinctes, adversaire et jeu cohérents, une seule fois par jour', () => {
  const db = setup();
  for (let seed = 0; seed < 20; seed++) {
    let i = seed;
    const random = () => ((i++ * 0.37) % 1);
    const userId = `joueur${seed}`;
    assert.equal(generateQuests(db, {
      guildId: G, userId, day: DAY, players: ['alice', 'bob', userId], random,
    }), true);
    const rows = questsOf(db, G, userId, DAY);
    assert.equal(rows.length, 3);
    assert.equal(new Set(rows.map((row) => row.quest_key)).size, 3);
    for (const row of rows) {
      const quest = QUESTS.find((candidate) => candidate.key === row.quest_key);
      if (quest.group) assert.ok(GROUPS[quest.group].includes(row.kind));
      if (quest.opponent) assert.ok(['alice', 'bob'].includes(row.against_id));
    }
    assert.equal(generateQuests(db, {
      guildId: G, userId, day: DAY, players: [userId], random,
    }), false);
  }
});

test('sans autre membre, aucune quête n’exige d’adversaire', () => {
  const db = setup(['solo']);
  for (let n = 0; n < 10; n++) {
    const userId = `solo${n}`;
    let i = n;
    generateQuests(db, {
      guildId: G, userId, day: DAY, players: [userId], random: () => ((i++ * 0.61) % 1),
    });
    for (const row of questsOf(db, G, userId, DAY)) assert.equal(row.against_id, null);
  }
});

test('victoires contre un adversaire : validée à 5, récompense versée une seule fois', () => {
  const db = setup();
  give(db, 'alice', 'victoires', { kind: 'duel', against: 'bob' });
  for (let n = 0; n < 4; n++) {
    transfer(db, {
      guildId: G, payerId: 'bob', receiverId: 'alice', kind: 'duel', amount: 0,
    });
  }
  transfer(db, {
    guildId: G, payerId: 'carol', receiverId: 'alice', kind: 'duel', amount: 0,
  });
  assert.equal(settle(db).length, 0);
  transfer(db, {
    guildId: G, payerId: 'bob', receiverId: 'alice', kind: 'duel', amount: 0,
  });
  const done = settle(db);
  assert.equal(done.length, 1);
  // Seule quête du jour d'Alice : elle touche aussi le bonus.
  assert.equal(balanceOf(db, G, 'alice'), 50 + RULES.questBonus);
  assert.equal(settle(db).length, 0);
  assert.equal(balanceOf(db, G, 'alice'), 50 + RULES.questBonus);
});

test('progression des autres quêtes', () => {
  const db = setup();
  transfer(db, { guildId: G, receiverId: 'carol', kind: 'daily', amount: 1000 }); // carol devient la plus riche
  transfer(db, { guildId: G, receiverId: 'alice', kind: 'daily', amount: 500 });
  give(db, 'alice', 'david-goliath');
  give(db, 'alice', 'relooking');
  give(db, 'alice', 'amour-du-jeu-1');
  give(db, 'bob', 'generosite');
  give(db, 'bob', 'main-sur-le-coeur');
  give(db, 'bob', 'rattus');
  give(db, 'carol', 'accro-1', { kind: 'roulette' });
  give(db, 'carol', 'bourgeois-2');

  transfer(db, {
    guildId: G, payerId: 'carol', receiverId: 'alice', kind: 'pfc', amount: 10,
  });
  transfer(db, { guildId: G, payerId: 'alice', kind: 'personnalisation', amount: 50 });
  transfer(db, { guildId: G, payerId: 'alice', kind: 'bounto', amount: 120 });
  for (let n = 0; n < 7; n++) transfer(db, { guildId: G, receiverId: 'bob', kind: 'heure', amount: 40 });
  transfer(db, {
    guildId: G, payerId: 'bob', receiverId: 'alice', kind: 'don', amount: 200,
  });
  for (let n = 0; n < 5; n++) transfer(db, { guildId: G, payerId: 'carol', kind: 'roulette', amount: 5 });

  const board = (userId) => questBoard(db, {
    guildId: G, userId, day: DAY, since: 0, bankId: BANK,
  }).map((entry) => [entry.row.quest_key, entry.value, entry.complete]);
  assert.deepEqual(board('alice'), [['david-goliath', 1, true], ['relooking', 1, true], ['amour-du-jeu-1', 1, true]]);
  // Bob (80 après son don) est lui-même le plus pauvre : il ne peut pas perdre contre lui-même.
  assert.deepEqual(board('bob'), [['generosite', 0, false], ['main-sur-le-coeur', 200, true], ['rattus', 7, true]]);
  assert.deepEqual(board('carol'), [['accro-1', 5, true], ['bourgeois-2', 965, false]]);

  const settled = settle(db);
  const done = settled.map((entry) => entry.row.quest_key).sort();
  assert.deepEqual(done, ['accro-1', 'amour-du-jeu-1', 'david-goliath', 'main-sur-le-coeur', 'rattus', 'relooking']);
  // Seule Alice a accompli toutes ses quêtes : un bonus, sur sa dernière quête.
  assert.deepEqual(settled.filter((entry) => entry.bonus).map((entry) => [entry.row.user_id, entry.bonus]), [['alice', RULES.questBonus]]);
});

test('bonus des quêtes du jour : versé une seule fois, à la dernière quête accomplie', () => {
  const db = setup();
  give(db, 'alice', 'relooking');
  give(db, 'alice', 'amour-du-jeu-1');
  give(db, 'alice', 'rattus');
  give(db, 'bob', 'relooking');
  give(db, 'bob', 'rattus');
  give(db, 'bob', 'accro-1', { kind: 'roulette' });
  const quest = RULES.questBonus;
  transfer(db, { guildId: G, receiverId: 'alice', kind: 'recompense', amount: 1000 });
  transfer(db, { guildId: G, payerId: 'alice', kind: 'personnalisation', amount: 50 });
  transfer(db, { guildId: G, payerId: 'alice', kind: 'bounto', amount: 100 });
  transfer(db, { guildId: G, receiverId: 'bob', kind: 'recompense', amount: 1000 });
  transfer(db, { guildId: G, payerId: 'bob', kind: 'personnalisation', amount: 50 });
  for (let n = 0; n < 7; n++) transfer(db, { guildId: G, receiverId: 'bob', kind: 'heure', amount: 10 });

  const first = settle(db);
  assert.equal(first.length, 4);
  assert.ok(first.every((entry) => !entry.bonus), 'deux quêtes sur trois : pas de bonus');
  const alice = balanceOf(db, G, 'alice');
  const bob = balanceOf(db, G, 'bob');

  for (let n = 0; n < 7; n++) transfer(db, { guildId: G, receiverId: 'alice', kind: 'heure', amount: 0 });
  const second = settle(db);
  assert.deepEqual(second.map((entry) => [entry.row.quest_key, entry.bonus]), [['rattus', quest]]);
  assert.equal(balanceOf(db, G, 'alice'), alice + 50 + quest);

  // Plus rien à verser, ni pour le serveur, ni pour Alice seule (comme /quetes).
  assert.deepEqual(settle(db), []);
  assert.deepEqual(settleQuests(db, {
    guildId: G, day: DAY, since: 0, bankId: BANK, userId: 'alice',
  }), []);
  assert.equal(balanceOf(db, G, 'alice'), alice + 50 + quest);
  assert.equal(balanceOf(db, G, 'bob'), bob);
});

test('bonus des quêtes du jour validé par /quetes (un seul membre)', () => {
  const db = setup();
  give(db, 'alice', 'relooking');
  give(db, 'alice', 'rattus');
  transfer(db, { guildId: G, payerId: 'alice', kind: 'personnalisation', amount: 0 });
  for (let n = 0; n < 7; n++) transfer(db, { guildId: G, receiverId: 'alice', kind: 'heure', amount: 0 });
  const done = settleQuests(db, {
    guildId: G, day: DAY, since: 0, bankId: BANK, userId: 'alice',
  });
  assert.deepEqual(done.map((entry) => entry.bonus ?? 0), [0, RULES.questBonus]);
  assert.equal(balanceOf(db, G, 'alice'), 50 + 50 + RULES.questBonus);
  assert.deepEqual(settle(db), []);
});

test('bilan de la journée', () => {
  assert.equal(netGain([
    { payer_id: null, receiver_id: 'a', amount: 50 },
    { payer_id: 'a', receiver_id: 'b', amount: 20 },
    { payer_id: 'c', receiver_id: 'b', amount: 5 },
  ], 'a'), 30);
});

test('chaque quête a une description lisible', () => {
  const format = { money: (n) => `${n} 🪙`, name: () => 'Bob' };
  for (const quest of QUESTS) {
    const text = quest.text({ kind: quest.group ? GROUPS[quest.group][0] : null, against_id: 'bob' }, format);
    assert.ok(text.length > 10 && !text.includes('undefined'), quest.key);
  }
});
