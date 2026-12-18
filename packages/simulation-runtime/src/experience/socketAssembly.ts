export interface AssemblySocket {
  readonly id: string;
  /** When set, the socket is only solved by a piece of this kind. */
  readonly solutionKind?: string;
}

export interface AssemblyConfig {
  /** Piece id to piece kind. */
  readonly pieces: Readonly<Record<string, string>>;
  readonly sockets: readonly AssemblySocket[];
  /**
   * Socket ids from the bottom of a stack to the top. Layers rest on each
   * other: a layer goes only on the lowest empty socket, and only the top layer
   * comes off, so nothing is left floating over a gap.
   */
  readonly stackOrder?: readonly string[];
  /**
   * A piece fits only a socket of its own kind (a pipe cannot sit in a gutter
   * slot). Sockets without a solution kind take any piece.
   */
  readonly matchKinds?: boolean;
}

/** Why the last place or remove was refused. */
export type AssemblyRejection = 'occupied' | 'wrong-kind' | 'gap-below' | 'load-above';

export interface AssemblyState extends AssemblyConfig {
  readonly picked: string | null;
  /** Socket id to placed piece id. */
  readonly placed: Readonly<Record<string, string | undefined>>;
  readonly lastResult: 'placed' | 'rejected' | null;
  readonly lastRejection: AssemblyRejection | null;
}

export function createSocketAssembly(config: AssemblyConfig): AssemblyState {
  return { ...config, picked: null, placed: {}, lastResult: null, lastRejection: null };
}

const reject = (state: AssemblyState, reason: AssemblyRejection): AssemblyState => ({
  ...state,
  lastResult: 'rejected',
  lastRejection: reason,
});

/** The socket a stacked assembly takes next, or null when it is not stacked or full. */
export function nextStackSocket(state: AssemblyState): string | null {
  if (!state.stackOrder) return null;
  return state.stackOrder.find(id => state.placed[id] === undefined) ?? null;
}

/** The layer that can come off a stacked assembly now, or null. */
export function topStackSocket(state: AssemblyState): string | null {
  if (!state.stackOrder) return null;
  return [...state.stackOrder].reverse().find(id => state.placed[id] !== undefined) ?? null;
}

export function pickPiece(state: AssemblyState, pieceId: string): AssemblyState {
  const known = Object.hasOwn(state.pieces, pieceId);
  const alreadyPlaced = Object.values(state.placed).includes(pieceId);
  if (!known || alreadyPlaced) return state;
  return { ...state, picked: pieceId, lastResult: null, lastRejection: null };
}

export function placePiece(state: AssemblyState, socketId: string): AssemblyState {
  if (state.picked === null) return state;
  const socket = state.sockets.find(candidate => candidate.id === socketId);
  if (!socket) return state;
  if (state.placed[socketId] !== undefined) return reject(state, 'occupied');
  if (state.matchKinds && socket.solutionKind && state.pieces[state.picked] !== socket.solutionKind) {
    return reject(state, 'wrong-kind');
  }
  if (state.stackOrder?.includes(socketId) && nextStackSocket(state) !== socketId) {
    return reject(state, 'gap-below');
  }
  return {
    ...state,
    picked: null,
    placed: { ...state.placed, [socketId]: state.picked },
    lastResult: 'placed',
    lastRejection: null,
  };
}

export function removePiece(state: AssemblyState, socketId: string): AssemblyState {
  if (state.placed[socketId] === undefined) return state;
  if (state.stackOrder?.includes(socketId) && topStackSocket(state) !== socketId) {
    return reject(state, 'load-above');
  }
  return {
    ...state,
    placed: { ...state.placed, [socketId]: undefined },
    lastResult: null,
    lastRejection: null,
  };
}

export function emptySockets(state: AssemblyState): string[] {
  return state.sockets
    .filter(socket => state.placed[socket.id] === undefined)
    .map(socket => socket.id);
}

export function isAssemblyFull(state: AssemblyState): boolean {
  return emptySockets(state).length === 0;
}

export function isAssemblySolved(state: AssemblyState): boolean {
  return state.sockets.every(socket => {
    const piece = state.placed[socket.id];
    if (piece === undefined) return false;
    return !socket.solutionKind || state.pieces[piece] === socket.solutionKind;
  });
}
