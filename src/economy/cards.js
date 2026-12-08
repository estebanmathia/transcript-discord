// Cartes à jouer : paquet, blackjack et quitte ou double, sans Discord.
// `random()` est injectable pour les tests (Math.random par défaut).
const { RULES } = require('./kinds');
const { randomInt } = require('./games');

const SUITS = ['♠', '♥', '♦', '♣'];
const RANK_NAMES = { 1: 'A', 11: 'V', 12: 'D', 13: 'R' }; // as, valet, dame, roi
const HIDDEN = '🂠';

// Paquet de 52 cartes mélangé : { rank: 1 (as) à 13 (roi), suit }.
function newDeck(random = Math.random) {
  const deck = SUITS.flatMap((suit) => Array.from({ length: 13 }, (_, i) => ({ rank: i + 1, suit })));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(0, i, random);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// Une carte tirée d'un paquet neuf (quitte ou double).
const drawCard = (random = Math.random) => ({ rank: randomInt(1, 13, random), suit: SUITS[randomInt(0, SUITS.length - 1, random)] });

const formatCard = (card) => `${RANK_NAMES[card.rank] ?? card.rank}${card.suit}`;
const formatHand = (cards) => cards.map(formatCard).join(' ');

// Valeur d'une main de blackjack : figures à 10, un as vaut 11 tant que la main ne dépasse pas 21
// (la main est alors « souple »), sinon 1.
function handValue(cards) {
  let total = 0;
  let aces = 0;
  for (const { rank } of cards) {
    if (rank === 1) aces++;
    total += Math.min(rank, 10);
  }
  const soft = aces > 0 && total + 10 <= 21;
  return { total: soft ? total + 10 : total, soft };
}

const isBlackjack = (cards) => cards.length === 2 && handValue(cards).total === 21;

// Le croupier tire jusqu'à atteindre 17 et reste sur 17, même souple. Complète la main en piochant dans `deck`.
function dealerPlay(hand, deck) {
  while (handValue(hand).total < 17) hand.push(deck.pop());
  return hand;
}

// Résultat pour le joueur : 'blackjack', 'win', 'push' (égalité) ou 'lose'.
function blackjackOutcome(player, dealer) {
  const playerNatural = isBlackjack(player);
  const dealerNatural = isBlackjack(dealer);
  if (playerNatural && dealerNatural) return 'push';
  if (playerNatural) return 'blackjack';
  if (dealerNatural) return 'lose';
  const mine = handValue(player).total;
  const theirs = handValue(dealer).total;
  if (mine > 21) return 'lose';
  if (theirs > 21 || mine > theirs) return 'win';
  return mine === theirs ? 'push' : 'lose';
}

// Gain net du joueur : un blackjack rapporte 1,5 fois la mise (arrondi à l'inférieur).
function blackjackNet(outcome, stake) {
  if (outcome === 'blackjack') return Math.floor(stake * 1.5);
  if (outcome === 'win') return stake;
  if (outcome === 'lose') return -stake;
  return 0;
}

// Quitte ou double : multiplicateur d'un pari « haut » ou « bas » sur la carte suivante. Un rang égal annule
// le pari, donc sur les 12 autres rangs, `winning` font gagner. null si le pari ne peut pas gagner.
function hiloStep(rank, direction, edge = RULES.hilo.edge) {
  const winning = direction === 'haut' ? 13 - rank : rank - 1;
  if (winning <= 0) return null;
  return ((1 - edge) * 12) / winning;
}

// 'gagné', 'perdu' ou 'égalité' (même rang : on continue sans rien changer).
function hiloOutcome(rank, next, direction) {
  if (next === rank) return 'égalité';
  return (direction === 'haut') === (next > rank) ? 'gagné' : 'perdu';
}

module.exports = {
  SUITS,
  HIDDEN,
  newDeck,
  drawCard,
  formatCard,
  formatHand,
  handValue,
  isBlackjack,
  dealerPlay,
  blackjackOutcome,
  blackjackNet,
  hiloStep,
  hiloOutcome,
};
