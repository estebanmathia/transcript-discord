// Commandes slash : enregistrement auprès de Discord et aiguillage des interactions vers les modules,
// avec vérification de la permission admin, délais entre deux utilisations et gestion des erreurs.
const { InteractionContextType, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { commandsGuildId } = require('../config');
const { modules } = require('../modules');

const commands = new Map();
for (const module of modules) {
  for (const command of module.commands) {
    command.data.setContexts(InteractionContextType.Guild); // jamais en message privé : l'économie est par serveur
    commands.set(command.data.name, command);
  }
}

// Enregistre (ou remplace) toutes les commandes : sur un seul serveur si COMMANDS_GUILD_ID est défini
// (mise à jour immédiate, pratique pour tester), sinon pour tous les serveurs.
async function registerCommands(client) {
  const definitions = [...commands.values()].map((command) => command.data.toJSON());
  if (commandsGuildId) {
    const guild = await client.guilds.fetch(commandsGuildId);
    await guild.commands.set(definitions);
    return `${definitions.length} commandes slash enregistrées sur le serveur ${guild.name}.`;
  }
  await client.application.commands.set(definitions);
  return `${definitions.length} commandes slash enregistrées.`;
}

const lastUse = new Map(); // « commande:membre » → horodatage

function cooldownLeft(command, userId) {
  if (!command.cooldown) return 0;
  const key = `${command.data.name}:${userId}`;
  const left = (lastUse.get(key) ?? 0) + command.cooldown * 1000 - Date.now();
  if (left > 0) return left;
  lastUse.set(key, Date.now());
  return 0;
}

const privately = (content) => ({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });

async function handleInteraction(interaction) {
  if (!interaction.isChatInputCommand()) return;
  const command = commands.get(interaction.commandName);
  if (!command) return;
  if (!interaction.inGuild()) {
    await interaction.reply(privately('Cette commande fonctionne uniquement sur un serveur.'));
    return;
  }
  if (command.admin && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply(privately('Il faut la permission « Gérer le serveur » pour utiliser cette commande.'));
    return;
  }
  const left = cooldownLeft(command, interaction.user.id);
  if (left) {
    await interaction.reply(privately(`Doucement ! Laisse-moi souffler : réessaie dans ${Math.ceil(left / 1000)} s.`));
    return;
  }
  try {
    await command.run(interaction);
  } catch (error) {
    console.error(`Commande /${interaction.commandName} impossible :`, error);
    const message = privately('Oups, quelque chose s’est mal passé. Réessaie dans un instant.');
    if (interaction.replied || interaction.deferred) await interaction.followUp(message).catch(() => {});
    else await interaction.reply(message).catch(() => {});
  }
}

module.exports = { registerCommands, handleInteraction, commands };
