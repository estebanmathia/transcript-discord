// Tâche lancée chaque minute (et dès le démarrage) : info inutile du jour, quêtes du jour (tirage et validation),
// succès et niveaux, et loterie quotidienne, annoncés dans le salon d'annonces de chaque serveur qui en a configuré un.
const { lotteryTime, currencyEmoji, funFact } = require('../config');
const { dailyFunFact } = require('../modules/admin/fun-fact');
const { getDatabase } = require('./db');
const { ensureAccount, listMembers } = require('./accounts');
const { getSettings, setSetting } = require('./settings');
const { ensureDailyQuests, settleQuests } = require('./quests');
const { runLottery } = require('./lottery');
const {
  ACHIEVEMENT_BY_KEY, settleAchievements, unannounced, markAnnounced,
} = require('./achievements');
const { settleLevels } = require('./levels');
const { dayKey, startOfDay, clockTime } = require('./time');

const MINUTE = 60 * 1000;

async function announce(guild, channelId, payload) {
  if (!channelId) return;
  try {
    const channel = await guild.channels.fetch(channelId);
    await channel.send(payload);
  } catch (error) {
    console.error(`Annonce impossible sur ${guild.name} :`, error.message);
  }
}

// Publie des lignes d'annonce en aussi peu de messages que possible (2 000 caractères au plus par message) :
// au premier démarrage, les succès déjà mérités dans l'historique arrivent d'un coup.
async function announceLines(guild, channelId, lines) {
  let content = '';
  for (const line of lines) {
    if (content && content.length + line.length + 1 > 1900) {
      await announce(guild, channelId, { content, allowedMentions: { parse: [] } });
      content = '';
    }
    content += (content ? '\n' : '') + line;
  }
  if (content) await announce(guild, channelId, { content, allowedMentions: { parse: [] } });
}

// Empreinte de l'activité d'un serveur : succès et niveaux ne sont recalculés que si elle a changé.
const lastActivity = new Map();

function activityKey(db, guildId) {
  const row = db.prepare(`SELECT
      (SELECT COALESCE(MAX(id), 0) FROM transactions WHERE guild_id = :guild) AS tx,
      (SELECT COALESCE(MAX(id), 0) FROM dice_rolls WHERE guild_id = :guild) AS rolls,
      (SELECT COUNT(*) FROM daily_quests WHERE guild_id = :guild AND done = 1) AS quests,
      (SELECT COUNT(*) FROM achievements WHERE guild_id = :guild) AS achievements,
      (SELECT COUNT(*) FROM session_participants p JOIN transcription_sessions s ON s.id = p.session_id
        WHERE s.guild_id = :guild) AS participants`).get({ guild: guildId });
  return Object.values(row).join(':');
}

// Succès et niveaux : vérification si l'activité a changé, puis annonces. L'empreinte retenue est celle d'avant le
// calcul : les récompenses versées et les succès débloqués à l'instant provoquent un dernier calcul à la minute
// suivante (un succès peut en entraîner un autre : fortune faite grâce à une récompense de niveau…).
async function tickProgress(guild, { db, bankId, channelId }) {
  const activity = activityKey(db, guild.id);
  let ups = [];
  if (lastActivity.get(guild.id) !== activity) {
    settleAchievements(db, { guildId: guild.id, bankId });
    ups = settleLevels(db, { guildId: guild.id, bankId });
    lastActivity.set(guild.id, activity);
  }
  const fresh = unannounced(db, guild.id);
  markAnnounced(db, fresh);
  const lines = fresh.flatMap((row) => {
    const achievement = ACHIEVEMENT_BY_KEY.get(row.key);
    return achievement ? [`🏅 <@${row.user_id}> débloque le succès ${achievement.emoji} **${achievement.name}** : ${achievement.description}`] : [];
  });
  for (const up of ups) {
    const levels = up.to - up.from > 1 ? `du niveau ${up.from} au niveau ${up.to}` : `au niveau ${up.to}`;
    lines.push(`⬆️ <@${up.userId}> passe ${levels} et gagne ${up.gain.toLocaleString('fr-FR')} ${currencyEmoji} !`);
  }
  await announceLines(guild, channelId, lines);
}

// Annonce d'une quête accomplie, avec le bonus si c'était la dernière quête du jour du membre.
function questLine({ row, quest, bonus }) {
  const line = `🏅 <@${row.user_id}> a accompli la quête « ${quest.name} » et gagne ${quest.gain} ${currencyEmoji} !`;
  return bonus ? `${line} 🎉 Toutes ses quêtes du jour sont accomplies : bonus de ${bonus} ${currencyEmoji} !` : line;
}

async function tickGuild(client, guild, now) {
  const db = getDatabase();
  const bankId = client.user.id;
  ensureAccount(db, guild.id, bankId, client.user.displayName ?? client.user.username);
  const settings = getSettings(db, guild.id);
  const day = dayKey(now);
  const since = startOfDay(now);

  // Info inutile : une seule fois par jour et par serveur, même si le bot redémarre plusieurs fois.
  if (funFact && settings.announce_channel && settings.last_fun_fact_day !== day) {
    const content = await dailyFunFact(day);
    if (content) {
      setSetting(db, guild.id, 'last_fun_fact_day', day);
      await announce(guild, settings.announce_channel, { content, allowedMentions: { parse: [] } });
    }
  }

  ensureDailyQuests(db, { guildId: guild.id, day, players: listMembers(db, guild.id, bankId) });
  const completed = settleQuests(db, {
    guildId: guild.id, day, since, bankId,
  });
  for (const result of completed) {
    await announce(guild, settings.announce_channel, { content: questLine(result), allowedMentions: { parse: [] } });
  }

  await tickProgress(guild, { db, bankId, channelId: settings.announce_channel });

  // La loterie a lieu une fois par jour, à LOTTERY_TIME ou dès que possible après (bot démarré plus tard).
  if (lotteryTime && clockTime(now) >= lotteryTime && settings.last_lottery_day !== day) {
    setSetting(db, guild.id, 'last_lottery_day', day);
    const result = runLottery(db, { guildId: guild.id, bankId, since });
    if (result) {
      await announce(guild, settings.announce_channel, {
        content: `🎟️ Loterie du jour : <@${result.winnerId}> remporte la cagnotte de ${result.amount} ${currencyEmoji} `
          + `(${result.tickets} ticket${result.tickets > 1 ? 's' : ''} grâce à /heure, ${result.participants} participant${result.participants > 1 ? 's' : ''}) !`,
        allowedMentions: { users: [result.winnerId] },
      });
    }
  }
}

async function tick(client) {
  const now = new Date();
  for (const guild of client.guilds.cache.values()) {
    try {
      await tickGuild(client, guild, now);
    } catch (error) {
      console.error(`Tâche planifiée impossible sur ${guild.name} :`, error.message);
    }
  }
}

function startScheduler(client) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await tick(client);
    } finally {
      running = false;
    }
  };
  void run();
  return setInterval(() => void run(), MINUTE);
}

module.exports = { startScheduler };
