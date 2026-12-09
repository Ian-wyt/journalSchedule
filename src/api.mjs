import { createWeather } from '../shared/weather.mjs'

const isPages = import.meta.env.MODE === 'pages'
const readWeather = isPages ? createWeather() : (location) => {
  const url = location === 'tokyo' ? '/api/weather' : `/api/weather?${new URLSearchParams({ location })}`
  return request(url)
}

async function request(url) {
  const response = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(`Unable to read ${url}: ${response.status}`)
  return response.json()
}

export async function getTrip() {
  const { trip } = await request(isPages ? `${import.meta.env.BASE_URL}trip.json` : '/api/trip')
  if (trip?.schemaVersion !== 1 || !Array.isArray(trip.items)) throw new Error('Invalid trip response')
  return trip
}

export async function getWeather(location) {
  const data = await readWeather(location)
  if (!Array.isArray(data?.days) || typeof data.today !== 'string') throw new Error('Invalid weather response')
  return data
}
