import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAction, parseShortcuts } from '../src/actions.js';
import { ask, newConversation } from '../src/brain.js';
import { cleanForSpeech, takeSentences } from '../src/speaker.js';
import { afterWakeWord, withoutName } from '../src/voice.js';
import { summarize } from '../src/lookup.js';
import { answerOffline, calculate, SAY, voicePackPhrases } from '../src/offline.js';
import { numberPieces } from '../src/numbers.js';
import { weatherReply } from '../src/lookup.js';

const convo = (model) => newConversation({ name: 'Ana', memories: [], shortcuts: [] }, model);
const text = (t) => ({ type: 'text', text: t });
const call = (id, name, input) => ({ type: 'tool_use', id, name, input });

function fakeClient(...replies) {
  const requests = [];
  return {
    requests,
    beta: { messages: { stream(params) {
      requests.push(structuredClone(params));
      return { on() {}, finalMessage: async () => replies.shift() };
    } } },
  };
}

test('acciones: construye enlaces y escapa el texto', () => {
  assert.equal(buildAction({ kind: 'call', target: '+34 600-11 22 33' }).url, 'tel:+34600112233');
  assert.equal(buildAction({ kind: 'whatsapp', target: '+34600112233', text: 'a&b' }).url, 'https://wa.me/34600112233?text=a%26b');
  const shortcuts = parseShortcuts('Luces: enciende\n\nSolo nombre');
  assert.equal(shortcuts.length, 2);
  assert.equal(buildAction({ kind: 'shortcut', target: 'Luces', text: 'sí' }, shortcuts).url,
    'shortcuts://run-shortcut?name=Luces&input=text&text=s%C3%AD');
});

test('acciones: rechaza destinos peligrosos o desconocidos', () => {
  assert.throws(() => buildAction({ kind: 'web', target: 'javascript:alert(1)' }));
  assert.throws(() => buildAction({ kind: 'shortcut', target: 'Borrar todo' }));
  assert.throws(() => buildAction({ kind: 'call', target: 'mamá' }));
  assert.throws(() => buildAction({ kind: 'email', target: 'a@b.c?bcc=x@y.z' }));
});

test('ask: ejecuta herramientas en paralelo y devuelve todos los resultados juntos', async () => {
  const client = fakeClient(
    { stop_reason: 'tool_use', content: [call('1', 'remember', { fact: 'x' }), call('2', 'forget', {})] },
    { stop_reason: 'end_turn', content: [text('Hecho.')] },
  );
  const conversation = convo();
  const saved = [];
  await ask({ client, conversation, text: 'hola', handlers: { remember: ({ fact }) => saved.push(fact) && 'ok' } });
  assert.deepEqual(saved, ['x']);
  const results = client.requests[1].messages.at(-1).content;
  assert.deepEqual(results.map((r) => [r.tool_use_id, Boolean(r.is_error)]), [['1', false], ['2', true]]);
  assert.equal(client.requests[0].system, client.requests[1].system);
  assert.equal(conversation.messages.length, 4);
});

test('ask: ante un fallo deja la conversación como estaba', async () => {
  for (const bad of [
    { stop_reason: 'refusal', content: [] },
    { stop_reason: 'max_tokens', content: [call('1', 'remember', { fact: 'cort' })] },
  ]) {
    const conversation = convo();
    await assert.rejects(ask({ client: fakeClient(bad), conversation, text: 'x', handlers: {} }));
    assert.equal(conversation.messages.length, 0);
  }
});

test('ask: Haiku va sin modelo de respaldo', async () => {
  for (const [model, expected] of [['claude-haiku-5-5', undefined], ['claude-opus-5-6', 'default']]) {
    const client = fakeClient({ stop_reason: 'end_turn', content: [text('ok')] });
    await ask({ client, conversation: convo(model), text: 'x', handlers: {} });
    assert.equal(client.requests[0].fallbacks, expected);
  }
});

test('voz: separa frases y limpia el texto', () => {
  assert.deepEqual(takeSentences('Hola. Son 3.5 gra'), ['Hola. ', 'Son 3.5 gra']);
  assert.deepEqual(takeSentences('Sin acabar'), ['', 'Sin acabar']);
  assert.equal(cleanForSpeech('**Hola** https://a.b/c `x`'), 'Hola x');
});

test('activación: reconoce el nombre y toma lo que sigue', () => {
  assert.equal(afterWakeWord('oye Riqui, ¿qué hora es?'), 'qué hora es?');
  assert.equal(afterWakeWord('Ricky'), '');
  assert.equal(afterWakeWord('estamos hablando de otra cosa'), null);
  assert.equal(afterWakeWord('Enrique'), null);
});

test('números: se componen con trozos grabados', () => {
  const pack = new Set(voicePackPhrases());
  const say = (t) => numberPieces(t)?.join(' ');
  assert.equal(say('0'), 'cero');
  assert.equal(say('100'), 'cien');
  assert.equal(say('-1234,5'), 'menos mil doscientos treinta y cuatro coma cinco');
  assert.equal(say('345067'), 'trescientos cuarenta y cinco mil sesenta y siete');
  assert.equal(say('3,05'), 'tres coma cero cinco');
  assert.equal(say('21000'), undefined);
  assert.equal(say('11000'), 'once mil');
  assert.equal(say('1.234'), undefined);
  for (let n = 0; n < 20000; n += 7) for (const p of numberPieces(String(n))) assert.ok(pack.has(p), p);
});

function offline(facts = [], shortcuts = []) {
  const list = facts.map((fact, i) => ({ id: String(i), fact }));
  const memories = {
    all: () => [...list],
    add: (fact) => list.push({ id: String(list.length), fact }),
    remove: (id) => list.splice(list.findIndex((m) => m.id === id), 1),
  };
  const now = new Date(2026, 11, 23, 15, 5);
  return { list, ask: (t, online, context) => answerOffline(t, { memories, shortcuts, now, online, context }) };
}

test('sin internet: cálculos', () => {
  for (const [q, r] of [
    ['cuánto es 15 por 8', '120'], ['2 más 3 por 4', '14'], ['10 entre 4', '2,5'], ['20 por ciento de 350', '70'],
    ['0,1 + 0,2', '0,3'], ['100 menos 30 menos 20', '50'], ['10-3', '7'], ['1.500 más 1', '1501'], ['1 entre 0', 'infinito'],
    ['tengo 3 gatos', null], ['144 dividido entre 12', '12'],
  ]) assert.equal(calculate(q), r, q);
});

test('sin internet: hora, fecha y ayuda', () => {
  const { ask: q } = offline();
  assert.match(q('¿Qué hora es?').text, /^Son las tres y cinco\.$/);
  assert.match(q('¿qué día es hoy?').text, /miércoles, 23 de diciembre\.$/);
  assert.match(q('quién ganó la liga').text, /no hay internet/);
});

test('sin internet: memoria, llamadas y mensajes', () => {
  const { list, ask: q } = offline();
  q('Recuerda que el teléfono de Mamá es +34 600 112 233');
  assert.equal(list[0].fact, 'el teléfono de Mamá es +34 600 112 233');
  assert.match(q('¿Cuál es el teléfono de mamá?').text, /600 112 233/);
  assert.equal(q('llama a mamá').actions[0].url, 'tel:+34600112233');
  assert.equal(q('Escribe a mamá que Llego tarde').actions[0].url, 'sms:+34600112233&body=Llego%20tarde');
  assert.equal(q('llama a Pedro').actions, undefined);
  assert.match(q('qué recuerdas').text, /Mamá/);
  q('olvida el teléfono de mamá');
  assert.equal(list.length, 0);
});

test('sin internet: atajos', () => {
  const { ask: q } = offline([], [{ name: 'Riqui Recordatorio' }, { name: 'Luces' }]);
  assert.match(q('recuérdame comprar pan').actions[0].url, /name=Riqui%20Recordatorio.*text=comprar%20pan$/);
  assert.match(q('enciende luces').actions[0].url, /name=Luces/);
});

test('voz sin internet: hora, fecha y frases fijas están en la descarga', () => {
  const pack = new Set(voicePackPhrases());
  assert.equal(pack.size, voicePackPhrases().length);
  const { ask: q } = offline(['el móvil de Eva es 600112233']);
  for (const t of ['qué hora es', 'qué día es hoy', 'hola', 'gracias', 'qué puedes hacer', 'llama a Eva', 'recuerda que x', 'quién es Cervantes']) {
    const r = q(t);
    for (const s of r.speech ?? [r.text]) assert.ok(pack.has(s), `${t}: ${s}`);
  }
  for (let h = 0; h < 24; h++) for (const s of answerOffline('hora', { memories: { all: () => [] }, now: new Date(2026, 0, 1, h, h) }).speech) assert.ok(pack.has(s), s);
});

test('con internet y sin Claude: tiempo, Wikipedia, rutas y búsqueda', () => {
  const { ask: q } = offline(['el móvil de Eva es +34600112233']);
  assert.deepEqual(q('¿Qué tiempo hace en Buenos Aires mañana?', true).lookup, { kind: 'weather', city: 'Buenos Aires', tomorrow: true });
  assert.deepEqual(q('va a llover', true).lookup, { kind: 'weather', city: undefined, tomorrow: false });
  assert.deepEqual(q('¿Quién fue Miguel de Cervantes?', true).lookup, { kind: 'wiki', topic: 'Miguel de Cervantes' });
  assert.equal(q('llévame a Sevilla', true).actions[0].url, 'https://maps.apple.com/?daddr=Sevilla');
  assert.match(q('pon música de Queen', true).actions[0].url, /term=Queen$/);
  assert.match(q('recomiéndame una peli', true).actions[0].url, /google\.com\/search\?q=recomi/);
  assert.match(q('manda un whatsapp a Eva que ya voy', true).actions[0].url, /^https:\/\/wa\.me\/34600112233\?text=ya%20voy$/);
  assert.equal(q('qué tiempo hace').text, 'Para eso necesito internet, y ahora no hay.');
});

test('Wikipedia: resume sin paréntesis', () => {
  assert.equal(summarize('Ada Lovelace (Londres (Reino Unido), 1815) fue una matemática. Trabajó con Babbage.'), 'Ada Lovelace fue una matemática. Trabajó con Babbage.');
});

test('conversación: charla, seguimiento y despedida', () => {
  const { ask: q } = offline(['mi talla es la 42']);
  const pack = new Set(voicePackPhrases());
  for (const t of ['hola', 'hola, ¿qué tal?', 'buenos días', 'bien, ¿y tú?', 'estoy triste', 'me aburro', 'cuéntame un chiste', 'gracias', 'eres genial', 'adiós']) {
    assert.ok(pack.has(q(t).text), `${t}: ${q(t).text}`);
  }
  assert.equal(q('adiós').end, true);
  assert.equal(q('no, gracias').end, true);
  assert.ok(!q('hola').end);
  assert.ok(SAY.jokes.includes(q('sí', false, q('me aburro').context).text));
  assert.notEqual(q('hola').text, q('hola').text);
  assert.equal(q('más 5', false, q('15 por 8').context).text, 'Son 125.');
  assert.equal(q('entre 2', false, q('10 más 4').context).text, 'Son 7.');
  const w = q('qué tiempo hace en Madrid', true).context;
  assert.deepEqual(q('¿y mañana?', true, w).lookup, { kind: 'weather', city: 'Madrid', tomorrow: true });
  assert.deepEqual(q('¿Y en Sevilla?', true, w).lookup, { kind: 'weather', city: 'Sevilla', tomorrow: false });
  assert.equal(q('cuál es mi talla').text, 'Tu talla es la 42.');
});

test('nombre: variantes y uso dentro de la conversación', () => {
  for (const n of ['Riqui', 'Ricky', 'riki', 'Ricki', 'Rikki', 'Rickie']) assert.equal(afterWakeWord(`oye ${n}, hola`), 'hola', n);
  for (const n of ['rico', 'Enrique', 'Ricardo', 'riquísimo']) assert.equal(afterWakeWord(`oye ${n} hola`), null, n);
  assert.equal(withoutName('Ricky, qué hora es'), 'qué hora es');
  assert.equal(withoutName('llama a Ricky'), 'llama a Ricky');
});
