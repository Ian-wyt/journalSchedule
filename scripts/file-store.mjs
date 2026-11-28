import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { validateTrip } from '../shared/trip.mjs';

const versionOf = (text) => createHash('sha256').update(text).digest('hex');

export function createFileStore(path) {
  let writes = Promise.resolve();
  async function read() {
    const text = await readFile(path, 'utf8');
    return { trip: validateTrip(JSON.parse(text)), version: versionOf(text) };
  }

  function save(trip, expectedVersion) {
    const result = writes.then(async () => {
      const current = await read();
      if (current.version !== expectedVersion) {
        throw Object.assign(new Error('行程已有新版本。'), { status: 409, code: 'conflict' });
      }
      const text = `${JSON.stringify(validateTrip(trip), null, 2)}\n`;
      const temporary = `${path}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, text, { flag: 'wx' });
        await rename(temporary, path);
      } finally {
        await unlink(temporary).catch((error) => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
      return { trip, version: versionOf(text) };
    });
    writes = result.catch(() => {});
    return result;
  }

  return { read, save };
}
