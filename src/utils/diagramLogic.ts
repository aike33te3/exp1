import type {
  DiagramDocument,
  DiagramNodeRecord,
} from '../types/stageflow';

export type DiagramAlignMode = 'left' | 'centerH' | 'right' | 'top' | 'middleV' | 'bottom';

export function applyDiagramNodesDeletion(
  diagram: DiagramDocument,
  deletedNodeIds: string[]
): DiagramDocument {
  if (deletedNodeIds.length === 0) return diagram;
  const delSet = new Set(deletedNodeIds);
  const nextNodes = diagram.nodes.filter((n) => !delSet.has(n.id));
  const nextEdges = diagram.edges.filter(
    (e) => !delSet.has(e.source) && !delSet.has(e.target)
  );
  return {
    ...diagram,
    nodes: nextNodes,
    edges: nextEdges,
  };
}

export function applyDiagramEdgesDeletion(
  diagram: DiagramDocument,
  deletedEdgeIds: string[]
): DiagramDocument {
  if (deletedEdgeIds.length === 0) return diagram;
  const delSet = new Set(deletedEdgeIds);
  return {
    ...diagram,
    edges: diagram.edges.filter((e) => !delSet.has(e.id)),
  };
}

export function alignDiagramNodes(
  nodes: DiagramNodeRecord[],
  selectedNodeIds: string[],
  mode: DiagramAlignMode
): DiagramNodeRecord[] {
  const targets =
    selectedNodeIds.length >= 2
      ? nodes.filter((n) => selectedNodeIds.includes(n.id))
      : nodes;
  if (targets.length < 2) return nodes;

  const targetIds = new Set(targets.map((n) => n.id));
  const getW = (n: DiagramNodeRecord) => n.data.width || 220;
  const getH = (n: DiagramNodeRecord) =>
    Math.max(n.data.height || 120, 56 + (n.data.ports?.length || 0) * 24);

  const minX = Math.min(...targets.map((n) => n.position.x));
  const maxX = Math.max(...targets.map((n) => n.position.x + getW(n)));
  const minY = Math.min(...targets.map((n) => n.position.y));
  const maxY = Math.max(...targets.map((n) => n.position.y + getH(n)));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  return nodes.map((n) => {
    if (!targetIds.has(n.id)) return n;
    const w = getW(n);
    const h = getH(n);
    switch (mode) {
      case 'left':
        return { ...n, position: { ...n.position, x: minX } };
      case 'centerH':
        return { ...n, position: { ...n.position, x: Math.round(cx - w / 2) } };
      case 'right':
        return { ...n, position: { ...n.position, x: Math.round(maxX - w) } };
      case 'top':
        return { ...n, position: { ...n.position, y: minY } };
      case 'middleV':
        return { ...n, position: { ...n.position, y: Math.round(cy - h / 2) } };
      case 'bottom':
        return { ...n, position: { ...n.position, y: Math.round(maxY - h) } };
      default:
        return n;
    }
  });
}

export function distributeDiagramNodes(
  nodes: DiagramNodeRecord[],
  selectedNodeIds: string[],
  axis: 'horizontal' | 'vertical'
): DiagramNodeRecord[] {
  const targets =
    selectedNodeIds.length >= 3
      ? nodes.filter((n) => selectedNodeIds.includes(n.id))
      : nodes;
  if (targets.length < 3) return nodes;

  const getW = (n: DiagramNodeRecord) => n.data.width || 220;
  const getH = (n: DiagramNodeRecord) =>
    Math.max(n.data.height || 120, 56 + (n.data.ports?.length || 0) * 24);

  const sorted = [...targets].sort((a, b) =>
    axis === 'horizontal' ? a.position.x - b.position.x : a.position.y - b.position.y
  );

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const updates = new Map<string, { x?: number; y?: number }>();

  if (axis === 'horizontal') {
    const firstCenter = first.position.x + getW(first) / 2;
    const lastCenter = last.position.x + getW(last) / 2;
    const step = (lastCenter - firstCenter) / (sorted.length - 1);
    sorted.forEach((n, idx) => {
      if (idx === 0 || idx === sorted.length - 1) return;
      updates.set(n.id, { x: Math.round(firstCenter + step * idx - getW(n) / 2) });
    });
  } else {
    const firstCenter = first.position.y + getH(first) / 2;
    const lastCenter = last.position.y + getH(last) / 2;
    const step = (lastCenter - firstCenter) / (sorted.length - 1);
    sorted.forEach((n, idx) => {
      if (idx === 0 || idx === sorted.length - 1) return;
      updates.set(n.id, { y: Math.round(firstCenter + step * idx - getH(n) / 2) });
    });
  }

  return nodes.map((n) => {
    const patch = updates.get(n.id);
    return patch ? { ...n, position: { ...n.position, ...patch } } : n;
  });
}

export function duplicateDiagramNodes(
  nodes: DiagramNodeRecord[],
  selectedNodeIds: string[],
  uidFn: (prefix: string) => string
): { nextNodes: DiagramNodeRecord[]; createdIds: string[] } {
  const selSet = new Set(selectedNodeIds);
  const sources = nodes.filter((n) => selSet.has(n.id));
  if (sources.length === 0) return { nextNodes: nodes, createdIds: [] };

  const created: DiagramNodeRecord[] = sources.map((orig) => ({
    id: uidFn('dnode'),
    position: { x: orig.position.x + 45, y: orig.position.y + 45 },
    data: {
      ...orig.data,
      label: `${orig.data.label} (Copia)`,
      ports: (orig.data.ports || []).map((p) => ({
        ...p,
        id: uidFn('port'),
        customProperties: p.customProperties ? { ...p.customProperties } : undefined,
      })),
    },
  }));

  return {
    nextNodes: [...nodes, ...created],
    createdIds: created.map((c) => c.id),
  };
}
