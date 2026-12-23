import { ask, DEFAULT_MODEL, explainError, makeClient, MODELS, newConversation } from './brain.js';
import { buildAction, parseShortcuts } from './actions.js';
import { canListen, listen, Speaker } from './voice.js';
import { getWeather } from './weather.js';
import { clearSession, loadSession, loadSettings, memories, saveSession, saveSettings } from './store.js';

const $ = (id) => document.getElementById(id);
const STATUS = { idle: 'Toca para hablar', listening: 'Te escucho…', thinking: 'Pensando…', speaking: 'Toca para interrumpir' };

let settings = loadSettings();
let session = loadSession() ?? { conversation: null, log: [] };
let speaker = new Speaker(settings.lang);
let state = 'idle';
let turn = null; // AbortController de la petición en curso
let mic = null;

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
  if (!settings.apiKey) return openSettings();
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
  setState('thinking');

  const handlers = {
    open_app(input) {
      const action = buildAction(input, shortcuts);
      actions.push(action);
      return `Botón mostrado: "${action.label}". Pendiente de que el usuario lo toque.`;
    },
    get_weather: getWeather,
    remember({ fact }) {
      memories.add(fact);
      return 'Guardado';
    },
    list_memories: () => JSON.stringify(memories.all()),
    forget({ id }) {
      memories.remove(id);
      return 'Borrado';
    },
  };

  try {
    const { sources } = await ask({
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
          if (speaker.pending.size) setState('speaking');
        }
      },
    });
    const reply = { who: 'jarvis', text: answer.trim(), actions, sources };
    decorate(bubble, reply);
    current.log.push({ who: 'user', text }, reply);
    saveSession(current);

    if (settings.speak) {
      speaker.flush();
      if (speaker.pending.size) setState('speaking');
      await speaker.whenDone();
    }
    if (turn !== mine) return;
    turn = null;
    setState('idle');
    if (settings.handsFree && canListen) startListening();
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
    setState('idle');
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
    setState('idle');
    $('text').value = '';
    await send(heard);
  } catch (err) {
    if (mine && mic !== mine) return;
    mic = null;
    setState('idle');
    addBubble('error', err.message);
  }
}

$('orb').addEventListener('click', () => {
  speaker.unlock();
  if (state === 'listening') return mic.stop();
  if (state !== 'idle') return stopAll();
  if (!settings.apiKey) return openSettings();
  const typed = $('text').value;
  if (typed.trim()) {
    $('text').value = '';
    return send(typed);
  }
  startListening();
});

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  speaker.unlock();
  const typed = $('text').value;
  if (settings.apiKey) $('text').value = '';
  $('text').blur();
  send(typed);
});

$('new').addEventListener('click', resetConversation);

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

function openSettings() {
  stopAll();
  for (const key of ['apiKey', 'name', 'lang', 'shortcuts']) $(key).value = settings[key];
  $('model').value = settings.model || DEFAULT_MODEL;
  $('speak').checked = settings.speak;
  $('handsFree').checked = settings.handsFree;
  renderMemories();
  if (!$('settings').open) $('settings').showModal();
}

$('open-settings').addEventListener('click', openSettings);
$('cancel').addEventListener('click', () => $('settings').close());
$('settings-form').addEventListener('submit', () => {
  const before = settings;
  settings = {
    apiKey: $('apiKey').value.trim(),
    name: $('name').value.trim(),
    model: $('model').value,
    lang: $('lang').value,
    shortcuts: $('shortcuts').value,
    speak: $('speak').checked,
    handsFree: $('handsFree').checked,
  };
  saveSettings(settings);
  speaker.lang = settings.lang;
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

if (!settings.apiKey) openSettings();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
