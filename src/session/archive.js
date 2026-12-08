// Séances de transcription enregistrées en base : rattachent chaque fichier à son serveur et à son salon textuel,
// pour le récapitulatif, la recherche et la reprise des séances interrompues par un arrêt brutal du bot.

function recordStart(db, {
  guildId, voiceChannelName, textChannelId, file, startedAt = Date.now(),
}) {
  const { lastInsertRowid } = db.prepare(`INSERT INTO transcription_sessions
    (guild_id, voice_channel_name, text_channel_id, file, started_at) VALUES (?, ?, ?, ?, ?)`)
    .run(guildId, voiceChannelName, textChannelId, file, startedAt);
  return Number(lastInsertRowid);
}

function recordEnd(db, id, endedAt = Date.now()) {
  db.prepare('UPDATE transcription_sessions SET ended_at = ? WHERE id = ? AND ended_at IS NULL').run(endedAt, id);
}

function saveSummary(db, id, summary) {
  db.prepare('UPDATE transcription_sessions SET summary = ? WHERE id = ?').run(JSON.stringify(summary), id);
}

const parseSummary = (row) => (row?.summary ? JSON.parse(row.summary) : null);

function getSession(db, id) {
  return db.prepare('SELECT * FROM transcription_sessions WHERE id = ?').get(id) ?? null;
}

// Séances d'un serveur, de la plus récente à la plus ancienne ; `ended` : seulement les séances terminées.
function guildSessions(db, guildId, { ended = false, limit = -1 } = {}) {
  return db.prepare(`SELECT * FROM transcription_sessions WHERE guild_id = ?${ended ? ' AND ended_at IS NOT NULL' : ''}
    ORDER BY started_at DESC, id DESC LIMIT ?`).all(guildId, limit);
}

// Membres qui ont parlé ou lancé les dés pendant la séance (niveaux et succès « Rôliste »).
function recordParticipants(db, sessionId, userIds) {
  const insert = db.prepare('INSERT OR IGNORE INTO session_participants (session_id, user_id) VALUES (?, ?)');
  for (const userId of userIds) insert.run(sessionId, userId);
}

// Séances jamais terminées : le bot s'est arrêté pendant la transcription.
function unfinishedSessions(db) {
  return db.prepare('SELECT * FROM transcription_sessions WHERE ended_at IS NULL ORDER BY started_at').all();
}

module.exports = {
  recordStart, recordEnd, recordParticipants, saveSummary, parseSummary, getSession, guildSessions, unfinishedSessions,
};
