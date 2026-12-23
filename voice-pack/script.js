// Prepara los textos que se leen para grabar la voz: `node voice-pack/script.js`.
// Las piezas intermedias acaban en coma, para que no suenen a final de frase.
import { voicePackPhrases } from '../src/offline.js';

const MAX = 1900; // caracteres por grabación
const FINAL = /^(?:de la .*|en punto|por ciento.*|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)$/;

const parts = [[]];
let size = 0;
for (const text of voicePackPhrases()) {
  const spoken = /[.!?]$/.test(text) ? text : text + (FINAL.test(text) ? '.' : ',');
  if (size + spoken.length > MAX) {
    parts.push([]);
    size = 0;
  }
  parts.at(-1).push({ text, spoken });
  size += spoken.length + 1;
}
console.log(JSON.stringify(parts.map((p) => ({ prompt: p.map((x) => x.spoken).join(' '), phrases: p })), null, 1));
