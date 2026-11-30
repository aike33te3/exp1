export interface UndoHistoryState<T> {
  undoStack: T[];
  redoStack: T[];
  lastPushAt: number;
  lastCoalesceKey: string | null;
}

export const MAX_UNDO_STEPS = 30;
export const UNDO_COALESCE_WINDOW_MS = 900;

export function createEmptyHistory<T>(): UndoHistoryState<T> {
  return {
    undoStack: [],
    redoStack: [],
    lastPushAt: 0,
    lastCoalesceKey: null,
  };
}

/**
 * Pushes a previous snapshot onto the undo stack, coalescing rapid repeated edits
 * with the same coalesceKey within `windowMs` into a single undoable step.
 */
export function pushUndoSnapshot<T>(
  history: UndoHistoryState<T>,
  previousSnapshot: T,
  nowMs: number,
  coalesceKey?: string,
  maxSteps = MAX_UNDO_STEPS,
  windowMs = UNDO_COALESCE_WINDOW_MS
): UndoHistoryState<T> {
  const shouldCoalesce =
    Boolean(coalesceKey) &&
    history.lastCoalesceKey === coalesceKey &&
    nowMs - history.lastPushAt <= windowMs &&
    history.undoStack.length > 0;

  if (shouldCoalesce) {
    return {
      ...history,
      redoStack: [],
      lastPushAt: nowMs,
    };
  }

  const nextUndo = [...history.undoStack.slice(-(maxSteps - 1)), previousSnapshot];
  return {
    undoStack: nextUndo,
    redoStack: [],
    lastPushAt: nowMs,
    lastCoalesceKey: coalesceKey ?? null,
  };
}

export function stepUndo<T>(
  history: UndoHistoryState<T>,
  currentSnapshot: T
): { history: UndoHistoryState<T>; restored: T | null } {
  if (history.undoStack.length === 0) {
    return { history, restored: null };
  }
  const restored = history.undoStack[history.undoStack.length - 1];
  return {
    restored,
    history: {
      undoStack: history.undoStack.slice(0, -1),
      redoStack: [...history.redoStack.slice(-(MAX_UNDO_STEPS - 1)), currentSnapshot],
      lastPushAt: 0,
      lastCoalesceKey: null,
    },
  };
}

export function stepRedo<T>(
  history: UndoHistoryState<T>,
  currentSnapshot: T
): { history: UndoHistoryState<T>; restored: T | null } {
  if (history.redoStack.length === 0) {
    return { history, restored: null };
  }
  const restored = history.redoStack[history.redoStack.length - 1];
  return {
    restored,
    history: {
      undoStack: [...history.undoStack.slice(-(MAX_UNDO_STEPS - 1)), currentSnapshot],
      redoStack: history.redoStack.slice(0, -1),
      lastPushAt: 0,
      lastCoalesceKey: null,
    },
  };
}
