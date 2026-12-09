import { readFile } from 'node:fs/promises';
import { validateTrip } from '../shared/trip.mjs';

export function createFileStore(path) {
  return { read: async () => validateTrip(JSON.parse(await readFile(path, 'utf8'))) };
}
