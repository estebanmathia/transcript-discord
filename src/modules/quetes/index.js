// Module « Quêtes » : les trois quêtes du jour de chaque membre.
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { listMembers } = require('../../economy/accounts');
const { generateQuests, settleQuests, questBoard } = require('../../economy/quests');
const { RULES } = require('../../economy/kinds');
const { dayKey, startOfDay } = require('../../economy/time');
const {
  money, me, bankId, colorOf, noMentions, authorName,
} = require('../shared');

// Formatage des descriptions : montants et noms des membres.
function formatter(db, guildId) {
  const names = new Map(db.prepare('SELECT user_id, name FROM accounts WHERE guild_id = ?').all(guildId)
    .map((row) => [row.user_id, row.name]));
  return { money, name: (id) => names.get(id) || 'un membre' };
}

async function quests(interaction) {
  const account = me(interaction);
  const db = getDatabase();
  const { guildId } = interaction;
  const bank = bankId(interaction);
  const day = dayKey();
  const since = startOfDay();
  generateQuests(db, {
    guildId, userId: account.user_id, day, players: listMembers(db, guildId, bank),
  });
  settleQuests(db, {
    guildId, day, since, bankId: bank, userId: account.user_id,
  });
  const board = questBoard(db, {
    guildId, userId: account.user_id, day, since, bankId: bank,
  });
  const format = formatter(db, guildId);
  const embed = new EmbedBuilder()
    .setColor(colorOf(account))
    .setTitle(`Quêtes du jour de ${authorName(interaction)}`)
    .setDescription('De nouvelles quêtes chaque jour ; la récompense est versée dès qu’une quête est accomplie. '
      + `Termine-les toutes pour un bonus de ${money(RULES.questBonus)}.`)
    .addFields(board.map(({
      row, quest, value, target, complete,
    }) => ({
      name: `${complete ? '✅' : '🔸'} ${quest.name}`,
      value: `${quest.text(row, format)}\nProgression : ${Math.min(value, target)} / ${target}\nRécompense : ${money(quest.gain)}${complete ? ' (versée)' : ''}`,
    })));
  if (board.length && board.every((entry) => entry.complete)) {
    embed.addFields({
      name: 'Bravo !',
      value: `Tu as terminé toutes tes quêtes du jour : bonus de ${money(RULES.questBonus)} versé. Reviens demain pour de nouvelles quêtes.`,
    });
  }
  return interaction.reply({ embeds: [embed], allowedMentions: noMentions });
}

module.exports = {
  name: 'quetes',
  title: 'Quêtes',
  description: 'Accomplis tes quêtes du jour pour gagner des bonus.',
  commands: [
    {
      data: new SlashCommandBuilder().setName('quetes').setDescription('Tes quêtes du jour et leur progression'),
      run: quests,
    },
  ],
};
