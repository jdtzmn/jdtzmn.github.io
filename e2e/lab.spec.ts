import { expect, test } from '@playwright/test';

test('the dev-only lab is not served by the production build', async ({
  page,
}) => {
  const response = await page.goto('/lab');
  expect(response?.status()).toBe(404);
});
