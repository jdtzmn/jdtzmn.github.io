import { defineConfig } from 'astro/config';
import { site } from './src/site';

export default defineConfig({
  site: site.url,
  output: 'static',
});
