import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CURRICULUM_CHAPTERS, findImplementedSimulation } from '@xr-school/simulation-content';
import { CURRICULUM_SEARCH_DOCUMENTS } from '../../apps/web/lib/curriculumSearch.generated';
import { COMBUSTION_CHAPTER_HREF, COMBUSTION_LAB_HREF } from '../../apps/web/lib/combustionLabGuide';
import { COMBUSTION_NARRATIONS, COMBUSTION_SCENES } from '../../apps/web/lib/combustionLabLesson';

const SLUG = 'c8-ch06-a01-combustion-and-ignition-temperature';

describe('combustion lab registration', () => {
  it('is a released simulation at its canonical Class 8 Chapter 6 slug', () => {
    const definition = findImplementedSimulation(SLUG);
    expect(definition?.module.publicationStatus).toBe('released');
    expect(definition?.module.viewerKey).toBe('combustion-lab');
    expect(COMBUSTION_LAB_HREF).toBe(`/simulations/${SLUG}`);
    expect(existsSync(resolve(process.cwd(), `apps/web/app/simulations/${SLUG}/page.tsx`))).toBe(true);
  });

  it('sits in CBSE Class 8 Science, Chapter 6: Combustion and Flame', () => {
    const chapter = CURRICULUM_CHAPTERS.find(c => c.simulationIds.includes(definition()!.module.id));
    expect(chapter).toMatchObject({ courseId: 'course-cbse-c8-science', chapterNumber: 6, title: 'Combustion and Flame' });
  });

  it('finishing the chapter returns to that chapter in the curriculum', () => {
    const doc = CURRICULUM_SEARCH_DOCUMENTS.find(d => d.id === 'chapter:chapter-cbse-c8-combustion-and-flame');
    expect(doc?.href).toBe(COMBUSTION_CHAPTER_HREF);
    expect(COMBUSTION_CHAPTER_HREF).toBe('/simulations#chapter-cbse-c8-combustion-and-flame');
    const simulation = CURRICULUM_SEARCH_DOCUMENTS.find(d => d.id === `simulation:${SLUG}`);
    expect(simulation?.href).toBe(COMBUSTION_LAB_HREF);
  });

  it('stage ids and narration match the lab, so the recorded clips are shared', () => {
    const { experience, narration } = definition()!;
    expect(experience.stages.map(stage => stage.id)).toEqual([...COMBUSTION_SCENES]);
    expect(narration.cues.map(cue => cue.text)).toEqual(COMBUSTION_SCENES.map((_, index) => COMBUSTION_NARRATIONS[index * 2]));
  });

  it('the old preview route sends people to the canonical one', () => {
    const page = readFileSync(resolve(process.cwd(), 'apps/web/app/labs/combustion-lab/page.tsx'), 'utf8');
    expect(page).toContain(`redirect('/simulations/${SLUG}')`);
  });
});

const definition = () => findImplementedSimulation(SLUG);
