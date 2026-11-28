import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDate, validateTrip } from '../shared/trip.mjs';

const dateHeader = /^(\d{1,2})\/(\d{1,2})\s*[（(][日一二三四五六][）)]$/;
const dateRange = /^(\d{1,2})\/(\d{1,2})\s*[-–－]\s*(\d{1,2})\/(\d{1,2})$/;
const flightLine = /^(去程|回程)[：:]\s*(.+?)\s+(\d{2}:\d{2})\s*(.*?)\s*[（(]([A-Z0-9]+)[）)]\s*->\s*(\d{2}:\d{2})\s+(.+)$/i;
const labeledItem = /^(早餐|午餐|晚餐|甜點|住宿|酒吧|出門時間|和服店|想逛的店)[：:]\s*(.*)$/;
const asDate = (year, month, day) => `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;

function parseFlight(line) {
  const match = flightLine.exec(line);
  if (!match) throw new Error('無法辨識原稿中的航班格式。');
  const [, label, airline, departureTime, departureDetail, number, arrivalTime, arrivalDetail] = match;
  function parseLeg(time, detail) {
    const [, place = detail, terminal] = /^(.*?)(第[一二三四五六七八九\d]+航廈)$/.exec(detail) ?? [];
    return { time, place: place.trim(), ...(terminal ? { terminal } : {}) };
  }
  return {
    label,
    direction: label === '去程' ? 'outbound' : 'return',
    number,
    airline,
    departure: parseLeg(departureTime, departureDetail),
    arrival: parseLeg(arrivalTime, arrivalDetail),
  };
}

function parseItem(line) {
  const [, label, value] = labeledItem.exec(line) ?? [];
  const reservation = /[（(]要訂位[）)]$/.test(line);
  const optional = /^[（(]有空/.test(line);
  const content = (value ?? line).replace(/[（(]要訂位[）)]$/, '').trim();
  const [, time] = /(?:^|\s)(\d{2}:\d{2})(?:\s|$)/.exec(content) ?? [];
  const options = label && ['早餐', '午餐', '晚餐', '甜點'].includes(label) && /\s\/\s|／/.test(content)
    ? content.split(/\s+\/\s+|／/).map((part) => part.trim())
    : undefined;
  let title = options || !content ? label : content.replace(/\s+\d{2}:\d{2}$/, '');
  if (optional) title = title.replace(/^[（(]|[）)]$/g, '');
  const kind = {
    早餐: 'meal', 午餐: 'meal', 晚餐: 'meal', 甜點: 'meal', 酒吧: 'meal',
    住宿: 'stay', 出門時間: 'transit', 想逛的店: 'shopping',
  }[label] ?? (/地鐵|輕軌|^搭.*(?:車|線)/i.test(line) ? 'transit' : 'activity');
  return {
    title, kind,
    ...(time ? { time } : {}),
    ...(reservation ? { status: 'reservation-required' } : optional ? { status: 'optional' } : {}),
    ...(options ? { options } : {}),
  };
}

export function importSchedule(markdown, year) {
  if (!Number.isInteger(year) || year < 1900 || year > 9999) throw new Error('請提供四位數旅程年份。');
  const lines = markdown.split(/\r?\n/).map((line) => line.trim());
  const range = dateRange.exec(lines.find((line) => line.length) ?? '');
  if (!range) throw new Error('原稿第一行應為月/日-月/日的旅程範圍。');
  const startDate = asDate(year, range[1], range[2]);
  const endDate = asDate(year + (Number(range[3]) < Number(range[1]) ? 1 : 0), range[3], range[4]);
  const days = new Map();
  const flights = [];
  let date;

  for (const line of lines.slice(lines.indexOf(range[0]) + 1)) {
    if (!line || /^飛機[：:]$/.test(line)) continue;
    if (/^(去程|回程)[：:]/.test(line) && !date) {
      flights.push(parseFlight(line));
      continue;
    }

    const header = dateHeader.exec(line);
    if (header) {
      date = asDate(Number(endDate.slice(0, 4)) > year && Number(header[1]) < Number(range[1]) ? year + 1 : year, header[1], header[2]);
      if (!isDate(date) || date < startDate || date > endDate || days.has(date)) throw new Error('原稿的日程日期重複或超出範圍。');
      days.set(date, []);
      continue;
    }
    if (!date) throw new Error('一般行程必須出現在日期標題之後。');
    const entries = days.get(date);
    const previous = entries.at(-1);
    if (previous?.title === '出門時間' && line.includes('->')) {
      previous.notes = previous.notes ? `${previous.notes}\n${line}` : line;
    } else if (previous?.title === '想逛的店' && !labeledItem.test(line) && !line.startsWith('(')) {
      previous.options = [...(previous.options ?? []), line];
    } else {
      entries.push(parseItem(line));
    }
  }

  for (const { label, ...flight } of flights) {
    const flightDate = flight.direction === 'outbound' ? startDate : endDate;
    const opposite = flights.find((entry) => entry.direction !== flight.direction);
    flight.departure.place ||= opposite?.arrival.place || '出發機場（原稿未註明）';
    const entries = days.get(flightDate) ?? [];
    const item = { id: `flight-${flight.direction}`, date: flightDate, kind: 'flight', title: `${label}航班`, flight };
    days.set(flightDate, flight.direction === 'outbound' ? [item, ...entries] : [...entries, item]);
  }

  const items = [...days.entries()].sort(([first], [second]) => first.localeCompare(second))
    .flatMap(([day, entries]) => entries.map((item, index) => ({ id: `${day}-${index + 1}`, date: day, ...item })));
  return validateTrip({ schemaVersion: 1, title: '東京旅行手帳', startDate, endDate, items });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [source = 'schedule.md', output = '.local/itinerary.json', year = '2026'] = process.argv.slice(2);
  const trip = importSchedule(await readFile(source, 'utf8'), Number(year));
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(trip, null, 2)}\n`, { flag: 'wx' });
  console.log(`已匯入 ${trip.items.length} 筆行程至 ${output}`);
}
