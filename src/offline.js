// Modo sin internet: órdenes sencillas que se resuelven en el propio teléfono.
import { buildAction } from './actions.js';
import { NUMBER_PIECES, numberPieces, small } from './numbers.js';
import { SKIES } from './weather.js';

// Sin acentos ni mayúsculas, con la misma longitud que el original
// para poder recortar el texto tal como se dijo.
const plain = (s) => Array.from(s, (c) => c.normalize('NFD')[0].toLowerCase()).join('');

// Frases fijas: van grabadas en la app (ver voice-pack/) y suenan sin internet ni claves.
// Con varias versiones se va alternando, para no repetir siempre lo mismo.
export const SAY = {
  wake: ['Dime.', '¿Sí? Cuéntame.', 'Te escucho.'],
  hello: ['¡Hola! ¿En qué te ayudo?', '¡Hola! Qué bien oírte. ¿Qué necesitas?', '¡Ey! Aquí estoy. Cuéntame.'],
  morning: ['¡Buenos días! ¿Por dónde empezamos?'],
  afternoon: ['¡Buenas tardes! ¿Qué tal va el día?'],
  night: ['¡Buenas noches! ¿Qué tal ha ido el día?'],
  fine: ['Muy bien, gracias. ¿Y tú, qué tal?', '¡Genial! Con ganas de echarte una mano. ¿Y tú?'],
  glad: ['¡Qué bien! Me alegro mucho.', '¡Me alegra oírlo!'],
  sorry: ['Vaya, lo siento. ¿Te cuento un chiste, a ver si te animo?'],
  who: ['Soy Riqui, tu asistente. Llámame por mi nombre y te echo una mano.'],
  thanks: ['¡De nada!', 'Para eso estoy.', 'Cuando quieras.'],
  praise: ['¡Gracias! Me vas a sacar los colores.'],
  bye: ['¡Hasta luego! Llámame si me necesitas.', 'Vale, aquí estaré.'],
  bored: ['Eso tiene arreglo. ¿Te cuento un chiste?'],
  jokes: [
    '¿Qué hace una abeja en el gimnasio? ¡Zumba!',
    '¿Por qué estaba triste el libro de matemáticas? Porque tenía muchos problemas.',
    '¿Cuál es el café más peligroso del mundo? El ex preso.',
    '¿Qué le dice una impresora a otra? ¿Esa hoja es tuya, o es una impresión mía?',
  ],
  help: ['Puedo decirte la hora y la fecha, hacer cuentas, recordar lo que me pidas y prepararte llamadas y mensajes. ¡Y me sé algún chiste!'],
  helpOnline: ['Y con internet te digo el tiempo, busco cosas en la Wikipedia, y te preparo rutas y música.'],
  unknown: ['Ahora no hay internet y eso no me lo sé. Pregúntame la hora, una cuenta, o pídeme que recuerde algo.'],
  search: ['Uy, eso no me lo sé, pero te lo busco. Toca el botón.', 'Buena pregunta. Toca el botón y lo miramos.'],
  noted: ['Hecho, me lo apunto.', 'Vale, lo recordaré.'],
  pending: ['Apuntado como pendiente. Eso sí, no podré avisarte, así que pregúntame luego por tus pendientes.'],
  many: ['Tengo varias cosas parecidas. ¿Cuál de ellas?'],
  noMemory: ['No me suena que me hayas contado eso.'],
  forgotten: ['Listo, olvidado.'],
  empty: ['Todavía no me has pedido que recuerde nada.'],
  noPhone: ['No tengo ese teléfono. Dime, por ejemplo: recuerda que el teléfono de Ana es, y el número.'],
  call: ['Listo. Toca el botón y llamamos.'],
  message: ['Ya tienes el mensaje. Toca el botón para revisarlo.'],
  shortcut: ['Listo. Toca el botón y lo pongo en marcha.'],
  route: ['Ruta lista. Toca el botón y vamos.'],
  music: ['¡Buena elección! Toca el botón y suena.'],
  needNet: ['Para eso necesito internet, y ahora no hay.'],
  heads: ['¡Ha salido cara!'],
  tails: ['¡Ha salido cruz!'],
};

let last;
function pick(options, random = Math.random) {
  const fresh = options.length > 1 ? options.filter((o) => o !== last) : options;
  return (last = fresh[Math.floor(random() * fresh.length)]);
}
export const saying = (key) => ({ text: pick(SAY[key]) });

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const hourText = (h) => (h === 1 ? 'Es la una' : `Son las ${small(h)}`);
const minuteText = (m) => ({ 0: 'en punto', 15: 'y cuarto', 30: 'y media' })[m] ?? `y ${small(m)}`;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// La hora y la fecha se componen con trozos, para no guardar una frase por cada minuto.
export const voicePackPhrases = () => [
  ...Object.values(SAY).flat(),
  ...range(1, 12).map(hourText),
  ...range(0, 59).map(minuteText),
  ...DAYS.map((d) => `Hoy es ${d}`),
  ...range(1, 31).map((d) => `${small(d)} de`),
  ...MONTHS,
  ...NUMBER_PIECES,
  ...SKIES,
  'Son', 'Ha salido un', 'Ahora mismo hay', 'Hoy, entre', 'Mañana, entre', 'y', 'grados', 'con un',
  'por ciento de probabilidad de lluvia',
];

function timeReply(now) {
  const h = now.getHours() % 12 || 12;
  const speech = [hourText(h), minuteText(now.getMinutes())];
  return { text: `${speech.join(' ')}.`, speech };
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

const weather = (city, tomorrow) => ({ lookup: { kind: 'weather', city, tomorrow }, context: { weather: { city, tomorrow } } });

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
  if (!target) return saying('noPhone');
  // WhatsApp exige el prefijo del país; sin él se prepara un SMS.
  if (kind === 'whatsapp' && !target.startsWith('+')) kind = 'sms';
  return {
    ...saying(kind === 'call' ? 'call' : 'message'),
    actions: [buildAction({ kind, target, text: body })],
  };
}

// Un recuerdo contado de vuelta: «mi talla es la 42» → «Tu talla es la 42.»
const tell = (fact) => {
  const t = fact.replace(/(?<!\p{L})(m)(is?)(?!\p{L})/giu, (_, m, rest) => (m === 'M' ? 'Tu' : 'tu') + rest.slice(1));
  return `${t[0].toUpperCase()}${t.slice(1)}.`;
};

const TALK = [
  ['bye', /^(?:adios|hasta (?:luego|manana|pronto)|chao|nos vemos|nada(?: mas)?|ya esta|eso es todo|no,? (?:gracias|nada(?: mas)?)|callate|para|silencio)$/],
  ['morning', /^(?:hola )?buenos dias$/],
  ['afternoon', /^(?:hola )?buenas tardes$/],
  ['night', /^(?:hola )?buenas noches$/],
  ['fine', /^(?:hola )?(?:como estas|que tal|como te va|como andas|como va todo)/],
  ['hello', /^(?:hola|buenas|hey|ey|estas ahi)(?: que tal)?$/],
  ['who', /^(?:quien eres|como te llamas|cual es tu nombre)/],
  ['thanks', /^(?:muchas |vale |ok )?gracias/],
  ['praise', /^(?:eres (?:el|la|un|muy|genial|increible)|que (?:listo|bueno|majo)|me caes bien|te quiero|bien hecho)/],
  ['bored', /\bme aburro\b|\bestoy aburrid/],
  ['sorry', /^(?:(?:estoy|me siento|me encuentro) )?(?:muy |un poco |bastante )?(?:mal|triste|cansad[oa]|regular|fatal|agobiad[oa])$/],
  ['glad', /^(?:(?:yo|estoy|todo|pues) )*(?:muy )?(?:bien|genial|content[oa]|estupendo|fenomenal|de maravilla)(?: gracias)?(?: y tu)?$/],
];

function smallTalk(p, context, random) {
  const s = p.replace(/[,.;:]/g, '').replace(/\s+/g, ' ');
  if (/\bchiste\b/.test(s) || (context.joke && /^(?:si|vale|claro|venga|dale|otro|otro mas|cuentamelo|por favor|si por favor)$/.test(s))) {
    return { text: pick(SAY.jokes, random), context: { joke: true } };
  }
  if (context.joke && s === 'no') return { ...saying('bye'), end: true };
  const key = TALK.find(([, re]) => re.test(s))?.[0];
  if (!key) return null;
  return { text: pick(SAY[key], random), end: key === 'bye', context: { joke: key === 'bored' || key === 'sorry' } };
}

/**
 * Responde a `input` sin Claude. `memories` es el almacén de recuerdos.
 * Con `online`, puede devolver `lookup`: una consulta pendiente que resuelve quien llama.
 * `speech` son los trozos de voz equivalentes a `text`; `end` indica una despedida.
 * `context` es el de la respuesta anterior, para entender «¿y mañana?», «otro» o «más 5».
 */
export function answerOffline(input, { memories, shortcuts = [], online = false, context = {}, now = new Date(), random = Math.random }) {
  const original = input.trim().replace(/^[¿¡\s]+|[?!.\s]+$/g, '');
  const p = plain(original);
  const all = memories.all();
  const tail = (m) => original.slice(p.length - m.at(-1).length).trim();
  const run = (s, text) => ({
    ...saying('shortcut'),
    actions: [buildAction({ kind: 'shortcut', target: s.name, text }, shortcuts)],
  });
  let m;

  if ((m = p.match(/^(?:recuerda|apunta|anota|guarda)(?: que)? (.+)$/))) {
    memories.add(tail(m));
    return saying('noted');
  }
  if ((m = p.match(/^recuerdame (?:que )?(.+)$/))) {
    const reminder = shortcuts.find((s) => plain(s.name).includes('recordatorio'));
    if (reminder) return run(reminder, tail(m));
    memories.add(`Pendiente: ${tail(m)}`);
    return saying('pending');
  }
  if ((m = p.match(/^(?:olvida|borra)(?: que| lo de)? (.+)$/))) {
    const found = findMemories(m[1], all);
    if (found.length !== 1) {
      return saying(found.length ? 'many' : 'noMemory');
    }
    memories.remove(found[0].id);
    return saying('forgotten');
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

  if (context.weather && online) {
    if (/^y (?:para )?(?:hoy|manana)$/.test(p)) return weather(context.weather.city, /manana/.test(p));
    if ((m = p.match(/^y en (.+)$/))) return weather(tail(m), context.weather.tomorrow);
  }
  const goesOn = context.result && /^(?:y )?(?:mas|menos|por|entre|dividido|multiplicado|[+x*×/÷-]) ?/.test(p) && /\d$/.test(p);
  const sum = calculate(goesOn ? `${context.result} ${original.replace(/^y /i, '')}` : original);
  if (sum !== null && !PHONE.test(original)) {
    const pieces = numberPieces(sum);
    return { text: `Son ${sum}.`, speech: pieces ? ['Son', ...pieces] : undefined, context: { result: sum } };
  }

  if (/\bque hora\b|\bla hora\b|^hora$/.test(p)) {
    return timeReply(now);
  }
  if (/\bque (?:dia|fecha)\b|\bla fecha\b|\ba cuanto estamos\b/.test(p)) {
    return dateReply(now);
  }
  if (/\bmoneda\b/.test(p)) return saying(random() < 0.5 ? 'heads' : 'tails');
  if (/\bdado\b/.test(p)) {
    const n = 1 + Math.floor(random() * 6);
    return { text: `Ha salido un ${n}.`, speech: ['Ha salido un', small(n)] };
  }
  if (/^(?:que|cuales).*(?:recuerdas|recuerdos|pendientes?)$/.test(p)) {
    const list = /pendiente/.test(p) ? all.filter((x) => x.fact.startsWith('Pendiente')) : all;
    return list.length ? { text: list.map((x) => tell(x.fact)).join(' ') } : saying('empty');
  }
  if (/que (?:mas )?(?:puedes|sabes) hacer|^(?:ayuda|ayudame)$/.test(p)) {
    const speech = [...SAY.help, ...(online ? SAY.helpOnline : [])];
    return { text: speech.join(' '), speech };
  }
  const talk = smallTalk(p, context, random);
  if (talk) return talk;

  const known = findMemories(original, all);
  if (known.length) return { text: known.map((x) => tell(x.fact)).join(' ') };

  if (/\b(?:que tiempo|el tiempo|el clima|que clima|pronostico|temperatura|llover|llueve|llovera|que (?:frio|calor) hace)\b/.test(p)) {
    if (!online) return saying('needNet');
    const at = p.match(/ en (.+?)(?: (?:hoy|manana|ahora))?$/);
    const from = at ? p.lastIndexOf(` en ${at[1]}`) + 4 : 0;
    const city = at ? original.slice(from, from + at[1].length) : undefined;
    return weather(city, /\bmanana\b/.test(p));
  }
  if ((m = p.match(/^(?:llevame|como (?:llego|voy)|ruta|navega|ir)(?: a| al| hasta| hacia)+ (.+)$/))) {
    return online ? { ...saying('route'), actions: [buildAction({ kind: 'maps', target: tail(m) })] } : saying('needNet');
  }
  if ((m = p.match(/^(?:pon|ponme|reproduce)(?: musica| la cancion| una cancion| canciones)?(?: de)? (.+)$/))) {
    return online ? { ...saying('music'), actions: [buildAction({ kind: 'music', target: tail(m) })] } : saying('needNet');
  }
  if (!online) return saying('unknown');

  const search = {
    ...saying('search'),
    actions: [buildAction({ kind: 'web', target: `https://www.google.com/search?q=${encodeURIComponent(original)}` })],
  };
  m = p.match(/^(?:quien(?:es)? (?:es|son|fue|fueron|era)|que (?:es|son|fue|significa)|busca(?:me)?|hablame de|cuentame (?:sobre|de)|que sabes (?:de|sobre)|informacion (?:de|sobre)|donde esta|cual es)(?: el| la| los| las| un| una)? (.+)$/);
  return m ? { lookup: { kind: 'wiki', topic: tail(m) }, fallback: search } : search;
}
