export const itemKinds = ['activity', 'meal', 'transit', 'stay', 'shopping', 'flight'];
const itemFields = ['id', 'date', 'kind', 'title', 'time', 'place', 'notes', 'status', 'options', 'flight', 'mapUrl'];
const textLimits = { title: 150, place: 200, notes: 2500 };
const itemIdPattern = /^[a-zA-Z0-9_-]{1,80}$/;
const initialChecklist = [
  ['exchange-yen', '換日幣'],
  ['visit-japan-web', '填VJW'],
  ['travel-insurance', '買旅遊險'],
  ['travel-registration', '填寫外交部出國申請'],
  ['esim', '買E-Sim'],
];

export function withDefaultChecklist(trip) {
  return trip.checklist === undefined
    ? { ...trip, checklist: initialChecklist.map(([id, title]) => ({ id, title, completed: false })) }
    : trip;
}

function invalid(message, status = 400, code = 'invalid_trip') {
  throw Object.assign(new Error(message), { status, code });
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const isTime = (value) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

function isMapUrl(value) {
  if (!isText(value, 2048)) return false;
  const url = URL.parse(value);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  if (['maps.app.goo.gl', 'maps.google.com'].includes(url.hostname)) return true;
  return ['google.com', 'www.google.com', 'goo.gl'].includes(url.hostname) && /^\/maps(?:\/|$)/.test(url.pathname);
}

function isTripOption(option) {
  return isText(option, 200) || (isObject(option) && Object.keys(option).every((key) => ['title', 'mapUrl', 'notes'].includes(key)) &&
    isText(option.title, 200) && (option.mapUrl === undefined || isMapUrl(option.mapUrl)) &&
    (option.notes === undefined || isText(option.notes, textLimits.notes)));
}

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
      typeof item.id !== 'string' || !itemIdPattern.test(item.id) ||
      !itemKinds.includes(item.kind) || !isText(item.title, textLimits.title)) invalid('請填寫有效的行程名稱與類型。');
  if (!isDate(item.date) || item.date < trip.startDate || item.date > trip.endDate) invalid('日期須在這次旅程的範圍內。');
  if (item.time !== undefined && !isTime(item.time)) invalid('請使用 HH:mm 的時間格式。');
  for (const key of ['place', 'notes']) {
    if (item[key] !== undefined && !isText(item[key], textLimits[key])) invalid('地點或備註超出長度限制。');
  }
  if (item.status !== undefined && !['reservation-required', 'optional'].includes(item.status)) invalid('行程狀態無效。');
  if (item.mapUrl !== undefined && !isMapUrl(item.mapUrl)) invalid('請提供有效的 Google 地圖連結。');
  if (item.options !== undefined && (!Array.isArray(item.options) || item.options.length > 20 ||
      !item.options.every(isTripOption))) invalid('請輸入有效的備選項目。');
  if (item.kind === 'flight') validateFlight(item.flight);
  else if (item.flight !== undefined) invalid('一般行程不可包含航班資料。');
}

function normalizeChecklistItem(item) {
  if (!isObject(item) || !Object.keys(item).every((key) => ['id', 'title', 'completed'].includes(key)) ||
      typeof item.id !== 'string' || !itemIdPattern.test(item.id) ||
      !isText(item.title, textLimits.title) || typeof item.completed !== 'boolean') invalid('行前確認項目格式有誤。');
  return { id: item.id, title: item.title.trim(), completed: item.completed };
}

function validateSupplements(groups) {
  if (!Array.isArray(groups) || groups.length > 20) invalid('補充資料格式有誤。');
  const ids = new Set();
  for (const group of groups) {
    if (!isObject(group) || !Object.keys(group).every((key) => ['id', 'title', 'places'].includes(key)) ||
        typeof group.id !== 'string' || !itemIdPattern.test(group.id) || ids.has(group.id) ||
        !isText(group.title, textLimits.title) || !Array.isArray(group.places) || !group.places.length ||
        group.places.length > 20 || !group.places.every(isTripOption)) invalid('補充分組格式有誤。');
    ids.add(group.id);
  }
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
  if (trip.checklist !== undefined) {
    if (!Array.isArray(trip.checklist) || trip.checklist.length > 1000) invalid('行前確認清單格式有誤。');
    const checklistIds = new Set();
    for (const item of trip.checklist) {
      const { id } = normalizeChecklistItem(item);
      if (checklistIds.has(id)) invalid('行前確認項目 ID 重複。');
      checklistIds.add(id);
    }
  }
  if (trip.supplements !== undefined) validateSupplements(trip.supplements);
  return trip;
}

export function displayTrip(source) {
  const { schemaVersion, title, startDate, endDate, items, checklist, supplements } = withDefaultChecklist(validateTrip(source));
  const leg = ({ place, time, terminal }) => ({ place, time, terminal });
  return {
    schemaVersion, title, startDate, endDate, checklist,
    ...(supplements === undefined ? {} : { supplements }),
    items: items.map((item) => {
      if (!item.flight) return item;
      const { direction, number, airline, departure, arrival } = item.flight;
      return { ...item, flight: { direction, number, airline, departure: leg(departure), arrival: leg(arrival) } };
    }),
  };
}
