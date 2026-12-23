// Construye los enlaces que abren otras apps del iPhone.
// Una web no puede abrir apps por su cuenta: Carlos muestra un botón y el usuario lo toca.
const enc = encodeURIComponent;

const need = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Falta "${name}"`);
  return value.trim();
};

const phone = (value) => {
  const digits = need(value, 'target').replace(/[^\d+]/g, '');
  if (!/^\+?\d{3,15}$/.test(digits)) throw new Error('El teléfono no es válido');
  return digits;
};

export const ACTION_KINDS = ['call', 'sms', 'whatsapp', 'email', 'maps', 'music', 'web', 'shortcut'];

export function buildAction({ kind, target, text = '' }, shortcuts = []) {
  if (typeof text !== 'string') throw new Error('"text" debe ser texto');
  switch (kind) {
    case 'call': {
      const n = phone(target);
      return { url: `tel:${n}`, label: `Llamar a ${n}` };
    }
    case 'sms': {
      const n = phone(target);
      return { url: `sms:${n}&body=${enc(text)}`, label: `Mensaje a ${n}` };
    }
    case 'whatsapp': {
      // Sin número, WhatsApp deja elegir el contacto.
      if (!target) return { url: `https://wa.me/?text=${enc(need(text, 'text'))}`, label: 'Enviar por WhatsApp' };
      const n = phone(target).replace('+', '');
      return { url: `https://wa.me/${n}?text=${enc(text)}`, label: `WhatsApp a +${n}` };
    }
    case 'email': {
      const to = need(target, 'target');
      if (!/^[^\s@?&]+@[^\s@?&]+$/.test(to)) throw new Error('El correo no es válido');
      return { url: `mailto:${to}?body=${enc(text)}`, label: `Correo a ${to}` };
    }
    case 'maps': {
      const place = need(target, 'target');
      return { url: `https://maps.apple.com/?daddr=${enc(place)}`, label: `Ir a ${place}` };
    }
    case 'music': {
      const q = need(target, 'target');
      return { url: `https://music.apple.com/search?term=${enc(q)}`, label: `Buscar «${q}» en Música` };
    }
    case 'web': {
      const url = new URL(need(target, 'target'));
      if (url.protocol !== 'https:') throw new Error('Solo se admiten enlaces https');
      return { url: url.href, label: `Abrir ${url.hostname}` };
    }
    case 'shortcut': {
      const name = need(target, 'target');
      if (!shortcuts.some((s) => s.name === name)) {
        throw new Error(`No hay ningún atajo configurado llamado "${name}"`);
      }
      return {
        url: `shortcuts://run-shortcut?name=${enc(name)}&input=text&text=${enc(text)}`,
        label: text ? `${name}: ${text}` : name,
      };
    }
    default:
      throw new Error(`Acción desconocida: ${kind}`);
  }
}

// Ajustes: una línea por atajo, "Nombre: qué hace".
export function parseShortcuts(raw = '') {
  return raw
    .split('\n')
    .map((line) => {
      const i = line.indexOf(':');
      return i < 0
        ? { name: line.trim(), description: '' }
        : { name: line.slice(0, i).trim(), description: line.slice(i + 1).trim() };
    })
    .filter((s) => s.name);
}
