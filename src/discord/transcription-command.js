// Transcription : rejoindre, quitter, illustrer, récapituler et chercher, communs à « !transcription » et « /transcription ».
const fs = require('node:fs');
const { sessions, startSession, stopSession } = require('../session/sessions');
const { isSpeech, searchLines } = require('../session/transcript');
const { startIllustration } = require('../illustration/illustrate');
const { transcriberStatus } = require('../speech/whisper');
const { getDatabase } = require('../economy/db');
const { guildSessions, parseSummary } = require('../session/archive');
const {
  summaryOf, worthSummarizing, summaryError, sessionDate,
} = require('../session/recap');
const { summaryPayload } = require('../session/summary');

const voiceChannelOf = (ctx) => ctx.member?.voice?.channel ?? null;
const noMentions = { parse: [] };

function handleImage(ctx, request) {
  const voiceChannel = voiceChannelOf(ctx);
  const existing = sessions.get(ctx.guild.id);
  if (!existing?.file) return ctx.reply('Aucune transcription en cours.');
  if (!voiceChannel || voiceChannel.id !== existing.voiceChannelId) {
    return ctx.reply('Vous devez être dans le salon vocal transcrit pour demander une illustration.');
  }
  if (existing.illustrating) return ctx.reply('Une illustration est déjà en cours, réessayez dans un instant.');
  if (!request && !existing.entries.some(isSpeech)) {
    return ctx.reply('Rien à illustrer pour l’instant : aucune intervention transcrite.');
  }
  startIllustration(existing, request);
  return ctx.reply(`Illustration en préparation, elle sera publiée dans ${existing.textChannel}.`);
}

function handleQuit(ctx) {
  const voiceChannel = voiceChannelOf(ctx);
  const existing = sessions.get(ctx.guild.id);
  if (!existing) return ctx.reply('Aucune transcription en cours.');
  if (!voiceChannel || voiceChannel.id !== existing.voiceChannelId) {
    return ctx.reply('Vous devez être dans le salon vocal transcrit pour arrêter la transcription.');
  }
  stopSession(existing);
  return ctx.reply(`Transcription arrêtée. Le fichier sera envoyé dans ${existing.textChannel} une fois les derniers passages traités.`);
}

function handleJoin(ctx) {
  const { state } = transcriberStatus();
  if (state === 'loading') {
    return ctx.reply('Le modèle de transcription est encore en cours de chargement : réessayez dans quelques minutes.');
  }
  if (state === 'failed') {
    return ctx.reply('Transcription indisponible : le modèle de transcription n’a pas pu être chargé (voir les journaux du bot).');
  }
  const voiceChannel = voiceChannelOf(ctx);
  if (!voiceChannel) return ctx.reply('Rejoignez d’abord un salon vocal.');
  if (sessions.get(ctx.guild.id)) return ctx.reply('Une transcription est déjà en cours sur ce serveur.');
  return startSession(ctx, voiceChannel);
}

// Si la réponse n'est plus possible (interaction expirée après une longue génération), publie dans le salon.
const answer = (ctx, payload) => ctx.reply(payload).catch(() => ctx.channel.send(payload));

// « Précédemment… » : résumé de la dernière séance terminée assez longue, généré au besoin (plusieurs minutes).
async function handleRecap(ctx) {
  const rows = guildSessions(getDatabase(), ctx.guild.id, { ended: true, limit: 5 });
  for (const row of rows) {
    if (!parseSummary(row) && !(await worthSummarizing(row))) continue; // séance trop courte : on remonte plus loin
    const title = `📜 Précédemment… (séance du ${sessionDate(row)} dans « ${row.voice_channel_name} »)`;
    try {
      if (!parseSummary(row)) {
        await ctx.reply(`📜 Résumé de la séance du ${sessionDate(row)} en préparation : cela peut prendre quelques minutes…`);
      }
      const summary = await summaryOf(row);
      if (summary) return answer(ctx, summaryPayload(summary, { title, canEmbed: ctx.canEmbed }));
    } catch (error) {
      console.error('Récapitulatif impossible :', error.message);
      return answer(ctx, { content: `Résumé indisponible : ${summaryError(error)}.`, allowedMentions: noMentions });
    }
  }
  return ctx.reply(rows.length
    ? 'Les dernières séances sont trop courtes pour un résumé.'
    : 'Aucune séance terminée sur ce serveur (seules les séances transcrites depuis la mise à jour du bot sont connues).');
}

const MAX_RESULTS = 10;
const MAX_LENGTH = 1900;

// Recherche d'un mot ou d'une expression dans les transcriptions du serveur, de la plus récente à la plus ancienne.
async function handleSearch(ctx, query) {
  const wanted = query.trim();
  if (wanted.length < 3) return ctx.reply('Indiquez au moins 3 caractères à chercher.');
  const results = [];
  for (const row of guildSessions(getDatabase(), ctx.guild.id)) {
    if (results.length >= MAX_RESULTS) break;
    let text;
    try {
      text = await fs.promises.readFile(row.file, 'utf8');
    } catch {
      continue; // fichier supprimé ou déplacé
    }
    for (const line of searchLines(text, wanted, MAX_RESULTS - results.length)) results.push(`**${sessionDate(row)}** · ${line}`);
  }
  if (!results.length) {
    return ctx.reply({ content: `Aucune mention de « ${wanted} » dans les séances transcrites.`, allowedMentions: noMentions });
  }
  let content = `🔎 « ${wanted} » dans les séances transcrites :`;
  for (const result of results) {
    if (content.length + result.length + 1 > MAX_LENGTH) break;
    content += `\n${result}`;
  }
  return ctx.reply({ content, allowedMentions: noMentions });
}

module.exports = {
  handleImage, handleQuit, handleJoin, handleRecap, handleSearch,
};
