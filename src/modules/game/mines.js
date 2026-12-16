// /mines : une grille de 20 cases dont quelques bombes. Chaque case sûre fait grimper le multiplicateur ; le joueur
// encaisse quand il veut, mais une bombe lui fait perdre sa mise.
const { ButtonBuilder, ButtonStyle, ComponentType } = require('discord.js');
const { RULES } = require('../../economy/kinds');
const { pickDistinct, minesMultiplier, multiplied } = require('../../economy/games');
const {
  money, formatNumber, ephemeral, me, authorName, stakeProblem, button, row, replyWithMessage, noMentions,
} = require('../shared');
const {
  holdPlayer, settleSolo, achieve, formatMultiplier, plural,
} = require('./common');

const COLUMNS = 5;

const cell = (index, emoji, style, disabled) => new ButtonBuilder()
  .setCustomId(`case:${index}`).setEmoji(emoji).setStyle(style).setDisabled(disabled);

// Grille de boutons (4 rangées de 5) et rangée « Encaisser ». En fin de partie, les bombes sont dévoilées.
function board({
  traps, revealed, gain, over = false, hit = null,
}) {
  const rows = [];
  for (let start = 0; start < RULES.mines.cells; start += COLUMNS) {
    rows.push(row(...Array.from({ length: COLUMNS }, (_, k) => {
      const index = start + k;
      if (revealed.has(index)) return cell(index, '💎', ButtonStyle.Success, true);
      if (over && index === hit) return cell(index, '💥', ButtonStyle.Danger, true);
      if (over && traps.has(index)) return cell(index, '💣', ButtonStyle.Secondary, true);
      return cell(index, over ? '▫️' : '❔', ButtonStyle.Secondary, over);
    })));
  }
  const label = revealed.size ? `Encaisser ${formatNumber(gain)}` : 'Encaisser';
  rows.push(row(button('encaisser', label, ButtonStyle.Primary, '💰').setDisabled(over || !revealed.size)));
  return rows;
}

// Grille en texte pour la console du bot (même disposition que les boutons) : B bombe, D diamant (case sûre).
function consoleGrid(traps) {
  const lines = [];
  for (let start = 0; start < RULES.mines.cells; start += COLUMNS) {
    const cells = Array.from({ length: COLUMNS }, (_, k) => (traps.has(start + k) ? 'B' : 'D'));
    lines.push(`  ${cells.join(' ')}`);
  }
  return lines.join('\n');
}

async function mines(interaction) {
  const stake = interaction.options.getInteger('mise') ?? RULES.defaultStake;
  const bombs = interaction.options.getInteger('bombes') ?? RULES.mines.defaultBombs;
  const account = me(interaction);
  const problem = stakeProblem(account, stake);
  if (problem) return interaction.reply(ephemeral(problem));

  const { cells, maxMultiplier } = RULES.mines;
  const safeCells = cells - bombs;
  const name = authorName(interaction);
  const traps = pickDistinct(bombs, cells);
  console.log(`Mines de ${name} (${plural(bombs, 'bombe')}, mise ${stake}) :\n${consoleGrid(traps)}`);
  const revealed = new Set();
  let finished = false;
  const release = holdPlayer(interaction);

  const multiplier = (count = revealed.size) => minesMultiplier(count, bombs);
  const gain = () => multiplied(stake, multiplier());
  const header = `💣 **Mines** de ${name} · mise ${money(stake)} · ${plural(bombs, 'bombe')} sur ${cells} cases`;

  function playing() {
    const next = multiplier(revealed.size + 1);
    const lines = [header];
    lines.push(revealed.size
      ? `Cases sûres : ${revealed.size}/${safeCells} · gain actuel : ${money(gain())} (${formatMultiplier(multiplier())})`
      : 'Retourne une case pour commencer.');
    lines.push(`Prochaine case sûre : ${money(multiplied(stake, next))} (${formatMultiplier(next)})`);
    return {
      content: lines.join('\n'), components: board({ traps, revealed, gain: gain() }), allowedMentions: noMentions,
    };
  }

  // Fin de partie : 'bombe' (mise perdue) ou 'encaisse' (gain selon les cases trouvées).
  function end(how, { hit = null, note = '' } = {}) {
    finished = true;
    const found = plural(revealed.size, 'case sûre');
    let text;
    if (how === 'bombe') {
      settleSolo(interaction, 'mines', -stake);
      text = `💥 Boum ! ${name} tombe sur une bombe après ${found} et perd ${money(stake)}.`;
    } else {
      const total = gain();
      settleSolo(interaction, 'mines', total - stake);
      text = `💰 ${name} encaisse ${money(total)} (${formatMultiplier(multiplier())}) après ${found}.`;
    }
    release();
    return {
      content: [header, note, text].filter(Boolean).join('\n'),
      components: board({
        traps, revealed, gain: gain(), over: true, hit,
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

  const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, idle: RULES.timeouts.mines });
  collector.on('collect', async (click) => {
    if (click.user.id !== interaction.user.id) return click.reply(ephemeral('Ce n’est pas ta partie : lance la tienne avec /mines.'));
    if (finished) return click.reply(ephemeral('La partie est terminée.'));
    // La partie est réglée avant stop() : l'événement « end » est émis aussitôt et ne doit pas la régler une 2ᵉ fois.
    const stopWith = (payload) => {
      collector.stop('fini');
      return click.update(payload);
    };
    if (click.customId === 'encaisser') {
      if (!revealed.size) return click.reply(ephemeral('Retourne au moins une case avant d’encaisser.'));
      return stopWith(end('encaisse'));
    }
    const index = Number(click.customId.slice('case:'.length));
    if (revealed.has(index)) return click.deferUpdate();
    if (traps.has(index)) return stopWith(end('bombe', { hit: index }));
    revealed.add(index);
    if (revealed.size === safeCells || multiplier() >= maxMultiplier) {
      achieve(interaction, 'demineur');
      const note = revealed.size === safeCells ? 'Toutes les cases sûres sont trouvées !' : 'Multiplicateur maximal atteint !';
      return stopWith(end('encaisse', { note }));
    }
    return click.update(playing());
  });
  // Sans réponse : encaissement automatique si au moins une case a été trouvée, sinon partie annulée sans frais.
  collector.on('end', () => {
    if (finished) return;
    if (revealed.size) {
      message.edit(end('encaisse', { note: 'Temps écoulé : encaissement automatique.' })).catch(() => {});
      return;
    }
    finished = true;
    release();
    message.edit({
      content: `${header}\nPartie annulée : aucune case retournée, ta mise ne t’a rien coûté.`,
      components: board({
        traps, revealed, gain: 0, over: true,
      }),
      allowedMentions: noMentions,
    }).catch(() => {});
  });
  return undefined;
}

module.exports = { mines };
