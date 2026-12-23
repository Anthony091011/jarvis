// Prepara los textos que se leen para grabar la voz: `node voice-pack/script.js`.
// Cada pieza va con la puntuación que le da la entonación con la que se usa.
import { voicePackPhrases } from '../src/offline.js';

const MAX = 1900; // caracteres por grabación
const CONTINUES = /^(?:Es la|Son|Hoy|Mañana|Ahora|Ha salido un$|con un$|y$|.* de$)/;

const parts = [[]];
let size = 0;
for (const text of voicePackPhrases()) {
  const spoken = /[.!?]$/.test(text) ? text : text + (CONTINUES.test(text) ? ',' : '.');
  if (size + spoken.length > MAX) {
    parts.push([]);
    size = 0;
  }
  parts.at(-1).push({ text, spoken });
  size += spoken.length + 1;
}
console.log(JSON.stringify(parts.map((p) => ({ prompt: p.map((x) => x.spoken).join(' '), phrases: p })), null, 1));
