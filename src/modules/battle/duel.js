// /duel : pile ou face à deux, contre un membre choisi ou en duel ouvert au premier qui relève le défi.
const { EmbedBuilder, ButtonStyle, ComponentType } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { transfer } = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const {
  money, ephemeral, me, authorName, targetOf, clickerAccount, colorOf, stakeProblem, rolePing, button, row,
  replyWithMessage, noMentions,
} = require('../shared');
const {
  opponentRefusal, statsLine, settleProblem, timeoutNotice,
} = require('./common');

const TITLE = 'Duel annulé';

function buttons(open, cancelLabel = 'Annuler', disabled = false) {
  return [row(
    button('accepter', open ? 'Relever le défi' : 'Accepter', ButtonStyle.Primary, '⚔️').setDisabled(disabled),
    button('annuler', cancelLabel, ButtonStyle.Danger).setDisabled(disabled),
  )];
}

async function duel(interaction) {
  const stake = interaction.options.getInteger('mise') ?? RULES.defaultStake;
  const author = { account: me(interaction), name: authorName(interaction), user: interaction.user };
  const problem = stakeProblem(author.account, stake);
  if (problem) return interaction.reply(ephemeral(problem));

  const chosen = interaction.options.getUser('adversaire');
  let opponent = null;
  if (chosen) {
    const refusal = opponentRefusal(interaction, chosen, TITLE);
    if (refusal) return interaction.reply(ephemeral({ embeds: [refusal] }));
    opponent = targetOf(interaction, 'adversaire');
    const opponentProblem = stakeProblem(opponent.account, stake, { self: false, name: opponent.name });
    if (opponentProblem) return interaction.reply(ephemeral(opponentProblem));
  }

  const open = !opponent;
  const ping = rolePing(interaction.guildId);
  const lines = [statsLine(author.account, author.name, 'duel')];
  if (opponent) lines.push(statsLine(opponent.account, opponent.name, 'duel'));
  const message = await replyWithMessage(interaction, {
    content: open
      ? `${ping.prefix}${author.name} lance un duel ouvert à ${money(stake)} ! Qui relève le défi ?\n${lines.join('\n')}`
      : `${opponent.user}, ${author.name} te défie en duel pour ${money(stake)} ! Confirme ta participation.\n${lines.join('\n')}`,
    components: buttons(open),
    allowedMentions: open ? { roles: ping.roles } : { users: [opponent.user.id] },
  });

  let finished = false;
  const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, idle: RULES.timeouts.duel });
  collector.on('collect', async (click) => {
    if (finished) return click.reply(ephemeral('Ce duel est terminé.'));
    if (click.customId === 'annuler') {
      const allowed = click.user.id === author.user.id || click.user.id === opponent?.user.id;
      if (!allowed) return click.reply(ephemeral('Tu ne peux pas annuler le duel des autres !'));
      finished = true;
      collector.stop('annulé');
      const name = click.member?.displayName ?? click.user.username;
      return click.update({ components: buttons(open, `Annulé par ${name}`, true) });
    }

    let challenger = opponent;
    if (open) {
      if (click.user.id === author.user.id) return click.reply(ephemeral('Tu ne peux pas relever ton propre défi.'));
      const account = clickerAccount(click);
      challenger = { account, name: account.name, user: click.user };
      const clickerProblem = stakeProblem(account, stake);
      if (clickerProblem) return click.reply(ephemeral(clickerProblem));
    } else if (click.user.id !== opponent.user.id) {
      return click.reply(ephemeral('Tu n’as pas été invité à ce duel.'));
    }
    finished = true;
    collector.stop('joué');

    const players = [author, challenger];
    const late = settleProblem(players, stake);
    if (late) return click.update({ content: `Duel annulé : ${late}`, components: [], allowedMentions: noMentions });
    const winner = players[Math.random() < 0.5 ? 0 : 1];
    const loser = players.find((player) => player !== winner);
    transfer(getDatabase(), {
      guildId: interaction.guildId,
      payerId: loser.user.id,
      receiverId: winner.user.id,
      channelId: interaction.channelId,
      kind: 'duel',
      amount: stake,
    });
    const embed = new EmbedBuilder()
      .setColor(colorOf(winner.account))
      .setTitle('⚔️ Duel')
      .setDescription(`${author.user} contre ${challenger.user}\nLe gagnant est ${winner.user} : il empoche ${money(stake)} !`);
    return click.update({
      content: '', embeds: [embed], components: [], allowedMentions: noMentions,
    });
  });
  collector.on('end', (_, reason) => {
    if (reason === 'idle' && !finished) void timeoutNotice(interaction, message, TITLE, opponent?.user.toString());
  });
  return undefined;
}

module.exports = { duel };
