// Sessions de transcription, une par serveur : démarrer, arrêter et sauvegarder la transcription, reprendre après une
// coupure vocale, partir quand le salon est vide et terminer au redémarrage les séances interrompues.
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const {
  joinVoiceChannel, entersState, VoiceConnectionStatus,
} = require('@discordjs/voice');
const { transcriptsDir, autoImageMinutes, autoLeaveMinutes } = require('../config');
const { getDatabase } = require('../economy/db');
const { fileName, formatEntry, mergeEntries } = require('./transcript');
const { captureSpeech } = require('./capture');
const {
  recordStart, recordEnd, recordParticipants, unfinishedSessions,
} = require('./archive');
const { postSessionSummary } = require('./recap');
const { sendDiceStats } = require('../dice/stats');

// Sessions actives, indexées par identifiant de serveur.
const sessions = new Map();

// Séance terminée en base (elle ne sera pas reprise au prochain démarrage), avec ses participants : les membres
// qui ont parlé ou lancé les dés.
function markEnded(session) {
  if (!session.archiveId) return;
  try {
    const db = getDatabase();
    recordEnd(db, session.archiveId);
    recordParticipants(db, session.archiveId, new Set(session.entries.map((entry) => entry.userId).filter(Boolean)));
  } catch (error) {
    console.error('Clôture de la séance en base impossible :', error.message);
  }
}

// Enregistre le fichier final (trié, interventions fusionnées), l'envoie avec les statistiques de dés, puis le résumé.
// `taskTimeout` : attente maximale des transcriptions et illustrations en cours (arrêt du bot) ; `summary: false`
// pour ne pas lancer le résumé, qui peut prendre plusieurs minutes.
async function saveTranscript(session, { taskTimeout = null, summary = true } = {}) {
  if (!session.file) return;
  const pending = Promise.allSettled(session.tasks);
  await (taskTimeout ? Promise.race([pending, sleep(taskTimeout)]) : pending);
  session.saved = true;
  const entries = mergeEntries(session.entries.sort((a, b) => a.startedAt - b.startedAt));
  const body = entries.length ? entries.map(formatEntry).join('') : '(aucune intervention transcrite)\n';
  try {
    fs.writeFileSync(session.file, `${session.header}${body}\nFin : ${new Date().toLocaleString('fr-FR')}\n`);
    console.log(`Transcription enregistrée : ${session.file}`);
    markEnded(session);
    await session.textChannel.send({ content: 'Transcription de la session :', files: [session.file] });
  } catch (error) {
    console.error('Enregistrement ou envoi de la transcription impossible :', error.message);
    await session.textChannel.send('Le fichier de transcription n’a pas pu être envoyé. Vérifiez les journaux du bot.')
      .catch(() => {});
  }
  try {
    await sendDiceStats(session);
  } catch (error) {
    console.error('Envoi des statistiques de dés impossible :', error.message);
    await session.textChannel.send('Les statistiques de dés n’ont pas pu être envoyées. Vérifiez les journaux du bot.')
      .catch(() => {});
  }
  if (summary) await postSessionSummary(session).catch((error) => console.error('Résumé de la séance impossible :', error.message));
}

// Arrête la session : plus de nouvelles interventions, puis sauvegarde après les passages en cours
// (`session.saving` permet d'attendre la fin de l'envoi). `options` : voir saveTranscript.
function stopSession(session, options) {
  if (sessions.get(session.guildId) !== session) return false;
  sessions.delete(session.guildId);
  session.stopped = true;
  clearTimeout(session.emptyTimer);
  for (const capture of session.captures.values()) capture.finish();
  session.saving = saveTranscript(session, options)
    .catch((error) => console.error('Sauvegarde de la transcription impossible :', error.message));
  session.connection.destroy();
  return true;
}

// Arrête toutes les sessions (arrêt du bot) et attend que leurs fichiers soient enregistrés et envoyés.
async function stopAllSessions(options) {
  const active = [...sessions.values()];
  for (const session of active) stopSession(session, options);
  await Promise.allSettled(active.map((session) => session.saving));
}

const humansIn = (channel) => (channel ? channel.members.filter((member) => !member.user.bot).size : 0);

// Lance (ou annule) l'arrêt automatique selon qu'il reste quelqu'un dans le salon transcrit.
function checkPresence(session) {
  if (!autoLeaveMinutes || session.stopped) return;
  const channel = () => session.guild.channels.cache.get(session.voiceChannelId);
  if (humansIn(channel())) {
    clearTimeout(session.emptyTimer);
    session.emptyTimer = null;
    return;
  }
  if (session.emptyTimer) return;
  session.emptyTimer = setTimeout(() => {
    session.emptyTimer = null;
    if (humansIn(channel()) || !stopSession(session)) return;
    void session.textChannel.send(`Plus personne dans le salon vocal depuis ${autoLeaveMinutes} min : transcription arrêtée.`)
      .catch(() => {});
  }, autoLeaveMinutes * 60000);
}

// Changement dans un salon vocal (événement VoiceStateUpdate) : suit le bot s'il est déplacé et surveille la présence.
function onVoiceStateUpdate(oldState, newState) {
  const session = sessions.get(newState.guild.id);
  if (!session || session.stopped) return;
  const bot = newState.id === newState.client.user.id;
  if (bot && newState.channelId && newState.channelId !== session.voiceChannelId) {
    session.voiceChannelId = newState.channelId;
    session.voiceChannelName = newState.channel?.name ?? session.voiceChannelName;
  }
  if (bot || oldState.channelId === session.voiceChannelId || newState.channelId === session.voiceChannelId) {
    checkPresence(session);
  }
}

// Démarre une session après « !transcription rejoindre » ou « /transcription rejoindre » (le salon vocal a déjà
// été vérifié). `ctx` : contexte commun message / interaction (voir discord/context.js).
async function startSession(ctx, voiceChannel) {
  const connection = joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId: ctx.guild.id,
    adapterCreator: ctx.guild.voiceAdapterCreator,
    selfDeaf: false,
  });
  const startedAt = new Date();
  const file = path.join(transcriptsDir, fileName(startedAt, voiceChannel.name));
  const session = {
    guild: ctx.guild,
    guildId: ctx.guild.id,
    voiceChannelId: voiceChannel.id,
    voiceChannelName: voiceChannel.name,
    textChannel: ctx.channel,
    startedAt,
    connection,
    stopped: false,
    saved: false,
    saving: null,
    archiveId: null,
    emptyTimer: null,
    captures: new Map(),
    tasks: new Set(),
    entries: [],
    file: null,
    illustrating: null,
    lastImageAt: 0,
    lastCheckAt: 0,
    lastCaption: '',
    dice: new Map(), // statistiques de dés par joueur (voir dice/stats.js)
    header: `Transcription du salon vocal « ${voiceChannel.name} » (${ctx.guild.name})\n`
      + `Début : ${startedAt.toLocaleString('fr-FR')}\n\n`,
  };
  sessions.set(ctx.guild.id, session);
  connection.on('error', (error) => console.error('Connexion vocale :', error.message));
  // Déplacement du bot ou coupure brève : la connexion repasse par Signalling ou Connecting et se rétablit seule.
  // Sinon (bot déconnecté du salon, coupure longue), la session s'arrête.
  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5000),
      ]);
    } catch {
      if (stopSession(session)) {
        void session.textChannel.send('Connexion vocale interrompue ; transcription arrêtée.').catch(() => {});
      }
    }
  });
  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 20000);
    if (session.stopped) return;
    fs.writeFileSync(file, session.header, { flag: 'wx' });
    session.file = file;
    try {
      session.archiveId = recordStart(getDatabase(), {
        guildId: ctx.guild.id,
        voiceChannelName: voiceChannel.name,
        textChannelId: ctx.channel.id,
        file,
        startedAt: startedAt.getTime(),
      });
    } catch (error) {
      console.error('Enregistrement de la séance en base impossible :', error.message);
    }
    await ctx.reply('Transcription active. Les propos sont transcrits localement et le fichier texte sera envoyé dans ce salon à la fin de la session ; assurez-vous que tous les participants y consentent. '
      + `Envoyez \`/transcription image\` (ou \`!transcription image\`) pour illustrer la scène en cours${autoImageMinutes ? ' ; les moments forts sont aussi illustrés automatiquement' : ''}.`);
    if (session.stopped) return;
    connection.receiver.speaking.on('start', (userId) => captureSpeech(session, userId));
    for (const userId of connection.receiver.speaking.users.keys()) captureSpeech(session, userId);
  } catch (error) {
    stopSession(session);
    console.error('Démarrage de la transcription impossible :', error.message);
    await ctx.reply('Impossible de démarrer la transcription.').catch(() => {});
  }
}

// Au démarrage : termine les séances que le bot n'a pas pu clore (arrêt brutal) et envoie leur fichier tel quel,
// dans l'ordre d'arrivée des interventions. Les statistiques de dés de ces séances sont perdues.
async function recoverSessions(client) {
  const db = getDatabase();
  for (const row of unfinishedSessions(db)) {
    if ([...sessions.values()].some((session) => session.archiveId === row.id)) continue;
    const exists = fs.existsSync(row.file);
    try {
      if (exists) fs.appendFileSync(row.file, `\nFin : séance interrompue (arrêt du bot), terminée le ${new Date().toLocaleString('fr-FR')}\n`);
    } catch (error) {
      console.error(`Clôture de ${row.file} impossible :`, error.message);
    }
    recordEnd(db, row.id);
    if (!exists) continue;
    try {
      const channel = await client.channels.fetch(row.text_channel_id);
      await channel.send({
        content: `Transcription de la séance du ${new Date(row.started_at).toLocaleString('fr-FR')} dans « ${row.voice_channel_name} », `
          + 'interrompue par un arrêt du bot :',
        files: [row.file],
        allowedMentions: { parse: [] },
      });
      console.log(`Séance interrompue envoyée : ${row.file}`);
    } catch (error) {
      console.error(`Envoi de la séance interrompue ${row.file} impossible :`, error.message);
    }
  }
}

module.exports = {
  sessions, startSession, stopSession, stopAllSessions, onVoiceStateUpdate, recoverSessions,
};
