// Journaux horodatés : le bot tourne souvent plusieurs jours, chaque ligne commence donc par la date et l'heure.
// Chargé en tout premier par index.js.
for (const level of ['log', 'info', 'warn', 'error']) {
  const original = console[level].bind(console);
  console[level] = (...args) => original(`[${new Date().toLocaleString('fr-FR')}]`, ...args);
}
