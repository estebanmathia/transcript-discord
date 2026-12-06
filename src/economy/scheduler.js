// Tâche lancée chaque minute (et dès le démarrage) : info inutile du jour, quêtes du jour (tirage et validation)
// et loterie quotidienne, annoncées dans le salon d'annonces de chaque serveur qui en a configuré un.
const { lotteryTime, currencyEmoji, funFact } = require('../config');
const { dailyFunFact } = require('../modules/admin/fun-fact');
const { getDatabase } = require('./db');
const { ensureAccount, listMembers } = require('./accounts');
const { getSettings, setSetting } = require('./settings');
const { ensureDailyQuests, settleQuests } = require('./quests');
const { runLottery } = require('./lottery');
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
  for (const { row, quest } of completed) {
    await announce(guild, settings.announce_channel, {
      content: `🏅 <@${row.user_id}> a accompli la quête « ${quest.name} » et gagne ${quest.gain} ${currencyEmoji} !`,
      allowedMentions: { parse: [] },
    });
  }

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
