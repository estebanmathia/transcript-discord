// Fichier de campagne (campagne.txt) : contexte donné au modèle de langage, personnages des joueurs (pseudo Discord →
// personnage) et glossaire des noms propres que Whisper écorche. Format : voir examples/campagne.exemple.txt.
const fs = require('node:fs');

const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

// Élément de liste : « - texte » (ou « * », « • »).
const ITEM = /^\s*[-*•]\s*(.*)$/;

// Section après cette ligne : un titre (ligne qui se termine par « : ») ouvre une section, un paragraphe libre
// termine la liste en cours, les éléments de liste et les lignes vides ne changent rien.
function nextSection(line, isItem, current) {
  if (isItem) return current;
  const trimmed = line.trim();
  if (!trimmed) return current;
  if (!trimmed.endsWith(':')) return null;
  const heading = fold(trimmed);
  if (heading.includes('glossaire')) return 'glossary';
  return heading.includes('joueur') ? 'players' : 'other';
}

// « clé : valeur » (valeur vide sans deux-points).
function splitItem(text) {
  const colon = text.indexOf(':');
  if (colon < 0) return { key: text.trim(), value: '' };
  return { key: text.slice(0, colon).trim(), value: text.slice(colon + 1).trim() };
}

// Expression qui reconnaît le terme et ses variantes : mots entiers, sans tenir compte de la casse, ni des
// espaces multiples, ni du type d'apostrophe.
function glossaryPattern(term, variants) {
  const forms = [...new Set([term, ...variants])].sort((a, b) => b.length - a.length)
    .map((form) => escapeRegExp(form).replace(/\s+/g, String.raw`\s+`).replace(/['’]/g, '[\'’]'));
  return new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${forms.join('|')})(?![\p{L}\p{N}])`, 'giu');
}

// « - Valombre : Val ombre, Vallombre » : orthographe correcte, puis variantes entendues.
function glossaryEntry(item) {
  const { key, value } = splitItem(item);
  if (!key) return null;
  const variants = value.split(/[,;]/).map((variant) => variant.trim()).filter(Boolean);
  return { term: key, pattern: glossaryPattern(key, variants) };
}

// « - Léa : Aria, elfe rôdeuse… » : pseudo Discord, puis nom du personnage (avant la première virgule).
function addPlayer(players, item) {
  const { key, value } = splitItem(item);
  const character = value.split(',')[0].trim();
  if (key && character) players.set(fold(key), character);
}

function parseCampaign(text) {
  const players = new Map();
  const glossary = [];
  const context = [];
  let section = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const item = ITEM.exec(line)?.[1].trim();
    section = nextSection(line, item !== undefined, section);
    if (section === 'glossary') {
      // Le glossaire ne sert qu'à corriger la transcription : il n'encombre pas le contexte du modèle.
      const entry = item && glossaryEntry(item);
      if (entry) glossary.push(entry);
    } else {
      if (section === 'players' && item) addPlayer(players, item);
      context.push(line);
    }
  }
  return { context: context.join('\n').trim(), players, glossary };
}

// Remplace les variantes entendues par l'orthographe du glossaire.
function applyGlossary(text, glossary) {
  return glossary.reduce((result, { term, pattern }) => result.replace(pattern, term), text);
}

// « Léa (Aria) » si l'un des noms du membre figure parmi les joueurs, sinon le premier nom tel quel.
function speakerLabel(players, name, ...aliases) {
  for (const candidate of [name, ...aliases]) {
    const character = candidate && players.get(fold(candidate));
    if (character) return fold(character) === fold(name) ? name : `${name} (${character})`;
  }
  return name;
}

const EMPTY = parseCampaign('');
let cache = { file: null, mtimeMs: null, campaign: EMPTY };

// Relit le fichier seulement s'il a changé ; campagne vide s'il n'existe pas.
function loadCampaign(file) {
  let stats;
  try {
    stats = fs.statSync(file, { throwIfNoEntry: false });
  } catch {
    stats = undefined;
  }
  if (!stats) return EMPTY;
  if (cache.file === file && cache.mtimeMs === stats.mtimeMs) return cache.campaign;
  let campaign = EMPTY;
  try {
    campaign = parseCampaign(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    console.error('Lecture du fichier de campagne impossible :', error.message);
  }
  cache = { file, mtimeMs: stats.mtimeMs, campaign };
  return campaign;
}

module.exports = {
  parseCampaign, applyGlossary, speakerLabel, loadCampaign,
};
