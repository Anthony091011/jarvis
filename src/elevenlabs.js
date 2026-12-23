// Voz neuronal de ElevenLabs, con la clave del propio usuario.
const API = 'https://api.elevenlabs.io';
const MODEL = 'eleven_flash_v2_5'; // su modelo multilingüe de menor latencia

async function request(path, apiKey, init = {}) {
  let res;
  try {
    res = await fetch(API + path, { ...init, headers: { 'xi-api-key': apiKey, ...init.headers } });
  } catch (err) {
    if (init.signal?.aborted) throw err;
    throw Object.assign(new Error('No hay conexión con ElevenLabs.'), { network: true });
  }
  if (res.ok) return res;
  const { detail } = await res.json().catch(() => ({}));
  const reason = typeof detail === 'string' ? detail : detail?.message;
  throw new Error(`ElevenLabs (${res.status}): ${reason || 'petición rechazada'}`);
}

export async function listVoices(apiKey) {
  const res = await request('/v2/voices?page_size=100', apiKey);
  const { voices } = await res.json();
  return voices.map(({ voice_id: id, name, labels = {} }) => ({ id, name, labels }));
}

// George: británico, cálido y maduro, incluido de serie en las cuentas de ElevenLabs.
const GEORGE = 'JBFqnCBsd6RMkjVDRZzb';

// Lo más parecido al mayordomo: George o, si no está, otra voz masculina británica.
export function pickButler(voices) {
  const male = voices.filter((v) => v.labels.gender === 'male');
  return voices.find((v) => v.id === GEORGE) ?? male.find((v) => /british/i.test(v.labels.accent)) ?? male[0] ?? voices[0];
}

export async function synthesize({ apiKey, voiceId, text, lang, signal }) {
  const res = await request(
    `/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream?output_format=mp3_44100_128`,
    apiKey,
    {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, model_id: MODEL, language_code: lang.slice(0, 2) }),
    },
  );
  return res.blob();
}
