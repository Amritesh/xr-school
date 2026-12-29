import { describe, expect, it } from 'vitest';
import { barWords, fitWork, frameFor, MOST_COVERED, noteWords, POP, shortly, type Seen } from '../../apps/web/lib/lesson-layout/lessonLayout';

describe('the shared lesson layout', () => {
  it('never lets the panels cover more than 30% of any window, and always leaves a clear part', () => {
    for (let w = 320; w <= 2600; w += 57) for (let h = 320; h <= 1600; h += 43) {
      const { kind, size, margin, tall, clear, pop } = frameFor(w, h);
      // The pop-up is always there, so it counts as well.
      const covered = (kind === 'cards' ? 2 * size * tall : (w - 2 * margin) * size) + pop * POP[kind][1];
      expect(covered / (w * h), `${w}x${h}`).toBeLessThanOrEqual(MOST_COVERED);
      expect(clear.right - clear.left, `${w}x${h}`).toBeGreaterThan(w * 0.6);
      expect(clear.bottom - clear.top, `${w}x${h}`).toBeGreaterThan(h * 0.55);
    }
  });

  it('puts My notes in the words of the bar while the child compares them', () => {
    const notes = { rows: [{ label: 'Leaf', values: ['Dim and green'] }, { label: 'Umbrella', values: [] }] };
    const words = { instruction: 'Compare your notes.', settled: false, notes };
    expect(barWords({ ...words, compare: 'Which is darker?' })).toBe('Leaf: dim and green. Umbrella: not yet. Which is darker?');
    expect(barWords({ ...words, compare: 'Which?', notes: { columns: [{ name: 'In', colour: '#fff' }, { name: 'Out', colour: '#fff' }], rows: [{ label: 'Halfway', values: ['52°', '52°'] }] } })).toBe('Halfway: in 52°, out 52°. Which?');
    expect(barWords({ ...words, compare: 'Which?', settled: true })).toBe('Compare your notes.');
    expect(barWords(words)).toBe('Compare your notes.');
  });

  it('gives the owner\'s three sizes the approved shapes', () => {
    expect([frameFor(1440, 860).kind, frameFor(858, 877).kind, frameFor(390, 844).kind, frameFor(844, 390).kind]).toEqual(['cards', 'bar', 'phone', 'low']);
  });

  it('zooms out and slides the picture until the work is in the clear part', () => {
    const clear = { left: 10, right: 380, top: 10, bottom: 580 };
    for (const work of [[[-0.4, 0.2], [0.6, -0.5]], [[0.3, 0.1], [0.5, 0.2]], [[-2, -1], [0.1, 0.4]]] as Seen[][]) {
      const { scale, middle: [x, y], fits } = fitWork(work, clear, 900, 50);
      expect(fits).toBe(true);
      for (const [right, up] of work) {
        expect(x + right * scale).toBeGreaterThanOrEqual(clear.left - 1e-6);
        expect(x + right * scale).toBeLessThanOrEqual(clear.right + 1e-6);
        expect(y - up * scale).toBeGreaterThanOrEqual(clear.top - 1e-6);
        expect(y - up * scale).toBeLessThanOrEqual(clear.bottom + 1e-6);
      }
    }
    expect(fitWork([], clear, 900, 50)).toEqual({ scale: 900, middle: [195, 295], fits: true });
    expect(fitWork([[-9, 0], [9, 0]], clear, 900, 300).fits, 'says when it cannot').toBe(false);
  });

  it('shortens what is said to whole sentences', () => {
    expect(shortly('Yes. The light bounced. Now look at the long white line that goes all the way to Pixi.')).toBe('Yes. The light bounced.');
    expect(noteWords({ label: 'Near', values: ['60°', '60°'], detail: 'Over Pixi' }, [{ name: 'In', colour: '' }, { name: 'Out', colour: '' }])).toBe('Near: in 60°, out 60°. Over Pixi');
  });
});
