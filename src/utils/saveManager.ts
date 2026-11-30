import type { StageFlowProject } from '../types/stageflow';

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

// --- Serialized, Revision-Safe Project Save Queue ---

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'error';

interface QueuedSaveEntry {
  project: StageFlowProject;
  revision: number;
  revisionSummary?: string;
}

export interface ProjectSaveQueueCallbacks {
  writer: (project: StageFlowProject, revisionSummary?: string) => Promise<StageFlowProject>;
  onStatusChange?: (status: SaveStatus, errorMsg: string | null) => void;
  onProjectPersisted?: (saved: StageFlowProject, isLatestForProject: boolean) => void;
}

export class ProjectSaveQueue {
  private writer: ProjectSaveQueueCallbacks['writer'];
  private onStatusChange?: ProjectSaveQueueCallbacks['onStatusChange'];
  private onProjectPersisted?: ProjectSaveQueueCallbacks['onProjectPersisted'];

  private latestRevisionById = new Map<string, number>();
  private savedRevisionById = new Map<string, number>();
  private pendingById = new Map<string, QueuedSaveEntry>();
  private inFlightEntry: QueuedSaveEntry | null = null;
  private activeFlush: Promise<boolean> | null = null;
  private lastError: string | null = null;

  constructor(callbacks: ProjectSaveQueueCallbacks) {
    this.writer = callbacks.writer;
    this.onStatusChange = callbacks.onStatusChange;
    this.onProjectPersisted = callbacks.onProjectPersisted;
  }

  enqueue(project: StageFlowProject, revisionSummary?: string, markDirty = true): number {
    const prevRev = this.latestRevisionById.get(project.id) ?? 0;
    const nextRev = prevRev + 1;
    this.latestRevisionById.set(project.id, nextRev);

    const existing = this.pendingById.get(project.id);
    const mergedSummary = revisionSummary ?? existing?.revisionSummary;

    this.pendingById.set(project.id, {
      project,
      revision: nextRev,
      revisionSummary: mergedSummary,
    });
    this.lastError = null;

    if (markDirty && !this.activeFlush) {
      this.onStatusChange?.('dirty', null);
    }
    return nextRev;
  }

  hasPending(projectId?: string): boolean {
    if (projectId) {
      return (
        this.pendingById.has(projectId) ||
        this.inFlightEntry?.project.id === projectId
      );
    }
    return this.pendingById.size > 0 || this.inFlightEntry !== null;
  }

  getLatestRevision(projectId: string): number {
    return this.latestRevisionById.get(projectId) ?? 0;
  }

  getSavedRevision(projectId: string): number {
    return this.savedRevisionById.get(projectId) ?? 0;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  async flush(): Promise<boolean> {
    if (this.activeFlush) {
      return this.activeFlush;
    }
    if (this.pendingById.size === 0) {
      if (!this.lastError) {
        this.onStatusChange?.('saved', null);
      }
      return !this.lastError;
    }

    this.activeFlush = this.runSerializedLoop().finally(() => {
      this.activeFlush = null;
    });
    return this.activeFlush;
  }

  private async runSerializedLoop(): Promise<boolean> {
    while (this.pendingById.size > 0) {
      const nextKey = this.pendingById.keys().next().value as string | undefined;
      if (!nextKey) break;
      const entry = this.pendingById.get(nextKey)!;
      this.pendingById.delete(nextKey);
      this.inFlightEntry = entry;
      this.lastError = null;
      this.onStatusChange?.('saving', null);

      try {
        const saved = await this.writer(entry.project, entry.revisionSummary);
        const prevSaved = this.savedRevisionById.get(entry.project.id) ?? 0;
        if (entry.revision > prevSaved) {
          this.savedRevisionById.set(entry.project.id, entry.revision);
        }
        const latestRev = this.latestRevisionById.get(entry.project.id) ?? entry.revision;
        const isLatest = latestRev === entry.revision && !this.pendingById.has(entry.project.id);
        this.onProjectPersisted?.(saved, isLatest);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al escribir en IndexedDB';
        this.lastError = msg;

        // Recover pending entry ONLY if a newer revision hasn't already superseded it
        const queuedNewer = this.pendingById.get(entry.project.id);
        if (!queuedNewer) {
          this.pendingById.set(entry.project.id, entry);
        } else if (entry.revisionSummary && !queuedNewer.revisionSummary) {
          this.pendingById.set(entry.project.id, {
            ...queuedNewer,
            revisionSummary: entry.revisionSummary,
          });
        }
        this.inFlightEntry = null;
        this.onStatusChange?.('error', msg);
        return false;
      } finally {
        this.inFlightEntry = null;
      }
    }

    this.onStatusChange?.('saved', null);
    return true;
  }

  clearForProject(projectId: string): void {
    this.pendingById.delete(projectId);
  }
}
