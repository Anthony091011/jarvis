// Consultas con internet que no necesitan ninguna clave: tiempo y Wikipedia.
import { numberPieces } from './numbers.js';
import { getWeather } from './weather.js';

const num = (n) => String(Math.round(n) || 0);

export async function weatherReply(city, tomorrow) {
  let w;
  try {
    w = JSON.parse(await getWeather({ city }));
  } catch (err) {
    if (/ubicación/.test(err.message)) return { text: 'No tengo su ubicación. Pregúnteme, por ejemplo, qué tiempo hace en Madrid.' };
    return { text: `${err.message}.` };
  }
  const day = w.dias[tomorrow ? 1 : 0];
  const where = city ? ` en ${w.lugar.split(',')[0]}` : '';
  const [min, max, rain, now] = [day.min_c, day.max_c, day.prob_lluvia_pct ?? 0, w.ahora.temperatura_c].map(num);
  const range = `entre ${min} y ${max} grados, con un ${rain} por ciento de probabilidad de lluvia.`;
  const say = (n) => numberPieces(n);
  const rangeSpeech = ['entre', ...say(min), 'y', ...say(max), 'grados', 'con un', ...say(rain), 'por ciento de probabilidad de lluvia'];
  return tomorrow
    ? { text: `Mañana${where}: ${day.cielo}, ${range}`, speech: ['Mañana', day.cielo, ...rangeSpeech] }
    : {
        text: `Ahora${where} hay ${now} grados y está ${w.ahora.cielo}. Hoy, ${range}`,
        speech: ['Ahora hay', ...say(now), 'grados y está', w.ahora.cielo, 'Hoy', ...rangeSpeech],
      };
}

// Las primeras frases del artículo, sin paréntesis, que suenan mal en voz alta.
export function summarize(extract) {
  let text = extract;
  while (/\([^()]*\)/.test(text)) text = text.replace(/\s*\([^()]*\)/g, '');
  text = text.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
  const sentences = text.match(/.+?[.!?](?=\s+\p{Lu}|$)/gu) ?? [text];
  let out = '';
  for (const s of sentences) {
    if (out && (out + s).length > 300) break;
    out = `${out} ${s.trim()}`.trim();
  }
  return out;
}

export async function wikipedia(topic) {
  const query = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    generator: 'search', gsrsearch: topic, gsrlimit: '1',
    prop: 'extracts|info', inprop: 'url', exintro: '1', explaintext: '1',
  });
  const res = await fetch(`https://es.wikipedia.org/w/api.php?${query}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const page = (await res.json()).query?.pages?.[0];
  if (!page?.extract) return null;
  return { text: summarize(page.extract), sources: [{ url: page.fullurl, title: `Wikipedia: ${page.title}` }] };
}
