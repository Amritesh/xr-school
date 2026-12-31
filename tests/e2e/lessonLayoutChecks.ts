import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import sharp from 'sharp';

/**
 * Checks of the shared glass layout (design language, section 9), for any chapter: the 30% limit, a clear middle, no
 * scrolling, nothing cut off, and words that can be read. Under browser automation the chapter puts this on `window.lessonTest`:
 *   work(): number[][]          everything the camera must keep clear, in pixels on the page
 *   pixi(): number[] | null     left, top, right and bottom of Pixi on the page, or null when Pixi is out of view
 *   arrow(): number[] | null    where the arrow is on the page, or null when it is hidden
 * A chapter that opts in to "one side, one glow" (`guided`) is also held to those two rules.
 *   settled(): boolean          the camera is still and any fade is over
 */
export const SIZES = [[858, 877], [1440, 860], [1280, 720], [1024, 768], [820, 1180], [390, 844], [844, 390]] as const;
/** Set LESSON_SHOTS or LIGHT_SHOTS to a folder to keep a picture of each step. */
const SHOTS = process.env.LESSON_SHOTS ?? process.env.LIGHT_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/** What is wrong with the page now, in words, and how much the panels cover. */
export const measure = (page: Page, work = true) => page.evaluate(checkWork => {
  const root = document.querySelector<HTMLElement>('[data-testid=lesson-glass]')!;
  const lesson = root.getBoundingClientRect();
  const panels = [...root.querySelectorAll<HTMLElement>('[data-panel]')];
  const boxes = panels.map(panel => panel.getBoundingClientRect());
  const wrong: string[] = [];
  const covered = boxes.reduce((sum, { width, height }) => sum + width * height, 0) / (lesson.width * lesson.height);
  if (covered > 0.3) wrong.push(`panels cover ${(covered * 100).toFixed(1)}%`);
  const page = document.scrollingElement!;
  if (page.scrollHeight > innerHeight + 1 || page.scrollWidth > innerWidth + 1) wrong.push('the page scrolls');
  for (const box of boxes) if (box.left < 0 || box.top < 0 || box.right > lesson.width + 0.5 || box.bottom > lesson.height + 0.5) wrong.push('a panel leaves the window');
  panels.forEach((panel, i) => {
    for (const node of [panel, ...panel.querySelectorAll<HTMLElement>('*')]) {
      if (node instanceof SVGElement) continue;
      const words = (node.textContent ?? '').trim().slice(0, 40);
      const style = getComputedStyle(node);
      if (/auto|scroll/.test(style.overflowY)) wrong.push(`"${words}" needs scrolling`);
      if (style.overflowY !== 'visible' && (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1)) wrong.push(`"${words}" is cut off`);
      if (![...node.childNodes].some(child => child.nodeType === 3 && child.textContent!.trim())) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const [text, box] = [range.getBoundingClientRect(), boxes[i]!];
      if (text.width === 0) continue; // not shown
      if (text.left < box.left + 3 || text.right > box.right - 3 || text.top < box.top + 2 || text.bottom > box.bottom - 2) wrong.push(`"${words}" leaves its panel`);
      const holder = node.closest('button')?.getBoundingClientRect();
      if (holder && (text.left < holder.left - 0.5 || text.right > holder.right + 0.5 || text.top < holder.top - 0.5 || text.bottom > holder.bottom + 0.5)) wrong.push(`"${words}" leaves its button`);
      if (parseFloat(style.fontSize) < 12) wrong.push(`"${words}" is smaller than 12 px`);
    }
  });
  if (checkWork) {
    for (const [x, y] of (window as never as { lessonTest: { work(): number[][] } }).lessonTest.work()) {
      if (x! < 0 || y! < 0 || x! > lesson.width || y! > lesson.height) wrong.push(`work outside the window at ${x!.toFixed()}, ${y!.toFixed()}`);
      else if (boxes.some(box => x! > box.left && x! < box.right && y! > box.top && y! < box.bottom)) wrong.push(`a panel covers the work at ${x!.toFixed()}, ${y!.toFixed()}`);
    }
  }
  // Pixi may be out of view, but never half behind a panel.
  const { pixi: pixiNow, work: workNow, arrow: arrowNow } = (window as never as { lessonTest: { pixi(): number[] | null; work(): number[][]; arrow(): number[] | null } }).lessonTest;
  const face = root.dataset.guided === undefined ? null : pixiNow();
  // Pixi never stands between the child and the work.
  if (face) for (const at of [...workNow(), arrowNow()]) if (at && at[0]! > face[0]! && at[0]! < face[2]! && at[1]! > face[1]! && at[1]! < face[3]!) wrong.push('Pixi stands in front of the work');
  const pixi = (window as never as { lessonTest: { pixi(): number[] | null } }).lessonTest.pixi();
  if (pixi) for (const box of boxes) {
    const [wide, high] = [Math.min(pixi[2]!, box.right) - Math.max(pixi[0]!, box.left), Math.min(pixi[3]!, box.bottom) - Math.max(pixi[1]!, box.top)];
    if (wide > 3 && high > 3) wrong.push(`Pixi is behind a panel by ${Math.round(100 * wide * high / ((pixi[2]! - pixi[0]!) * (pixi[3]! - pixi[1]!)))}%`);
  }
  // The pop-up is always there; in a guided lesson only for work by hand. Then the arrow is in view as well.
  const guided = root.dataset.guided !== undefined;
  const guide = root.querySelector('[data-testid=lesson-guide], [data-testid=lesson-note]');
  if (guided && root.dataset.step !== 'do') { if (guide) wrong.push('a pop-up stands beside the question'); }
  else if (!guide?.textContent?.trim()) wrong.push('there is no pop-up');
  if (guided) {
    // One thing leads, and nothing else has the bright border.
    const leads = [...root.querySelectorAll<HTMLElement>('[data-lead]')];
    if (leads.length !== 1) wrong.push(`${leads.length} things lead`);
    const bright = (node: Element) => { const { boxShadow, outlineStyle, outlineColor } = getComputedStyle(node); return boxShadow.includes('rgb(255, 195, 0)') || (outlineStyle !== 'none' && outlineColor === 'rgb(255, 195, 0)'); };
    const glowing = [...root.querySelectorAll('*')].filter(node => bright(node) && !node.matches(':focus-visible'));
    if (glowing.length !== 1 || glowing[0] !== leads[0]) wrong.push(`${glowing.length} things glow`);
    const box = leads[0]?.getBoundingClientRect();
    if (!box || box.width < 20 || box.height < 20) wrong.push('what leads is not in view');
    if (root.querySelector('[aria-label="Look back"] :is([class*=acts], [class*=nav])')) wrong.push('the right card has something to press for the task');
  }
  const arrow = (window as never as { lessonTest: { arrow(): number[] | null } }).lessonTest.arrow();
  if (arrow) {
    const [x, y] = arrow as [number, number];
    if (x < 0 || y < 0 || x > lesson.width || y > lesson.height) wrong.push(`the arrow is out of view at ${x.toFixed()}, ${y.toFixed()}`);
    else if (boxes.some(box => x > box.left && x < box.right && y > box.top && y < box.bottom)) wrong.push('a panel covers the arrow');
  }
  return { covered, wrong: [...new Set(wrong)] };
}, work);

const light = (r: number, g: number, b: number) => [r, g, b].reduce((sum, c, i) => sum + [0.2126, 0.7152, 0.0722][i]! * (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4), 0);
/** Words are read against what is really behind them: the glass over the moving scene. So the words are hidden and the picture is measured. */
export async function faint(page: Page): Promise<string[]> {
  const words = await page.evaluate(() => {
    const found: { text: string; colour: number[]; box: number[] }[] = [];
    for (const node of document.querySelectorAll<HTMLElement>('[data-testid=lesson-glass] [data-panel] *')) {
      if (node instanceof SVGElement || ![...node.childNodes].some(child => child.nodeType === 3 && child.textContent!.trim())) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const { left, top, width, height } = range.getBoundingClientRect();
      if (width >= 2 && height >= 2) found.push({ text: node.textContent!.trim().slice(0, 40), colour: getComputedStyle(node).color.match(/[\d.]+/g)!.map(Number), box: [left, top, width, height].map(Math.floor) });
    }
    return found;
  });
  const cover = await page.addStyleTag({ content: '[data-testid=lesson-glass] [data-panel] * { color: transparent !important } [data-testid=lesson-glass] :is(svg, i) { visibility: hidden !important }' });
  const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  await cover.evaluate(node => (node as Element).remove());
  return words.flatMap(({ text, colour, box: [x, y, w, h] }) => {
    const ink = light(colour[0]!, colour[1]!, colour[2]!);
    const ratios: number[] = [];
    for (let row = y!; row < y! + h!; row += 3) for (let column = x!; column < x! + w!; column += 3) {
      const i = (row * info.width + column) * 3;
      const back = light(data[i]!, data[i + 1]!, data[i + 2]!);
      ratios.push((Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05));
    }
    // One place in fifty may be a passing edge.
    const worst = ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 50)]!;
    return worst < 4.5 ? [`"${text}" is hard to read: contrast ${worst.toFixed(1)}`] : [];
  });
}

/** Checks one moment of a lesson as it is, with the cards open, and with everything behind More. Turn `deep` off for passing moments. */
export async function checkMoment(page: Page, name: string, { stage = '', deep = true, detailed = false } = {}) {
  const { width, height } = page.viewportSize()!;
  const lesson = page.getByTestId('lesson-glass');
  const problems: string[] = [];
  let most = 0;
  const check = async (what: string) => {
    const { covered, wrong } = await measure(page);
    most = Math.max(most, covered);
    problems.push(...wrong.map(words => `${width}x${height} ${what}: ${words}`));
  };
  const picture = async (more = '') => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}x${height}-${stage}-${name.replace(/\W+/g, '-')}${more}.jpg`, type: 'jpeg', quality: 80 }); };
  await check(name);
  if (deep) {
    await picture();
    problems.push(...(await faint(page)).map(words => `${width}x${height} ${name}: ${words}`));
    if ((await lesson.getAttribute('data-kind')) === 'cards') {
      const opener = page.getByRole('button', { name: /^(Show more|My notes \()/ });
      while (await opener.count()) await opener.first().click();
      await check(`${name}, open`);
    } else {
      await page.getByRole('button', { name: 'More', exact: true }).click();
      await check(`${name}, more`);
      if (detailed) await picture('-more');
      await lesson.getByTestId('stage-title').click();
      await check(`${name}, findings`);
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await page.getByRole('button', { name: 'Close', exact: true }).click();
    }
  }
  return { problems, most };
}
