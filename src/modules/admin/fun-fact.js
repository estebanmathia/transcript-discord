// Fun fact publié une fois par jour dans le salon d'annonces (voir economy/scheduler.js) : fait inutile en anglais (uselessfacts),
// traduit en français par Google Translate. Seule fonction du bot qui contacte des services externes ;
// elle n'envoie aucune donnée des membres. `fetchImpl` est injectable pour les tests.

const FACT_URL = 'https://uselessfacts.jsph.pl/api/v2/facts/today?language=en';
const TRANSLATE_URL = 'https://translate.googleapis.com/translate_a/single';
const TIMEOUT = 10000;

async function getJson(fetchImpl, url) {
  const response = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function fetchFact(fetchImpl = fetch) {
  const body = await getJson(fetchImpl, FACT_URL);
  if (typeof body?.text !== 'string' || !body.text.trim()) throw new Error('réponse sans texte');
  return { text: body.text.trim(), source: body.source_url || body.source || null };
}

// Réponse : [[["Bonjour le monde. ","Hello world. ",…],["Comment vas-tu ?",…]], …] ; on recolle les segments.
async function translateToFrench(text, fetchImpl = fetch) {
  const params = new URLSearchParams({
    client: 'gtx', sl: 'en', tl: 'fr', dt: 't', q: text,
  });
  const body = await getJson(fetchImpl, `${TRANSLATE_URL}?${params}`);
  const translated = Array.isArray(body?.[0]) ? body[0].map((segment) => segment?.[0] ?? '').join('').trim() : '';
  if (!translated) throw new Error('traduction vide');
  return translated;
}

// Message prêt à publier, ou null si le fait du jour est indisponible. La traduction est facultative.
async function funFactMessage(fetchImpl = fetch) {
  let fact;
  try {
    fact = await fetchFact(fetchImpl);
  } catch (error) {
    console.warn('Fun fact indisponible :', error.message);
    return null;
  }
  let text = fact.text;
  try {
    text = await translateToFrench(fact.text, fetchImpl);
  } catch (error) {
    console.warn('Traduction du fun fact impossible, publication en anglais :', error.message);
  }
  return `Info inutile du jour : ${text}${fact.source ? `\nSource : <${fact.source}>` : ''}`;
}

// Info du jour mise en cache : récupérée une seule fois par jour pour tous les serveurs.
// Si elle est indisponible, nouvel essai au plus une fois par heure (pas d'appel à chaque minute).
const RETRY_AFTER = 60 * 60 * 1000;
let cache = { day: null, content: null, at: 0 };

async function dailyFunFact(day, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (cache.day === day && (cache.content || now - cache.at < RETRY_AFTER)) return cache.content;
  const content = await funFactMessage(fetchImpl);
  cache = { day, content, at: now };
  return content;
}

module.exports = {
  fetchFact, translateToFrench, funFactMessage, dailyFunFact,
};
