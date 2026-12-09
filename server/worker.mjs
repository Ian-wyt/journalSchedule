import { createApi } from './api.mjs';
import { createGitHubStore } from './github-store.mjs';

const handlers = new WeakMap();

function apiFor(env) {
  if (handlers.has(env)) return handlers.get(env);
  const store = createGitHubStore({
    owner: env.TRIP_DATA_OWNER, repo: env.TRIP_DATA_REPO, branch: 'main', path: 'itinerary.json',
    appId: env.TRIP_GITHUB_APP_ID, installationId: env.TRIP_GITHUB_INSTALLATION_ID,
    privateKey: env.TRIP_GITHUB_PRIVATE_KEY,
  });
  const api = createApi({ store });
  handlers.set(env, api);
  return api;
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await apiFor(env)(request);
    } catch {
      return Response.json({ code: 'unavailable', message: '服務暫時無法使用，請稍後再試。' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
      });
    }
  },
};
