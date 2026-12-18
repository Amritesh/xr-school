import { describe, expect, it } from 'vitest';
import {
  createSocketAssembly,
  emptySockets,
  isAssemblyFull,
  isAssemblySolved,
  nextStackSocket,
  pickPiece,
  placePiece,
  removePiece,
  topStackSocket,
} from '../../packages/simulation-runtime/src/experience/socketAssembly';

const ordered = () =>
  createSocketAssembly({
    pieces: { a: 'stones', b: 'sand' },
    sockets: [
      { id: 'top', solutionKind: 'stones' },
      { id: 'bottom', solutionKind: 'sand' },
    ],
  });

const place = (state: ReturnType<typeof ordered>, piece: string, socket: string) =>
  placePiece(pickPiece(state, piece), socket);

describe('socket assembly', () => {
  it('lets a socket hold one piece and keeps the picked piece when occupied', () => {
    const one = place(ordered(), 'a', 'top');
    const rejected = place(one, 'b', 'top');
    expect(rejected.placed.top).toBe('a');
    expect(rejected.picked).toBe('b');
    expect(rejected.lastResult).toBe('rejected');
  });

  it('treats a wrong kind as full but unsolved until it is replaced', () => {
    let state = place(place(ordered(), 'b', 'top'), 'a', 'bottom');
    expect(isAssemblyFull(state)).toBe(true);
    expect(isAssemblySolved(state)).toBe(false);
    state = removePiece(removePiece(state, 'top'), 'bottom');
    expect(emptySockets(state)).toEqual(['top', 'bottom']);
    state = place(place(state, 'a', 'top'), 'b', 'bottom');
    expect(isAssemblySolved(state)).toBe(true);
  });

  it('counts sockets without a solution kind as solved once filled', () => {
    let state = createSocketAssembly({
      pieces: { g1: 'gutter', g2: 'gutter' },
      sockets: [{ id: 's1' }, { id: 's2' }],
    });
    state = place(state, 'g1', 's2');
    expect(isAssemblySolved(state)).toBe(false);
    expect(emptySockets(state)).toEqual(['s1']);
    state = place(state, 'g2', 's1');
    expect(isAssemblySolved(state)).toBe(true);
  });

  it('ignores a placement with nothing picked or an unknown socket', () => {
    const state = ordered();
    expect(placePiece(state, 'top').placed.top).toBeUndefined();
    const picked = pickPiece(state, 'a');
    expect(placePiece(picked, 'missing').picked).toBe('a');
    expect(pickPiece(state, 'missing').picked).toBeNull();
  });

  it('does not let one piece fill two sockets', () => {
    const state = place(ordered(), 'a', 'top');
    expect(pickPiece(state, 'a').picked).toBeNull();
  });

  it('stacks layers from the bottom up and takes them off from the top down', () => {
    const stack = createSocketAssembly({
      pieces: { big: 'large', small: 'small', sand: 'sand' },
      sockets: [
        { id: 'bottom', solutionKind: 'large' },
        { id: 'middle', solutionKind: 'small' },
        { id: 'top', solutionKind: 'sand' },
      ],
      stackOrder: ['bottom', 'middle', 'top'],
    });
    expect(nextStackSocket(stack)).toBe('bottom');
    const floating = place(stack, 'sand', 'top');
    expect(floating.placed.top).toBeUndefined();
    expect(floating.picked).toBe('sand');
    expect(floating.lastRejection).toBe('gap-below');

    let state = place(place(place(stack, 'sand', 'bottom'), 'small', 'middle'), 'big', 'top');
    expect(isAssemblyFull(state)).toBe(true);
    expect(isAssemblySolved(state)).toBe(false);
    expect(topStackSocket(state)).toBe('top');

    const underLoad = removePiece(state, 'bottom');
    expect(underLoad.placed.bottom).toBe('sand');
    expect(underLoad.lastRejection).toBe('load-above');

    state = removePiece(removePiece(removePiece(state, 'top'), 'middle'), 'bottom');
    expect(emptySockets(state)).toEqual(['bottom', 'middle', 'top']);
    expect(state.lastRejection).toBeNull();
  });

  it('refuses a piece in a socket of another kind when kinds must match', () => {
    const school = createSocketAssembly({
      pieces: { gutter: 'gutter', pipe: 'pipe' },
      sockets: [
        { id: 'roof', solutionKind: 'gutter' },
        { id: 'wall', solutionKind: 'pipe' },
      ],
      matchKinds: true,
    });
    const swapped = place(school, 'pipe', 'roof');
    expect(swapped.placed.roof).toBeUndefined();
    expect(swapped.picked).toBe('pipe');
    expect(swapped.lastResult).toBe('rejected');
    expect(swapped.lastRejection).toBe('wrong-kind');
    expect(placePiece(swapped, 'wall').placed.wall).toBe('pipe');
  });

  it('keeps the old free placement when no rule is set', () => {
    expect(nextStackSocket(ordered())).toBeNull();
    expect(place(ordered(), 'b', 'top').placed.top).toBe('b');
  });
});
