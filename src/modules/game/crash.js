// /crash : un multiplicateur grimpe à vue d'œil ; le joueur encaisse quand il veut, mais perd sa mise si le crash
// arrive avant. Le point de crash est tiré au départ (marge de 3 %, comme les mines) et le multiplicateur double toutes
// les 10 secondes. Avec l'option `auto`, le gain est encaissé tout seul dès que ce multiplicateur est atteint.
const { ButtonStyle, ComponentType } = require('discord.js');
const { RULES } = require('../../economy/kinds');
const {
  crashPoint, crashMultiplierAt, crashTimeOf, multiplied,
} = require('../../economy/games');
const {
  money, formatNumber, ephemeral, me, authorName, stakeProblem, button, row, replyWithMessage, noMentions,
} = require('../shared');
const {
  holdPlayer, settleSolo, achieve, formatMultiplier,
} = require('./common');

const BARS = '▁▂▃▄▅▆▇█';
const CURVE_LENGTH = 15;
const BRAVE = 10; // encaisser à ×10 ou plus : succès « Nerfs d'acier »

// Multiplicateur payé : tronqué au centième, comme le point de crash.
const truncate = (multiplier) => Math.floor(multiplier * 100 + 1e-9) / 100;

// Courbe : une barre par image, hauteur en échelle logarithmique jusqu'au plafond.
function curve(points, max) {
  return points.slice(-CURVE_LENGTH)
    .map((value) => BARS[Math.min(BARS.length - 1, Math.floor((Math.log(value) / Math.log(max)) * BARS.length))])
    .join('');
}

async function crash(interaction) {
  const stake = interaction.options.getInteger('mise') ?? RULES.defaultStake;
  const auto = interaction.options.getNumber('auto');
  const account = me(interaction);
  const problem = stakeProblem(account, stake);
  if (problem) return interaction.reply(ephemeral(problem));

  const { maxMultiplier, doublingMs, frameDelay } = RULES.crash;
  const point = crashPoint();
  const target = auto ? truncate(auto) : null;
  const name = authorName(interaction);
  const header = `🚀 **Crash** de ${name} · mise ${money(stake)}`
    + `${target ? ` · encaissement automatique à ${formatMultiplier(target)}` : ''}`;
  const points = [1];
  const release = holdPlayer(interaction);
  let finished = false;
  let startedAt = 0;
  let timer = null;
  let frames = null;
  let collector = null;

  // Fin programmée : encaissement automatique, plafond ou crash, selon ce qui arrive en premier.
  let stop = { how: 'crash', at: point, note: '' };
  if (target && target <= point) stop = { how: 'encaisse', at: target, note: 'Encaissement automatique.' };
  else if (point >= maxMultiplier) stop = { how: 'encaisse', at: maxMultiplier, note: 'Multiplicateur maximal atteint !' };

  const current = () => Math.min(truncate(crashMultiplierAt(Date.now() - startedAt, doublingMs)), stop.at);

  const view = (multiplier, lines, disabled) => ({
    content: [header, `📈 ${formatMultiplier(multiplier)}  ${curve(points, maxMultiplier)}`, ...lines].join('\n'),
    components: [row(button('encaisser', `Encaisser ${formatMultiplier(multiplier)} (${formatNumber(multiplied(stake, multiplier))})`,
      ButtonStyle.Success, '💰').setDisabled(disabled))],
    allowedMentions: noMentions,
  });

  // Fin de partie, réglée une seule fois : 'crash' (mise perdue) ou 'encaisse' au multiplicateur donné.
  function end(how, multiplier, note = '') {
    finished = true;
    clearTimeout(timer);
    clearInterval(frames);
    collector?.stop('fini');
    points.push(multiplier);
    let text;
    if (how === 'crash') {
      settleSolo(interaction, 'crash', -stake);
      text = `💥 Crash à ${formatMultiplier(point)} ! ${name} perd ${money(stake)}.`;
    } else {
      const total = multiplied(stake, multiplier);
      settleSolo(interaction, 'crash', total - stake);
      if (multiplier >= BRAVE) achieve(interaction, 'nerfs-acier');
      const missed = point < maxMultiplier ? ` Le crash serait arrivé à ${formatMultiplier(point)}.` : '';
      text = `💰 ${name} encaisse ${money(total)} à ${formatMultiplier(multiplier)}.${missed}`;
    }
    release();
    return view(multiplier, [note, text].filter(Boolean), true);
  }

  // Crash immédiat (×1,00) : la partie est réglée avant même de commencer.
  if (point <= 1) return interaction.reply(end('crash', 1));

  let message;
  try {
    message = await replyWithMessage(interaction, view(1, ['Encaisse avant le crash !'], false));
  } catch (error) {
    release();
    throw error;
  }
  startedAt = Date.now();

  // Les modifications du message passent l'une après l'autre : une image en retard n'écrase jamais le résultat.
  let editing = Promise.resolve();
  let busy = false;
  const show = (payload) => {
    editing = editing.then(() => message.edit(payload)).catch(() => {});
    return editing;
  };

  timer = setTimeout(() => {
    if (!finished) show(end(stop.how, stop.at, stop.note));
  }, crashTimeOf(stop.at, doublingMs));

  frames = setInterval(() => {
    if (finished || busy) return; // une image à la fois (limite de débit de Discord)
    const multiplier = current();
    points.push(multiplier);
    busy = true;
    void show(view(multiplier, ['Encaisse avant le crash !'], false)).finally(() => {
      busy = false;
    });
  }, frameDelay);

  collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button, time: crashTimeOf(maxMultiplier, doublingMs) + 15000,
  });
  collector.on('collect', async (click) => {
    if (click.user.id !== interaction.user.id) return click.reply(ephemeral('Ce n’est pas ta partie : lance la tienne avec /crash.'));
    if (finished) return click.reply(ephemeral('La partie est terminée.'));
    // Le multiplicateur payé est celui de l'instant du clic. Si la fin programmée est déjà passée (le minuteur
    // n'a pas encore tourné), c'est elle qui compte.
    const late = Date.now() - startedAt >= crashTimeOf(stop.at, doublingMs);
    const payload = late ? end(stop.how, stop.at, stop.note) : end('encaisse', current());
    await click.deferUpdate().catch(() => {});
    return show(payload);
  });
  return undefined;
}

module.exports = { crash };
