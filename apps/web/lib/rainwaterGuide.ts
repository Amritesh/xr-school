import { isAssemblySolved, nextStackSocket, topStackSocket, type AssemblyState } from '@xr-school/simulation-runtime';
import { waterIsClear, type AssemblyStageId, type RainwaterState } from './rainwaterLesson';
import { stormResult, type StormState } from './rainwaterStorm';

/** The first-flush valve's target id in the world. */
export const FLUSH_VALVE_ID = 'first-flush-valve';
/** The raindrop waiting on the roof edge in Step 1. */
export const RAINDROP_ID = 'raindrop';
/** The dry field to look at before a plan is chosen. */
export const DRY_FIELD_ID = 'dry-field';

const ASSEMBLY_STAGES: readonly string[] = ['rooftop', 'filter', 'school', 'recharge'];

/** A placed piece that is not the right kind for its socket. */
function misplaced(assembly: AssemblyState, socketId: string): boolean {
  const piece = assembly.placed[socketId];
  const socket = assembly.sockets.find(entry => entry.id === socketId);
  return piece !== undefined && socket?.solutionKind !== undefined && assembly.pieces[piece] !== socket.solutionKind;
}

function assemblyTarget(assembly: AssemblyState): string | null {
  if (isAssemblySolved(assembly)) return null;
  const placed = new Set(Object.values(assembly.placed));

  if (assembly.stackOrder) {
    // A wrong layer in the stack: take layers off from the top until it is gone.
    if (assembly.stackOrder.some(id => misplaced(assembly, id))) {
      if (assembly.picked) return null;
      const top = topStackSocket(assembly);
      return top ? assembly.placed[top] ?? null : null;
    }
    const next = nextStackSocket(assembly);
    if (!next) return null;
    const kind = assembly.sockets.find(entry => entry.id === next)?.solutionKind;
    // Holding another layer: point at the one that goes here first.
    if (assembly.picked && assembly.pieces[assembly.picked] === kind) return next;
    return Object.keys(assembly.pieces).find(id => !placed.has(id) && assembly.pieces[id] === kind) ?? null;
  }

  if (assembly.picked) {
    const kind = assembly.pieces[assembly.picked];
    const free = assembly.sockets.filter(entry => assembly.placed[entry.id] === undefined);
    return (free.find(entry => entry.solutionKind === kind) ?? free.find(entry => !entry.solutionKind) ?? free[0])?.id ?? null;
  }
  return Object.keys(assembly.pieces).find(id => !placed.has(id)) ?? null;
}

/**
 * What the yellow arrow points at now: the raindrop to follow, the next thing to pick up, the place the
 * held piece goes, the valve to open, or the leaves to clear. Null when the step
 * is done or is worked from buttons only.
 */
export function rainwaterGuideTarget(state: RainwaterState, storm: StormState | null): string | null {
  if (state.stage === 'rainy-day') return state.observedRunoff ? null : RAINDROP_ID;
  if (state.stage === 'drought') return state.choseCollect ? null : DRY_FIELD_ID;
  if (state.stage === 'filter' && !state.firstFlushOpen) return FLUSH_VALVE_ID;
  if (state.stage === 'filter' && waterIsClear(state)) return null;
  if (ASSEMBLY_STAGES.includes(state.stage)) {
    return assemblyTarget(state.assemblies[state.stage as AssemblyStageId]);
  }
  if (state.stage === 'storm' && storm && storm.blocked && !stormResult(storm).finished) return 'leaf-block';
  return null;
}
