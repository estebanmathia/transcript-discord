// Graphique d'évolution des gains (/graphique) : une courbe en escalier par membre, en SVG converti en PNG.
// Même thème sombre que le graphique des dés ; au plus 8 courbes (palette catégorielle validée pour fond sombre).
const {
  escapeXml, truncate, COLORS, FONT,
} = require('../dice/chart');

const SERIES_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const MAX_SERIES = SERIES_COLORS.length;
const WIDTH = 1000;
const PAD = 32;
const PLOT_HEIGHT = 380;
const AXIS_LEFT = 96;
const LEGEND_ROW = 26;

const round = (value) => Math.round(value * 10) / 10;

// Courbes cumulées par membre depuis `start` : chaque transaction ajoute (reçu) ou retire (payé) son montant.
// Garde les `max` membres les plus actifs ; couleur attribuée dans l'ordre de première apparition.
function buildSeries(transactions, {
  start, end, names, userIds = null, max = MAX_SERIES,
}) {
  const activity = new Map();
  for (const tx of transactions) {
    for (const [id, sign] of [[tx.payer_id, -1], [tx.receiver_id, 1]]) {
      if (!id || !names.has(id) || (userIds && !userIds.includes(id))) continue;
      let entry = activity.get(id);
      if (!entry) {
        entry = { id, count: 0, points: [{ t: start, v: 0 }], total: 0 };
        activity.set(id, entry);
      }
      entry.count++;
      entry.total += sign * tx.amount;
      entry.points.push({ t: tx.created_at, v: entry.total });
    }
  }
  const all = [...activity.values()];
  const kept = new Set([...all].sort((a, b) => b.count - a.count).slice(0, max).map((entry) => entry.id));
  const series = all.filter((entry) => kept.has(entry.id)).map((entry, i) => ({
    name: names.get(entry.id) || 'Inconnu',
    color: SERIES_COLORS[i],
    points: [...entry.points, { t: end, v: entry.total }],
    final: entry.total,
  }));
  return { series, hidden: all.length - series.length };
}

// Graduations « rondes » (1, 2, 5 × 10ⁿ) couvrant [min, max], zéro inclus.
function niceTicks(min, max, count = 5) {
  const low = Math.min(min, 0);
  const high = Math.max(max, 0);
  const span = high - low || 1;
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((candidate) => candidate >= raw);
  const ticks = [];
  for (let value = Math.floor(low / step) * step; value <= Math.ceil(high / step) * step + step / 2; value += step) {
    ticks.push(Math.round(value));
  }
  return ticks;
}

function timeFormatter(start, end) {
  const span = end - start;
  if (span <= 2 * 24 * 3600 * 1000) {
    return (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  if (span <= 365 * 24 * 3600 * 1000) {
    return (t) => new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  }
  return (t) => new Date(t).toLocaleDateString('fr-FR', { month: '2-digit', year: 'numeric' });
}

// Graduations du temps : 5 repères réguliers sur deux jours ou moins, sinon des minuits espacés
// d'un nombre entier de jours (pour que chaque date affichée tombe sur un repère).
function timeTicks(start, end) {
  const day = 24 * 3600 * 1000;
  if (end - start <= 2 * day) return [0, 1, 2, 3, 4].map((i) => start + ((end - start) * i) / 4);
  const step = Math.max(1, Math.ceil((end - start) / day / 6));
  const first = new Date(start);
  const ticks = [];
  for (let date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 1); date.getTime() <= end;
    date.setDate(date.getDate() + step)) {
    ticks.push(date.getTime());
  }
  return ticks;
}

const formatNumber = (value) => value.toLocaleString('fr-FR').replace(/\s/g, ' ');

// Légende : pastille de couleur + nom (texte dans l'encre du texte), sur une ou plusieurs lignes.
function legend(series, top) {
  const parts = [];
  let x = PAD;
  let y = top;
  for (const item of series) {
    const name = escapeXml(truncate(item.name, 18));
    const width = 28 + Array.from(truncate(item.name, 18)).length * 8.5 + 24;
    if (x + width > WIDTH - PAD) {
      x = PAD;
      y += LEGEND_ROW;
    }
    parts.push(
      `<rect x="${x}" y="${y - 10}" width="16" height="4" rx="2" fill="${item.color}"/>`,
      `<text x="${x + 24}" y="${y - 3}" font-size="14" fill="${COLORS.secondary}">${name}</text>`,
    );
    x += width;
  }
  return { parts, bottom: y };
}

// Étiquettes directes en bout de courbe (≤ 4 courbes), écartées pour ne pas se chevaucher.
function endLabels(series, yFor, right, plotTop, plotBottom) {
  const labels = series.map((item) => ({ item, y: yFor(item.final) + 5 })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 18);
  const overflow = labels.length ? labels.at(-1).y - plotBottom : 0;
  if (overflow > 0) labels.forEach((label) => { label.y = Math.max(plotTop, label.y - overflow); });
  return labels.map(({ item, y }) => `<text x="${right + 12}" y="${round(y)}" font-size="13" fill="${COLORS.text}">`
    + `${escapeXml(truncate(item.name, 14))} · ${formatNumber(item.final)}</text>`);
}

// Axe vertical : lignes de grille (zéro plus marqué) et valeurs.
function valueAxis(ticks, { yFor, plotLeft, plotRight }) {
  return ticks.flatMap((tick) => {
    const y = yFor(tick);
    const stroke = tick === 0 ? `stroke="${COLORS.muted}" stroke-width="1.5"` : `stroke="${COLORS.grid}" stroke-width="1"`;
    return [
      `<line x1="${plotLeft}" y1="${y}" x2="${plotRight}" y2="${y}" ${stroke}/>`,
      `<text x="${plotLeft - 12}" y="${y + 5}" font-size="13" text-anchor="end" fill="${COLORS.muted}">${formatNumber(tick)}</text>`,
    ];
  });
}

// Axe horizontal : dates ou heures, alignées à gauche ou à droite près des bords.
function timeAxis(start, end, {
  xFor, plotLeft, plotRight, plotBottom,
}) {
  const formatTime = timeFormatter(start, end);
  return timeTicks(start, end).map((t) => {
    const x = xFor(t);
    let anchor = 'middle';
    if (x - plotLeft < 30) anchor = 'start';
    else if (plotRight - x < 30) anchor = 'end';
    return `<text x="${x}" y="${plotBottom + 26}" font-size="13" text-anchor="${anchor}" fill="${COLORS.muted}">${escapeXml(formatTime(t))}</text>`;
  });
}

// Courbe en escalier (le cumul reste constant jusqu'à la transaction suivante) et point final.
function seriesMarks(item, { xFor, yFor }) {
  const path = item.points.map((point, i) => (i ? `H${xFor(point.t)}V${yFor(point.v)}` : `M${xFor(point.t)},${yFor(point.v)}`)).join('');
  const last = item.points.at(-1);
  return [
    `<path d="${path}" fill="none" stroke="${item.color}" stroke-width="2" stroke-linejoin="round"/>`,
    `<circle cx="${xFor(last.t)}" cy="${yFor(last.v)}" r="4" fill="${item.color}" stroke="${COLORS.surface}" stroke-width="2"/>`,
  ];
}

const plural = (count, word) => `${word}${count > 1 ? 's' : ''}`;

function buildEvolutionSvg({
  title, subtitle, series, hidden = 0, start, end,
}) {
  const directLabels = series.length <= 4;
  const plotLeft = PAD + AXIS_LEFT;
  const plotRight = WIDTH - PAD - (directLabels ? 170 : 0);
  const { parts: legendParts, bottom } = series.length > 1 ? legend(series, 118) : { parts: [], bottom: 94 };
  const plotTop = bottom + 30;
  const plotBottom = plotTop + PLOT_HEIGHT;
  const height = plotBottom + 48 + (hidden ? 26 : 0) + PAD / 2;

  const values = series.flatMap((item) => item.points.map((point) => point.v));
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const yMin = ticks[0];
  const yMax = ticks.at(-1);
  const geometry = {
    plotLeft,
    plotRight,
    plotBottom,
    yFor: (value) => round(plotBottom - ((value - yMin) / (yMax - yMin || 1)) * (plotBottom - plotTop)),
    xFor: (t) => round(plotLeft + ((t - start) / (end - start || 1)) * (plotRight - plotLeft)),
  };

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="${FONT}">`,
    `<rect width="${WIDTH}" height="${height}" fill="${COLORS.surface}"/>`,
    `<text x="${PAD}" y="52" font-size="26" font-weight="600" fill="${COLORS.text}">${escapeXml(title)}</text>`,
    `<text x="${PAD}" y="82" font-size="15" fill="${COLORS.secondary}">${escapeXml(subtitle)}</text>`,
    ...legendParts,
    ...valueAxis(ticks, geometry),
    ...timeAxis(start, end, geometry),
    ...series.flatMap((item) => seriesMarks(item, geometry)),
  ];
  if (directLabels) parts.push(...endLabels(series, geometry.yFor, plotRight, plotTop, plotBottom));
  if (hidden) {
    parts.push(`<text x="${PAD}" y="${plotBottom + 56}" font-size="13" fill="${COLORS.muted}">+ ${hidden} ${plural(hidden, 'autre')} `
      + `${plural(hidden, 'membre')} non ${plural(hidden, 'affiché')} (les plus actifs sont montrés)</text>`);
  }
  parts.push('</svg>');
  return parts.join('\n');
}

async function renderEvolutionChart(options) {
  const sharp = require('sharp');
  return sharp(Buffer.from(buildEvolutionSvg(options)), { density: 144 }).png().toBuffer();
}

module.exports = {
  MAX_SERIES, buildSeries, niceTicks, buildEvolutionSvg, renderEvolutionChart,
};
