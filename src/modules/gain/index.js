// Module « Gains » : récompenses quotidiennes, horaires et saisonnières, paiements et sécurité des paiements.
const {
  SlashCommandBuilder, ModalBuilder, ButtonStyle, ComponentType,
} = require('discord.js');
const { getDatabase } = require('../../economy/db');
const {
  balanceOf, canPay, countTransactions, transfer, getAccount, updateProfile, ensureAccount,
} = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const { randomInt } = require('../../economy/games');
const {
  startOfDay, startOfHour, isDecember, isFriday13,
} = require('../../economy/time');
const {
  hashPassword, verifyPassword, needsPassword, parsePercent,
} = require('../../economy/security');
const {
  money, ephemeral, me, bankId, targetOf, securityEmbed, noMentions, authorName, rolePing, button, row, textField,
  replyWithMessage,
} = require('../shared');
const { confirmWithPassword } = require('./password');

function reward(interaction, kind, amount) {
  const db = getDatabase();
  transfer(db, {
    guildId: interaction.guildId, receiverId: interaction.user.id, channelId: interaction.channelId, kind, amount,
  });
  const balance = balanceOf(db, interaction.guildId, interaction.user.id);
  return interaction.reply({
    content: `Voici ta récompense de ${money(amount)} ! Ton compte s’élève à ${money(balance)}.`,
    allowedMentions: noMentions,
  });
}

// Le membre a-t-il déjà reçu ce type de gain depuis `since` ?
const alreadyClaimed = (interaction, kind, since) => countTransactions(getDatabase(), {
  guildId: interaction.guildId, receiverId: interaction.user.id, kind, since,
}) > 0;

async function daily(interaction) {
  me(interaction);
  if (alreadyClaimed(interaction, 'daily', startOfDay())) {
    return interaction.reply(ephemeral('Tu t’es déjà servi aujourd’hui : c’est une seule fois par jour. Reviens demain !'));
  }
  const lucky = interaction.options.getBoolean('chanceux') ?? false;
  return reward(interaction, 'daily', lucky ? randomInt(0, 2 * RULES.daily) : RULES.daily);
}

async function hour(interaction) {
  me(interaction);
  if (alreadyClaimed(interaction, 'heure', startOfHour())) {
    return interaction.reply(ephemeral('Tu t’es déjà servi : c’est une seule fois par heure.'));
  }
  // La banque touche une part en plus : c'est la cagnotte de la loterie du jour.
  transfer(getDatabase(), {
    guildId: interaction.guildId, receiverId: bankId(interaction), channelId: interaction.channelId, kind: 'heure', amount: RULES.heureTax,
  });
  return reward(interaction, 'heure', RULES.heure);
}

async function advent(interaction) {
  me(interaction);
  if (!isDecember()) return interaction.reply(ephemeral('Patience : le calendrier de l’avent n’ouvre qu’en décembre.'));
  if (alreadyClaimed(interaction, 'avent', startOfDay())) {
    return interaction.reply(ephemeral('Une seule case du calendrier par jour ! Reviens demain.'));
  }
  return reward(interaction, 'avent', randomInt(...RULES.avent));
}

async function friday13(interaction) {
  me(interaction);
  if (!isFriday13()) return interaction.reply(ephemeral('Ce n’est pas un vendredi 13 !'));
  if (alreadyClaimed(interaction, 'vendredi13', startOfDay())) {
    return interaction.reply(ephemeral('Tu as déjà tenté ta chance aujourd’hui.'));
  }
  return reward(interaction, 'vendredi13', randomInt(...RULES.vendredi13));
}

// Vérifications communes aux paiements. Renvoie un message d'erreur, ou null.
function paymentProblem(interaction, amount) {
  const db = getDatabase();
  if (!canPay(db, interaction.guildId, interaction.user.id)) return { embeds: [securityEmbed()] };
  const balance = balanceOf(db, interaction.guildId, interaction.user.id);
  if (amount > balance) return { content: `Montant trop élevé : ton solde est de ${money(balance)}.` };
  return null;
}

async function pay(interaction) {
  const account = me(interaction);
  const target = targetOf(interaction, 'membre');
  const amount = interaction.options.getInteger('montant');
  if (target.user.bot) return interaction.reply(ephemeral('Les bots n’ont pas besoin d’argent.'));
  if (target.user.id === interaction.user.id) {
    return interaction.reply(ephemeral('Réfléchis… se transférer de l’argent à soi-même, ça n’a pas vraiment d’intérêt.'));
  }
  const problem = paymentProblem(interaction, amount);
  if (problem) return interaction.reply(ephemeral(problem));

  let respond = interaction;
  if (needsPassword(account, amount)) {
    respond = await confirmWithPassword(interaction, 'Confirmer le paiement');
    if (!respond) return undefined;
  }
  const done = transfer(getDatabase(), {
    guildId: interaction.guildId,
    payerId: interaction.user.id,
    receiverId: target.user.id,
    channelId: interaction.channelId,
    kind: 'don',
    amount,
  });
  if (!done) return respond.reply(ephemeral('Ton solde est insuffisant : le paiement est annulé.'));
  return respond.reply({
    content: `${interaction.user}, ton transfert de ${money(amount)} vers ${target.user} est effectué.`,
    allowedMentions: { users: [target.user.id] },
  });
}

async function payRandom(interaction) {
  const account = me(interaction);
  const amount = interaction.options.getInteger('montant');
  const problem = paymentProblem(interaction, amount);
  if (problem) return interaction.reply(ephemeral(problem));

  let respond = interaction;
  if (needsPassword(account, amount)) {
    respond = await confirmWithPassword(interaction, 'Confirmer le paiement');
    if (!respond) return undefined;
  }
  const name = authorName(interaction);
  const ping = rolePing(interaction.guildId);
  const message = await replyWithMessage(respond, {
    content: `${ping.prefix}${name} régale : ${money(amount)} pour le premier qui clique !`,
    components: [row(button('prendre', 'Je prends !', ButtonStyle.Success, '💸'))],
    allowedMentions: { roles: ping.roles },
  });
  let taken = false;
  const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, time: RULES.timeouts.duel });
  collector.on('collect', async (click) => {
    if (click.user.id === interaction.user.id) return click.reply(ephemeral('Tu ne peux pas te payer toi-même !'));
    if (taken) return click.reply(ephemeral('Trop tard, quelqu’un a été plus rapide !'));
    taken = true;
    collector.stop('taken');
    const db = getDatabase();
    const clicker = click.member?.displayName ?? click.user.username;
    ensureAccount(db, click.guildId, click.user.id, clicker);
    const done = canPay(db, interaction.guildId, interaction.user.id) && transfer(db, {
      guildId: interaction.guildId,
      payerId: interaction.user.id,
      receiverId: click.user.id,
      channelId: interaction.channelId,
      kind: 'don',
      amount,
    });
    return click.update({
      content: done
        ? `${clicker} empoche ${money(amount)} offerts par ${name} !`
        : `Le cadeau de ${name} est annulé : son solde ne suffit plus.`,
      components: [],
      allowedMentions: noMentions,
    });
  });
  collector.on('end', (_, reason) => {
    if (reason !== 'time') return;
    message.edit({ content: `${name} voulait offrir ${money(amount)}, mais personne n’a réagi.`, components: [], allowedMentions: noMentions })
      .catch(() => {});
  });
  return undefined;
}

async function security(interaction) {
  const account = me(interaction);
  const customId = `securite:${interaction.id}`;
  const modal = new ModalBuilder()
    .setCustomId(customId)
    .setTitle('Sécurité des paiements')
    .addLabelComponents(
      textField({
        id: 'ancien',
        label: 'Mot de passe actuel',
        description: account.security_hash ? undefined : 'Tu n’en as pas encore : laisse ce champ vide.',
        required: Boolean(account.security_hash),
        maxLength: 100,
      }),
      textField({
        id: 'nouveau', label: 'Nouveau mot de passe', description: 'La saisie n’est pas masquée : n’utilise pas un vrai mot de passe.', minLength: 4, maxLength: 100,
      }),
      textField({
        id: 'pourcentage',
        label: 'Part du solde payable sans mot de passe (%)',
        description: 'De 0 à 100. Au-delà, chaque paiement demandera le mot de passe.',
        value: String(account.security_percent),
        maxLength: 3,
      }),
    );
  await interaction.showModal(modal);
  const submit = await interaction.awaitModalSubmit({
    filter: (i) => i.customId === customId && i.user.id === interaction.user.id,
    time: 5 * 60 * 1000,
  }).catch(() => null);
  if (!submit) return undefined;
  const db = getDatabase();
  const current = getAccount(db, interaction.guildId, interaction.user.id);
  if (current.security_hash && !verifyPassword(submit.fields.getTextInputValue('ancien'), current.security_hash)) {
    return submit.reply(ephemeral('Mot de passe actuel incorrect : rien n’a été modifié.'));
  }
  const { percent, valid } = parsePercent(submit.fields.getTextInputValue('pourcentage'));
  updateProfile(db, interaction.guildId, interaction.user.id, {
    security_hash: hashPassword(submit.fields.getTextInputValue('nouveau')),
    security_percent: percent,
  });
  return submit.reply(ephemeral(`${valid ? '' : 'Pourcentage invalide : 50 % appliqués. '}Sécurité à jour : `
    + `tout paiement d’au moins ${percent} % de ton solde demandera ton mot de passe.`));
}

const amountOption = (option) => option.setName('montant').setDescription('Montant à donner').setRequired(true).setMinValue(1);

module.exports = {
  name: 'gains',
  title: 'Gains',
  description: 'Gagne de l’argent chaque jour et chaque heure, paie les autres et sécurise tes paiements.',
  commands: [
    {
      data: new SlashCommandBuilder().setName('daily').setDescription(`Récompense quotidienne (${RULES.daily})`)
        .addBooleanOption((option) => option.setName('chanceux').setDescription(`Gain aléatoire entre 0 et ${2 * RULES.daily} au lieu de ${RULES.daily}`)),
      run: daily,
    },
    {
      data: new SlashCommandBuilder().setName('heure').setDescription(`Récompense horaire (${RULES.heure}), une fois par heure`),
      run: hour,
    },
    {
      data: new SlashCommandBuilder().setName('avent').setDescription('Calendrier de l’avent : une récompense par jour en décembre'),
      run: advent,
    },
    {
      data: new SlashCommandBuilder().setName('vendredi13').setDescription('Tente ta chance un vendredi 13 (jusqu’à 10 000)'),
      run: friday13,
    },
    {
      data: new SlashCommandBuilder().setName('payer').setDescription('Donne de l’argent à un membre')
        .addUserOption((option) => option.setName('membre').setDescription('Bénéficiaire').setRequired(true))
        .addIntegerOption(amountOption),
      run: pay,
    },
    {
      data: new SlashCommandBuilder().setName('payer-hasard').setDescription('Offre de l’argent au premier membre qui clique')
        .addIntegerOption(amountOption),
      run: payRandom,
    },
    {
      data: new SlashCommandBuilder().setName('securite').setDescription('Protège tes paiements par un mot de passe au-delà d’un plafond'),
      run: security,
    },
  ],
};
