// Contexte commun aux commandes « ! » (messages) et slash (interactions), pour partager les mêmes handlers :
// serveur, salon, membre, auteur, possibilité d'afficher des embeds et fonction de réponse.
const { canEmbed } = require('../dice/embed');

function fromMessage(message) {
  return {
    guild: message.guild,
    channel: message.channel,
    member: message.member,
    user: message.author,
    canEmbed: canEmbed(message.channel),
    reply: (payload) => message.reply(payload),
  };
}

// Première réponse, puis modification de la réponse différée, puis messages de suivi.
function fromInteraction(interaction, channel = interaction.channel) {
  return {
    guild: interaction.guild,
    channel,
    member: interaction.member,
    user: interaction.user,
    canEmbed: true, // les réponses aux interactions affichent toujours les embeds
    reply: (payload) => {
      if (interaction.replied) return interaction.followUp(payload);
      if (interaction.deferred) return interaction.editReply(payload);
      return interaction.reply(payload);
    },
  };
}

module.exports = { fromMessage, fromInteraction };
