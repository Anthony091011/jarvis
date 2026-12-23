import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAction, parseShortcuts } from '../src/actions.js';
import { ask, newConversation } from '../src/brain.js';
import { cleanForSpeech, takeSentences } from '../src/speaker.js';
import { afterWakeWord } from '../src/voice.js';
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
  assert.equal(pickButler([]), undefined);
});
