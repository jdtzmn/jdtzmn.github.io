import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('all pages render', async ({ page }) => {
  for (const path of ['/', '/work/', '/about/', '/writing/']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Primary' }),
    ).toBeVisible();
  }
});

test('has no detectable accessibility violations', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === 'no-js', 'axe-core needs JavaScript');
  await page.goto('/');
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
