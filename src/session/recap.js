// Résumés de séance : génération (une seule à la fois par séance), enregistrement en base et publication dans le
// salon textuel, en fin de séance ou avec « /transcription recap ».
const fs = require('node:fs');
const { campaignFile, sessionSummary } = require('../config');
const { getDatabase } = require('../economy/db');
const { chatJson } = require('../llm');
const { loadCampaign } = require('../campaign');
const { getSession, saveSummary, parseSummary } = require('./archive');
const {
  transcriptLines, hasEnoughText, summarizeLines, summaryPayload,
} = require('./summary');
const { canEmbed } = require('../dice/embed');

// Résumés en cours de génération, par identifiant de séance : un 2ᵉ appel attend le même résultat.
const generating = new Map();

// Résumé de la séance (enregistrée en base), généré au besoin ; null si la séance est trop courte.
function summaryOf(row, { onProgress } = {}) {
  const saved = parseSummary(row);
  if (saved) return Promise.resolve(saved);
  if (generating.has(row.id)) return generating.get(row.id);
  const task = (async () => {
    const lines = transcriptLines(await fs.promises.readFile(row.file, 'utf8'));
    if (!hasEnoughText(lines)) return null;
    const summary = await summarizeLines(lines, {
      chat: chatJson, context: loadCampaign(campaignFile).context, onProgress,
    });
    saveSummary(getDatabase(), row.id, summary);
    return summary;
  })().finally(() => generating.delete(row.id));
  generating.set(row.id, task);
  return task;
}

// Fichier de la séance assez long pour un résumé ?
async function worthSummarizing(row) {
  try {
    return hasEnoughText(transcriptLines(await fs.promises.readFile(row.file, 'utf8')));
  } catch {
    return false;
  }
}

// Raison d'un échec, à afficher aux joueurs.
function summaryError(error) {
  if (error?.name === 'TimeoutError') return 'le modèle de langage a mis trop de temps à répondre';
  if (error?.message === 'fetch failed') return 'LM Studio injoignable';
  if (error?.code === 'ENOENT') return 'fichier de transcription introuvable';
  return 'erreur du modèle de langage (voir les journaux du bot)';
}

const sessionDate = (row) => new Date(row.started_at).toLocaleDateString('fr-FR');

// Publie le résumé à la fin d'une séance : message d'attente, puis résumé à la place.
async function postSessionSummary(session) {
  if (!sessionSummary || !session.archiveId) return;
  const row = getSession(getDatabase(), session.archiveId);
  if (!row || !(await worthSummarizing(row))) return;
  const waiting = '📜 Résumé de la séance en préparation…';
  const message = await session.textChannel.send(waiting);
  try {
    const summary = await summaryOf(row, {
      onProgress: (done, total) => void message.edit(`${waiting} (${done}/${total})`).catch(() => {}),
    });
    const title = `📜 Résumé de la séance — ${row.voice_channel_name}, ${sessionDate(row)}`;
    await message.edit({ content: '', ...summaryPayload(summary, { title, canEmbed: canEmbed(session.textChannel) }) });
  } catch (error) {
    console.error('Résumé de la séance impossible :', error.message);
    await message.edit(`Résumé indisponible : ${summaryError(error)}. Réessayez plus tard avec \`/transcription recap\`.`)
      .catch(() => {});
  }
}

module.exports = {
  summaryOf, worthSummarizing, summaryError, sessionDate, postSessionSummary,
};
