import test from 'node:test';
import assert from 'node:assert/strict';
import type { StageFlowProject } from '../types/stageflow';
import {
  CURRENT_SCHEMA_VERSION,
  duplicateProjectRecord,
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

test('ProjectSaveQueue.deleteProject prevents deleted project resurrection when write is in-flight or queued', async () => {
  const projA = migrateProject({ id: 'proj-del', metadata: makeMeta('Show A v1') });
  const projB = migrateProject({ id: 'proj-stay', metadata: makeMeta('Show B v1') });
  const dbStore = new Map<string, string>();
  const persistedIds: string[] = [];
  const statusEvents: string[] = [];
  let releaseWrite!: () => void;
  let writeStarted = false;
  let deleterCalledBeforeWriteFinished = false;
  let writeFinished = false;

  const queue = new ProjectSaveQueue({
    writer: async (proj) => {
      if (proj.id === 'proj-del') {
        writeStarted = true;
        await new Promise<void>((resolve) => {
          releaseWrite = resolve;
        });
        writeFinished = true;
      }
      dbStore.set(proj.id, proj.metadata.showName);
      return proj;
    },
    onStatusChange: (status) => {
      statusEvents.push(status);
    },
    onProjectPersisted: (saved) => {
      persistedIds.push(saved.id);
    },
  });

  // Start an async write for proj-del and enqueue an extra pending edit for proj-del + proj-stay
  queue.enqueue({ ...projA, metadata: { ...projA.metadata, showName: 'Show A writing' } });
  const flushPromise = queue.flush();
  await Promise.resolve();
  assert.equal(writeStarted, true);

  queue.enqueue({ ...projA, metadata: { ...projA.metadata, showName: 'Show A newer pending' } });
  queue.enqueue({ ...projB, metadata: { ...projB.metadata, showName: 'Show B newest' } });

  // Delete proj-del while its first write is STILL in flight
  const deletePromise = queue.deleteProject('proj-del', async () => {
    if (!writeFinished) {
      deleterCalledBeforeWriteFinished = true;
    }
    dbStore.delete('proj-del');
  });

  // Immediately after requesting deletion, proj-del is tombstoned and future enqueues are ignored
  assert.equal(queue.isDeleted('proj-del'), true);
  assert.equal(queue.hasPending('proj-del'), false);
  assert.equal(queue.enqueue(projA, 'Zombie edit'), 0);

  // Release the slow write
  releaseWrite();
  const [flushOk] = await Promise.all([flushPromise, deletePromise]);

  assert.equal(flushOk, true);
  assert.equal(deleterCalledBeforeWriteFinished, false);
  // Deleted project must NOT exist in DB and must NOT trigger onProjectPersisted
  assert.equal(dbStore.has('proj-del'), false);
  assert.equal(persistedIds.includes('proj-del'), false);
  // proj-stay must still persist cleanly
  assert.equal(dbStore.get('proj-stay'), 'Show B newest');
  assert.equal(statusEvents.includes('error'), false);
});

test('ProjectSaveQueue.deleteProject suppresses transient errors from in-flight deleted write without resurrecting', async () => {
  const projA = migrateProject({ id: 'proj-err-del', metadata: makeMeta('Err Del') });
  const statusEvents: string[] = [];
  let releaseReject!: () => void;

  const queue = new ProjectSaveQueue({
    writer: async () => {
      await new Promise<void>((resolve) => {
        releaseReject = resolve;
      });
      throw new Error('Write rejected after delete');
    },
    onStatusChange: (status) => {
      statusEvents.push(status);
    },
  });

  queue.enqueue(projA);
  const flushPromise = queue.flush();
  await Promise.resolve();

  let deletedInDb = false;
  const delPromise = queue.deleteProject('proj-err-del', async () => {
    deletedInDb = true;
  });

  releaseReject();
  const [flushOk] = await Promise.all([flushPromise, delPromise]);

  assert.equal(flushOk, true);
  assert.equal(deletedInDb, true);
  assert.equal(queue.hasPending('proj-err-del'), false);
  assert.equal(queue.getLastError(), null);
  assert.equal(statusEvents.includes('error'), false);
});

test('duplicateProjectRecord generates unique IDs across all entities while preserving cross-module references', () => {
  const orig = migrateProject({
    id: 'proj-orig',
    archived: true,
    metadata: makeMeta('Festival Origen'),
    stagePlot: {
      stageWidthMeters: 12,
      stageDepthMeters: 8,
      gridStepMeters: 0.5,
      snapToGrid: true,
      showGrid: true,
      showRuler: true,
      audienceSide: 'bottom',
      stageOrientationLabel: 'PÚBLICO',
      layers: [{ id: 'l-1', name: 'Equipos', visible: true, locked: false }],
      shapes: [
        {
          id: 'shp-1',
          kind: 'rect',
          name: 'Stagebox 1',
          x: 2,
          y: 2,
          width: 1,
          height: 1,
          rotation: 0,
          fill: '#111',
          stroke: '#14b8a6',
          strokeWidth: 2,
          opacity: 1,
          fontSize: 12,
          textColor: '#fff',
          locked: false,
          layerId: 'l-1',
          linkedChannelIds: ['ch-1'],
        },
        {
          id: 'shp-2',
          kind: 'rect',
          name: 'Mesa',
          x: 5,
          y: 2,
          width: 1,
          height: 1,
          rotation: 0,
          fill: '#111',
          stroke: '#f59e0b',
          strokeWidth: 2,
          opacity: 1,
          fontSize: 12,
          textColor: '#fff',
          locked: false,
          layerId: 'l-1',
        },
      ],
      connections: [
        {
          id: 'sc-1',
          fromShapeId: 'shp-1',
          toShapeId: 'shp-2',
          cableType: 'CAT6',
          label: 'AES50',
          color: '#14b8a6',
          dashed: false,
          isArrow: true,
        },
      ],
    },
    diagrams: [
      {
        id: 'diag-orig',
        name: 'Audio Principal',
        nodes: [
          {
            id: 'dn-1',
            position: { x: 100, y: 100 },
            data: {
              label: 'SB1',
              description: 'Stagebox',
              kind: 'stagebox',
              color: '#111',
              borderColor: '#14b8a6',
              width: 200,
              height: 100,
              ports: [{ id: 'p-1', name: 'Out 1', direction: 'out', connectorType: 'XLR', signalType: 'audio-mic' }],
            },
          },
          {
            id: 'dn-2',
            position: { x: 400, y: 100 },
            data: {
              label: 'FOH',
              description: 'Console',
              kind: 'console',
              color: '#111',
              borderColor: '#f59e0b',
              width: 200,
              height: 100,
              ports: [{ id: 'p-2', name: 'In 1', direction: 'in', connectorType: 'XLR', signalType: 'audio-mic' }],
            },
          },
        ],
        edges: [
          {
            id: 'e-1',
            source: 'dn-1',
            target: 'dn-2',
            sourceHandle: 'p-1',
            targetHandle: 'p-2',
            data: {
              sourcePortId: 'p-1',
              targetPortId: 'p-2',
              signalType: 'audio-mic',
              cableType: 'XLR',
              channel: '1',
              lengthMeters: 15,
              color: '#14b8a6',
              direction: 'uni',
              routeType: 'bezier',
              label: 'Ch 1',
              notes: '',
            },
          },
        ],
      },
    ],
    activeDiagramId: 'diag-orig',
    inputList: [
      {
        id: 'ch-1',
        rowType: 'channel',
        ch: '1',
        instrument: 'Voz',
        musician: 'Ana',
        micBrand: 'Shure',
        model: 'SM58',
        micType: 'Dinámico',
        di: '',
        stand: 'Jirafa',
        connection: 'SB-01',
        phantom48v: false,
        stagePosition: 'Centro',
        monitor: 'M1',
        notes: '',
        linkedStageShapeId: 'shp-1',
        linkedDiagramNodeId: 'dn-1',
        linkedPortId: 'p-1',
      },
    ],
    inventory: [
      {
        id: 'mat-1',
        name: 'SM58',
        model: 'SM58',
        category: 'Microfonía',
        neededQty: 4,
        availableQty: 4,
        supplier: 'Empresa',
        unitPrice: 15,
        ownership: 'rented',
        status: 'Confirmado',
        notes: '',
      },
    ],
    budget: [
      {
        id: 'bud-1',
        concept: 'Alquiler SM58',
        category: 'Material',
        quantity: 4,
        unitPrice: 15,
        taxRate: 21,
        linkedMaterialId: 'mat-1',
        notes: '',
      },
    ],
  });

  let seq = 1;
  const dup = duplicateProjectRecord(orig, (prefix) => `${prefix}-copy-${seq++}`);

  assert.notEqual(dup.id, orig.id);
  assert.equal(dup.archived, false);
  assert.equal(dup.metadata.showName, 'Festival Origen (Copia)');
  assert.equal(dup.schemaVersion, CURRENT_SCHEMA_VERSION);

  // Stage plot IDs remapped cleanly
  const dupLayerId = dup.stagePlot.layers[0].id;
  const dupShp1 = dup.stagePlot.shapes[0];
  const dupShp2 = dup.stagePlot.shapes[1];
  assert.notEqual(dupLayerId, 'l-1');
  assert.notEqual(dupShp1.id, 'shp-1');
  assert.equal(dupShp1.layerId, dupLayerId);
  assert.equal(dup.stagePlot.connections[0].fromShapeId, dupShp1.id);
  assert.equal(dup.stagePlot.connections[0].toShapeId, dupShp2.id);

  // Diagram IDs & edges remapped cleanly
  assert.notEqual(dup.diagrams[0].id, 'diag-orig');
  assert.equal(dup.activeDiagramId, dup.diagrams[0].id);
  const dupN1 = dup.diagrams[0].nodes[0];
  const dupN2 = dup.diagrams[0].nodes[1];
  const dupP1 = dupN1.data.ports[0].id;
  const dupP2 = dupN2.data.ports[0].id;
  assert.notEqual(dupN1.id, 'dn-1');
  assert.notEqual(dupP1, 'p-1');
  assert.equal(dup.diagrams[0].edges[0].source, dupN1.id);
  assert.equal(dup.diagrams[0].edges[0].target, dupN2.id);
  assert.equal(dup.diagrams[0].edges[0].sourceHandle, dupP1);
  assert.equal(dup.diagrams[0].edges[0].targetHandle, dupP2);
  assert.equal(dup.diagrams[0].edges[0].data.sourcePortId, dupP1);
  assert.equal(dup.diagrams[0].edges[0].data.targetPortId, dupP2);

  // Cross-module links updated to duplicated IDs
  const dupRow = dup.inputList[0];
  assert.notEqual(dupRow.id, 'ch-1');
  assert.equal(dupShp1.linkedChannelIds?.[0], dupRow.id);
  assert.equal(dupRow.linkedStageShapeId, dupShp1.id);
  assert.equal(dupRow.linkedDiagramNodeId, dupN1.id);
  assert.equal(dupRow.linkedPortId, dupP1);
  assert.equal(dup.budget[0].linkedMaterialId, dup.inventory[0].id);

  // Original remains untouched
  assert.equal(orig.archived, true);
  assert.equal(orig.inputList[0].linkedStageShapeId, 'shp-1');
});

test('migrateProject v3 and validateWorkspaceBackup preserve rowType section and customFields across inputList and templates', () => {
  const legacyV2 = {
    id: 'proj-sec-v2',
    schemaVersion: 2,
    metadata: makeMeta('Show Secciones'),
    stagePlot: { shapes: [] },
    inputList: [
      {
        id: 'sec-1',
        rowType: 'section' as const,
        ch: '',
        instrument: 'BATERÍA',
        musician: '',
        micBrand: '',
        model: '',
        micType: '',
        di: '',
        stand: '',
        connection: '',
        phantom48v: false,
        stagePosition: '',
        monitor: '',
        notes: '',
      },
      {
        id: 'ch-1',
        rowType: 'channel' as const,
        ch: '1',
        instrument: 'Kick In',
        musician: 'Carlos',
        micBrand: 'Shure',
        model: 'Beta 91A',
        micType: 'Condensador',
        di: '',
        stand: 'Interior',
        connection: 'SB1-01',
        phantom48v: true,
        stagePosition: 'Centro',
        monitor: 'M4',
        notes: 'Gate',
        customFields: { Subsnake: 'A-01', Color: 'Rojo' },
      },
    ],
    inputListTemplates: [
      {
        id: 'tpl-1',
        name: 'Kit Batería',
        rows: [
          {
            rowType: 'section' as const,
            ch: '',
            instrument: 'PERCUSIÓN',
            musician: '',
            micBrand: '',
            model: '',
            micType: '',
            di: '',
            stand: '',
            connection: '',
            phantom48v: true,
            stagePosition: '',
            monitor: '',
            notes: '',
          },
          {
            rowType: 'channel' as const,
            ch: '2',
            instrument: 'Snare Top',
            musician: 'Carlos',
            micBrand: 'Shure',
            model: 'SM57',
            micType: 'Dinámico',
            di: '',
            stand: 'Pinza',
            connection: 'SB1-02',
            phantom48v: false,
            stagePosition: 'Centro',
            monitor: 'M4',
            notes: '',
            customFields: { Subsnake: 'A-02' },
          },
        ],
      },
    ],
  };

  const migrated = migrateProject(legacyV2 as unknown as Partial<StageFlowProject>);
  assert.equal(migrated.schemaVersion, 3);
  assert.equal(migrated.inputList[0].rowType, 'section');
  assert.equal(migrated.inputList[0].ch, '');
  assert.equal(migrated.inputList[0].phantom48v, false);
  assert.equal(migrated.inputList[1].rowType, 'channel');
  assert.deepEqual(migrated.inputList[1].customFields, { Subsnake: 'A-01', Color: 'Rojo' });
  assert.ok(migrated.inputListCustomColumns.includes('Subsnake'));
  assert.ok(migrated.inputListCustomColumns.includes('Color'));

  // Template rows also preserve section & clear phantom48v on section rows
  assert.equal(migrated.inputListTemplates[0].rows[0].rowType, 'section');
  assert.equal(migrated.inputListTemplates[0].rows[0].phantom48v, false);
  assert.equal(migrated.inputListTemplates[0].rows[1].customFields?.Subsnake, 'A-02');

  // Workspace backup round-trip preserves v3 section rows & custom fields
  const backupResult = validateWorkspaceBackup({
    format: 'stageflow-workspace-backup-v1',
    projects: [legacyV2],
    libraries: [],
  });
  assert.equal(backupResult.valid, true);
  assert.equal(backupResult.projects[0].inputList[0].rowType, 'section');
  assert.equal(backupResult.projects[0].inputList[1].customFields?.Color, 'Rojo');
});
