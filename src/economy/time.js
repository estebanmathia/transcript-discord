// Repères de temps en heure locale de la machine : début du jour, de l'heure, clé « AAAA-MM-JJ ».

const DAY = 24 * 60 * 60 * 1000;

function startOfDay(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function startOfHour(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()).getTime();
}

const pad = (value) => String(value).padStart(2, '0');

function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// « HH:MM » de l'instant donné, pour comparer avec l'heure de la loterie.
function clockTime(date = new Date()) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const isFriday13 = (date = new Date()) => date.getDate() === 13 && date.getDay() === 5;
const isDecember = (date = new Date()) => date.getMonth() === 11;

// Périodes proposées par /graphique et /des : début en millisecondes (null = depuis le début).
const PERIODS = {
  jour: { name: 'aujourd’hui', start: () => startOfDay() },
  semaine: { name: '7 derniers jours', start: () => Date.now() - 7 * DAY },
  mois: { name: '30 derniers jours', start: () => Date.now() - 30 * DAY },
  tout: { name: 'depuis le début', start: () => null },
};

module.exports = {
  DAY, PERIODS, startOfDay, startOfHour, dayKey, clockTime, isFriday13, isDecember,
};
