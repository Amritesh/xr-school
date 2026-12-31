import { expect, test, type Page } from '@playwright/test';

type Lesson = { pollenTest: { world(): { look(): number; lighten(): void } | null; info(): { triangles: number } } };
const look = (page: Page) => page.evaluate(() => (window as never as Lesson).pollenTest.world()?.look());
const triangles = (page: Page) => page.evaluate(() => (window as never as Lesson).pollenTest.info().triangles);
const open = async (page: Page) => {
  await page.goto('/labs/plant-pollination');
  await expect(page.getByTestId('pollen-lesson')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
};

test('the finer things come after the lesson is ready, and a slow device gets simpler ones step by step', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', message => { if (message.type() === 'error' && !/favicon|404/.test(message.text())) problems.push(message.text()); });
  await open(page);
  await expect.poll(() => look(page), { timeout: 30_000 }).toBeLessThan(2);
  await page.waitForTimeout(500);
  const fine = await triangles(page);
  for (const level of [1, 2, 2]) {
    if ((await look(page))! < level || level === 2) await page.evaluate(() => (window as never as Lesson).pollenTest.world()!.lighten());
    await expect.poll(() => look(page)).toBe(level);
    await page.waitForTimeout(300);
  }
  expect(await triangles(page)).toBeLessThan(fine);
  expect(problems).toEqual([]);
});

test('without the finer things the lesson goes on with the simple garden', async ({ page }) => {
  await page.route('**/close-ups*', route => route.abort());
  await open(page);
  await page.getByRole('button', { name: /explore in browser/i }).first().click();
  await page.waitForTimeout(3_000);
  expect(await look(page)).toBe(2);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Some of the scenery did not load')).toHaveCount(0);
});
