import {
  createGuidedAssessment,
  createGuidedAssetManifest,
  createGuidedLesson,
  createGuidedModuleRecord,
  defineGuidedImplementedSimulation,
  type GuidedStageAuthoring,
} from "./builders.js";

/**
 * Transparency, Translucency and Opacity (CBSE Class 6, chapter 11 "Light, Shadows and Reflections").
 * The bespoke TransparencyLabViewer runs the lesson; this record publishes it at its chapter route.
 * Each stage's narrationText is the viewer's opening line for that stage, word for word, so the
 * packaged clip for that text is the one the viewer plays.
 */
const moduleId = "sim-c06-ch11-a01-transparency-translucency-and-opacity";
const slug = "c6-ch11-a01-transparency-translucency-and-opacity";
const viewerKey = "guided-transparency-lab";

const stages = [
  {
    id: "predict",
    title: "Make a Guess",
    cue: "For each sheet, guess whether the toy car behind it will be seen clearly, hazy, or not at all.",
    detail:
      "A prediction is a guess you can test. The same toy car stands behind a clear sheet, a frosted sheet and a red sheet, so only the material changes.",
    actionId: "predict-visibility-through-sheets",
    actionLabel: "Make a guess for all three sheets",
    evidenceId: "visibility-predictions",
    evidenceMode: "scene",
    narrationText:
      "Welcome to the light lab! Three sheets stand on the table, and the same red toy car waits behind each one. Before you look, guess: through each sheet, will you see the car clearly, hazy, or not at all?",
  },
  {
    id: "look",
    title: "Look Through",
    cue: "Look through each sheet at the car behind it and compare what you see with your guess.",
    detail:
      "Through the clear sheet the car is sharp; through the frosted sheet it is hazy with soft edges; through the red sheet it cannot be seen.",
    actionId: "observe-through-each-sheet",
    actionLabel: "Look through all three sheets",
    evidenceId: "visibility-observations",
    evidenceMode: "scene",
    scaleNote:
      "The frosted sheet is drawn as a milky see-through surface; real frosted acrylic also blurs what is behind it.",
    narrationText:
      "Look through each sheet, one at a time. What can you see of the car behind it?",
  },
  {
    id: "torch",
    title: "Torch Test",
    cue: "Switch the torch on and move it between the clear, frosted and red sheets; read the light meter behind each.",
    detail:
      "Almost all the light passes straight through clear acrylic, some light passes through frosted acrylic but is scattered, and no light passes through the opaque red sheet.",
    actionId: "measure-light-through-each-sheet",
    actionLabel: "Shine the torch through all three sheets",
    evidenceId: "light-meter-readings",
    evidenceMode: "scene",
    scaleNote:
      "The visible beam, glow and meter percentages are teaching overlays. Real torch light in air is usually invisible unless it hits dust or a surface.",
    narrationText:
      "The room lights are dimmed. Switch the torch on, then move it from sheet to sheet. Watch the light behind each sheet, and the meter.",
  },
  {
    id: "learn",
    title: "Learn the Words",
    cue: "Select transparent, translucent and opaque to learn what each word means, linked to the sheet that shows it.",
    detail:
      "Transparent: almost all light passes straight through. Translucent: some light passes but is scattered. Opaque: no light passes. Each word is taught with the sheet the learner has just looked through and measured.",
    actionId: "learn-the-three-words",
    actionLabel: "Read all three meanings",
    evidenceId: "word-meanings-read",
    evidenceMode: "scene",
    narrationText:
      "Now let's learn three new words. Transparent means almost all light passes straight through, like the clear sheet. Translucent means some light passes, but it is scattered, like the frosted sheet. Opaque means no light passes, like the red sheet. Select each word to read it.",
  },
  {
    id: "name",
    title: "Name Them",
    cue: "Match transparent, translucent and opaque to the clear, frosted and red sheets.",
    detail:
      "Transparent materials let almost all light pass straight through; translucent materials let some light through but scatter it; opaque materials stop light.",
    actionId: "name-each-material",
    actionLabel: "Name all three sheets",
    evidenceId: "material-names",
    evidenceMode: "answer",
    misconceptionId: `${viewerKey}:misconception`,
    narrationText:
      "Now give each sheet its name. Transparent means almost all light passes straight through. Translucent means some light passes, but it is scattered. Opaque means no light passes.",
  },
  {
    id: "sort",
    title: "Sort the Things",
    cue: "Put the glass of water, frosted mug, blocks and acrylic sheet into the transparent, translucent and opaque trays.",
    detail:
      "Everyday objects can be grouped by how they let light through: a glass of water and a clear sheet are transparent, a frosted mug is translucent, and wooden and plastic blocks are opaque.",
    actionId: "sort-everyday-objects",
    actionLabel: "Sort all five objects",
    evidenceId: "sorted-objects",
    evidenceMode: "answer",
    transferPromptId: `${viewerKey}:transfer`,
    narrationText:
      "Look at the things on the table. Put each one in the right tray: transparent, translucent or opaque.",
  },
  {
    id: "quiz",
    title: "Quick Quiz",
    cue: "Answer three questions about transparent, translucent and opaque materials.",
    detail:
      "Use what you saw and measured: how clearly you could see through each material, and how much torch light reached the meter.",
    actionId: "answer-quiz",
    actionLabel: "Answer all three questions",
    evidenceId: "quiz-answers",
    evidenceMode: "scene",
    narrationText:
      "Let's check what you learned. Choose the best answer.",
  },
] satisfies GuidedStageAuthoring[];

const { guidance, narration } = createGuidedLesson({
  id: viewerKey,
  moduleId,
  viewerKey,
  classContext: "CBSE Class 6 Science",
  gradeTone: "class6To8",
  objective:
    "Find out how light passes through transparent, translucent and opaque materials, using a toy car seen through three sheets, a torch and a light meter.",
  stages,
  completion: {
    eyebrow: "Lesson complete",
    headline: "You know how light passes through materials",
    body: "Transparent materials let almost all light through, translucent materials let some through but scatter it, and opaque materials stop it.",
    actionLabel: "Review the three kinds of material",
  },
});

const assessment = createGuidedAssessment({
  id: `${viewerKey}:assessment`,
  objectiveId: guidance.id,
  misconception: {
    id: `${viewerKey}:misconception`,
    stageId: "name",
    question: "Why can't you see the toy car through the red sheet?",
    acceptedEvidenceId: "material-names",
    acceptedLabel:
      "The sheet is opaque: its material stops the light, so no light from the car reaches your eyes.",
    distractorLabel:
      "Because it is red. Any coloured sheet hides what is behind it.",
    hint: "A coloured sheet can still be transparent. Think about the meter reading behind the red sheet.",
    explanation:
      "Opacity comes from the material, not the colour. Red glass or red cellophane is transparent and the car would show through; the red sheet here is opaque, so the meter behind it read 0%.",
  },
  transfer: {
    id: `${viewerKey}:transfer`,
    stageId: "sort",
    question: "A bathroom window lets daylight in but you cannot see clearly through it. What kind of material is it?",
    acceptedEvidenceId: "sorted-objects",
    acceptedLabel:
      "Translucent, like the frosted sheet and the frosted mug: light passes but is scattered.",
    distractorLabel:
      "Opaque, because you cannot see through it clearly.",
    hint: "Does any light come through the window?",
    explanation:
      "Light reaching the room means it is not opaque. Because the light is scattered and the view is not clear, the glass is translucent.",
  },
});

export const TRANSPARENCY_LAB_GUIDANCE = guidance;
export const TRANSPARENCY_LAB_SCENE_METADATA = Object.freeze({
  environmentUrl: `/simulations/${slug}/environment.webp`,
  stageOutcomes: Object.fromEntries(
    stages.map((stage) => [`scene:${stage.id}`, stage.detail]),
  ),
});

export const TRANSPARENCY_LAB_SIMULATION = defineGuidedImplementedSimulation({
  module: createGuidedModuleRecord(
    {
      id: moduleId,
      title: "Transparency, Translucency and Opacity",
      slug,
      viewerKey,
      summary:
        "Look at the same toy car through clear, frosted and red sheets, shine a torch through each to measure the light that passes, learn the three words, then name and sort everyday materials.",
      gradeBands: ["class6To8"],
      subjects: ["physics"],
      curriculumMapIds: ["cm-cbse-c6-ch11-light-shadows-reflections"],
      conceptIds: [
        "concept-transparent-materials",
        "concept-translucent-materials",
        "concept-opaque-materials",
      ],
      simulationFormat: "immersiveVr",
      xrFitType: "strongVrFit",
      xrFitJustification:
        "Leaning in to look through each sheet, and carrying a torch from sheet to sheet, turns light passing through materials into something the learner sees and measures from their own viewpoint.",
      learningObjective:
        "Classify materials as transparent, translucent or opaque from how clearly an object is seen through them and how much light passes, and explain that opacity comes from the material, not its colour.",
      scientificConceptExplanation:
        "Light travels in straight lines. A transparent material lets almost all light pass straight through, so objects behind it are seen clearly. A translucent material lets some light through but scatters it, so objects look hazy. An opaque material lets no light through, so objects behind it cannot be seen and it casts a shadow.",
      misconceptionsAddressed: [
        "Any coloured material is opaque.",
        "Translucent means partly coloured rather than light being scattered.",
        "If you cannot see clearly through something, no light passes through it.",
      ],
      visualizationStrategy:
        "A Blender-built classroom table with a clear, a frosted and a red sheet, each with the same red toy car behind it. A visible torch beam carries on through the clear sheet, spreads as a dim glow through the frosted sheet and stops at the red sheet, with a light meter behind each car.",
      interactionStrategy:
        "Learners guess, look through each sheet, switch the torch on and off and move it between the sheets, learn the three words, name the three kinds of material and sort five everyday objects into trays, using pointer, keyboard, buttons or Quest controllers.",
      practicalUseCase:
        "Explains everyday choices: clear window glass for seeing out, frosted glass for privacy with light, and opaque curtains or walls to block light.",
      cueCardIds: stages.map((stage) => `${viewerKey}:cue:${stage.id}`),
      revisionCardIds: [`${viewerKey}:revision`],
      assessmentHookIds: [
        `${viewerKey}:misconception`,
        `${viewerKey}:transfer`,
      ],
      instructorScript:
        "Ask for a guess before each look. During the torch test, ask learners to explain each meter reading in terms of light passing, scattering or stopping.",
      batchActivityPrompt:
        "Give groups clear plastic, butter paper, a frosted file cover, cardboard and a torch. Ask them to predict, test and record each material as transparent, translucent or opaque.",
      expectedDurationMinutes: 8,
      maxSessionDurationMinutes: 12,
      comfortRiskLevel: "low",
      safetyNotes: [
        "The visible beam, glow and meter are teaching overlays; real torch light in air is usually invisible.",
        "Never shine a torch into anyone's eyes when trying this in class.",
        "Use a seated or stationary VR area and stop if discomfort occurs.",
      ],
      estimatedPackageSizeMb: 8,
    },
    guidance,
  ),
  guidance,
  assessment,
  narration,
  assets: createGuidedAssetManifest({
    id: `assets:${moduleId}`,
    environment: {
      id: `${moduleId}:garden-window-environment`,
      url: `/simulations/${slug}/environment.webp`,
      source: "Poly Haven HDRI symmetrical_garden_02 (https://polyhaven.com/a/symmetrical_garden_02), the view through the Transparency Lab window",
      license: "CC0-1.0",
      author: "Dimitrios Savva, Jarod Guest (Poly Haven)",
      width: 1774,
      height: 887,
      channels: ["baseColor"],
      compression: "WebP lossy q76; Pillow method 6",
      byteSize: 184434,
      sha256:
        "8ae17b3b2f9ed40cea2518ed3b1d747c86536e6e6a3c4bb26d3a425012e72416",
    },
  }),
  legacyPaths: [],
  contribution: {
    source: "user-story",
    integration: "new-class",
    contributor: "Tahir Faraz",
    sourcePath: "apps/web/components/simulations/TransparencyLabViewer.tsx",
  },
});
