import {
  createLightState, currentStep, LIGHT_GUIDES, LIGHT_STAGES, LIGHT_STEPS, nextSpot, reduceLight, type LightState, type LightStep,
} from './lightLesson';

/**
 * What Pixi says aloud. Every line is a recorded clip, so the voice says the words on the panel with two differences:
 * numbers that change with the knob are only shown, and "Press Continue" is left out because the headset calls it Next.
 */
const MEASURED = /^(?:Light comes in at|The shadow is) \d+ (?:degrees|cm tall)\. /;

/** The reply to what the child just did, in clips. */
function replyLines(text: string, step: LightStep | null): string[] {
  const said = text.replace(MEASURED, '');
  // Finishing an exploring step says what this thing did, then what to do with all the results.
  const done = step && step.kind !== 'choice' && said !== step.done && said.endsWith(` ${step.done}`) ? step.done : null;
  if (done) return [said.slice(0, -done.length - 1), done];
  return said.split(/ (?=Now try: )/);
}

/** What to do now: the step in hand, or what this activity showed and what comes next. */
function askLines(state: LightState): string[] {
  const step = currentStep(state);
  const guide = LIGHT_GUIDES[state.stage];
  if (!step) return [guide.found, guide.next].filter(Boolean);
  return step.kind === 'carry' && step.fill ? [step.ask, nextSpot(state, step)!.label] : [step.ask];
}

/** Everything that matters now, for the start of an activity and for Replay. */
export function linesNow(state: LightState): string[] {
  const fresh = state.progress[state.stage] === 0 && !state.notice;
  // The reply on the panel may belong to the step just finished.
  const finished = LIGHT_STEPS[state.stage][state.progress[state.stage] - 1] ?? null;
  const reply = state.notice ? replyLines(state.notice.text, finished) : [];
  return [...(fresh ? [LIGHT_GUIDES[state.stage].question] : reply), ...askLines(state)];
}

/** What to say after the child does something. Empty while a knob is only moving. */
export function linesAfter(before: LightState, next: LightState): string[] {
  if (before.stage !== next.stage || (next.notice === null && next.progress !== before.progress)) return linesNow(next);
  if (!next.notice || next.notice === before.notice) return [];
  const step = currentStep(before);
  const reply = replyLines(next.notice.text, step);
  if (currentStep(next) !== step) return [...reply, ...askLines(next)];
  // One more place filled: say what the next place needs.
  const filled = step?.kind === 'carry' && step.fill && Object.keys(next.placed).length > Object.keys(before.placed).length;
  return filled ? [...reply, nextSpot(next, step)!.label] : reply;
}

/** Every line Pixi can say, for the recorder and for the check that each one has a clip. */
export function everyLightLine(): string[] {
  const lines = new Set<string>();
  const add = (more: readonly string[]) => more.forEach(line => lines.add(line));
  const SAMPLES = 600;
  for (const stage of LIGHT_STAGES) {
    const guide = LIGHT_GUIDES[stage];
    add([guide.question, guide.found, guide.next].filter(Boolean));
    LIGHT_STEPS[stage].forEach((step, index) => {
      const fresh = createLightState();
      const here: LightState = { ...fresh, stage, progress: { ...fresh.progress, [stage]: index } };
      add([step.ask]);
      if (step.kind === 'choice') {
        add(step.options.map(({ reply }) => reply));
        return;
      }
      add([step.done]);
      if (step.kind === 'carry') {
        add(step.items.flatMap(({ reply, wrong }) => (wrong ? [reply, wrong] : [reply])));
        if (step.fill) add(step.spots.map(({ label }) => label));
      }
      // Whatever has been explored so far, the reply names what is left.
      const places = step.kind === 'handle' ? step.visit ?? [] : step.items.filter(({ belongs }) => !belongs);
      for (let mask = 0; mask < 2 ** places.length; mask += 1) {
        const seen = Object.fromEntries(places.flatMap(({ id }, i) => (mask & (1 << i) ? [[`${step.id}:${id}`, 1]] : [])));
        const partly = { ...here, seen };
        if (step.kind === 'handle' && step.visit) add(linesAfter(partly, reduceLight(partly, { type: 'let-go' })).slice(0, 2));
        else if (step.kind === 'carry') for (const { id } of places) add(linesAfter(partly, reduceLight(partly, { type: 'put', item: id, spot: step.spots[0]!.id })).slice(0, 2));
      }
      if (step.kind === 'handle' && !step.visit) {
        const [low, high] = step.range;
        for (let i = 0; i <= SAMPLES; i += 1) {
          const miss = step.miss(low + ((high - low) * i) / SAMPLES);
          if (miss) add(replyLines(miss, null));
        }
      }
    });
  }
  return [...lines];
}
