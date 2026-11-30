import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BaseEdge,
  ConnectionMode,
  Controls,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type OnSelectionChangeParams,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignHorizontalDistributeCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignVerticalDistributeCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  BookmarkPlus,
  Copy,
  Download,
  FilePlus2,
  Plus,
  Trash2,
} from 'lucide-react';
import { createUid } from '../data/templates';
import type {
  ConnectorType,
  DiagramDocument,
  DiagramEdgeData,
  DiagramEdgeRecord,
  DiagramNodeData,
  DiagramNodeKind,
  DiagramNodeRecord,
  LibraryItem,
  PortDef,
  UILanguage,
} from '../types/stageflow';
import {
  checkPortCompatibility,
  inferSignalCategory,
  type PortCompatibilityStatus,
} from '../utils/calculations';
import {
  alignDiagramNodes,
  applyDiagramEdgesDeletion,
  applyDiagramNodesDeletion,
  distributeDiagramNodes,
  duplicateDiagramNodes,
  instantiateDiagramNodeFromLibraryItem,
  isDiagramBlockLibraryItem,
  serializeDiagramNodeToLibraryItem,
} from '../utils/diagramLogic';
import {
  buildDiagramSVG,
  downloadBlob,
  downloadTextFile,
  exportDiagramToPDF,
  renderDiagramOffscreenPNG,
} from '../utils/exporters';

const CONNECTOR_COLORS: Record<ConnectorType, string> = {
  XLR: '#f59e0b',
  TRS: '#fbbf24',
  TS: '#fcd34d',
  Speakon: '#ef4444',
  RCA: '#fb7185',
  MIDI: '#a855f7',
  USB: '#60a5fa',
  Ethernet: '#38bdf8',
  Dante: '#14b8a6',
  AES50: '#2dd4bf',
  'AES/EBU': '#34d399',
  ADAT: '#818cf8',
  DMX: '#c084fc',
  'Fibra óptica': '#22d3ee',
  'Alimentación eléctrica': '#dc2626',
  Personalizado: '#94a3b8',
};

const EquipmentBlockNode = React.memo<NodeProps<Node<DiagramNodeData>>>(({ data, selected }) => {
  const isCircle = data.kind === 'circle';
  const ports = data.ports || [];
  const headerH = data.description && !isCircle ? 46 : 36;
  const rowH = 22;
  const neededH = Math.max(data.height || 120, headerH + ports.length * rowH + 14);

  return (
    <div
      style={{
        width: data.width || 220,
        minHeight: neededH,
        backgroundColor: data.color || '#1b1e23',
        borderColor: selected ? '#f59e0b' : data.borderColor || '#3f4652',
        borderRadius: isCircle ? '9999px' : '6px',
      }}
      className={`border-2 text-neutral-100 shadow-md transition-colors ${isCircle ? 'flex flex-col items-center justify-center text-center px-4' : ''}`}
    >
      <div
        style={{ height: headerH }}
        className={`px-3 flex flex-col justify-center border-b border-white/10 ${isCircle ? 'border-b-0 items-center' : ''}`}
      >
        <div className="text-xs font-semibold tracking-tight truncate leading-tight">{data.label}</div>
        {data.description && !isCircle && (
          <div className="text-[10px] text-neutral-400 truncate leading-tight mt-0.5">{data.description}</div>
        )}
      </div>

      {/* Ports Grid: fixed 22px rows matching getDiagramPortCoords */}
      <div className={`py-0 ${isCircle ? 'w-full' : ''}`}>
        {ports.map((port) => {
          const isLeft = port.direction === 'in';
          const portColor = CONNECTOR_COLORS[port.connectorType] || '#94a3b8';
          return (
            <div
              key={port.id}
              style={{ height: rowH }}
              className={`relative flex items-center justify-between px-3 text-[10px] font-mono ${
                isLeft ? 'flex-row' : 'flex-row-reverse'
              }`}
            >
              <Handle
                type={isLeft ? 'target' : 'source'}
                position={isLeft ? Position.Left : Position.Right}
                id={port.id}
                style={{
                  background: portColor,
                  width: 10,
                  height: 10,
                  border: '2px solid #141619',
                }}
              />
              <span className="truncate text-neutral-200">{port.name}</span>
              <span style={{ color: portColor }} className="text-[9px] shrink-0 mx-1">
                {port.connectorType}
              </span>
            </div>
          );
        })}
        {ports.length === 0 && (
          <div className="px-3 py-2 text-[10px] text-neutral-500">Sin puertos (añade en Inspector)</div>
        )}
      </div>
    </div>
  );
});

const SignalCableEdge = React.memo<EdgeProps<Edge<DiagramEdgeData>>>(({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
  markerStart,
  markerEnd,
}) => {
  const routeType = data?.routeType ?? 'bezier';
  const [edgePath, labelX, labelY] =
    routeType === 'smoothstep'
      ? getSmoothStepPath({
          sourceX,
          sourceY,
          sourcePosition,
          targetX,
          targetY,
          targetPosition,
          borderRadius: 8,
        })
      : routeType === 'straight'
      ? getStraightPath({
          sourceX,
          sourceY,
          targetX,
          targetY,
        })
      : getBezierPath({
          sourceX,
          sourceY,
          sourcePosition,
          targetX,
          targetY,
          targetPosition,
        });

  const compatStatus = (data as DiagramEdgeData & { _compatStatus?: PortCompatibilityStatus })?._compatStatus;
  const baseColor =
    compatStatus === 'incompatible'
      ? '#ef4444'
      : compatStatus === 'adapter'
      ? '#f59e0b'
      : data?.color || '#14b8a6';
  const color = selected ? '#fbbf24' : baseColor;
  const labelText = [
    data?.label,
    data?.cableType,
    data?.channel ? `CH ${data.channel}` : '',
    compatStatus === 'adapter' ? 'ADAPT.' : compatStatus === 'incompatible' ? 'ERR' : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerStart={markerStart}
        markerEnd={markerEnd}
        style={{
          stroke: color,
          strokeWidth: selected ? 3 : 2.1,
          strokeDasharray: compatStatus === 'adapter' ? '6 3' : undefined,
        }}
      />
      {labelText && (
        <EdgeLabelRenderer>
          <div
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              borderColor: color,
              zIndex: 10,
            }}
            className="nodrag nopan pointer-events-auto absolute max-w-[215px] truncate rounded border bg-[#141619]/95 px-1.5 py-0.5 text-[10px] font-mono text-neutral-200 shadow"
          >
            {labelText}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

const NODE_TYPES = { equipmentBlock: EquipmentBlockNode };
const EDGE_TYPES = { signalCable: SignalCableEdge };

interface DiagramEditorProps {
  diagrams: DiagramDocument[];
  activeDiagramId: string;
  libraryItems: LibraryItem[];
  lang: UILanguage;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  onSelectDiagram: (id: string) => void;
  onChangeDiagrams: (nextDiagrams: DiagramDocument[], nextActiveId?: string) => void;
  onSaveBlockToLibrary: (item: Omit<LibraryItem, 'id' | 'createdAt'>) => void;
}

const NODE_PRESETS: { kind: DiagramNodeKind; label: string; color: string; border: string; ports: Omit<PortDef, 'id'>[] }[] = [
  {
    kind: 'block',
    label: 'Bloque vacío',
    color: '#1b1e23',
    border: '#64748b',
    ports: [],
  },
  {
    kind: 'rect',
    label: 'Bloque / Cuadrado',
    color: '#1b1e23',
    border: '#f59e0b',
    ports: [
      { name: 'IN 01', direction: 'in', connectorType: 'XLR', signalType: 'audio-mic' },
      { name: 'OUT 01', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
    ],
  },
  {
    kind: 'circle',
    label: 'Círculo',
    color: '#1e222a',
    border: '#14b8a6',
    ports: [{ name: 'PORT 01', direction: 'bidir', connectorType: 'XLR', signalType: 'audio-line' }],
  },
  {
    kind: 'stagebox',
    label: 'STAGEBOX',
    color: '#182424',
    border: '#14b8a6',
    ports: [
      { name: 'INPUT 01', direction: 'in', connectorType: 'XLR', signalType: 'audio-mic' },
      { name: 'INPUT 02', direction: 'in', connectorType: 'XLR', signalType: 'audio-mic' },
      { name: 'OUTPUT 01', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
      { name: 'DIGITAL OUT', direction: 'out', connectorType: 'AES50', signalType: 'digital-audio' },
      { name: 'NETWORK', direction: 'bidir', connectorType: 'Ethernet', signalType: 'network' },
    ],
  },
  {
    kind: 'console',
    label: 'MESA DE MEZCLAS',
    color: '#25211a',
    border: '#f59e0b',
    ports: [
      { name: 'DIGITAL IN', direction: 'in', connectorType: 'AES50', signalType: 'digital-audio' },
      { name: 'MAIN L', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
      { name: 'MAIN R', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
      { name: 'AUX 01-04', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
      { name: 'DANTE', direction: 'bidir', connectorType: 'Dante', signalType: 'digital-audio' },
    ],
  },
  {
    kind: 'processor',
    label: 'Procesador / DSP',
    color: '#221e2b',
    border: '#a855f7',
    ports: [
      { name: 'IN L/R', direction: 'in', connectorType: 'XLR', signalType: 'audio-line' },
      { name: 'AES/EBU IN', direction: 'in', connectorType: 'AES/EBU', signalType: 'digital-audio' },
      { name: 'OUT 1-4', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
    ],
  },
  {
    kind: 'amp',
    label: 'Amplificador',
    color: '#261d1f',
    border: '#ef4444',
    ports: [
      { name: 'SIGNAL IN A/B', direction: 'in', connectorType: 'XLR', signalType: 'audio-line' },
      { name: 'SPEAKER OUT A', direction: 'out', connectorType: 'Speakon', signalType: 'audio-speaker' },
      { name: 'SPEAKER OUT B', direction: 'out', connectorType: 'Speakon', signalType: 'audio-speaker' },
    ],
  },
  {
    kind: 'pa',
    label: 'Sistema PA',
    color: '#1a232b',
    border: '#38bdf8',
    ports: [
      { name: 'SPK IN', direction: 'in', connectorType: 'Speakon', signalType: 'audio-speaker' },
      { name: 'LINE IN (Activo)', direction: 'in', connectorType: 'XLR', signalType: 'audio-line' },
    ],
  },
  {
    kind: 'switch',
    label: 'Switch de Red',
    color: '#172329',
    border: '#22d3ee',
    ports: [
      { name: 'PORT 1 (Dante Pri)', direction: 'bidir', connectorType: 'Ethernet', signalType: 'network' },
      { name: 'PORT 2 (Control)', direction: 'bidir', connectorType: 'Ethernet', signalType: 'network' },
      { name: 'UPLINK', direction: 'bidir', connectorType: 'Fibra óptica', signalType: 'network' },
    ],
  },
  {
    kind: 'computer',
    label: 'Ordenador',
    color: '#1f242c',
    border: '#60a5fa',
    ports: [
      { name: 'USB Audio', direction: 'bidir', connectorType: 'USB', signalType: 'digital-audio' },
      { name: 'Dante Virtual', direction: 'bidir', connectorType: 'Ethernet', signalType: 'network' },
    ],
  },
  {
    kind: 'power',
    label: 'Distribuidor Eléctrico',
    color: '#2a1b1b',
    border: '#dc2626',
    ports: [
      { name: 'CETAC 32A IN', direction: 'in', connectorType: 'Alimentación eléctrica', signalType: 'power' },
      { name: 'LINEA AUDIO 16A', direction: 'out', connectorType: 'Alimentación eléctrica', signalType: 'power' },
      { name: 'LINEA BACKLINE 16A', direction: 'out', connectorType: 'Alimentación eléctrica', signalType: 'power' },
    ],
  },
];

export const DiagramEditor: React.FC<DiagramEditorProps> = ({
  diagrams,
  activeDiagramId,
  libraryItems,
  lang,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
  onSelectDiagram,
  onChangeDiagrams,
  onSaveBlockToLibrary,
}) => {
  const activeDiagram = useMemo(
    () => diagrams.find((d) => d.id === activeDiagramId) ?? diagrams[0],
    [diagrams, activeDiagramId]
  );

  const diagramsRef = useRef(diagrams);
  diagramsRef.current = diagrams;
  const activeDiagramRef = useRef(activeDiagram);
  activeDiagramRef.current = activeDiagram;

  const [multiSelectedNodeIds, setMultiSelectedNodeIds] = useState<string[]>([]);
  const [multiSelectedEdgeIds, setMultiSelectedEdgeIds] = useState<string[]>([]);
  const multiSelectedNodeIdsRef = useRef<string[]>([]);
  const multiSelectedEdgeIdsRef = useRef<string[]>([]);

  const sameIds = (a: string[], b: string[]) =>
    a.length === b.length && a.every((v, i) => v === b[i]);

  const updateMultiSelectedNodes = useCallback((next: string[]) => {
    multiSelectedNodeIdsRef.current = next;
    setMultiSelectedNodeIds((prev) => (sameIds(prev, next) ? prev : next));
  }, []);

  const updateMultiSelectedEdges = useCallback((next: string[]) => {
    multiSelectedEdgeIdsRef.current = next;
    setMultiSelectedEdgeIds((prev) => (sameIds(prev, next) ? prev : next));
  }, []);

  const computeCompatMap = useCallback((diag: DiagramDocument | undefined) => {
    const map = new Map<string, ReturnType<typeof checkPortCompatibility>>();
    if (!diag) return map;
    for (const edge of diag.edges) {
      const src = diag.nodes.find((n) => n.id === edge.source);
      const dst = diag.nodes.find((n) => n.id === edge.target);
      const sp = src?.data.ports.find((p) => p.id === (edge.sourceHandle || edge.data.sourcePortId));
      const tp = dst?.data.ports.find((p) => p.id === (edge.targetHandle || edge.data.targetPortId));
      map.set(edge.id, checkPortCompatibility(sp, tp));
    }
    return map;
  }, []);

  const compatibilityMap = useMemo(
    () => computeCompatMap(activeDiagram),
    [activeDiagram, computeCompatMap]
  );

  const toFlowNodes = useCallback(
    (recs: DiagramNodeRecord[], extraSelIds: string[] = []): Node<DiagramNodeData>[] => {
      const selSet = new Set(extraSelIds);
      if (selectedNodeId) selSet.add(selectedNodeId);
      return recs.map((n) => ({
        id: n.id,
        type: 'equipmentBlock',
        position: n.position,
        data: n.data,
        selected: selSet.has(n.id),
      }));
    },
    [selectedNodeId]
  );

  const toFlowEdges = useCallback(
    (
      recs: DiagramEdgeRecord[],
      compat: Map<string, ReturnType<typeof checkPortCompatibility>>,
      extraSelEdgeIds: string[] = []
    ): Edge<DiagramEdgeData>[] => {
      const selSet = new Set(extraSelEdgeIds);
      if (selectedEdgeId) selSet.add(selectedEdgeId);
      return recs.map((e) => {
        const compatStatus = compat.get(e.id)?.status ?? 'compatible';
        const markerColor =
          compatStatus === 'incompatible'
            ? '#ef4444'
            : compatStatus === 'adapter'
            ? '#f59e0b'
            : e.data?.color || '#14b8a6';
        return {
          id: e.id,
          type: 'signalCable',
          source: e.source,
          target: e.target,
          sourceHandle: e.sourceHandle,
          targetHandle: e.targetHandle,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: markerColor,
            width: 16,
            height: 16,
          },
          markerStart:
            e.data?.direction === 'bi'
              ? {
                  type: MarkerType.ArrowClosed,
                  color: markerColor,
                  width: 16,
                  height: 16,
                }
              : undefined,
          data: {
            ...e.data,
            _compatStatus: compatStatus,
          } as DiagramEdgeData,
          selected: selSet.has(e.id),
        };
      });
    },
    [selectedEdgeId]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<DiagramNodeData>>(
    toFlowNodes(activeDiagram?.nodes ?? [])
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge<DiagramEdgeData>>(
    toFlowEdges(activeDiagram?.edges ?? [], compatibilityMap)
  );

  const [diagNameEdit, setDiagNameEdit] = useState(activeDiagram?.name ?? '');
  const ca = lang === 'ca';

  useEffect(() => {
    if (!activeDiagram) return;
    setNodes(toFlowNodes(activeDiagram.nodes, multiSelectedNodeIdsRef.current));
    setEdges(toFlowEdges(activeDiagram.edges, compatibilityMap, multiSelectedEdgeIdsRef.current));
    setDiagNameEdit(activeDiagram.name);
  }, [
    activeDiagram?.id,
    activeDiagram?.nodes,
    activeDiagram?.edges,
    selectedNodeId,
    selectedEdgeId,
    compatibilityMap,
    toFlowNodes,
    toFlowEdges,
    setNodes,
    setEdges,
  ]);

  // Clear multi-select when switching diagrams
  useEffect(() => {
    updateMultiSelectedNodes([]);
    updateMultiSelectedEdges([]);
  }, [activeDiagramId, updateMultiSelectedEdges, updateMultiSelectedNodes]);

  const commitDiagramUpdater = useCallback(
    (updater: (curr: DiagramDocument) => DiagramDocument) => {
      const curr = activeDiagramRef.current;
      if (!curr) return;
      const updatedDiag = updater(curr);
      activeDiagramRef.current = updatedDiag;
      const nextDiagrams = diagramsRef.current.map((d) =>
        d.id === updatedDiag.id ? updatedDiag : d
      );
      diagramsRef.current = nextDiagrams;

      const nextCompat = computeCompatMap(updatedDiag);
      setNodes(toFlowNodes(updatedDiag.nodes, multiSelectedNodeIdsRef.current));
      setEdges(toFlowEdges(updatedDiag.edges, nextCompat, multiSelectedEdgeIdsRef.current));
      onChangeDiagrams(nextDiagrams);
    },
    [computeCompatMap, onChangeDiagrams, setEdges, setNodes, toFlowEdges, toFlowNodes]
  );

  const syncPositionsFromNodes = useCallback(
    (flowNodes: Node<DiagramNodeData>[]) => {
      const posMap = new Map(flowNodes.map((n) => [n.id, n.position]));
      commitDiagramUpdater((curr) => ({
        ...curr,
        nodes: curr.nodes.map((n) => ({
          ...n,
          position: posMap.get(n.id) ?? n.position,
        })),
      }));
    },
    [commitDiagramUpdater]
  );

  const handleNodesDelete = useCallback(
    (deletedNodes: Node<DiagramNodeData>[]) => {
      if (deletedNodes.length === 0) return;
      const deletedIds = deletedNodes.map((n) => n.id);
      const delSet = new Set(deletedIds);
      const nextSel = multiSelectedNodeIdsRef.current.filter((id) => !delSet.has(id));
      updateMultiSelectedNodes(nextSel);
      commitDiagramUpdater((curr) => applyDiagramNodesDeletion(curr, deletedIds));
      if (selectedNodeId && delSet.has(selectedNodeId)) onSelectNode(null);
    },
    [commitDiagramUpdater, onSelectNode, selectedNodeId, updateMultiSelectedNodes]
  );

  const handleEdgesDelete = useCallback(
    (deletedEdges: Edge<DiagramEdgeData>[]) => {
      if (deletedEdges.length === 0) return;
      const deletedIds = deletedEdges.map((e) => e.id);
      const delSet = new Set(deletedIds);
      const nextSel = multiSelectedEdgeIdsRef.current.filter((id) => !delSet.has(id));
      updateMultiSelectedEdges(nextSel);
      commitDiagramUpdater((curr) => applyDiagramEdgesDeletion(curr, deletedIds));
      if (selectedEdgeId && delSet.has(selectedEdgeId)) onSelectEdge(null);
    },
    [commitDiagramUpdater, onSelectEdge, selectedEdgeId, updateMultiSelectedEdges]
  );

  const handleSelectionChange = useCallback(
    ({ nodes: selNodes, edges: selEdges }: OnSelectionChangeParams) => {
      const nodeIds = selNodes.map((n) => n.id);
      const edgeIds = selEdges.map((e) => e.id);
      updateMultiSelectedNodes(nodeIds);
      updateMultiSelectedEdges(edgeIds);
      if (nodeIds.length === 1 && edgeIds.length === 0) {
        if (selectedNodeId !== nodeIds[0]) onSelectNode(nodeIds[0]);
        if (selectedEdgeId !== null) onSelectEdge(null);
      } else if (edgeIds.length === 1 && nodeIds.length === 0) {
        if (selectedEdgeId !== edgeIds[0]) onSelectEdge(edgeIds[0]);
        if (selectedNodeId !== null) onSelectNode(null);
      }
    },
    [onSelectEdge, onSelectNode, selectedEdgeId, selectedNodeId, updateMultiSelectedEdges, updateMultiSelectedNodes]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const currDiag = activeDiagramRef.current;
      if (!currDiag) return;
      const srcNode = currDiag.nodes.find((n) => n.id === connection.source);
      const srcPort = srcNode?.data.ports.find((p) => p.id === connection.sourceHandle);
      const cableType: ConnectorType = srcPort?.connectorType ?? 'XLR';
      const color = CONNECTOR_COLORS[cableType] ?? '#14b8a6';

      const newEdge: DiagramEdgeRecord = {
        id: createUid('edge'),
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle ?? undefined,
        targetHandle: connection.targetHandle ?? undefined,
        data: {
          sourcePortId: connection.sourceHandle || '',
          targetPortId: connection.targetHandle || '',
          signalType: inferSignalCategory(cableType),
          cableType,
          channel: '',
          lengthMeters: 10,
          color,
          direction: srcPort?.direction === 'bidir' ? 'bi' : 'uni',
          routeType: 'bezier',
          label: srcPort?.name || '',
          notes: '',
        },
      };

      updateMultiSelectedNodes([]);
      updateMultiSelectedEdges([newEdge.id]);
      commitDiagramUpdater((curr) => ({
        ...curr,
        edges: [...curr.edges, newEdge],
      }));
      onSelectEdge(newEdge.id);
      onSelectNode(null);
    },
    [commitDiagramUpdater, onSelectEdge, onSelectNode, updateMultiSelectedEdges, updateMultiSelectedNodes]
  );

  const handleAddNodePreset = (preset: {
    kind: DiagramNodeKind;
    label: string;
    color: string;
    border: string;
    ports: Omit<PortDef, 'id'>[];
  }) => {
    const currDiag = activeDiagramRef.current;
    const offset = ((currDiag?.nodes.length ?? 0) % 5) * 40;
    const newNode: DiagramNodeRecord = {
      id: createUid('dnode'),
      position: { x: 120 + offset, y: 100 + offset },
      data: {
        label: preset.label,
        kind: preset.kind,
        description: '',
        width: preset.kind === 'circle' ? 150 : 220,
        height: preset.kind === 'circle' ? 150 : 120,
        color: preset.color,
        borderColor: preset.border,
        ports: preset.ports.map((p) => ({ ...p, id: createUid('port') })),
      },
    };
    updateMultiSelectedNodes([newNode.id]);
    updateMultiSelectedEdges([]);
    commitDiagramUpdater((curr) => ({
      ...curr,
      nodes: [...curr.nodes, newNode],
    }));
    onSelectNode(newNode.id);
    onSelectEdge(null);
  };

  const effectiveSelectedNodeIds = useMemo(() => {
    if (multiSelectedNodeIds.length > 0) return multiSelectedNodeIds;
    return selectedNodeId ? [selectedNodeId] : [];
  }, [multiSelectedNodeIds, selectedNodeId]);

  const effectiveSelectedEdgeIds = useMemo(() => {
    if (multiSelectedEdgeIds.length > 0) return multiSelectedEdgeIds;
    return selectedEdgeId ? [selectedEdgeId] : [];
  }, [multiSelectedEdgeIds, selectedEdgeId]);

  const handleDuplicateSelectedNode = () => {
    if (effectiveSelectedNodeIds.length === 0) return;
    let firstCreated: string | null = null;
    let createdIdsList: string[] = [];
    let createdEdgeIdsList: string[] = [];
    commitDiagramUpdater((curr) => {
      const { nextNodes, nextEdges, createdIds, createdEdgeIds } = duplicateDiagramNodes(
        curr.nodes,
        effectiveSelectedNodeIds,
        createUid,
        curr.edges
      );
      createdIdsList = createdIds;
      createdEdgeIdsList = createdEdgeIds;
      firstCreated = createdIds[0] ?? null;
      updateMultiSelectedNodes(createdIds);
      updateMultiSelectedEdges(createdEdgeIds);
      return { ...curr, nodes: nextNodes, edges: nextEdges };
    });
    if (firstCreated) {
      onSelectNode(firstCreated);
      onSelectEdge(null);
      updateMultiSelectedNodes(createdIdsList);
      updateMultiSelectedEdges(createdEdgeIdsList);
    }
  };

  const handleCreateBlankDiagram = () => {
    const newDiag: DiagramDocument = {
      id: createUid('diag'),
      name: `Diagrama ${diagrams.length + 1}`,
      nodes: [],
      edges: [],
    };
    onChangeDiagrams([...diagrams, newDiag], newDiag.id);
    onSelectNode(null);
    onSelectEdge(null);
  };

  const handleDeleteDiagram = () => {
    if (diagrams.length <= 1 || !activeDiagram) return;
    const remaining = diagrams.filter((d) => d.id !== activeDiagram.id);
    onChangeDiagrams(remaining, remaining[0].id);
    onSelectNode(null);
    onSelectEdge(null);
  };

  const handleSaveDiagramAsTemplate = () => {
    if (!activeDiagram) return;
    onSaveBlockToLibrary({
      category: 'Plantillas',
      name: `Diagrama: ${activeDiagram.name}`,
      notes: `${activeDiagram.nodes.length} bloques · ${activeDiagram.edges.length} conexiones`,
      payload: structuredClone(activeDiagram),
    });
  };

  const handleLoadTemplateFromLibrary = (item: LibraryItem) => {
    const tpl = item.payload as Partial<DiagramDocument> | undefined;
    if (!tpl || !Array.isArray(tpl.nodes)) return;
    const idMap = new Map<string, string>();
    const portMap = new Map<string, string>();
    const newNodes: DiagramNodeRecord[] = tpl.nodes.map((n) => {
      const nid = createUid('dnode');
      idMap.set(n.id, nid);
      return {
        ...structuredClone(n),
        id: nid,
        data: {
          ...structuredClone(n.data),
          ports: (n.data.ports || []).map((p) => {
            const pid = createUid('port');
            portMap.set(p.id, pid);
            return { ...structuredClone(p), id: pid };
          }),
        },
      };
    });
    const newEdges: DiagramEdgeRecord[] = (tpl.edges || []).map((e) => ({
      ...structuredClone(e),
      id: createUid('edge'),
      source: idMap.get(e.source) ?? e.source,
      target: idMap.get(e.target) ?? e.target,
      sourceHandle: e.sourceHandle ? portMap.get(e.sourceHandle) ?? e.sourceHandle : undefined,
      targetHandle: e.targetHandle ? portMap.get(e.targetHandle) ?? e.targetHandle : undefined,
      data: {
        ...structuredClone(e.data),
        sourcePortId: portMap.get(e.data.sourcePortId) ?? e.data.sourcePortId,
        targetPortId: portMap.get(e.data.targetPortId) ?? e.data.targetPortId,
      },
    }));

    const newDiag: DiagramDocument = {
      id: createUid('diag'),
      name: `${item.name.replace(/^Diagrama:\s*/i, '')} (Copia)`,
      nodes: newNodes,
      edges: newEdges,
    };
    onChangeDiagrams([...diagrams, newDiag], newDiag.id);
    onSelectNode(null);
    onSelectEdge(null);
  };

  const handleDeleteSelected = () => {
    if (effectiveSelectedEdgeIds.length === 0 && effectiveSelectedNodeIds.length === 0) return;
    updateMultiSelectedNodes([]);
    updateMultiSelectedEdges([]);
    commitDiagramUpdater((curr) => {
      let next = curr;
      if (effectiveSelectedNodeIds.length > 0) {
        next = applyDiagramNodesDeletion(next, effectiveSelectedNodeIds);
      }
      if (effectiveSelectedEdgeIds.length > 0) {
        next = applyDiagramEdgesDeletion(next, effectiveSelectedEdgeIds);
      }
      return next;
    });
    onSelectNode(null);
    onSelectEdge(null);
  };

  const handleAlign = (mode: 'left' | 'centerH' | 'right' | 'top' | 'middleV' | 'bottom') => {
    commitDiagramUpdater((curr) => ({
      ...curr,
      nodes: alignDiagramNodes(curr.nodes, effectiveSelectedNodeIds, mode),
    }));
  };

  const handleDistribute = (axis: 'horizontal' | 'vertical') => {
    commitDiagramUpdater((curr) => ({
      ...curr,
      nodes: distributeDiagramNodes(curr.nodes, effectiveSelectedNodeIds, axis),
    }));
  };

  const compatibilityIssues = useMemo(() => {
    const issues: { edgeId: string; status: PortCompatibilityStatus; message: string }[] = [];
    for (const [edgeId, check] of compatibilityMap.entries()) {
      if (check.status !== 'compatible') {
        issues.push({ edgeId, status: check.status, message: check.message });
      }
    }
    return issues;
  }, [compatibilityMap]);

  const savedCustomBlocks = useMemo(
    () => libraryItems.filter(isDiagramBlockLibraryItem),
    [libraryItems]
  );

  const savedDiagramTemplates = useMemo(
    () => libraryItems.filter((i) => i.category === 'Plantillas' && Boolean(i.payload)),
    [libraryItems]
  );

  const handleExportPNG = async () => {
    if (!activeDiagram) return;
    const rendered = await renderDiagramOffscreenPNG(activeDiagram);
    if (!rendered) return;
    const res = await fetch(rendered.dataUrl);
    const blob = await res.blob();
    downloadBlob(blob, `${activeDiagram.name.replace(/\s+/g, '_')}.png`);
  };

  const handleExportSVG = () => {
    if (!activeDiagram) return;
    const svg = buildDiagramSVG(activeDiagram);
    downloadTextFile(svg, `${activeDiagram.name.replace(/\s+/g, '_')}.svg`, 'image/svg+xml');
  };

  const handleExportPDF = async () => {
    if (!activeDiagram) return;
    await exportDiagramToPDF(activeDiagram);
  };

  const handleExportJSON = () => {
    if (!activeDiagram) return;
    downloadTextFile(JSON.stringify(activeDiagram, null, 2), `${activeDiagram.name.replace(/\s+/g, '_')}.diagram.json`);
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-neutral-100 dark:bg-[#141619]">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Seleccionar diagrama"
            value={activeDiagram?.id || ''}
            onChange={(e) => onSelectDiagram(e.target.value)}
            className="rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1 text-xs font-medium"
          >
            {diagrams.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            aria-label="Nombre del diagrama"
            value={diagNameEdit}
            onChange={(e) => setDiagNameEdit(e.target.value)}
            onBlur={() => {
              if (!activeDiagram || !diagNameEdit.trim()) return;
              onChangeDiagrams(
                diagrams.map((d) => (d.id === activeDiagram.id ? { ...d, name: diagNameEdit.trim() } : d))
              );
            }}
            className="w-40 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={handleCreateBlankDiagram}
            className="flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-500 hover:bg-amber-500/20"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{ca ? 'Nou llenç buit' : 'Nuevo lienzo vacío'}</span>
          </button>
          {diagrams.length > 1 && (
            <button
              type="button"
              onClick={handleDeleteDiagram}
              title="Eliminar diagrama actual"
              className="p-1.5 rounded text-neutral-400 hover:text-red-400 hover:bg-red-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 text-xs">
          <div className="flex items-center gap-0.5 border-r border-neutral-200 dark:border-neutral-700 pr-1.5">
            <button type="button" onClick={() => handleAlign('left')} title="Alinear izquierda" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
              <AlignHorizontalJustifyStart className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => handleAlign('centerH')} title="Centrar horizontalmente" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
              <AlignCenterHorizontal className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => handleAlign('right')} title="Alinear derecha" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
              <AlignHorizontalJustifyEnd className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => handleAlign('top')} title="Alinear arriba" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
              <AlignVerticalJustifyStart className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => handleAlign('middleV')} title="Centrar verticalmente" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
              <AlignCenterVertical className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => handleAlign('bottom')} title="Alinear abajo" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
              <AlignVerticalJustifyEnd className="w-3.5 h-3.5" />
            </button>
            {(effectiveSelectedNodeIds.length >= 3 || (effectiveSelectedNodeIds.length === 0 && nodes.length >= 3)) && (
              <>
                <button type="button" onClick={() => handleDistribute('horizontal')} title="Distribuir horizontalmente" className="p-1.5 rounded text-teal-400 hover:bg-teal-500/15">
                  <AlignHorizontalDistributeCenter className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => handleDistribute('vertical')} title="Distribuir verticalmente" className="p-1.5 rounded text-teal-400 hover:bg-teal-500/15">
                  <AlignVerticalDistributeCenter className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
          {effectiveSelectedNodeIds.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleDuplicateSelectedNode}
                title="Duplicar selección"
                aria-label="Duplicar bloque"
                className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              {effectiveSelectedNodeIds.length === 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const node = activeDiagramRef.current?.nodes.find((n) => n.id === effectiveSelectedNodeIds[0]);
                    if (!node) return;
                    onSaveBlockToLibrary(serializeDiagramNodeToLibraryItem(node));
                  }}
                  title="Guardar bloque en biblioteca"
                  aria-label="Guardar bloque en biblioteca"
                  className="p-1.5 rounded text-teal-400 hover:bg-teal-500/15"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
          {(effectiveSelectedNodeIds.length > 0 || effectiveSelectedEdgeIds.length > 0) && (
            <button
              type="button"
              onClick={handleDeleteSelected}
              title="Eliminar seleccionado"
              aria-label="Eliminar seleccionado"
              className="p-1.5 rounded text-red-400 hover:bg-red-500/15"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveDiagramAsTemplate}
            title="Guardar diagrama como plantilla"
            className="flex items-center gap-1 rounded border border-teal-500/40 bg-teal-500/10 px-2 py-1 text-[11px] text-teal-400 hover:bg-teal-500/20"
          >
            <FilePlus2 className="w-3 h-3" /> Plantilla
          </button>
          <button type="button" onClick={handleExportPNG} className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <Download className="w-3 h-3" /> PNG
          </button>
          <button type="button" onClick={handleExportSVG} className="rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800">
            SVG
          </button>
          <button type="button" onClick={handleExportPDF} className="rounded border border-amber-500/40 bg-amber-600/20 text-amber-500 px-2 py-1 text-[11px] hover:bg-amber-600/30">
            PDF
          </button>
          <button type="button" onClick={handleExportJSON} className="rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800">
            JSON
          </button>
        </div>
      </div>

      {/* Main Split: Block Palette + React Flow Canvas */}
      <div className="flex-1 flex overflow-hidden relative">
        <aside className="w-56 shrink-0 border-r border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-2.5 overflow-y-auto space-y-3">
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 px-1">
              {ca ? 'Afegir blocs i equips' : 'Añadir bloques y equipos'}
            </div>
            {NODE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleAddNodePreset(preset)}
                className="w-full text-left rounded border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5 text-xs hover:border-amber-500/60 transition-colors flex items-center justify-between gap-2"
              >
                <span className="truncate font-medium text-neutral-800 dark:text-neutral-200">{preset.label}</span>
                <span className="text-[10px] font-mono text-neutral-500">{preset.ports.length}p</span>
              </button>
            ))}
          </div>

          {savedCustomBlocks.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <div className="text-[11px] font-semibold text-teal-400 px-1">
                Bloques de mi biblioteca ({savedCustomBlocks.length})
              </div>
              {savedCustomBlocks.map((blk) => (
                <button
                  key={blk.id}
                  type="button"
                  onClick={() => {
                    const currDiag = activeDiagramRef.current;
                    const offset = ((currDiag?.nodes.length ?? 0) % 5) * 40;
                    const newNode = instantiateDiagramNodeFromLibraryItem(
                      blk,
                      { x: 120 + offset, y: 100 + offset },
                      createUid
                    );
                    updateMultiSelectedNodes([newNode.id]);
                    updateMultiSelectedEdges([]);
                    commitDiagramUpdater((curr) => ({
                      ...curr,
                      nodes: [...curr.nodes, newNode],
                    }));
                    onSelectNode(newNode.id);
                    onSelectEdge(null);
                  }}
                  className="w-full text-left rounded border border-teal-500/30 bg-teal-500/5 px-2.5 py-1.5 text-xs hover:border-teal-400 flex items-center justify-between gap-2"
                >
                  <span className="truncate">{blk.name}</span>
                  <span className="text-[10px] font-mono text-teal-400">{blk.ports?.length ?? 0}p</span>
                </button>
              ))}
            </div>
          )}

          {savedDiagramTemplates.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <div className="text-[11px] font-semibold text-amber-400 px-1">
                Plantillas guardadas ({savedDiagramTemplates.length})
              </div>
              {savedDiagramTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleLoadTemplateFromLibrary(tpl)}
                  className="w-full text-left rounded border border-amber-500/30 bg-amber-500/5 px-2.5 py-1.5 text-xs hover:border-amber-400 truncate"
                >
                  + {tpl.name.replace(/^Diagrama:\s*/i, '')}
                </button>
              ))}
            </div>
          )}
        </aside>

        <div className="flex-1 relative" data-testid="diagram-flow-container">
          {compatibilityIssues.length > 0 && (
            <div className="absolute top-3 left-3 right-3 z-20 rounded-md border border-amber-500/40 bg-[#1a1d23]/95 px-3 py-2 text-xs shadow-lg space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-amber-400">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Validación de compatibilidad ({compatibilityIssues.length} avisos/errores)</span>
              </div>
              {compatibilityIssues.slice(0, 3).map((iss) => (
                <button
                  key={iss.edgeId}
                  type="button"
                  onClick={() => {
                    onSelectEdge(iss.edgeId);
                    onSelectNode(null);
                  }}
                  className={`block w-full text-left text-[11px] hover:underline ${
                    iss.status === 'incompatible' ? 'text-red-400' : 'text-amber-300'
                  }`}
                >
                  · [{iss.status === 'incompatible' ? 'Incompatible' : 'Requiere adaptador'}] {iss.message}
                </button>
              ))}
            </div>
          )}

          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            connectionMode={ConnectionMode.Loose}
            deleteKeyCode={['Delete', 'Backspace']}
            multiSelectionKeyCode={['Shift', 'Control', 'Meta']}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodesDelete={handleNodesDelete}
            onEdgesDelete={handleEdgesDelete}
            onSelectionChange={handleSelectionChange}
            onNodeDragStop={(_, __, allNodes) =>
              syncPositionsFromNodes(allNodes as Node<DiagramNodeData>[])
            }
            onConnect={onConnect}
            onNodeClick={(_, node) => {
              onSelectNode(node.id);
              onSelectEdge(null);
            }}
            onEdgeClick={(_, edge) => {
              onSelectEdge(edge.id);
              onSelectNode(null);
            }}
            onPaneClick={() => {
              onSelectNode(null);
              onSelectEdge(null);
              updateMultiSelectedNodes([]);
              updateMultiSelectedEdges([]);
            }}
            fitView
          >
            <Background gap={20} size={1} color="#2a2f38" />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>
      </div>
    </div>
  );
};
