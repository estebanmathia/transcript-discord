// Transcription : rejoindre, quitter et illustrer, communs à « !transcription » et « /transcription ».
const { sessions, startSession, stopSession } = require('../session/sessions');
const { isSpeech } = require('../session/transcript');
const { startIllustration } = require('../illustration/illustrate');

const voiceChannelOf = (ctx) => ctx.member?.voice?.channel ?? null;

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
  const voiceChannel = voiceChannelOf(ctx);
  if (!voiceChannel) return ctx.reply('Rejoignez d’abord un salon vocal.');
  if (sessions.get(ctx.guild.id)) return ctx.reply('Une transcription est déjà en cours sur ce serveur.');
  return startSession(ctx, voiceChannel);
}

module.exports = { handleImage, handleQuit, handleJoin };
