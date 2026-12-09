import { defineConfig } from 'astro/config';
import tailwind from '@astrojs/tailwind';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://prasanthprince.supercx.in',
  integrations: [tailwind(), sitemap()],
  build: { format: 'directory' },
});
