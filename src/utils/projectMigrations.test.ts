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
  // Rapid edits with same key within 900ms coalesce into a single undo snapshot
  h = pushUndoSnapshot(h, 'v0', 1000, 'edit-title');
  h = pushUndoSnapshot(h, 'v1', 1200, 'edit-title');
  h = pushUndoSnapshot(h, 'v2', 1500, 'edit-title');
  assert.equal(h.undoStack.length, 1);
  assert.equal(h.undoStack[0], 'v0');

  // After window expires, new push creates second step
  h = pushUndoSnapshot(h, 'v3', 3000, 'edit-title');
  assert.equal(h.undoStack.length, 2);

  // Undo & Redo
  const u1 = stepUndo(h, 'v4');
  assert.equal(u1.restored, 'v3');
  assert.equal(u1.history.redoStack[0], 'v4');

  const r1 = stepRedo(u1.history, 'v3');
  assert.equal(r1.restored, 'v4');

  // Enforce MAX_UNDO_STEPS bound
  let bounded = createEmptyHistory<number>();
  for (let i = 0; i < MAX_UNDO_STEPS + 15; i++) {
    bounded = pushUndoSnapshot(bounded, i, i * 2000);
  }
  assert.equal(bounded.undoStack.length, MAX_UNDO_STEPS);
  assert.equal(bounded.undoStack[0], 15);
});
