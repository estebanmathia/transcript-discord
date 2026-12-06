// /roulette : machine à sous animée. Le gain est réglé avant l'animation, qui ne fait que l'afficher.
const { setTimeout: sleep } = require('node:timers/promises');
const { getDatabase } = require('../../economy/db');
const { transfer } = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const {
  rouletteDraw, rouletteGrid, formatGrid, randomInt,
} = require('../../economy/games');
const {
  money, ephemeral, me, authorName, stakeProblem, noMentions,
} = require('../shared');

const SEPARATOR = '--------------';

async function roulette(interaction) {
  const type = interaction.options.getString('type') ?? 'classique';
  const config = RULES.roulettes[type];
  const kind = type === 'max' ? 'maxroulette' : 'roulette';
  const account = me(interaction);
  const problem = stakeProblem(account, config.cost);
  if (problem) return interaction.reply(ephemeral(problem));

  const { lot, gain, net } = rouletteDraw(config);
  transfer(getDatabase(), {
    guildId: interaction.guildId,
    payerId: net < 0 ? interaction.user.id : null,
    receiverId: net < 0 ? null : interaction.user.id,
    channelId: interaction.channelId,
    kind,
    amount: Math.abs(net),
  });

  // La roulette classique s'affiche au hasard en lignes ou en colonnes, comme dans La Direction.
  const vertical = type === 'classique' && randomInt(0, 1) === 1;
  const header = `**${authorName(interaction)}** lance la ${type === 'max' ? 'max roulette' : 'roulette'}\nPrix : ${money(config.cost)}\nRésultat :`;
  const frame = (grid) => `${header}\n${SEPARATOR}\n${formatGrid(grid)}\n${SEPARATOR}`;
  await interaction.reply({ content: frame(rouletteGrid(config, 0, { vertical })), allowedMentions: noMentions });
  for (let i = 1; i < RULES.rouletteFrames; i++) {
    await sleep(RULES.rouletteDelay);
    await interaction.editReply({ content: frame(rouletteGrid(config, 0, { vertical })), allowedMentions: noMentions });
  }
  await sleep(RULES.rouletteDelay);
  return interaction.editReply({
    content: `${frame(rouletteGrid(config, lot, { vertical }))}\nTu as gagné : ${money(gain)}`,
    allowedMentions: noMentions,
  });
}

module.exports = { roulette };
