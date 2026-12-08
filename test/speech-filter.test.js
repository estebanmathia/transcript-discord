const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanTranscript, collapseRepeats } = require('../src/speech/filter');

test('les phrases parasites de Whisper sont retirées', () => {
  assert.equal(cleanTranscript(' Sous-titrage ST\' 501'), '');
  assert.equal(cleanTranscript('Sous-titres réalisés par la communauté d\'Amara.org'), '');
  assert.equal(cleanTranscript('Sous-titrage Société Radio-Canada'), '');
  assert.equal(cleanTranscript('Merci d’avoir regardé cette vidéo !'), '');
  assert.equal(cleanTranscript('On entre dans la crypte. Sous-titrage ST\' 501'), 'On entre dans la crypte.');
  assert.equal(cleanTranscript('N\'oubliez pas de vous abonner à la chaîne.'), '');
});

test('le texte ordinaire est conservé', () => {
  assert.equal(cleanTranscript('  Je lance une boule de feu sur le baron.  '), 'Je lance une boule de feu sur le baron.');
  assert.equal(cleanTranscript('Non, non, non, pas ça !'), 'Non, non, non, pas ça !');
  assert.equal(cleanTranscript('Merci pour le soin, ça me sauve.'), 'Merci pour le soin, ça me sauve.');
});

test('un texte sans lettre ni chiffre est vide', () => {
  assert.equal(cleanTranscript(' ... '), '');
  assert.equal(cleanTranscript('♪ ♪'), '');
  assert.equal(cleanTranscript(undefined), '');
});

test('« Merci. » isolé n’est retiré que sur un extrait très court', () => {
  assert.equal(cleanTranscript('Merci.', 0.8), '');
  assert.equal(cleanTranscript('Merci beaucoup !', 1.2), '');
  assert.equal(cleanTranscript('Merci.', 3), 'Merci.');
  assert.equal(cleanTranscript('Merci.'), 'Merci.');
});

test('les boucles de répétition sont ramenées à une occurrence', () => {
  assert.equal(collapseRepeats('Il avance. Et puis et puis et puis et puis et puis on voit'), 'Il avance. Et puis on voit');
  assert.equal(collapseRepeats(Array(12).fill('non').join(' ')), 'non');
  // Un mot répété moins de 8 fois, ou un groupe moins de 4 fois, reste tel quel.
  assert.equal(collapseRepeats('non non non non non'), 'non non non non non');
  assert.equal(collapseRepeats('à droite, à droite, à droite !'), 'à droite, à droite, à droite !');
  // La ponctuation et la casse ne comptent pas pour reconnaître la boucle.
  assert.equal(collapseRepeats('Je sais. Je sais. je sais, Je sais. Je sais.'), 'Je sais.');
});
