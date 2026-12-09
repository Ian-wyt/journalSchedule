import { readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'vite';
import { displayTrip } from '../shared/trip.mjs';
import { importSchedule } from './import-schedule.mjs';

async function tripForBuild() {
  const data = process.env.TRIP_PAGES_DATA_JSON;
  delete process.env.TRIP_PAGES_DATA_JSON;
  if (process.argv.includes('--fixture')) {
    const markdown = await readFile(new URL('../tests/fixtures/synthetic-schedule.md', import.meta.url), 'utf8');
    return importSchedule(markdown, 2026);
  }
  if (!data) throw new Error('Set TRIP_PAGES_DATA_JSON to the trip snapshot before building GitHub Pages.');
  try {
    return JSON.parse(data);
  } catch {
    throw new Error('TRIP_PAGES_DATA_JSON must contain valid JSON.');
  }
}

const trip = displayTrip(await tripForBuild());
const project = await realpath(new URL('../', import.meta.url));
const output = join(project, 'dist-pages');
const existingOutput = await realpath(output).catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (existingOutput && existingOutput !== output) throw new Error('The Pages output must stay inside the project.');

await build({ root: project, mode: 'pages', base: './', publicDir: false, build: { outDir: output, emptyOutDir: true } });
await writeFile(join(output, 'trip.json'), `${JSON.stringify({ trip })}\n`);
