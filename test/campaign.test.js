const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  parseCampaign, applyGlossary, speakerLabel, loadCampaign,
} = require('../src/campaign');

const EXAMPLE = fs.readFileSync(path.join(__dirname, '..', 'examples', 'campagne.exemple.txt'), 'utf8');

test('le fichier d’exemple donne les joueurs, le glossaire et le contexte', () => {
  const campaign = parseCampaign(EXAMPLE);
  assert.deepEqual([...campaign.players], [['lea', 'Aria'], ['tom', 'Borin'], ['mj', 'maître du jeu']]);
  assert.deepEqual(campaign.glossary.map((entry) => entry.term), ['Valombre', 'Kael', 'Saint-Aldric', 'Borin']);
  assert.match(campaign.context, /Le baron Kael/);
  assert.match(campaign.context, /Léa : Aria/);
  assert.doesNotMatch(campaign.context, /Glossaire|Vallombre/);
});

test('un paragraphe libre termine la liste en cours', () => {
  const campaign = parseCampaign([
    'Personnages des joueurs :',
    '- Léa : Aria, elfe',
    '',
    '* Tom : Borin',
    'Le reste de la campagne se passe en mer.',
    '- Zoé : pas une joueuse',
  ].join('\r\n'));
  assert.deepEqual([...campaign.players.keys()], ['lea', 'tom']);
});

test('le glossaire corrige les variantes, mots entiers et sans tenir compte de la casse', () => {
  const { glossary } = parseCampaign(EXAMPLE);
  assert.equal(applyGlossary('On arrive à val  ombre, puis à VALLOMBRE.', glossary), 'On arrive à Valombre, puis à Valombre.');
  assert.equal(applyGlossary('le baron kaël et saint aldric', glossary), 'le baron Kael et Saint-Aldric');
  assert.equal(applyGlossary('borin frappe', glossary), 'Borin frappe');
  // Pas de remplacement au milieu d'un mot.
  assert.equal(applyGlossary('Kaelith et Valombres', glossary), 'Kaelith et Valombres');
});

test('les apostrophes droites et typographiques sont équivalentes dans le glossaire', () => {
  const { glossary } = parseCampaign('Glossaire :\n- L’Œil de Nuit : l\'oeil de nuit');
  assert.equal(applyGlossary('Il prend l’oeil de nuit.', glossary), 'Il prend L’Œil de Nuit.');
});

test('le locuteur est affiché avec son personnage', () => {
  const { players } = parseCampaign(EXAMPLE);
  assert.equal(speakerLabel(players, 'Léa'), 'Léa (Aria)');
  assert.equal(speakerLabel(players, 'LEA'), 'LEA (Aria)');
  assert.equal(speakerLabel(players, 'Thomas', 'tom'), 'Thomas (Borin)');
  assert.equal(speakerLabel(players, 'Alice', undefined), 'Alice');
  assert.equal(speakerLabel(new Map([['aria', 'Aria']]), 'Aria'), 'Aria');
});

test('le fichier est relu seulement s’il change ; absent, la campagne est vide', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campagne-'));
  const file = path.join(dir, 'campagne.txt');
  try {
    assert.equal(loadCampaign(file).context, '');
    fs.writeFileSync(file, 'Univers : spatial.');
    const first = loadCampaign(file);
    assert.equal(first.context, 'Univers : spatial.');
    assert.equal(loadCampaign(file), first);
    fs.writeFileSync(file, 'Univers : maritime, plus long.');
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    assert.equal(loadCampaign(file).context, 'Univers : maritime, plus long.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
