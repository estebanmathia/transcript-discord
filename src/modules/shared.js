// Outils communs aux modules : comptes du membre et de la cible, montants, embeds d'erreur, boutons et modales.
const {
  EmbedBuilder, Colors, MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle, LabelBuilder, TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { currencyEmoji } = require('../config');
const { getDatabase } = require('../economy/db');
const {
  ensureAccount, canPay, balanceOf, isPlaying,
} = require('../economy/accounts');
const { getSettings } = require('../economy/settings');

// Aucune mention ne notifie par défaut ; chaque commande autorise explicitement qui elle veut prévenir.
const noMentions = { parse: [] };

const formatNumber = (value) => Number(value).toLocaleString('fr-FR');
const money = (value) => `${formatNumber(value)} ${currencyEmoji}`;

const ephemeral = (payload) => ({
  ...(typeof payload === 'string' ? { content: payload } : payload),
  flags: MessageFlags.Ephemeral,
  allowedMentions: noMentions,
});

const authorName = (interaction) => interaction.member?.displayName ?? interaction.user.displayName ?? interaction.user.username;

// Compte de l'auteur de la commande (créé au besoin, nom affiché tenu à jour).
function me(interaction) {
  return ensureAccount(getDatabase(), interaction.guildId, interaction.user.id, authorName(interaction));
}

// Compte de la banque du serveur : celui du bot.
function bankId(interaction) {
  const { user } = interaction.client;
  ensureAccount(getDatabase(), interaction.guildId, user.id, user.displayName ?? user.username);
  return user.id;
}

// Membre passé en option (ou l'auteur si l'option est absente) : { user, name, account }.
function targetOf(interaction, option, { fallbackToMe = true } = {}) {
  const user = interaction.options.getUser(option);
  if (!user) return fallbackToMe ? { user: interaction.user, name: authorName(interaction), account: me(interaction) } : null;
  const name = interaction.options.getMember(option)?.displayName ?? user.displayName ?? user.username;
  if (user.bot && user.id !== interaction.client.user.id) return { user, name, account: null };
  if (user.id === interaction.client.user.id) bankId(interaction);
  const account = ensureAccount(getDatabase(), interaction.guildId, user.id, user.bot ? null : name);
  return { user, name, account };
}

// Compte d'un membre qui clique sur un bouton.
function clickerAccount(click) {
  const name = click.member?.displayName ?? click.user.displayName ?? click.user.username;
  return ensureAccount(getDatabase(), click.guildId, click.user.id, name);
}

const colorOf = (account) => Number.parseInt(account?.color ?? '57f287', 16);

const errorEmbed = (title, description) => new EmbedBuilder().setColor(Colors.Red).setTitle(title).setDescription(description);

const securityEmbed = () => errorEmbed(
  'Politique de sécurité',
  'Impossible pour l’instant : vérifie que tu n’es pas endetté, que ton compte n’est pas bloqué, qu’aucun paiement n’est en attente '
  + 'et que tu n’as pas de partie en cours (mines, blackjack, quitte ou double).',
);

// Raison pour laquelle un membre ne peut pas miser `stake` (null s'il peut).
function stakeProblem(account, stake, { self = true, name = account.name } = {}) {
  const db = getDatabase();
  if (isPlaying(account.guild_id, account.user_id)) {
    return self ? 'Termine d’abord ta partie en cours.' : `${name} a déjà une partie en cours.`;
  }
  if (!canPay(db, account.guild_id, account.user_id)) {
    return self
      ? 'Tu ne peux pas jouer pour l’instant : vérifie que tu n’es pas endetté, que ton compte n’est pas bloqué et qu’aucun paiement n’est en attente.'
      : `${name} ne peut pas jouer pour l’instant (dette, compte bloqué ou paiement en attente).`;
  }
  if (balanceOf(db, account.guild_id, account.user_id) < stake) {
    return self
      ? `Tu n’as pas assez de fonds : il te faut ${money(stake)}.`
      : `${name} n’a pas assez de fonds pour une mise de ${money(stake)}.`;
  }
  return null;
}

// Mention du rôle « jeux » du serveur, s'il est configuré.
function rolePing(guildId) {
  const role = getSettings(getDatabase(), guildId).games_role;
  return role ? { prefix: `<@&${role}> `, roles: [role] } : { prefix: '', roles: [] };
}

const button = (id, label, style = ButtonStyle.Primary, emoji = null) => {
  const built = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  return emoji ? built.setEmoji(emoji) : built;
};

const row = (...buttons) => new ActionRowBuilder().addComponents(...buttons);

// Champ de texte d'une modale (Discord limite le libellé à 45 caractères).
function textField({
  id, label, description, required = true, value, minLength, maxLength, paragraph = false,
}) {
  const input = new TextInputBuilder()
    .setCustomId(id)
    .setStyle(paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(required);
  if (value) input.setValue(value);
  if (minLength) input.setMinLength(minLength);
  if (maxLength) input.setMaxLength(maxLength);
  const field = new LabelBuilder().setLabel(label).setTextInputComponent(input);
  return description ? field.setDescription(description) : field;
}

// Répond et renvoie le message publié (pour y attacher un collecteur de boutons).
async function replyWithMessage(interaction, payload) {
  const response = await interaction.reply({ ...payload, withResponse: true });
  return response.resource.message;
}

module.exports = {
  noMentions,
  formatNumber,
  money,
  ephemeral,
  authorName,
  me,
  bankId,
  targetOf,
  clickerAccount,
  colorOf,
  errorEmbed,
  securityEmbed,
  stakeProblem,
  rolePing,
  button,
  row,
  textField,
  replyWithMessage,
};
