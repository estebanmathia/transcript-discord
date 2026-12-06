const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_SERIES, buildSeries, niceTicks, buildEvolutionSvg,
} = require('../src/economy/chart');

const names = new Map([['a', 'Alice'], ['b', 'Bob <admin>'], ['c', 'Carol']]);

test('courbes cumulées par membre, système et banque ignorés', () => {
  const transactions = [
    { payer_id: null, receiver_id: 'a', amount: 50, created_at: 10 },
    { payer_id: 'a', receiver_id: 'b', amount: 20, created_at: 20 },
    { payer_id: 'bot', receiver_id: 'b', amount: 5, created_at: 30 },
  ];
  const { series, hidden } = buildSeries(transactions, { start: 0, end: 100, names });
  assert.equal(hidden, 0);
  assert.deepEqual(series.map((item) => [item.name, item.final]), [['Alice', 30], ['Bob <admin>', 25]]);
  assert.deepEqual(series[0].points, [{ t: 0, v: 0 }, { t: 10, v: 50 }, { t: 20, v: 30 }, { t: 100, v: 30 }]);
  assert.notEqual(series[0].color, series[1].color);

  const one = buildSeries(transactions, {
    start: 0, end: 100, names, userIds: ['b'],
  });
  assert.deepEqual(one.series.map((item) => item.name), ['Bob <admin>']);
});

test('au plus 8 courbes : les membres les plus actifs, les autres comptés', () => {
  const many = new Map(Array.from({ length: 12 }, (_, i) => [`u${i}`, `Membre ${i}`]));
  const transactions = Array.from({ length: 12 }, (_, i) => Array.from({ length: i + 1 }, (__, n) => ({
    payer_id: null, receiver_id: `u${i}`, amount: 1, created_at: n,
  }))).flat();
  const { series, hidden } = buildSeries(transactions, { start: 0, end: 50, names: many });
  assert.equal(series.length, MAX_SERIES);
  assert.equal(hidden, 4);
  assert.ok(!series.some((item) => ['Membre 0', 'Membre 1', 'Membre 2', 'Membre 3'].includes(item.name)));
});

test('graduations rondes incluant zéro', () => {
  assert.deepEqual(niceTicks(0, 100), [0, 20, 40, 60, 80, 100]);
  assert.deepEqual(niceTicks(-30, 45), [-40, -20, 0, 20, 40, 60]);
  assert.deepEqual(niceTicks(5, 5), [0, 1, 2, 3, 4, 5]);
});

test('SVG : noms échappés, légende et étiquettes directes', () => {
  const { series } = buildSeries([
    { payer_id: 'a', receiver_id: 'b', amount: 20, created_at: 20 },
  ], { start: 0, end: 100, names });
  const svg = buildEvolutionSvg({
    title: 'Évolution', subtitle: 'Test', series, start: 0, end: 100,
  });
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('Bob &lt;admin&gt;'));
  assert.ok(!svg.includes('<admin>'));
  assert.equal((svg.match(/<path /g) || []).length, 2);
});
