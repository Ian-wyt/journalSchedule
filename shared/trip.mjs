export const itemKinds = ['activity', 'meal', 'transit', 'stay', 'shopping', 'flight'];
const itemFields = ['id', 'date', 'kind', 'title', 'time', 'place', 'notes', 'status', 'options', 'flight'];
const textLimits = { title: 150, place: 200, notes: 2500 };

function invalid(message, status = 400, code = 'invalid_trip') {
  throw Object.assign(new Error(message), { status, code });
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const isTime = (value) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validateFlight(flight) {
  if (!isObject(flight) || !['outbound', 'return'].includes(flight.direction) ||
      !isText(flight.number, 24) || !isText(flight.airline, 100)) invalid('航班資料格式有誤。');

  for (const leg of [flight.departure, flight.arrival]) {
    if (!isObject(leg) || !isText(leg.place, 200) || !isTime(leg.time) ||
        (leg.terminal !== undefined && !isText(leg.terminal, 80))) invalid('航班的機場、航廈或時間格式有誤。');
  }
}

function validateItem(item, trip) {
  if (!isObject(item) || !Object.keys(item).every((key) => itemFields.includes(key)) ||
      typeof item.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(item.id) ||
      !itemKinds.includes(item.kind) || !isText(item.title, textLimits.title)) invalid('請填寫有效的行程名稱與類型。');
  if (!isDate(item.date) || item.date < trip.startDate || item.date > trip.endDate) invalid('日期須在這次旅程的範圍內。');
  if (item.time !== undefined && !isTime(item.time)) invalid('請使用 HH:mm 的時間格式。');
  for (const key of ['place', 'notes']) {
    if (item[key] !== undefined && !isText(item[key], textLimits[key])) invalid('地點或備註超出長度限制。');
  }
  if (item.status !== undefined && !['reservation-required', 'optional'].includes(item.status)) invalid('行程狀態無效。');
  if (item.options !== undefined && (!Array.isArray(item.options) || item.options.length > 20 ||
      !item.options.every((option) => isText(option, 200)))) invalid('請輸入有效的備選項目。');
  if (item.kind === 'flight') validateFlight(item.flight);
  else if (item.flight !== undefined) invalid('一般行程不可包含航班資料。');
}

export function validateTrip(trip) {
  if (!isObject(trip) || trip.schemaVersion !== 1 || !isText(trip.title, 100) || !isDate(trip.startDate) ||
      !isDate(trip.endDate) || trip.startDate > trip.endDate || !Array.isArray(trip.items) || trip.items.length > 1000) {
    invalid('行程檔格式有誤。');
  }
  const ids = new Set();
  for (const item of trip.items) {
    validateItem(item, trip);
    if (ids.has(item.id)) invalid('行程項目 ID 重複。');
    ids.add(item.id);
  }
  return trip;
}

function normalizeItem(item) {
  if (!isObject(item)) invalid('缺少行程資料。');
  if (!Object.keys(item).every((key) => itemFields.includes(key))) invalid('包含未知的行程欄位。');
  const normalized = {};
  for (const key of itemFields) {
    const value = item[key];
    if (value === undefined || value === null || value === '') continue;
    normalized[key] = typeof value === 'string' && key !== 'id' ? value.trim() : value;
  }
  return normalized;
}

export function applyOperation(trip, operation) {
  if (!isObject(operation) || !['create', 'update', 'delete'].includes(operation.type)) invalid('行程異動無效。');
  const item = operation.type === 'delete' ? null : normalizeItem(operation.item);
  const id = item ? item.id : operation.id;
  const index = trip.items.findIndex((row) => row.id === id);
  const existing = trip.items[index];
  if (item?.kind === 'flight' || existing?.kind === 'flight') invalid('航班資料為唯讀。', 403, 'flight_read_only');
  if (item) validateItem(item, trip);

  const items = [...trip.items];
  switch (operation.type) {
    case 'create':
      if (existing) {
        if (JSON.stringify(normalizeItem(existing)) === JSON.stringify(item)) return trip;
        invalid('此行程 ID 已被使用。', 409, 'duplicate_id');
      }
      items.push(item);
      break;
    case 'update':
      if (!existing) invalid('找不到要修改的行程。', 404, 'item_not_found');
      items[index] = item;
      break;
    case 'delete':
      if (!existing) invalid('找不到要刪除的行程。', 404, 'item_not_found');
      items.splice(index, 1);
      break;
  }
  return validateTrip({ ...trip, items });
}
