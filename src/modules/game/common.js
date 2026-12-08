// Outils des jeux solo en plusieurs coups (blackjack, mines, quitte ou double) : verrou de la mise et règlement.
const { getDatabase } = require('../../economy/db');
const { transfer, setPlaying } = require('../../economy/accounts');
const { unlockAchievement } = require('../../economy/achievements');

// Empêche le joueur de payer ou de lancer un autre jeu jusqu'à la fin de la partie, pour que sa mise reste
// disponible. Renvoie la fonction qui lève le verrou (sans effet après le premier appel).
function holdPlayer(interaction) {
  const { guildId } = interaction;
  const userId = interaction.user.id;
  setPlaying(guildId, userId, true);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    setPlaying(guildId, userId, false);
  };
}

// Une partie = une transaction avec le gain net : le joueur paie s'il perd, sinon il reçoit (0 compris).
// La mise est engagée depuis le début de la partie : elle est due même si une amende a vidé le compte entre-temps.
function settleSolo(interaction, kind, net) {
  return transfer(getDatabase(), {
    guildId: interaction.guildId,
    payerId: net < 0 ? interaction.user.id : null,
    receiverId: net < 0 ? null : interaction.user.id,
    channelId: interaction.channelId,
    kind,
    amount: Math.abs(net),
    allowDebt: net < 0,
  });
}

// Succès d'événement obtenu pendant la partie (×50 aux mines, blackjack d'entrée…) : annoncé par la tâche minute.
// Une erreur de base ne doit pas gâcher la partie : elle est seulement journalisée.
function achieve(interaction, key) {
  try {
    unlockAchievement(getDatabase(), { guildId: interaction.guildId, userId: interaction.user.id, key });
  } catch (error) {
    console.error(`Succès ${key} impossible à enregistrer :`, error.message);
  }
}

// « ×1,35 »
const formatMultiplier = (value) => `×${value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;

module.exports = {
  holdPlayer, settleSolo, achieve, formatMultiplier, plural,
};
