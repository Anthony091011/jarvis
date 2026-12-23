// Modo sin internet: órdenes sencillas que se resuelven en el propio teléfono.
import { buildAction } from './actions.js';

// Sin acentos ni mayúsculas, con la misma longitud que el original
// para poder recortar el texto tal como se dijo.
const plain = (s) => Array.from(s, (c) => c.normalize('NFD')[0].toLowerCase()).join('');

const HELP =
  'Sin conexión puedo decirle la hora y la fecha, hacer cálculos, guardar y consultar recuerdos, preparar llamadas y mensajes de texto, y lanzar sus atajos.';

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
  if (!target) return { text: `No tengo el teléfono de ${who}. Dígame «recuerda que el teléfono de ${who} es…» y lo guardaré.` };
  return {
    text: kind === 'call' ? 'Llamada preparada. Toque el botón.' : 'Mensaje preparado. Toque el botón para revisarlo.',
    actions: [buildAction({ kind, target, text: body })],
  };
}

/** Responde a `input` sin red. `memories` es el almacén de recuerdos. */
export function answerOffline(input, { memories, shortcuts = [], now = new Date(), random = Math.random }) {
  const original = input.trim().replace(/^[¿¡\s]+|[?!.\s]+$/g, '');
  const p = plain(original);
  const all = memories.all();
  const tail = (m) => original.slice(p.length - m.at(-1).length).trim();
  const run = (s, text) => ({
    text: 'Atajo preparado. Toque el botón.',
    actions: [buildAction({ kind: 'shortcut', target: s.name, text }, shortcuts)],
  });
  let m;

  if ((m = p.match(/^(?:recuerda|apunta|anota|guarda)(?: que)? (.+)$/))) {
    memories.add(tail(m));
    return { text: 'Anotado, lo recordaré.' };
  }
  if ((m = p.match(/^recuerdame (?:que )?(.+)$/))) {
    const reminder = shortcuts.find((s) => plain(s.name).includes('recordatorio'));
    if (reminder) return run(reminder, tail(m));
    memories.add(`Pendiente: ${tail(m)}`);
    return { text: 'Lo he guardado como pendiente, pero no puedo avisarle sin el atajo de recordatorios.' };
  }
  if ((m = p.match(/^(?:olvida|borra)(?: que| lo de)? (.+)$/))) {
    const found = findMemories(m[1], all);
    if (found.length !== 1) {
      return { text: found.length ? 'Hay varios recuerdos así. Sea más concreto o bórrelo en Ajustes.' : 'No tengo ningún recuerdo de eso.' };
    }
    memories.remove(found[0].id);
    return { text: `Olvidado: ${found[0].fact}.` };
  }
  if ((m = p.match(/^(?:llama|llamar|telefonea)(?: a| al)? (.+)$/))) return contact('call', tail(m), '', all);
  if ((m = p.match(/^(?:(?:escribe|manda|envia|pon)(?:le)?)(?: un)?(?: mensaje| sms| whatsapp)?(?: de texto)? a (.+?)(?: que | diciendo(?: que)? |: )(.+)$/))) {
    const start = p.length - m[2].length;
    const nameAt = p.indexOf(` a ${m[1]}`) + 3;
    return contact('sms', original.slice(nameAt, nameAt + m[1].length), original.slice(start), all);
  }

  const shortcut = shortcuts.find((s) => p.includes(plain(s.name)));
  if (shortcut) {
    const at = p.indexOf(plain(shortcut.name)) + shortcut.name.length;
    return run(shortcut, original.slice(at).trim());
  }

  const sum = calculate(original);
  if (sum !== null && !PHONE.test(original)) return { text: `Son ${sum}.` };

  if (/\bque hora\b|\bla hora\b|^hora$/.test(p)) {
    return { text: `Son las ${now.toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' })}.` };
  }
  if (/\bque (?:dia|fecha)\b|\bla fecha\b|\ba cuanto estamos\b/.test(p)) {
    return { text: `Hoy es ${now.toLocaleDateString('es', { dateStyle: 'full' })}.` };
  }
  if (/\bmoneda\b/.test(p)) return { text: random() < 0.5 ? 'Cara.' : 'Cruz.' };
  if (/\bdado\b/.test(p)) return { text: `Ha salido un ${1 + Math.floor(random() * 6)}.` };
  if (/^(?:que|cuales).*(?:recuerdas|recuerdos|pendientes?)$/.test(p)) {
    const list = /pendiente/.test(p) ? all.filter((x) => x.fact.startsWith('Pendiente')) : all;
    return { text: list.length ? `${list.map((x) => x.fact).join('. ')}.` : 'No tengo nada guardado.' };
  }
  if (/que (?:puedes|sabes) hacer|^ayuda$/.test(p)) return { text: HELP };
  if (/^(?:hola|buenos dias|buenas tardes|buenas noches|buenas)$/.test(p)) {
    return { text: 'A su servicio, aunque sin conexión.' };
  }
  if (/^gracias/.test(p)) return { text: 'Un placer.' };

  const known = findMemories(original, all);
  if (known.length) return { text: `${known.map((x) => x.fact).join('. ')}.` };
  return { text: `Sin internet no puedo responder a eso. ${HELP}` };
}
