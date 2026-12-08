// Fichier de transcription : nom du fichier, format des lignes, ajout d'une intervention et extrait récent.
const fs = require('node:fs');

const pad = (value) => String(value).padStart(2, '0');

function fileName(date, channelName) {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
  const channel = channelName.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 50);
  return `${day}_${time}_${channel || 'salon'}.txt`;
}

function formatEntry({ startedAt, speaker, text }) {
  return `[${startedAt.toLocaleTimeString('fr-FR')}] ${speaker} : ${text}\n`;
}

// Ajoute une intervention (ou une illustration) à la session et au fichier. Après l'enregistrement final (arrêt du bot
// sans attendre les derniers passages), plus rien n'est ajouté : le fichier se termine par « Fin : … ».
function addEntry(session, entry) {
  if (session.saved) return;
  session.entries.push(entry);
  try {
    fs.appendFileSync(session.file, formatEntry(entry));
  } catch (error) {
    console.error('Écriture de la transcription impossible :', error.message);
  }
}

// Intervention parlée, par opposition aux lignes d'illustration et de jets de dés.
const isSpeech = (entry) => !entry.image && !entry.roll;

// Dernières interventions parlées depuis `since`, limitées à 4000 caractères.
function recentTranscript(session, since) {
  const lines = session.entries
    .filter((entry) => isSpeech(entry) && entry.startedAt >= since)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map(formatEntry);
  let text = '';
  for (let i = lines.length - 1; i >= 0 && text.length + lines[i].length <= 4000; i--) text = lines[i] + text;
  return text;
}

// Écart maximal entre la fin d'une intervention et le début de la suivante pour les fusionner. La fin d'une
// intervention est détectée après une seconde de silence : 2 s d'écart correspondent à environ 3 s de pause.
const MERGE_GAP = 2000;

// Fusionne les interventions parlées consécutives (triées par heure de début) d'un même locuteur séparées par
// une courte pause, ou coupées par la limite de 60 secondes. Renvoie une nouvelle liste.
function mergeEntries(entries, gapMs = MERGE_GAP) {
  const merged = [];
  for (const entry of entries) {
    const last = merged.at(-1);
    const follows = last && isSpeech(last) && isSpeech(entry) && last.speaker === entry.speaker
      && last.endedAt && entry.startedAt - last.endedAt <= gapMs;
    if (follows) {
      merged[merged.length - 1] = { ...last, text: `${last.text} ${entry.text}`, endedAt: entry.endedAt ?? last.endedAt };
    } else {
      merged.push({ ...entry });
    }
  }
  return merged;
}

// Texte sans accents ni majuscules, pour comparer. Garde la même longueur que le texte d'origine (NFC).
const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const TIMED_LINE = /^\[\d{1,2}:\d{2}:\d{2}\] /;
const EXCERPT = 200;

// Ligne longue raccourcie autour de la position `at`, en gardant toujours l'heure et le locuteur.
function excerpt(line, at) {
  if (line.length <= EXCERPT) return line;
  const speakerEnd = line.indexOf(' : ');
  const head = speakerEnd > 0 ? line.slice(0, speakerEnd + 3) : TIMED_LINE.exec(line)[0];
  const start = Math.max(head.length, at - EXCERPT / 2);
  const end = Math.min(line.length, start + EXCERPT);
  return `${head}${start > head.length ? '…' : ''}${line.slice(start, end)}${end < line.length ? '…' : ''}`;
}

// Lignes datées d'un fichier de transcription qui contiennent `query` (sans tenir compte de la casse ni des
// accents), raccourcies autour du passage trouvé.
function searchLines(fileText, query, limit = 10) {
  const wanted = fold(query.trim());
  const found = [];
  if (!wanted) return found;
  for (const line of fileText.normalize('NFC').split(/\r?\n/)) {
    if (found.length >= limit) break;
    const at = TIMED_LINE.test(line) ? fold(line).indexOf(wanted) : -1;
    if (at >= 0) found.push(excerpt(line, at));
  }
  return found;
}

module.exports = {
  pad, fileName, formatEntry, addEntry, isSpeech, recentTranscript, mergeEntries, searchLines,
};
