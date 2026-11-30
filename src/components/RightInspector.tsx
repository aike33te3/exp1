import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Link2, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { createUid } from '../data/templates';
import type {
  ConnectorType,
  DiagramDocument,
  DiagramEdgeRecord,
  DiagramNodeKind,
  DiagramNodeRecord,
  ModuleId,
  PortDef,
  PortDirection,
  StageConnection,
  StageFlowProject,
  StageShape,
  UILanguage,
} from '../types/stageflow';
import { checkPortCompatibility, inferSignalCategory } from '../utils/calculations';

const CONNECTOR_OPTIONS: ConnectorType[] = [
  'XLR',
  'TRS',
  'TS',
  'Speakon',
  'RCA',
  'MIDI',
  'USB',
  'Ethernet',
  'Dante',
  'AES50',
  'AES/EBU',
  'ADAT',
  'DMX',
  'Fibra óptica',
  'Alimentación eléctrica',
  'Personalizado',
];

interface RightInspectorProps {
  activeModule: ModuleId;
  project: StageFlowProject;
  lang: UILanguage;
  selectedStageShapeIds: string[];
  selectedStageConnId: string | null;
  selectedDiagramNodeId: string | null;
  selectedDiagramEdgeId: string | null;
  onUpdateProject: (next: StageFlowProject) => void;
  onNavigateToChannel?: (channelId: string) => void;
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  activeModule,
  project,
  lang,
  selectedStageShapeIds,
  selectedStageConnId,
  selectedDiagramNodeId,
  selectedDiagramEdgeId,
  onUpdateProject,
  onNavigateToChannel,
}) => {
  const [newPortName, setNewPortName] = useState('');
  const [newPortDir, setNewPortDir] = useState<PortDirection>('in');
  const [newPortConn, setNewPortConn] = useState<ConnectorType>('XLR');
  const ca = lang === 'ca';

  // --- Stage Plot Shape Inspector ---
  if (activeModule === 'stageplot' && selectedStageShapeIds.length === 1) {
    const shape = project.stagePlot.shapes.find((s) => s.id === selectedStageShapeIds[0]);
    if (shape) {
      const updateShape = (patch: Partial<StageShape>) => {
        onUpdateProject({
          ...project,
          stagePlot: {
            ...project.stagePlot,
            shapes: project.stagePlot.shapes.map((s) => (s.id === shape.id ? { ...s, ...patch } : s)),
          },
        });
      };

      const linkedChannels = project.inputList.filter(
        (r) => r.linkedStageShapeId === shape.id || shape.linkedChannelIds?.includes(r.id)
      );

      return (
        <div className="p-3.5 space-y-3.5 text-xs overflow-y-auto h-full">
          <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-2">
            <span className="font-semibold text-neutral-900 dark:text-neutral-100">
              {ca ? 'Propietats d’element' : 'Propiedades del elemento'}
            </span>
            <button
              type="button"
              onClick={() => updateShape({ locked: !shape.locked })}
              className={`p-1 rounded ${shape.locked ? 'bg-amber-500/20 text-amber-400' : 'text-neutral-400 hover:text-neutral-200'}`}
              title={shape.locked ? 'Desbloquear' : 'Bloquear'}
            >
              {shape.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-neutral-500">Nombre / Etiqueta</span>
            <input
              type="text"
              value={shape.name}
              onChange={(e) => updateShape({ name: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5 text-xs font-medium"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-neutral-500">X (m)</span>
              <input
                type="number"
                step={0.1}
                value={shape.x}
                onChange={(e) => updateShape({ x: Number(e.target.value) || 0 })}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 font-mono tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Y (m)</span>
              <input
                type="number"
                step={0.1}
                value={shape.y}
                onChange={(e) => updateShape({ y: Number(e.target.value) || 0 })}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 font-mono tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Ancho (m)</span>
              <input
                type="number"
                min={0.2}
                step={0.1}
                value={shape.width}
                onChange={(e) => updateShape({ width: Math.max(0.2, Number(e.target.value) || 0.5) })}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 font-mono tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Fondo (m)</span>
              <input
                type="number"
                min={0.2}
                step={0.1}
                value={shape.height}
                onChange={(e) => updateShape({ height: Math.max(0.2, Number(e.target.value) || 0.5) })}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 font-mono tabular-nums"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-neutral-500">Rotación (°)</span>
              <input
                type="number"
                step={15}
                value={shape.rotation}
                onChange={(e) => updateShape({ rotation: Number(e.target.value) || 0 })}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 font-mono tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Tamaño texto</span>
              <input
                type="number"
                min={8}
                max={36}
                value={shape.fontSize}
                onChange={(e) => updateShape({ fontSize: Math.max(8, Number(e.target.value) || 12) })}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 font-mono tabular-nums"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1">
              <span className="text-neutral-500">Relleno</span>
              <input
                type="color"
                value={shape.fill === 'transparent' ? '#1f242c' : shape.fill}
                onChange={(e) => updateShape({ fill: e.target.value })}
                className="w-full h-7 rounded border border-neutral-700 bg-transparent cursor-pointer"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Borde</span>
              <input
                type="color"
                value={shape.stroke}
                onChange={(e) => updateShape({ stroke: e.target.value })}
                className="w-full h-7 rounded border border-neutral-700 bg-transparent cursor-pointer"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Texto</span>
              <input
                type="color"
                value={shape.textColor}
                onChange={(e) => updateShape({ textColor: e.target.value })}
                className="w-full h-7 rounded border border-neutral-700 bg-transparent cursor-pointer"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-neutral-500">Transparencia ({Math.round(shape.opacity * 100)}%)</span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={shape.opacity}
              onChange={(e) => updateShape({ opacity: Number(e.target.value) })}
              className="w-full accent-amber-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-neutral-500">Capa</span>
            <select
              value={shape.layerId}
              onChange={(e) => updateShape({ layerId: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1.5"
            >
              {project.stagePlot.layers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>

          <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-neutral-700 dark:text-neutral-300">
              <Link2 className="w-3.5 h-3.5 text-teal-400" />
              <span>Canales vinculados ({linkedChannels.length})</span>
            </div>
            {linkedChannels.length === 0 ? (
              <p className="text-[11px] text-neutral-500">
                Vincula canales desde la hoja Input List para localizarlos aquí.
              </p>
            ) : (
              <div className="space-y-1">
                {linkedChannels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onNavigateToChannel?.(ch.id)}
                    className="w-full text-left rounded border border-neutral-800 bg-[#141619] px-2 py-1 text-[11px] hover:border-teal-500/50 flex justify-between"
                  >
                    <span className="font-mono text-amber-400">CH {ch.ch}</span>
                    <span className="truncate ml-2">{ch.instrument}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }
  }

  // --- Stage Plot Connection Inspector ---
  if (activeModule === 'stageplot' && selectedStageConnId) {
    const conn = project.stagePlot.connections.find((c) => c.id === selectedStageConnId);
    if (conn) {
      const updateConn = (patch: Partial<StageConnection>) => {
        onUpdateProject({
          ...project,
          stagePlot: {
            ...project.stagePlot,
            connections: project.stagePlot.connections.map((c) => (c.id === conn.id ? { ...c, ...patch } : c)),
          },
        });
      };

      return (
        <div className="p-3.5 space-y-3 text-xs overflow-y-auto h-full">
          <div className="font-semibold border-b border-neutral-200 dark:border-neutral-800 pb-2">
            Conexión Stage Plot
          </div>
          <label className="block space-y-1">
            <span className="text-neutral-500">Etiqueta</span>
            <input
              type="text"
              value={conn.label}
              onChange={(e) => updateConn({ label: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-neutral-500">Tipo de cable</span>
            <select
              value={conn.cableType}
              onChange={(e) => updateConn({ cableType: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1.5"
            >
              {CONNECTOR_OPTIONS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-neutral-500">Color</span>
            <input
              type="color"
              value={conn.color}
              onChange={(e) => updateConn({ color: e.target.value })}
              className="w-full h-7 rounded border border-neutral-700 bg-transparent"
            />
          </label>
          <div className="flex items-center gap-3 pt-1">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={Boolean(conn.isArrow)}
                onChange={(e) => updateConn({ isArrow: e.target.checked })}
              />
              <span>Flecha</span>
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={Boolean(conn.dashed)}
                onChange={(e) => updateConn({ dashed: e.target.checked })}
              />
              <span>Discontinua</span>
            </label>
          </div>
        </div>
      );
    }
  }

  // --- Diagram Node & Custom Ports Inspector ---
  const activeDiagram = project.diagrams.find((d) => d.id === project.activeDiagramId) ?? project.diagrams[0];
  if (activeModule === 'diagrams' && activeDiagram && selectedDiagramNodeId) {
    const node = activeDiagram.nodes.find((n) => n.id === selectedDiagramNodeId);
    if (node) {
      const updateNode = (updater: (n: DiagramNodeRecord) => DiagramNodeRecord) => {
        const nextDiag: DiagramDocument = {
          ...activeDiagram,
          nodes: activeDiagram.nodes.map((n) => (n.id === node.id ? updater(n) : n)),
        };
        onUpdateProject({
          ...project,
          diagrams: project.diagrams.map((d) => (d.id === nextDiag.id ? nextDiag : d)),
        });
      };

      const addPort = () => {
        if (!newPortName.trim()) return;
        const p: PortDef = {
          id: createUid('port'),
          name: newPortName.trim(),
          direction: newPortDir,
          connectorType: newPortConn,
          signalType: inferSignalCategory(newPortConn),
        };
        updateNode((n) => ({
          ...n,
          data: { ...n.data, ports: [...n.data.ports, p] },
        }));
        setNewPortName('');
      };

      const movePort = (index: number, delta: number) => {
        const targetIdx = index + delta;
        if (targetIdx < 0 || targetIdx >= node.data.ports.length) return;
        const copy = [...node.data.ports];
        const [item] = copy.splice(index, 1);
        copy.splice(targetIdx, 0, item);
        updateNode((n) => ({ ...n, data: { ...n.data, ports: copy } }));
      };

      return (
        <div className="p-3.5 space-y-3.5 text-xs overflow-y-auto h-full">
          <div className="font-semibold border-b border-neutral-200 dark:border-neutral-800 pb-2">
            Bloque Técnico · Puertos
          </div>

          <label className="block space-y-1">
            <span className="text-neutral-500">Nombre del equipo</span>
            <input
              type="text"
              value={node.data.label}
              onChange={(e) => updateNode((n) => ({ ...n, data: { ...n.data, label: e.target.value } }))}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5 font-medium"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-neutral-500">Descripción</span>
            <input
              type="text"
              value={node.data.description}
              onChange={(e) => updateNode((n) => ({ ...n, data: { ...n.data, description: e.target.value } }))}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-neutral-500">Forma</span>
              <select
                value={node.data.kind}
                onChange={(e) =>
                  updateNode((n) => ({ ...n, data: { ...n.data, kind: e.target.value as DiagramNodeKind } }))
                }
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1"
              >
                <option value="rect">Rectángulo</option>
                <option value="circle">Círculo</option>
                <option value="stagebox">Stagebox</option>
                <option value="console">Mesa mezclas</option>
                <option value="processor">Procesador</option>
                <option value="amp">Amplificador</option>
                <option value="pa">Sistema PA</option>
                <option value="switch">Switch red</option>
                <option value="power">Eléctrico</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Ancho (px)</span>
              <input
                type="number"
                min={120}
                max={480}
                value={node.data.width}
                onChange={(e) =>
                  updateNode((n) => ({ ...n, data: { ...n.data, width: Math.max(120, Number(e.target.value) || 220) } }))
                }
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 font-mono"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-neutral-500">Fondo</span>
              <input
                type="color"
                value={node.data.color}
                onChange={(e) => updateNode((n) => ({ ...n, data: { ...n.data, color: e.target.value } }))}
                className="w-full h-7 rounded border border-neutral-700 bg-transparent"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Borde</span>
              <input
                type="color"
                value={node.data.borderColor}
                onChange={(e) => updateNode((n) => ({ ...n, data: { ...n.data, borderColor: e.target.value } }))}
                className="w-full h-7 rounded border border-neutral-700 bg-transparent"
              />
            </label>
          </div>

          {/* Custom Ports Editor */}
          <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
            <div className="font-semibold text-neutral-800 dark:text-neutral-200">
              Puertos de conexión ({node.data.ports.length})
            </div>

            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {node.data.ports.map((port, idx) => (
                <div
                  key={port.id}
                  className="rounded border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141619] p-2 space-y-1.5"
                >
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={port.name}
                      onChange={(e) =>
                        updateNode((n) => ({
                          ...n,
                          data: {
                            ...n.data,
                            ports: n.data.ports.map((p) => (p.id === port.id ? { ...p, name: e.target.value } : p)),
                          },
                        }))
                      }
                      className="flex-1 min-w-0 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1a1d23] px-1.5 py-0.5 text-[11px] font-mono"
                    />
                    <button type="button" onClick={() => movePort(idx, -1)} className="p-0.5 text-neutral-400 hover:text-neutral-200" title="Subir">
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button type="button" onClick={() => movePort(idx, 1)} className="p-0.5 text-neutral-400 hover:text-neutral-200" title="Bajar">
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateNode((n) => ({
                          ...n,
                          data: { ...n.data, ports: n.data.ports.filter((p) => p.id !== port.id) },
                        }))
                      }
                      className="p-0.5 text-red-400 hover:text-red-300"
                      title="Eliminar puerto"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <select
                      value={port.direction}
                      onChange={(e) =>
                        updateNode((n) => ({
                          ...n,
                          data: {
                            ...n.data,
                            ports: n.data.ports.map((p) =>
                              p.id === port.id ? { ...p, direction: e.target.value as PortDirection } : p
                            ),
                          },
                        }))
                      }
                      className="rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1a1d23] px-1 py-0.5 text-[10px]"
                    >
                      <option value="in">INPUT (Entrada)</option>
                      <option value="out">OUTPUT (Salida)</option>
                      <option value="bidir">BIDIR (Red/Digital)</option>
                    </select>
                    <select
                      value={port.connectorType}
                      onChange={(e) => {
                        const ct = e.target.value as ConnectorType;
                        updateNode((n) => ({
                          ...n,
                          data: {
                            ...n.data,
                            ports: n.data.ports.map((p) =>
                              p.id === port.id ? { ...p, connectorType: ct, signalType: inferSignalCategory(ct) } : p
                            ),
                          },
                        }));
                      }}
                      className="rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1a1d23] px-1 py-0.5 text-[10px]"
                    >
                      {CONNECTOR_OPTIONS.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>

            {/* Add new port */}
            <div className="rounded border border-dashed border-neutral-700 p-2 space-y-1.5 bg-[#141619]/60">
              <input
                type="text"
                value={newPortName}
                onChange={(e) => setNewPortName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addPort()}
                placeholder="Ej. INPUT 03, AUX 01, AES50 A"
                className="w-full rounded border border-neutral-700 bg-[#1a1d23] px-2 py-1 text-[11px]"
              />
              <div className="grid grid-cols-2 gap-1">
                <select
                  value={newPortDir}
                  onChange={(e) => setNewPortDir(e.target.value as PortDirection)}
                  className="rounded border border-neutral-700 bg-[#1a1d23] px-1.5 py-1 text-[11px]"
                >
                  <option value="in">Entrada (IN)</option>
                  <option value="out">Salida (OUT)</option>
                  <option value="bidir">Bidireccional</option>
                </select>
                <select
                  value={newPortConn}
                  onChange={(e) => setNewPortConn(e.target.value as ConnectorType)}
                  className="rounded border border-neutral-700 bg-[#1a1d23] px-1.5 py-1 text-[11px]"
                >
                  {CONNECTOR_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={addPort}
                className="w-full flex items-center justify-center gap-1 rounded bg-teal-600 hover:bg-teal-500 py-1 text-[11px] font-medium text-white"
              >
                <Plus className="w-3 h-3" /> Añadir puerto
              </button>
            </div>
          </div>
        </div>
      );
    }
  }

  // --- Diagram Edge Inspector ---
  if (activeModule === 'diagrams' && activeDiagram && selectedDiagramEdgeId) {
    const edge = activeDiagram.edges.find((e) => e.id === selectedDiagramEdgeId);
    if (edge) {
      const srcNode = activeDiagram.nodes.find((n) => n.id === edge.source);
      const dstNode = activeDiagram.nodes.find((n) => n.id === edge.target);
      const sp = srcNode?.data.ports.find((p) => p.id === (edge.sourceHandle || edge.data.sourcePortId));
      const tp = dstNode?.data.ports.find((p) => p.id === (edge.targetHandle || edge.data.targetPortId));
      const compat = checkPortCompatibility(sp, tp);

      const updateEdge = (patch: Partial<DiagramEdgeRecord['data']>) => {
        const nextDiag: DiagramDocument = {
          ...activeDiagram,
          edges: activeDiagram.edges.map((e) =>
            e.id === edge.id ? { ...e, data: { ...e.data, ...patch } } : e
          ),
        };
        onUpdateProject({
          ...project,
          diagrams: project.diagrams.map((d) => (d.id === nextDiag.id ? nextDiag : d)),
        });
      };

      return (
        <div className="p-3.5 space-y-3 text-xs overflow-y-auto h-full">
          <div className="font-semibold border-b border-neutral-200 dark:border-neutral-800 pb-2">
            Conexión / Cable de señal
          </div>
          <div
            className={`rounded border p-2 text-[11px] ${
              compat.severity === 'error'
                ? 'border-red-500/50 bg-red-500/10 text-red-300'
                : compat.severity === 'warning'
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                : 'border-teal-500/40 bg-teal-500/10 text-teal-300'
            }`}
          >
            {compat.message}
          </div>

          <div className="text-[11px] text-neutral-400">
            <div>Origen: <strong className="text-neutral-200">{srcNode?.data.label}</strong> ({sp?.name || '-'})</div>
            <div>Destino: <strong className="text-neutral-200">{dstNode?.data.label}</strong> ({tp?.name || '-'})</div>
          </div>

          <label className="block space-y-1">
            <span className="text-neutral-500">Etiqueta</span>
            <input
              type="text"
              value={edge.data.label}
              onChange={(e) => updateEdge({ label: e.target.value })}
              className="w-full rounded border border-neutral-700 bg-[#141619] px-2 py-1"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-neutral-500">Tipo de cable</span>
            <select
              value={edge.data.cableType}
              onChange={(e) => updateEdge({ cableType: e.target.value as ConnectorType })}
              className="w-full rounded border border-neutral-700 bg-[#141619] px-2 py-1"
            >
              {CONNECTOR_OPTIONS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-neutral-500">Canal(es)</span>
              <input
                type="text"
                value={edge.data.channel}
                onChange={(e) => updateEdge({ channel: e.target.value })}
                placeholder="Ej. 1-16"
                className="w-full rounded border border-neutral-700 bg-[#141619] px-2 py-1 font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Longitud (m)</span>
              <input
                type="number"
                min={0}
                value={edge.data.lengthMeters}
                onChange={(e) => updateEdge({ lengthMeters: Number(e.target.value) || 0 })}
                className="w-full rounded border border-neutral-700 bg-[#141619] px-2 py-1 font-mono"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-neutral-500">Color</span>
            <input
              type="color"
              value={edge.data.color}
              onChange={(e) => updateEdge({ color: e.target.value })}
              className="w-full h-7 rounded border border-neutral-700 bg-transparent"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-neutral-500">Observaciones</span>
            <textarea
              rows={2}
              value={edge.data.notes}
              onChange={(e) => updateEdge({ notes: e.target.value })}
              className="w-full rounded border border-neutral-700 bg-[#141619] px-2 py-1"
            />
          </label>
        </div>
      );
    }
  }

  // --- Default Context Overview ---
  const phantomCount = project.inputList.filter((r) => r.phantom48v).length;

  return (
    <div className="p-4 space-y-4 text-xs overflow-y-auto h-full">
      <div className="font-semibold text-neutral-900 dark:text-neutral-100 border-b border-neutral-200 dark:border-neutral-800 pb-2">
        {ca ? 'Resum tècnic del projecte' : 'Resumen técnico contextual'}
      </div>

      <div className="space-y-2.5 text-neutral-600 dark:text-neutral-300">
        <div className="flex justify-between py-1 border-b border-neutral-200/60 dark:border-neutral-800/60">
          <span className="text-neutral-500">Escenario</span>
          <span className="font-mono tabular-nums">
            {project.stagePlot.stageWidthMeters} × {project.stagePlot.stageDepthMeters} m
          </span>
        </div>
        <div className="flex justify-between py-1 border-b border-neutral-200/60 dark:border-neutral-800/60">
          <span className="text-neutral-500">Objetos Stage Plot</span>
          <span className="font-mono tabular-nums">{project.stagePlot.shapes.length}</span>
        </div>
        <div className="flex justify-between py-1 border-b border-neutral-200/60 dark:border-neutral-800/60">
          <span className="text-neutral-500">Canales Input List</span>
          <span className="font-mono tabular-nums">{project.inputList.length}</span>
        </div>
        <div className="flex justify-between py-1 border-b border-neutral-200/60 dark:border-neutral-800/60">
          <span className="text-neutral-500">Canales +48V Phantom</span>
          <span className="font-mono tabular-nums text-amber-400">{phantomCount}</span>
        </div>
        <div className="flex justify-between py-1 border-b border-neutral-200/60 dark:border-neutral-800/60">
          <span className="text-neutral-500">Diagramas</span>
          <span className="font-mono tabular-nums">{project.diagrams.length}</span>
        </div>
        <div className="flex justify-between py-1 border-b border-neutral-200/60 dark:border-neutral-800/60">
          <span className="text-neutral-500">Ítems inventario</span>
          <span className="font-mono tabular-nums">{project.inventory.length}</span>
        </div>
      </div>

      <p className="text-[11px] text-neutral-500 leading-relaxed pt-2">
        Selecciona cualquier bloque en el Stage Plot o en el Editor de Diagramas para editar sus dimensiones, puertos personalizados, colores o vínculos de canal.
      </p>
    </div>
  );
};
