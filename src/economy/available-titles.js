// Titres qu'un membre peut afficher devant son nom (/titre) : succès, palier de niveau et titres calculés (argent,
// duels, amendes, dés… avec seulement la meilleure maîtrise). Un titre calculé peut se perdre (« Roi Midas ») :
// il n'est affiché que tant que le membre le détient, et réapparaît s'il le regagne.
const { listMembers } = require('./accounts');
const {
  loadAggregates, titlesFor, isMastery, bestMastery,
} = require('./titles');
const { achievementsByMember } = require('./achievements');
const { xpByMember, levelOf, levelTitle } = require('./levels');
const { diceSummary, diceTitles } = require('../dice/history');

// Données du serveur nécessaires aux titres, chargées une seule fois (profil, classement, /titre).
function titleContext(db, guildId, bankId) {
  return {
    players: listMembers(db, guildId, bankId),
    aggregates: loadAggregates(db, guildId),
    dice: diceSummary(db, guildId),
    achievements: achievementsByMember(db, guildId),
    xp: xpByMember(db, guildId, bankId),
  };
}

const achievementTitle = (achievement) => `${achievement.emoji} ${achievement.name}`;

// Titres calculés (argent, dons, duels, amendes, maîtrises, dés), comme dans le profil.
function computedTitles(ctx, userId, balance) {
  return [
    ...titlesFor({
      userId, balance, players: ctx.players, aggregates: ctx.aggregates,
    }),
    ...diceTitles(ctx.dice, userId),
  ];
}

const levelOfMember = (ctx, userId) => levelOf(ctx.xp.get(userId)?.total ?? 0);

// Titres disponibles, sans doublon : succès d'abord, puis palier de niveau, titres calculés et meilleure maîtrise.
function availableTitles(ctx, userId, balance) {
  const computed = computedTitles(ctx, userId, balance);
  const level = levelTitle(levelOfMember(ctx, userId).level);
  return [...new Set([
    ...(ctx.achievements.get(userId) ?? []).map(achievementTitle),
    ...(level ? [level] : []),
    ...computed.filter((title) => !isMastery(title)),
    ...[bestMastery(computed)].filter(Boolean),
  ])];
}

// Titre choisi par le membre, s'il le détient toujours ; sinon null.
function displayedTitle(ctx, account) {
  if (!account?.title) return null;
  return availableTitles(ctx, account.user_id, account.balance).includes(account.title) ? account.title : null;
}

module.exports = {
  titleContext, computedTitles, availableTitles, displayedTitle, levelOfMember, achievementTitle,
};
