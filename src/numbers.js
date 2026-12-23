// Números en palabras, divididos en los trozos de voz que se guardan en la app.
const LOW = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve'.split(' ');
const TENS = ['treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const HUNDREDS = ['ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

// De 0 a 99, en una sola pieza.
export function small(n) {
  if (n < 30) return LOW[n];
  const tens = TENS[Math.floor(n / 10) - 3];
  return n % 10 ? `${tens} y ${LOW[n % 10]}` : tens;
}

export const NUMBER_PIECES = [
  ...Array.from({ length: 100 }, (_, n) => small(n)),
  'cien', ...HUNDREDS, 'mil', 'coma', 'menos',
];

function below1000(n) {
  if (n < 100) return [small(n)];
  if (n === 100) return ['cien'];
  const rest = n % 100;
  return [HUNDREDS[Math.floor(n / 100) - 1], ...(rest ? [small(rest)] : [])];
}

// Trozos de un número escrito como «-1234,5», o null si no se puede componer bien.
export function numberPieces(text) {
  const m = /^(-?)(\d{1,6})(?:,(\d{1,4}))?$/.exec(text);
  if (!m) return null;
  const n = Number(m[2]);
  const thousands = Math.floor(n / 1000);
  if (thousands > 1 && thousands % 10 === 1 && thousands % 100 !== 11) return null; // «veintiún mil»
  const rest = n % 1000;
  return [
    ...(m[1] ? ['menos'] : []),
    ...(thousands ? [...(thousands > 1 ? below1000(thousands) : []), 'mil'] : []),
    ...(rest || !thousands ? below1000(rest) : []),
    ...(m[3] ? ['coma', ...(m[3].length <= 2 && m[3][0] !== '0' ? [small(Number(m[3]))] : [...m[3]].map((d) => small(Number(d))))] : []),
  ];
}
