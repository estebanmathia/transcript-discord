// Module « Jeux » : petits jeux de hasard contre le bot.
const { SlashCommandBuilder } = require('discord.js');
const { RULES } = require('../../economy/kinds');
const { bounto } = require('./bounto');
const { roulette } = require('./roulette');
const { justePrix } = require('./justeprix');
const { blackjack } = require('./blackjack');
const { mines } = require('./mines');
const { hilo } = require('./hilo');
const { crash } = require('./crash');

const { classique, max } = RULES.roulettes;
const stakeOption = (option) => option.setName('mise').setDescription(`Mise (${RULES.defaultStake} par défaut)`).setMinValue(1);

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
    {
      data: new SlashCommandBuilder().setName('blackjack').setDescription('Blackjack contre le croupier : approche-toi de 21 sans le dépasser')
        .addIntegerOption(stakeOption),
      run: blackjack,
    },
    {
      data: new SlashCommandBuilder().setName('mines').setDescription('Retourne des cases sans tomber sur une bombe ; encaisse quand tu veux')
        .addIntegerOption(stakeOption)
        .addIntegerOption((option) => option.setName('bombes')
          .setDescription(`Nombre de bombes sur ${RULES.mines.cells} cases (${RULES.mines.defaultBombs} par défaut) : plus il y en a, plus ça rapporte`)
          .setMinValue(RULES.mines.minBombs).setMaxValue(RULES.mines.maxBombs)),
      run: mines,
    },
    {
      data: new SlashCommandBuilder().setName('hilo').setDescription('Quitte ou double : la carte suivante sera-t-elle plus haute ou plus basse ?')
        .addIntegerOption(stakeOption),
      run: hilo,
    },
    {
      data: new SlashCommandBuilder().setName('crash').setDescription('Le multiplicateur grimpe : encaisse avant le crash !')
        .addIntegerOption(stakeOption)
        .addNumberOption((option) => option.setName('auto').setDescription('Encaisser automatiquement à ce multiplicateur (ex. 2,5)')
          .setMinValue(1.01).setMaxValue(RULES.crash.maxMultiplier)),
      run: crash,
    },
  ],
};
