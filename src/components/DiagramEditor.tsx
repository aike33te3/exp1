import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  BaseEdge,
  ConnectionMode,
  Controls,
  EdgeLabelRenderer,
  getBezierPath,
  Handle,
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
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  AlignHorizontalJustifyStart,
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
  const leftPorts = ports.filter((p) => p.direction === 'in');
  const rightPorts = ports.filter((p) => p.direction === 'out' || p.direction === 'bidir');

  return (
    <div
      style={{
        width: data.width || 220,
        minHeight: Math.max(data.height || 120, 56 + Math.max(leftPorts.length, rightPorts.length) * 26),
        backgroundColor: data.color || '#1b1e23',
        borderColor: selected ? '#f59e0b' : data.borderColor || '#3f4652',
        borderRadius: isCircle ? '9999px' : '6px',
      }}
      className={`border-2 text-neutral-100 shadow-md transition-colors ${isCircle ? 'flex flex-col items-center justify-center text-center px-4' : ''}`}
    >
      <div className={`px-3 py-2 border-b border-white/10 ${isCircle ? 'border-b-0' : ''}`}>
        <div className="text-xs font-semibold tracking-tight truncate">{data.label}</div>
        {data.description && !isCircle && (
          <div className="text-[10px] text-neutral-400 truncate">{data.description}</div>
        )}
      </div>

      {/* Ports Grid */}
      <div className={`py-1.5 space-y-1 ${isCircle ? 'w-full' : ''}`}>
        {ports.map((port) => {
          const isLeft = port.direction === 'in';
          const portColor = CONNECTOR_COLORS[port.connectorType] || '#94a3b8';
          return (
            <div
              key={port.id}
              className={`relative flex items-center justify-between px-3 py-0.5 text-[10px] font-mono ${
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
}) => {
  const [edgePath, labelX, labelY] = getBezierPath({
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
            className="nodrag nopan pointer-events-auto absolute max-w-[205px] truncate rounded border bg-[#141619]/95 px-1.5 py-0.5 text-[10px] font-mono text-neutral-200 shadow"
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

  const compatibilityMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof checkPortCompatibility>>();
    if (!activeDiagram) return map;
    for (const edge of activeDiagram.edges) {
      const src = activeDiagram.nodes.find((n) => n.id === edge.source);
      const dst = activeDiagram.nodes.find((n) => n.id === edge.target);
      const sp = src?.data.ports.find((p) => p.id === (edge.sourceHandle || edge.data.sourcePortId));
      const tp = dst?.data.ports.find((p) => p.id === (edge.targetHandle || edge.data.targetPortId));
      map.set(edge.id, checkPortCompatibility(sp, tp));
    }
    return map;
  }, [activeDiagram]);

  const toFlowNodes = (recs: DiagramNodeRecord[]): Node<DiagramNodeData>[] =>
    recs.map((n) => ({
      id: n.id,
      type: 'equipmentBlock',
      position: n.position,
      data: n.data,
      selected: n.id === selectedNodeId,
    }));

  const toFlowEdges = (
    recs: DiagramEdgeRecord[],
    compat: Map<string, ReturnType<typeof checkPortCompatibility>>
  ): Edge<DiagramEdgeData>[] =>
    recs.map((e) => ({
      id: e.id,
      type: 'signalCable',
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle,
      data: {
        ...e.data,
        _compatStatus: compat.get(e.id)?.status ?? 'compatible',
      } as DiagramEdgeData,
      selected: e.id === selectedEdgeId,
    }));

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
    setNodes(toFlowNodes(activeDiagram.nodes));
    setEdges(toFlowEdges(activeDiagram.edges, compatibilityMap));
    setDiagNameEdit(activeDiagram.name);
  }, [activeDiagram?.id, activeDiagram?.nodes, activeDiagram?.edges, selectedNodeId, selectedEdgeId, compatibilityMap]);

  const commitToParent = useCallback(
    (nextNodes: Node<DiagramNodeData>[], nextEdges: Edge<DiagramEdgeData>[]) => {
      if (!activeDiagram) return;
      const updatedDiag: DiagramDocument = {
        ...activeDiagram,
        nodes: nextNodes.map((n) => ({
          id: n.id,
          position: n.position,
          data: n.data,
        })),
        edges: nextEdges.map((e) => {
          const cleanData = { ...(e.data || {}) } as DiagramEdgeData & { _compatStatus?: unknown };
          delete cleanData._compatStatus;
          return {
            id: e.id,
            source: e.source,
            target: e.target,
            sourceHandle: e.sourceHandle ?? undefined,
            targetHandle: e.targetHandle ?? undefined,
            data: {
              sourcePortId: cleanData.sourcePortId ?? e.sourceHandle ?? '',
              targetPortId: cleanData.targetPortId ?? e.targetHandle ?? '',
              signalType: cleanData.signalType ?? 'audio-line',
              cableType: cleanData.cableType ?? 'XLR',
              channel: cleanData.channel ?? '',
              lengthMeters: cleanData.lengthMeters ?? 5,
              color: cleanData.color ?? '#14b8a6',
              direction: cleanData.direction ?? 'uni',
              label: cleanData.label ?? '',
              notes: cleanData.notes ?? '',
            },
          };
        }),
      };
      onChangeDiagrams(diagrams.map((d) => (d.id === updatedDiag.id ? updatedDiag : d)));
    },
    [activeDiagram, diagrams, onChangeDiagrams]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const srcNode = nodes.find((n) => n.id === connection.source);
      const srcPort = srcNode?.data.ports.find((p) => p.id === connection.sourceHandle);
      const cableType: ConnectorType = srcPort?.connectorType ?? 'XLR';
      const color = CONNECTOR_COLORS[cableType] ?? '#14b8a6';

      const newEdge: Edge<DiagramEdgeData> = {
        id: createUid('edge'),
        type: 'signalCable',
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
          label: srcPort?.name || '',
          notes: '',
        },
      };

      const nextEdges = [...edges, newEdge];
      setEdges(nextEdges);
      commitToParent(nodes, nextEdges);
      onSelectEdge(newEdge.id);
      onSelectNode(null);
    },
    [nodes, edges, setEdges, commitToParent, onSelectEdge, onSelectNode]
  );

  const handleAddNodePreset = (preset: {
    kind: DiagramNodeKind;
    label: string;
    color: string;
    border: string;
    ports: Omit<PortDef, 'id'>[];
  }) => {
    const offset = (nodes.length % 5) * 40;
    const newNode: Node<DiagramNodeData> = {
      id: createUid('dnode'),
      type: 'equipmentBlock',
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
    const nextNodes = [...nodes, newNode];
    setNodes(nextNodes);
    commitToParent(nextNodes, edges);
    onSelectNode(newNode.id);
    onSelectEdge(null);
  };

  const handleDuplicateSelectedNode = () => {
    if (!selectedNodeId) return;
    const orig = nodes.find((n) => n.id === selectedNodeId);
    if (!orig) return;
    const clonedPorts = orig.data.ports.map((p) => ({
      ...p,
      id: createUid('port'),
      customProperties: p.customProperties ? { ...p.customProperties } : undefined,
    }));
    const newNode: Node<DiagramNodeData> = {
      id: createUid('dnode'),
      type: 'equipmentBlock',
      position: { x: orig.position.x + 45, y: orig.position.y + 45 },
      data: {
        ...orig.data,
        label: `${orig.data.label} (Copia)`,
        ports: clonedPorts,
      },
    };
    const nextNodes = [...nodes, newNode];
    setNodes(nextNodes);
    commitToParent(nextNodes, edges);
    onSelectNode(newNode.id);
    onSelectEdge(null);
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
    if (selectedEdgeId) {
      const nextEdges = edges.filter((e) => e.id !== selectedEdgeId);
      setEdges(nextEdges);
      commitToParent(nodes, nextEdges);
      onSelectEdge(null);
      return;
    }
    if (selectedNodeId) {
      const nextNodes = nodes.filter((n) => n.id !== selectedNodeId);
      const nextEdges = edges.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId);
      setNodes(nextNodes);
      setEdges(nextEdges);
      commitToParent(nextNodes, nextEdges);
      onSelectNode(null);
    }
  };

  const handleAlignTop = () => {
    if (nodes.length < 2) return;
    const minY = Math.min(...nodes.map((n) => n.position.y));
    const nextNodes = nodes.map((n) => ({ ...n, position: { ...n.position, y: minY } }));
    setNodes(nextNodes);
    commitToParent(nextNodes, edges);
  };

  const handleAlignLeft = () => {
    if (nodes.length < 2) return;
    const minX = Math.min(...nodes.map((n) => n.position.x));
    const nextNodes = nodes.map((n) => ({ ...n, position: { ...n.position, x: minX } }));
    setNodes(nextNodes);
    commitToParent(nextNodes, edges);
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
    () => libraryItems.filter((i) => Array.isArray(i.ports) && i.ports.length > 0),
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

        <div className="flex items-center gap-1.5 text-xs">
          <button type="button" onClick={handleAlignTop} title="Alinear arriba" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
            <AlignVerticalJustifyStart className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={handleAlignLeft} title="Alinear a la izquierda" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
            <AlignHorizontalJustifyStart className="w-3.5 h-3.5" />
          </button>
          {selectedNodeId && (
            <>
              <button
                type="button"
                onClick={handleDuplicateSelectedNode}
                title="Duplicar bloque"
                className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const node = activeDiagram?.nodes.find((n) => n.id === selectedNodeId);
                  if (!node) return;
                  onSaveBlockToLibrary({
                    category: 'Bloques personalizados',
                    name: node.data.label,
                    color: node.data.borderColor,
                    ports: node.data.ports,
                  });
                }}
                title="Guardar bloque en biblioteca"
                className="p-1.5 rounded text-teal-400 hover:bg-teal-500/15"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {(selectedNodeId || selectedEdgeId) && (
            <button type="button" onClick={handleDeleteSelected} title="Eliminar seleccionado" className="p-1.5 rounded text-red-400 hover:bg-red-500/15">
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
                  onClick={() =>
                    handleAddNodePreset({
                      kind: 'block',
                      label: blk.name,
                      color: '#1b1e23',
                      border: blk.color || '#14b8a6',
                      ports: (blk.ports || []).map(({ id: _id, ...rest }) => rest),
                    })
                  }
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
                <div
                  key={iss.edgeId}
                  className={`text-[11px] ${iss.status === 'incompatible' ? 'text-red-400' : 'text-amber-300'}`}
                >
                  · [{iss.status === 'incompatible' ? 'Incompatible' : 'Requiere adaptador'}] {iss.message}
                </div>
              ))}
            </div>
          )}

          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            connectionMode={ConnectionMode.Loose}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDragStop={(_, __, allNodes) => commitToParent(allNodes as Node<DiagramNodeData>[], edges)}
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
