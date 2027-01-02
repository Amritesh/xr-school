import type {
  AssetDefinition,
  AssetManifest,
  AssessmentSequence,
  ExperienceDefinition,
  ImplementedSimulationDefinition,
} from '@xr-school/simulation-schema';
import {
  captionedNarration,
  PR8_CONTRIBUTOR,
  releasedInteractiveModule,
} from './shared.js';

const slug = 'c5-ch07-a01-a-concept-about-what-floats-what-sinks';

/** Painted by our own Blender scene, with no photographs: scripts/blender/build-float-kit.sh. */
const pondPicture = (id: string, file: string, kind: 'environment' | 'texture', width: number, height: number, sha256: string, byteSize: number): AssetDefinition => ({
  id: `${slug}-${id}`, url: `/models/float-or-sink/${file}.webp`, kind, source: 'XR School pictures of its own village pond model', license: 'XR-School-original', author: 'XR School project',
  width, height, channels: ['rgb'], compression: 'WebP', sha256, byteSize, ...(kind === 'environment' ? { fallbackAssetId: `${slug}-environment-fallback` } : {}),
});
const assets: AssetManifest = {
  id: `assets-${slug}`,
  assets: [
    pondPicture('environment-browser', 'far', 'environment', 8192, 1160, '7f6a488aab5d7d9b49dffb49fef67e2601dc922b90a7760423b9242e7196682f', 565078),
    pondPicture('environment-quest', 'far-small', 'environment', 4096, 580, '009444684e6b4516f708256e4453e6382893f089550ae0fc899d2d4295ac268e', 199940),
    pondPicture('near', 'near', 'texture', 4096, 2048, 'eda5cc1bbbb381d3c67df9809af87fc31d13529edf0268b7729a80d62b627354', 338932),
    pondPicture('near-small', 'near-small', 'texture', 2048, 1024, '8c65fac8b755d48942e0daa0312e94e5128cbe5ad01ea8ded08d9a57ba90bb57', 117380),
    pondPicture('ground', 'ground', 'texture', 2048, 2048, '49a4d8e5dbc5a8b4e332d4b61758ac23302b4dbd19031efed958a86f591c83d6', 322868),
    pondPicture('things', 'things', 'texture', 2048, 2048, '8938d197be1368b0fbfd17a8abf01ff0ae432dae3f277c8fbb52148ce413f833', 159316),
    pondPicture('things-bumps', 'things-bumps', 'texture', 1024, 1024, 'b37d9196e4f1d71222c40ec84d0186e42c78fbed1438ef774212aa7cf95f2538', 79714),
    {
      id: `${slug}-environment-fallback`, url: `/simulations/${slug}/environment-fallback.svg`, kind: 'environment', source: 'Repository-authored deterministic gradient fallback', license: 'XR School project asset', author: 'XR School',
      width: 1024, height: 512, channels: ['rgb'], compression: 'SVG', sha256: 'af395668289458c1e8e8059bdfec962229ed2bc77c0589d40d912443e57e5b3d', byteSize: 471,
    },
  ],
};

const experience: ExperienceDefinition = {
  id: 'experience-float-or-sink',
  gradeTone: 'class3To5',
  objective: 'Guess, test and find out why some things float on water and other things sink.',
  stages: [
    {
      id: 'intro',
      title: 'Hello',
      cue: 'Look around the village pond while the lesson begins.',
      requiredActionIds: ['watch-welcome'],
      completionEvidenceIds: ['two-seen', 'log-seen'],
    },
    {
      id: 'explain',
      title: 'Why does it float?',
      cue: 'See wood, iron and water on a balance, then see how water pushes up.',
      requiredActionIds: ['watch-balance', 'watch-push', 'watch-air'],
      completionEvidenceIds: ['wood-weighed', 'iron-weighed', 'push-seen', 'air-seen'],
    },
    {
      id: 'activity',
      title: 'You try',
      cue: 'Guess first, then drop each thing in the water. Make a clay boat and answer three questions.',
      requiredActionIds: ['guess-and-drop', 'make-clay-boat', 'answer-questions'],
      completionEvidenceIds: ['melon-tested', 'bangle-tested', 'pencil-tested', 'brick-tested', 'clay-floated', 'quiz-done'],
    },
    {
      id: 'notes',
      title: 'Remember this',
      cue: 'Read four short notes.',
      requiredActionIds: ['read-notes'],
      completionEvidenceIds: ['notes-read'],
    },
  ],
};

const assessment: AssessmentSequence = {
  id: 'assessment-float-or-sink',
  objectiveId: experience.id,
  prompts: [
    {
      id: 'float-sink-observation',
      kind: 'observation',
      stageId: 'activity',
      question: 'The clay ball sinks, but the clay boat floats. Why does the boat float?',
      options: [
        { id: 'air', label: 'It has air inside' },
        { id: 'less', label: 'It has less clay' },
      ],
      acceptedEvidenceIds: ['air'],
      hint: 'It is the same clay. Think about what is inside the boat.',
      explanation: 'The boat has air inside, and air is very light.',
      retryPolicy: 'immediateWithHint',
    },
    {
      id: 'float-sink-misconception',
      kind: 'misconception',
      stageId: 'activity',
      question: 'Do heavy things always sink?',
      options: [
        { id: 'yes', label: 'Yes, always' },
        { id: 'no', label: 'No, not always' },
      ],
      acceptedEvidenceIds: ['no'],
      hint: 'Look at the big watermelon.',
      explanation: 'The watermelon is heavy, but it floats.',
      retryPolicy: 'immediateWithHint',
    },
    {
      id: 'float-sink-transfer',
      kind: 'transfer',
      stageId: 'activity',
      question: 'Here is an iron key. It is small and light. Will it float or sink?',
      options: [
        { id: 'float', label: 'It will float' },
        { id: 'sink', label: 'It will sink' },
      ],
      acceptedEvidenceIds: ['sink'],
      hint: 'Think about the iron nail.',
      explanation: 'Iron is heavier than the same size of water.',
      retryPolicy: 'immediateWithHint',
    },
  ],
  masteryRule: {
    requiredEvidenceCount: 3,
    requiredKinds: ['observation', 'misconception', 'transfer'],
    allowHintedMastery: false,
  },
};

export const FLOAT_OR_SINK: ImplementedSimulationDefinition = {
  module: releasedInteractiveModule({
    id: 'sim-c05-ch07-a01-a-concept-about-what-floats-what-sinks',
    slug,
    viewerKey: 'interactive-float-or-sink',
    legacyAliases: ['experiments-with-water-float-or-sink'],
    title: 'What Floats, What Sinks?',
    summary: 'Stand by a village pond and find out why a heavy log floats and a small nail sinks. Guess, drop five things in a tank of water, and turn a ball of clay into a boat.',
    gradeBands: ['class3To5'],
    subjects: ['environmentalScience', 'science'],
    curriculumMapIds: ['cm-cbse-c5-ch07-water-experiments'],
    conceptIds: ['concept-buoyancy', 'concept-density', 'concept-displacement'],
    simulationFormat: 'interactive3d',
    xrFitType: 'strongVrFit',
    xrFitJustification: 'The child drops real-looking things into a glass tank with their own hands, looks under the water from every side, and sees the push of the water, which nobody can see in class.',
    learningObjective: experience.objective,
    scientificConceptExplanation: 'Water pushes up on everything in it. A thing floats when it is lighter than the same size of water, and sinks when it is heavier. Air inside a bowl or a boat makes the whole thing light for its size.',
    misconceptionsAddressed: [
      'Heavy things always sink.',
      'Small, light things always float.',
      'Iron, steel and clay can never float, whatever their shape.',
    ],
    visualizationStrategy: 'One village pond in morning light, a glass tank on a stone table, a brass balance that weighs wood and iron against the same size of water, and pink arrows for the push of the water.',
    interactionStrategy: 'Students guess first, then pick up a watermelon, a glass bangle, a pencil and a brick and drop each in the water. They press a ball of clay into a boat, float it, and answer three short questions.',
    imaginationHelperStrategy: 'The push of the water is drawn as arrows. Their lengths show which is stronger; they are not to scale.',
    practicalUseCase: 'Boats, logs, buckets and everything a child can test in a bucket of water at home.',
    cueCardIds: experience.stages.map(stage => `cue-${stage.id}`),
    revisionCardIds: ['rev-float-sink-foil-boat'],
    assessmentHookIds: assessment.prompts.map(prompt => prompt.id),
    instructorScript: 'Ask: do heavy things always sink? Take a few guesses. The first two parts play by themselves. In the third part students guess and test by hand. Afterwards ask why the same clay sinks as a ball and floats as a boat.',
    batchActivityPrompt: 'Students without a headset guess for the watermelon, bangle, pencil and brick, then test small things in a bucket of water.',
    expectedDurationMinutes: 6,
    maxSessionDurationMinutes: 10,
    comfortRiskLevel: 'low',
    safetyNotes: [
      'Use seated or standing play in one place. In a headset the view fades, and never flies, from one place to the next.',
      'Tell students never to go near a real pond without a grown-up.',
      'The arrows are drawn to explain; they are not measured.',
    ],
    offlineContentPackId: 'pack-evs-water-experiments-class5-v1',
    estimatedPackageSizeMb: 6,
    stages: experience.stages.length,
  }),
  kind: 'interactive',
  experience,
  assessment,
  // The chapter's own recorded lines; the whole script is narration/float-or-sink.srt.
  narration: captionedNarration(slug, [
    { id: 'float-sink-intro', stageId: 'intro', text: 'Many people think that heavy things always sink. Let us see if that is true.', caption: '' },
    { id: 'float-sink-explain', stageId: 'explain', text: 'Wood is lighter than the same size of water. That is why this wood floats.', caption: '' },
    { id: 'float-sink-activity', stageId: 'activity', text: 'Now it is your turn! Make a guess first, then drop the thing in the water.', caption: '' },
    { id: 'float-sink-notes', stageId: 'notes', text: 'Let us remember what we learned. Heavy things can float, and light things can sink.', caption: '' },
  ]),
  assets,
  legacyPaths: ['/simulations/experiments-with-water-float-or-sink'],
  contribution: {
    source: 'pr-8',
    contributor: PR8_CONTRIBUTOR,
    sourcePath: 'apps/web/components/simulations/FloatOrSinkViewer.tsx',
  },
};
