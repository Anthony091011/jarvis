import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAction, parseShortcuts } from '../src/actions.js';
import { ask, newConversation } from '../src/brain.js';
import { cleanForSpeech, takeSentences } from '../src/speaker.js';
import { afterWakeWord } from '../src/voice.js';
import { answerOffline, calculate } from '../src/offline.js';
import { pickButler } from '../src/elevenlabs.js';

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
  assert.equal(afterWakeWord('oye Jarvis, ¿qué hora es?'), 'qué hora es?');
  assert.equal(afterWakeWord('Yarvis'), '');
  assert.equal(afterWakeWord('estamos hablando de otra cosa'), null);
  assert.equal(afterWakeWord('los jarvisianos'), null);
});

test('voz: propone una masculina británica', () => {
  const v = (id, gender, accent) => ({ id, labels: { gender, accent } });
  assert.equal(pickButler([v('a', 'female', 'british'), v('b', 'male', 'american'), v('c', 'male', 'british')]).id, 'c');
  assert.equal(pickButler([v('c', 'male', 'british'), v('JBFqnCBsd6RMkjVDRZzb', 'male', 'british')]).id, 'JBFqnCBsd6RMkjVDRZzb');
  assert.equal(pickButler([]), undefined);
});

function offline(facts = [], shortcuts = []) {
  const list = facts.map((fact, i) => ({ id: String(i), fact }));
  const memories = {
    all: () => [...list],
    add: (fact) => list.push({ id: String(list.length), fact }),
    remove: (id) => list.splice(list.findIndex((m) => m.id === id), 1),
  };
  const now = new Date(2026, 11, 23, 15, 5);
  return { list, ask: (t) => answerOffline(t, { memories, shortcuts, now }) };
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
  assert.match(q('¿Qué hora es?').text, /15:05/);
  assert.match(q('¿qué día es hoy?').text, /miércoles, 23 de diciembre/);
  assert.match(q('quién ganó la liga').text, /^Sin internet/);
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
  const { ask: q } = offline([], [{ name: 'Jarvis Recordatorio' }, { name: 'Luces' }]);
  assert.match(q('recuérdame comprar pan').actions[0].url, /name=Jarvis%20Recordatorio.*text=comprar%20pan$/);
  assert.match(q('enciende luces').actions[0].url, /name=Luces/);
});
