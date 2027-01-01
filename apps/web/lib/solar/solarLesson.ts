/**
 * What the chapter shows, says and accepts, in the four parts every chapter has: a first minute that plays by itself, the visit to every world with gravity
 * explained, one job to do by hand with three easy questions, and quick notes. Under seven minutes in all.
 * The words are for children who are new to English: whole explanations, but at most 15 easy words in a sentence, and six science words in the chapter.
 */
import { createLessonRules, type LessonState, type LessonStep } from '../lesson/lessonRules';
import type { SpotId } from './solarSpace';

export const SOLAR_STAGES = ['intro', 'explain', 'activity', 'notes'] as const;
export type SolarStage = (typeof SOLAR_STAGES)[number];
/** The only science words of this chapter. Each is shown, named and said in plain words, and then always called the same. */
export const SCIENCE_WORDS = ['star', 'planet', 'gravity', 'orbit', 'rotation', 'revolution'] as const;

export const SOLAR_STEPS: Record<SolarStage, readonly LessonStep[]> = {
  // Told as a teacher tells it: each part is one whole idea with its reason. Every line has a clip in the school's one voice; a test checks it.
  // Everything that only has to be watched plays on by itself, with the same short pause after each part.
  intro: [
    { kind: 'watch', id: 'hello', plays: 'on', beats: ['Hello, and welcome to space! I am so happy that you are here with me.', 'Today we will learn about the solar system. It is our home in space.'] },
    {
      kind: 'watch', id: 'family', plays: 'on', evidence: 'family-seen',
      beats: [
        'This giant, glowing ball is the Sun. It is a star, like the ones you see at night.', 'Eight planets travel around the Sun. Our Earth is one of these planets.',
        'What you see here is only a model. Real planets are much farther apart.',
      ],
    },
    { kind: 'watch', id: 'today', plays: 'on', beats: ['First, we will fly to the Sun and visit every planet, one by one.', 'After that, it is your turn. You will send Earth around the Sun yourself!'] },
  ],
  explain: [
    {
      kind: 'watch', id: 'near', plays: 'on', evidence: 'near-met',
      beats: [
        'The Sun is made of very hot gas. It is so hot that nothing can land on it.', 'All our daylight comes from the Sun. Without it, Earth would be dark and frozen.',
        'Next comes Mercury, the planet closest to the Sun. It is also the smallest planet.', 'Its day side is hotter than an oven. But its night side is freezing cold.',
        'Now we are at Venus. It has thick yellow clouds, and they trap the heat inside.', 'That is why Venus is the hottest planet, even hotter than Mercury.',
        'This is Earth, our own home. The blue part is water, and the white parts are clouds.', 'Earth has air to breathe and water to drink. That is why we can live here.',
        'This is Mars, the red planet. Its soil is red because there is rust in it.', 'Strong winds blow the dust high up. Some dust storms cover the whole planet.',
      ],
    },
    {
      kind: 'watch', id: 'giants', plays: 'on', evidence: 'giants-met',
      beats: [
        'This is Jupiter, the biggest planet of all. Over a thousand Earths could fit inside it.', 'Do you see the big red spot? It is a giant storm, wider than our whole Earth.',
        'This is Saturn, famous for its beautiful rings. They look solid, but they are not.', 'The rings are made of many pieces of ice and rock. They all move around Saturn.',
        'Next is Uranus. It is a very cold planet, because it is so far from the Sun.', 'It also spins in a funny way. It lies on its side, like a rolling ball.',
        'And this is Neptune, the farthest planet from the Sun. It is dark and very cold here.', 'It also has the fastest winds of all. They blow faster than a jet plane.',
      ],
    },
    {
      kind: 'watch', id: 'pull', plays: 'on', evidence: 'gravity-named',
      beats: ['Now here is a big question. Why do the planets not fly away into space?', 'The Sun pulls every planet towards itself. This pull is called gravity.'],
    },
    {
      kind: 'watch', id: 'paths', plays: 'on', evidence: 'orbit-named',
      beats: [
        'Let us try something. Here, Earth is not moving. Gravity pulls it straight into the Sun.', 'Now let us take gravity away. Earth does not turn at all. It just goes straight.',
        'Now Earth is moving, and gravity is pulling it too. So its straight path bends.', 'It bends again and again, so Earth goes around the Sun. This path is called an orbit.',
      ],
    },
    {
      kind: 'watch', id: 'spin', plays: 'on', evidence: 'rotation-named',
      beats: ['Earth also spins around itself, like a spinning top. This spinning is called rotation.', 'The side facing the Sun has day. The other side has night. One rotation is one day.'],
    },
    {
      kind: 'watch', id: 'round', plays: 'on', evidence: 'revolution-named',
      beats: ['While Earth spins, it also goes around the Sun. This is called revolution.', 'One full trip takes about 365 days. So one revolution is one year.'],
    },
  ],
  activity: [
    { kind: 'watch', id: 'plan', plays: 'on', beats: ['Now it is your turn! Let us see if you can put Earth into orbit.'] },
    {
      // In any order, so a good guess is never wrong; the arrow leads from slow to fast to just right.
      kind: 'do', id: 'send', ask: 'Pull the handle, then let it go. Watch where Earth goes.', evidence: 'earth-sent',
      goals: [
        { id: 'slow', label: 'A slow push', reply: 'That push was too slow. Gravity won, and Earth fell into the Sun.' },
        { id: 'fast', label: 'A fast push', reply: 'That push was too fast. Gravity could not hold Earth, so it flew away.' },
        { id: 'medium', label: 'A medium push', reply: 'That is just right! The speed and the pull together keep Earth in orbit.' },
      ],
      buttons: [{ id: 'slow', label: 'Slow' }, { id: 'fast', label: 'Fast' }, { id: 'medium', label: 'Medium' }],
      hints: { more: 'Pull the handle a little more, then let it go.' },
      done: 'You did it! With the right speed, Earth keeps going around the Sun.',
    },
    {
      kind: 'do', id: 'off', ask: 'Now let us turn gravity off. Press the switch and watch Earth.', evidence: 'gravity-tried',
      goals: [{ id: 'straight', label: 'Gravity is off', reply: 'There is no gravity now. Nothing bends the path, so Earth goes straight.' }],
      buttons: [{ id: 'switch', label: 'Gravity off' }], hints: {},
      done: 'There is no gravity now. Nothing bends the path, so Earth goes straight.',
    },
    {
      kind: 'choice', id: 'quiz-fall', ask: 'The Sun is pulling Earth. So why does Earth not fall into the Sun?', correct: 'sideways',
      options: [
        { id: 'sideways', label: 'It moves sideways', reply: 'Yes! Earth is also moving sideways. So it keeps going around the Sun.' },
        { id: 'none', label: 'Space has no gravity', reply: 'There is gravity in space too. Remember, the Sun pulls every planet.' },
      ],
    },
    {
      kind: 'choice', id: 'quiz-off', ask: 'Think about the switch. If there is no gravity, where does Earth go?', correct: 'straight',
      options: [
        { id: 'around', label: 'Around the Sun', reply: 'Not this time. Only gravity can bend the path. Think about the switch.' },
        { id: 'straight', label: 'Straight on', reply: 'Yes! Without gravity, nothing bends the path. So Earth goes straight.' },
      ],
    },
    {
      kind: 'choice', id: 'quiz-year', ask: 'Earth goes once around the Sun in one year. What do we call this?', correct: 'revolution', evidence: 'quiz-done',
      options: [
        { id: 'revolution', label: 'Revolution', reply: 'Yes! Going around the Sun is called revolution.' },
        { id: 'rotation', label: 'Rotation', reply: 'Rotation is when Earth spins around itself. Think about going around the Sun.' },
      ],
    },
  ],
  notes: [
    {
      kind: 'watch', id: 'remember', plays: 'on', evidence: 'notes-read',
      beats: [
        'Let us remember what we learned. The Sun pulls all the planets. This is gravity.', 'Gravity and speed work together. They keep every planet in its orbit.',
        'Rotation means Earth spins around itself. It gives us day and night.', 'Revolution means Earth goes around the Sun. One trip is one year.',
      ],
    },
  ],
};

/** The quiet after every line, in seconds. Each clip ends with half a quiet second of its own, so the child hears about one second. */
export const PAUSE = 0.6;
export const SOLAR_TITLES: Record<SolarStage, string> = { intro: 'Welcome', explain: 'Visit every world', activity: 'Send Earth around', notes: 'Remember this' };
/** Said and shown at the very end. */
export const WELL_DONE = 'Well done! Today you visited every planet, and you put Earth into orbit.';
const EVIDENCE_WORDS: Readonly<Record<string, string>> = {
  'family-seen': 'One star and eight planets', 'near-met': 'The Sun, Mercury, Venus, Earth, Mars', 'giants-met': 'Jupiter, Saturn, Uranus, Neptune', 'gravity-named': 'Gravity: the Sun pulls the planets',
  'orbit-named': 'Orbit: the path around the Sun', 'rotation-named': 'Rotation: one spin, one day', 'revolution-named': 'Revolution: once around, one year',
  'earth-sent': 'You found the right speed', 'gravity-tried': 'No gravity: Earth goes straight', 'quiz-done': 'Three questions answered', 'notes-read': 'Four notes to remember',
};

export type SolarState = LessonState<SolarStage>;
export const RULES = createLessonRules(SOLAR_STAGES, SOLAR_STEPS);
export const evidenceWords = (ids: readonly string[]) => ids.flatMap(id => EVIDENCE_WORDS[id] ?? []);
/** What to do or look at now. */
export function solarPrompt(state: SolarState): string {
  const step = RULES.current(state);
  if (!step) return WELL_DONE;
  if (step.kind === 'watch') return step.beats[state.beat]!;
  return step.kind === 'do' && state.settled ? 'Well done! Look at it. Then press Go on.' : step.ask;
}

/** Where the child is for each part of each explanation. */
const PLACES: Readonly<Record<string, readonly SpotId[]>> = {
  hello: ['opening', 'all'], family: ['sun', 'all', 'all'], today: ['all', 'orbit'],
  near: ['sun', 'sun', 'mercury', 'mercury', 'venus', 'venus', 'earth', 'earth', 'mars', 'mars'],
  giants: ['jupiter', 'jupiter', 'saturn', 'saturn', 'uranus', 'uranus', 'neptune', 'neptune'],
  pull: ['all', 'orbit'], paths: ['orbit', 'orbit', 'orbit', 'orbit'], spin: ['spin', 'spin'], round: ['orbit', 'orbit'], remember: ['all', 'orbit', 'spin', 'orbit'],
};
/** After the lesson the child may fly from world to world for as long as they like. */
export const VISITS = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as const satisfies readonly SpotId[];
/** Which place the child is at. The opening view shows before the lesson starts. `visits`: how often they flew on after the end. */
export function spotIdFor(state: SolarState, started: boolean, visits = 0): SpotId {
  if (!started) return 'opening';
  const step = RULES.current(state);
  if (!step) return visits > 0 ? VISITS[(visits - 1) % VISITS.length]! : 'all';
  return PLACES[step.id]?.[state.beat] ?? 'orbit';
}
