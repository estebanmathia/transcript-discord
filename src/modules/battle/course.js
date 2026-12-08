// /course : chaque membre parie la même mise sur l'un des cinq escargots. Les mises des perdants sont partagées
// entre ceux qui ont parié sur le gagnant ; si personne ne l'a choisi, chacun récupère sa mise.
const { setTimeout: sleep } = require('node:timers/promises');
const {
  EmbedBuilder, ButtonStyle, ComponentType, Colors,
} = require('discord.js');
const { getDatabase } = require('../../economy/db');
const { transfer } = require('../../economy/accounts');
const { RULES } = require('../../economy/kinds');
const { simulateRace, splitPot } = require('../../economy/games');
const {
  money, ephemeral, authorName, clickerAccount, stakeProblem, rolePing, button, row, replyWithMessage, noMentions,
} = require('../shared');

const SNAILS = [
  { emoji: '🟥', name: 'Bave-Éclair' },
  { emoji: '🟦', name: 'Coquille d’Or' },
  { emoji: '🟩', name: 'Escargolade' },
  { emoji: '🟨', name: 'Lentissime' },
  { emoji: '🟪', name: 'Hélix le Fou' },
];
const TITLE = '🐌 Course d’escargots';

const lobbyRows = (cancelLabel = 'Annuler', disabled = false) => [
  row(...SNAILS.map((snail, i) => button(`escargot:${i}`, snail.name, ButtonStyle.Secondary, snail.emoji).setDisabled(disabled))),
  row(
    button('lancer', 'Départ !', ButtonStyle.Success, '🏁').setDisabled(disabled),
    button('annuler', cancelLabel, ButtonStyle.Danger).setDisabled(disabled),
  ),
];

function lobbyEmbed(bets, stake, organizer) {
  const bettors = [...bets.values()];
  return new EmbedBuilder()
    .setColor(Colors.Green)
    .setTitle(TITLE)
    .setDescription(`${organizer} organise une course. Mise : ${money(stake)} par parieur.\n`
      + 'Clique sur un escargot pour parier (un autre clic change ton pari). Les mises perdues sont partagées '
      + 'entre les parieurs du gagnant.')
    .addFields(SNAILS.map((snail, i) => {
      const backers = bettors.filter((bet) => bet.snail === i);
      return {
        name: `${snail.emoji} ${snail.name} (${backers.length})`,
        value: backers.map((bet) => bet.user.toString()).join(', ') || '—',
        inline: true,
      };
    }))
    .setFooter({ text: 'Départ donné par l’organisateur, ou après une minute sans nouveau pari.' });
}

// Il faut au moins deux parieurs, sur au moins deux escargots différents.
const startable = (bettors) => bettors.length >= 2 && new Set(bettors.map((bet) => bet.snail)).size >= 2;

// « 🟥 ····🐌·········· 🏁 Bave-Éclair »
function track(positions, length) {
  return SNAILS.map((snail, i) => {
    const position = Math.min(positions[i], length);
    return `${snail.emoji} ${'·'.repeat(position)}🐌${'·'.repeat(length - position)} 🏁 ${snail.name}`;
  }).join('\n');
}

const raceEmbed = (description, color = Colors.Blurple) => new EmbedBuilder().setColor(color).setTitle(TITLE).setDescription(description);

// Règle la course avant l'animation : les perdants paient, les gagnants se partagent le pot.
function settle(interaction, bettors, stake, winner) {
  const winners = bettors.filter((bet) => bet.snail === winner);
  if (!winners.length) return { winners, losers: [], shares: [] };
  const db = getDatabase();
  const losers = bettors.filter((bet) => bet.snail !== winner && transfer(db, {
    guildId: interaction.guildId, payerId: bet.user.id, channelId: interaction.channelId, kind: 'course', amount: stake,
  }));
  const shares = splitPot(stake * losers.length, winners.length);
  winners.forEach((bet, i) => transfer(db, {
    guildId: interaction.guildId, receiverId: bet.user.id, channelId: interaction.channelId, kind: 'course', amount: shares[i],
  }));
  return { winners, losers, shares };
}

function resultEmbed(finalTrack, winner, { winners, losers, shares }, stake) {
  const snail = SNAILS[winner];
  const embed = raceEmbed(`${finalTrack}\n\n**${snail.emoji} ${snail.name}** remporte la course !`, Colors.Gold);
  if (!winners.length) {
    return embed.addFields({ name: 'Personne n’avait parié sur lui', value: 'Chacun récupère sa mise.' });
  }
  return embed.addFields(
    { name: 'Gagnants', value: winners.map((bet, i) => `${bet.user} : +${money(shares[i])}`).join('\n') },
    { name: 'Perdants', value: losers.map((bet) => `${bet.user} : -${money(stake)}`).join('\n') || 'Aucun' },
  );
}

// Lance la course : `show` publie chaque image (mise à jour du clic, puis modifications du message).
async function race(interaction, message, bets, stake, show) {
  const bettors = [...bets.values()].filter((bet) => !stakeProblem(bet.account, stake));
  if (!startable(bettors)) {
    await show({
      content: 'Course annulée : il faut au moins deux parieurs capables de payer, sur deux escargots différents.',
      embeds: [],
      components: [],
    });
    return;
  }
  const { length, frameDelay } = RULES.course;
  const { frames, winner } = simulateRace(SNAILS.length, length);
  const result = settle(interaction, bettors, stake, winner);

  await show({ content: '', embeds: [raceEmbed(`À vos marques…\n\n${track(new Array(SNAILS.length).fill(0), length)}`)], components: [] });
  for (const positions of frames.slice(0, -1)) {
    await sleep(frameDelay);
    await message.edit({ embeds: [raceEmbed(track(positions, length))], allowedMentions: noMentions });
  }
  await sleep(frameDelay);
  await message.edit({ embeds: [resultEmbed(track(frames.at(-1), length), winner, result, stake)], allowedMentions: noMentions });
}

async function snailRace(interaction) {
  const stake = interaction.options.getInteger('mise') ?? RULES.defaultStake;
  const organizer = { name: authorName(interaction), user: interaction.user };
  const bets = new Map(); // membre → { account, name, user, snail }
  const ping = rolePing(interaction.guildId);
  const message = await replyWithMessage(interaction, {
    content: `${ping.prefix}${organizer.name} lance une course d’escargots à ${money(stake)} ! Faites vos jeux.`,
    embeds: [lobbyEmbed(bets, stake, organizer.user)],
    components: lobbyRows(),
    allowedMentions: { roles: ping.roles },
  });

  let finished = false;
  const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, idle: RULES.timeouts.course });
  collector.on('collect', async (click) => {
    if (finished) return click.reply(ephemeral('Cette course est terminée.'));
    if (click.customId.startsWith('escargot:')) {
      const snail = Number(click.customId.slice('escargot:'.length));
      const previous = bets.get(click.user.id);
      if (previous?.snail === snail) return click.reply(ephemeral('Tu as déjà parié sur cet escargot.'));
      const account = clickerAccount(click);
      const clickerProblem = stakeProblem(account, stake);
      if (clickerProblem) return click.reply(ephemeral(clickerProblem));
      bets.set(click.user.id, {
        account, name: account.name, user: click.user, snail,
      });
      return click.update({ embeds: [lobbyEmbed(bets, stake, organizer.user)], allowedMentions: noMentions });
    }
    if (click.user.id !== organizer.user.id) {
      return click.reply(ephemeral(`Seul l’organisateur peut ${click.customId === 'lancer' ? 'donner le départ' : 'annuler la course'}.`));
    }
    if (click.customId === 'annuler') {
      finished = true;
      collector.stop('annulé');
      return click.update({ components: lobbyRows(`Annulé par ${organizer.name}`, true) });
    }
    if (!startable([...bets.values()])) {
      return click.reply(ephemeral('Il faut au moins deux parieurs, sur au moins deux escargots différents.'));
    }
    finished = true;
    collector.stop('départ');
    let first = true;
    return race(interaction, message, bets, stake, (payload) => {
      if (!first) return message.edit({ ...payload, allowedMentions: noMentions });
      first = false;
      return click.update({ ...payload, allowedMentions: noMentions });
    }).catch((error) => console.error('Course d’escargots impossible :', error)); // la course est déjà réglée
  });
  // Une minute sans nouveau pari : départ automatique s'il y a assez de parieurs, sinon annulation.
  collector.on('end', () => {
    if (finished) return;
    finished = true;
    if (!startable([...bets.values()])) {
      message.edit({
        content: 'Course annulée : il n’y a pas eu assez de parieurs (deux au moins, sur deux escargots différents).',
        embeds: [],
        components: [],
        allowedMentions: noMentions,
      }).catch(() => {});
      return;
    }
    race(interaction, message, bets, stake, (payload) => message.edit({ ...payload, allowedMentions: noMentions }))
      .catch((error) => console.error('Course d’escargots impossible :', error));
  });
  return undefined;
}

module.exports = { snailRace, SNAILS };
