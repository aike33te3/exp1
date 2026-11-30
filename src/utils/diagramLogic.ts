import type {
  DiagramBlockLibraryPayload,
  DiagramDocument,
  DiagramEdgeRecord,
  DiagramNodeData,
  DiagramNodeRecord,
  LibraryItem,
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
  uidFn: (prefix: string) => string,
  edges: DiagramEdgeRecord[] = []
): {
  nextNodes: DiagramNodeRecord[];
  nextEdges: DiagramEdgeRecord[];
  createdIds: string[];
  createdEdgeIds: string[];
} {
  const selSet = new Set(selectedNodeIds);
  const sources = nodes.filter((n) => selSet.has(n.id));
  if (sources.length === 0) {
    return { nextNodes: nodes, nextEdges: edges, createdIds: [], createdEdgeIds: [] };
  }

  const nodeIdMap = new Map<string, string>();
  const portIdMap = new Map<string, string>();

  const createdNodes: DiagramNodeRecord[] = sources.map((orig) => {
    const newNodeId = uidFn('dnode');
    nodeIdMap.set(orig.id, newNodeId);
    const clonedData = structuredClone(orig.data);
    return {
      id: newNodeId,
      position: { x: orig.position.x + 45, y: orig.position.y + 45 },
      data: {
        ...clonedData,
        label: `${clonedData.label} (Copia)`,
        ports: (clonedData.ports || []).map((p) => {
          const newPortId = uidFn('port');
          portIdMap.set(p.id, newPortId);
          return {
            ...p,
            id: newPortId,
            customProperties: p.customProperties ? { ...p.customProperties } : undefined,
          };
        }),
      },
    };
  });

  const createdEdges: DiagramEdgeRecord[] = edges
    .filter((e) => nodeIdMap.has(e.source) && nodeIdMap.has(e.target))
    .map((origEdge) => {
      const clonedData = structuredClone(origEdge.data);
      const nextSourcePort = clonedData.sourcePortId
        ? portIdMap.get(clonedData.sourcePortId) ?? clonedData.sourcePortId
        : '';
      const nextTargetPort = clonedData.targetPortId
        ? portIdMap.get(clonedData.targetPortId) ?? clonedData.targetPortId
        : '';
      return {
        id: uidFn('edge'),
        source: nodeIdMap.get(origEdge.source)!,
        target: nodeIdMap.get(origEdge.target)!,
        sourceHandle: origEdge.sourceHandle
          ? portIdMap.get(origEdge.sourceHandle) ?? origEdge.sourceHandle
          : undefined,
        targetHandle: origEdge.targetHandle
          ? portIdMap.get(origEdge.targetHandle) ?? origEdge.targetHandle
          : undefined,
        data: {
          ...clonedData,
          sourcePortId: nextSourcePort,
          targetPortId: nextTargetPort,
        },
      };
    });

  return {
    nextNodes: [...nodes, ...createdNodes],
    nextEdges: [...edges, ...createdEdges],
    createdIds: createdNodes.map((c) => c.id),
    createdEdgeIds: createdEdges.map((e) => e.id),
  };
}

function isDiagramBlockPayload(payload: unknown): payload is DiagramBlockLibraryPayload {
  return Boolean(
    payload &&
      typeof payload === 'object' &&
      (payload as Partial<DiagramBlockLibraryPayload>).payloadKind === 'diagram-block-v1' &&
      (payload as Partial<DiagramBlockLibraryPayload>).nodeData &&
      typeof (payload as Partial<DiagramBlockLibraryPayload>).nodeData === 'object'
  );
}

export function isDiagramBlockLibraryItem(item: LibraryItem): boolean {
  if (item.category === 'Plantillas') return false;
  if (isDiagramBlockPayload(item.payload)) return true;
  return Array.isArray(item.ports) && (item.ports.length > 0 || item.category === 'Bloques personalizados');
}

export function serializeDiagramNodeToLibraryItem(
  node: DiagramNodeRecord,
  options?: { category?: string; name?: string }
): Omit<LibraryItem, 'id' | 'createdAt'> {
  const clonedData: DiagramNodeData = structuredClone(node.data);
  const resolvedName = (options?.name ?? clonedData.label).trim() || 'Bloque personalizado';
  const resolvedCategory = (options?.category ?? clonedData.category ?? 'Bloques personalizados').trim() || 'Bloques personalizados';
  const normalizedData: DiagramNodeData = {
    ...clonedData,
    label: resolvedName,
    category: resolvedCategory,
    groupId: undefined,
  };
  const payload: DiagramBlockLibraryPayload = {
    payloadKind: 'diagram-block-v1',
    nodeData: normalizedData,
  };

  return {
    category: resolvedCategory,
    name: resolvedName,
    color: normalizedData.borderColor || '#14b8a6',
    notes: normalizedData.description || undefined,
    ports: structuredClone(normalizedData.ports || []),
    payload,
  };
}

export function instantiateDiagramNodeFromLibraryItem(
  item: LibraryItem,
  position: { x: number; y: number },
  uidFn: (prefix: string) => string
): DiagramNodeRecord {
  if (isDiagramBlockPayload(item.payload)) {
    const baseData = structuredClone(item.payload.nodeData);
    const ports = (baseData.ports || []).map((p) => ({
      ...p,
      id: uidFn('port'),
      customProperties: p.customProperties ? { ...p.customProperties } : undefined,
    }));
    return {
      id: uidFn('dnode'),
      position: { ...position },
      data: {
        ...baseData,
        label: item.name || baseData.label,
        category: baseData.category || item.category,
        description: baseData.description ?? item.notes ?? '',
        kind: baseData.kind || 'block',
        width: Number.isFinite(baseData.width) && baseData.width > 0 ? baseData.width : 220,
        height: Number.isFinite(baseData.height) && baseData.height > 0 ? baseData.height : 120,
        color: baseData.color || '#1b1e23',
        borderColor: baseData.borderColor || item.color || '#14b8a6',
        ports,
      },
    };
  }

  // Backward-compatible fallback for legacy saved library blocks
  const ports = (item.ports || []).map((p) => ({
    ...structuredClone(p),
    id: uidFn('port'),
    customProperties: p.customProperties ? { ...p.customProperties } : undefined,
  }));
  return {
    id: uidFn('dnode'),
    position: { ...position },
    data: {
      label: item.name,
      kind: 'block',
      description: item.notes ?? '',
      category: item.category,
      width: 220,
      height: 120,
      color: '#1b1e23',
      borderColor: item.color || '#14b8a6',
      ports,
    },
  };
}
