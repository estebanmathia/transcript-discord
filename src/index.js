// Point d'entrée : ouvre la base de l'économie et connecte le bot à Discord, puis charge Whisper et démarre les
// serveurs locaux en arrière-plan (l'économie et les dés n'en ont pas besoin). Arrête proprement le bot sur signal.
require('./log');
const fs = require('node:fs');
const { setTimeout: sleep } = require('node:timers/promises');
const {
  token, transcriptsDir, whisperModel, whisperDevice, economyDb,
} = require('./config');
const { openDatabase, closeDatabase } = require('./economy/db');
const { client } = require('./discord/client');
const { loadTranscriber } = require('./speech/whisper');
const { stopAllSessions } = require('./session/sessions');
const {
  startLmStudio, startImageServer, stopImageServer, checkServices,
} = require('./illustration/servers');

async function startServices() {
  await Promise.all([startLmStudio(), startImageServer()]);
  for (const problem of await checkServices()) console.warn(problem);
}

async function startTranscriber() {
  console.log(`Chargement du modèle ${whisperModel} (${whisperDevice})…`);
  try {
    await loadTranscriber();
    console.log('Modèle de transcription prêt.');
  } catch (error) {
    console.error(`Transcription indisponible : chargement du modèle ${whisperModel} impossible :`, error.message);
  }
}

async function main() {
  fs.mkdirSync(transcriptsDir, { recursive: true });
  openDatabase(economyDb);
  const background = Promise.all([startServices(), startTranscriber()]);
  await client.login(token);
  await background;
}

// Arrêt : termine et envoie les transcriptions en cours (sans attendre plus de 15 s les derniers passages, et sans
// résumé, trop long), puis ferme la connexion et la base. Un 2ᵉ signal force l'arrêt immédiat.
const SHUTDOWN_LIMIT = 30000;
let stopping = false;

async function shutdown() {
  if (stopping) {
    console.warn('Arrêt forcé.');
    stopImageServer();
    process.exit(1);
  }
  stopping = true;
  console.log('Arrêt du bot…');
  try {
    await Promise.race([stopAllSessions({ taskTimeout: 15000, summary: false }), sleep(SHUTDOWN_LIMIT)]);
  } catch (error) {
    console.error('Enregistrement des transcriptions en cours impossible :', error.message);
  }
  stopImageServer();
  await Promise.resolve(client.destroy()).catch(() => {});
  try {
    closeDatabase();
  } catch (error) {
    console.error('Fermeture de la base impossible :', error.message);
  }
  process.exit(0);
}

// SIGHUP : fermeture de la fenêtre de console sous Windows (qui ne laisse que quelques secondes).
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => void shutdown());
}
process.on('exit', stopImageServer);

main().catch((error) => {
  console.error('Démarrage impossible :', error.message);
  stopImageServer();
  process.exit(1);
});
