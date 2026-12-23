import { ask, DEFAULT_MODEL, explainError, isOffline, makeClient, MODELS, newConversation } from './brain.js';
import { answerOffline, SAY, saying } from './offline.js';
import { buildAction, parseShortcuts } from './actions.js';
import { canListen, listen, withoutName } from './voice.js';
import { Speaker } from './speaker.js';
import { GEORGE, listVoices } from './elevenlabs.js';
import { getWeather } from './weather.js';
import { weatherReply, wikipedia } from './lookup.js';
import { downloadPack, loadPack, missing } from './voicepack.js';
import { clearSession, loadSession, loadSettings, memories, saveSession, saveSettings } from './store.js';

const $ = (id) => document.getElementById(id);
const STATUS = { idle: 'Toca para hablar', waiting: 'Di «Riqui» o toca', listening: 'Te escucho…', thinking: 'Pensando…', speaking: 'Toca para interrumpir' };

const IPHONE = 'iphone';
let settings = loadSettings();
let session = loadSession() ?? { conversation: null, log: [] };
let speaker = makeSpeaker();
let state = 'idle';
let turn = null; // AbortController de la petición en curso
let mic = null;
let armed = false; // iOS exige un toque antes de poder usar el micrófono
let screenLock = null;
let context = {}; // de qué se hablaba, para las respuestas sin Claude

// Las opciones de voz que no necesitan clave.
const ownVoices = () => [new Option('George (incluida)', GEORGE), new Option('Voz del iPhone', IPHONE)];

function makeSpeaker(from = settings) {
  const voiceId = from.voiceId || GEORGE;
  const cloud = voiceId === IPHONE ? null : { apiKey: from.elevenKey, voiceId };
  return new Speaker({
    lang: from.lang,
    cloud,
    onError: (err) => addBubble('error', err.message),
  });
}

function setState(next) {
  state = next;
  document.body.dataset.state = next;
  $('status').textContent = STATUS[next];
}

// ---------- Conversación en pantalla ----------

function link(url, label, className) {
  const a = document.createElement('a');
  a.href = url;
  a.textContent = label;
  a.className = className;
  if (url.startsWith('https:')) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return a;
}

function addBubble(who, text = '') {
  const el = document.createElement('div');
  el.className = `msg ${who}`;
  const p = document.createElement('p');
  p.textContent = text;
  el.append(p);
  $('log').append(el);
  el.scrollIntoView({ block: 'end' });
  return el;
}

function decorate(el, { actions = [], sources = [] }) {
  for (const a of actions) el.append(link(a.url, a.label, 'action'));
  for (const s of sources.slice(0, 4)) el.append(link(s.url, s.title, 'source'));
  el.scrollIntoView({ block: 'end' });
}

function renderLog() {
  $('log').replaceChildren();
  for (const entry of session.log) decorate(addBubble(entry.who, entry.text), entry);
}

function resetConversation() {
  stopAll();
  session = { conversation: null, log: [] };
  clearSession();
  renderLog();
}

// ---------- Turnos ----------

// Reposo: si está activada la palabra «Riqui», se queda esperándola.
function rest() {
  setState('idle');
  if (settings.wakeWord && armed && canListen && !document.hidden && !$('settings').open) waitForName();
}

async function keepScreenOn(on) {
  if (!on) {
    screenLock?.release();
    screenLock = null;
  } else if (!screenLock || screenLock.released) {
    screenLock = await navigator.wakeLock?.request('screen').catch(() => null);
  }
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForName({ quiet = false } = {}) {
  keepScreenOn(true);
  let failures = 0;
  // Safari corta la escucha cada poco: se renueva hasta oír el nombre.
  while (true) {
    const startedAt = Date.now();
    let mine;
    try {
      mine = mic = listen({
        lang: settings.lang,
        wake: true,
        onWake: () => setState('listening'),
        onPartial: (t) => ($('text').value = t),
      });
      setState('waiting');
      const heard = await mine.done;
      if (mic !== mine) return;
      if (mine.woken()) {
        $('text').value = '';
        if (heard) {
          mic = null;
          return send(heard);
        }
        if (mine.named()) return acknowledge();
      }
      failures = Date.now() - startedAt < 1000 ? failures + 1 : 0;
      if (failures >= 5) throw new Error('Safari ha cortado la escucha. Toca el círculo para reanudarla.');
    } catch (err) {
      if (mine && mic !== mine) return;
      mic = null;
      armed = false;
      keepScreenOn(false);
      setState('idle');
      if (quiet) $('status').textContent = 'Toca una vez para activarme';
      else addBubble('error', err.message);
      return;
    }
    await pause(300);
    if (mic !== mine) return;
  }
}

// Solo ha dicho el nombre: contesta y escucha.
async function acknowledge() {
  mic = null;
  if (settings.speak && settings.lang.startsWith('es')) {
    const mine = (turn = new AbortController());
    setState('speaking');
    speaker.sayReply(saying('wake'));
    await speaker.whenDone();
    if (turn !== mine) return;
    turn = null;
  }
  startListening();
}

function stopAll() {
  turn?.abort();
  turn = null;
  mic?.cancel();
  mic = null;
  speaker.cancel();
  setState('idle');
}

async function send(text) {
  text = text.trim();
  if (!text) return;
  stopAll();

  const mine = (turn = new AbortController());
  const current = session;
  const shortcuts = parseShortcuts(settings.shortcuts);
  current.conversation ??= newConversation(
    { name: settings.name, memories: memories.all(), shortcuts },
    settings.model || DEFAULT_MODEL,
  );

  const userBubble = addBubble('user', text);
  const bubble = addBubble('jarvis');
  const actions = [];
  let answer = '';
  let farewell = false;
  let acted = false; // ya hizo algo: no se puede repetir en modo local
  setState('thinking');

  const handlers = {
    open_app(input) {
      const action = buildAction(input, shortcuts);
      actions.push(action);
      return `Botón mostrado: "${action.label}". Pendiente de que el usuario lo toque.`;
    },
    get_weather: getWeather,
    remember({ fact }) {
      acted = true;
      memories.add(fact);
      return 'Guardado';
    },
    list_memories: () => JSON.stringify(memories.all()),
    forget({ id }) {
      acted = true;
      memories.remove(id);
      return 'Borrado';
    },
  };

  const askClaude = () =>
    ask({
      client: makeClient(settings.apiKey),
      conversation: current.conversation,
      text,
      handlers,
      signal: mine.signal,
      onText(delta) {
        if (mine.signal.aborted) return;
        answer += delta;
        bubble.firstChild.textContent = answer.trim();
        bubble.scrollIntoView({ block: 'end' });
        if (settings.speak) {
          speaker.push(delta);
          if (speaker.speaking) setState('speaking');
        }
      },
    });

  // Sin Claude: por falta de clave, de red o de respuesta.
  const askLocally = async (online) => {
    let reply = answerOffline(text, { memories, shortcuts, online, context });
    context = reply.context ?? {};
    farewell = Boolean(reply.end);
    if (reply.lookup?.kind === 'weather') {
      reply = await weatherReply(reply.lookup.city, reply.lookup.tomorrow);
    } else if (reply.lookup) {
      reply = (await wikipedia(reply.lookup.topic).catch(() => null)) ?? reply.fallback;
    }
    mine.signal.throwIfAborted();
    answer = reply.text;
    actions.push(...(reply.actions ?? []));
    bubble.firstChild.textContent = answer;
    if (settings.speak) {
      speaker.sayReply(reply);
      setState('speaking');
    }
    return { sources: reply.sources ?? [] };
  };

  try {
    let result;
    if (!navigator.onLine || !settings.apiKey) {
      result = await askLocally(navigator.onLine);
    } else {
      try {
        result = await askClaude();
      } catch (err) {
        if (mine.signal.aborted || !isOffline(err) || answer || acted || actions.length) throw err;
        result = await askLocally(false);
      }
    }
    const { sources } = result;
    const reply = { who: 'jarvis', text: answer.trim(), actions, sources };
    decorate(bubble, reply);
    current.log.push({ who: 'user', text }, reply);
    saveSession(current);

    if (settings.speak) {
      speaker.flush();
      if (speaker.speaking) setState('speaking');
      await speaker.whenDone();
    }
    if (turn !== mine) return;
    turn = null;
    if (settings.followUp && canListen && !farewell && !actions.length) startListening();
    else rest();
  } catch (err) {
    if (mine.signal.aborted) {
      // Interrumpido antes de terminar: Claude no lo recordará, así que no se deja a medias.
      userBubble.classList.add('cancelled');
      if (answer.trim()) bubble.classList.add('cancelled');
      else bubble.remove();
      return;
    }
    bubble.remove();
    turn = null;
    speaker.cancel();
    addBubble('error', explainError(err));
    if (!$('text').value) $('text').value = text; // para reintentar sin volver a dictar
    rest();
  }
}

async function startListening() {
  if (!canListen) {
    $('text').focus();
    return;
  }
  let mine;
  try {
    mine = mic = listen({ lang: settings.lang, onPartial: (t) => ($('text').value = t) });
    setState('listening');
    const heard = await mine.done;
    if (mic !== mine) return;
    mic = null;
    $('text').value = '';
    if (heard) await send(withoutName(heard));
    else rest();
  } catch (err) {
    if (mine && mic !== mine) return;
    mic = null;
    armed = false;
    setState('idle');
    addBubble('error', err.message);
  }
}

$('orb').addEventListener('click', () => {
  speaker.unlock();
  if (state === 'listening') return mic.stop();
  if (state === 'thinking' || state === 'speaking') {
    stopAll();
    return rest();
  }
  armed = true;
  const typed = $('text').value;
  if (typed.trim()) {
    $('text').value = '';
    return send(typed);
  }
  if (state === 'waiting' && mic) return mic.wakeNow();
  startListening();
});

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  speaker.unlock();
  armed = true;
  const typed = $('text').value;
  $('text').value = '';
  $('text').blur();
  send(typed);
});

$('new').addEventListener('click', () => {
  resetConversation();
  rest();
});

// En segundo plano iOS corta el micrófono; al volver se retoma la espera.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (state === 'waiting' || state === 'listening')) stopAll();
  else if (!document.hidden && state === 'idle') rest();
});

// ---------- Ajustes ----------

for (const [id, label] of Object.entries(MODELS)) $('model').add(new Option(label, id));

function renderMemories() {
  const items = memories.all().map((m) => {
    const li = document.createElement('li');
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = 'Borrar';
    del.addEventListener('click', () => {
      memories.remove(m.id);
      renderMemories();
    });
    li.append(m.fact, del);
    return li;
  });
  $('memories').replaceChildren(...items);
  $('no-memories').hidden = items.length > 0;
}

// Rellena la lista de voces: las que no necesitan clave y, con ella, las de la cuenta.
async function loadVoices(selected = $('voiceId').value || GEORGE) {
  const key = $('elevenKey').value.trim();
  const note = (t) => ($('voice-note').textContent = t);
  $('voiceId').replaceChildren(...ownVoices());
  $('voice-note').className = 'hint';
  const isOwn = () => [...$('voiceId').options].some((o) => o.value === selected);
  if (!key) {
    $('voiceId').value = isOwn() ? selected : GEORGE;
    return note('George dice las frases grabadas; lo demás, la voz del iPhone.');
  }
  if (!isOwn()) $('voiceId').add(new Option('Voz elegida', selected)); // por si falla la carga
  $('voiceId').value = selected;
  note('Cargando voces…');
  try {
    const voices = await listVoices(key);
    if (key !== $('elevenKey').value.trim()) return;
    $('voiceId').replaceChildren(
      ...ownVoices(),
      ...voices.filter((v) => v.id !== GEORGE).map((v) => new Option([v.name, v.labels.accent].filter(Boolean).join(' · '), v.id)),
    );
    $('voiceId').value = isOwn() ? selected : GEORGE;
    note(`${voices.length} voces disponibles.`);
  } catch (err) {
    note(err.message);
  }
}

// ---------- Voz sin internet ----------

const chosenVoice = () => ({ apiKey: $('elevenKey').value.trim(), voiceId: $('voiceId').value, lang: $('lang').value });
let downloading = false;

function showPack() {
  if (downloading) return;
  const voice = chosenVoice();
  const todo = voice.voiceId && voice.voiceId !== IPHONE ? missing(voice) : [];
  $('get-pack').hidden = !voice.apiKey || !todo.length;
  $('get-pack').disabled = false;
  $('pack-note').textContent = $('get-pack').hidden
    ? ''
    : `Guarda en el teléfono las frases habituales, la hora y la fecha. Gasta una sola vez hasta ${todo.join('').length} créditos.`;
}

$('voiceId').addEventListener('change', showPack);
$('lang').addEventListener('change', showPack);
$('get-pack').addEventListener('click', async () => {
  downloading = true;
  $('get-pack').disabled = true;
  let problem = '';
  try {
    await downloadPack(chosenVoice(), (done, total) => {
      $('pack-note').textContent = `Descargando ${done + 1} de ${total}. No cierres Riqui.`;
    });
  } catch (err) {
    problem = `${err.message} Lo descargado se conserva; pulsa para seguir. `;
  }
  downloading = false;
  showPack();
  $('pack-note').textContent = problem + $('pack-note').textContent;
});

$('elevenKey').addEventListener('change', () => loadVoices().then(showPack));
$('try-voice').addEventListener('click', () => {
  speaker.cancel();
  speaker = makeSpeaker({ lang: $('lang').value, elevenKey: $('elevenKey').value.trim(), voiceId: $('voiceId').value });
  speaker.onError = (err) => ($('voice-note').textContent = err.message);
  speaker.unlock();
  const english = $('lang').value.startsWith('en');
  speaker.sayReply({ text: english ? 'Hi there! How can I help?' : SAY.hello[0] });
});

function openSettings() {
  stopAll();
  for (const key of ['apiKey', 'name', 'lang', 'shortcuts', 'elevenKey']) $(key).value = settings[key];
  $('model').value = settings.model || DEFAULT_MODEL;
  $('speak').checked = settings.speak;
  $('followUp').checked = settings.followUp;
  $('wakeWord').checked = settings.wakeWord;
  loadVoices(settings.voiceId).then(showPack);
  showPack();
  renderMemories();
  if (!$('settings').open) $('settings').showModal();
}

$('open-settings').addEventListener('click', openSettings);
$('cancel').addEventListener('click', () => $('settings').close());
$('settings').addEventListener('close', () => {
  const { unlocked, audio } = speaker;
  speaker.cancel();
  speaker = makeSpeaker();
  Object.assign(speaker, { unlocked, audio }); // conserva el permiso de sonido de iOS
  if (!settings.wakeWord) keepScreenOn(false);
  rest();
});
$('settings-form').addEventListener('submit', () => {
  const before = settings;
  settings = {
    apiKey: $('apiKey').value.trim(),
    name: $('name').value.trim(),
    model: $('model').value,
    lang: $('lang').value,
    shortcuts: $('shortcuts').value,
    speak: $('speak').checked,
    followUp: $('followUp').checked,
    wakeWord: $('wakeWord').checked,
    elevenKey: $('elevenKey').value.trim(),
    voiceId: $('voiceId').value,
  };
  saveSettings(settings);
  // Estos ajustes forman parte de las instrucciones fijas de la conversación.
  if (['name', 'model', 'shortcuts'].some((k) => before[k] !== settings[k])) resetConversation();
});

// ---------- Arranque ----------

setState('idle');
renderLog();

// Entrada desde un atajo de Siri: …/#q=texto. No se envía sola, para que
// un enlace ajeno no pueda gastar saldo ni dar órdenes; basta tocar el círculo.
function readHash() {
  const q = new URLSearchParams(location.hash.slice(1)).get('q');
  if (!q) return;
  $('text').value = q;
  $('status').textContent = 'Toca para enviar';
  history.replaceState(null, '', location.pathname);
}
readHash();
window.addEventListener('hashchange', readHash);

// Cualquier toque concede a la vez el sonido y el micrófono.
document.addEventListener('click', (e) => {
  if ($('settings').contains(e.target)) return;
  speaker.unlock();
  if (armed) return;
  armed = true;
  if (state === 'idle') rest();
});

function showConnection() {
  $('offline').hidden = navigator.onLine;
}
showConnection();
window.addEventListener('offline', showConnection);
window.addEventListener('online', () => {
  showConnection();
  if (state === 'idle') rest();
});

loadPack().then(showPack);

if (settings.wakeWord && canListen && !$('text').value) {
  // Si iOS ya tiene el permiso, empieza a escuchar nada más abrirse.
  armed = true;
  waitForName({ quiet: true });
}
navigator.storage?.persist?.(); // pide que iOS no borre la memoria por falta de uso
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
