// Modo sin internet: órdenes sencillas que se resuelven en el propio teléfono.
import { buildAction } from './actions.js';
import { NUMBER_PIECES, numberPieces, small } from './numbers.js';
import { SKIES } from './weather.js';

// Sin acentos ni mayúsculas, con la misma longitud que el original
// para poder recortar el texto tal como se dijo.
const plain = (s) => Array.from(s, (c) => c.normalize('NFD')[0].toLowerCase()).join('');

// Frases fijas: van grabadas en la app (ver voice-pack/) y suenan sin internet ni claves.
export const SAY = {
  help: 'Puedo decirle la hora y la fecha, hacer cálculos, guardar y consultar recuerdos, preparar llamadas y mensajes, y lanzar sus atajos.',
  helpOnline: 'Con internet, además, le digo el tiempo, consulto la Wikipedia, y le busco rutas y música.',
  unknown: 'Sin internet no puedo responder a eso.',
  search: 'Eso no lo sé, pero puedo buscarlo. Toque el botón.',
  noted: 'Anotado, lo recordaré.',
  pending: 'Lo he guardado como pendiente, pero no puedo avisarle sin el atajo de recordatorios.',
  many: 'Hay varios recuerdos así. Sea más concreto o bórrelo en Ajustes.',
  noMemory: 'No tengo ningún recuerdo de eso.',
  forgotten: 'Olvidado.',
  empty: 'No tengo nada guardado.',
  noPhone: 'No tengo ese teléfono. Pídame que lo recuerde y lo guardaré.',
  call: 'Llamada preparada. Toque el botón.',
  message: 'Mensaje preparado. Toque el botón para revisarlo.',
  shortcut: 'Atajo preparado. Toque el botón.',
  route: 'Ruta preparada. Toque el botón.',
  music: 'Música preparada. Toque el botón.',
  needNet: 'Para eso necesito internet.',
  hello: 'A su servicio, señor.',
  fine: 'Todos los sistemas funcionan con normalidad, señor.',
  who: 'Soy Carlos, su asistente personal.',
  thanks: 'Un placer, señor.',
  heads: 'Cara.',
  tails: 'Cruz.',
};

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const PERIODS = ['de la madrugada', 'de la mañana', 'de la tarde', 'de la noche'];
const hourText = (h) => (h === 1 ? 'Es la una' : `Son las ${small(h)}`);
const minuteText = (m) => (m ? `y ${small(m)}` : 'en punto');
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// La hora y la fecha se componen con trozos, para no guardar una frase por cada minuto.
export const voicePackPhrases = () => [
  ...Object.values(SAY),
  ...range(1, 12).map(hourText),
  ...range(0, 59).map(minuteText),
  ...PERIODS,
  ...DAYS.map((d) => `Hoy es ${d}`),
  ...range(1, 31).map((d) => `${small(d)} de`),
  ...MONTHS,
  ...NUMBER_PIECES,
  ...SKIES,
  'Son', 'Ha salido un', 'Ahora hay', 'grados y está', 'Hoy', 'Mañana', 'entre', 'y', 'grados', 'con un',
  'por ciento de probabilidad de lluvia',
];

function timeReply(now) {
  const h = now.getHours();
  const speech = [
    hourText(h % 12 || 12),
    minuteText(now.getMinutes()),
    PERIODS[h < 6 ? 0 : h < 12 ? 1 : h < 20 ? 2 : 3],
  ];
  const digits = `${h % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`;
  return { text: `${h % 12 === 1 ? 'Es la' : 'Son las'} ${digits} ${speech[2]}.`, speech, brief: speech.slice(0, 2) };
}

function dateReply(now) {
  const speech = [`Hoy es ${DAYS[now.getDay()]}`, `${small(now.getDate())} de`, MONTHS[now.getMonth()]];
  return { text: `${speech[0]}, ${now.getDate()} de ${speech[2]}.`, speech };
}

const STOP = new Set('a al con cual cuales cuando de del dime donde el ella en es esta fue la las lo los me mi mis no numero para por que quien recuerdas sabes se ser sobre su sus telefono tengo tiene un una y'.split(' '));
const words = (s) => plain(s).match(/[\p{L}\d]+/gu)?.filter((w) => !STOP.has(w)) ?? [];

// Recuerdos que contienen todas las palabras importantes de la pregunta.
function findMemories(query, memories) {
  const wanted = words(query);
  if (!wanted.length) return [];
  return memories.filter((m) => {
    const has = new Set(words(m.fact));
    return wanted.every((w) => has.has(w));
  });
}

const PHONE = /\+?\d[\d\s-]{4,}\d/;
function findPhone(who, memories) {
  const direct = who.match(PHONE);
  if (direct) return direct[0];
  return findMemories(who, memories).map((m) => m.fact.match(PHONE)?.[0]).find(Boolean);
}

const number = (s) => Number(s.replace(',', '.'));
const say = (n) => (Number.isFinite(n) ? String(Number(n.toPrecision(12))).replace('.', ',') : null);

// Operaciones de izquierda a derecha con prioridad para × y ÷. Devuelve null si no es un cálculo.
export function calculate(text) {
  const s = plain(text).replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1');
  const pct = s.match(/(\d+(?:[.,]\d+)?)\s*(?:%|por ciento)\s*de\s*(\d+(?:[.,]\d+)?)/);
  if (pct) return say((number(pct[1]) * number(pct[2])) / 100);
  const N = '-?\\d+(?:[.,]\\d+)?';
  const OP = 'multiplicado por|dividido por|dividido entre|dividido|por|entre|mas|menos|[x*×/÷+-]';
  const expr = s.match(new RegExp(`${N}(?:\\s*(?:${OP})\\s*${N})+`));
  if (!expr) return null;
  const [first, ...rest] = [...expr[0].matchAll(new RegExp(`(?:^(${N}))|(?:\\s*(${OP})\\s*(${N}))`, 'g'))];
  const terms = [number(first[1])];
  for (const [, , op, value] of rest) {
    const n = number(value);
    if (/^divid|^entre|[/÷]/.test(op)) terms.push(terms.pop() / n);
    else if (/por|[x*×]/.test(op)) terms.push(terms.pop() * n);
    else terms.push(op === 'menos' || op === '-' ? -n : n);
  }
  return say(terms.reduce((a, b) => a + b, 0)) ?? 'infinito';
}

function contact(kind, who, body, memories) {
  const target = findPhone(who, memories);
  if (!target) return { text: SAY.noPhone };
  // WhatsApp exige el prefijo del país; sin él se prepara un SMS.
  if (kind === 'whatsapp' && !target.startsWith('+')) kind = 'sms';
  return {
    text: kind === 'call' ? SAY.call : SAY.message,
    actions: [buildAction({ kind, target, text: body })],
  };
}

/**
 * Responde a `input` sin Claude. `memories` es el almacén de recuerdos.
 * Con `online`, puede devolver `lookup`: una consulta pendiente que resuelve quien llama.
 * `speech` son los trozos de voz equivalentes a `text`.
 */
export function answerOffline(input, { memories, shortcuts = [], online = false, now = new Date(), random = Math.random }) {
  const original = input.trim().replace(/^[¿¡\s]+|[?!.\s]+$/g, '');
  const p = plain(original);
  const all = memories.all();
  const tail = (m) => original.slice(p.length - m.at(-1).length).trim();
  const run = (s, text) => ({
    text: SAY.shortcut,
    actions: [buildAction({ kind: 'shortcut', target: s.name, text }, shortcuts)],
  });
  let m;

  if ((m = p.match(/^(?:recuerda|apunta|anota|guarda)(?: que)? (.+)$/))) {
    memories.add(tail(m));
    return { text: SAY.noted };
  }
  if ((m = p.match(/^recuerdame (?:que )?(.+)$/))) {
    const reminder = shortcuts.find((s) => plain(s.name).includes('recordatorio'));
    if (reminder) return run(reminder, tail(m));
    memories.add(`Pendiente: ${tail(m)}`);
    return { text: SAY.pending };
  }
  if ((m = p.match(/^(?:olvida|borra)(?: que| lo de)? (.+)$/))) {
    const found = findMemories(m[1], all);
    if (found.length !== 1) {
      return { text: found.length ? SAY.many : SAY.noMemory };
    }
    memories.remove(found[0].id);
    return { text: SAY.forgotten };
  }
  if ((m = p.match(/^(?:llama|llamar|telefonea)(?: a| al)? (.+)$/))) return contact('call', tail(m), '', all);
  if ((m = p.match(/^(?:(?:escribe|manda|envia|pon)(?:le)?)(?: un)?(?: mensaje| sms| whatsapp)?(?: de texto)? a (.+?)(?: que | diciendo(?: que)? |: )(.+)$/))) {
    const start = p.length - m[2].length;
    const nameAt = p.indexOf(` a ${m[1]}`) + 3;
    return contact(p.includes('whatsapp') ? 'whatsapp' : 'sms', original.slice(nameAt, nameAt + m[1].length), original.slice(start), all);
  }

  const shortcut = shortcuts.find((s) => p.includes(plain(s.name)));
  if (shortcut) {
    const at = p.indexOf(plain(shortcut.name)) + shortcut.name.length;
    return run(shortcut, original.slice(at).trim());
  }

  const sum = calculate(original);
  if (sum !== null && !PHONE.test(original)) {
    const pieces = numberPieces(sum);
    return { text: `Son ${sum}.`, speech: pieces ? ['Son', ...pieces] : undefined };
  }

  if (/\bque hora\b|\bla hora\b|^hora$/.test(p)) {
    return timeReply(now);
  }
  if (/\bque (?:dia|fecha)\b|\bla fecha\b|\ba cuanto estamos\b/.test(p)) {
    return dateReply(now);
  }
  if (/\bmoneda\b/.test(p)) return { text: random() < 0.5 ? SAY.heads : SAY.tails };
  if (/\bdado\b/.test(p)) {
    const n = 1 + Math.floor(random() * 6);
    return { text: `Ha salido un ${n}.`, speech: ['Ha salido un', small(n)] };
  }
  if (/^(?:que|cuales).*(?:recuerdas|recuerdos|pendientes?)$/.test(p)) {
    const list = /pendiente/.test(p) ? all.filter((x) => x.fact.startsWith('Pendiente')) : all;
    return { text: list.length ? `${list.map((x) => x.fact).join('. ')}.` : SAY.empty };
  }
  if (/que (?:puedes|sabes) hacer|^ayuda$/.test(p)) return online ? { text: `${SAY.help} ${SAY.helpOnline}`, speech: [SAY.help, SAY.helpOnline] } : { text: SAY.help };
  if (/^(?:hola|buenos dias|buenas tardes|buenas noches|buenas)$/.test(p)) {
    return { text: SAY.hello };
  }
  if (/^(?:como estas|que tal)/.test(p)) return { text: SAY.fine };
  if (/^(?:quien eres|como te llamas)/.test(p)) return { text: SAY.who };
  if (/^(?:muchas )?gracias/.test(p)) return { text: SAY.thanks };

  const known = findMemories(original, all);
  if (known.length) return { text: `${known.map((x) => x.fact).join('. ')}.` };

  if (/\b(?:que tiempo|el tiempo|el clima|que clima|pronostico|temperatura|llover|llueve|llovera|que (?:frio|calor) hace)\b/.test(p)) {
    if (!online) return { text: SAY.needNet };
    const at = p.match(/ en (.+?)(?: (?:hoy|manana|ahora))?$/);
    const from = at ? p.lastIndexOf(` en ${at[1]}`) + 4 : 0;
    const city = at ? original.slice(from, from + at[1].length) : undefined;
    return { lookup: { kind: 'weather', city, tomorrow: /\bmanana\b/.test(p) } };
  }
  if ((m = p.match(/^(?:llevame|como (?:llego|voy)|ruta|navega|ir)(?: a| al| hasta| hacia)+ (.+)$/))) {
    return online ? { text: SAY.route, actions: [buildAction({ kind: 'maps', target: tail(m) })] } : { text: SAY.needNet };
  }
  if ((m = p.match(/^(?:pon|ponme|reproduce)(?: musica| la cancion| una cancion| canciones)?(?: de)? (.+)$/))) {
    return online ? { text: SAY.music, actions: [buildAction({ kind: 'music', target: tail(m) })] } : { text: SAY.needNet };
  }
  if (!online) return { text: `${SAY.unknown} ${SAY.help}`, speech: [SAY.unknown, SAY.help] };

  const search = {
    text: SAY.search,
    actions: [buildAction({ kind: 'web', target: `https://www.google.com/search?q=${encodeURIComponent(original)}` })],
  };
  m = p.match(/^(?:quien(?:es)? (?:es|son|fue|fueron|era)|que (?:es|son|fue|significa)|busca(?:me)?|hablame de|cuentame (?:sobre|de)|que sabes (?:de|sobre)|informacion (?:de|sobre)|donde esta|cual es)(?: el| la| los| las| un| una)? (.+)$/);
  return m ? { lookup: { kind: 'wiki', topic: tail(m) }, fallback: search } : search;
}
