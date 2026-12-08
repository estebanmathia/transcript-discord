// Module « Transcription » : version slash de « !transcription » (rejoindre, quitter, image, recap, chercher).
const { SlashCommandBuilder } = require('discord.js');
const { fromInteraction } = require('../../discord/context');
const {
  handleImage, handleQuit, handleJoin, handleRecap, handleSearch,
} = require('../../discord/transcription-command');

async function transcription(interaction) {
  const channel = interaction.channel ?? await interaction.client.channels.fetch(interaction.channelId);
  const ctx = fromInteraction(interaction, channel);
  const sub = interaction.options.getSubcommand();
  if (sub === 'image') return handleImage(ctx, interaction.options.getString('indication')?.trim() ?? '');
  if (sub === 'quitter') return handleQuit(ctx);
  // Connexion au salon vocal, lecture des fichiers ou résumé : plus de 3 s possibles, délai imposé par Discord.
  await interaction.deferReply();
  if (sub === 'recap') return handleRecap(ctx);
  if (sub === 'chercher') return handleSearch(ctx, interaction.options.getString('texte', true));
  return handleJoin(ctx);
}

module.exports = {
  name: 'transcription',
  title: 'Transcription',
  description: 'Transcrit un salon vocal localement, illustre et résume les parties de jeu de rôle.',
  commands: [
    {
      data: new SlashCommandBuilder().setName('transcription').setDescription('Transcription du salon vocal')
        .addSubcommand((sub) => sub.setName('rejoindre').setDescription('Rejoint ton salon vocal et commence la transcription'))
        .addSubcommand((sub) => sub.setName('quitter').setDescription('Arrête la transcription et envoie le fichier'))
        .addSubcommand((sub) => sub.setName('image').setDescription('Illustre la scène en cours')
          .addStringOption((option) => option.setName('indication').setDescription('Ce que l’image doit montrer (facultatif)').setMaxLength(300)))
        .addSubcommand((sub) => sub.setName('recap').setDescription('Résumé de la dernière séance (« Précédemment… »)'))
        .addSubcommand((sub) => sub.setName('chercher').setDescription('Cherche un mot dans les séances transcrites')
          .addStringOption((option) => option.setName('texte').setDescription('Mot ou expression à chercher')
            .setRequired(true).setMinLength(3).setMaxLength(100))),
      run: transcription,
    },
  ],
};
