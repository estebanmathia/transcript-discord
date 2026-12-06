// /justeprix : deviner un nombre entre 0 et le maximum choisi. Le gain diminue de moitié à chaque essai
// et chaque essai raté coûte un peu. La proposition se saisit dans une modale.
const { ButtonStyle, ComponentType, ModalBuilder } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { transfer } = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const { randomInt, justePrixGain, justePrixCost } = require('../../economy/games');
const {
  money, ephemeral, me, authorName, stakeProblem, button, row, textField, replyWithMessage, noMentions,
} = require('../shared');

const controls = (endLabel = 'Abandonner', disabled = false) => [row(
  button('essai', 'Faire un essai', ButtonStyle.Primary, '🎯').setDisabled(disabled),
  button('abandon', endLabel, ButtonStyle.Danger).setDisabled(disabled),
)];

async function justePrix(interaction) {
  const max = interaction.options.getInteger('max') ?? RULES.justePrixDefault;
  const account = me(interaction);
  const cost = justePrixCost(max);
  const problem = stakeProblem(account, cost);
  if (problem) return interaction.reply(ephemeral(problem));

  const secret = randomInt(0, max);
  const name = authorName(interaction);
  let tries = 0;
  let finished = false;
  const message = await replyWithMessage(interaction, {
    content: `C’est parti, ${name} ! Devine mon nombre entre 0 et ${max}. Trouvé du premier coup : ${money(justePrixGain(1, max))}. `
      + `Le gain est divisé par deux à chaque essai, et un essai raté coûte ${money(cost)}.`,
    components: controls(),
    allowedMentions: noMentions,
  });

  const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, idle: RULES.timeouts.justeprix });
  collector.on('collect', async (click) => {
    if (click.user.id !== interaction.user.id) return click.reply(ephemeral('Je joue déjà avec quelqu’un : lance ta propre partie avec /justeprix.'));
    if (finished) return click.reply(ephemeral('La partie est terminée.'));
    if (click.customId === 'abandon') {
      finished = true;
      collector.stop('abandon');
      return click.update({
        content: `${name} abandonne après ${tries} essai${tries > 1 ? 's' : ''}. Le nombre était ${secret}.`,
        components: controls('Abandonné', true),
      });
    }
    const late = stakeProblem(account, cost);
    if (late) return click.reply(ephemeral(late));

    const customId = `justeprix:${message.id}:${tries}`;
    await click.showModal(new ModalBuilder().setCustomId(customId).setTitle(`Le juste prix (0 à ${max})`)
      .addLabelComponents(textField({ id: 'nombre', label: 'Ta proposition', maxLength: 12 })));
    const submit = await click.awaitModalSubmit({
      filter: (i) => i.customId === customId && i.user.id === interaction.user.id,
      time: RULES.timeouts.justeprix,
    }).catch(() => null);
    if (!submit) return undefined;
    if (finished) return submit.reply(ephemeral('La partie est terminée.'));
    collector.resetTimer();
    return submit.update(guess(submit.fields.getTextInputValue('nombre').trim()));
  });
  collector.on('end', (_, reason) => {
    if (reason !== 'idle' || finished) return;
    finished = true;
    message.edit({ content: `Fin de partie pour ${name}, dommage ! Le nombre était ${secret}.`, components: controls('Temps écoulé', true) })
      .catch(() => {});
  });

  // Traite une proposition et renvoie la mise à jour du message.
  function guess(text) {
    const value = /^\d+$/.test(text) ? Number(text) : null;
    const db = getDatabase();
    if (value === null) {
      return { content: `« ${text.slice(0, 20)} », ce n’est pas un nombre ! Indice : c’est entre 0 et ${max}.`, components: controls() };
    }
    tries++;
    if (value === secret) {
      finished = true;
      collector.stop('trouvé');
      const gain = justePrixGain(tries, max);
      transfer(db, {
        guildId: interaction.guildId, receiverId: interaction.user.id, channelId: interaction.channelId, kind: 'justeprix', amount: gain,
      });
      return { content: `Bravo ! C’était bien ${secret}, trouvé en ${tries} essai${tries > 1 ? 's' : ''}. Voici tes ${money(gain)}.`, components: controls('Nombre trouvé', true) };
    }
    const paid = transfer(db, {
      guildId: interaction.guildId, payerId: interaction.user.id, channelId: interaction.channelId, kind: 'justeprix', amount: cost,
    });
    const nextGain = justePrixGain(tries + 1, max);
    if (!paid || nextGain === 0) {
      finished = true;
      collector.stop('fini');
      const reason = paid ? 'Plus aucun gain possible' : 'Solde insuffisant';
      return { content: `${reason} : la partie s’arrête. Le nombre était ${secret}.`, components: controls(reason, true) };
    }
    return {
      content: `C’est ${value < secret ? 'plus' : 'moins'} que ${value} !\nEssai n° ${tries} · gain au prochain essai : ${money(nextGain)}`,
      components: controls(),
    };
  }
  return undefined;
}

module.exports = { justePrix };
