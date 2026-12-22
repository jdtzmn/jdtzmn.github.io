import { defineConfig } from '@playwright/test';

const port = 4322;
const baseURL = `http://localhost:${port}`;
const webServerCommand = process.env['CI']
  ? `astro preview --port ${port} --ignore-lock`
  : `astro build && astro preview --port ${port} --ignore-lock`;

export default defineConfig({
  testDir: 'e2e',
  webServer: {
    command: webServerCommand,
    url: baseURL,
    reuseExistingServer: !process.env['CI'],
  },
  use: { baseURL },
  projects: [
    { name: 'js', use: { browserName: 'chromium' } },
    {
      name: 'no-js',
      use: { browserName: 'chromium', javaScriptEnabled: false },
    },
  ],
});
