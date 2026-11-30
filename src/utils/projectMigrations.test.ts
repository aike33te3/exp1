import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENT_SCHEMA_VERSION,
  migrateProject,
  validateAndNormalizeProjectBundle,
  validateWorkspaceBackup,
} from './projectMigrations';
import {
  createEmptyHistory,
  MAX_UNDO_STEPS,
  ProjectSaveQueue,
  pushUndoSnapshot,
  stepRedo,
  stepUndo,
} from './saveManager';

test('migrateProject upgrades v1 partial project cleanly to v2 schema', () => {
  const legacy = {
    id: 'legacy-1',
    metadata: {
      showName: 'Concierto Demo',
      artistOrBand: 'Banda X',
      organizerCompany: '',
      soundCompany: '',
      venue: '',
      location: '',
      date: '',
      productionManager: '',
      technicalManager: '',
      contacts: '',
      componentCount: 4,
      description: '',
      observations: '',
    },
    stagePlot: {
      stageWidthMeters: 10,
      stageDepthMeters: 8,
      gridStepMeters: 0.5,
      snapToGrid: true,
      showGrid: true,
      showRuler: true,
      audienceSide: 'bottom' as const,
      stageOrientationLabel: 'PÚBLICO',
      layers: [],
      shapes: [
        {
          id: 'poly1',
          kind: 'polygon' as const,
          name: 'Triángulo',
          x: 2,
          y: 2,
          width: 1,
          height: 1,
          rotation: 0,
          fill: '#111',
          stroke: '#fff',
          strokeWidth: 1,
          opacity: 1,
          fontSize: 12,
          textColor: '#fff',
          locked: false,
          layerId: '',
        },
      ],
      connections: [
        {
          id: 'c1',
          fromShapeId: 'poly1',
          toShapeId: 'poly1',
          cableType: 'XLR',
          label: 'Aux',
          color: '#14b8a6',
          dashed: false,
          isArrow: true,
        },
      ],
    },
    inputList: [
      {
        id: 'r1',
        ch: '1',
        instrument: 'Voz',
        musician: 'A',
        micBrand: 'Shure',
        model: 'SM58',
        micType: 'Dinámico',
        di: '',
        stand: 'Jirafa',
        connection: 'XLR 1',
        phantom48v: false,
        stagePosition: 'Centro',
        monitor: 'M1',
        notes: '',
        customFields: { Zona: 'A1' },
      },
    ],
  };

  const migrated = migrateProject(legacy);
  assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.ok(migrated.stagePlot.layers.length >= 1);
  assert.equal(migrated.stagePlot.shapes[0].sides, 6);
  assert.ok(migrated.stagePlot.shapes[0].layerId.length > 0);
  assert.equal(migrated.stagePlot.connections[0].fromAnchor, 'center');
  assert.equal(migrated.stagePlot.connections[0].direction, 'uni');
  assert.ok(migrated.inputListCustomColumns.includes('Zona'));
  assert.ok(migrated.diagrams.length >= 1);
});

test('validateAndNormalizeProjectBundle rejects malformed input and normalizes valid bundle', () => {
  assert.equal(validateAndNormalizeProjectBundle(null).valid, false);
  assert.equal(validateAndNormalizeProjectBundle({ id: 'x' }).valid, false);

  const valid = validateAndNormalizeProjectBundle({
    id: 'p-valid',
    metadata: { showName: 'Show Ok' },
    stagePlot: { shapes: [] },
    inputList: [],
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.project?.schemaVersion, CURRENT_SCHEMA_VERSION);
});

test('validateWorkspaceBackup validates format, normalizes projects, and restores settings', () => {
  assert.equal(validateWorkspaceBackup({ format: 'wrong', projects: [] }).valid, false);

  const backup = {
    format: 'stageflow-workspace-backup-v1',
    projects: [
      {
        id: 'p1',
        metadata: { showName: 'Festival' },
        stagePlot: { shapes: [] },
        inputList: [],
      },
    ],
    libraries: [
      { id: 'lib1', name: 'Block Custom', kind: 'diagram-block', category: 'Custom', data: {}, createdAt: 1000 },
    ],
    settings: {
      id: 'global',
      theme: 'light',
      uiLanguage: 'ca',
      defaultExportLanguage: 'en',
      autosaveEnabled: false,
      lastActiveProjectId: 'p1',
    },
  };

  const result = validateWorkspaceBackup(backup);
  assert.equal(result.valid, true);
  assert.equal(result.projects.length, 1);
  assert.equal(result.libraries.length, 1);
  assert.equal(result.settings?.theme, 'light');
  assert.equal(result.settings?.uiLanguage, 'ca');
  assert.equal(result.settings?.defaultExportLanguage, 'en');
  assert.equal(result.settings?.autosaveEnabled, false);
});

test('saveManager coalesces rapid edits, enforces MAX_UNDO_STEPS, and supports undo/redo', () => {
  let h = createEmptyHistory<string>();
  h = pushUndoSnapshot(h, 'v0', 1000, 'edit-title');
  h = pushUndoSnapshot(h, 'v1', 1200, 'edit-title');
  h = pushUndoSnapshot(h, 'v2', 1500, 'edit-title');
  assert.equal(h.undoStack.length, 1);
  assert.equal(h.undoStack[0], 'v0');

  h = pushUndoSnapshot(h, 'v3', 3000, 'edit-title');
  assert.equal(h.undoStack.length, 2);

  const u1 = stepUndo(h, 'v4');
  assert.equal(u1.restored, 'v3');
  assert.equal(u1.history.redoStack[0], 'v4');

  const r1 = stepRedo(u1.history, 'v3');
  assert.equal(r1.restored, 'v4');

  let bounded = createEmptyHistory<number>();
  for (let i = 0; i < MAX_UNDO_STEPS + 15; i++) {
    bounded = pushUndoSnapshot(bounded, i, i * 2000);
  }
  assert.equal(bounded.undoStack.length, MAX_UNDO_STEPS);
  assert.equal(bounded.undoStack[0], 15);
});

function makeMeta(showName: string) {
  return {
    showName,
    artistOrBand: '',
    organizerCompany: '',
    soundCompany: '',
    venue: '',
    location: '',
    date: '',
    productionManager: '',
    technicalManager: '',
    contacts: '',
    componentCount: 0,
    description: '',
    observations: '',
  };
}

test('ProjectSaveQueue serializes writes and preserves edits made while an async save is in flight', async () => {
  const baseProj = migrateProject({ id: 'proj-conc', metadata: makeMeta('Rev 1') });
  const persistedOrder: string[] = [];
  const persistedLatestFlags: boolean[] = [];

  let releaseFirstWrite!: () => void;
  let writeCount = 0;

  const queue = new ProjectSaveQueue({
    writer: async (proj) => {
      writeCount += 1;
      if (writeCount === 1) {
        await new Promise<void>((resolve) => {
          releaseFirstWrite = resolve;
        });
      }
      persistedOrder.push(proj.metadata.showName);
      return proj;
    },
    onProjectPersisted: (_saved, isLatest) => {
      persistedLatestFlags.push(isLatest);
    },
  });

  queue.enqueue({ ...baseProj, metadata: { ...baseProj.metadata, showName: 'Rev 1' } }, 'Edit 1');
  const flushPromise1 = queue.flush();

  // Wait a microtask so write #1 is actively awaiting inside writer
  await Promise.resolve();

  // User edits project again while Rev 1 is still writing
  queue.enqueue({ ...baseProj, metadata: { ...baseProj.metadata, showName: 'Rev 2' } }, 'Edit 2');
  assert.equal(queue.hasPending('proj-conc'), true);

  // Concurrent flush call joins activeFlush without launching parallel writer
  const flushPromise2 = queue.flush();
  assert.equal(writeCount, 1);

  releaseFirstWrite();
  const [ok1, ok2] = await Promise.all([flushPromise1, flushPromise2]);

  assert.equal(ok1, true);
  assert.equal(ok2, true);
  assert.deepEqual(persistedOrder, ['Rev 1', 'Rev 2']);
  assert.deepEqual(persistedLatestFlags, [false, true]);
  assert.equal(queue.hasPending('proj-conc'), false);
  assert.equal(queue.getSavedRevision('proj-conc'), queue.getLatestRevision('proj-conc'));
});

test('ProjectSaveQueue flushes pending project before switching and preserves newer edits on write error', async () => {
  const projA = migrateProject({ id: 'proj-A', metadata: makeMeta('Show A v1') });
  const projB = migrateProject({ id: 'proj-B', metadata: makeMeta('Show B v1') });
  const dbStore = new Map<string, string>();
  let failNext = true;
  let releaseFailWrite!: () => void;

  const queue = new ProjectSaveQueue({
    writer: async (proj) => {
      if (failNext) {
        await new Promise<void>((resolve) => {
          releaseFailWrite = resolve;
        });
        failNext = false;
        throw new Error('Simulated transient IndexedDB quota error');
      }
      dbStore.set(proj.id, proj.metadata.showName);
      return proj;
    },
  });

  // Scenario: Project A has pending edit, write fails while an even newer edit arrives
  queue.enqueue({ ...projA, metadata: { ...projA.metadata, showName: 'Show A failed' } });
  const errFlush = queue.flush();
  await Promise.resolve();
  queue.enqueue({ ...projA, metadata: { ...projA.metadata, showName: 'Show A newest' } });
  releaseFailWrite();

  const okErr = await errFlush;
  assert.equal(okErr, false);
  assert.equal(queue.hasPending('proj-A'), true);

  // Retry flush before switching to Project B: must persist 'Show A newest', NOT the older failed snapshot
  const retryOk = await queue.flush();
  assert.equal(retryOk, true);
  assert.equal(dbStore.get('proj-A'), 'Show A newest');

  // Now modify Project B and flush cleanly without affecting Project A
  queue.enqueue({ ...projB, metadata: { ...projB.metadata, showName: 'Show B updated' } });
  assert.equal(await queue.flush(), true);
  assert.equal(dbStore.get('proj-A'), 'Show A newest');
  assert.equal(dbStore.get('proj-B'), 'Show B updated');
});
