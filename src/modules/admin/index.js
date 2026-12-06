// Module « Administration » : amendes et récompenses (permission « Gérer le serveur »), réglages du serveur,
// idées et signalements de bugs (ouverts à tous).
const {
  SlashCommandBuilder, EmbedBuilder, Colors, PermissionFlagsBits, ChannelType, ButtonStyle, ComponentType,
} = require('discord.js');
const { getDatabase } = require('../../economy/db');
const {
  fine, removeLastFine, unlock, transfer, balanceOf,
} = require('../../economy/accounts');
const { getSettings, setSetting } = require('../../economy/settings');
const { RULES } = require('../../economy/kinds');
const {
  money, me, bankId, targetOf, ephemeral, authorName, noMentions, button, row,
} = require('../shared');

const CHANNELS = {
  annonces: { field: 'announce_channel', name: 'annonces (loterie, quêtes, fun fact)' },
  idees: { field: 'ideas_channel', name: 'idées' },
  bugs: { field: 'bugs_channel', name: 'signalements de bugs' },
};
const NEEDED = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];

// Cible humaine obligatoire ; répond et renvoie null si c'est un bot.
async function humanTarget(interaction) {
  me(interaction);
  const target = targetOf(interaction, 'membre');
  if (target.user.bot) {
    await interaction.reply(ephemeral('Cette commande ne s’applique pas aux bots.'));
    return null;
  }
  return target;
}

async function fineCommand(interaction) {
  const target = await humanTarget(interaction);
  if (!target) return undefined;
  const result = fine(getDatabase(), {
    guildId: interaction.guildId, userId: target.user.id, bankId: bankId(interaction), channelId: interaction.channelId,
  });
  const rank = result.count + 1;
  return interaction.reply({
    content: `${target.user}, ce n’est pas bien : c’est ta ${rank}${rank === 1 ? 're' : 'e'} amende aujourd’hui. `
      + `Elle t’a coûté ${money(result.cost)} et la prochaine coûtera ${money(result.next)}.\n`
      + (result.inDebt
        ? 'Te voilà endetté : ton compte est bloqué jusqu’à ce qu’un admin le débloque avec /debloquer.'
        : 'Attention, on s’endette vite !'),
    allowedMentions: { users: [target.user.id] },
  });
}

async function rewardCommand(interaction) {
  const target = await humanTarget(interaction);
  if (!target) return undefined;
  const amount = interaction.options.getInteger('montant');
  const db = getDatabase();
  const bank = bankId(interaction);
  const funds = balanceOf(db, interaction.guildId, bank);
  if (funds < amount) {
    return interaction.reply(ephemeral(`Je ne peux pas récompenser avec de l’argent que je n’ai pas : la banque du serveur n’a que ${money(funds)}. `
      + 'Rien ne t’empêche de payer toi-même avec /payer !'));
  }
  transfer(db, {
    guildId: interaction.guildId, payerId: bank, receiverId: target.user.id, channelId: interaction.channelId, kind: 'recompense', amount,
  });
  return interaction.reply({
    content: `Félicitations ${target.user}, voici ta récompense de ${money(amount)} ! Ton compte s’élève à ${money(balanceOf(db, interaction.guildId, target.user.id))}.`,
    allowedMentions: { users: [target.user.id] },
  });
}

async function cancelFine(interaction) {
  const target = await humanTarget(interaction);
  if (!target) return undefined;
  const removed = removeLastFine(getDatabase(), { guildId: interaction.guildId, userId: target.user.id });
  return interaction.reply({
    content: removed ? `La dernière amende de ${target.name} a été annulée et remboursée.` : `${target.name} n’a reçu aucune amende aujourd’hui.`,
    allowedMentions: noMentions,
  });
}

async function unlockCommand(interaction) {
  const target = await humanTarget(interaction);
  if (!target) return undefined;
  unlock(getDatabase(), interaction.guildId, target.user.id);
  const debt = target.account.balance < 0 ? ` Son solde reste négatif (${money(target.account.balance)}) : il doit d’abord le renflouer.` : '';
  return interaction.reply({ content: `Le compte de ${target.name} est débloqué.${debt}`, allowedMentions: noMentions });
}

function settingsEmbed(guildId) {
  const settings = getSettings(getDatabase(), guildId);
  const channel = (id) => (id ? `<#${id}>` : 'non configuré');
  return new EmbedBuilder()
    .setColor(Colors.Blurple)
    .setTitle('Réglages du serveur')
    .addFields(
      ...Object.values(CHANNELS).map(({ field, name }) => ({ name: `Salon ${name}`, value: channel(settings[field]) })),
      { name: 'Rôle « jeux » (mentionné pour les défis ouverts)', value: settings.games_role ? `<@&${settings.games_role}>` : 'aucun' },
    );
}

async function config(interaction) {
  const db = getDatabase();
  const sub = interaction.options.getSubcommand();
  if (sub === 'salon') {
    const type = CHANNELS[interaction.options.getString('type')];
    const channel = interaction.options.getChannel('salon');
    setSetting(db, interaction.guildId, type.field, channel?.id ?? null);
    let warning = '';
    if (channel) {
      const missing = channel.permissionsFor?.(interaction.guild.members.me)?.missing(NEEDED) ?? [];
      if (missing.length) warning = '\n⚠️ Je n’ai pas toutes les permissions dans ce salon (voir le salon, envoyer des messages, intégrer des liens).';
    }
    return interaction.reply(ephemeral(`${channel ? `Salon ${type.name} : ${channel}.` : `Salon ${type.name} retiré.`}${warning}`));
  }
  if (sub === 'role-jeux') {
    const role = interaction.options.getRole('role');
    setSetting(db, interaction.guildId, 'games_role', role?.id ?? null);
    return interaction.reply(ephemeral(role ? `Le rôle ${role} sera mentionné pour les défis ouverts.` : 'Plus aucun rôle mentionné pour les défis ouverts.'));
  }
  return interaction.reply(ephemeral({ embeds: [settingsEmbed(interaction.guildId)] }));
}

// Embed d'une idée ou d'un bug : auteur, date, salon, texte.
function reportEmbed(interaction, { title, color, text }) {
  return new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setAuthor({ name: authorName(interaction), iconURL: interaction.user.displayAvatarURL() })
    .addFields(
      { name: 'Date', value: `<t:${Math.floor(Date.now() / 1000)}:f>`, inline: true },
      { name: 'Salon', value: `${interaction.channel ?? 'inconnu'}`, inline: true },
      { name: 'Message', value: text },
    );
}

// Envoie l'embed dans le salon configuré ; renvoie un message d'erreur, ou null.
async function sendToChannel(interaction, field, embed) {
  const id = getSettings(getDatabase(), interaction.guildId)[field];
  if (!id) return 'Aucun salon n’est configuré pour cela : un admin peut en choisir un avec /config salon.';
  try {
    const channel = await interaction.guild.channels.fetch(id);
    await channel.send({ embeds: [embed], allowedMentions: noMentions });
    return null;
  } catch (error) {
    console.error('Envoi dans le salon configuré impossible :', error.message);
    return 'Je n’arrive pas à écrire dans le salon configuré : vérifiez qu’il existe toujours et que j’y ai accès.';
  }
}

async function idea(interaction) {
  const embed = reportEmbed(interaction, { title: '💡 Idée', color: Colors.Gold, text: interaction.options.getString('texte') });
  const problem = await sendToChannel(interaction, 'ideas_channel', embed);
  return interaction.reply(ephemeral(problem ?? 'Merci pour cette idée ! Elle a été transmise.'));
}

async function bug(interaction) {
  const embed = reportEmbed(interaction, { title: '🐞 Signalement de bug', color: Colors.Red, text: interaction.options.getString('texte') });
  const response = await interaction.reply({
    ...ephemeral({ content: 'Voici ton signalement. Tu confirmes l’envoi ?', embeds: [embed] }),
    components: [row(button('envoyer', 'Envoyer', ButtonStyle.Success), button('annuler', 'Annuler', ButtonStyle.Secondary))],
    withResponse: true,
  });
  const click = await response.resource.message.awaitMessageComponent({
    componentType: ComponentType.Button, time: RULES.timeouts.bug,
  }).catch(() => null);
  if (!click) return interaction.editReply({ content: 'Signalement abandonné.', components: [] }).catch(() => {});
  if (click.customId === 'annuler') return click.update({ content: 'Signalement annulé.', embeds: [], components: [] });
  const problem = await sendToChannel(interaction, 'bugs_channel', embed);
  return click.update({ content: problem ?? 'Merci ! Ton signalement a été transmis.', embeds: problem ? [] : [embed], components: [] });
}

const adminOnly = (builder) => builder.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
const memberOption = (option) => option.setName('membre').setDescription('Membre concerné').setRequired(true);
const textOption = (description) => (option) => option.setName('texte').setDescription(description).setRequired(true).setMaxLength(1000);

module.exports = {
  name: 'administration',
  title: 'Administration',
  description: 'Amendes, récompenses et réglages (permission « Gérer le serveur »), idées et bugs (tous).',
  commands: [
    {
      data: adminOnly(new SlashCommandBuilder().setName('amende').setDescription('Amende progressive (3, puis ×1,5 à chaque amende du jour)')
        .addUserOption(memberOption)),
      run: fineCommand,
      admin: true,
    },
    {
      data: adminOnly(new SlashCommandBuilder().setName('recompense').setDescription('Récompense un membre avec l’argent de la banque du serveur')
        .addUserOption(memberOption)
        .addIntegerOption((option) => option.setName('montant').setDescription('Montant de la récompense').setRequired(true).setMinValue(1))),
      run: rewardCommand,
      admin: true,
    },
    {
      data: adminOnly(new SlashCommandBuilder().setName('annuler-amende').setDescription('Annule et rembourse la dernière amende du jour d’un membre')
        .addUserOption(memberOption)),
      run: cancelFine,
      admin: true,
    },
    {
      data: adminOnly(new SlashCommandBuilder().setName('debloquer').setDescription('Débloque le compte d’un membre bloqué après une dette')
        .addUserOption(memberOption)),
      run: unlockCommand,
      admin: true,
    },
    {
      data: adminOnly(new SlashCommandBuilder().setName('config').setDescription('Réglages du bot sur ce serveur')
        .addSubcommand((sub) => sub.setName('voir').setDescription('Affiche les réglages actuels'))
        .addSubcommand((sub) => sub.setName('salon').setDescription('Choisit (ou retire) un salon')
          .addStringOption((option) => option.setName('type').setDescription('Usage du salon').setRequired(true)
            .addChoices(...Object.entries(CHANNELS).map(([value, { name }]) => ({ name, value }))))
          .addChannelOption((option) => option.setName('salon').setDescription('Salon à utiliser (vide pour retirer)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
        .addSubcommand((sub) => sub.setName('role-jeux').setDescription('Rôle mentionné pour les défis ouverts (vide pour retirer)')
          .addRoleOption((option) => option.setName('role').setDescription('Rôle à mentionner')))),
      run: config,
      admin: true,
    },
    {
      data: new SlashCommandBuilder().setName('idee').setDescription('Propose une idée pour améliorer le bot ou le serveur')
        .addStringOption(textOption('Ton idée')),
      run: idea,
    },
    {
      data: new SlashCommandBuilder().setName('bug').setDescription('Signale un bug')
        .addStringOption(textOption('Description du problème')),
      run: bug,
    },
  ],
};
