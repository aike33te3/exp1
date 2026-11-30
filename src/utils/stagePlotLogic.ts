import type {
  StageConnection,
  StageLayer,
  StagePlotData,
  StageShape,
} from '../types/stageflow';

export type AnchorSide = 'center' | 'top' | 'bottom' | 'left' | 'right';
export type AlignMode = 'left' | 'centerH' | 'right' | 'top' | 'middleV' | 'bottom';

export function getShapeAnchorPoint(
  shape: StageShape,
  anchor: AnchorSide = 'center',
  pxPerM: number,
  pad = 0
): { x: number; y: number } {
  const x = pad + shape.x * pxPerM;
  const y = pad + shape.y * pxPerM;
  const w = shape.width * pxPerM;
  const h = shape.height * pxPerM;
  const cx = x + w / 2;
  const cy = y + h / 2;

  let local = { dx: 0, dy: 0 };
  switch (anchor) {
    case 'top':
      local = { dx: 0, dy: -h / 2 };
      break;
    case 'bottom':
      local = { dx: 0, dy: h / 2 };
      break;
    case 'left':
      local = { dx: -w / 2, dy: 0 };
      break;
    case 'right':
      local = { dx: w / 2, dy: 0 };
      break;
    default:
      local = { dx: 0, dy: 0 };
  }

  if (shape.rotation) {
    const rad = (shape.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return {
      x: cx + local.dx * cos - local.dy * sin,
      y: cy + local.dx * sin + local.dy * cos,
    };
  }

  return { x: cx + local.dx, y: cy + local.dy };
}

export function getAllShapeAnchors(
  shape: StageShape,
  pxPerM: number,
  pad = 0
): { anchor: AnchorSide; x: number; y: number }[] {
  const sides: AnchorSide[] = ['top', 'right', 'bottom', 'left', 'center'];
  return sides.map((anchor) => ({
    anchor,
    ...getShapeAnchorPoint(shape, anchor, pxPerM, pad),
  }));
}

export interface RoutedStageConnection {
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  mid: { x: number; y: number };
  /** 3 points (start, control/midpoint, end) suitable for quadratic bezier or Konva tension curve */
  curvePoints: [number, number, number, number, number, number];
}

/**
 * Computes routed cable coordinates that automatically spread apart parallel or
 * overlapping cables between the same pair of objects or along shared horizontal/vertical tracks.
 */
export function computeRoutedStageConnection(
  fromShape: StageShape,
  toShape: StageShape,
  conn: StageConnection,
  allConnections: StageConnection[],
  pxPerM: number,
  pad = 0
): RoutedStageConnection {
  const p1 = getShapeAnchorPoint(fromShape, conn.fromAnchor ?? 'center', pxPerM, pad);
  const p2 = getShapeAnchorPoint(toShape, conn.toAnchor ?? 'center', pxPerM, pad);

  // Determine lane index among parallel connections between the same two shapes (regardless of direction)
  const pairKey = (a: string, b: string) => (a < b ? `${a}::${b}` : `${b}::${a}`);
  const targetPair = pairKey(conn.fromShapeId, conn.toShapeId);
  const siblings = allConnections.filter((c) => pairKey(c.fromShapeId, c.toShapeId) === targetPair);
  const siblingIdx = Math.max(0, siblings.findIndex((c) => c.id === conn.id));

  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy) || 1;
  // Unit normal perpendicular to line
  const nx = -dy / len;
  const ny = dx / len;

  // Automatic offset if multiple siblings share endpoints, or if explicit curveOffset is provided
  let autoOffset = 0;
  if (siblings.length > 1) {
    const centered = siblingIdx - (siblings.length - 1) / 2;
    autoOffset = centered * 28;
  } else {
    // Gentle arc if anchors face away or share axis across crowded stage
    const isNearlyStraightH = Math.abs(dy) < 12 && Math.abs(dx) > 120;
    const isNearlyStraightV = Math.abs(dx) < 12 && Math.abs(dy) > 120;
    if (isNearlyStraightH || isNearlyStraightV) {
      // Deterministic tiny offset by connection index to prevent exact overlap with unrelated cables
      const globalIdx = allConnections.findIndex((c) => c.id === conn.id);
      autoOffset = ((globalIdx % 3) - 1) * 14;
    }
  }

  const offsetPx = Number.isFinite(conn.curveOffset) ? (conn.curveOffset as number) : autoOffset;

  const mid = {
    x: (p1.x + p2.x) / 2 + nx * offsetPx,
    y: (p1.y + p2.y) / 2 + ny * offsetPx,
  };

  return {
    p1,
    p2,
    mid,
    curvePoints: [p1.x, p1.y, mid.x, mid.y, p2.x, p2.y],
  };
}

export function alignStageShapes(
  shapes: StageShape[],
  selectedIds: string[],
  mode: AlignMode,
  stageWidthMeters: number,
  stageDepthMeters: number,
  snapFn: (v: number) => number = (v) => Math.round(v * 100) / 100
): StageShape[] {
  if (selectedIds.length === 0) return shapes;
  const selectedSet = new Set(selectedIds);
  const selected = shapes.filter((s) => selectedSet.has(s.id) && !s.locked);
  if (selected.length === 0) return shapes;

  // If single shape selected, align against the stage bounds; if multiple, align relative to selection bbox
  const single = selected.length === 1;
  const minX = single ? 0 : Math.min(...selected.map((s) => s.x));
  const maxX = single ? stageWidthMeters : Math.max(...selected.map((s) => s.x + s.width));
  const minY = single ? 0 : Math.min(...selected.map((s) => s.y));
  const maxY = single ? stageDepthMeters : Math.max(...selected.map((s) => s.y + s.height));
  const centerX = (minX + maxX) / 2;
  const middleY = (minY + maxY) / 2;

  return shapes.map((s) => {
    if (!selectedSet.has(s.id) || s.locked) return s;
    switch (mode) {
      case 'left':
        return { ...s, x: snapFn(minX) };
      case 'centerH':
        return { ...s, x: snapFn(centerX - s.width / 2) };
      case 'right':
        return { ...s, x: snapFn(maxX - s.width) };
      case 'top':
        return { ...s, y: snapFn(minY) };
      case 'middleV':
        return { ...s, y: snapFn(middleY - s.height / 2) };
      case 'bottom':
        return { ...s, y: snapFn(maxY - s.height) };
      default:
        return s;
    }
  });
}

export function distributeStageShapes(
  shapes: StageShape[],
  selectedIds: string[],
  axis: 'horizontal' | 'vertical',
  snapFn: (v: number) => number = (v) => Math.round(v * 100) / 100
): StageShape[] {
  if (selectedIds.length < 3) return shapes;
  const selectedSet = new Set(selectedIds);
  const unlocked = shapes.filter((s) => selectedSet.has(s.id) && !s.locked);
  if (unlocked.length < 3) return shapes;

  const sorted = [...unlocked].sort((a, b) =>
    axis === 'horizontal' ? a.x - b.x : a.y - b.y
  );

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const updates = new Map<string, { x?: number; y?: number }>();

  if (axis === 'horizontal') {
    const firstCenter = first.x + first.width / 2;
    const lastCenter = last.x + last.width / 2;
    const step = (lastCenter - firstCenter) / (sorted.length - 1);
    sorted.forEach((s, idx) => {
      if (idx === 0 || idx === sorted.length - 1) return;
      const targetCenter = firstCenter + step * idx;
      updates.set(s.id, { x: snapFn(targetCenter - s.width / 2) });
    });
  } else {
    const firstCenter = first.y + first.height / 2;
    const lastCenter = last.y + last.height / 2;
    const step = (lastCenter - firstCenter) / (sorted.length - 1);
    sorted.forEach((s, idx) => {
      if (idx === 0 || idx === sorted.length - 1) return;
      const targetCenter = firstCenter + step * idx;
      updates.set(s.id, { y: snapFn(targetCenter - s.height / 2) });
    });
  }

  return shapes.map((s) => {
    const patch = updates.get(s.id);
    return patch ? { ...s, ...patch } : s;
  });
}

export interface SnapGuide {
  orientation: 'v' | 'h';
  posMeters: number;
}

export function computeSmartSnapGuides(
  movingRect: { x: number; y: number; width: number; height: number },
  otherShapes: StageShape[],
  stageWidthMeters: number,
  stageDepthMeters: number,
  thresholdMeters = 0.14
): { x: number; y: number; guides: SnapGuide[] } {
  const guides: SnapGuide[] = [];
  let snappedX = movingRect.x;
  let snappedY = movingRect.y;

  const mCx = movingRect.x + movingRect.width / 2;
  const mCy = movingRect.y + movingRect.height / 2;
  const stageCx = stageWidthMeters / 2;
  const stageCy = stageDepthMeters / 2;

  const candidateX: number[] = [stageCx];
  const candidateY: number[] = [stageCy];
  for (const s of otherShapes) {
    candidateX.push(s.x + s.width / 2, s.x, s.x + s.width);
    candidateY.push(s.y + s.height / 2, s.y, s.y + s.height);
  }

  let bestDx = thresholdMeters + 1;
  for (const cx of candidateX) {
    // Center align
    if (Math.abs(mCx - cx) < bestDx) {
      bestDx = Math.abs(mCx - cx);
      snappedX = cx - movingRect.width / 2;
    }
    // Left align
    if (Math.abs(movingRect.x - cx) < bestDx) {
      bestDx = Math.abs(movingRect.x - cx);
      snappedX = cx;
    }
  }
  if (bestDx <= thresholdMeters) {
    const alignedCx = snappedX + movingRect.width / 2;
    const matched = candidateX.find(
      (cx) => Math.abs(alignedCx - cx) < 0.001 || Math.abs(snappedX - cx) < 0.001
    );
    if (matched !== undefined) guides.push({ orientation: 'v', posMeters: matched });
  }

  let bestDy = thresholdMeters + 1;
  for (const cy of candidateY) {
    if (Math.abs(mCy - cy) < bestDy) {
      bestDy = Math.abs(mCy - cy);
      snappedY = cy - movingRect.height / 2;
    }
    if (Math.abs(movingRect.y - cy) < bestDy) {
      bestDy = Math.abs(movingRect.y - cy);
      snappedY = cy;
    }
  }
  if (bestDy <= thresholdMeters) {
    const alignedCy = snappedY + movingRect.height / 2;
    const matched = candidateY.find(
      (cy) => Math.abs(alignedCy - cy) < 0.001 || Math.abs(snappedY - cy) < 0.001
    );
    if (matched !== undefined) guides.push({ orientation: 'h', posMeters: matched });
  }

  return {
    x: Math.round(snappedX * 100) / 100,
    y: Math.round(snappedY * 100) / 100,
    guides,
  };
}

// --- Stage Layer CRUD Helpers ---
export function addStageLayer(stagePlot: StagePlotData, name: string, id: string): StagePlotData {
  const trimmed = name.trim();
  if (!trimmed) return stagePlot;
  const newLayer: StageLayer = { id, name: trimmed, visible: true, locked: false };
  return {
    ...stagePlot,
    layers: [...stagePlot.layers, newLayer],
  };
}

export function renameStageLayer(stagePlot: StagePlotData, layerId: string, name: string): StagePlotData {
  const trimmed = name.trim();
  if (!trimmed) return stagePlot;
  return {
    ...stagePlot,
    layers: stagePlot.layers.map((l) => (l.id === layerId ? { ...l, name: trimmed } : l)),
  };
}

export function deleteStageLayer(stagePlot: StagePlotData, layerId: string): StagePlotData {
  if (stagePlot.layers.length <= 1) return stagePlot;
  const remaining = stagePlot.layers.filter((l) => l.id !== layerId);
  const fallbackId = remaining[0].id;
  return {
    ...stagePlot,
    layers: remaining,
    shapes: stagePlot.shapes.map((s) => (s.layerId === layerId ? { ...s, layerId: fallbackId } : s)),
  };
}

export function reorderStageLayer(stagePlot: StagePlotData, layerId: string, delta: number): StagePlotData {
  const idx = stagePlot.layers.findIndex((l) => l.id === layerId);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= stagePlot.layers.length) return stagePlot;
  const copy = [...stagePlot.layers];
  const [moved] = copy.splice(idx, 1);
  copy.splice(target, 0, moved);
  return { ...stagePlot, layers: copy };
}
