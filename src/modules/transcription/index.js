// Module « Transcription » : version slash de « !transcription » (rejoindre, quitter, image).
const { SlashCommandBuilder } = require('discord.js');
const { fromInteraction } = require('../../discord/context');
const { handleImage, handleQuit, handleJoin } = require('../../discord/transcription-command');

async function transcription(interaction) {
  const channel = interaction.channel ?? await interaction.client.channels.fetch(interaction.channelId);
  const ctx = fromInteraction(interaction, channel);
  const sub = interaction.options.getSubcommand();
  if (sub === 'image') return handleImage(ctx, interaction.options.getString('indication')?.trim() ?? '');
  if (sub === 'quitter') return handleQuit(ctx);
  // La connexion au salon vocal peut prendre plusieurs secondes : Discord exige une réponse sous 3 s.
  await interaction.deferReply();
  return handleJoin(ctx);
}

module.exports = {
  name: 'transcription',
  title: 'Transcription',
  description: 'Transcrit un salon vocal localement et illustre les parties de jeu de rôle.',
  commands: [
    {
      data: new SlashCommandBuilder().setName('transcription').setDescription('Transcription du salon vocal')
        .addSubcommand((sub) => sub.setName('rejoindre').setDescription('Rejoint ton salon vocal et commence la transcription'))
        .addSubcommand((sub) => sub.setName('quitter').setDescription('Arrête la transcription et envoie le fichier'))
        .addSubcommand((sub) => sub.setName('image').setDescription('Illustre la scène en cours')
          .addStringOption((option) => option.setName('indication').setDescription('Ce que l’image doit montrer (facultatif)').setMaxLength(300))),
      run: transcription,
    },
  ],
};
