// /bounto : quatre boutons, un seul gagnant. Trouvé : +2× la mise ; raté : la mise est perdue.
const { EmbedBuilder, ButtonStyle, ComponentType } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { transfer } = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const { randomInt } = require('../../economy/games');
const {
  money, ephemeral, me, authorName, colorOf, stakeProblem, button, row, replyWithMessage, errorEmbed, noMentions,
} = require('../shared');

const BOXES = 4;

function boxes(winning = null) {
  return [row(...Array.from({ length: BOXES }, (_, i) => {
    if (winning === null) return button(String(i), `${i + 1} ?`);
    return button(String(i), `${i + 1}`, i === winning ? ButtonStyle.Success : ButtonStyle.Secondary, i === winning ? '⭐' : '❌')
      .setDisabled(true);
  }))];
}

async function bounto(interaction) {
  const stake = interaction.options.getInteger('mise') ?? RULES.defaultStake;
  const account = me(interaction);
  const problem = stakeProblem(account, stake);
  if (problem) return interaction.reply(ephemeral(problem));

  const winning = randomInt(0, BOXES - 1);
  const message = await replyWithMessage(interaction, {
    content: `${authorName(interaction)} : clique sur le bon bouton (1 chance sur ${BOXES}) pour gagner le double de ta mise de ${money(stake)} !`,
    components: boxes(),
    allowedMentions: noMentions,
  });
  let finished = false;
  const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, idle: RULES.timeouts.duel });
  collector.on('collect', async (click) => {
    if (click.user.id !== interaction.user.id) return click.reply(ephemeral('Tu n’as pas été invité à participer.'));
    if (finished) return undefined;
    finished = true;
    collector.stop('joué');
    const late = stakeProblem(account, stake);
    if (late) return click.update({ content: `Bounto annulé : ${late}`, components: [] });
    const choice = Number(click.customId);
    const won = choice === winning;
    transfer(getDatabase(), {
      guildId: interaction.guildId,
      payerId: won ? null : interaction.user.id,
      receiverId: won ? interaction.user.id : null,
      channelId: interaction.channelId,
      kind: 'bounto',
      amount: won ? 2 * stake : stake,
    });
    const embed = new EmbedBuilder()
      .setColor(colorOf(account))
      .setTitle('Bounto')
      .setDescription(`Ton choix : ${choice + 1}\nLe bon bouton : ${winning + 1}`)
      .addFields(won
        ? { name: 'Victoire', value: `Félicitations, tu gagnes ${money(2 * stake)} !` }
        : { name: 'Défaite', value: `Dommage, tu perds ${money(stake)}.` });
    return click.update({ content: '', embeds: [embed], components: boxes(winning) });
  });
  collector.on('end', async (_, reason) => {
    if (reason !== 'idle' || finished) return;
    await message.edit({ components: [] }).catch(() => {});
    await interaction.followUp({
      embeds: [errorEmbed('Bounto annulé', `${interaction.user}, tu lances un bounto et tu ne joues pas ?`)],
      allowedMentions: noMentions,
    }).catch(() => {});
  });
  return undefined;
}

module.exports = { bounto };
