import { defineConfig } from 'astro/config';
import { lab } from './src/lab/integration.ts';

export default defineConfig({
  site: 'https://jdtzmn.github.io',
  output: 'static',
  integrations: [lab()],
});
