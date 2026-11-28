export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function request(path, { method = 'GET', body } = {}) {
  const response = await fetch(`/api/${path}`, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: body === undefined
      ? { Accept: 'application/json' }
      : { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new ApiError(response.status, data?.code, data?.message)
  }
  return data
}

async function requestSession(path, options) {
  const data = await request(path, options)
  const user = data?.user
  if (user === null || (typeof user?.username === 'string' && ['owner', 'viewer'].includes(user.role))) {
    return user
  }
  throw new Error('Invalid session response')
}

async function requestTrip(options) {
  const data = await request('trip', options)
  if (data?.trip?.schemaVersion !== 1 || !Array.isArray(data.trip.items) || data.version == null) {
    throw new Error('Invalid trip response')
  }
  return data
}

export const getSession = () => requestSession('session')
export const logIn = (body) => requestSession('login', { method: 'POST', body })
export const logOut = () => requestSession('logout', { method: 'POST', body: {} })
export const getTrip = () => requestTrip()
export async function getWeather() {
  const data = await request('weather')
  if (!Array.isArray(data?.days) || typeof data.today !== 'string') throw new Error('Invalid weather response')
  return data
}

export const changeTrip = (expectedVersion, operation) => requestTrip({
  method: 'PATCH',
  body: { expectedVersion, operation },
})
