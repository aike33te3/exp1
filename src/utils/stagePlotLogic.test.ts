import test from 'node:test';
import assert from 'node:assert/strict';
import type { StageConnection, StagePlotData, StageShape } from '../types/stageflow';
import {
  addStageLayer,
  alignStageShapes,
  computeRoutedStageConnection,
  computeSmartSnapGuides,
  deleteStageLayer,
  distributeStageShapes,
  getShapeAnchorPoint,
  renameStageLayer,
  reorderStageLayer,
} from './stagePlotLogic';

function makeShape(id: string, x: number, y: number, w = 2, h = 1, extra: Partial<StageShape> = {}): StageShape {
  return {
    id,
    kind: 'rect',
    name: id,
    x,
    y,
    width: w,
    height: h,
    rotation: 0,
    fill: '#1e293b',
    stroke: '#f59e0b',
    strokeWidth: 1.5,
    opacity: 1,
    fontSize: 12,
    textColor: '#ffffff',
    locked: false,
    layerId: 'l1',
    ...extra,
  };
}

test('getShapeAnchorPoint calculates edge anchors with and without rotation', () => {
  const s = makeShape('s1', 2, 4, 2, 1);
  // pxPerM = 100, pad = 0 -> x=200, y=400, w=200, h=100, center=(300, 450)
  assert.deepEqual(getShapeAnchorPoint(s, 'center', 100, 0), { x: 300, y: 450 });
  assert.deepEqual(getShapeAnchorPoint(s, 'top', 100, 0), { x: 300, y: 400 });
  assert.deepEqual(getShapeAnchorPoint(s, 'right', 100, 0), { x: 400, y: 450 });
  assert.deepEqual(getShapeAnchorPoint(s, 'bottom', 100, 0), { x: 300, y: 500 });
  assert.deepEqual(getShapeAnchorPoint(s, 'left', 100, 0), { x: 200, y: 450 });

  // Rotate 90 degrees clockwise: top (0, -50) becomes right (+50, 0) -> (350, 450)
  const rotated = { ...s, rotation: 90 };
  const topRot = getShapeAnchorPoint(rotated, 'top', 100, 0);
  assert.ok(Math.abs(topRot.x - 350) < 0.01);
  assert.ok(Math.abs(topRot.y - 450) < 0.01);
});

test('computeRoutedStageConnection separates parallel sibling cables cleanly', () => {
  const a = makeShape('a', 1, 2, 1, 1);
  const b = makeShape('b', 5, 2, 1, 1);
  const c1: StageConnection = {
    id: 'c1',
    fromShapeId: 'a',
    toShapeId: 'b',
    fromAnchor: 'right',
    toAnchor: 'left',
    cableType: 'XLR',
    label: 'L',
    color: '#14b8a6',
    dashed: false,
    isArrow: true,
  };
  const c2: StageConnection = {
    ...c1,
    id: 'c2',
    label: 'R',
  };
  const all = [c1, c2];
  const r1 = computeRoutedStageConnection(a, b, c1, all, 100, 0);
  const r2 = computeRoutedStageConnection(a, b, c2, all, 100, 0);

  assert.notEqual(r1.mid.y, r2.mid.y);
  assert.ok(Math.abs(r1.mid.y - r2.mid.y) >= 20);
});

test('alignStageShapes and distributeStageShapes position shapes accurately while respecting locks', () => {
  const s1 = makeShape('s1', 1, 1, 1, 1);
  const s2 = makeShape('s2', 5, 3, 1, 1);
  const s3 = makeShape('s3', 9, 5, 1, 1);
  const locked = makeShape('s4', 2, 2, 1, 1, { locked: true });

  const alignedLeft = alignStageShapes([s1, s2, locked], ['s1', 's2', 's4'], 'left', 12, 8);
  assert.equal(alignedLeft.find((s) => s.id === 's2')?.x, 1);
  assert.equal(alignedLeft.find((s) => s.id === 's4')?.x, 2);

  // Single shape aligns to stage center (12m stage -> width 1m -> x = 5.5)
  const singleCentered = alignStageShapes([s1], ['s1'], 'centerH', 12, 8);
  assert.equal(singleCentered[0].x, 5.5);

  // Distribute 3 shapes horizontally: s1(x=1), s2(x=5 -> stays center between 1 and 9), s3(x=9)
  const skewed = makeShape('s2', 2.2, 3, 1, 1);
  const distributed = distributeStageShapes([s1, skewed, s3], ['s1', 's2', 's3'], 'horizontal');
  assert.equal(distributed.find((s) => s.id === 's2')?.x, 5);
});

test('computeSmartSnapGuides snaps moving object to stage center or neighbor edges', () => {
  const neighbor = makeShape('n1', 4, 2, 2, 1);
  const snapRes = computeSmartSnapGuides(
    { x: 4.08, y: 5, width: 2, height: 1 },
    [neighbor],
    12,
    8,
    0.15
  );
  assert.equal(snapRes.x, 4);
  assert.ok(snapRes.guides.some((g) => g.orientation === 'v'));
});

test('Stage layer CRUD supports add, rename, reorder, and delete with shape reassignment', () => {
  const basePlot: StagePlotData = {
    stageWidthMeters: 10,
    stageDepthMeters: 8,
    gridStepMeters: 0.5,
    snapToGrid: true,
    showGrid: true,
    showRuler: true,
    audienceSide: 'bottom',
    stageOrientationLabel: 'PÚBLICO',
    layers: [
      { id: 'l1', name: 'Base', visible: true, locked: false },
      { id: 'l2', name: 'Equipos', visible: true, locked: false },
    ],
    shapes: [makeShape('s1', 1, 1, 1, 1, { layerId: 'l2' })],
    connections: [],
  };

  const added = addStageLayer(basePlot, 'Monitores', 'l3');
  assert.equal(added.layers.length, 3);
  assert.equal(added.layers[2].name, 'Monitores');

  const renamed = renameStageLayer(added, 'l3', 'Cuñas');
  assert.equal(renamed.layers[2].name, 'Cuñas');

  const reordered = reorderStageLayer(renamed, 'l3', -1);
  assert.equal(reordered.layers[1].id, 'l3');

  const deleted = deleteStageLayer(reordered, 'l2');
  assert.equal(deleted.layers.some((l) => l.id === 'l2'), false);
  // Shape formerly on l2 is reassigned to remaining fallback layer
  assert.equal(deleted.shapes[0].layerId, deleted.layers[0].id);
});
