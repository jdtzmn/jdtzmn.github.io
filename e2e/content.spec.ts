import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('every chapter is reachable from the chapter navigation', async ({
  page,
}) => {
  await page.goto('/');

  await expect(
    page.getByRole('link', { name: 'Skip to content' }),
  ).toHaveAttribute('href', '#main');

  const nav = page.getByRole('navigation', { name: 'Chapters' });
  await expect(nav).toBeVisible();

  const links = nav.getByRole('link');
  const linkCount = await links.count();
  expect(linkCount).toBeGreaterThan(0);

  const sections = page.locator('main section');
  await expect(sections).toHaveCount(linkCount);

  for (let index = 0; index < linkCount; index += 1) {
    const link = links.nth(index);
    const label = await link.textContent();
    const href = await link.getAttribute('href');
    expect(href).toMatch(/^#[a-z0-9-]+$/i);

    if (!href || !label) {
      throw new Error(`Chapter link ${index} is missing an href or label.`);
    }

    const id = href.slice(1);
    const section = page.locator(`#${id}`);
    await expect(section).toBeVisible();
    const heading = section.getByRole('heading').first();
    await expect(heading).toHaveAttribute('id', `${id}-heading`);
    await expect(heading).toHaveText(label);
    expect((await section.innerText()).trim().length).toBeGreaterThan(0);
  }
});

test('chapter headings follow the document hierarchy', async ({ page }) => {
  await page.goto('/');

  const main = page.getByRole('main');
  const sections = main.locator('section');
  const sectionCount = await sections.count();
  expect(sectionCount).toBeGreaterThan(0);

  await expect(main.locator('section > h1')).toHaveCount(1);
  await expect(main.locator('section > h2')).toHaveCount(sectionCount - 1);
  await expect(sections.first().locator(':scope > h1')).toBeVisible();
});

test('404 page links back home', async ({ page }) => {
  const response = await page.goto('/missing-page/');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Return home' })).toHaveAttribute(
    'href',
    '/',
  );
});

test('skip link moves focus to the main content', async ({ page }) => {
  await page.goto('/');

  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Skip to content' }),
  ).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});

test('has no detectable accessibility violations', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === 'no-js', 'axe-core needs JavaScript');
  await page.goto('/');
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
