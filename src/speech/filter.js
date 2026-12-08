// Nettoyage du texte produit par Whisper : phrases parasites apprises sur des sous-titres de vidéos (Whisper les
// « entend » dans les bruits et les silences), boucles de répétition et remerciements isolés sur un bruit très court.

const HALLUCINATIONS = [
  /sous-titr\p{L}*\s+(?:réalisés?\s+)?(?:par\s+)?(?:la\s+communauté\s+d['’]\s*)?amara\.org/giu,
  /sous-titrage\s+st['’]?\s*\d+/giu,
  /sous-titrage\s+(?:fr\s+)?(?:société\s+)?radio[\s-]canada/giu,
  /merci\s+d['’]avoir\s+regardé(?:\s+cette\s+vidéo)?\s*[.!…]*/giu,
  /n['’]oubliez\s+pas\s+de\s+vous\s+abonner[^.!?…]*[.!?…]*/giu,
  /abonnez[\s-]vous\s+à\s+(?:la|ma|notre)\s+chaîne[^.!?…]*[.!?…]*/giu,
];

// Remerciement seul sur un extrait plus court que SHORT_SECONDS : presque toujours un bruit mal interprété.
const SHORT_SECONDS = 1.5;
const SHORT_ONLY = /^(?:merci(?:\s+beaucoup)?|au\s+revoir)[\s.!…]*$/iu;

const MAX_GROUP = 6;
const normalize = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// Ramène à une seule occurrence un groupe de 1 à 6 mots répété en boucle. Il faut au moins 4 répétitions,
// et 8 pour un mot seul, pour ne pas toucher aux « non, non, non » d'une vraie conversation.
function collapseRepeats(text) {
  const words = text.split(/\s+/).filter(Boolean);
  const out = [];
  let i = 0;
  while (i < words.length) {
    let skipped = false;
    for (let size = 1; size <= MAX_GROUP && !skipped; size++) {
      const needed = Math.max(4, Math.ceil(8 / size));
      if (i + size * needed > words.length) break;
      const key = (start) => words.slice(start, start + size).map(normalize).join(' ');
      const first = key(i);
      if (!first.trim()) continue;
      let count = 1;
      while (i + (count + 1) * size <= words.length && key(i + count * size) === first) count++;
      if (count >= needed) {
        out.push(...words.slice(i, i + size));
        i += count * size;
        skipped = true;
      }
    }
    if (!skipped) {
      out.push(words[i]);
      i++;
    }
  }
  return out.join(' ');
}

// Texte nettoyé, ou '' s'il ne reste rien de crédible. `seconds` : durée de l'extrait audio.
function cleanTranscript(text, seconds = Infinity) {
  let cleaned = String(text ?? '');
  for (const pattern of HALLUCINATIONS) cleaned = cleaned.replace(pattern, ' ');
  cleaned = collapseRepeats(cleaned).trim();
  if (!/[\p{L}\p{N}]/u.test(cleaned)) return '';
  if (seconds < SHORT_SECONDS && SHORT_ONLY.test(cleaned)) return '';
  return cleaned;
}

module.exports = { cleanTranscript, collapseRepeats };
