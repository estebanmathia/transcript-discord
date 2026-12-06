// Réglages propres à chaque serveur : salons d'annonces, d'idées et de bugs, rôle « jeux ».

const FIELDS = ['announce_channel', 'ideas_channel', 'bugs_channel', 'games_role', 'last_lottery_day'];

function getSettings(db, guildId) {
  const row = db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?').get(guildId);
  return {
    guild_id: guildId,
    announce_channel: row?.announce_channel ?? null,
    ideas_channel: row?.ideas_channel ?? null,
    bugs_channel: row?.bugs_channel ?? null,
    games_role: row?.games_role ?? null,
    last_lottery_day: row?.last_lottery_day ?? null,
  };
}

function setSetting(db, guildId, field, value) {
  if (!FIELDS.includes(field)) throw new Error(`Réglage inconnu : ${field}`);
  db.prepare('INSERT OR IGNORE INTO guild_settings (guild_id) VALUES (?)').run(guildId);
  db.prepare(`UPDATE guild_settings SET ${field} = ? WHERE guild_id = ?`).run(value ?? null, guildId);
}

module.exports = { getSettings, setSetting };
