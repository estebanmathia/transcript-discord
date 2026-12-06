// /pfc : pierre-feuille-ciseaux à deux, contre un membre choisi ou ouvert au premier qui accepte.
// Chaque joueur choisit en secret (réponse éphémère) ; le résultat s'affiche quand les deux ont joué.
const { EmbedBuilder, ButtonStyle, ComponentType } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { transfer } = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const { RPS, rpsOutcome } = require('../../economy/games');
const {
  money, ephemeral, me, authorName, targetOf, clickerAccount, colorOf, stakeProblem, rolePing, button, row,
  replyWithMessage, noMentions,
} = require('../shared');
const {
  opponentRefusal, statsLine, settleProblem, timeoutNotice,
} = require('./common');

const TITLE = 'Pierre-feuille-ciseaux annulé';
const NAMES = { pierre: 'Pierre', feuille: 'Feuille', ciseaux: 'Ciseaux' };

const choiceRows = (cancelLabel = 'Annuler', disabled = false) => [
  row(...Object.keys(RPS).map((choice) => button(choice, NAMES[choice], ButtonStyle.Primary, RPS[choice].emoji).setDisabled(disabled))),
  row(button('annuler', cancelLabel, ButtonStyle.Danger).setDisabled(disabled)),
];

const joinRows = (cancelLabel = 'Annuler', disabled = false) => [row(
  button('participer', 'Participer', ButtonStyle.Primary).setDisabled(disabled),
  button('annuler', cancelLabel, ButtonStyle.Danger).setDisabled(disabled),
)];

async function rockPaperScissors(interaction) {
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
  const lines = [statsLine(author.account, author.name, 'pfc')];
  if (opponent) lines.push(statsLine(opponent.account, opponent.name, 'pfc'));
  const message = await replyWithMessage(interaction, {
    content: open
      ? `${ping.prefix}${author.name} lance un pierre-feuille-ciseaux ouvert à ${money(stake)} ! Qui ose ?\n${lines.join('\n')}`
      : `${opponent.user}, ${author.name} te défie à pierre-feuille-ciseaux pour ${money(stake)} ! Choisissez chacun votre coup.\n${lines.join('\n')}`,
    components: open ? joinRows() : choiceRows(),
    allowedMentions: open ? { roles: ping.roles } : { users: [opponent.user.id] },
  });

  const choices = new Map();
  let finished = false;
  const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, idle: RULES.timeouts.duel });
  const isPlayer = (userId) => userId === author.user.id || userId === opponent?.user.id;

  collector.on('collect', async (click) => {
    if (finished) return click.reply(ephemeral('Cette partie est terminée.'));
    if (click.customId === 'annuler') {
      if (!isPlayer(click.user.id)) return click.reply(ephemeral('Tu ne peux pas annuler la partie des autres !'));
      finished = true;
      collector.stop('annulé');
      const label = `Annulé par ${click.member?.displayName ?? click.user.username}`;
      return click.update({ components: opponent ? choiceRows(label, true) : joinRows(label, true) });
    }

    if (click.customId === 'participer') {
      if (click.user.id === author.user.id) return click.reply(ephemeral('Tu ne peux pas rejoindre ta propre partie.'));
      if (opponent) return click.reply(ephemeral('Quelqu’un a déjà accepté ce défi.'));
      const account = clickerAccount(click);
      const clickerProblem = stakeProblem(account, stake);
      if (clickerProblem) return click.reply(ephemeral(clickerProblem));
      opponent = { account, name: account.name, user: click.user };
      collector.resetTimer();
      return click.update({
        content: `${opponent.name} a accepté le pierre-feuille-ciseaux de ${author.name} pour ${money(stake)}. Choisissez chacun votre coup.`,
        components: choiceRows(),
        allowedMentions: noMentions,
      });
    }

    if (!isPlayer(click.user.id)) return click.reply(ephemeral('Tu ne participes pas à cette partie.'));
    choices.set(click.user.id, click.customId);
    if (choices.size < 2) {
      return click.reply(ephemeral(`Choix enregistré : ${RPS[click.customId].emoji} ${NAMES[click.customId]}. On attend ton adversaire…`));
    }
    finished = true;
    collector.stop('joué');
    return settle(interaction, click, { author, opponent, choices, stake });
  });
  collector.on('end', (_, reason) => {
    if (reason === 'idle' && !finished) void timeoutNotice(interaction, message, TITLE, opponent?.user.toString());
  });
  return undefined;
}

async function settle(interaction, click, {
  author, opponent, choices, stake,
}) {
  const players = [author, opponent];
  const late = settleProblem(players, stake);
  if (late) return click.update({ content: `Partie annulée : ${late}`, components: [], allowedMentions: noMentions });
  const [first, second] = players.map((player) => choices.get(player.user.id));
  const outcome = rpsOutcome(first, second);
  const describe = (player, choice) => `${player.user} : ${RPS[choice].emoji} ${NAMES[choice]}`;
  const embed = new EmbedBuilder()
    .setTitle('Pierre-feuille-ciseaux')
    .setDescription(`${describe(author, first)}\n${describe(opponent, second)}`);
  if (outcome === 0) {
    embed.setColor(colorOf(author.account)).addFields({ name: 'Égalité', value: 'Tout le monde garde sa mise.' });
  } else {
    const winner = players[outcome - 1];
    const loser = players[2 - outcome];
    transfer(getDatabase(), {
      guildId: interaction.guildId,
      payerId: loser.user.id,
      receiverId: winner.user.id,
      channelId: interaction.channelId,
      kind: 'pfc',
      amount: stake,
    });
    embed.setColor(colorOf(winner.account)).addFields({ name: 'Victoire', value: `${winner.user} empoche ${money(stake)} !` });
  }
  return click.update({
    content: '', embeds: [embed], components: [], allowedMentions: noMentions,
  });
}

module.exports = { rockPaperScissors };
