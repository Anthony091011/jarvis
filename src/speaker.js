// Lee la respuesta en voz alta mientras llega, frase a frase.
import { synthesize } from './elevenlabs.js';
import { getClip, hasClip, joinClips } from './voicepack.js';

// 0,1 s de silencio en WAV (8 kHz, 8 bits), para desbloquear el sonido.
function silence() {
  const n = 800;
  const wav = new DataView(new ArrayBuffer(44 + n));
  const tag = (at, s) => [...s].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
  tag(0, 'RIFF'); wav.setUint32(4, 36 + n, true); tag(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
  wav.setUint32(24, 8000, true); wav.setUint32(28, 8000, true);
  wav.setUint16(32, 1, true); wav.setUint16(34, 8, true);
  tag(36, 'data'); wav.setUint32(40, n, true);
  for (let i = 0; i < n; i++) wav.setUint8(44 + i, 128);
  return new Blob([wav.buffer], { type: 'audio/wav' });
}

export const cleanForSpeech = (text) =>
  text.replace(/https?:\/\/\S+/g, '').replace(/[*_#`]/g, '').replace(/\s+/g, ' ').trim();

// Separa las frases terminadas del texto que aún está llegando.
export function takeSentences(buffer) {
  const match = buffer.match(/^[\s\S]*(?:[.!?…]["»”)]*\s|\n)/);
  return match ? [match[0], buffer.slice(match[0].length)] : ['', buffer];
}

export class Speaker {
  // cloud: { apiKey, voiceId } para ElevenLabs, o null para la voz del iPhone.
  // Sin apiKey solo suenan las frases ya grabadas.
  constructor({ lang, cloud = null, onError = () => {} }) {
    this.lang = lang;
    this.cloud = cloud;
    this.onError = onError;
    this.audio = new Audio();
    this.reset();
  }

  reset() {
    this.buffer = '';
    this.pending = 0;
    this.stop = new AbortController();
    this.fetched = Promise.resolve(); // se descarga de una en una, por delante de lo que suena
    this.played = Promise.resolve();
  }

  // iOS solo permite sonido si la primera vez ocurre dentro de un toque.
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    this.audio.src = URL.createObjectURL(silence());
    this.audio.play().catch(() => {});
    if (globalThis.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    }
  }

  get speaking() {
    return this.pending > 0;
  }

  push(text) {
    const [ready, rest] = takeSentences(this.buffer + text);
    this.buffer = rest;
    this.say(ready);
  }

  flush() {
    this.say(this.buffer);
    this.buffer = '';
  }

  // Usa los trozos grabados si están todos; si no, la frase entera de una vez.
  sayReply({ text, speech = [text] }) {
    const voice = { ...this.cloud, lang: this.lang };
    const joined = this.cloud && joinClips(voice, speech);
    if (joined) this.say(text, joined);
    else if (this.cloud && speech.every((s) => hasClip(voice, s))) speech.forEach((s) => this.say(s));
    else this.say(text);
  }

  say(raw, ready = null) {
    const text = cleanForSpeech(raw);
    if (!text) return;
    const { signal } = this.stop;
    this.pending++;
    this.fetched = this.fetched.then(() => ready ?? this.download(text, signal));
    const clip = this.fetched;
    this.played = this.played.then(async () => {
      const blob = await clip;
      if (signal.aborted) return;
      if (!blob || !(await this.playBlob(blob, signal))) await this.speakLocally(text, signal);
      if (!signal.aborted) this.pending--;
    });
  }

  async download(text, signal) {
    if (!this.cloud || signal.aborted) return null;
    const clip = await getClip({ ...this.cloud, lang: this.lang }, text).catch(() => null);
    if (clip) return clip;
    if (!this.cloud?.apiKey || signal.aborted || !navigator.onLine) return null;
    try {
      return await synthesize({ ...this.cloud, text, lang: this.lang, signal });
    } catch (err) {
      if (!signal.aborted && !err.network) {
        this.cloud = null; // sigue con la voz del iPhone en vez de callarse
        this.onError(err);
      }
      return null;
    }
  }

  playBlob(blob, signal) {
    const url = URL.createObjectURL(blob);
    const { audio } = this;
    return new Promise((resolve) => {
      audio.onended = () => resolve(true);
      audio.onerror = () => resolve(false);
      signal.addEventListener('abort', () => resolve(true), { once: true });
      audio.src = url;
      audio.play().catch(() => resolve(false));
    }).finally(() => URL.revokeObjectURL(url));
  }

  speakLocally(text, signal) {
    if (signal.aborted || !globalThis.speechSynthesis) return Promise.resolve();
    return new Promise((resolve) => {
      const u = (this.current = new SpeechSynthesisUtterance(text)); // la referencia evita que Safari la libere
      u.lang = this.lang;
      const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === this.lang);
      if (voice) u.voice = voice;
      // Sin un toque previo, iOS puede callarse sin avisar: no hay que quedarse esperando.
      const muted = setTimeout(() => {
        speechSynthesis.cancel();
        this.onError(new Error('iOS ha bloqueado el sonido. Toca la pantalla una vez.'));
        resolve();
      }, 3000);
      u.onstart = () => clearTimeout(muted);
      u.onend = u.onerror = () => {
        clearTimeout(muted);
        resolve();
      };
      signal.addEventListener('abort', u.onend, { once: true });
      speechSynthesis.speak(u);
    });
  }

  whenDone() {
    return this.played;
  }

  cancel() {
    this.stop.abort();
    this.audio.pause();
    globalThis.speechSynthesis?.cancel();
    this.reset();
  }
}
