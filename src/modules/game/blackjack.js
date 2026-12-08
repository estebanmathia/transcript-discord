// /blackjack : le joueur contre le croupier (la banque). Tirer, rester ou doubler ; le croupier tire jusqu'à 17.
// Victoire : +mise ; blackjack d'entrée : +1,5 × mise ; égalité : rien ne bouge ; défaite : -mise.
const {
  EmbedBuilder, ButtonStyle, ComponentType, Colors,
} = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { balanceOf } = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const {
  HIDDEN, newDeck, formatCard, formatHand, handValue, isBlackjack, dealerPlay, blackjackOutcome, blackjackNet,
} = require('../../economy/cards');
const {
  money, ephemeral, me, authorName, colorOf, stakeProblem, button, row, replyWithMessage, noMentions,
} = require('../shared');
const { holdPlayer, settleSolo, achieve } = require('./common');

const RESULTS = {
  blackjack: { title: 'Blackjack !', color: Colors.Gold },
  win: { title: 'Victoire', color: Colors.Green },
  push: { title: 'Égalité', color: Colors.Greyple },
  lose: { title: 'Défaite', color: Colors.Red },
};

const FOOTER = 'Le croupier tire jusqu’à 17. Blackjack payé 3 pour 2.';

const controls = ({ canDouble = false, disabled = false } = {}) => [row(
  button('tirer', 'Tirer', ButtonStyle.Primary, '🃏').setDisabled(disabled),
  button('rester', 'Rester', ButtonStyle.Secondary, '✋').setDisabled(disabled),
  button('doubler', 'Doubler', ButtonStyle.Success, '💰').setDisabled(disabled || !canDouble),
)];

// « A♠ 6♥ · 17 (souple) »
function describe(cards) {
  const { total, soft } = handValue(cards);
  return `${formatHand(cards)} · **${total}**${soft && total < 21 ? ' (souple)' : ''}`;
}

async function blackjack(interaction) {
  const stake = interaction.options.getInteger('mise') ?? RULES.defaultStake;
  const account = me(interaction);
  const problem = stakeProblem(account, stake);
  if (problem) return interaction.reply(ephemeral(problem));

  const name = authorName(interaction);
  const deck = newDeck();
  const player = [deck.pop(), deck.pop()];
  const dealer = [deck.pop(), deck.pop()];
  let bet = stake;
  let finished = false;
  const release = holdPlayer(interaction);

  const canDouble = () => player.length === 2
    && balanceOf(getDatabase(), interaction.guildId, interaction.user.id) >= 2 * stake;

  const tableEmbed = () => new EmbedBuilder()
    .setColor(colorOf(account))
    .setTitle(`🃏 Blackjack de ${name}`)
    .setDescription(`Mise : ${money(bet)}`)
    .addFields(
      { name: 'Croupier', value: `${formatCard(dealer[0])} ${HIDDEN}` },
      { name: 'Ta main', value: describe(player) },
    )
    .setFooter({ text: FOOTER });

  // Fin de partie : le croupier joue si le joueur n'a pas sauté ni de blackjack en jeu, puis règlement.
  function finish(note = '') {
    finished = true;
    const playerTotal = handValue(player).total;
    const naturals = isBlackjack(player) || isBlackjack(dealer);
    if (playerTotal <= 21 && !naturals) dealerPlay(dealer, deck);
    const outcome = blackjackOutcome(player, dealer);
    const net = blackjackNet(outcome, bet);
    if (net !== 0) settleSolo(interaction, 'blackjack', net);
    if (outcome === 'blackjack') achieve(interaction, 'blackjack');
    release();

    let reason = '';
    if (isBlackjack(dealer) && outcome !== 'push') reason = 'Le croupier a un blackjack.';
    else if (playerTotal > 21) reason = 'Tu dépasses 21.';
    else if (handValue(dealer).total > 21) reason = 'Le croupier dépasse 21.';
    const verdict = {
      blackjack: `Tu gagnes ${money(net)} !`,
      win: `Tu gagnes ${money(net)} !`,
      push: 'Tu récupères ta mise.',
      lose: `Tu perds ${money(-net)}.`,
    }[outcome];
    const { title, color } = RESULTS[outcome];
    const embed = new EmbedBuilder()
      .setColor(color)
      .setTitle(`🃏 Blackjack de ${name} : ${title}`)
      .setDescription(`Mise : ${money(bet)}${note ? `\n${note}` : ''}`)
      .addFields(
        { name: 'Croupier', value: describe(dealer) },
        { name: 'Ta main', value: describe(player) },
        { name: 'Résultat', value: [reason, verdict].filter(Boolean).join(' ') },
      )
      .setFooter({ text: FOOTER });
    return {
      content: '', embeds: [embed], components: controls({ disabled: true }), allowedMentions: noMentions,
    };
  }

  // Blackjack d'entrée (joueur ou croupier) : la partie se règle tout de suite.
  if (isBlackjack(player) || isBlackjack(dealer)) return interaction.reply(finish());

  let message;
  try {
    message = await replyWithMessage(interaction, {
      embeds: [tableEmbed()], components: controls({ canDouble: canDouble() }), allowedMentions: noMentions,
    });
  } catch (error) {
    release();
    throw error;
  }

  const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, idle: RULES.timeouts.blackjack });
  collector.on('collect', async (click) => {
    if (click.user.id !== interaction.user.id) return click.reply(ephemeral('Ce n’est pas ta partie : lance la tienne avec /blackjack.'));
    if (finished) return click.reply(ephemeral('La partie est terminée.'));
    if (click.customId === 'doubler') {
      if (!canDouble()) return click.reply(ephemeral(`Pour doubler, il faut n’avoir que deux cartes et ${money(2 * stake)} sur ton compte.`));
      bet = 2 * stake;
      player.push(deck.pop());
    } else if (click.customId === 'tirer') {
      player.push(deck.pop());
      if (handValue(player).total < 21) return click.update({ embeds: [tableEmbed()], components: controls() });
    }
    const result = finish(); // avant stop() : l'événement « end » est émis aussitôt et ne doit pas régler une 2ᵉ fois
    collector.stop('fini');
    return click.update(result);
  });
  // Sans réponse (ou si le message disparaît), le joueur reste sur sa main.
  collector.on('end', () => {
    if (finished) return;
    message.edit(finish('Temps écoulé : tu restes sur ta main.')).catch(() => {});
  });
  return undefined;
}

module.exports = { blackjack };
