// Client Discord : intentions, messages (commandes « ! »), interactions (commandes slash) et démarrage
// (enregistrement des commandes, tâche minute, fun fact). La connexion est lancée par index.js.
const {
  Client, GatewayIntentBits, Events, ActivityType,
} = require('discord.js');
const { funFact } = require('../config');
const { handleMessage } = require('./commands');
const { registerCommands, handleInteraction } = require('./slash');
const { startScheduler } = require('../economy/scheduler');
const { getDatabase } = require('../economy/db');
const { getSettings } = require('../economy/settings');
const { funFactMessage } = require('../modules/admin/fun-fact');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

client.on(Events.MessageCreate, (message) => {
  void handleMessage(message).catch((error) => console.error('Commande impossible :', error.message));
});

client.on(Events.InteractionCreate, (interaction) => {
  void handleInteraction(interaction).catch((error) => console.error('Interaction impossible :', error.message));
});

// Fun fact du jour dans le salon d'annonces de chaque serveur qui en a un.
async function postFunFact(readyClient) {
  const db = getDatabase();
  const channels = readyClient.guilds.cache.map((guild) => ({ guild, id: getSettings(db, guild.id).announce_channel }))
    .filter((entry) => entry.id);
  if (!channels.length) return;
  const content = await funFactMessage();
  if (!content) return;
  for (const { guild, id } of channels) {
    try {
      const channel = await guild.channels.fetch(id);
      await channel.send({ content, allowedMentions: { parse: [] } });
    } catch (error) {
      console.error(`Fun fact non publié sur ${guild.name} :`, error.message);
    }
  }
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Connecté en tant que ${readyClient.user.tag}`);
  readyClient.user.setPresence({ activities: [{ name: '/aide', type: ActivityType.Playing }] });
  try {
    console.log(await registerCommands(readyClient));
  } catch (error) {
    console.error('Enregistrement des commandes slash impossible :', error.message);
  }
  startScheduler(readyClient);
  if (funFact) void postFunFact(readyClient).catch((error) => console.error('Fun fact impossible :', error.message));
});

module.exports = { client };
