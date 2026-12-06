const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchFact, translateToFrench, funFactMessage } = require('../src/modules/admin/fun-fact');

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
