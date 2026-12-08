const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeEntries, searchLines, addEntry } = require('../src/session/transcript');

const at = (seconds) => new Date(Date.UTC(2026, 10, 21, 20, 0, seconds));
const speech = (speaker, start, end, text) => ({
  speaker, startedAt: at(start), endedAt: at(end), text,
});

test('les interventions rapprochées d’un même locuteur sont fusionnées', () => {
  const merged = mergeEntries([
    speech('Alice', 0, 5, 'On ouvre'),
    speech('Alice', 6, 9, 'la porte.'),
    speech('Alice', 11, 15, 'Et on entre.'),
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].text, 'On ouvre la porte. Et on entre.');
  assert.deepEqual(merged[0].endedAt, at(15));
});

test('une longue pause, un autre locuteur ou une ligne de dés empêchent la fusion', () => {
  const entries = [
    speech('Alice', 0, 5, 'Un.'),
    speech('Alice', 10, 12, 'Deux.'),
    speech('Bob', 12, 13, 'Trois.'),
    speech('Alice', 13, 14, 'Quatre.'),
    { speaker: 'Dés', startedAt: at(14), text: 'Alice lance 1d20 → 12', roll: true },
    speech('Alice', 15, 16, 'Cinq.'),
    { speaker: 'Illustration', startedAt: at(16), text: 'Une crypte', image: true },
    { speaker: 'Illustration', startedAt: at(17), text: 'Une liche', image: true },
  ];
  assert.deepEqual(mergeEntries(entries).map((entry) => entry.text), entries.map((entry) => entry.text));
});

test('la fusion ne modifie pas la liste d’origine', () => {
  const entries = [speech('Alice', 0, 5, 'Un.'), speech('Alice', 5, 6, 'Deux.')];
  mergeEntries(entries);
  assert.equal(entries[0].text, 'Un.');
});

test('une entrée sans heure de fin (ancienne version) n’est pas fusionnée', () => {
  const entries = [{ speaker: 'Alice', startedAt: at(0), text: 'Un.' }, speech('Alice', 1, 2, 'Deux.')];
  assert.equal(mergeEntries(entries).length, 2);
});

test('après l’enregistrement final, plus rien n’est ajouté à la session', () => {
  const session = { entries: [], file: null, saved: true };
  addEntry(session, speech('Alice', 0, 1, 'Trop tard.'));
  assert.equal(session.entries.length, 0);
});

const FILE = [
  'Transcription du salon vocal « Général » (Serveur)',
  'Début : 21/11/2026 21:00:00',
  '',
  '[21:00:05] Léa (Aria) : Le baron Kaël nous attend.',
  '[21:01:10] Tom (Borin) : Je n’aime pas ce KAEL.',
  `[21:02:00] Léa (Aria) : ${'bla '.repeat(80)}on parle encore de Kael ici ${'bla '.repeat(80)}`,
  '[21:03:00] Illustration : Le baron Kael dans sa crypte. (image.png)',
  'Fin : 21/11/2026 22:00:00',
].join('\n');

test('la recherche ignore la casse et les accents et ne regarde que les lignes datées', () => {
  const lines = searchLines(FILE, 'kael');
  assert.equal(lines.length, 4);
  assert.equal(lines[0], '[21:00:05] Léa (Aria) : Le baron Kaël nous attend.');
  assert.equal(searchLines(FILE, 'Début').length, 0);
  assert.equal(searchLines(FILE, 'kael', 2).length, 2);
  assert.deepEqual(searchLines(FILE, '   '), []);
});

test('une ligne longue est raccourcie autour du passage trouvé, avec l’heure et le locuteur', () => {
  const [, , long] = searchLines(FILE, 'kael');
  assert.ok(long.startsWith('[21:02:00] Léa (Aria) : …'));
  assert.ok(long.endsWith('…'));
  assert.match(long, /on parle encore de Kael ici/);
  assert.ok(long.length < 260);
});
