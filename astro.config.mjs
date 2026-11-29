import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import vercel from '@astrojs/vercel';
import { loadEnv } from 'vite';

// On Vercel (VERCEL=1 is set by the platform) the Vercel adapter is used;
// locally the standalone Node server keeps `npm run preview` and `npm test` working.
const adapter = process.env.VERCEL ? vercel({ maxDuration: 30 }) : node({ mode: 'standalone' });

export default defineConfig({
  output: 'static',
  adapter,
  integrations: [{
    name: 'ldconnect-env',
    hooks: {
      'astro:config:setup': ({ command, config, updateConfig }) => {
        const mode = command === 'dev' ? 'development' : 'production';
        const loaded = loadEnv(mode, fileURLToPath(config.root), '');
        // The SSR code reads process.env. Preserve environment values supplied by the shell or host.
        for (const [key, value] of Object.entries(loaded)) process.env[key] ??= value;
        if (!config.site && process.env.SITE_URL) updateConfig({ site: process.env.SITE_URL });
      },
    },
  }],
  trailingSlash: 'never',
  build: { format: 'file' },
  compressHTML: true,
  server: { host: true },
});
