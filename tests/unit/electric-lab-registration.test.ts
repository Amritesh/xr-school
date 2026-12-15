import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COURSES, CURRICULUM_CHAPTERS, IMPLEMENTED_SIMULATIONS, LEARNING_CONCEPTS, findImplementedSimulation } from '@xr-school/simulation-content';
import { CURRICULUM_SEARCH_DOCUMENTS } from '../../apps/web/lib/curriculumSearch.generated';
import { ELECTRIC_CHAPTER_HREF, ELECTRIC_LAB_HREF } from '../../apps/web/lib/electricLabGuide';
import { ELECTRIC_NARRATIONS, ELECTRIC_SCENES } from '../../apps/web/lib/electricLabLesson';
import { validateCurriculumGraph } from '../../packages/simulation-schema/src/index';

const SLUG = 'c6-ch12-a01-electricity-and-circuits';
const definition = () => findImplementedSimulation(SLUG);

describe('electric current lab registration', () => {
  it('is a released simulation at its canonical slug, with its viewer key and route page', () => {
    const record = definition();
    expect(record?.module.id).toBe('sim-c06-ch12-a01-electricity-and-circuits');
    expect(record?.module.publicationStatus).toBe('released');
    expect(record?.module.evidenceMaturity).toBe('internalQA');
    expect(record?.module.viewerKey).toBe('electric-current-lab');
    expect(record?.module.expectedDurationMinutes).toBe(10);
    expect(record?.module.stages).toBe(7);
    expect(ELECTRIC_LAB_HREF).toBe(`/simulations/${SLUG}`);
    expect(existsSync(resolve(process.cwd(), `apps/web/app/simulations/${SLUG}/page.tsx`))).toBe(true);
  });

  it('sits in Class 6 Chapter 12 and Class 7 Chapter 17', () => {
    const id = definition()!.module.id;
    const chapters = CURRICULUM_CHAPTERS.filter(chapter => chapter.simulationIds.includes(id));
    expect(chapters.map(chapter => chapter.id).sort()).toEqual([
      'chapter-cbse-c6-electricity-and-circuits',
      'chapter-cbse-c7-electric-current-effects',
    ]);
    expect(chapters.find(c => c.id === 'chapter-cbse-c6-electricity-and-circuits'))
      .toMatchObject({ courseId: 'course-cbse-c6-science', chapterNumber: 12, title: 'Electricity and Circuits' });
    expect(chapters.find(c => c.id === 'chapter-cbse-c7-electric-current-effects'))
      .toMatchObject({ courseId: 'course-cbse-c7-science', chapterNumber: 17, title: 'Electric Current and Its Effects' });
    expect(COURSES.find(course => course.id === 'course-cbse-c7-science'))
      .toMatchObject({ title: 'CBSE Class 7 Science', classLevel: 7, subject: 'science' });
    for (const concept of ['concept-electric-current', 'concept-closed-circuit',
      'concept-conductor-insulator', 'concept-effects-of-current']) {
      expect(LEARNING_CONCEPTS.some(c => c.id === concept), concept).toBe(true);
    }
    // Station 4 fixes a torch: the chapter no longer teaches resistance.
    expect(definition()!.module.conceptIds).not.toContain('concept-resistance');
    for (const chapter of CURRICULUM_CHAPTERS.filter(c => c.simulationIds.includes(id))) {
      expect(chapter.conceptIds ?? [], chapter.id).not.toContain('concept-resistance');
    }
  });

  it('finishing the chapter returns to the Class 6 chapter in the curriculum', () => {
    const doc = CURRICULUM_SEARCH_DOCUMENTS.find(d => d.id === 'chapter:chapter-cbse-c6-electricity-and-circuits');
    expect(doc?.href).toBe(ELECTRIC_CHAPTER_HREF);
    const simulation = CURRICULUM_SEARCH_DOCUMENTS.find(d => d.id === `simulation:${SLUG}`);
    expect(simulation?.href).toBe(ELECTRIC_LAB_HREF);
  });

  it('stage ids and narration cues match the lab openings, spoken by Pixi', () => {
    const { experience, narration } = definition()!;
    expect(experience.stages.map(stage => stage.id)).toEqual([...ELECTRIC_SCENES]);
    expect(narration.cues.map(cue => cue.text)).toEqual(ELECTRIC_SCENES.map((_, index) => ELECTRIC_NARRATIONS[index * 2]));
    expect(narration.fallback).toBe('browserTts');
  });

  it('the preview route redirects to the canonical one', () => {
    const page = readFileSync(resolve(process.cwd(), 'apps/web/app/labs/electric-current-lab/page.tsx'), 'utf8');
    expect(page).toContain(`redirect('/simulations/${SLUG}')`);
  });

  it('the curriculum graph stays valid', () => {
    expect(validateCurriculumGraph({
      courses: COURSES,
      chapters: CURRICULUM_CHAPTERS,
      concepts: LEARNING_CONCEPTS,
      simulationIds: IMPLEMENTED_SIMULATIONS.map(({ module }) => module.id),
    })).toEqual([]);
  });
});
