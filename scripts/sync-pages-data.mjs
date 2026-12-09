import { spawnSync } from 'node:child_process';
import { displayTrip } from '../shared/trip.mjs';

const [sourceRepo, pagesRepo] = process.argv.slice(2);
const repoName = /^[\w.-]+\/[\w.-]+$/;
if (!repoName.test(sourceRepo ?? '') || !repoName.test(pagesRepo ?? '')) {
  throw new Error('Usage: node scripts/sync-pages-data.mjs <data-owner/repo> <site-owner/repo>');
}

const file = spawnSync('gh', ['api', `repos/${sourceRepo}/contents/itinerary.json`], {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
});
if (file.error || file.status !== 0) throw new Error('Unable to read the itinerary through GitHub CLI.');

const { type, encoding, content } = JSON.parse(file.stdout);
if (type !== 'file' || encoding !== 'base64' || typeof content !== 'string') {
  throw new Error('Expected a GitHub file response for itinerary.json.');
}
let source;
try {
  source = JSON.parse(Buffer.from(content, 'base64').toString('utf8'));
} catch {
  throw new Error('The source itinerary must contain valid JSON.');
}
const snapshot = Buffer.from(JSON.stringify(displayTrip(source)), 'utf8');
if (snapshot.length > 48 * 1024) throw new Error('The itinerary snapshot exceeds the GitHub Actions secret size limit.');

const upload = spawnSync('gh', ['secret', 'set', 'TRIP_PAGES_DATA_JSON', '--env', 'production', '--repo', pagesRepo], {
  input: snapshot, stdio: ['pipe', 'inherit', 'inherit'],
});
if (upload.error || upload.status !== 0) throw new Error('Unable to update the GitHub Pages snapshot secret.');
