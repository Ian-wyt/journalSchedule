const monthDay = new Intl.DateTimeFormat('zh-TW', { month: 'long', day: 'numeric', timeZone: 'UTC' })
const yearMonthDay = new Intl.DateTimeFormat('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
const weekday = new Intl.DateTimeFormat('zh-TW', { weekday: 'long', timeZone: 'UTC' })

const asDate = (iso) => new Date(`${iso}T00:00:00Z`)

export const formatDate = (date) => monthDay.format(asDate(date))
export const formatWeekday = (date) => weekday.format(asDate(date))

export function formatTripDates(start, end) {
  const first = yearMonthDay.format(asDate(start))
  if (start === end) return first
  const last = start.slice(0, 4) === end.slice(0, 4)
    ? formatDate(end)
    : yearMonthDay.format(asDate(end))
  return `${first} — ${last}`
}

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

export function editableFields(item) {
  return {
    id: item.id,
    date: item.date,
    kind: item.kind,
    title: item.title ?? '',
    time: item.time ?? '',
    place: item.place ?? '',
    notes: item.notes ?? '',
    status: item.status ?? '',
    options: [...(item.options ?? [])],
  }
}

export function itemFromFields(fields) {
  const item = {
    id: fields.id,
    date: fields.date,
    kind: fields.kind,
    title: fields.title.trim(),
  }
  for (const key of ['time', 'place', 'notes', 'status']) {
    const value = fields[key].trim()
    if (value) item[key] = value
  }
  const options = fields.options.filter((option) => option.trim())
  if (options.length) item.options = options
  return item
}

export function sameEditableItem(left, right) {
  if (!left || !right || left.kind === 'flight' || right.kind === 'flight') return false
  const first = editableFields(left)
  const second = editableFields(right)
  return ['id', 'date', 'kind', 'title', 'time', 'place', 'notes', 'status'].every(
    (key) => first[key] === second[key],
  ) && first.options.length === second.options.length
    && first.options.every((option, index) => option === second.options[index])
}

export function reviewOperation(operation, snapshot) {
  const id = operation.id ?? operation.item.id
  const current = snapshot.trip.items.find((item) => item.id === id)
  const applied = operation.type === 'delete'
    ? !current
    : sameEditableItem(current, operation.item)

  let blocked = ''
  if (current?.kind === 'flight') blocked = '這個項目現在是航班，只能查看。'
  else if (operation.type === 'create' && current && !applied) blocked = '這個項目已存在，請先核對行程中的內容。'
  else if (operation.type === 'update' && !current) blocked = '這個項目已被刪除。你可以將草稿另存為新項目。'

  return { applied, blocked, current }
}
