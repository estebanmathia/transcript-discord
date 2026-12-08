// Commande « !roll » / « !r » et « /roll » : lance les dés, répond avec le résultat, l'enregistre en base (statistiques
// de /des et du profil) et l'ajoute à la séance en cours.
// `ctx` : contexte commun message / interaction (voir context.js).
const { sessions } = require('../session/sessions');
const { addEntry } = require('../session/transcript');
const {
  NotationError, parseRoll, rollDice, formatRoll,
} = require('../dice/notation');
const { allowedMentions, rollReply } = require('../dice/embed');
const { recordRoll: recordSessionRoll } = require('../dice/stats');
const { recordRoll } = require('../dice/history');
const { getDatabase } = require('../economy/db');

const EXAMPLES = 'Exemples : `!roll 1d20+5`, `!roll 2d12+2 dégâts`, `!roll 2d20kh1` (avantage), '
  + '`!roll 2d20kl1` (désavantage), `!roll 4d6kh3`.';

async function handleRoll(ctx, args) {
  let parsed;
  try {
    parsed = parseRoll(args);
  } catch (error) {
    if (!(error instanceof NotationError)) throw error;
    return ctx.reply({ content: `Notation invalide : ${error.message}. ${EXAMPLES}`, allowedMentions });
  }
  const result = rollDice(parsed.expression);
  const name = ctx.member?.displayName ?? ctx.user.username;

  // Pendant une transcription, le jet compte pour les statistiques et apparaît dans le fichier.
  const session = sessions.get(ctx.guild.id);
  const inSession = Boolean(session?.file && !session.stopped);
  try {
    recordRoll(getDatabase(), {
      guildId: ctx.guild.id, userId: ctx.user.id, name, result, label: parsed.label, inSession,
    });
  } catch (error) {
    console.error('Enregistrement du jet impossible :', error.message);
  }
  if (inSession) {
    recordSessionRoll(session, ctx.user.id, name, result);
    addEntry(session, {
      userId: ctx.user.id,
      startedAt: new Date(),
      speaker: 'Dés',
      text: `${name} lance ${formatRoll(result)}${parsed.label ? ` (${parsed.label})` : ''}`,
      roll: true,
    });
  }

  return ctx.reply(rollReply({
    result,
    name,
    avatarURL: (ctx.member ?? ctx.user).displayAvatarURL?.(),
    label: parsed.label,
    canEmbed: ctx.canEmbed,
  }));
}

module.exports = { handleRoll };
