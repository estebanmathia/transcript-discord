// Module « Personnalisation » : description et couleur du profil, payantes.
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { transfer, updateProfile } = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const {
  money, me, ephemeral, stakeProblem, noMentions,
} = require('../shared');

// Encaisse le prix puis applique la modification ; renvoie un message d'erreur ou null.
function buy(interaction, account, price, fields) {
  const problem = stakeProblem(account, price);
  if (problem) return problem;
  const db = getDatabase();
  const paid = transfer(db, {
    guildId: interaction.guildId, payerId: interaction.user.id, channelId: interaction.channelId, kind: 'personnalisation', amount: price,
  });
  if (!paid) return `Tu n’as pas assez de fonds : il te faut ${money(price)}.`;
  updateProfile(db, interaction.guildId, interaction.user.id, fields);
  return null;
}

async function description(interaction) {
  const account = me(interaction);
  const text = interaction.options.getString('texte').trim();
  if (!text) return interaction.reply(ephemeral('La description ne peut pas être vide.'));
  const problem = buy(interaction, account, RULES.description, { description: text });
  if (problem) return interaction.reply(ephemeral(problem));
  return interaction.reply({ content: `Ta description est à jour (${money(RULES.description)} débités).`, allowedMentions: noMentions });
}

async function color(interaction) {
  const account = me(interaction);
  const match = /^#?([0-9a-f]{6})$/i.exec(interaction.options.getString('couleur').trim());
  if (!match) return interaction.reply(ephemeral('Couleur invalide : utilise le format #RRGGBB, par exemple #3987e5.'));
  const hex = match[1].toLowerCase();
  const problem = buy(interaction, account, RULES.couleur, { color: hex });
  if (problem) return interaction.reply(ephemeral(problem));
  const embed = new EmbedBuilder()
    .setColor(Number.parseInt(hex, 16))
    .setTitle('Nouvelle couleur')
    .setDescription(`Ta couleur est maintenant #${hex} (${money(RULES.couleur)} débités).`);
  return interaction.reply({ embeds: [embed], allowedMentions: noMentions });
}

module.exports = {
  name: 'personnalisation',
  title: 'Personnalisation',
  description: 'Personnalise ton profil.',
  commands: [
    {
      data: new SlashCommandBuilder().setName('description').setDescription(`Change la description de ton profil (${RULES.description})`)
        .addStringOption((option) => option.setName('texte').setDescription('Nouvelle description').setRequired(true)
          .setMaxLength(RULES.descriptionMax)),
      run: description,
    },
    {
      data: new SlashCommandBuilder().setName('couleur').setDescription(`Change la couleur de ton profil (${RULES.couleur})`)
        .addStringOption((option) => option.setName('couleur').setDescription('Couleur au format #RRGGBB').setRequired(true)
          .setMinLength(6).setMaxLength(7)),
      run: color,
    },
  ],
};
