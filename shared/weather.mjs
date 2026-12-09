import { isDate } from './trip.mjs';

export const forecastLocations = {
  tokyo: { name: '東京', latitude: '35.6762', longitude: '139.6503' },
  kawaguchiko: { name: '河口湖', latitude: '35.4983', longitude: '138.7686' },
  kamakura: { name: '鎌倉', latitude: '35.3192', longitude: '139.5467' },
};

const endpoint = 'https://api.open-meteo.com/v1/forecast';
const timeZone = 'Asia/Tokyo';
const tokyoDay = new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
});
const dailyFields = {
  code: 'weather_code',
  high: 'temperature_2m_max',
  low: 'temperature_2m_min',
  rainChance: 'precipitation_probability_max',
};

function dateInTokyo(time) {
  const parts = Object.fromEntries(tokyoDay.formatToParts(time).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function parseForecast(payload, today) {
  const { daily } = payload ?? {};
  const dates = daily?.time;
  if (payload?.timezone !== timeZone || !Array.isArray(dates) || dates.length === 0 || dates.length > 16 ||
      !dates.every(isDate) || dates.some((date, index) => index > 0 && date <= dates[index - 1]) ||
      !Object.values(dailyFields).every((key) => Array.isArray(daily[key]) && daily[key].length === dates.length)) {
    throw new Error('The forecast response is invalid.');
  }

  return dates.flatMap((date, index) => {
    if (date < today) return [];
    const value = (key) => daily[dailyFields[key]][index];
    const code = value('code');
    const rainChance = value('rainChance');
    const forecast = {
      code: Number.isInteger(code) && code >= 0 && code <= 99 ? code : null,
      high: Number.isFinite(value('high')) ? value('high') : null,
      low: Number.isFinite(value('low')) ? value('low') : null,
      rainChance: Number.isFinite(rainChance) && rainChance >= 0 && rainChance <= 100 ? rainChance : null,
    };
    return Object.values(forecast).some((entry) => entry !== null) ? [{ date, ...forecast }] : [];
  });
}

export function createWeather({ fetchImpl = globalThis.fetch, now = Date.now, ttlMs = 30 * 60_000 } = {}) {
  const forecasts = new Map();

  return async function getWeather(location = 'tokyo') {
    if (!Object.hasOwn(forecastLocations, location)) throw new Error('Unknown forecast location.');
    const { latitude, longitude } = forecastLocations[location];
    const cache = forecasts.get(location);
    const requestedAt = now();
    if (cache && requestedAt < cache.expiresAt && cache.forecast.today === dateInTokyo(requestedAt)) return cache.forecast;

    const url = new URL(endpoint);
    url.search = new URLSearchParams({
      latitude, longitude, timezone: timeZone, forecast_days: '16',
      temperature_unit: 'celsius',
      daily: Object.values(dailyFields).join(','),
    });
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('The forecast provider is unavailable.');
    }

    const payload = await response.json();
    const updatedAt = now();
    const today = dateInTokyo(updatedAt);
    const forecast = { today, days: parseForecast(payload, today) };
    forecasts.set(location, { forecast, expiresAt: updatedAt + ttlMs });
    return forecast;
  };
}
