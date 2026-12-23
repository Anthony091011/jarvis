// Voz con las APIs del navegador (Safari en iOS usa Siri para ambas).
const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
const SILENCE_MS = 1500;

export const canListen = Boolean(Recognition);

export function listen({ lang, onPartial }) {
  const rec = new Recognition();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = false;
  let heard = '';
  let timer;

  const done = new Promise((resolve, reject) => {
    rec.onresult = (e) => {
      heard = Array.from(e.results, (r) => r[0].transcript).join(' ').trim();
      onPartial(heard);
      // Safari no siempre marca el final de la frase: se corta tras un silencio.
      clearTimeout(timer);
      timer = setTimeout(() => rec.stop(), SILENCE_MS);
    };
    rec.onerror = (e) => {
      clearTimeout(timer);
      if (e.error === 'no-speech' || e.error === 'aborted') resolve('');
      else reject(new Error(micMessage(e.error)));
    };
    rec.onend = () => {
      clearTimeout(timer);
      resolve(heard);
    };
  });
  rec.start();
  return { done, stop: () => rec.stop(), cancel: () => { heard = ''; rec.abort(); } };
}

function micMessage(code) {
  if (code === 'not-allowed' || code === 'service-not-allowed') {
    return 'El micrófono está bloqueado. Permítelo y activa Dictado en Ajustes > General > Teclado. Si usas el icono de inicio, prueba en Safari o dicta con el micrófono del teclado.';
  }
  return `No he podido escucharte (${code}).`;
}

export const cleanForSpeech = (text) =>
  text.replace(/https?:\/\/\S+/g, '').replace(/[*_#`]/g, '').replace(/\s+/g, ' ').trim();

// Separa las frases terminadas del texto que aún está llegando.
export function takeSentences(buffer) {
  const match = buffer.match(/^[\s\S]*(?:[.!?…]["»”)]*\s|\n)/);
  return match ? [match[0], buffer.slice(match[0].length)] : ['', buffer];
}

// Lee en voz alta mientras llega la respuesta, frase a frase.
export class Speaker {
  constructor(lang) {
    this.lang = lang;
    this.pending = new Set(); // también evita que Safari libere las frases antes de terminar
    this.buffer = '';
    this.idle = [];
  }

  // iOS solo permite hablar si la primera vez ocurre dentro de un toque.
  unlock() {
    if (this.unlocked || !globalThis.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
    this.unlocked = true;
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

  say(text) {
    const clean = cleanForSpeech(text);
    if (!clean || !globalThis.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = this.lang;
    const voices = speechSynthesis.getVoices();
    const voice = voices.find((v) => v.lang.replace('_', '-') === this.lang);
    if (voice) u.voice = voice;
    u.onend = u.onerror = () => this.finish(u);
    this.pending.add(u);
    speechSynthesis.speak(u);
  }

  finish(u) {
    this.pending.delete(u);
    if (!this.pending.size) this.idle.splice(0).forEach((resolve) => resolve());
  }

  whenDone() {
    return this.pending.size ? new Promise((resolve) => this.idle.push(resolve)) : Promise.resolve();
  }

  cancel() {
    this.buffer = '';
    this.pending.clear();
    globalThis.speechSynthesis?.cancel();
    this.idle.splice(0).forEach((resolve) => resolve());
  }
}
