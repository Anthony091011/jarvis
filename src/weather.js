// Open-Meteo: gratuito y sin clave.
const WMO = [
  [0, 'cielo despejado'], [3, 'parcialmente nublado'], [48, 'niebla'], [57, 'llovizna'],
  [67, 'lluvia'], [77, 'nieve'], [82, 'chubascos'], [86, 'chubascos de nieve'], [99, 'tormenta'],
];
export const SKIES = WMO.map(([, name]) => name);
const describe = (code) => WMO.find(([max]) => code <= max)?.[1] ?? 'desconocido';

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error('El servicio del tiempo no responde');
  return res.json();
}

function currentPosition() {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude.toFixed(2), longitude: coords.longitude.toFixed(2), label: 'Ubicación actual' }),
      () => reject(new Error('No hay permiso de ubicación. Pide al usuario una ciudad.')),
      { timeout: 10_000, maximumAge: 600_000 },
    );
  });
}

async function findCity(city) {
  const data = await getJson(
    `https://geocoding-api.open-meteo.com/v1/search?count=1&language=es&name=${encodeURIComponent(city)}`,
  );
  const hit = data.results?.[0];
  if (!hit) throw new Error(`No encuentro la ciudad "${city}"`);
  return { ...hit, label: `${hit.name}, ${hit.country}` };
}

export async function getWeather({ city }) {
  const place = city ? await findCity(city) : await currentPosition();
  const data = await getJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=3&timezone=auto',
  );
  const { current: c, daily: d } = data;
  return JSON.stringify({
    lugar: place.label,
    ahora: {
      cielo: describe(c.weather_code),
      temperatura_c: c.temperature_2m,
      sensacion_c: c.apparent_temperature,
      humedad_pct: c.relative_humidity_2m,
      viento_kmh: c.wind_speed_10m,
    },
    dias: d.time.map((fecha, i) => ({
      fecha,
      cielo: describe(d.weather_code[i]),
      max_c: d.temperature_2m_max[i],
      min_c: d.temperature_2m_min[i],
      prob_lluvia_pct: d.precipitation_probability_max[i],
    })),
  });
}
