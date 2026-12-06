// Module « Graphiques » : évolution des gains des membres sur une période et un type de transaction.
const { SlashCommandBuilder, AttachmentBuilder } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { KINDS, label } = require('../../economy/kinds');
const { PERIODS } = require('../../economy/time');
const { buildSeries, renderEvolutionChart } = require('../../economy/chart');
const {
  me, bankId, targetOf, ephemeral, noMentions,
} = require('../shared');

const ATTACHMENT = 'evolution.png';

async function graph(interaction) {
  me(interaction);
  const db = getDatabase();
  const { guildId } = interaction;
  const bank = bankId(interaction);
  const target = targetOf(interaction, 'membre', { fallbackToMe: false });
  if (target && !target.account) return interaction.reply(ephemeral('Les bots n’ont pas de compte.'));
  const period = interaction.options.getString('periode') ?? 'tout';
  const kind = interaction.options.getString('type') ?? 'tout';

  const end = Date.now();
  const first = db.prepare('SELECT MIN(created_at) AS t FROM transactions WHERE guild_id = ?').get(guildId).t;
  const start = PERIODS[period].start() ?? first ?? end;
  const clauses = ['guild_id = ?', 'created_at >= ?'];
  const params = [guildId, start];
  if (kind !== 'tout') { clauses.push('kind = ?'); params.push(kind); }
  const transactions = db.prepare(`SELECT * FROM transactions WHERE ${clauses.join(' AND ')} ORDER BY created_at, id`).all(...params);

  const names = new Map(db.prepare('SELECT user_id, name FROM accounts WHERE guild_id = ? AND user_id <> ?').all(guildId, bank)
    .map((row) => [row.user_id, row.name]));
  const { series, hidden } = buildSeries(transactions, {
    start, end, names, userIds: target ? [target.user.id] : null,
  });
  if (!series.length) return interaction.reply(ephemeral('Je n’ai aucune donnée pour cette demande.'));

  await interaction.deferReply();
  const what = kind === 'tout' ? 'toutes les transactions' : `transactions « ${label(kind)} »`;
  const image = await renderEvolutionChart({
    title: target ? `Évolution des gains de ${target.name}` : 'Évolution des gains des membres',
    subtitle: `${PERIODS[period].name} · ${what} · gains cumulés depuis le début de la période`,
    series,
    hidden,
    start,
    end,
  });
  return interaction.editReply({
    content: `Évolution des gains (${PERIODS[period].name}, ${what}) :`,
    files: [new AttachmentBuilder(image, { name: ATTACHMENT })],
    allowedMentions: noMentions,
  });
}

module.exports = {
  name: 'graphiques',
  title: 'Graphiques',
  description: 'L’évolution des gains en images.',
  commands: [
    {
      data: new SlashCommandBuilder().setName('graphique').setDescription('Courbes d’évolution des gains des membres')
        .addUserOption((option) => option.setName('membre').setDescription('Un seul membre (par défaut : les plus actifs)'))
        .addStringOption((option) => option.setName('periode').setDescription('Période (tout par défaut)')
          .addChoices(...Object.entries(PERIODS).map(([value, { name }]) => ({ name, value }))))
        .addStringOption((option) => option.setName('type').setDescription('Type de transaction (toutes par défaut)')
          .addChoices({ name: 'toutes', value: 'tout' }, ...Object.entries(KINDS).map(([value, name]) => ({ name, value })))),
      run: graph,
    },
  ],
};
