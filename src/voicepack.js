// Frases grabadas: las de George vienen con la app; las de otra voz se pueden descargar.
import { GEORGE, synthesize } from './elevenlabs.js';
import { voicePackPhrases } from './offline.js';

const CACHE = 'voz-v1';
const key = ({ voiceId, lang }, text) => new URL(`voz/${encodeURIComponent(voiceId)}/${lang}/${encodeURIComponent(text)}`, location.href).href;

let saved = new Set();
let bundled = {}; // frase → MP3 en base64

export async function loadPack() {
  try {
    bundled = await (await fetch(__VOICE__)).json();
  } catch {
    bundled = {};
  }
  try {
    saved = new Set((await (await caches.open(CACHE)).keys()).map((r) => r.url));
  } catch {
    saved = new Set(); // sin almacenamiento: se usa la voz del iPhone
  }
}

const isBundled = ({ voiceId, lang }, text) => voiceId === GEORGE && lang.startsWith('es') && Object.hasOwn(bundled, text);
export const hasClip = (voice, text) => isBundled(voice, text) || saved.has(key(voice, text));

export async function getClip(voice, text) {
  if (isBundled(voice, text)) {
    return new Blob([Uint8Array.from(atob(bundled[text]), (c) => c.charCodeAt(0))], { type: 'audio/mpeg' });
  }
  if (!hasClip(voice, text)) return null;
  const res = await (await caches.open(CACHE)).match(key(voice, text));
  return res ? res.blob() : null;
}

export const missing = (voice) => voicePackPhrases().filter((text) => !hasClip(voice, text));

// Se puede interrumpir y reanudar: solo descarga lo que falta.
export async function downloadPack(voice, onProgress) {
  const todo = missing(voice);
  const cache = await caches.open(CACHE);
  for (const [i, text] of todo.entries()) {
    onProgress(i, todo.length);
    const blob = await synthesize({ ...voice, text });
    const url = key(voice, text);
    await cache.put(url, new Response(blob, { headers: { 'content-type': blob.type || 'audio/mpeg' } }));
    saved.add(url);
  }
}
