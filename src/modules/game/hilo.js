// /hilo : quitte ou double. Une carte est retournée, le joueur parie que la suivante sera plus haute ou plus basse.
// Chaque bon pari multiplie le gain ; il encaisse quand il veut, mais un mauvais pari lui fait perdre sa mise.
const { ButtonStyle, ComponentType } = require('discord.js');
const { RULES } = require('../../economy/kinds');
const { multiplied } = require('../../economy/games');
const {
  drawCard, formatCard, hiloStep, hiloOutcome,
} = require('../../economy/cards');
const {
  money, formatNumber, ephemeral, me, authorName, stakeProblem, button, row, replyWithMessage, noMentions,
} = require('../shared');
const {
  holdPlayer, settleSolo, achieve, formatMultiplier, plural,
} = require('./common');

const DIRECTIONS = {
  haut: { label: 'Plus haut', emoji: '⬆️' },
  bas: { label: 'Plus bas', emoji: '⬇️' },
};
const HISTORY = 8; // cartes affichées

function controls({
  card, wins, gain, disabled = false,
}) {
  const bets = Object.entries(DIRECTIONS).map(([direction, { label, emoji }]) => {
    const step = hiloStep(card.rank, direction);
    return button(direction, step ? `${label} ${formatMultiplier(step)}` : label, ButtonStyle.Primary, emoji)
      .setDisabled(disabled || !step);
  });
  const cash = button('encaisser', wins ? `Encaisser ${formatNumber(gain)}` : 'Encaisser', ButtonStyle.Success, '💰')
    .setDisabled(disabled || !wins);
  return [row(...bets, cash)];
}

async function hilo(interaction) {
  const stake = interaction.options.getInteger('mise') ?? RULES.defaultStake;
  const account = me(interaction);
  const problem = stakeProblem(account, stake);
  if (problem) return interaction.reply(ephemeral(problem));

  const { maxMultiplier } = RULES.hilo;
  const name = authorName(interaction);
  let card = drawCard();
  const history = [card];
  let multiplier = 1;
  let wins = 0;
  let finished = false;
  const release = holdPlayer(interaction);

  const gain = () => multiplied(stake, multiplier);
  const header = `🎴 **Quitte ou double** de ${name} · mise ${money(stake)}`;
  const cards = () => history.slice(-HISTORY).map(formatCard).join(' → ');

  function playing(note = '') {
    const lines = [header, `Cartes : ${cards()}`];
    if (note) lines.push(note);
    lines.push(wins
      ? `${plural(wins, 'bon pari')} · gain actuel : ${money(gain())} (${formatMultiplier(multiplier)})`
      : 'La prochaine carte sera-t-elle plus haute ou plus basse ? (même valeur : on continue)');
    return {
      content: lines.join('\n'), components: controls({ card, wins, gain: gain() }), allowedMentions: noMentions,
    };
  }

  // Fin de partie : 'perdu' (mise perdue) ou 'encaisse'.
  function end(how, note = '') {
    finished = true;
    let text;
    if (how === 'perdu') {
      settleSolo(interaction, 'hilo', -stake);
      text = `❌ Raté ! ${name} perd ${money(stake)} après ${plural(wins, 'bon pari')}.`;
    } else {
      settleSolo(interaction, 'hilo', gain() - stake);
      text = `💰 ${name} encaisse ${money(gain())} (${formatMultiplier(multiplier)}) après ${plural(wins, 'bon pari')}.`;
    }
    release();
    return {
      content: [header, `Cartes : ${cards()}`, note, text].filter(Boolean).join('\n'),
      components: controls({
        card, wins, gain: gain(), disabled: true,
      }),
      allowedMentions: noMentions,
    };
  }

  let message;
  try {
    message = await replyWithMessage(interaction, playing());
  } catch (error) {
    release();
    throw error;
  }

  const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, idle: RULES.timeouts.hilo });
  collector.on('collect', async (click) => {
    if (click.user.id !== interaction.user.id) return click.reply(ephemeral('Ce n’est pas ta partie : lance la tienne avec /hilo.'));
    if (finished) return click.reply(ephemeral('La partie est terminée.'));
    // La partie est réglée avant stop() : l'événement « end » est émis aussitôt et ne doit pas la régler une 2ᵉ fois.
    const stopWith = (payload) => {
      collector.stop('fini');
      return click.update(payload);
    };
    if (click.customId === 'encaisser') {
      if (!wins) return click.reply(ephemeral('Gagne au moins un pari avant d’encaisser.'));
      return stopWith(end('encaisse'));
    }
    const direction = click.customId;
    const step = hiloStep(card.rank, direction);
    if (!step) return click.deferUpdate();
    const next = drawCard();
    const outcome = hiloOutcome(card.rank, next.rank, direction);
    card = next;
    history.push(next);
    const bet = `${DIRECTIONS[direction].emoji} ${DIRECTIONS[direction].label} : ${formatCard(next)}`;
    if (outcome === 'perdu') return stopWith(end('perdu', bet));
    if (outcome === 'égalité') return click.update(playing(`${bet}, même valeur : on continue.`));
    wins++;
    multiplier = Math.min(multiplier * step, maxMultiplier);
    if (multiplier >= maxMultiplier) {
      achieve(interaction, 'intouchable');
      return stopWith(end('encaisse', `${bet}, gagné ! Multiplicateur maximal atteint.`));
    }
    return click.update(playing(`${bet}, gagné !`));
  });
  // Sans réponse : encaissement automatique après au moins un bon pari, sinon partie annulée sans frais.
  collector.on('end', () => {
    if (finished) return;
    if (wins) {
      message.edit(end('encaisse', 'Temps écoulé : encaissement automatique.')).catch(() => {});
      return;
    }
    finished = true;
    release();
    message.edit({
      content: `${header}\nCartes : ${cards()}\nPartie annulée : aucun pari gagné, ta mise ne t’a rien coûté.`,
      components: controls({
        card, wins, gain: 0, disabled: true,
      }),
      allowedMentions: noMentions,
    }).catch(() => {});
  });
  return undefined;
}

module.exports = { hilo };
