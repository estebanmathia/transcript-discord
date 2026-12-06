// Liste des modules de commandes slash, dans l'ordre d'affichage de /aide.
// admin, battle, classement, custom, gain, game, graph, help, info et quetes viennent de La Direction v2.
const transcription = require('./transcription');
const dice = require('./dice');
const gain = require('./gain');
const game = require('./game');
const battle = require('./battle');
const classement = require('./classement');
const info = require('./info');
const quetes = require('./quetes');
const custom = require('./custom');
const graph = require('./graph');
const admin = require('./admin');
const { createHelpModule } = require('./help');

const others = [transcription, dice, gain, game, battle, classement, info, quetes, custom, graph, admin];
const choices = [...others, { name: 'aide', title: 'Aide' }].map((module) => ({ name: module.title, value: module.name }));
const modules = [...others, createHelpModule(() => modules, choices)];

module.exports = { modules };
