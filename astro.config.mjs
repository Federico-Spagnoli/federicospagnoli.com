import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';
import vercel from '@astrojs/vercel';

// Il sito resta statico: solo le pagine con `prerender = false`
// (/labs/polaris e /api/consistency/*) girano sul server.
// https://astro.build/config
export default defineConfig({
  site: 'https://federicospagnoli.com',
  adapter: vercel(),
  devToolbar: { enabled: false }, // in locale copriva la barra di /labs/polaris
  vite: {
    plugins: [tailwindcss()],
  },
});
