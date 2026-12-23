// Todo se guarda solo en este dispositivo.
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(`jarvis.${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => localStorage.setItem(`jarvis.${key}`, JSON.stringify(value));

export const loadSettings = () => ({
  configured: false, apiKey: '', name: '', model: '', lang: 'es-ES', speak: true, handsFree: false, wakeWord: true, elevenKey: '', voiceId: '', shortcuts: '',
  ...read('settings', {}),
});
export const saveSettings = (s) => write('settings', s);

export const memories = {
  all: () => read('memories', []),
  add(fact) {
    write('memories', [...this.all(), { id: crypto.randomUUID().slice(0, 8), fact }]);
  },
  remove(id) {
    const all = this.all();
    const kept = all.filter((m) => m.id !== id);
    if (kept.length === all.length) throw new Error(`No existe el dato con id "${id}"`);
    write('memories', kept);
  },
};

// Empezar de cero tras unas horas mantiene bajo el coste de cada mensaje.
const SESSION_MS = 3 * 60 * 60 * 1000;
export function loadSession() {
  const s = read('session', null);
  return s && Date.now() - s.savedAt < SESSION_MS ? s : null;
}
export function saveSession(session) {
  try {
    write('session', { ...session, savedAt: Date.now() });
  } catch {
    clearSession(); // sin espacio: la charla sigue, pero no se recupera al reabrir
  }
}
export const clearSession = () => localStorage.removeItem('jarvis.session');
