// Module « Profil » : profil et titres d'un membre (argent et dés), détail de ses transactions, solde.
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { KINDS, STAT_GAMES, label } = require('../../economy/kinds');
const { listMembers, countTransactions, balanceOf } = require('../../economy/accounts');
const { memberGameStats, leaderboard } = require('../../economy/stats');
const { loadAggregates, titlesFor } = require('../../economy/titles');
const { startOfDay } = require('../../economy/time');
const { diceSummary, diceTitles } = require('../../dice/history');
const {
  money, formatNumber, me, bankId, targetOf, colorOf, ephemeral, noMentions,
} = require('../shared');

const decimal = (value) => (value === null ? '—' : value.toLocaleString('fr-FR', { maximumFractionDigits: 2 }));
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// Cible de la commande ; répond directement quand c'est un bot. Renvoie null dans ce cas.
async function resolveTarget(interaction) {
  me(interaction);
  const target = targetOf(interaction, 'membre');
  if (!target.account) {
    await interaction.reply(ephemeral('Les bots n’ont pas de compte.'));
    return null;
  }
  if (target.user.id === bankId(interaction)) {
    const balance = balanceOf(getDatabase(), interaction.guildId, target.user.id);
    await interaction.reply(ephemeral(`C’est moi, la banque du serveur : j’ai ${money(balance)} en caisse pour les récompenses et la loterie.`));
    return null;
  }
  return target;
}

function gameText(stats) {
  if (!stats.total) return 'Jamais joué';
  const { gains, streak } = stats;
  return [
    `V/D/T : ${stats.win}/${stats.lose}/${stats.total}`,
    `Gain moyen : ${decimal(gains.mean)}`,
    `Gain min / max : ${formatNumber(gains.min)} | ${formatNumber(gains.max)}`,
    `Gain médian : ${decimal(gains.median)}`,
    `Écart type : ${decimal(gains.std)}`,
    `Meilleure série : ${streak.best}`,
    `Série actuelle : ${streak.current}`,
  ].join('\n');
}

// Résumé des jets de dés du membre (tous les jets enregistrés sur le serveur).
function diceText(entry) {
  if (!entry) return 'Aucun jet de dés pour l’instant : lance-toi avec /roll.';
  const naturals = entry.d20 ? ` · ${entry.nat20}× 20 nat. · ${entry.nat1}× 1 nat.` : '';
  return `${entry.count} jet${entry.count > 1 ? 's' : ''} · chance moyenne ${Math.round(entry.luck * 100)} %${naturals}\nDétail : /des stats`;
}

function summary(db, interaction, target) {
  const { guildId } = interaction;
  const { account } = target;
  const fines = countTransactions(db, { guildId, payerId: account.user_id, kind: 'amende' });
  const security = account.security_hash
    ? `Paiements d’au moins ${account.security_percent} % du solde protégés par mot de passe`
    : 'Aucune sécurité sur les paiements';
  return `${security} · ${fines} amende${fines > 1 ? 's' : ''}${account.locked ? ' · compte bloqué' : ''}`;
}

async function profile(interaction) {
  const target = await resolveTarget(interaction);
  if (!target) return undefined;
  const db = getDatabase();
  const { guildId } = interaction;
  const { account } = target;
  const bank = bankId(interaction);
  const full = interaction.options.getBoolean('complet') ?? false;

  const dice = diceSummary(db, guildId);
  const titles = [
    ...titlesFor({
      userId: account.user_id, balance: account.balance, players: listMembers(db, guildId, bank), aggregates: loadAggregates(db, guildId),
    }),
    ...diceTitles(dice, account.user_id),
  ];
  const entry = leaderboard(db, guildId, bank, startOfDay()).find((row) => row.user_id === account.user_id);
  const share = entry ? `${(entry.share * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %` : '0 %';
  const embed = new EmbedBuilder()
    .setColor(colorOf(account))
    .setTitle(`Profil de ${target.name}`)
    .setThumbnail(target.user.displayAvatarURL())
    .setDescription(summary(db, interaction, target))
    .addFields(
      { name: 'Titres', value: titles.map((title) => `- ${title}`).join('\n'), inline: full },
      { name: 'Description', value: account.description || 'Aucune description (ajoutes-en une avec /description).', inline: full },
      { name: 'Argent', value: `Rang : ${entry?.rank ?? '—'}\nSolde : ${money(account.balance)}\nPart du serveur : ${share}`, inline: full },
      { name: 'Dés', value: diceText(dice.find((player) => player.userId === account.user_id)), inline: full },
    );
  if (full) {
    embed.addFields(STAT_GAMES.map((kind) => ({
      name: capitalize(label(kind)), value: gameText(memberGameStats(db, guildId, account.user_id, kind)), inline: true,
    })));
  }
  return interaction.reply({ embeds: [embed], allowedMentions: noMentions });
}

async function detail(interaction) {
  const target = await resolveTarget(interaction);
  if (!target) return undefined;
  const db = getDatabase();
  const kind = interaction.options.getString('type') ?? 'duel';
  const stats = memberGameStats(db, interaction.guildId, target.account.user_id, kind);
  const names = new Map(db.prepare('SELECT user_id, name FROM accounts WHERE guild_id = ?').all(interaction.guildId)
    .map((row) => [row.user_id, row.name]));
  const opponents = stats.opponents.slice(0, 20)
    .map((entry) => `- ${names.get(entry.id) || 'Inconnu'} : ${entry.win}/${entry.lose}/${entry.total}`);
  const embed = new EmbedBuilder()
    .setColor(colorOf(target.account))
    .setTitle(`${target.name} : ${label(kind)}`)
    .setDescription(summary(db, interaction, target))
    .addFields(
      { name: capitalize(label(kind)), value: gameText(stats) },
      { name: 'Face à chaque membre (victoires/défaites/total)', value: opponents.join('\n') || 'Aucun échange avec un autre membre.' },
    );
  return interaction.reply({ embeds: [embed], allowedMentions: noMentions });
}

async function balance(interaction) {
  const target = await resolveTarget(interaction);
  if (!target) return undefined;
  const subject = target.user.id === interaction.user.id ? 'Ton compte' : `Le compte de ${target.name}`;
  return interaction.reply({ content: `${subject} s’élève à ${money(target.account.balance)}.`, allowedMentions: noMentions });
}

const memberOption = (option) => option.setName('membre').setDescription('Membre à consulter (toi par défaut)');

module.exports = {
  name: 'profil',
  title: 'Profil',
  description: 'Consulte les profils, titres, statistiques et soldes des membres.',
  commands: [
    {
      data: new SlashCommandBuilder().setName('profil').setDescription('Profil d’un membre : titres, description, argent')
        .addUserOption(memberOption)
        .addBooleanOption((option) => option.setName('complet').setDescription('Ajouter les statistiques de chaque jeu')),
      run: profile,
    },
    {
      data: new SlashCommandBuilder().setName('detail').setDescription('Détail des transactions d’un membre pour un type donné')
        .addUserOption(memberOption)
        .addStringOption((option) => option.setName('type').setDescription('Type de transaction (duel par défaut)')
          .addChoices(...Object.entries(KINDS).map(([value, name]) => ({ name, value })))),
      run: detail,
    },
    {
      data: new SlashCommandBuilder().setName('solde').setDescription('Solde d’un membre')
        .addUserOption(memberOption),
      run: balance,
    },
  ],
};
