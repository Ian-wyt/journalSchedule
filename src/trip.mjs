const monthDay = new Intl.DateTimeFormat('zh-TW', { month: 'long', day: 'numeric', timeZone: 'UTC' })
const weekday = new Intl.DateTimeFormat('zh-TW', { weekday: 'long', timeZone: 'UTC' })

const asDate = (iso) => new Date(`${iso}T00:00:00Z`)

export const supplementView = 'supplements'

export const formatDate = (date) => monthDay.format(asDate(date))
export const formatWeekday = (date) => weekday.format(asDate(date))

export function tripDates(start, end) {
  const dates = []
  const day = asDate(start)
  const last = asDate(end)
  while (day <= last) {
    dates.push(day.toISOString().slice(0, 10))
    day.setUTCDate(day.getUTCDate() + 1)
  }
  return dates
}

export const kindLabels = {
  activity: '活動',
  meal: '餐飲',
  transit: '交通',
  stay: '住宿',
  shopping: '購物',
  flight: '航班',
}

export const statusLabels = {
  'reservation-required': '待訂位',
  optional: '備選',
}

export const directionLabels = { outbound: '去程', return: '回程' }
