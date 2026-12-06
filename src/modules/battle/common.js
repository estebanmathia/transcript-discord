// Outils des affrontements : vérification de l'adversaire, ligne de statistiques, fin par abandon.
const { getDatabase } = require('../../economy/db');
const { balanceOf } = require('../../economy/accounts');
const { record } = require('../../economy/stats');
const {
  money, errorEmbed, noMentions, stakeProblem,
} = require('../shared');

// Refus quand l'adversaire choisi est l'auteur lui-même ou un bot.
function opponentRefusal(interaction, user, title) {
  if (user.id === interaction.user.id) return errorEmbed(title, 'Tu veux vraiment t’affronter toi-même ? Trouve-toi un adversaire !');
  if (user.id === interaction.client.user.id) {
    return errorEmbed(title, 'Bien tenté, mais je reste l’arbitre : je ne joue pas contre les membres.');
  }
  if (user.bot) return errorEmbed(title, 'Les bots ne jouent pas à ce jeu.');
  return null;
}

// « Alice : 120 🪙 · V/D/T 3/1/4 »
function statsLine(account, name, kind) {
  const db = getDatabase();
  const stats = record(db, account.guild_id, account.user_id, kind);
  return `${name} : ${money(balanceOf(db, account.guild_id, account.user_id))} · V/D/T ${stats.win}/${stats.lose}/${stats.total}`;
}

// Les deux joueurs peuvent-ils encore payer la mise au moment du règlement ?
function settleProblem(players, stake) {
  for (const { account, name } of players) {
    const problem = stakeProblem(account, stake, { self: false, name });
    if (problem) return problem;
  }
  return null;
}

// Fin sans réponse : boutons retirés et message « a pris peur ».
async function timeoutNotice(interaction, message, title, opponentName) {
  await message.edit({ components: [] }).catch(() => {});
  await interaction.followUp({
    embeds: [errorEmbed(title, `${interaction.user} a lancé un affrontement et ${opponentName ?? 'personne'} n’a osé relever le défi.`)],
    allowedMentions: noMentions,
  }).catch(() => {});
}

module.exports = {
  opponentRefusal, statsLine, settleProblem, timeoutNotice,
};
