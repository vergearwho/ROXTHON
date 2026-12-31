import { expect, test } from '@playwright/test';

test('loads ROXTHON foundation shell without runtime errors', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');

  await expect(page).toHaveTitle('ROXTHON');
  await expect(page.getByRole('heading', { name: 'ROXTHON' })).toBeVisible();
  await expect(
    page.getByText('Fighting on Another LeveL With The Imagination of Freak'),
  ).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
