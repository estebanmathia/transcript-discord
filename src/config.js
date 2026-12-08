// Réglages du bot, lus une fois au démarrage depuis les variables d'environnement (ou le fichier .env).
require('dotenv').config();
const path = require('node:path');

const root = path.join(__dirname, '..'); // racine du projet (le dossier qui contient src/)

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('Définissez DISCORD_TOKEN avant de démarrer le bot.');
  process.exit(1);
}
// Nombre de minutes (0 pour désactiver), sinon arrêt avec un message clair.
function minutes(name, fallback) {
  const value = Number(process.env[name] || fallback);
  if (!(value >= 0)) {
    console.error(`${name} doit être un nombre de minutes (0 pour désactiver).`);
    process.exit(1);
  }
  return value;
}
const autoImageMinutes = minutes('AUTO_IMAGE_MINUTES', 5);
const autoLeaveMinutes = minutes('AUTO_LEAVE_MINUTES', 5);

const lotteryTime = (process.env.LOTTERY_TIME || '18:00').trim().toLowerCase();
const lotteryMatch = /^(\d{1,2}):(\d{2})$/.exec(lotteryTime);
if (lotteryTime !== 'off' && !(lotteryMatch && Number(lotteryMatch[1]) < 24 && Number(lotteryMatch[2]) < 60)) {
  console.error('LOTTERY_TIME doit être une heure au format HH:MM (par exemple 18:00), ou off.');
  process.exit(1);
}

module.exports = {
  token,
  autoImageMinutes,
  autoLeaveMinutes,
  sessionSummary: (process.env.SESSION_SUMMARY || 'on').trim().toLowerCase() !== 'off',

  // Économie et mini-jeux (commandes slash).
  economyDb: path.resolve(root, process.env.ECONOMY_DB || 'data/economie.sqlite'),
  currencyName: process.env.CURRENCY_NAME || 'pièces',
  currencyEmoji: process.env.CURRENCY_EMOJI || '🪙',
  lotteryTime: lotteryMatch ? `${lotteryMatch[1].padStart(2, '0')}:${lotteryMatch[2]}` : null,
  funFact: (process.env.FUN_FACT || 'on').trim().toLowerCase() !== 'off',
  commandsGuildId: process.env.COMMANDS_GUILD_ID || null,

  transcriptsDir: path.resolve(root, process.env.TRANSCRIPTS_DIR || 'transcripts'),
  campaignFile: path.resolve(root, process.env.CAMPAIGN_FILE || 'campagne.txt'),
  modelsDir: path.join(root, 'models'),

  // Transcription. 16 kHz : fréquence attendue par Whisper et utilisée pour décoder l'audio.
  sampleRate: 16000,
  whisperModel: process.env.WHISPER_MODEL || 'onnx-community/whisper-large-v3-turbo',
  whisperDevice: process.env.WHISPER_DEVICE || (process.platform === 'win32' ? 'dml' : 'cpu'),
  whisperLanguage: process.env.WHISPER_LANGUAGE || 'french',

  // Illustrations : LM Studio (modèle de langage) et stable-diffusion.cpp (images).
  llmUrl: (process.env.LLM_URL || 'http://127.0.0.1:1234/v1').replace(/\/+$/, ''),
  llmModel: process.env.LLM_MODEL || 'google/gemma-4-e4b',
  llmGpu: process.env.LLM_GPU || 'off',
  sdUrl: (process.env.SD_URL || 'http://127.0.0.1:7860').replace(/\/+$/, ''),
  sdServer: process.env.SD_SERVER,
  imageStyle: process.env.IMAGE_STYLE || 'fantasy illustration, digital painting, dramatic lighting, highly detailed',
};
