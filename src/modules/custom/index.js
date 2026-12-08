// Module « Personnalisation » : description et couleur du profil (payantes), titre affiché (gratuit, parmi les titres
// obtenus).
const {
  SlashCommandBuilder, EmbedBuilder, StringSelectMenuBuilder, ComponentType,
} = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { transfer, updateProfile } = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const { titleContext, availableTitles, displayedTitle } = require('../../economy/available-titles');
const {
  money, me, bankId, ephemeral, stakeProblem, noMentions, row, replyWithMessage,
} = require('../shared');

const NO_TITLE = 'aucun';
const MAX_OPTIONS = 25; // limite de Discord pour un menu déroulant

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

// Menu des titres obtenus (les succès d'abord) ; le choix est enregistré, ou retiré avec « Aucun titre ».
async function chooseTitle(interaction) {
  const account = me(interaction);
  const ctx = titleContext(getDatabase(), interaction.guildId, bankId(interaction));
  const titles = availableTitles(ctx, account.user_id, account.balance).slice(0, MAX_OPTIONS - 1);
  const current = displayedTitle(ctx, account);
  const menu = new StringSelectMenuBuilder()
    .setCustomId('titre')
    .setPlaceholder('Choisis le titre affiché devant ton nom')
    .addOptions(
      { label: 'Aucun titre', value: NO_TITLE, default: !current },
      ...titles.map((title, index) => ({ label: title.slice(0, 100), value: String(index), default: title === current })),
    );
  const message = await replyWithMessage(interaction, ephemeral({
    content: `Titre actuel : ${current ? `« ${current} »` : 'aucun'}. Il s’affiche dans ton profil et le classement, tant que tu le détiens.`,
    components: [row(menu)],
  }));
  const collector = message.createMessageComponentCollector({ componentType: ComponentType.StringSelect, time: 60000, max: 1 });
  collector.on('collect', (select) => {
    const choice = select.values[0] === NO_TITLE ? null : titles[Number(select.values[0])] ?? null;
    updateProfile(getDatabase(), interaction.guildId, interaction.user.id, { title: choice });
    return select.update({ content: choice ? `Ton titre est maintenant « ${choice} ».` : 'Tu n’affiches plus de titre.', components: [] });
  });
  collector.on('end', (collected) => {
    if (!collected.size) interaction.editReply({ content: 'Choix du titre expiré : relance /titre.', components: [] }).catch(() => {});
  });
  return undefined;
}

module.exports = {
  name: 'personnalisation',
  title: 'Personnalisation',
  description: 'Personnalise ton profil : description, couleur et titre affiché.',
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
    {
      data: new SlashCommandBuilder().setName('titre').setDescription('Choisis le titre affiché devant ton nom (gratuit, parmi ceux obtenus)'),
      run: chooseTitle,
    },
  ],
};
