import { expect, test, type Page } from '@playwright/test';
import { CARRYING, knobAt, middleOf, spotMiddle } from '../../apps/web/lib/light-lab/lessonView';
import { narrationKey } from '../../apps/web/lib/narrationKey';
import { STAND_BACK } from '../../apps/web/lib/light-lab/stations';
import { LIGHT_GUIDES, LIGHT_STAGES, LIGHT_STEPS, type CarryStep, type ChoiceStep, type HandleStep, type LightStage } from '../../apps/web/lib/lightLesson';
import { addFakeHeadset } from './fakeHeadset';

const PAGE = '/labs/light-and-mirrors';
const root = (page: Page) => page.getByTestId('light-lesson');
const read = async (page: Page, name: string) => (await root(page).getAttribute(name)) ?? '';
const SHOTS = process.env.LIGHT_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  return problems;
}

/** In VR both eyes are drawn, so draw calls count both and triangles are compared per eye. */
async function withinBudget(page: Page, where: string, eyes = 1) {
  await page.waitForTimeout(1250);
  const [draws, triangles] = [Number(await read(page, 'data-render-draw-calls')), Number(await read(page, 'data-render-triangles'))];
  console.log(`${where}: draw calls ${draws}, triangles ${triangles}`);
  expect(draws).toBeGreaterThan(0);
  expect(draws, where).toBeLessThanOrEqual(120);
  expect(triangles / eyes, where).toBeLessThanOrEqual(250_000);
}

type Spot2 = [number, number];
/** Settings to try, in order: one in each place while exploring, or the right one. */
const goals = (step: HandleStep) => step.visit?.map(({ from, to }) => (Math.max(from, step.range[0]) + Math.min(to, step.range[1])) / 2) ?? [step.right];
const shareOf = (step: HandleStep, value: number) => (value - step.range[0]) / (step.range[1] - step.range[0]);

/** Drags the knob with the mouse along its line, through every setting the step needs, as a child would. */
async function dragStep(page: Page, step: HandleStep, between: (n: number) => Promise<void>) {
  await page.waitForTimeout(1100); // the page says once a second where the knob is
  const box = (await page.locator('canvas').first().boundingBox())!;
  const [grip, from, to] = (await read(page, 'data-handle-at')).split(' ').map(pair => pair.split(',').map(Number) as Spot2) as [Spot2, Spot2, Spot2];
  const covered = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, [box.x + grip[0] * box.width, box.y + grip[1] * box.height]);
  expect(covered, `${step.id}: no panel covers the knob`).toBe('CANVAS');
  await page.mouse.move(box.x + grip[0] * box.width, box.y + grip[1] * box.height);
  await page.mouse.down();
  for (const [n, value] of goals(step).entries()) {
    const share = shareOf(step, value) - shareOf(step, step.start);
    await page.mouse.move(box.x + (grip[0] + (to[0] - from[0]) * share) * box.width, box.y + (grip[1] + (to[1] - from[1]) * share) * box.height, { steps: 12 });
    await page.waitForTimeout(160);
    await between(n);
  }
  await page.mouse.up();
  await page.waitForTimeout(100);
}
/** Picks each thing up with the mouse and drops it where it belongs, first letting one go in mid air. */
async function carryStep(page: Page, step: CarryStep, between: (n: number) => Promise<void>) {
  const box = (await page.locator('canvas').first().boundingBox())!;
  const places = async (name: string) => Object.fromEntries((await read(page, name)).split(' ').filter(Boolean).map(entry => {
    const [id, at] = entry.split(':') as [string, string];
    const [x, y] = at.split(',').map(Number) as Spot2;
    return [id, [box.x + x * box.width, box.y + y * box.height] as Spot2];
  }));
  for (const [n, { id, belongs }] of step.items.entries()) {
    await page.waitForTimeout(1100); // the page says once a second where things are
    const [items, spots] = [await places('data-items-at'), await places('data-spots-at')];
    const [from, to] = [items[id]!, spots[belongs ?? step.spots[0]!.id]!];
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, from), `${step.id}: no panel covers the ${id}`).toBe('CANVAS');
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, to), `${step.id}: no panel covers where the ${id} goes`).toBe('CANVAS');
    if (n === 0) {
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.93, box.y + box.height * 0.3, { steps: 6 });
      await page.mouse.up();
      expect(await read(page, 'data-step'), `${step.id}: letting go in the air changes nothing`).toBe(step.id);
      expect(await read(page, 'data-placed')).not.toContain(`${step.id}:${id}`);
    }
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 6 });
    await page.waitForTimeout(250);
    if (n === 0) await between(9);
    await page.mouse.move(...to, { steps: 6 });
    await page.waitForTimeout(150);
    await page.mouse.up();
    await page.waitForTimeout(150);
    if (n < step.items.length - 1) await between(n);
  }
}
/** Puts each thing in place with buttons alone. */
async function pressCarry(page: Page, step: CarryStep) {
  // Where places are filled in order, the right button changes with each place.
  const order = step.fill ? step.spots.map(({ id }) => step.items.find(({ belongs }) => belongs === id)!) : step.items;
  for (const { label, belongs } of order) {
    await page.getByRole('button', { name: step.fill || step.spots.length === 1 ? label : step.spots.find(({ id }) => id === belongs)!.label, exact: true }).click();
    await page.waitForTimeout(60);
  }
}
/** Does a knob step with its two buttons alone. */
async function pressStep(page: Page, step: HandleStep, between: () => Promise<void> = async () => undefined) {
  for (const value of goals(step)) {
    for (let press = 0; press < 14 && (await read(page, 'data-step')) === step.id; press += 1) {
      const away = value - Number(await read(page, 'data-setting'));
      if (Math.abs(away) <= step.nudge * 0.51 && step.visit) break;
      await page.getByRole('button', { name: step.buttons[away > 0 ? 0 : 1], exact: true }).click();
      if (press === 0) await between();
    }
  }
}

async function playStop(page: Page, stage: LightStage, by: 'mouse' | 'buttons') {
  let n = 0;
  for (const step of LIGHT_STEPS[stage]) {
    await expect(root(page)).toHaveAttribute('data-step', step.id);
    await page.waitForTimeout(700); // the fade, and the guard against double presses
    if (by === 'mouse') await shot(page, `${stage}-${n}`);
    if (step.kind === 'choice') {
      const wrong = step.correct && step.options.find(({ id }) => id !== step.correct);
      if (wrong && by === 'mouse') {
        await page.getByRole('button', { name: wrong.label, exact: true }).click();
        await expect(root(page)).toHaveAttribute('data-tone', 'error');
        await expect(root(page)).toHaveAttribute('data-step', step.id);
        await shot(page, `${stage}-${n}-wrong`);
      }
      const option = step.options.find(({ id }) => id === step.correct) ?? step.options[0]!;
      await page.getByRole('button', { name: option.label, exact: true }).click();
    } else if (step.kind === 'carry') {
      if (by === 'mouse') await carryStep(page, step, at => shot(page, `${stage}-${n}-put${at}`));
      else await pressCarry(page, step);
    } else if (by === 'mouse') await dragStep(page, step, at => shot(page, `${stage}-${n}-drag${at}`));
    else await pressStep(page, step, () => shot(page, `${stage}-${n}-press`));
    if (step.evidence) await expect(root(page), step.id).toHaveAttribute('data-evidence', new RegExp(step.evidence));
    await expect(root(page)).toHaveAttribute('data-tone', 'info');
    n += 1;
  }
  await page.waitForTimeout(900);
  if (by === 'mouse') await shot(page, `${stage}-done`);
}

/** Gets to a bench quickly with the ordinary buttons; the other half of the lesson has its own test. */
async function skipTo(page: Page, goal: LightStage) {
  for (const stage of LIGHT_STAGES) {
    if (stage === goal) return;
    for (const step of LIGHT_STEPS[stage]) {
      await expect(root(page)).toHaveAttribute('data-step', step.id);
      await page.waitForTimeout(500); // the guard against double presses
      if (step.kind === 'choice') {
        const option = step.options.find(({ id }) => id === step.correct) ?? step.options[0]!;
        await page.getByRole('button', { name: option.label, exact: true }).click();
      } else if (step.kind === 'carry') await pressCarry(page, step);
      else await pressStep(page, step);
    }
    await page.getByRole('button', { name: 'Continue' }).first().click();
  }
}

/** Three activities to a test, so that the tests can run side by side. */
const PARTS: readonly (readonly LightStage[])[] = [0, 3, 6, 9].map(first => LIGHT_STAGES.slice(first, first + 3));

for (const [part, stages] of PARTS.entries()) for (const by of ['mouse', 'buttons'] as const) {
  test(`activities ${part * 3 + 1} to ${part * 3 + 3} can be played in the browser with the ${by}`, async ({ page }) => {
    test.setTimeout(300_000);
    const problems = watch(page);
    await page.goto(PAGE);
    await expect(root(page)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
    if (part === 0 && by === 'mouse') { await withinBudget(page, 'opening'); await shot(page, 'opening'); }
    await page.getByRole('button', { name: /browser|start|begin/i }).first().click();
    await skipTo(page, stages[0]!);
    for (const stage of stages) {
      await expect(root(page)).toHaveAttribute('data-stage', stage);
      await playStop(page, stage, by);
      if (stage === 'mission') break;
      if (by === 'mouse') await withinBudget(page, stage);
      await page.getByRole('button', { name: 'Continue' }).first().click();
    }
    if (part === 3) {
      await expect(page.getByText('You are a Light Explorer!').first()).toBeVisible();
      await page.getByRole('button', { name: 'Play again' }).click();
      await expect(root(page)).toHaveAttribute('data-stage', 'travel');
      await expect(root(page)).toHaveAttribute('data-evidence', '');
    }
    expect(problems).toEqual([]);
  });
}

test('a wrong try is explained, help comes after two misses, and restart clears everything', async ({ page }) => {
  test.setTimeout(60_000);
  const problems = watch(page);
  await page.goto(PAGE);
  await expect(root(page)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.getByRole('button', { name: /browser|start|begin/i }).first().click();
  for (const step of LIGHT_STEPS.travel.slice(0, 4)) {
    await expect(root(page)).toHaveAttribute('data-step', step.id);
    await page.waitForTimeout(500);
    if (step.kind === 'handle') await pressStep(page, step);
    else if (step.kind === 'choice') await page.getByRole('button', { name: (step.options.find(({ id }) => id === step.correct) ?? step.options[0]!).label, exact: true }).click();
  }
  await expect(root(page)).toHaveAttribute('data-step', 'card-1');
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: 'Show me' })).toBeDisabled();
  await page.keyboard.press('ArrowRight');
  await expect(root(page)).toHaveAttribute('data-tone', 'error');
  await expect(page.getByTestId('stop-guide')).toContainText('Pull the card towards you.');
  await page.getByRole('button', { name: 'Push card away' }).click();
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(root(page)).toHaveAttribute('data-evidence', /card-1-lined/);
  await page.getByRole('button', { name: 'Restart' }).first().click();
  await page.getByRole('button', { name: /yes|start again|restart/i }).last().click();
  await expect(root(page)).toHaveAttribute('data-evidence', '');
  await expect(root(page)).toHaveAttribute('data-step', 'guess-travel');
  expect(problems).toEqual([]);
});

test('Pixi says the recorded lines in order, checked with a player that makes no sound', async ({ page }) => {
  // Lessons are silent for a test browser, so this one says it is not a test, and every way to make a sound is replaced first.
  await page.addInitScript(() => {
    const ended: (() => void)[] = [];
    class Player {
      state = 'running';
      destination = {};
      resume() { return Promise.resolve(); }
      createGain() { return { gain: { value: 1 }, connect() {} }; }
      decodeAudioData(bytes: ArrayBuffer) { return Promise.resolve(bytes); }
      createBufferSource() {
        return { buffer: null, onended: null as (() => void) | null, connect() {}, stop() {}, start() { ended.push(() => this.onended?.()); } };
      }
    }
    const silent = { cancel() {}, resume() {}, getVoices: () => [], speak() { throw new Error('the computer voice was used'); } };
    Object.assign(window, { AudioContext: Player, webkitAudioContext: Player, Audio: class { constructor() { throw new Error('a clip was missing'); } }, finishLine: () => ended.at(-1)?.() });
    Object.defineProperty(window, 'speechSynthesis', { value: silent });
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
  });
  const problems = watch(page);
  const heard: string[] = [];
  page.on('response', response => { const clip = /narration\/(\w+)\.mp3/.exec(response.url()); if (clip) heard.push(`${clip[1]} ${response.status()}`); });
  const hears = async (lines: readonly string[]) => {
    for (const [n, line] of lines.entries()) {
      await expect.poll(() => heard.length).toBe(n + 1);
      expect(heard[n]).toBe(`${narrationKey(line)} 200`);
      await page.waitForTimeout(150);
      await page.evaluate(() => (window as unknown as { finishLine(): void }).finishLine());
    }
    await page.waitForTimeout(300);
    expect(heard).toHaveLength(lines.length);
    heard.length = 0;
  };
  await page.goto(PAGE);
  await expect(root(page)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  expect(heard).toEqual([]);
  await page.getByRole('button', { name: /browser|start|begin/i }).first().click();
  const [guess, slide] = LIGHT_STEPS.travel as readonly [ChoiceStep, HandleStep];
  await hears([LIGHT_GUIDES.travel.question, guess.ask]);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: guess.options[1]!.label, exact: true }).click();
  await hears([guess.options[1]!.reply, slide.ask]);
  await page.getByRole('button', { name: 'Replay narration' }).click();
  await hears([guess.options[1]!.reply, slide.ask]);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: slide.buttons[1], exact: true }).click();
  await hears(['Good.', 'Now try: hole in line, hole nearer you.']);
  expect(problems).toEqual([]);
});

for (const [part, stages] of PARTS.entries()) test(`activities ${part * 3 + 1} to ${part * 3 + 3} can be played in VR with one controller, on a stand-in headset`, async ({ page }) => {
  test.setTimeout(300_000);
  const problems = watch(page);
  const headset = await addFakeHeadset(page);
  type P = [number, number, number];
  const HAND: P = [0.15, 1.1, -0.2];
  // Room metres from where the child stands. Buttons sit in rows under the panel at (0, 1.95, -1.4), drawn at 0.8 size.
  const button = (across: number): P => [across, 1.548, -1.4];
  /** A picture of what the headset shows, with the page's own panels out of the way. */
  const glance = async (name: string) => {
    if (!SHOTS) return;
    await headset.gaze([0, -0.12, -1]);
    const hide = await page.addStyleTag({ content: '.simulation-experience__hud, [data-testid="stop-guide"], [data-testid="results-board"], .rainwater-action-tray { visibility: hidden }' });
    await shot(page, name);
    await hide.evaluate(node => (node as HTMLElement).remove());
  };
  const press = async (at: P) => { await headset.point(at, HAND); await headset.press(); await headset.letGo(); await page.waitForTimeout(650); };

  await page.goto(PAGE);
  await expect(root(page)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await page.getByRole('button', { name: /VR/ }).first().click();
  await page.waitForTimeout(1500);
  await skipTo(page, stages[0]!); // the page's own buttons still work beside the headset
  await page.waitForTimeout(750); // the fade, and the guard against double presses
  for (const stage of stages) {
    await expect(root(page)).toHaveAttribute('data-stage', stage);
    for (const [n, step] of LIGHT_STEPS[stage].entries()) {
      await expect(root(page)).toHaveAttribute('data-step', step.id);
      if (step.kind === 'choice') {
        if (n === 2) await glance(`vr-${stage}-choice`);
        const index = step.correct ? step.options.findIndex(({ id }) => id === step.correct) : 0;
        await press(button((index - (step.options.length - 1) / 2) * 0.45 * 0.8));
      } else if (step.kind === 'carry') {
        const { homes, spots } = CARRYING[step.id]!;
        const at = ([x, y, z]: readonly [number, number, number], up: number): P => [x, y + up, z - STAND_BACK];
        for (const [turn, { id, belongs }] of step.items.entries()) {
          const [from, to] = [at(homes[id]!.at, middleOf(step.id, id)), at(spots[belongs ?? step.spots[0]!.id]!.at, spotMiddle(step.id))];
          // Picks the first up in the hand, and the next from a distance by pointing.
          const move = (place: P) => (turn % 2 ? headset.point(place, HAND) : headset.point([0, 1, -3], place));
          await move(from);
          await headset.press();
          await move([(from[0] + to[0]) / 2, Math.max(from[1], to[1]) + 0.05, (from[2] + to[2]) / 2]);
          await page.waitForTimeout(250);
          if (turn === 0) await glance(`vr-${stage}-${step.id}`);
          await move(to);
          await page.waitForTimeout(150);
          await headset.letGo();
          await page.waitForTimeout(550);
        }
      } else {
        // Takes hold of the knob itself at one bench, and points at it from a distance at the next.
        const at = (value: number): P => {
          const [x, y, z] = knobAt(step.id, value);
          return [x, y + 0.02, z - STAND_BACK];
        };
        const pointing = n % 2 === 1;
        const move = (to: P) => (pointing ? headset.point(to, HAND) : headset.point([0, 1, -3], to));
        await move(at(step.start));
        await headset.press();
        let before = step.start;
        for (const [turn, value] of goals(step).entries()) {
          for (const share of [0.5, 1]) await move(at(before + (value - before) * share));
          before = value;
          if (turn === 0) await glance(`vr-${stage}-${step.id}`);
        }
        await headset.letGo();
        await page.waitForTimeout(550);
      }
      if (step.evidence) await expect(root(page), step.id).toHaveAttribute('data-evidence', new RegExp(step.evidence));
    }
    await glance(`vr-${stage}-done`);
    await withinBudget(page, `VR ${stage}`, 2);
    if (stage === 'mission') break;
    await press(button(stage === 'travel' ? -0.36 : 0)); // next, restart, exit; or back, next, restart
  }
  await expect(root(page)).toHaveAttribute('data-stage', PARTS[part + 1]?.[0] ?? 'mission');
  if (part === 3) await expect(root(page)).toHaveAttribute('data-evidence', /mission-complete/);
  expect(problems).toEqual([]);
});
