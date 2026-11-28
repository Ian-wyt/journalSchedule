import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  server: {
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem,key,pfx}', '**/.git/**', '**/.local/**', '.dev.vars*', 'schedule.md', 'itinerary.json'],
    },
  },
});
