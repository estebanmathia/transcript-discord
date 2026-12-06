// Module « Aide » : liste des modules et de leurs commandes, présentation du bot.
// Construit à partir de la liste des modules (passée par modules/index.js) pour rester à jour tout seul.
const { SlashCommandBuilder, EmbedBuilder, Colors } = require('discord.js');
const { version } = require('../../../package.json');
const { currencyName, currencyEmoji } = require('../../config');
const { noMentions, ephemeral } = require('../shared');

// « <membre> <montant> [mise] » d'après les options de la commande.
function usage(json) {
  return (json.options ?? []).filter((option) => option.type !== 1 && option.type !== 2)
    .map((option) => (option.required ? `<${option.name}>` : `[${option.name}]`)).join(' ');
}

// Lignes d'aide d'une commande (une par sous-commande).
function commandLines(command) {
  const json = command.data.toJSON();
  const subcommands = (json.options ?? []).filter((option) => option.type === 1);
  const admin = command.admin ? ' (admin)' : '';
  if (!subcommands.length) return [{ name: `/${json.name} ${usage(json)}`.trim(), value: `${json.description}${admin}` }];
  return subcommands.map((sub) => ({ name: `/${json.name} ${sub.name} ${usage(sub)}`.trim(), value: `${sub.description}${admin}` }));
}

// choices : modules proposés dans l'option « module » ({ name, value }).
function createHelpModule(getModules, choices = []) {
  async function help(interaction) {
    const modules = getModules();
    const wanted = interaction.options.getString('module');
    if (!wanted) {
      const embed = new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle('Commandes et modules')
        .setDescription('Utilise `/aide module:<nom>` pour le détail des commandes d’un module.')
        .addFields(
          { name: 'Modules', value: modules.map((module) => `**${module.title}** : ${module.description}`).join('\n') },
          { name: 'À propos', value: 'Une idée ou un problème ? Envoie /idee ou /bug.' },
        )
        .setFooter({ text: `Version ${version} · monnaie : ${currencyName} ${currencyEmoji}` });
      return interaction.reply({ embeds: [embed], allowedMentions: noMentions });
    }
    const module = modules.find((candidate) => candidate.name === wanted);
    if (!module) return interaction.reply(ephemeral(`Je ne connais pas de module « ${wanted} ».`));
    const embed = new EmbedBuilder()
      .setColor(Colors.Green)
      .setTitle(`${module.title} : commandes`)
      .setDescription(module.description)
      .addFields(module.commands.flatMap(commandLines).slice(0, 25));
    return interaction.reply({ embeds: [embed], allowedMentions: noMentions });
  }

  async function presentation(interaction) {
    const bot = interaction.client.user;
    const embed = new EmbedBuilder()
      .setColor(Colors.Blurple)
      .setTitle(bot.displayName ?? bot.username)
      .setThumbnail(bot.displayAvatarURL())
      .setDescription('Un bot à tout faire : transcription vocale locale, dés de jeu de rôle, économie, mini-jeux, duels et quêtes du jour.')
      .addFields(
        { name: 'Créé le', value: `<t:${Math.floor(bot.createdTimestamp / 1000)}:D>`, inline: true },
        { name: 'Modules', value: String(getModules().length), inline: true },
        { name: 'Des questions ?', value: '/aide', inline: true },
      )
      .setFooter({ text: `Version ${version}` });
    return interaction.reply({ embeds: [embed], allowedMentions: noMentions });
  }

  const module = {
    name: 'aide',
    title: 'Aide',
    description: 'La liste des commandes et la présentation du bot.',
    commands: [
      {
        data: new SlashCommandBuilder().setName('aide').setDescription('Liste des modules et de leurs commandes')
          .addStringOption((option) => option.setName('module').setDescription('Module à détailler').addChoices(...choices)),
        run: help,
      },
      {
        data: new SlashCommandBuilder().setName('presentation').setDescription('Présentation du bot'),
        run: presentation,
      },
    ],
  };
  return module;
}

module.exports = { createHelpModule };
