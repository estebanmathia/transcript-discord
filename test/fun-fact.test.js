const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fetchFact, translateToFrench, funFactMessage, dailyFunFact,
} = require('../src/modules/admin/fun-fact');
const { openDatabase } = require('../src/economy/db');
const { getSettings, setSetting } = require('../src/economy/settings');

// Faux fetch : répond selon l'URL demandée, sans aucun appel réseau.
function fakeFetch(routes) {
  return async (url) => {
    const route = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
    if (!route) throw new Error(`URL inattendue : ${url}`);
    const [, answer] = route;
    if (answer instanceof Error) throw answer;
    return { ok: answer.status === undefined || answer.status < 400, status: answer.status ?? 200, json: async () => answer.body };
  };
}

const FACT = {
  'https://uselessfacts.jsph.pl/': {
    body: {
      text: 'Hello world. How are you?', source: 'djtech.net', source_url: 'http://www.djtech.net/humor/useless_facts.htm', language: 'en',
    },
  },
};

test('lecture du fait du jour', async () => {
  assert.deepEqual(await fetchFact(fakeFetch(FACT)), {
    text: 'Hello world. How are you?', source: 'http://www.djtech.net/humor/useless_facts.htm',
  });
  await assert.rejects(fetchFact(fakeFetch({ 'https://uselessfacts.jsph.pl/': { body: {} } })));
});

test('traduction : les segments renvoyés par Google sont recollés', async () => {
  const fetchImpl = fakeFetch({
    'https://translate.googleapis.com/': {
      body: [[['Bonjour le monde. ', 'Hello world. ', null, null, 10], ['Comment vas-tu?', 'How are you?', null, null, 10]], null, 'en'],
    },
  });
  assert.equal(await translateToFrench('Hello world. How are you?', fetchImpl), 'Bonjour le monde. Comment vas-tu?');
});

test('message publié en français, avec la source', async () => {
  const message = await funFactMessage(fakeFetch({
    ...FACT,
    'https://translate.googleapis.com/': { body: [[['Bonjour le monde. Comment vas-tu ?', 'x']]] },
  }));
  assert.equal(message, 'Info inutile du jour : Bonjour le monde. Comment vas-tu ?\nSource : <http://www.djtech.net/humor/useless_facts.htm>');
});

test('repli sur l’anglais si la traduction échoue, rien si le fait est indisponible', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const english = await funFactMessage(fakeFetch({ ...FACT, 'https://translate.googleapis.com/': { status: 429, body: null } }));
  assert.equal(english, 'Info inutile du jour : Hello world. How are you?\nSource : <http://www.djtech.net/humor/useless_facts.htm>');
  assert.equal(await funFactMessage(fakeFetch({ 'https://uselessfacts.jsph.pl/': new Error('hors ligne') })), null);
});

test('une seule récupération par jour ; après un échec, nouvel essai au bout d’une heure', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let calls = 0;
  const counting = (routes) => {
    const inner = fakeFetch(routes);
    return (url) => {
      if (url.startsWith('https://uselessfacts.jsph.pl/')) calls++;
      return inner(url);
    };
  };
  const ok = counting(FACT);
  const first = await dailyFunFact('2026-12-07', { fetchImpl: ok, now: 0 });
  assert.ok(first.startsWith('Info inutile du jour'));
  assert.equal(await dailyFunFact('2026-12-07', { fetchImpl: ok, now: 5 * 3600 * 1000 }), first);
  assert.equal(calls, 1);

  const down = counting({ 'https://uselessfacts.jsph.pl/': new Error('hors ligne') });
  assert.equal(await dailyFunFact('2026-12-08', { fetchImpl: down, now: 0 }), null);
  assert.equal(await dailyFunFact('2026-12-08', { fetchImpl: down, now: 30 * 60 * 1000 }), null);
  assert.equal(calls, 2, 'pas de nouvel appel avant une heure');
  assert.ok(await dailyFunFact('2026-12-08', { fetchImpl: ok, now: 61 * 60 * 1000 }));
  assert.equal(calls, 3);
});

test('le jour de la dernière info est gardé par serveur, y compris dans une base créée avant ce réglage', (t) => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { DatabaseSync } = require('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'economie-'));
  const file = path.join(dir, 'economie.sqlite');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE guild_settings (guild_id TEXT PRIMARY KEY, announce_channel TEXT, ideas_channel TEXT,
    bugs_channel TEXT, games_role TEXT, last_lottery_day TEXT)`);
  old.prepare("INSERT INTO guild_settings (guild_id, announce_channel) VALUES ('g', 'salon')").run();
  old.close();

  const db = openDatabase(file);
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  assert.equal(getSettings(db, 'g').announce_channel, 'salon');
  assert.equal(getSettings(db, 'g').last_fun_fact_day, null);
  setSetting(db, 'g', 'last_fun_fact_day', '2026-12-07');
  assert.equal(getSettings(db, 'g').last_fun_fact_day, '2026-12-07');
});
