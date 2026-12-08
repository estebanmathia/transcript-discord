// Commandes envoyées dans un salon textuel : « !transcription » (rejoindre, quitter, illustrer, récapituler, chercher),
// « !roll » / « !r », et deux réponses secrètes en message privé. Les autres commandes sont des commandes slash (voir slash.js).
const { handleRoll } = require('./dice-command');
const {
  handleImage, handleQuit, handleJoin, handleRecap, handleSearch,
} = require('./transcription-command');
const { fromMessage } = require('./context');

const ROLL_COMMAND = /^!(?:roll|r)(?=\s|$)/i;
const IMAGE_COMMAND = '!transcription image';
const SEARCH_COMMAND = '!transcription chercher';
const LOVE = /je t[’']aime|i love (?:you|u)\b/i;
const ULTIMATE_QUESTION = 'quelle est la réponse à la vie, à l’univers et à tout le reste';

// Clins d'œil repris de La Direction : réponse en message privé (ignorée si le membre les refuse).
async function easterEggs(message) {
  const text = message.content.toLowerCase().replace(/'/g, '’');
  let answer = null;
  if (text.includes(ULTIMATE_QUESTION)) answer = '42, c’est la réponse. C’est un secret entre nous deux ;)';
  else if (message.mentions.users.has(message.client.user.id) && LOVE.test(message.content)) {
    answer = 'Je t’aime aussi, c’est un secret entre nous deux ;)';
  }
  if (answer) await message.author.send(answer).catch(() => {});
}

async function handleMessage(message) {
  if (!message.guild || message.author.bot) return undefined;
  await easterEggs(message);
  const content = message.content.trim();
  const roll = ROLL_COMMAND.exec(content);
  if (roll) return handleRoll(fromMessage(message), content.slice(roll[0].length));

  const command = content.toLowerCase();
  const imageCommand = command === IMAGE_COMMAND || command.startsWith(`${IMAGE_COMMAND} `);
  if (imageCommand) return handleImage(fromMessage(message), content.slice(IMAGE_COMMAND.length).trim());
  if (command === '!transcription quitter') return handleQuit(fromMessage(message));
  if (command === '!transcription rejoindre') return handleJoin(fromMessage(message));
  if (command === '!transcription recap') return handleRecap(fromMessage(message));
  if (command === SEARCH_COMMAND || command.startsWith(`${SEARCH_COMMAND} `)) {
    return handleSearch(fromMessage(message), content.slice(SEARCH_COMMAND.length));
  }
  return undefined;
}

module.exports = { handleMessage };
