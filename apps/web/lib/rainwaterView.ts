import { isAssemblySolved, topStackSocket } from '@xr-school/simulation-runtime';
import type { LessonChoice, LessonLayout, LessonMarker, LessonNotes, Tone } from './lesson-layout/lessonLayout';
import { FLUSH_VALVE_ID, rainwaterGuideTarget } from './rainwaterGuide';
import {
  allocatedLitres,
  droughtTried,
  RAINWATER_GOAL_LITRES,
  RAINWATER_STAGES,
  rainwaterCanContinue,
  rainwaterNotice,
  rechargedLitres,
  savedLitres,
  STAGE_LITRES,
  storedLitres,
  SUMMER_NEEDS,
  summerShortage,
  waterIsClear,
  type AssemblyStageId,
  type DroughtOption,
  type RainwaterStageId,
  type RainwaterState,
  type SummerTarget,
} from './rainwaterLesson';
import { STORM, stormResult, type StormState, type StormTarget } from './rainwaterStorm';

/** Turns the lesson's state into the shared lesson layout, for the page and the headset alike. */

export const STAGE_TITLES: Record<RainwaterStageId, string> = {
  'rainy-day': 'The Lost Raindrops',
  drought: 'Journey into Summer',
  rooftop: 'Rooftop Collector',
  filter: 'Filter and First Flush',
  school: "Save the School's Rain",
  recharge: 'Recharge the Ground',
  storm: 'The Heavy Rain Challenge',
  summer: 'The Return of Summer',
  finale: 'Rainwater Guardian',
};

const QUESTIONS: Record<RainwaterStageId, string> = {
  'rainy-day': 'Where does all this rain go?',
  drought: 'Why is there no water in summer?',
  rooftop: 'How can a roof collect rain?',
  filter: 'How do we clean rainwater?',
  school: 'Does a bigger roof catch more rain?',
  recharge: 'How can rain refill the ground?',
  storm: 'Where can we store heavy rain?',
  summer: 'How should we share the water?',
  finale: 'How much rain did you save?',
};

/** `name` is said in a sentence; `short` is on its button. */
const PIECES: Record<string, { name: string; short: string }> = {
  charcoal: { name: 'the charcoal', short: 'Charcoal' },
  sand: { name: 'the sand', short: 'Sand' },
  stones: { name: 'the stones', short: 'Stones' },
  'school-gutter': { name: 'the long gutter', short: 'Gutter' },
  'school-pipe': { name: 'the pipe', short: 'Pipe' },
  'school-tank': { name: 'the tank cover', short: 'Cover' },
  'large-stones': { name: 'the large stones', short: 'Large stones' },
  'small-stones': { name: 'the small stones', short: 'Small stones' },
  'pit-sand': { name: 'the sand', short: 'Sand' },
};
const pieceName = (id: string) => (id.startsWith('gutter-') ? 'a gutter' : PIECES[id]?.name ?? 'it');

const PLACES: Record<string, { name: string; short: string }> = {
  'gutter-socket-1': { name: 'on the roof edge', short: 'Edge 1' },
  'gutter-socket-2': { name: 'on the roof edge', short: 'Edge 2' },
  'gutter-socket-3': { name: 'on the roof edge', short: 'Edge 3' },
  'gutter-socket-4': { name: 'on the roof edge', short: 'Edge 4' },
  'filter-bottom': { name: 'at the bottom', short: 'Bottom' },
  'filter-middle': { name: 'in the middle', short: 'Middle' },
  'filter-top': { name: 'on top', short: 'Top' },
  'school-gutter-socket': { name: 'on the roof edge', short: 'Roof edge' },
  'school-pipe-socket': { name: 'on the wall', short: 'Wall' },
  'school-tank-socket': { name: 'on the big tank', short: 'Big tank' },
  'pit-bottom': { name: 'at the bottom', short: 'Bottom' },
  'pit-middle': { name: 'in the middle', short: 'Middle' },
  'pit-top': { name: 'on top', short: 'Top' },
};
/** From the bottom up, so the buttons read in the order of the work. */
const PLACE_ORDER: Partial<Record<AssemblyStageId, readonly string[]>> = {
  filter: ['filter-bottom', 'filter-middle', 'filter-top'],
};
const PIECE_ORDER: Partial<Record<AssemblyStageId, readonly string[]>> = {
  filter: ['charcoal', 'sand', 'stones'],
};

const DROUGHT_CHOICES: readonly { option: DroughtOption; label: string }[] = [
  { option: 'drain', label: 'Let it enter the drains' },
  { option: 'road', label: 'Leave it on the roads' },
  { option: 'collect', label: 'Collect and store it' },
];
const SUMMER_CHOICES: readonly { target: SummerTarget; label: string }[] = [
  { target: 'garden', label: 'Garden' },
  { target: 'animals', label: 'Animals' },
  { target: 'cleaning', label: 'Cleaning' },
];
export const STORM_ROUTES: readonly { target: StormTarget; label: string; key: string }[] = [
  { target: 'houseTank', label: 'House', key: '1' },
  { target: 'schoolTank', label: 'School', key: '2' },
  { target: 'rechargePit', label: 'Pit', key: '3' },
  { target: 'pond', label: 'Pond', key: '4' },
];

const STORED = '#3fb6ff';
const GROUND = '#d99a5b';
const LOST = '#ff8f7a';
const LOOK: LessonMarker = { shape: 'arrow', colour: '#ffd23f', label: 'Look here' };
const ARROW: LessonMarker = { shape: 'arrow', colour: '#ffd23f', label: 'Use this next' };
const PLACE: LessonMarker = { shape: 'ring', colour: '#a06bff', label: 'Put it here' };

const litres = (value: number) => Math.round(value).toLocaleString('en-US');

export function assemblyStageOf(stage: RainwaterStageId): AssemblyStageId | null {
  return stage === 'rooftop' || stage === 'filter' || stage === 'school' || stage === 'recharge' ? stage : null;
}

export interface RainwaterMoment {
  readonly state: RainwaterState;
  readonly storm: StormState | null;
  /** How much rain has run away in Step 1. */
  readonly lost: number;
  /** Pixi's line for this step; null when captions are off. */
  readonly line: string | null;
  /** The sentence being said now, for the bar, which has room for one. */
  readonly saying?: string | null;
  readonly vr?: boolean;
}

/** What the child found out at a step, for the list of steps. */
function found(state: RainwaterState, stage: RainwaterStageId): string[] {
  switch (stage) {
    case 'rainy-day': return state.observedRunoff ? ['Rain that is not caught runs off the roof, down the road and into the drain.'] : [];
    case 'drought': return state.choseCollect ? ['Collecting and storing rain keeps water for summer.'] : [];
    case 'rooftop': return isAssemblySolved(state.assemblies.rooftop) ? ['Gutters on every roof edge send rain to the tank.'] : [];
    case 'filter': return waterIsClear(state) ? ['The first flush and a filter of charcoal, sand and stones make the water clear. It is still not safe to drink.'] : [];
    case 'school': return isAssemblySolved(state.assemblies.school) ? ['A bigger roof catches much more rain.'] : [];
    case 'recharge': return isAssemblySolved(state.assemblies.recharge) ? ['A recharge pit sends rain into the ground to refill wells.'] : [];
    case 'storm': return state.stormBestLitres !== null ? [`In the storm you saved ${litres(state.stormBestLitres)} litres.`] : [];
    case 'summer': return allocatedLitres(state) > 0 ? [`You shared ${litres(allocatedLitres(state))} litres between the garden, the animals and cleaning.`] : [];
    case 'finale': return [];
  }
}

/** Where the saved water came from. */
function savedNotes(state: RainwaterState): LessonNotes | null {
  const rows = [
    // The dirty first rain is let out, so with the filter there is one amount, and it is all clean.
    waterIsClear(state)
      ? { label: 'House roof, clean', values: [`${litres(STAGE_LITRES.rooftop + STAGE_LITRES.filter)} L`] }
      : isAssemblySolved(state.assemblies.rooftop) && { label: 'House roof', values: [`${litres(STAGE_LITRES.rooftop)} L`] },
    isAssemblySolved(state.assemblies.school) && { label: 'School roof', values: [`${litres(STAGE_LITRES.school)} L`] },
    isAssemblySolved(state.assemblies.recharge) && { label: 'Into the ground', values: [`${litres(STAGE_LITRES.recharge)} L`] },
    state.stormBestLitres !== null && { label: 'Heavy rain', values: [`${litres(state.stormBestLitres)} L`] },
  ].filter(row => row !== false);
  return rows.length > 0 ? { rows } : null;
}

function buildChoices(state: RainwaterState, stage: AssemblyStageId): LessonChoice[] {
  const assembly = state.assemblies[stage];
  const stack = assembly.stackOrder !== undefined;
  const placed = new Set(Object.values(assembly.placed));
  const ids = PIECE_ORDER[stage] ?? Object.keys(assembly.pieces);
  // The four gutters are the same, so one button takes the next of them.
  const left = ids.filter(id => !placed.has(id));
  const pieces: LessonChoice[] = stage === 'rooftop'
    ? [{
      id: `pick:${assembly.picked ?? left[0] ?? 'gutter-1'}`, label: 'Gutter',
      note: assembly.picked ? 'in your hand' : left.length > 0 ? `${left.length} left` : 'all placed',
      state: assembly.picked ? 'held' : left.length === 0 ? 'done' : undefined, disabled: left.length === 0,
    }]
    : ids.map(id => ({
      id: `pick:${id}`, label: PIECES[id]!.short,
      // A layer may be in the wrong place, so only a finished stack is ticked.
      state: assembly.picked === id ? 'held' : placed.has(id) && (!stack || isAssemblySolved(assembly)) ? 'done' : undefined, disabled: placed.has(id),
      ...(stack && placed.has(id) && { note: 'placed' }),
    }));
  const places = (PLACE_ORDER[stage] ?? assembly.sockets.map(({ id }) => id)).map((id): LessonChoice => {
    const piece = assembly.placed[id];
    const label = PLACES[id]!.short;
    if (piece === undefined) return { id: `place:${id}`, label, disabled: assembly.picked === null, ...(stack && { note: 'empty' }) };
    // Layers may be in the wrong order, so they can be taken off again and carry no tick.
    return stack
      ? { id: `remove:${id}`, label, note: PIECES[piece]!.short.toLowerCase() }
      : { id: `remove:${id}`, label, state: 'done', disabled: true };
  });
  return [...pieces, ...places];
}

function stormChoices(storm: StormState): LessonChoice[] {
  return [
    ...STORM_ROUTES.map(({ target, label, key }): LessonChoice => {
      const [level, capacity] = [storm.levels[target], STORM.capacities[target]];
      const full = level >= capacity - 1;
      return { id: `route:${target}`, label: `${key} ${label}`, note: full ? 'full' : `${litres(Math.floor(level / 10) * 10)} L`, fill: level / capacity, state: storm.active === target ? 'held' : undefined };
    }),
    { id: 'leaves', label: 'Clear leaves', disabled: !storm.blocked, state: storm.blocked ? 'bad' : undefined },
    { id: 'pause', label: storm.paused ? 'Carry on' : 'Pause', note: `${Math.ceil(STORM.durationSeconds - storm.elapsed)} s left` },
  ];
}

function guideFor({ state, storm, lost, vr }: RainwaterMoment): LessonLayout['guide'] {
  const { stage } = state;
  const next = RAINWATER_STAGES[RAINWATER_STAGES.indexOf(stage) + 1];
  const goOn = (now = 'Well done! Press Go on') => ({ now, how: vr ? 'On your right, or press the A button' : next && `Next: ${STAGE_TITLES[next]}` });
  const target = rainwaterGuideTarget(state, storm);
  const tap = vr ? 'Point at it and pull the trigger' : 'Tap it, or use the button';
  switch (stage) {
    case 'rainy-day':
      if (!state.observedRunoff) return { now: 'Follow the raindrop', how: tap };
      return lost < RAINWATER_GOAL_LITRES ? { now: 'Watch where the rain goes', how: 'Off the roof, over the road, down the drain' } : goOn('All the rain is lost! Press Go on');
    case 'drought':
      return state.choseCollect ? goOn() : { now: 'Choose a plan for the next rain', how: vr ? 'Look right and press one' : 'Look at the dry field, then press one' };
    case 'rooftop':
    case 'filter':
    case 'school':
    case 'recharge': {
      if (rainwaterCanContinue(state)) return goOn();
      if (target === FLUSH_VALVE_ID) return { now: 'Open the red valve', how: tap };
      const assembly = state.assemblies[stage];
      const count = Object.keys(assembly.placed).length;
      const tally = `${count} of ${assembly.sockets.length} done. `;
      if (target && PLACES[target]) return { now: `Put it ${PLACES[target].name}`, how: vr ? 'Point at the purple place and press' : 'Tap the purple place, or use the button' };
      if (target && Object.values(assembly.placed).includes(target)) {
        const top = topStackSocket(assembly);
        return { now: 'Take off the top layer', how: vr || !top ? tap : `Tap it, or press ${PLACES[top]!.short}` };
      }
      return { now: target ? `${assembly.picked ? 'First take' : 'Pick up'} ${pieceName(target)}` : 'Put it down on the purple place', how: tally + (vr ? 'Point and press' : 'Tap it, or use the button') };
    }
    case 'storm': {
      if (!storm) return { now: 'Start the storm', how: vr ? 'Look right and press a button' : 'Then send the rain where there is room' };
      if (stormResult(storm).finished) return { now: 'Press Go on, or play again', how: vr ? 'Both are on your right' : next && `Next: ${STAGE_TITLES[next]}` };
      if (storm.paused) return { now: 'The storm is waiting', how: vr ? 'Look right and press Carry on' : 'Press Carry on' };
      if (storm.blocked) return { now: 'Clear the leaves!', how: vr ? 'Point at them and pull the trigger' : 'Tap them, or press B' };
      if (storm.levels[storm.active] >= STORM.capacities[storm.active] - 1) return { now: 'That one is full! Open another valve', how: vr ? 'Point at a valve and press' : 'Tap a valve, or press 1 to 4' };
      return { now: 'Send the rain where there is room', how: vr ? 'Point at a valve and press' : 'Tap a valve, or press 1 to 4' };
    }
    case 'summer':
      if (rainwaterCanContinue(state)) return goOn('All shared! Press Go on');
      return { now: 'Share out the water', how: `${litres(Math.max(0, storedLitres(state) - allocatedLitres(state)))} litres left. ${vr ? 'Look right and press' : 'Press who gets some'}` };
    case 'finale':
      return { now: 'You are a Rainwater Guardian!', how: vr ? 'Look round, or look right to play again' : 'Look round your village, or play again' };
  }
}

/** What went wrong, short enough for a phone; the instruction and the pop-up already say what to do about it. */
const shortReply = (words: string) => (words.length <= 80 ? words : words.match(/^.*?[.!?](?= |$)/)?.[0] ?? words);

/** All the layers are in, in the wrong order. A small window shows this instead of the instruction, so it has the right order in it. */
const WRONG_ORDER: Partial<Record<AssemblyStageId, string>> = {
  filter: 'Still cloudy! From the bottom up: charcoal, sand, stones.',
  recharge: 'The water cannot soak in! From the bottom up: large stones, small stones, sand.',
};

/** Good news, once a step is done. */
function success(state: RainwaterState, storm: StormState | null): string | null {
  if (state.stage === 'storm') {
    if (!storm || !stormResult(storm).finished) return null;
    return `You caught ${litres(storm.routed)} litres. ${litres(storm.flooded)} litres flooded the road.`;
  }
  if (!rainwaterCanContinue(state)) return null;
  switch (state.stage) {
    case 'drought': return 'Yes! Collect it and store it for the dry months.';
    case 'rooftop': return '1,250 litres saved! But this first rain is dirty.';
    case 'filter': return 'Clean rain fills the tank: 2,500 litres saved! It is still not safe to drink without treatment and testing.';
    case 'school': return '2,500 litres more! A bigger roof catches more rain.';
    case 'recharge': return '1,500 litres are in the ground. They refill the wells.';
    case 'summer': return summerShortage(state) > 0
      ? `Every litre is used, but ${litres(summerShortage(state))} litres more were needed.`
      : 'Everyone has enough water this summer!';
    default: return null;
  }
}

/** What to do, or what the finished step has shown. One or two short sentences. */
function instructionFor({ state, storm, lost }: RainwaterMoment): string {
  const done = rainwaterCanContinue(state);
  switch (state.stage) {
    case 'rainy-day':
      return state.observedRunoff ? `${litres(lost)} litres have gone down the drain to the river. Nobody can use them.` : 'It is raining hard. Where does all the water go?';
    case 'drought': return state.choseCollect ? 'Collect it and store it for the dry months.' : 'The field is dry. What should the village do with its rain next monsoon?';
    case 'rooftop': return done ? 'The gutters guide the rain to the tank.' : 'Put gutters along the whole roof edge. A gap spills water.';
    case 'filter': return done ? 'Clean rain now runs through the filter into the tank.' : state.firstFlushOpen ? 'Build from the bottom up: charcoal, then sand, then stones.' : 'The first rain is dirty. Send it away. Filtered water still needs treatment before drinking.';
    case 'school': return done ? 'The big roof fills the tank faster.' : 'Gutter on the roof edge, pipe on the wall, cover on the tank.';
    case 'recharge': return done ? 'Water soaks slowly down through the layers.' : 'Build from the bottom up: large stones, small stones, then sand.';
    case 'storm': return storm && stormResult(storm).finished ? 'Play again to save more, or go on.' : storm ? 'Each store can fill up. Switch before it does.' : 'Heavy rain is coming. Fill all four stores.';
    case 'summer': return `${litres(storedLitres(state))} litres are in the tanks and pond. ${litres(rechargedLitres(state))} more are in the ground.`;
    case 'finale': {
      const short = summerShortage(state);
      return `You saved ${litres(savedLitres(state))} litres: ${litres(storedLitres(state))} to use and ${litres(rechargedLitres(state))} in the ground.${short > 0 ? ` Summer needed ${litres(short)} more.` : ''}`;
    }
  }
}

function meterFor({ state, storm, lost }: RainwaterMoment): LessonLayout['meter'] {
  if (state.stage === 'rainy-day' && state.observedRunoff) {
    return { label: 'Down the drain', value: `${litres(lost)} L lost`, parts: [{ share: lost / RAINWATER_GOAL_LITRES, colour: LOST, name: 'Lost' }], detail: 'Water saved: 0 L' };
  }
  const ground = rechargedLitres(state);
  // The dirty first rain has been let out again, so until clean rain comes in nothing is saved.
  const letOut = state.stage === 'filter' && state.firstFlushOpen && !rainwaterCanContinue(state);
  const saved = letOut ? 0 : savedLitres(state);
  return {
    label: 'Saved',
    value: `${litres(saved)}/${litres(RAINWATER_GOAL_LITRES)} L`,
    parts: [
      { share: (saved - ground) / RAINWATER_GOAL_LITRES, colour: STORED, name: 'In tanks and pond' },
      ...(ground > 0 ? [{ share: ground / RAINWATER_GOAL_LITRES, colour: GROUND, name: 'In the ground' }] : []),
    ],
    detail: storm && !stormResult(storm).finished
      ? `Storm: ${litres(Math.floor(storm.routed / 10) * 10)} L caught, ${litres(Math.floor(storm.flooded / 10) * 10)} L flooded`
      : ground > 0 ? `${litres(saved - ground)} L in tanks and pond, ${litres(ground)} L in the ground` : letOut ? 'The dirty rain is let out' : undefined,
  };
}

export function rainwaterView(moment: RainwaterMoment): LessonLayout {
  const { state, storm, line, saying } = moment;
  const { stage } = state;
  const done = rainwaterCanContinue(state);
  const build = assemblyStageOf(stage);
  const finished = storm !== null && stormResult(storm).finished;
  /** One press must not throw a running storm away; a paused one may be left. */
  const running = storm !== null && !finished;
  const notice = rainwaterNotice(state);
  const good = success(state, storm);
  const host: { words: string; tone: Tone; said: boolean } = notice && !(good && notice.tone !== 'error')
    ? { words: !build ? notice.text : state.feedback ? shortReply(notice.text) : WRONG_ORDER[build] ?? shortReply(notice.text), tone: notice.tone === 'error' ? 'bad' : 'info', said: true }
    : good
      ? { words: good, tone: 'good', said: true }
      : { words: stage === 'filter' && state.firstFlushOpen ? 'The dirty water runs out. Now fill the filter from the bottom up: charcoal, sand, stones.' : line ?? 'Press Repeat to hear me again.', tone: 'info', said: false };

  let step: string = stage;
  let kind: LessonLayout['kind'] = 'do';
  let turn = 'Your turn';
  let choices: LessonChoice[] = [];
  let settled = done;
  let pressInVr = true;
  let stormNotes: LessonNotes | null = null;
  if (stage === 'rainy-day') {
    turn = 'Follow the rain';
    choices = [{ id: 'observe', label: 'Follow the raindrop' }];
  } else if (stage === 'drought') {
    [kind, turn] = ['choice', 'What is your plan?'];
    const tried = droughtTried(state);
    choices = DROUGHT_CHOICES.map(({ option, label }) => ({
      id: `choose:${option}`, label, disabled: done,
      state: done && option === 'collect' ? 'good' as const : tried === option ? 'bad' as const : undefined,
    }));
  } else if (stage === 'filter' && !state.firstFlushOpen) {
    [step, turn, pressInVr] = ['filter valve', 'Send the dirty rain away', false];
    choices = [{ id: 'valve', label: 'Open the valve' }];
  } else if (build) {
    [turn, pressInVr] = [stage === 'filter' ? 'Build the filter' : stage === 'recharge' ? 'Build the pit' : 'Build it', false];
    choices = buildChoices(state, build);
  } else if (stage === 'storm') {
    if (!storm) {
      turn = 'Get ready';
      // A best score from before does not finish the step for a child who came back to play again.
      settled = false;
      choices = [{ id: 'storm:1', label: 'Start the storm' }, { id: 'storm:0.5', label: 'Start slowly' }];
    } else if (finished) {
      [step, kind, turn, settled] = ['storm done', 'done', 'The storm is over', true];
      choices = [{ id: 'storm-again', label: 'Play the storm again' }];
      stormNotes = { rows: [...STORM_ROUTES.map(({ target, label }) => ({ label, values: [`${litres(storm.levels[target])} L`] })), { label: 'Flooded', values: [`${litres(storm.flooded)} L`] }] };
    } else {
      [step, turn, settled] = ['storm on', 'Open a valve', false];
      choices = stormChoices(storm);
    }
  } else if (stage === 'summer') {
    turn = 'Who gets water?';
    choices = [
      ...SUMMER_CHOICES.map(({ target, label }): LessonChoice => ({
        id: `allocate:${target}`, label, note: state.allocated[target] >= SUMMER_NEEDS[target] ? 'has enough' : `needs ${litres(SUMMER_NEEDS[target] - state.allocated[target])} L`, fill: state.allocated[target] / SUMMER_NEEDS[target],
        state: state.allocated[target] >= SUMMER_NEEDS[target] ? 'done' : undefined,
      })),
      { id: 'drink', label: 'Drink it' },
    ];
  } else {
    [kind, turn, settled] = ['end', 'Rainwater Guardian', true];
    choices = [{ id: 'restart', label: 'Play again from Step 1' }, { id: 'retry', label: 'Replay the storm' }];
  }

  const instruction = instructionFor(moment);
  const target = rainwaterGuideTarget(state, storm);
  return {
    chapter: 'Rainwater', tint: 'outdoors', unit: 'Step',
    stops: RAINWATER_STAGES.map(id => ({ title: STAGE_TITLES[id], found: found(state, id), done: found(state, id).length > 0 })),
    stop: RAINWATER_STAGES.indexOf(stage),
    question: QUESTIONS[stage], phases: [], phase: 0,
    step, kind, instruction, // The recorded line names the layers from the top down, so once building starts the written one stays.
    barInstruction: stage === 'filter' && state.firstFlushOpen ? instruction : saying ?? instruction,
    guide: guideFor(moment), host, turn, meter: meterFor(moment), choices, pressInVr, settled,
    // While a step is going on, the card has room for its buttons only.
    notes: settled ? stormNotes ?? savedNotes(state) : null,
    markers: target ? (build && target !== FLUSH_VALVE_ID ? [ARROW, PLACE] : [stage === 'drought' ? LOOK : ARROW]) : [],
    back: stage !== 'rainy-day' && !(running && !storm.paused),
    ...(stage !== 'finale' && { next: { label: 'Go on', on: done && !running } }),
  };
}
