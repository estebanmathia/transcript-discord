// Module « Dés » : version slash de « !roll », et statistiques des jets enregistrés en base (/des).
const {
  SlashCommandBuilder, EmbedBuilder, AttachmentBuilder, Colors, escapeMarkdown,
} = require('discord.js');
const { fromInteraction } = require('../../discord/context');
const { handleRoll } = require('../../discord/dice-command');
const { getDatabase } = require('../../economy/db');
const { getAccount } = require('../../economy/accounts');
const { PERIODS } = require('../../economy/time');
const {
  MIN_RANKED, diceSummary, memberDiceStats, recentRolls,
} = require('../../dice/history');
const { renderLuckChart } = require('../../dice/chart');
const { TIERS } = require('../../dice/embed');
const {
  authorName, colorOf, ephemeral, noMentions,
} = require('../shared');

const TIER_ORDER = ['critique', 'maximum', 'excellent', 'bon', 'mediocre', 'mauvais', 'minimum', 'echec'];
const ATTACHMENT = 'chance-des.png';
const EXPLANATION = 'Chance : position du total entre le minimum et le maximum possibles (50 % = résultat moyen attendu).';

const percent = (value) => `${Math.round(value * 100)} %`;
const decimal = (value) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const timestamp = (ms, style) => `<t:${Math.floor(ms / 1000)}:${style}>`;
const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;
const rollText = (row) => `${row.notation} = **${row.total}**${row.label ? ` (${escapeMarkdown(row.label)})` : ''}`;

// Membre consulté (l'auteur par défaut) : nom affiché et couleur de son profil s'il a un compte.
function memberOf(interaction) {
  const user = interaction.options.getUser('membre') ?? interaction.user;
  const name = user.id === interaction.user.id
    ? authorName(interaction)
    : interaction.options.getMember('membre')?.displayName ?? user.displayName ?? user.username;
  const account = getAccount(getDatabase(), interaction.guildId, user.id);
  return { user, name, color: account ? colorOf(account) : Colors.Blurple };
}

function periodOf(interaction) {
  const key = interaction.options.getString('periode') ?? 'tout';
  return { key, ...PERIODS[key], since: PERIODS[key].start() ?? 0 };
}

const noRolls = (name, period) => `${name} n’a lancé aucun dé ${period.key === 'tout' ? 'sur ce serveur' : `sur la période « ${period.name} »`}.`;

function d20Text({ d20 }) {
  if (!d20.count) return 'Aucun jet avec un seul d20.';
  return [
    `${plural(d20.count, 'jet')} avec un seul d20`,
    `20 naturels : ${d20.nat20} (${percent(d20.nat20 / d20.count)}, attendu 5 %)`,
    `1 naturels : ${d20.nat1} (${percent(d20.nat1 / d20.count)}, attendu 5 %)`,
    `Moyenne du d20 : ${decimal(d20.average)} (attendue 10,5)`,
  ].join('\n');
}

async function stats(interaction) {
  const member = memberOf(interaction);
  if (member.user.bot) return interaction.reply(ephemeral('Les bots ne lancent pas de dés.'));
  const period = periodOf(interaction);
  const result = memberDiceStats(getDatabase(), interaction.guildId, member.user.id, { since: period.since });
  if (!result) return interaction.reply(ephemeral(noRolls(member.name, period)));

  const rank = result.rank
    ? `${result.rank === 1 ? '1er' : `${result.rank}e`} sur ${result.rankedCount}`
    : `non classé (moins de ${MIN_RANKED} jets)`;
  const describeRoll = (row) => `${rollText(row)} · chance ${percent(row.luck)} · ${timestamp(row.created_at, 'd')}`;
  const embed = new EmbedBuilder()
    .setColor(member.color)
    .setTitle(`🎲 Dés de ${member.name}`)
    .setThumbnail(member.user.displayAvatarURL())
    .setDescription(`${period.name[0].toUpperCase()}${period.name.slice(1)}. ${EXPLANATION}`)
    .addFields(
      {
        name: 'Général',
        value: `Jets : ${result.count} (dont ${result.inSession} en séance)\nChance moyenne : ${percent(result.luck)}\nClassement : ${rank}`,
        inline: true,
      },
      {
        name: 'Paliers',
        value: TIER_ORDER.filter((key) => result.tiers[key]).map((key) => `${TIERS[key].title} : ${result.tiers[key]}`).join('\n'),
        inline: true,
      },
      { name: 'd20', value: d20Text(result) },
      { name: 'Meilleur jet', value: describeRoll(result.best) },
      { name: 'Pire jet', value: describeRoll(result.worst) },
      { name: 'Notation favorite', value: `${result.favorite.notation} (${result.favorite.count} fois)` },
    );
  return interaction.reply({ embeds: [embed], allowedMentions: noMentions });
}

async function ranking(interaction) {
  const period = periodOf(interaction);
  const summary = diceSummary(getDatabase(), interaction.guildId, { since: period.since });
  const players = summary.filter((player) => player.count >= MIN_RANKED);
  const unranked = summary.length - players.length;
  if (!players.length) {
    return interaction.reply(ephemeral(`Personne n’a encore lancé ${MIN_RANKED} dés ${period.key === 'tout' ? 'sur ce serveur' : `sur la période « ${period.name} »`} : `
      + `c’est le minimum pour être classé${unranked ? ` (${plural(unranked, 'membre')} en dessous)` : ''}.`));
  }
  await interaction.deferReply();
  const image = await renderLuckChart({
    title: `Chance aux dés — ${interaction.guild.name}`,
    subtitle: `${period.name} · au moins ${MIN_RANKED} jets · 50 % = résultat moyen attendu`,
    players,
  });
  const lines = players.map((player, i) => `${i + 1}. ${escapeMarkdown(player.name)} : ${percent(player.luck)} · ${plural(player.count, 'jet')}`
    + `${player.d20 ? ` · ${player.nat20}× 20 nat. · ${player.nat1}× 1 nat.` : ''}`);
  let description = `${EXPLANATION}\n`;
  for (const line of lines) {
    if (description.length + line.length > 3800) break;
    description += `\n${line}`;
  }
  if (unranked) description += `\n\n+ ${plural(unranked, 'membre')} avec moins de ${MIN_RANKED} jets, non ${unranked > 1 ? 'classés' : 'classé'}.`;
  const embed = new EmbedBuilder()
    .setColor(Colors.Blurple)
    .setTitle(`🎲 Classement de chance (${period.name})`)
    .setDescription(description)
    .setImage(`attachment://${ATTACHMENT}`);
  return interaction.editReply({
    embeds: [embed], files: [new AttachmentBuilder(image, { name: ATTACHMENT })], allowedMentions: noMentions,
  });
}

async function history(interaction) {
  const member = memberOf(interaction);
  if (member.user.bot) return interaction.reply(ephemeral('Les bots ne lancent pas de dés.'));
  const rows = recentRolls(getDatabase(), interaction.guildId, member.user.id, 10);
  if (!rows.length) return interaction.reply(ephemeral(noRolls(member.name, { key: 'tout' })));
  const embed = new EmbedBuilder()
    .setColor(member.color)
    .setTitle(`🎲 Derniers jets de ${member.name}`)
    .setDescription(rows.map((row) => `${timestamp(row.created_at, 'R')} · ${rollText(row)} · ${TIERS[row.tier].title}${row.in_session ? ' · 🎙️' : ''}`)
      .join('\n'))
    .setFooter({ text: '🎙️ : jet fait pendant une transcription' });
  return interaction.reply({ embeds: [embed], allowedMentions: noMentions });
}

const SUBCOMMANDS = { stats, classement: ranking, historique: history };
const memberOption = (option) => option.setName('membre').setDescription('Membre à consulter (toi par défaut)');
const periodOption = (option) => option.setName('periode').setDescription('Période (tout par défaut)')
  .addChoices(...Object.entries(PERIODS).map(([value, { name }]) => ({ name, value })));

module.exports = {
  name: 'des',
  title: 'Dés',
  description: 'Lance les dés (2d12+2, 2d20kh1…) ; chaque jet est enregistré pour les statistiques et le classement de chance.',
  commands: [
    {
      data: new SlashCommandBuilder().setName('roll').setDescription('Lance les dés (1d20 par défaut)')
        .addStringOption((option) => option.setName('notation')
          .setDescription('Par exemple 1d20+5 attaque, 2d20kh1 (avantage), 4d6kh3').setMaxLength(200)),
      run: (interaction) => handleRoll(fromInteraction(interaction), interaction.options.getString('notation') ?? ''),
    },
    {
      data: new SlashCommandBuilder().setName('des').setDescription('Statistiques des jets de dés')
        .addSubcommand((sub) => sub.setName('stats').setDescription('Statistiques détaillées d’un membre')
          .addUserOption(memberOption)
          .addStringOption(periodOption))
        .addSubcommand((sub) => sub.setName('classement').setDescription(`Classement de chance du serveur (au moins ${MIN_RANKED} jets)`)
          .addStringOption(periodOption))
        .addSubcommand((sub) => sub.setName('historique').setDescription('Les 10 derniers jets d’un membre')
          .addUserOption(memberOption)),
      run: (interaction) => SUBCOMMANDS[interaction.options.getSubcommand()](interaction),
    },
  ],
};
