// Module « Classement » : les membres les plus riches du serveur.
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { leaderboard } = require('../../economy/stats');
const { startOfDay } = require('../../economy/time');
const {
  money, formatNumber, me, bankId, colorOf, ephemeral, noMentions,
} = require('../shared');

const MAX_FIELDS = 25;
const TOP = 5;

const percent = (share) => `${(share * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;

function line(entry) {
  const diff = `${entry.diff >= 0 ? '+' : ''}${formatNumber(entry.diff)}`;
  return { name: `${entry.rank}.`, value: `${entry.name || 'Inconnu'} : ${money(entry.balance)} (${diff} aujourd’hui) · ${percent(entry.share)}` };
}

async function ranking(interaction) {
  me(interaction);
  const all = interaction.options.getBoolean('tous') ?? false;
  const rows = leaderboard(getDatabase(), interaction.guildId, bankId(interaction), startOfDay());
  if (!rows.length) return interaction.reply(ephemeral('Personne n’a encore de compte sur ce serveur : commencez par /daily !'));

  const top = rows.slice(0, TOP);
  const fields = top.map(line);
  if (rows.length > TOP) {
    fields.push({ name: `Part de la richesse détenue par le top ${TOP}`, value: percent(top.reduce((sum, entry) => sum + entry.share, 0)) });
  }
  const rest = rows.slice(TOP).filter((entry) => all || entry.user_id === interaction.user.id);
  const room = MAX_FIELDS - fields.length;
  fields.push(...rest.slice(0, all && rest.length > room ? room - 1 : room).map(line));
  if (all && rest.length > room) fields.push({ name: '…', value: `et ${rest.length - room + 1} autres membres` });

  const embed = new EmbedBuilder()
    .setColor(colorOf(rows[0]))
    .setTitle('Classement des plus riches')
    .setDescription(all ? 'Tous les membres, du plus riche au plus pauvre.' : `Le top ${TOP}, et ta place si tu n’en fais pas partie.`)
    .addFields(fields);
  return interaction.reply({ embeds: [embed], allowedMentions: noMentions });
}

module.exports = {
  name: 'classement',
  title: 'Classement',
  description: 'Qui est le plus riche du serveur ?',
  commands: [
    {
      data: new SlashCommandBuilder().setName('classement').setDescription('Classement des membres les plus riches')
        .addBooleanOption((option) => option.setName('tous').setDescription('Afficher tous les membres au lieu du top 5')),
      run: ranking,
    },
  ],
};
