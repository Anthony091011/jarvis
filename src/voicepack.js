// Guarda en el teléfono las frases fijas con la voz elegida, para que suene igual sin internet.
import { synthesize } from './elevenlabs.js';
import { voicePackPhrases } from './offline.js';

const CACHE = 'voz-v1';
const key = ({ voiceId, lang }, text) => new URL(`voz/${encodeURIComponent(voiceId)}/${lang}/${encodeURIComponent(text)}`, location.href).href;

let saved = new Set();

export async function loadPack() {
  try {
    saved = new Set((await (await caches.open(CACHE)).keys()).map((r) => r.url));
  } catch {
    saved = new Set(); // sin almacenamiento: se usa la voz del iPhone
  }
}

export const hasClip = (voice, text) => saved.has(key(voice, text));

export async function getClip(voice, text) {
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
