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
  private deletedProjectIds = new Set<string>();
  private inFlightByProject = new Map<string, Promise<void>>();
  private deleteChainByProject = new Map<string, Promise<void>>();
  private inFlightEntry: QueuedSaveEntry | null = null;
  private activeFlush: Promise<boolean> | null = null;
  private lastError: string | null = null;

  constructor(callbacks: ProjectSaveQueueCallbacks) {
    this.writer = callbacks.writer;
    this.onStatusChange = callbacks.onStatusChange;
    this.onProjectPersisted = callbacks.onProjectPersisted;
  }

  enqueue(project: StageFlowProject, revisionSummary?: string, markDirty = true): number {
    if (this.deletedProjectIds.has(project.id)) {
      return 0;
    }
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
      if (this.deletedProjectIds.has(projectId)) return false;
      return (
        this.pendingById.has(projectId) ||
        this.inFlightEntry?.project.id === projectId
      );
    }
    return this.pendingById.size > 0 || (
      this.inFlightEntry !== null && !this.deletedProjectIds.has(this.inFlightEntry.project.id)
    );
  }

  isDeleted(projectId: string): boolean {
    return this.deletedProjectIds.has(projectId);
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
      const ok = await this.activeFlush;
      if (ok && this.pendingById.size > 0) {
        return this.flush();
      }
      return ok;
    }
    if (this.pendingById.size === 0) {
      if (!this.lastError) {
        this.onStatusChange?.('saved', null);
      }
      return !this.lastError;
    }

    const flushPromise = this.runSerializedLoop().finally(() => {
      if (this.activeFlush === flushPromise) {
        this.activeFlush = null;
      }
    });
    this.activeFlush = flushPromise;
    return flushPromise;
  }

  private async runSerializedLoop(): Promise<boolean> {
    while (this.pendingById.size > 0) {
      const nextKey = this.pendingById.keys().next().value as string | undefined;
      if (!nextKey) break;
      const entry = this.pendingById.get(nextKey)!;
      this.pendingById.delete(nextKey);

      if (this.deletedProjectIds.has(entry.project.id)) {
        continue;
      }

      this.inFlightEntry = entry;
      this.lastError = null;
      this.onStatusChange?.('saving', null);

      let settleInFlight!: () => void;
      const inFlightSignal = new Promise<void>((resolve) => {
        settleInFlight = resolve;
      });
      this.inFlightByProject.set(entry.project.id, inFlightSignal);

      try {
        const saved = await this.writer(entry.project, entry.revisionSummary);
        if (this.deletedProjectIds.has(entry.project.id)) {
          // Project was deleted while this write was in flight: discard result
          continue;
        }
        const prevSaved = this.savedRevisionById.get(entry.project.id) ?? 0;
        if (entry.revision > prevSaved) {
          this.savedRevisionById.set(entry.project.id, entry.revision);
        }
        const latestRev = this.latestRevisionById.get(entry.project.id) ?? entry.revision;
        const isLatest =
          latestRev === entry.revision &&
          !this.pendingById.has(entry.project.id) &&
          !this.deletedProjectIds.has(entry.project.id);
        this.onProjectPersisted?.(saved, isLatest);
      } catch (err) {
        if (this.deletedProjectIds.has(entry.project.id)) {
          // Do not recover or surface errors for a project that was deleted
          continue;
        }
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
        this.onStatusChange?.('error', msg);
        return false;
      } finally {
        if (this.inFlightByProject.get(entry.project.id) === inFlightSignal) {
          this.inFlightByProject.delete(entry.project.id);
        }
        settleInFlight();
        this.inFlightEntry = null;
      }
    }

    if (this.pendingById.size === 0 && !this.lastError) {
      this.onStatusChange?.('saved', null);
    } else if (this.pendingById.size > 0 && !this.lastError) {
      this.onStatusChange?.('dirty', null);
    }
    return true;
  }

  /**
   * Immediately cancels queued writes for `projectId`, tombstones it so no new or
   * recovering writes can resurrect it, awaits any active in-flight write for that
   * project to finish first, and then executes `deleter` serialized per project.
   */
  async deleteProject(projectId: string, deleter: () => Promise<void>): Promise<void> {
    this.deletedProjectIds.add(projectId);
    this.pendingById.delete(projectId);

    const prevDelete = this.deleteChainByProject.get(projectId) ?? Promise.resolve();
    const runDelete = prevDelete.then(async () => {
      const activeWrite = this.inFlightByProject.get(projectId);
      if (activeWrite) {
        await activeWrite;
      }
      this.pendingById.delete(projectId);
      await deleter();
      this.latestRevisionById.delete(projectId);
      this.savedRevisionById.delete(projectId);
      if (this.pendingById.size === 0 && !this.inFlightEntry && !this.lastError) {
        this.onStatusChange?.('saved', null);
      }
    });

    this.deleteChainByProject.set(projectId, runDelete);
    try {
      await runDelete;
    } finally {
      if (this.deleteChainByProject.get(projectId) === runDelete) {
        this.deleteChainByProject.delete(projectId);
      }
    }
  }

  clearForProject(projectId: string): void {
    this.deletedProjectIds.add(projectId);
    this.pendingById.delete(projectId);
  }

  resetAll(): void {
    this.pendingById.clear();
    this.deletedProjectIds.clear();
    this.latestRevisionById.clear();
    this.savedRevisionById.clear();
    this.lastError = null;
    if (!this.inFlightEntry) {
      this.onStatusChange?.('saved', null);
    }
  }
}
