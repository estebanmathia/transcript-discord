// Confirmation d'un paiement par mot de passe (modale), quand le montant atteint le plafond de sécurité.
const { ModalBuilder } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { setPending, getAccount } = require('../../economy/accounts');
const { verifyPassword } = require('../../economy/security');
const { RULES } = require('../../economy/kinds');
const { ephemeral, textField } = require('../shared');

// Ouvre la modale et attend la saisie. Renvoie l'interaction de la modale si le mot de passe est bon,
// null sinon (mot de passe faux, déjà signalé au membre, ou modale abandonnée).
async function confirmWithPassword(interaction, title) {
  const { guildId, user } = interaction;
  const customId = `mot-de-passe:${interaction.id}`;
  const modal = new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title)
    .addLabelComponents(textField({
      id: 'mot-de-passe', label: 'Mot de passe', description: 'Celui défini avec /securite', maxLength: 100,
    }));
  setPending(guildId, user.id, true);
  try {
    await interaction.showModal(modal);
    const submit = await interaction.awaitModalSubmit({
      filter: (i) => i.customId === customId && i.user.id === user.id,
      time: RULES.timeouts.payment,
    }).catch(() => null);
    if (!submit) return null;
    const account = getAccount(getDatabase(), guildId, user.id);
    if (!verifyPassword(submit.fields.getTextInputValue('mot-de-passe'), account?.security_hash)) {
      await submit.reply(ephemeral('Mot de passe incorrect : le paiement est annulé.'));
      return null;
    }
    return submit;
  } finally {
    setPending(guildId, user.id, false);
  }
}

module.exports = { confirmWithPassword };
