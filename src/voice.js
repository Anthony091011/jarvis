// Oído (reconocimiento de Safari) y palabra de activación.
const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
const SILENCE_MS = 1200; // pausa que da por terminada la frase
const FIRST_WORD_MS = 6000; // margen para empezar a hablar tras «Riqui»
const NAME_ONLY_MS = 1300; // tras oír solo el nombre, se le contesta «Dime»
const START_MS = 4000;

export const canListen = Boolean(Recognition);

// «Riqui» y las variantes con las que puede escribirlo el reconocedor.
const WAKE = /(?<!\p{L})r[ií](?:qu|ck|kk|k|c)(?:ie|ey|[iíye])(?!\p{L})[\s,.:;!¡?¿]*/iu;

// Devuelve lo dicho después de «Riqui», o null si no se ha nombrado.
export function afterWakeWord(text) {
  const match = WAKE.exec(text);
  return match ? text.slice(match.index + match[0].length) : null;
}

// Dentro de la conversación el nombre sobra: «Riqui, ¿qué hora es?» → «¿qué hora es?»
export const withoutName = (text) => (WAKE.exec(text)?.index === 0 ? afterWakeWord(text) || text : text);

/**
 * Escucha una orden. Con `wake`, ignora todo hasta oír «Riqui» y toma lo que sigue.
 * `done` da la orden ('' si no hubo); `woken()` indica si llegó a activarse.
 */
export function listen({ lang, wake = false, onWake = () => {}, onPartial }) {
  const rec = new Recognition();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = wake;
  let all = '';
  let command = '';
  let awake = !wake;
  let manual = false; // activado con un toque: el nombre puede ser parte de la orden
  let skip = 0; // texto anterior a un toque manual, que no forma parte de la orden
  let timer;
  let startTimer;

  const clear = () => {
    clearTimeout(timer);
    clearTimeout(startTimer);
  };
  const stopIn = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => rec.stop(), ms);
  };
  const wakeUp = () => {
    awake = true;
    onWake();
  };

  const done = new Promise((resolve, reject) => {
    // Safari a veces acepta start() y no arranca nunca.
    startTimer = setTimeout(() => {
      reject(new Error('El micrófono no arranca. Toca el círculo para reintentarlo.'));
      rec.abort();
    }, START_MS);
    rec.onstart = () => clearTimeout(startTimer);
    rec.onresult = (e) => {
      all = Array.from(e.results, (r) => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
      const named = wake && !manual ? afterWakeWord(all) : null;
      if (!awake && named === null) return;
      if (!awake) wakeUp();
      command = (named ?? all.slice(skip)).trim();
      onPartial(command);
      stopIn(command ? SILENCE_MS : manual ? FIRST_WORD_MS : NAME_ONLY_MS);
    };
    rec.onerror = (e) => {
      clear();
      if (e.error === 'no-speech' || e.error === 'aborted') resolve('');
      else reject(new Error(micMessage(e.error)));
    };
    rec.onend = () => {
      clear();
      resolve(command);
    };
  });
  try {
    rec.start();
  } catch (err) {
    clear();
    throw err;
  }

  return {
    done,
    woken: () => awake,
    named: () => awake && !manual,
    stop: () => rec.stop(),
    cancel() {
      command = '';
      clear();
      rec.abort();
    },
    // Toque manual mientras se esperaba la palabra: escucha desde ya.
    wakeNow() {
      manual = true;
      skip = all.length;
      wakeUp();
      stopIn(FIRST_WORD_MS);
    },
  };
}

function micMessage(code) {
  if (code === 'not-allowed' || code === 'service-not-allowed') {
    return 'El micrófono está bloqueado. Permítelo y activa Dictado en Ajustes > General > Teclado. Si usas el icono de inicio, prueba en Safari o dicta con el micrófono del teclado.';
  }
  if (code === 'network') {
    return 'El reconocimiento de voz de Safari necesita internet ahora mismo. Toca el campo de texto y dicta con el micrófono del teclado.';
  }
  return `No he podido escucharte (${code}).`;
}
