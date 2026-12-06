// Module « Duels » : affrontements entre membres avec mise.
const { SlashCommandBuilder } = require('discord.js');
const { RULES } = require('../../economy/kinds');
const { duel } = require('./duel');
const { rockPaperScissors } = require('./pfc');
const { battleRoyale } = require('./battleroyale');

const stakeOption = (option) => option.setName('mise').setDescription(`Mise de chaque joueur (${RULES.defaultStake} par défaut)`).setMinValue(1);
const opponentOption = (option) => option.setName('adversaire').setDescription('Membre défié ; sans adversaire, le défi est ouvert à tous');

module.exports = {
  name: 'duels',
  title: 'Duels',
  description: 'Affronte les autres membres en misant ton argent.',
  commands: [
    {
      data: new SlashCommandBuilder().setName('duel').setDescription('Duel à pile ou face : le gagnant empoche la mise de l’autre')
        .addUserOption(opponentOption)
        .addIntegerOption(stakeOption),
      run: duel,
    },
    {
      data: new SlashCommandBuilder().setName('pfc').setDescription('Pierre-feuille-ciseaux avec mise')
        .addUserOption(opponentOption)
        .addIntegerOption(stakeOption),
      run: rockPaperScissors,
    },
    {
      data: new SlashCommandBuilder().setName('battleroyale').setDescription('Tout le monde mise, un seul gagnant tiré au sort rafle tout')
        .addIntegerOption(stakeOption),
      run: battleRoyale,
    },
  ],
};
