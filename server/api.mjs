import { displayTrip } from '../shared/trip.mjs';
import { createWeather, forecastLocations } from '../shared/weather.mjs';

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { ...headers, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

export function createApi({ store, getWeather = createWeather() }) {
  return async function api(request) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname !== '/api/trip' && pathname !== '/api/weather') {
      return json({ code: 'not_found', message: 'API endpoint not found.' }, 404);
    }
    if (request.method !== 'GET') {
      return json({ code: 'method_not_allowed', message: 'Only reading is supported.' }, 405, { Allow: 'GET' });
    }
    if (pathname === '/api/weather') {
      const location = searchParams.get('location') ?? 'tokyo';
      if (!Object.hasOwn(forecastLocations, location)) {
        return json({ code: 'invalid_location', message: 'Unknown forecast location.' }, 400);
      }
      try {
        return json(await getWeather(location));
      } catch {
        return json({ code: 'weather_unavailable', message: 'Weather is temporarily unavailable.' }, 502);
      }
    }
    try {
      return json({ trip: displayTrip(await store.read()) });
    } catch {
      return json({ code: 'store_unavailable', message: 'Trip storage is temporarily unavailable.' }, 502);
    }
  };
}
