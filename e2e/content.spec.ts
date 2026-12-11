import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('all chapters are readable without the canvas', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Chapters' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(2);
});

test('has no detectable accessibility violations', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === 'no-js', 'axe-core needs JavaScript');
  await page.goto('/');
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
