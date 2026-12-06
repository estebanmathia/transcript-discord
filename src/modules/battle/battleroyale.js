// /battleroyale : chacun mise, un seul gagnant tiré au sort repart avec les mises des autres.
const { EmbedBuilder, ButtonStyle, ComponentType, Colors } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { transfer } = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const { randomInt } = require('../../economy/games');
const {
  money, ephemeral, me, authorName, clickerAccount, colorOf, stakeProblem, rolePing, button, row, replyWithMessage,
  noMentions,
} = require('../shared');

const lobbyRows = (cancelLabel = 'Annuler', disabled = false) => [row(
  button('participer', 'Participer', ButtonStyle.Primary).setDisabled(disabled),
  button('lancer', 'Lancer !', ButtonStyle.Success).setDisabled(disabled),
  button('annuler', cancelLabel, ButtonStyle.Danger).setDisabled(disabled),
)];

const lobbyEmbed = (participants, stake) => new EmbedBuilder()
  .setColor(Colors.Green)
  .setTitle('👑 Battle royale')
  .setDescription(`Mise : ${money(stake)} par personne. Le gagnant tiré au sort remporte toutes les autres mises.`)
  .addFields({ name: `Participants (${participants.length})`, value: participants.map((player) => player.user.toString()).join(', ') });

// Tirage : seuls les participants qui peuvent encore payer sont retenus.
function draw(interaction, participants, stake) {
  const eligible = participants.filter((player) => !stakeProblem(player.account, stake));
  if (eligible.length < 2) {
    return {
      content: 'Battle royale annulée : il n’y a pas assez de participants capables de payer la mise.', embeds: [], components: [],
    };
  }
  const winner = eligible[randomInt(0, eligible.length - 1)];
  const db = getDatabase();
  const losers = eligible.filter((player) => player !== winner && transfer(db, {
    guildId: interaction.guildId,
    payerId: player.user.id,
    receiverId: winner.user.id,
    channelId: interaction.channelId,
    kind: 'battleroyale',
    amount: stake,
  }));
  const embed = new EmbedBuilder()
    .setColor(colorOf(winner.account))
    .setTitle('👑 Battle royale')
    .setDescription(`Participants : ${eligible.map((player) => player.user.toString()).join(', ')}`)
    .addFields(
      { name: 'Gagnant', value: `${winner.user}` },
      { name: 'Perdant(s)', value: losers.map((player) => player.user.toString()).join(', ') || 'Aucun' },
      { name: 'Gain', value: money(stake * losers.length) },
    );
  return { content: '', embeds: [embed], components: [] };
}

async function battleRoyale(interaction) {
  const stake = interaction.options.getInteger('mise') ?? RULES.defaultStake;
  const author = { account: me(interaction), name: authorName(interaction), user: interaction.user };
  const problem = stakeProblem(author.account, stake);
  if (problem) return interaction.reply(ephemeral(problem));

  const participants = [author];
  const ping = rolePing(interaction.guildId);
  const message = await replyWithMessage(interaction, {
    content: `${ping.prefix}${author.name} lance une battle royale à ${money(stake)} ! Confirmez votre participation.`,
    embeds: [lobbyEmbed(participants, stake)],
    components: lobbyRows(),
    allowedMentions: { roles: ping.roles },
  });

  let finished = false;
  const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, idle: RULES.timeouts.battleroyale });
  collector.on('collect', async (click) => {
    if (finished) return click.reply(ephemeral('Cette battle royale est terminée.'));
    if (click.customId === 'participer') {
      if (participants.some((player) => player.user.id === click.user.id)) return click.reply(ephemeral('Tu participes déjà !'));
      const account = clickerAccount(click);
      const clickerProblem = stakeProblem(account, stake);
      if (clickerProblem) return click.reply(ephemeral(clickerProblem));
      participants.push({ account, name: account.name, user: click.user });
      return click.update({ embeds: [lobbyEmbed(participants, stake)], allowedMentions: noMentions });
    }
    if (click.user.id !== author.user.id) {
      return click.reply(ephemeral(click.customId === 'lancer'
        ? 'Seul l’organisateur peut lancer la battle royale.'
        : 'Seul l’organisateur peut annuler la battle royale.'));
    }
    if (click.customId === 'annuler') {
      finished = true;
      collector.stop('annulé');
      return click.update({ components: lobbyRows(`Annulé par ${author.name}`, true) });
    }
    if (participants.length < 2) return click.reply(ephemeral('Il faut au moins deux participants pour lancer le tirage.'));
    finished = true;
    collector.stop('joué');
    return click.update({ ...draw(interaction, participants, stake), allowedMentions: noMentions });
  });
  collector.on('end', (_, reason) => {
    if (reason !== 'idle' || finished) return;
    finished = true;
    const result = participants.length > 1
      ? draw(interaction, participants, stake)
      : { content: 'Il n’y a pas eu assez de participants pour le tirage au sort.', components: [] };
    message.edit({ ...result, allowedMentions: noMentions }).catch(() => {});
  });
  return undefined;
}

module.exports = { battleRoyale };
