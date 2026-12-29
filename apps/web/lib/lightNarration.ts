/** Everything Pixi says in the Light chapter, in lesson order. `narration/light-and-mirrors.srt` is written from this. */
import { createLightState, currentStep, LIGHT_GUIDES, LIGHT_STAGES, LIGHT_STEPS, reduceLight, type DoStep, type LightStage, type LightState } from './lightLesson';
import { lightView } from './lightView';

/** What matters now: for the start of a step, and for Repeat. */
export function linesNow(state: LightState): string[] {
  const step = currentStep(state);
  if (!step) return [lightView(state).instruction];
  if (state.notice) return state.settled ? [state.notice.text] : [state.notice.text, step.ask];
  if (step.kind === 'watch') return state.beat === 0 ? [step.ask, step.beats[0]!] : [step.beats[state.beat]!];
  return state.progress[state.stage] === 0 && state.reached.length === 0 ? [LIGHT_GUIDES[state.stage].question, step.ask] : [step.ask];
}

/** What to say after something happened. */
export function linesAfter(before: LightState, next: LightState): string[] {
  if (next.stage !== before.stage || next.progress !== before.progress || next.beat !== before.beat) return linesNow(next);
  return next.notice && next.notice !== before.notice ? [next.notice.text] : [];
}

/** The replies while the things of a step are tried, in every order. */
function repliesTo(step: DoStep, stage: LightStage, index: number): string[] {
  const fresh = createLightState();
  const said: string[] = [];
  const seen = new Set<string>();
  const visit = (state: LightState) => {
    for (const { id } of step.goals) {
      const next = reduceLight(state, { type: 'reach', step: step.id, goal: id });
      if (next === state) continue;
      said.push(next.notice!.text);
      const key = [...next.reached].sort().join();
      if (!next.settled && !seen.has(key)) visit(next);
      seen.add(key);
    }
  };
  visit({ ...fresh, stage, progress: { ...fresh.progress, [stage]: index } });
  return said.filter(text => text !== step.done);
}

/** The last words, which count the stops where Pixi helped. */
function endings(): string[] {
  const fresh = createLightState();
  const ended: LightState = { ...fresh, stage: 'mission', progress: { ...fresh.progress, mission: LIGHT_STEPS.mission.length } };
  return [0, ...LIGHT_STAGES.keys()].map((_, count) => lightView({ ...ended, helped: LIGHT_STAGES.slice(0, count) }).instruction);
}

export function lightScript(): string[] {
  const lines = LIGHT_STAGES.flatMap(stage => [
    LIGHT_GUIDES[stage].question,
    ...LIGHT_STEPS[stage].flatMap((step, index) => {
      if (step.kind === 'watch') return [step.ask, ...step.beats];
      if (step.kind === 'choice') return [step.ask, ...step.options.map(({ reply }) => reply)];
      return [step.ask, ...Object.values(step.hints), ...repliesTo(step, stage, index), step.done];
    }),
    ...(stage === 'mission' ? endings() : [LIGHT_GUIDES[stage].found]),
  ]);
  return [...new Set(lines)];
}
