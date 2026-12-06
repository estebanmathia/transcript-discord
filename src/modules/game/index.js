// Module « Jeux » : petits jeux de hasard contre le bot.
const { SlashCommandBuilder } = require('discord.js');
const { RULES } = require('../../economy/kinds');
const { bounto } = require('./bounto');
const { roulette } = require('./roulette');
const { justePrix } = require('./justeprix');

const { classique, max } = RULES.roulettes;

module.exports = {
  name: 'jeux',
  title: 'Jeux',
  description: 'Plein de petits jeux pour dépenser (ou multiplier) ton argent.',
  commands: [
    {
      data: new SlashCommandBuilder().setName('bounto').setDescription('Trouve le bon bouton parmi quatre pour gagner le double de ta mise')
        .addIntegerOption((option) => option.setName('mise').setDescription(`Mise (${RULES.defaultStake} par défaut, minimum ${RULES.bountoMin})`)
          .setMinValue(RULES.bountoMin)),
      run: bounto,
      cooldown: RULES.cooldowns.bounto,
    },
    {
      data: new SlashCommandBuilder().setName('roulette').setDescription(`Machine à sous : ${classique.cost} la partie (max : ${max.cost} pour tenter ${max.gains[1]})`)
        .addStringOption((option) => option.setName('type').setDescription('Roulette classique ou max roulette')
          .addChoices(
            { name: `classique — ${classique.cost} : 0, 5, 10 ou 25 (60/20/13/7 %)`, value: 'classique' },
            { name: `max — ${max.cost} : 0 ou ${max.gains[1]} (1 %)`, value: 'max' },
          )),
      run: roulette,
      cooldown: RULES.cooldowns.roulette,
    },
    {
      data: new SlashCommandBuilder().setName('justeprix').setDescription('Devine le nombre auquel je pense : plus tu trouves vite, plus tu gagnes')
        .addIntegerOption((option) => option.setName('max').setDescription(`Nombre maximum (${RULES.justePrixDefault} par défaut, minimum ${RULES.justePrixMin})`)
          .setMinValue(RULES.justePrixMin).setMaxValue(1000000)),
      run: justePrix,
    },
  ],
};
