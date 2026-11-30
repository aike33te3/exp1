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
  Download,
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
import { checkPortCompatibility, inferSignalCategory } from '../utils/calculations';
import { downloadBlob, downloadTextFile, renderDiagramOffscreenPNG } from '../utils/exporters';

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

const EquipmentBlockNode: React.FC<NodeProps<Node<DiagramNodeData>>> = ({ data, selected }) => {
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
};

const SignalCableEdge: React.FC<EdgeProps<Edge<DiagramEdgeData>>> = ({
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

  const color = selected ? '#f59e0b' : data?.color || '#14b8a6';
  const labelText = [data?.label, data?.cableType, data?.channel ? `CH ${data.channel}` : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{ stroke: color, strokeWidth: selected ? 3 : 2 }}
      />
      {labelText && (
        <EdgeLabelRenderer>
          <div
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              borderColor: color,
              zIndex: 10,
            }}
            className="nodrag nopan pointer-events-auto absolute max-w-[175px] truncate rounded border bg-[#141619]/95 px-1.5 py-0.5 text-[10px] font-mono text-neutral-200 shadow"
          >
            {labelText}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
};

const NODE_TYPES = { equipmentBlock: EquipmentBlockNode };
const EDGE_TYPES = { signalCable: SignalCableEdge };

interface DiagramEditorProps {
  diagrams: DiagramDocument[];
  activeDiagramId: string;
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

  const toFlowNodes = (recs: DiagramNodeRecord[]): Node<DiagramNodeData>[] =>
    recs.map((n) => ({
      id: n.id,
      type: 'equipmentBlock',
      position: n.position,
      data: n.data,
      selected: n.id === selectedNodeId,
    }));

  const toFlowEdges = (recs: DiagramEdgeRecord[]): Edge<DiagramEdgeData>[] =>
    recs.map((e) => ({
      id: e.id,
      type: 'signalCable',
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle,
      data: e.data,
      selected: e.id === selectedEdgeId,
    }));

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<DiagramNodeData>>(
    toFlowNodes(activeDiagram?.nodes ?? [])
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge<DiagramEdgeData>>(
    toFlowEdges(activeDiagram?.edges ?? [])
  );

  const [diagNameEdit, setDiagNameEdit] = useState(activeDiagram?.name ?? '');
  const ca = lang === 'ca';

  useEffect(() => {
    if (!activeDiagram) return;
    setNodes(toFlowNodes(activeDiagram.nodes));
    setEdges(toFlowEdges(activeDiagram.edges));
    setDiagNameEdit(activeDiagram.name);
  }, [activeDiagram?.id, activeDiagram?.nodes, activeDiagram?.edges]);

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
        edges: nextEdges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: e.sourceHandle ?? undefined,
          targetHandle: e.targetHandle ?? undefined,
          data: (e.data ?? {
            sourcePortId: e.sourceHandle || '',
            targetPortId: e.targetHandle || '',
            signalType: 'audio-line',
            cableType: 'XLR',
            channel: '',
            lengthMeters: 5,
            color: '#14b8a6',
            direction: 'uni',
            label: '',
            notes: '',
          }) as DiagramEdgeData,
        })),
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

  const handleAddNodePreset = (preset: (typeof NODE_PRESETS)[number]) => {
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
        height: preset.kind === 'circle' ? 150 : 140,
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
    if (!activeDiagram) return [];
    const issues: { edgeId: string; severity: 'warning' | 'error'; message: string }[] = [];
    for (const edge of activeDiagram.edges) {
      const src = activeDiagram.nodes.find((n) => n.id === edge.source);
      const dst = activeDiagram.nodes.find((n) => n.id === edge.target);
      const sp = src?.data.ports.find((p) => p.id === (edge.sourceHandle || edge.data.sourcePortId));
      const tp = dst?.data.ports.find((p) => p.id === (edge.targetHandle || edge.data.targetPortId));
      const check = checkPortCompatibility(sp, tp);
      if (check.severity !== 'ok') {
        issues.push({ edgeId: edge.id, severity: check.severity, message: check.message });
      }
    }
    return issues;
  }, [activeDiagram]);

  const handleExportPNG = async () => {
    if (!activeDiagram) return;
    const rendered = await renderDiagramOffscreenPNG(activeDiagram);
    if (!rendered) return;
    const res = await fetch(rendered.dataUrl);
    const blob = await res.blob();
    downloadBlob(blob, `${activeDiagram.name.replace(/\s+/g, '_')}.png`);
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
            className="w-44 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={handleCreateBlankDiagram}
            className="flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-500 hover:bg-amber-500/20"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{ca ? 'Nou llenç buit' : 'Nuevo lienzo vacío'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          <button type="button" onClick={handleAlignTop} title="Alinear horizontalmente" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
            <AlignVerticalJustifyStart className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={handleAlignLeft} title="Alinear verticalmente" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
            <AlignHorizontalJustifyStart className="w-3.5 h-3.5" />
          </button>
          {selectedNodeId && (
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
          )}
          {(selectedNodeId || selectedEdgeId) && (
            <button type="button" onClick={handleDeleteSelected} title="Eliminar seleccionado" className="p-1.5 rounded text-red-400 hover:bg-red-500/15">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button type="button" onClick={handleExportPNG} className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <Download className="w-3 h-3" /> PNG
          </button>
          <button type="button" onClick={handleExportJSON} className="rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800">
            JSON
          </button>
        </div>
      </div>

      {/* Main Split: Block Palette + React Flow Canvas */}
      <div className="flex-1 flex overflow-hidden relative">
        <aside className="w-52 shrink-0 border-r border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-2.5 overflow-y-auto space-y-1.5">
          <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 px-1 pb-1">
            {ca ? 'Afegir blocs i equips' : 'Añadir bloques y equipos'}
          </div>
          {NODE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => handleAddNodePreset(preset)}
              className="w-full text-left rounded border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141619] px-2.5 py-2 text-xs hover:border-amber-500/60 transition-colors flex items-center justify-between gap-2"
            >
              <span className="truncate font-medium text-neutral-800 dark:text-neutral-200">{preset.label}</span>
              <span className="text-[10px] font-mono text-neutral-500">{preset.ports.length}p</span>
            </button>
          ))}
        </aside>

        <div className="flex-1 relative" data-testid="diagram-flow-container">
          {compatibilityIssues.length > 0 && (
            <div className="absolute top-3 left-3 right-3 z-20 rounded-md border border-red-500/40 bg-[#1a1d23]/95 px-3 py-2 text-xs text-red-300 shadow-lg space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-red-400">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Advertencias de compatibilidad de puertos ({compatibilityIssues.length})</span>
              </div>
              {compatibilityIssues.slice(0, 3).map((iss) => (
                <div key={iss.edgeId} className="text-[11px] text-neutral-300">
                  · {iss.message}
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
