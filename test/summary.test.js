const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CHUNK_CHARS, transcriptLines, hasEnoughText, chunkLines, summarizeLines, summaryPayload,
} = require('../src/session/summary');

const FILE = [
  'Transcription du salon vocal « Général » (Serveur)',
  'Début : 21/11/2026 21:00:00',
  '',
  '[21:00:05] Léa (Aria) : On entre dans la crypte.',
  '[21:00:09] Dés : Léa lance 1d20+5 → [17] + 5 = 22 (perception)',
  '[21:00:30] Illustration : Une crypte. (image.png)',
  '[21:01:00] Tom : Je reste derrière.',
  'Fin : 21/11/2026 22:00:00',
].join('\r\n');

const SUMMARY = {
  resume: 'Aria et Borin explorent la crypte.',
  evenements: ['Entrée dans la crypte'],
  pnj: ['Le baron Kael'],
  lieux: [],
  butin: [],
  pistes: ['Qui a ouvert le sarcophage ?'],
};

test('le résumé ne lit que les interventions, sans dés ni illustrations', () => {
  assert.deepEqual(transcriptLines(FILE), [
    '[21:00:05] Léa (Aria) : On entre dans la crypte.',
    '[21:01:00] Tom : Je reste derrière.',
  ]);
  assert.equal(hasEnoughText(transcriptLines(FILE)), false);
  assert.equal(hasEnoughText([`[21:00:00] Léa : ${'a'.repeat(1500)}`]), true);
});

test('les blocs gardent les lignes entières et respectent la taille maximale', () => {
  const lines = Array.from({ length: 10 }, (_, i) => `ligne ${i} ${'x'.repeat(30)}`);
  const chunks = chunkLines(lines, 100);
  assert.ok(chunks.every((chunk) => chunk.length <= 100));
  assert.deepEqual(chunks.join('\n').split('\n'), lines);
  assert.deepEqual(chunkLines(['y'.repeat(250)], 100), ['y'.repeat(100)]);
  assert.deepEqual(chunkLines([]), []);
});

// Modèle simulé : note chaque appel, répond des notes courtes ou le résumé final.
function fakeChat(notes = '- note') {
  const calls = [];
  const chat = async (request) => {
    calls.push(request);
    return request.name === 'notes' ? { notes } : SUMMARY;
  };
  return { chat, calls };
}

test('une séance courte est résumée en un seul appel, avec le contexte de la campagne', async () => {
  const { chat, calls } = fakeChat();
  const summary = await summarizeLines(transcriptLines(FILE), { chat, context: 'Univers : dark fantasy.' });
  assert.deepEqual(summary, SUMMARY);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'resume');
  assert.match(calls[0].user, /Contexte de la campagne :\nUnivers : dark fantasy\./);
  assert.match(calls[0].user, /Transcription de la séance :\n\[21:00:05\]/);
});

test('une longue séance est résumée bloc par bloc, puis à partir des notes', async () => {
  const lines = Array.from({ length: 40 }, (_, i) => `[21:${String(i).padStart(2, '0')}:00] Léa : ${'parole '.repeat(40)}`);
  const progress = [];
  const { chat, calls } = fakeChat();
  await summarizeLines(lines, { chat, onProgress: (done, total) => progress.push(`${done}/${total}`) });
  const chunks = chunkLines(lines).length;
  assert.ok(chunks > 1);
  assert.equal(calls.length, chunks + 1);
  assert.ok(calls.slice(0, -1).every((call) => call.name === 'notes'));
  assert.match(calls[0].user, new RegExp(`partie 1 sur ${chunks}`));
  assert.match(calls.at(-1).user, /^Notes prises pendant la séance :/);
  assert.equal(progress.at(-1), `${chunks}/${chunks}`);
});

test('des notes encore trop longues sont résumées à nouveau', async () => {
  const lines = Array.from({ length: 30 }, (_, i) => `[21:${String(i).padStart(2, '0')}:00] Léa : ${'parole '.repeat(100)}`);
  const { chat, calls } = fakeChat(`- ${'note '.repeat(400)}`);
  await summarizeLines(lines, { chat });
  const first = chunkLines(lines).length;
  assert.ok(calls.filter((call) => call.name === 'notes').length > first);
  assert.ok(calls.at(-1).user.length <= CHUNK_CHARS + 100);
});

test('une réponse incomplète du modèle est normalisée', async () => {
  const summary = await summarizeLines(['[21:00:00] Léa : Bonjour.'], {
    chat: async () => ({ resume: ' Récit. ', pnj: ['  Kael ', '', 3] }),
  });
  assert.deepEqual(summary, {
    resume: 'Récit.', evenements: [], pnj: ['Kael', '3'], lieux: [], butin: [], pistes: [],
  });
});

test('l’embed du résumé respecte les limites de Discord', () => {
  const long = {
    resume: 'r'.repeat(5000),
    evenements: Array.from({ length: 50 }, (_, i) => `événement ${i} ${'e'.repeat(40)}`),
    pnj: ['p'.repeat(2000)],
    lieux: [],
    butin: ['b'],
    pistes: ['q'],
  };
  const { embeds: [embed] } = summaryPayload(long, { title: 'T'.repeat(300) });
  const json = embed.toJSON();
  assert.equal(json.title.length, 256);
  assert.ok(json.description.length <= 4096);
  assert.deepEqual(json.fields.map((field) => field.name), ['Moments clés', 'Personnages rencontrés', 'Butin et découvertes', 'Pistes pour la suite']);
  assert.ok(json.fields.every((field) => field.value.length <= 1024));
  const total = json.title.length + json.description.length
    + json.fields.reduce((sum, field) => sum + field.name.length + field.value.length, 0);
  assert.ok(total <= 6000, `total ${total}`);
});

test('sans embeds, le résumé est un texte de 2 000 caractères au plus', () => {
  const payload = summaryPayload(SUMMARY, { title: '📜 Résumé', canEmbed: false });
  assert.equal(payload.embeds, undefined);
  assert.match(payload.content, /^\*\*📜 Résumé\*\*\n\nAria et Borin explorent la crypte\./);
  assert.match(payload.content, /\*\*Pistes pour la suite\*\*\n• Qui a ouvert le sarcophage \?/);
  assert.doesNotMatch(payload.content, /Lieux/);
  const long = summaryPayload({ ...SUMMARY, resume: 'r'.repeat(3000) }, { title: 'T', canEmbed: false });
  assert.ok(long.content.length <= 2000);
});
