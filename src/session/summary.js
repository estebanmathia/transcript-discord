// Résumé d'une séance de jeu de rôle par le modèle de langage local, à partir du fichier de transcription.
// La séance est découpée en blocs qui tiennent dans le contexte du modèle (4 096 jetons par défaut dans LM Studio) :
// chaque bloc est résumé en notes, les notes sont résumées à leur tour si elles sont encore trop longues, puis une
// dernière passe rédige le résumé. `chat` (voir llm.js) est passé en paramètre pour les tests.
const { EmbedBuilder, Colors } = require('discord.js');

const CHUNK_CHARS = 5000; // environ 1 500 jetons de transcription par appel
const CONTEXT_CHARS = 2500; // contexte de campagne joint à chaque appel
const MIN_SUMMARY_CHARS = 1500; // en dessous, la séance est trop courte pour un résumé utile
const MAX_PASSES = 3;
const TIMEOUT = 300000; // sur processeur, un bloc prend 30 à 60 s

// Lignes « [HH:MM:SS] Locuteur : texte », sans les jets de dés ni les illustrations.
const LINE = /^\[\d{1,2}:\d{2}:\d{2}\] (.+?) : /;
const OFF_GAME = new Set(['Dés', 'Illustration']);

function transcriptLines(fileText) {
  return String(fileText ?? '').split(/\r?\n/).filter((line) => {
    const match = LINE.exec(line);
    return match && !OFF_GAME.has(match[1]);
  });
}

const hasEnoughText = (lines) => lines.join('\n').length >= MIN_SUMMARY_CHARS;

// Blocs de lignes entières d'au plus `max` caractères (une ligne trop longue est coupée).
function chunkLines(lines, max = CHUNK_CHARS) {
  const chunks = [];
  let current = '';
  for (const line of lines) {
    const piece = line.slice(0, max);
    if (current && current.length + piece.length + 1 > max) {
      chunks.push(current);
      current = '';
    }
    current += (current ? '\n' : '') + piece;
  }
  if (current) chunks.push(current);
  return chunks;
}

const CHRONICLER = `Tu es le chroniqueur d'une partie de jeu de rôle sur table jouée en vocal sur Discord.
La transcription est automatique : elle contient des erreurs de reconnaissance. Chaque ligne indique le joueur, et
parfois son personnage entre parenthèses.
Ne retiens que la fiction : ignore le hors-jeu (règles, jets de dés, pauses, blagues, logistique, technique).
N'invente rien : omets les détails incertains.`;

const NOTES_INSTRUCTIONS = `${CHRONICLER}
On te donne un extrait de la séance, ou des notes déjà prises sur plusieurs extraits. Résume-le en notes concises et
chronologiques, en français : événements, personnages non joueurs, lieux, objets ou informations obtenus, décisions,
questions en suspens. Réponds en JSON : notes, une note par ligne commençant par « - ».`;

const SUMMARY_INSTRUCTIONS = `${CHRONICLER}
Rédige le résumé de la séance en français. Réponds en JSON :
- resume : le récit de la séance en un à trois paragraphes, au passé ;
- evenements : les moments clés, dans l'ordre ;
- pnj : les personnages non joueurs rencontrés, avec quelques mots sur chacun ;
- lieux : les lieux visités ou évoqués ;
- butin : les objets, l'argent et les informations obtenus ;
- pistes : les questions et intrigues laissées en suspens pour la prochaine séance.
Laisse une liste vide quand rien ne s'y rapporte.`;

const list = { type: 'array', items: { type: 'string' } };
const LISTS = ['evenements', 'pnj', 'lieux', 'butin', 'pistes'];
const SUMMARY_SCHEMA = {
  type: 'object',
  properties: { resume: { type: 'string' }, ...Object.fromEntries(LISTS.map((key) => [key, list])) },
  required: ['resume', ...LISTS],
  additionalProperties: false,
};
const NOTES_SCHEMA = {
  type: 'object', properties: { notes: { type: 'string' } }, required: ['notes'], additionalProperties: false,
};

function normalizeSummary(raw) {
  const strings = (value) => (Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []);
  return {
    resume: String(raw?.resume ?? '').trim(),
    ...Object.fromEntries(LISTS.map((key) => [key, strings(raw?.[key])])),
  };
}

// Résume la séance. `onProgress(fait, total)` est appelé après chaque bloc de la première passe.
async function summarizeLines(lines, { chat, context = '', onProgress = () => {} }) {
  const campaign = context ? `Contexte de la campagne :\n${context.slice(0, CONTEXT_CHARS)}\n\n` : '';
  let material = lines.join('\n');
  let label = 'Transcription de la séance';
  for (let pass = 0; material.length > CHUNK_CHARS && pass < MAX_PASSES; pass++) {
    const chunks = chunkLines(material.split('\n'));
    const notes = [];
    for (const [index, chunk] of chunks.entries()) {
      // Un appel à la fois : le modèle local ne traite qu'une requête à la fois.
      const answer = await chat({
        system: NOTES_INSTRUCTIONS,
        user: `${campaign}${label}, partie ${index + 1} sur ${chunks.length} :\n${chunk}`,
        schema: NOTES_SCHEMA,
        name: 'notes',
        maxTokens: 500,
        timeout: TIMEOUT,
      });
      notes.push(String(answer?.notes ?? '').trim());
      if (pass === 0) onProgress(index + 1, chunks.length);
    }
    material = notes.filter(Boolean).join('\n');
    label = 'Notes prises pendant la séance';
  }
  const summary = await chat({
    system: SUMMARY_INSTRUCTIONS,
    user: `${campaign}${label} :\n${material.slice(0, CHUNK_CHARS)}`,
    schema: SUMMARY_SCHEMA,
    name: 'resume',
    maxTokens: 1000,
    timeout: TIMEOUT,
  });
  return normalizeSummary(summary);
}

// Limites de Discord : 6 000 caractères par embed au total, d'où des parts plus petites que les maximums.
const DESCRIPTION_MAX = 2800;
const FIELD_MAX = 550;
const FIELDS = [
  ['evenements', 'Moments clés'],
  ['pnj', 'Personnages rencontrés'],
  ['lieux', 'Lieux'],
  ['butin', 'Butin et découvertes'],
  ['pistes', 'Pistes pour la suite'],
];

const truncate = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function bullets(items, max) {
  let text = '';
  for (const item of items) {
    const line = `• ${item}`;
    if (text && text.length + line.length + 1 > max) break;
    text += (text ? '\n' : '') + line;
  }
  return truncate(text, max);
}

// Message prêt à publier : un embed, ou du texte si le salon n'affiche pas les embeds.
function summaryPayload(summary, { title, canEmbed = true }) {
  const sections = FIELDS.filter(([key]) => summary[key]?.length);
  if (canEmbed) {
    const embed = new EmbedBuilder()
      .setColor(Colors.DarkGold)
      .setTitle(truncate(title, 256))
      .setDescription(truncate(summary.resume || 'Pas de récit pour cette séance.', DESCRIPTION_MAX))
      .addFields(sections.map(([key, name]) => ({ name, value: bullets(summary[key], FIELD_MAX) })));
    return { embeds: [embed], allowedMentions: { parse: [] } };
  }
  const parts = [`**${title}**`, summary.resume, ...sections.map(([key, name]) => `**${name}**\n${bullets(summary[key], FIELD_MAX)}`)];
  return { content: truncate(parts.filter(Boolean).join('\n\n'), 2000), allowedMentions: { parse: [] } };
}

module.exports = {
  MIN_SUMMARY_CHARS, CHUNK_CHARS, transcriptLines, hasEnoughText, chunkLines, summarizeLines, summaryPayload,
};
