import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  webServer: {
    command: 'astro build && astro preview --port 4321 --ignore-lock',
    url: 'http://localhost:4321',
    reuseExistingServer: !process.env['CI'],
  },
  use: { baseURL: 'http://localhost:4321' },
  projects: [
    { name: 'js', use: { browserName: 'chromium' } },
    {
      name: 'no-js',
      use: { browserName: 'chromium', javaScriptEnabled: false },
    },
  ],
});
