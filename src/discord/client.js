// Client Discord : intentions, messages (commandes « ! »), interactions (commandes slash) et démarrage
// (enregistrement des commandes, tâche minute). La connexion est lancée par index.js.
const {
  Client, GatewayIntentBits, Events, ActivityType,
} = require('discord.js');
const { handleMessage } = require('./commands');
const { registerCommands, handleInteraction } = require('./slash');
const { startScheduler } = require('../economy/scheduler');
const { onVoiceStateUpdate, recoverSessions } = require('../session/sessions');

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

// Salon vocal transcrit : suivre le bot s'il est déplacé, partir quand il n'y a plus personne.
client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  try {
    onVoiceStateUpdate(oldState, newState);
  } catch (error) {
    console.error('Suivi du salon vocal impossible :', error.message);
  }
});

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Connecté en tant que ${readyClient.user.tag}`);
  readyClient.user.setPresence({ activities: [{ name: '/aide', type: ActivityType.Playing }] });
  try {
    console.log(await registerCommands(readyClient));
  } catch (error) {
    console.error('Enregistrement des commandes slash impossible :', error.message);
  }
  // Quêtes, loterie et info inutile du jour (une fois par jour et par serveur).
  startScheduler(readyClient);
  // Séances interrompues par un arrêt brutal du bot : fichier terminé et envoyé.
  await recoverSessions(readyClient).catch((error) => console.error('Reprise des séances interrompues impossible :', error.message));
});

module.exports = { client };
