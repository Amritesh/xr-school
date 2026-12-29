import {
  createSocketAssembly,
  emptySockets,
  isAssemblyFull,
  isAssemblySolved,
  pickPiece,
  placePiece,
  removePiece,
  type AssemblyRejection,
  type AssemblyState,
} from '@xr-school/simulation-runtime';

export const RAINWATER_STAGES = [
  'rainy-day',
  'drought',
  'rooftop',
  'filter',
  'school',
  'recharge',
  'storm',
  'summer',
  'finale',
] as const;
export type RainwaterStageId = (typeof RAINWATER_STAGES)[number];

export const RAINWATER_GOAL_LITRES = 10_000;
export const STAGE_LITRES = { rooftop: 1250, filter: 1250, school: 2500, recharge: 1500 };
export const STORM_MAX_LITRES = 3500;
export const SUMMER_NEEDS = { garden: 2500, animals: 2000, cleaning: 1500 };
export const SUMMER_STEP_LITRES = 500;

export type SummerTarget = keyof typeof SUMMER_NEEDS;
export type DroughtOption = 'drain' | 'road' | 'collect';
export type AssemblyStageId = 'rooftop' | 'filter' | 'school' | 'recharge';

export type AssemblyInput =
  | { kind: 'pick'; pieceId: string }
  | { kind: 'place'; socketId: string }
  | { kind: 'remove'; socketId: string };

export type RainwaterAction =
  | { type: 'continue' }
  | { type: 'back' }
  | { type: 'observe' }
  | { type: 'choose'; option: DroughtOption }
  | { type: 'assembly'; action: AssemblyInput }
  | { type: 'open-first-flush' }
  | { type: 'storm-finished'; routedLitres: number }
  | { type: 'retry-storm' }
  | { type: 'restart' }
  | { type: 'allocate'; target: SummerTarget }
  | { type: 'try-drinking' };

export interface RainwaterState {
  readonly stage: RainwaterStageId;
  readonly observedRunoff: boolean;
  readonly choseCollect: boolean;
  readonly assemblies: Readonly<Record<AssemblyStageId, AssemblyState>>;
  readonly firstFlushOpen: boolean;
  readonly stormBestLitres: number | null;
  readonly allocated: Readonly<Record<SummerTarget, number>>;
  readonly feedback: string | null;
  /** `error` for a mistake or a refusal (shown red), `info` for a neutral note. */
  readonly feedbackTone: FeedbackTone | null;
}

export type FeedbackTone = 'error' | 'info';

/** What the panel should show under the prompt, and how. */
export interface RainwaterNotice {
  readonly text: string;
  readonly tone: FeedbackTone;
}

const SAFETY_MESSAGE =
  'Filtered rainwater is not safe to drink until it has had proper treatment and testing.';

const TAKE_OFF_HINT = 'Take the layers off from the top, then build again.';

const litres = (value: number) => value.toLocaleString('en-US');

export function createRainwaterState(): RainwaterState {
  return {
    stage: 'rainy-day',
    observedRunoff: false,
    choseCollect: false,
    firstFlushOpen: false,
    stormBestLitres: null,
    allocated: { garden: 0, animals: 0, cleaning: 0 },
    feedback: null,
    feedbackTone: null,
    assemblies: {
      rooftop: createSocketAssembly({
        pieces: {
          'gutter-1': 'gutter',
          'gutter-2': 'gutter',
          'gutter-3': 'gutter',
          'gutter-4': 'gutter',
        },
        sockets: [
          { id: 'gutter-socket-1' },
          { id: 'gutter-socket-2' },
          { id: 'gutter-socket-3' },
          { id: 'gutter-socket-4' },
        ],
      }),
      filter: createSocketAssembly({
        pieces: { stones: 'stones', sand: 'sand', charcoal: 'charcoal' },
        sockets: [
          { id: 'filter-top', solutionKind: 'stones' },
          { id: 'filter-middle', solutionKind: 'sand' },
          { id: 'filter-bottom', solutionKind: 'charcoal' },
        ],
        stackOrder: ['filter-bottom', 'filter-middle', 'filter-top'],
      }),
      school: createSocketAssembly({
        pieces: {
          'school-gutter': 'gutter',
          'school-pipe': 'pipe',
          'school-tank': 'tank',
        },
        sockets: [
          { id: 'school-gutter-socket', solutionKind: 'gutter' },
          { id: 'school-pipe-socket', solutionKind: 'pipe' },
          { id: 'school-tank-socket', solutionKind: 'tank' },
        ],
        matchKinds: true,
      }),
      recharge: createSocketAssembly({
        pieces: {
          'large-stones': 'large-stones',
          'small-stones': 'small-stones',
          'pit-sand': 'sand',
        },
        sockets: [
          { id: 'pit-bottom', solutionKind: 'large-stones' },
          { id: 'pit-middle', solutionKind: 'small-stones' },
          { id: 'pit-top', solutionKind: 'sand' },
        ],
        stackOrder: ['pit-bottom', 'pit-middle', 'pit-top'],
      }),
    },
  };
}

export function waterIsClear(state: RainwaterState): boolean {
  return state.firstFlushOpen && isAssemblySolved(state.assemblies.filter);
}

function stageSolved(state: RainwaterState, stage: AssemblyStageId): boolean {
  return stage === 'filter'
    ? waterIsClear(state)
    : isAssemblySolved(state.assemblies[stage]);
}

/** Every litre the child has earned, including water recharged into the ground. */
export function savedLitres(state: RainwaterState): number {
  const built = (Object.keys(STAGE_LITRES) as AssemblyStageId[]).reduce(
    (total, stage) => total + (stageSolved(state, stage) ? STAGE_LITRES[stage] : 0),
    0,
  );
  return built + (state.stormBestLitres ?? 0);
}

/** Water sent into the ground by the recharge pit: saved, but not in any tank. */
export function rechargedLitres(state: RainwaterState): number {
  return stageSolved(state, 'recharge') ? STAGE_LITRES.recharge : 0;
}

/** Water available in tanks and the pond; recharged water is in the ground. */
export function storedLitres(state: RainwaterState): number {
  return savedLitres(state) - rechargedLitres(state);
}

export function spillingSockets(state: RainwaterState): string[] {
  return emptySockets(state.assemblies.rooftop);
}

export function allocatedLitres(state: RainwaterState): number {
  return Object.values(state.allocated).reduce((total, value) => total + value, 0);
}

function totalSummerNeed(): number {
  return Object.values(SUMMER_NEEDS).reduce((total, value) => total + value, 0);
}

export function summerShortage(state: RainwaterState): number {
  return Math.max(0, totalSummerNeed() - storedLitres(state));
}

export function rainwaterCanContinue(state: RainwaterState): boolean {
  switch (state.stage) {
    case 'rainy-day':
      return state.observedRunoff;
    case 'drought':
      return state.choseCollect;
    case 'rooftop':
    case 'filter':
    case 'school':
    case 'recharge':
      return stageSolved(state, state.stage);
    case 'storm':
      return state.stormBestLitres !== null;
    case 'summer': {
      const remaining = storedLitres(state) - allocatedLitres(state);
      return remaining < SUMMER_STEP_LITRES || allocatedLitres(state) >= totalSummerNeed();
    }
    case 'finale':
      return false;
  }
}

function assemblyStage(stage: RainwaterStageId): AssemblyStageId | null {
  return stage === 'rooftop' || stage === 'filter' || stage === 'school' || stage === 'recharge'
    ? stage
    : null;
}

function applyAssembly(assembly: AssemblyState, input: AssemblyInput): AssemblyState {
  if (input.kind === 'pick') return pickPiece(assembly, input.pieceId);
  if (input.kind === 'place') return placePiece(assembly, input.socketId);
  return removePiece(assembly, input.socketId);
}

const DROUGHT_FEEDBACK: Record<Exclude<DroughtOption, 'collect'>, string> = {
  drain: 'Not that one. Rain sent down the drain is gone by summer. The pond stays dry.',
  road: 'Not that one. Water left on the road floods it now and is gone by summer.',
};

/** The wrong plan the child has just tried in the drought step, if any. */
export function droughtTried(state: RainwaterState): DroughtOption | null {
  if (state.feedback === DROUGHT_FEEDBACK.drain) return 'drain';
  return state.feedback === DROUGHT_FEEDBACK.road ? 'road' : null;
}

const SCHOOL_PIECE_NAMES: Record<string, string> = {
  gutter: 'long gutter',
  pipe: 'pipe',
  tank: 'tank cover',
};
const SCHOOL_SOCKET_NAMES: Record<string, string> = {
  'school-gutter-socket': 'the roof edge',
  'school-pipe-socket': 'the wall',
  'school-tank-socket': 'the tank',
};
const STACK_NAMES: Partial<Record<AssemblyStageId, string>> = { filter: 'filter', recharge: 'pit' };

/** Why a piece would not go where the child put it, in their words. */
function rejectionMessage(
  stage: AssemblyStageId,
  reason: AssemblyRejection,
  assembly: AssemblyState,
  socketId: string,
): string {
  const stack = STACK_NAMES[stage] ?? 'stack';
  switch (reason) {
    case 'wrong-kind': {
      const kind = assembly.picked ? assembly.pieces[assembly.picked] : undefined;
      const piece = (kind && SCHOOL_PIECE_NAMES[kind]) ?? 'piece';
      const place = SCHOOL_SOCKET_NAMES[socketId] ?? 'there';
      return `The ${piece} does not fit on ${place}. The gutter goes on the roof edge, the pipe down the wall, and the cover on the tank.`;
    }
    case 'gap-below':
      return `Layers rest on each other. Fill the bottom of the ${stack} first, then build up.`;
    case 'load-above':
      return 'Another layer is resting on that one. Take off the top layer first.';
    case 'occupied':
      return 'Something is already there. Take it off first.';
  }
}

export function reduceRainwater(
  state: RainwaterState,
  action: RainwaterAction,
): RainwaterState {
  const base = { ...state, feedback: null, feedbackTone: null };
  const error = (feedback: string): RainwaterState => ({ ...base, feedback, feedbackTone: 'error' });
  const info = (feedback: string): RainwaterState => ({ ...base, feedback, feedbackTone: 'info' });
  const index = RAINWATER_STAGES.indexOf(state.stage);
  switch (action.type) {
    case 'continue': {
      const next = RAINWATER_STAGES[index + 1];
      if (!next) return base;
      if (!rainwaterCanContinue(state)) return error('Finish this step first.');
      return { ...base, stage: next };
    }
    case 'back':
      return { ...base, stage: RAINWATER_STAGES[Math.max(0, index - 1)]! };
    case 'observe':
      return state.stage === 'rainy-day' ? { ...base, observedRunoff: true } : state;
    case 'choose':
      if (state.stage !== 'drought') return state;
      return action.option === 'collect'
        ? { ...base, choseCollect: true }
        : error(DROUGHT_FEEDBACK[action.option]);
    case 'assembly': {
      const stage = assemblyStage(state.stage);
      if (!stage) return state;
      const before = state.assemblies[stage];
      const after = applyAssembly(before, action.action);
      const next = { ...base, assemblies: { ...state.assemblies, [stage]: after } };
      if (after.lastResult === 'rejected' && after.lastRejection && action.action.kind !== 'pick') {
        return {
          ...next,
          feedback: rejectionMessage(stage, after.lastRejection, before, action.action.socketId),
          feedbackTone: 'error',
        };
      }
      return next;
    }
    case 'open-first-flush':
      return state.stage === 'filter' ? { ...base, firstFlushOpen: true } : state;
    case 'storm-finished': {
      if (state.stage !== 'storm' || !Number.isFinite(action.routedLitres)) return state;
      const routed = Math.min(STORM_MAX_LITRES, Math.max(0, Math.round(action.routedLitres)));
      return {
        ...base,
        stormBestLitres: Math.max(state.stormBestLitres ?? 0, routed),
      };
    }
    case 'retry-storm':
      return state.stormBestLitres === null ? state : { ...base, stage: 'storm' };
    case 'restart':
      return createRainwaterState();
    case 'allocate': {
      if (state.stage !== 'summer') return state;
      const { target } = action;
      if (state.allocated[target] >= SUMMER_NEEDS[target]) {
        return info(`The ${target} has enough water now.`);
      }
      if (storedLitres(state) - allocatedLitres(state) < SUMMER_STEP_LITRES) {
        const left = storedLitres(state) - allocatedLitres(state);
        return info(
          left > 0
            ? `Only ${litres(left)} litres are left, not enough for another share.`
            : 'The tanks are empty. Every litre has been used.',
        );
      }
      return {
        ...base,
        allocated: {
          ...state.allocated,
          [target]: state.allocated[target] + SUMMER_STEP_LITRES,
        },
      };
    }
    case 'try-drinking':
      return state.stage === 'summer' ? error(`Stop! ${SAFETY_MESSAGE}`) : state;
  }
}

export const RAINWATER_NARRATION_KEYS = [
  'rainy-day',
  'rainy-lost',
  'drought',
  'rooftop',
  'filter',
  'school',
  'recharge',
  'storm',
  'summer',
  'summer-short',
  'finale-full',
  'finale-partial',
] as const;
export type RainwaterNarrationKey = (typeof RAINWATER_NARRATION_KEYS)[number];

/** The narration line that matches what the child has actually done. */
export function narrationKeyFor(state: RainwaterState): RainwaterNarrationKey {
  switch (state.stage) {
    case 'rainy-day':
      return state.observedRunoff ? 'rainy-lost' : 'rainy-day';
    case 'summer':
      return summerShortage(state) > 0 ? 'summer-short' : 'summer';
    case 'finale':
      return savedLitres(state) >= RAINWATER_GOAL_LITRES ? 'finale-full' : 'finale-partial';
    default:
      return state.stage;
  }
}

function builtWrong(assembly: AssemblyState): boolean {
  return isAssemblyFull(assembly) && !isAssemblySolved(assembly);
}

/** A finished but wrong build: what is wrong and how to fix it. */
function wrongBuild(state: RainwaterState): string | null {
  if (state.stage === 'filter' && state.firstFlushOpen && builtWrong(state.assemblies.filter)) {
    return `The water is still cloudy. Water must pass through stones, then sand, then charcoal. ${TAKE_OFF_HINT}`;
  }
  if (state.stage === 'recharge' && builtWrong(state.assemblies.recharge)) {
    return `Water cannot soak through well in that order. Use large stones at the bottom, small stones in the middle, and sand on top. ${TAKE_OFF_HINT}`;
  }
  return null;
}

/** The message under the prompt: the last reaction, or what is wrong with the build. */
export function rainwaterNotice(state: RainwaterState): RainwaterNotice | null {
  if (state.feedback) return { text: state.feedback, tone: state.feedbackTone ?? 'info' };
  const wrong = wrongBuild(state);
  return wrong ? { text: wrong, tone: 'error' } : null;
}

/**
 * Why "saved" and "stored" differ: recharged water is saved, but it is in the
 * ground, not in a tank the village can pour from.
 */
export function savedSplit(state: RainwaterState): string {
  const recharged = rechargedLitres(state);
  const stored = litres(storedLitres(state));
  return recharged > 0
    ? `You saved ${litres(savedLitres(state))} litres. ${litres(recharged)} litres soaked into the ground through the recharge pit to refill the wells, so ${stored} litres are in the tanks and pond.`
    : `You saved ${stored} litres, all in the tanks and pond.`;
}

/** What each summer need has had so far (the browser shows it on the buttons). */
export function summerShares(state: RainwaterState): string {
  const { garden, animals, cleaning } = state.allocated;
  return `Garden ${litres(garden)} of ${litres(SUMMER_NEEDS.garden)} L, animals ${litres(animals)} of ${litres(SUMMER_NEEDS.animals)} L, cleaning ${litres(cleaning)} of ${litres(SUMMER_NEEDS.cleaning)} L.`;
}

export function rainwaterPrompt(state: RainwaterState): string {
  const saved = savedLitres(state);
  switch (state.stage) {
    case 'rainy-day':
      return state.observedRunoff
        ? 'All 10,000 litres ran off the roof, across the road and down the drain. Drains carry it away to the river, so the village cannot use it.'
        : 'Follow a raindrop from the roof and see where it goes.';
    case 'drought':
      return state.choseCollect
        ? 'Yes. Collect it and store it for the dry months.'
        : 'What should the village do with its rain next monsoon?';
    case 'rooftop':
      return isAssemblySolved(state.assemblies.rooftop)
        ? 'The roof catches the rain, and the gutters guide it to the tank. But look: the first rain washes dust off the roof, so this water is dirty.'
        : 'Pick up each gutter piece and snap it to the lower edge of the roof. Any gap spills water onto the road.';
    case 'filter':
      if (waterIsClear(state)) {
        return `The dirty water was emptied, and now clean rain runs through the filter into the tank. ${SAFETY_MESSAGE}`;
      }
      if (!state.firstFlushOpen) {
        return `Open the first-flush valve to send the dirty first rain away. ${SAFETY_MESSAGE}`;
      }
      return 'Build the filter from the bottom up: charcoal first, then sand, then stones on top.';
    case 'school':
      return isAssemblySolved(state.assemblies.school)
        ? 'A bigger roof catches far more rain, so the tank fills faster.'
        : 'Connect the school roof: the long gutter at the roof edge, the pipe down the wall, and the cover on the big tank.';
    case 'recharge':
      return isAssemblySolved(state.assemblies.recharge)
        ? 'Water soaks slowly through the layers and refills the ground.'
        : 'Build the pit from the bottom up: large stones, small stones, then sand.';
    case 'storm':
      return state.stormBestLitres === null
        ? 'Heavy rain! Turn the valves to send water to whichever store has room.'
        : `Your best is ${litres(state.stormBestLitres)} litres saved in the storm. Play again to beat it, or continue.`;
    case 'summer': {
      const shortage = summerShortage(state);
      const left = Math.max(0, storedLitres(state) - allocatedLitres(state));
      const split = savedSplit(state);
      return shortage > 0
        ? `${split} The village needs ${litres(totalSummerNeed())} litres, so choose carefully. ${litres(left)} litres are left to share.`
        : `${split} Share the tank water between the garden, the animals and cleaning. ${litres(left)} litres are left to share.`;
    }
    case 'finale':
      return saved >= RAINWATER_GOAL_LITRES
        ? 'You saved all 10,000 litres. Sundargram is ready for summer.'
        : `You saved ${litres(saved)} of 10,000 litres. That is real water for Sundargram. Replay the storm to save more.`;
  }
}
