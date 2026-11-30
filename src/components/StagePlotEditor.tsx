import React, { useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import {
  Arrow as KonvaArrow,
  Circle as KonvaCircle,
  Ellipse as KonvaEllipse,
  Group as KonvaGroup,
  Image as KonvaImage,
  Layer as KonvaLayer,
  Line as KonvaLine,
  Rect as KonvaRect,
  RegularPolygon as KonvaPolygon,
  Stage as KonvaStage,
  Text as KonvaText,
  Transformer,
} from 'react-konva';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BookmarkPlus,
  Cable,
  Circle,
  Copy,
  Download,
  Eye,
  EyeOff,
  Grid,
  Group,
  Hand,
  Hexagon,
  ImagePlus,
  Lock,
  Minus,
  MousePointer,
  Plus,
  Ruler,
  Square,
  Trash2,
  Type,
  Ungroup,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import jsPDF from 'jspdf';
import { createUid, STARTER_LIBRARY_ITEMS } from '../data/templates';
import type {
  LibraryItem,
  StageConnection,
  StagePlotData,
  StageShape,
  StageShapeKind,
  UILanguage,
} from '../types/stageflow';
import {
  buildStagePlotSVG,
  downloadBlob,
  downloadTextFile,
  renderStagePlotOffscreenPNG,
} from '../utils/exporters';
import {
  addStageLayer,
  alignStageShapes,
  computeRoutedStageConnection,
  computeSmartSnapGuides,
  deleteStageLayer,
  distributeStageShapes,
  getAllShapeAnchors,
  renameStageLayer,
  reorderStageLayer,
  type AlignMode,
  type AnchorSide,
  type SnapGuide,
} from '../utils/stagePlotLogic';

export type StageTool =
  | 'select'
  | 'pan'
  | 'rect'
  | 'block'
  | 'circle'
  | 'ellipse'
  | 'polygon'
  | 'line'
  | 'arrow'
  | 'text'
  | 'connect';

interface StagePlotEditorProps {
  stagePlot: StagePlotData;
  libraryItems: LibraryItem[];
  lang: UILanguage;
  selectedShapeIds: string[];
  selectedConnectionId: string | null;
  onSelectShapes: (ids: string[]) => void;
  onSelectConnection: (id: string | null) => void;
  onChange: (next: StagePlotData, recordUndo?: boolean) => void;
  onSaveToLibrary: (item: Omit<LibraryItem, 'id' | 'createdAt'>) => void;
}

const PX_PER_M = 84;
const STAGE_PAD = 44;

const KonvaLoadedImage: React.FC<{ dataUrl: string; width: number; height: number; opacity: number }> = ({
  dataUrl,
  width,
  height,
  opacity,
}) => {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    const image = new window.Image();
    image.onload = () => setImg(image);
    image.src = dataUrl;
  }, [dataUrl]);

  if (!img) return null;
  return <KonvaImage image={img} width={width} height={height} opacity={opacity} />;
};

export const StagePlotEditor: React.FC<StagePlotEditorProps> = ({
  stagePlot,
  libraryItems,
  lang,
  selectedShapeIds,
  selectedConnectionId,
  onSelectShapes,
  onSelectConnection,
  onChange,
  onSaveToLibrary,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const shapeNodeRefs = useRef<Record<string, Konva.Node | null>>({});

  const [tool, setTool] = useState<StageTool>('select');
  const [zoom, setZoom] = useState(0.95);
  const [panOffset, setPanOffset] = useState({ x: 24, y: 16 });
  const [viewportSize, setViewportSize] = useState({ width: 900, height: 620 });
  const [connectSource, setConnectSource] = useState<{ shapeId: string; anchor: AnchorSide } | null>(null);
  const [editingShapeId, setEditingShapeId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [showLibraryDrawer, setShowLibraryDrawer] = useState(true);
  const [libFilter, setLibFilter] = useState('');
  const [showLayersPanel, setShowLayersPanel] = useState(false);
  const [newLayerName, setNewLayerName] = useState('');
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [editingLayerName, setEditingLayerName] = useState('');
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);

  const ca = lang === 'ca';

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      setViewportSize({
        width: Math.max(320, el.clientWidth),
        height: Math.max(320, el.clientHeight),
      });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Attach Konva Transformer to unlocked selected nodes
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    const layerMap = new Map(stagePlot.layers.map((l) => [l.id, l]));
    const nodes = selectedShapeIds
      .map((id) => {
        const s = stagePlot.shapes.find((sh) => sh.id === id);
        if (!s || s.locked || layerMap.get(s.layerId)?.locked) return null;
        return shapeNodeRefs.current[id] ?? null;
      })
      .filter((n): n is Konva.Node => Boolean(n));
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selectedShapeIds, stagePlot.shapes, stagePlot.layers]);

  const snapValue = (meters: number): number => {
    if (!stagePlot.snapToGrid) return Math.round(meters * 100) / 100;
    const step = Math.max(0.1, stagePlot.gridStepMeters || 0.5);
    return Math.round(meters / step) * step;
  };

  const stageWidthPx = stagePlot.stageWidthMeters * PX_PER_M;
  const stageDepthPx = stagePlot.stageDepthMeters * PX_PER_M;

  const combinedLibrary = useMemo(() => {
    const map = new Map<string, Omit<LibraryItem, 'createdAt'>>();
    for (const item of STARTER_LIBRARY_ITEMS) map.set(item.id, item);
    for (const item of libraryItems) {
      if (item.category !== 'Plantillas' && !item.ports?.length) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values()).filter((item) => {
      if (!libFilter.trim()) return true;
      const q = libFilter.toLowerCase();
      return item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    });
  }, [libraryItems, libFilter]);

  const orderedVisibleShapes = useMemo(() => {
    const layerOrder = new Map(stagePlot.layers.map((l, idx) => [l.id, idx]));
    const layerMap = new Map(stagePlot.layers.map((l) => [l.id, l]));
    return stagePlot.shapes
      .filter((s) => layerMap.get(s.layerId)?.visible !== false)
      .slice()
      .sort((a, b) => (layerOrder.get(a.layerId) ?? 999) - (layerOrder.get(b.layerId) ?? 999));
  }, [stagePlot.shapes, stagePlot.layers]);

  const addShapeAt = (kind: StageShapeKind, xMeters: number, yMeters: number, overrides?: Partial<StageShape>) => {
    const unlockedLayer = stagePlot.layers.find((l) => !l.locked && l.visible);
    const defaultLayerId =
      unlockedLayer?.id || stagePlot.layers[1]?.id || stagePlot.layers[0]?.id || 'layer-equip';

    const newShape: StageShape = {
      id: createUid('shape'),
      kind,
      name:
        overrides?.name ??
        (kind === 'rect'
          ? 'BLOQUE'
          : kind === 'block'
          ? 'EQUIPO TÉCNICO'
          : kind === 'circle'
          ? 'CÍRCULO'
          : kind === 'ellipse'
          ? 'ELIPSE'
          : kind === 'polygon'
          ? 'POLÍGONO'
          : kind === 'text'
          ? 'Texto libre'
          : kind === 'line'
          ? 'Línea'
          : kind === 'arrow'
          ? 'Flecha'
          : 'Elemento'),
      x: snapValue(xMeters),
      y: snapValue(yMeters),
      width: overrides?.width ?? (kind === 'text' ? 1.8 : kind === 'ellipse' ? 1.6 : 1.2),
      height: overrides?.height ?? (kind === 'text' ? 0.5 : 0.9),
      rotation: 0,
      sides: kind === 'polygon' ? 6 : undefined,
      fill: overrides?.fill ?? (kind === 'text' ? 'transparent' : '#21262e'),
      stroke: overrides?.stroke ?? '#f59e0b',
      strokeWidth: kind === 'text' ? 0 : 1.8,
      opacity: 1,
      fontSize: 12,
      textColor: '#f8fafc',
      locked: false,
      layerId: defaultLayerId,
      points: kind === 'line' || kind === 'arrow' ? [0, 0, 1.8, 0] : undefined,
      ...overrides,
    };

    onChange({
      ...stagePlot,
      shapes: [...stagePlot.shapes, newShape],
    });
    onSelectShapes([newShape.id]);
    onSelectConnection(null);
    setTool('select');
  };

  const handleAddLibraryItem = (item: Omit<LibraryItem, 'createdAt'>) => {
    const cx = Math.max(0.4, stagePlot.stageWidthMeters / 2 - (item.widthMeters ?? 1) / 2);
    const cy = Math.max(0.4, stagePlot.stageDepthMeters / 2 - (item.heightMeters ?? 0.7) / 2);
    addShapeAt('equipment', cx, cy, {
      name: item.name,
      category: item.category,
      symbol: item.symbol || 'equipment',
      width: item.widthMeters ?? 1.0,
      height: item.heightMeters ?? 0.7,
      stroke: item.color ?? '#14b8a6',
      fill: '#1f242c',
    });
  };

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const clickedEmpty = e.target === e.target.getStage() || e.target.name() === 'stage-floor';
    if (!clickedEmpty) return;

    if (tool === 'select' || tool === 'pan') {
      onSelectShapes([]);
      onSelectConnection(null);
      setConnectSource(null);
      return;
    }

    if (tool === 'connect') {
      setConnectSource(null);
      return;
    }

    const stage = e.target.getStage();
    const pointer = stage?.getPointerPosition();
    if (!pointer) return;
    const worldX = (pointer.x - panOffset.x) / zoom - STAGE_PAD;
    const worldY = (pointer.y - panOffset.y) / zoom - STAGE_PAD;
    const xM = Math.max(0, worldX / PX_PER_M);
    const yM = Math.max(0, worldY / PX_PER_M);

    addShapeAt(tool as StageShapeKind, xM, yM);
  };

  const completeAnchorConnection = (targetShapeId: string, anchor: AnchorSide) => {
    if (!connectSource) {
      setConnectSource({ shapeId: targetShapeId, anchor });
      return;
    }
    if (connectSource.shapeId === targetShapeId) {
      setConnectSource({ shapeId: targetShapeId, anchor });
      return;
    }
    const newConn: StageConnection = {
      id: createUid('sconn'),
      fromShapeId: connectSource.shapeId,
      toShapeId: targetShapeId,
      fromAnchor: connectSource.anchor,
      toAnchor: anchor,
      cableType: 'XLR',
      label: 'XLR / Señal',
      color: '#14b8a6',
      isArrow: true,
      direction: 'uni',
      channel: '',
      notes: '',
    };
    onChange({
      ...stagePlot,
      connections: [...stagePlot.connections, newConn],
    });
    setConnectSource(null);
    setTool('select');
    onSelectConnection(newConn.id);
    onSelectShapes([]);
  };

  const handleShapeSelect = (shape: StageShape, shiftKey: boolean) => {
    if (tool === 'connect') {
      completeAnchorConnection(shape.id, 'center');
      return;
    }

    onSelectConnection(null);
    if (shiftKey) {
      if (selectedShapeIds.includes(shape.id)) {
        onSelectShapes(selectedShapeIds.filter((id) => id !== shape.id));
      } else {
        onSelectShapes([...selectedShapeIds, shape.id]);
      }
    } else if (shape.groupId) {
      const groupedIds = stagePlot.shapes.filter((s) => s.groupId === shape.groupId).map((s) => s.id);
      onSelectShapes(groupedIds);
    } else {
      onSelectShapes([shape.id]);
    }
  };

  const handleDragMove = (shape: StageShape, e: Konva.KonvaEventObject<DragEvent>) => {
    const rawX = (e.target.x() - STAGE_PAD) / PX_PER_M;
    const rawY = (e.target.y() - STAGE_PAD) / PX_PER_M;
    const otherShapes = stagePlot.shapes.filter((s) => s.id !== shape.id && !selectedShapeIds.includes(s.id));
    const snap = computeSmartSnapGuides(
      { x: rawX, y: rawY, width: shape.width, height: shape.height },
      otherShapes,
      stagePlot.stageWidthMeters,
      stagePlot.stageDepthMeters
    );
    setSnapGuides(snap.guides);
  };

  const handleDragEnd = (shape: StageShape, e: Konva.KonvaEventObject<DragEvent>) => {
    setSnapGuides([]);
    const rawX = (e.target.x() - STAGE_PAD) / PX_PER_M;
    const rawY = (e.target.y() - STAGE_PAD) / PX_PER_M;
    const otherShapes = stagePlot.shapes.filter((s) => s.id !== shape.id && !selectedShapeIds.includes(s.id));
    const smart = computeSmartSnapGuides(
      { x: rawX, y: rawY, width: shape.width, height: shape.height },
      otherShapes,
      stagePlot.stageWidthMeters,
      stagePlot.stageDepthMeters
    );

    const newX = smart.guides.some((g) => g.orientation === 'v') ? smart.x : snapValue(rawX);
    const newY = smart.guides.some((g) => g.orientation === 'h') ? smart.y : snapValue(rawY);
    const dx = newX - shape.x;
    const dy = newY - shape.y;

    const movingIds = new Set(
      selectedShapeIds.includes(shape.id) ? selectedShapeIds : [shape.id]
    );

    const nextShapes = stagePlot.shapes.map((s) => {
      if (s.id === shape.id) return { ...s, x: newX, y: newY };
      if (movingIds.has(s.id) && !s.locked) {
        return { ...s, x: snapValue(s.x + dx), y: snapValue(s.y + dy) };
      }
      return s;
    });

    onChange({ ...stagePlot, shapes: nextShapes });
  };

  const handleTransformEnd = (shape: StageShape, node: Konva.Node) => {
    const scaleX = node.scaleX();
    const scaleY = node.scaleY();
    node.scaleX(1);
    node.scaleY(1);
    const newW = Math.max(0.25, Math.round(shape.width * scaleX * 100) / 100);
    const newH = Math.max(0.25, Math.round(shape.height * scaleY * 100) / 100);
    const newX = snapValue((node.x() - STAGE_PAD) / PX_PER_M);
    const newY = snapValue((node.y() - STAGE_PAD) / PX_PER_M);
    const newRot = Math.round(node.rotation());

    onChange({
      ...stagePlot,
      shapes: stagePlot.shapes.map((s) =>
        s.id === shape.id ? { ...s, x: newX, y: newY, width: newW, height: newH, rotation: newRot } : s
      ),
    });
  };

  const startInlineEdit = (shape: StageShape) => {
    setEditingShapeId(shape.id);
    setEditingText(shape.name);
  };

  const commitInlineEdit = () => {
    if (!editingShapeId) return;
    const trimmed = editingText.trim();
    onChange({
      ...stagePlot,
      shapes: stagePlot.shapes.map((s) => (s.id === editingShapeId ? { ...s, name: trimmed || s.name } : s)),
    });
    setEditingShapeId(null);
  };

  const duplicateSelected = () => {
    if (selectedShapeIds.length === 0) return;
    const clones: StageShape[] = [];
    const newIds: string[] = [];
    for (const id of selectedShapeIds) {
      const orig = stagePlot.shapes.find((s) => s.id === id);
      if (!orig) continue;
      const cid = createUid('shape');
      newIds.push(cid);
      clones.push({ ...orig, id: cid, x: orig.x + 0.4, y: orig.y + 0.4, groupId: undefined });
    }
    onChange({ ...stagePlot, shapes: [...stagePlot.shapes, ...clones] });
    onSelectShapes(newIds);
  };

  const deleteSelected = () => {
    if (selectedConnectionId) {
      onChange({
        ...stagePlot,
        connections: stagePlot.connections.filter((c) => c.id !== selectedConnectionId),
      });
      onSelectConnection(null);
      return;
    }
    if (selectedShapeIds.length === 0) return;
    const delSet = new Set(selectedShapeIds);
    onChange({
      ...stagePlot,
      shapes: stagePlot.shapes.filter((s) => !delSet.has(s.id)),
      connections: stagePlot.connections.filter((c) => !delSet.has(c.fromShapeId) && !delSet.has(c.toShapeId)),
    });
    onSelectShapes([]);
  };

  const toggleGroupSelected = () => {
    if (selectedShapeIds.length < 2) return;
    const selected = stagePlot.shapes.filter((s) => selectedShapeIds.includes(s.id));
    const allSameGroup = selected[0]?.groupId && selected.every((s) => s.groupId === selected[0].groupId);
    const gid = allSameGroup ? undefined : createUid('grp');
    onChange({
      ...stagePlot,
      shapes: stagePlot.shapes.map((s) => (selectedShapeIds.includes(s.id) ? { ...s, groupId: gid } : s)),
    });
  };

  const applyAlign = (mode: AlignMode) => {
    if (selectedShapeIds.length === 0) return;
    onChange({
      ...stagePlot,
      shapes: alignStageShapes(
        stagePlot.shapes,
        selectedShapeIds,
        mode,
        stagePlot.stageWidthMeters,
        stagePlot.stageDepthMeters,
        snapValue
      ),
    });
  };

  const applyDistribute = (axis: 'horizontal' | 'vertical') => {
    if (selectedShapeIds.length < 3) return;
    onChange({
      ...stagePlot,
      shapes: distributeStageShapes(stagePlot.shapes, selectedShapeIds, axis, snapValue),
    });
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        const probe = new window.Image();
        probe.onload = () => {
          const aspect = probe.height / Math.max(1, probe.width);
          const w = 2.6;
          const h = Math.max(0.5, Math.min(4.5, Math.round(w * aspect * 100) / 100));
          addShapeAt('image', 1, 1, {
            name: file.name.replace(/\.[^.]+$/, ''),
            width: w,
            height: h,
            imageDataUrl: dataUrl,
            fill: 'transparent',
            stroke: '#475569',
          });
        };
        probe.onerror = () => {
          addShapeAt('image', 1, 1, {
            name: file.name.replace(/\.[^.]+$/, ''),
            width: 2.6,
            height: 1.8,
            imageDataUrl: dataUrl,
            fill: 'transparent',
            stroke: '#475569',
          });
        };
        probe.src = dataUrl;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleExportPNG = async () => {
    const rendered = await renderStagePlotOffscreenPNG(stagePlot, { scale: 2 });
    if (!rendered.dataUrl) return;
    const res = await fetch(rendered.dataUrl);
    const blob = await res.blob();
    downloadBlob(blob, 'StagePlot.png');
  };

  const handleExportSVG = () => {
    const svg = buildStagePlotSVG(stagePlot);
    downloadTextFile(svg, 'StagePlot.svg', 'image/svg+xml');
  };

  const handleExportPDF = async () => {
    const rendered = await renderStagePlotOffscreenPNG(stagePlot, { scale: 2 });
    if (!rendered.dataUrl) return;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    pdf.setFontSize(14);
    pdf.text(
      `Stage Plot (${stagePlot.stageWidthMeters}m × ${stagePlot.stageDepthMeters}m) — StageFlow Studio`,
      14,
      14
    );
    const availW = pageW - 28;
    const availH = pageH - 28;
    const ratio = Math.min(availW / Math.max(1, rendered.width), availH / Math.max(1, rendered.height));
    const drawW = rendered.width * ratio;
    const drawH = rendered.height * ratio;
    pdf.addImage(rendered.dataUrl, 'PNG', 14 + (availW - drawW) / 2, 19, drawW, drawH);
    pdf.save('StagePlot.pdf');
  };

  const editingShape = editingShapeId ? stagePlot.shapes.find((s) => s.id === editingShapeId) : null;
  const layerMap = new Map(stagePlot.layers.map((l) => [l.id, l]));

  return (
    <div className="h-full flex flex-col overflow-hidden bg-neutral-100 dark:bg-[#141619]">
      {/* Top Editor Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {[
            { id: 'select', icon: <MousePointer className="w-3.5 h-3.5" />, label: 'Seleccionar' },
            { id: 'pan', icon: <Hand className="w-3.5 h-3.5" />, label: 'Mover lienzo' },
            { id: 'rect', icon: <Square className="w-3.5 h-3.5" />, label: 'Rectángulo / Cuadrado' },
            { id: 'block', icon: <Plus className="w-3.5 h-3.5" />, label: 'Bloque técnico' },
            { id: 'circle', icon: <Circle className="w-3.5 h-3.5" />, label: 'Círculo' },
            { id: 'ellipse', icon: <span className="inline-block w-3.5 h-2.5 rounded-full border-2 border-current" />, label: 'Elipse' },
            { id: 'polygon', icon: <Hexagon className="w-3.5 h-3.5" />, label: 'Polígono' },
            { id: 'line', icon: <Minus className="w-3.5 h-3.5" />, label: 'Línea' },
            { id: 'arrow', icon: <ArrowUpRight className="w-3.5 h-3.5" />, label: 'Flecha' },
            { id: 'text', icon: <Type className="w-3.5 h-3.5" />, label: 'Texto' },
            { id: 'connect', icon: <Cable className="w-3.5 h-3.5" />, label: 'Conectar por anclaje' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTool(t.id as StageTool);
                setConnectSource(null);
              }}
              title={t.label}
              aria-label={t.label}
              className={`flex items-center gap-1 rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tool === t.id
                  ? 'bg-amber-600 text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              {t.icon}
              <span className="hidden 2xl:inline">{t.label}</span>
            </button>
          ))}

          <label
            title="Insertar imagen"
            className="cursor-pointer flex items-center gap-1 rounded px-2 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <input type="file" accept="image/*" className="hidden" onChange={handleUploadImage} />
          </label>
        </div>

        {/* Stage Options & Selection Actions */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <div className="flex items-center gap-1 border-r border-neutral-200 dark:border-neutral-700 pr-2">
            <span className="text-[11px] text-neutral-500">m:</span>
            <input
              type="number"
              min={2}
              max={40}
              step={0.5}
              aria-label="Ancho del escenario en metros"
              value={stagePlot.stageWidthMeters}
              onChange={(e) =>
                onChange({ ...stagePlot, stageWidthMeters: Math.max(2, Number(e.target.value) || 8) })
              }
              className="w-14 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-1.5 py-1 text-xs font-mono tabular-nums"
            />
            <span className="text-neutral-400">×</span>
            <input
              type="number"
              min={2}
              max={30}
              step={0.5}
              aria-label="Fondo del escenario en metros"
              value={stagePlot.stageDepthMeters}
              onChange={(e) =>
                onChange({ ...stagePlot, stageDepthMeters: Math.max(2, Number(e.target.value) || 6) })
              }
              className="w-14 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-1.5 py-1 text-xs font-mono tabular-nums"
            />
          </div>

          <button
            type="button"
            onClick={() => onChange({ ...stagePlot, showGrid: !stagePlot.showGrid })}
            title="Mostrar/ocultar cuadrícula"
            className={`p-1.5 rounded ${stagePlot.showGrid ? 'bg-teal-500/15 text-teal-400' : 'text-neutral-500'}`}
          >
            <Grid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...stagePlot, showRuler: !stagePlot.showRuler })}
            title="Mostrar/ocultar regla"
            className={`p-1.5 rounded ${stagePlot.showRuler ? 'bg-teal-500/15 text-teal-400' : 'text-neutral-500'}`}
          >
            <Ruler className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...stagePlot, snapToGrid: !stagePlot.snapToGrid })}
            className={`px-2 py-1 rounded text-[11px] font-medium ${
              stagePlot.snapToGrid ? 'bg-teal-500/15 text-teal-400' : 'text-neutral-500 border border-neutral-700'
            }`}
          >
            Snap {stagePlot.gridStepMeters}m
          </button>

          {selectedShapeIds.length > 0 && (
            <div className="flex items-center gap-0.5 border-l border-neutral-200 dark:border-neutral-700 pl-2">
              <button type="button" onClick={duplicateSelected} title="Duplicar" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => applyAlign('left')} title="Alinear izquierda" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
                <AlignLeft className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => applyAlign('centerH')} title="Centrar horizontalmente" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
                <AlignCenterHorizontal className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => applyAlign('right')} title="Alinear derecha" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
                <AlignRight className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => applyAlign('middleV')} title="Centrar verticalmente" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
                <AlignCenterVertical className="w-3.5 h-3.5" />
              </button>
              {selectedShapeIds.length >= 3 && (
                <>
                  <button type="button" onClick={() => applyDistribute('horizontal')} title="Distribuir horizontalmente" className="p-1.5 rounded text-teal-400 hover:bg-teal-500/15">
                    <AlignHorizontalDistributeCenter className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => applyDistribute('vertical')} title="Distribuir verticalmente" className="p-1.5 rounded text-teal-400 hover:bg-teal-500/15">
                    <AlignVerticalDistributeCenter className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              {selectedShapeIds.length > 1 && (
                <button type="button" onClick={toggleGroupSelected} title="Agrupar / Desagrupar" className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800">
                  {stagePlot.shapes.find((s) => s.id === selectedShapeIds[0])?.groupId ? (
                    <Ungroup className="w-3.5 h-3.5" />
                  ) : (
                    <Group className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              {selectedShapeIds.length === 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const s = stagePlot.shapes.find((sh) => sh.id === selectedShapeIds[0]);
                    if (!s) return;
                    onSaveToLibrary({
                      category: s.category || 'Bloques personalizados',
                      name: s.name,
                      symbol: s.symbol,
                      widthMeters: s.width,
                      heightMeters: s.height,
                      color: s.stroke,
                    });
                  }}
                  title="Guardar en biblioteca personal"
                  className="p-1.5 rounded text-teal-400 hover:bg-teal-500/15"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                </button>
              )}
              <button type="button" onClick={deleteSelected} title="Eliminar" className="p-1.5 rounded text-red-400 hover:bg-red-500/15">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {selectedConnectionId && (
            <button type="button" onClick={deleteSelected} title="Eliminar conexión" className="p-1.5 rounded text-red-400 hover:bg-red-500/15">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <div className="flex items-center gap-1 border-l border-neutral-200 dark:border-neutral-700 pl-2">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.1).toFixed(2))))} className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800" aria-label="Alejar">
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] tabular-nums w-10 text-center">{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.1).toFixed(2))))} className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800" aria-label="Acercar">
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1 border-l border-neutral-200 dark:border-neutral-700 pl-2">
            <button
              type="button"
              onClick={() => setShowLayersPanel(!showLayersPanel)}
              className={`px-2 py-1 rounded border text-[11px] ${
                showLayersPanel
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-400'
                  : 'border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              {ca ? 'Capes' : 'Capas'} ({stagePlot.layers.length})
            </button>
            <button type="button" onClick={handleExportPNG} className="flex items-center gap-1 px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800">
              <Download className="w-3 h-3" /> PNG
            </button>
            <button type="button" onClick={handleExportSVG} className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800">
              SVG
            </button>
            <button type="button" onClick={handleExportPDF} className="px-2 py-1 rounded bg-amber-600/20 text-amber-500 border border-amber-500/40 text-[11px] hover:bg-amber-600/30">
              PDF
            </button>
          </div>
        </div>
      </div>

      {/* Main Editor Body */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Equipment Library Drawer */}
        {showLibraryDrawer && (
          <aside className="w-56 shrink-0 border-r border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] flex flex-col overflow-hidden">
            <div className="p-2.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                {ca ? 'Biblioteca d’equips' : 'Equipos y formas'}
              </span>
              <button
                type="button"
                onClick={() => setShowLibraryDrawer(false)}
                className="text-[11px] text-neutral-400 hover:text-neutral-200"
              >
                ×
              </button>
            </div>
            <div className="p-2 border-b border-neutral-200 dark:border-neutral-800">
              <input
                type="text"
                value={libFilter}
                onChange={(e) => setLibFilter(e.target.value)}
                placeholder={ca ? 'Filtrar equips...' : 'Filtrar equipos...'}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1 text-xs focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              <button
                type="button"
                onClick={() => {
                  const offset = (stagePlot.shapes.length % 5) * 0.45;
                  addShapeAt('block', 1.8 + offset, 2.2 + (offset % 1.5), {
                    name: 'BLOQUE TÉCNICO',
                    width: 1.2,
                    height: 0.7,
                    stroke: '#14b8a6',
                  });
                }}
                className="w-full text-left rounded border border-dashed border-amber-500/40 bg-amber-500/5 px-2.5 py-1.5 text-xs font-medium text-amber-400 hover:bg-amber-500/15"
              >
                + Bloque personalizable
              </button>
              {combinedLibrary.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleAddLibraryItem(item)}
                  className="w-full text-left rounded border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5 text-xs hover:border-amber-500/50 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="truncate text-neutral-800 dark:text-neutral-200">{item.name}</span>
                  <span className="text-[10px] text-neutral-500 shrink-0">{item.widthMeters ?? 1}m</span>
                </button>
              ))}
            </div>
          </aside>
        )}

        {!showLibraryDrawer && (
          <button
            type="button"
            onClick={() => setShowLibraryDrawer(true)}
            className="absolute left-3 top-3 z-20 rounded border border-neutral-700 bg-[#1a1d23] px-2.5 py-1 text-xs text-neutral-200 shadow-sm hover:border-amber-500"
          >
            + Equipos
          </button>
        )}

        {/* Full Layers Manager Floating Panel */}
        {showLayersPanel && (
          <div className="absolute right-3 top-3 z-20 w-72 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1a1d23] p-3 shadow-xl space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold border-b border-neutral-800 pb-1.5">
              <span>Capas del Stage Plot</span>
              <button type="button" onClick={() => setShowLayersPanel(false)} className="text-neutral-400 hover:text-neutral-200">×</button>
            </div>
            <div className="space-y-1 max-h-56 overflow-y-auto">
              {stagePlot.layers.map((layer, idx) => (
                <div key={layer.id} className="flex items-center justify-between gap-1 text-xs py-1 border-b border-neutral-800/40">
                  {editingLayerId === layer.id ? (
                    <input
                      autoFocus
                      type="text"
                      value={editingLayerName}
                      onChange={(e) => setEditingLayerName(e.target.value)}
                      onBlur={() => {
                        onChange(renameStageLayer(stagePlot, layer.id, editingLayerName));
                        setEditingLayerId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          onChange(renameStageLayer(stagePlot, layer.id, editingLayerName));
                          setEditingLayerId(null);
                        }
                        if (e.key === 'Escape') setEditingLayerId(null);
                      }}
                      className="flex-1 min-w-0 rounded border border-amber-500 bg-[#141619] px-1.5 py-0.5 text-xs"
                    />
                  ) : (
                    <button
                      type="button"
                      onDoubleClick={() => {
                        setEditingLayerId(layer.id);
                        setEditingLayerName(layer.name);
                      }}
                      onClick={() => {
                        setEditingLayerId(layer.id);
                        setEditingLayerName(layer.name);
                      }}
                      title="Clic para renombrar capa"
                      className="flex-1 text-left truncate hover:text-amber-400"
                    >
                      {layer.name}
                    </button>
                  )}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onChange(reorderStageLayer(stagePlot, layer.id, -1))}
                      className="p-1 text-neutral-400 hover:text-neutral-100 disabled:opacity-30"
                      title="Mover capa abajo en el orden"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === stagePlot.layers.length - 1}
                      onClick={() => onChange(reorderStageLayer(stagePlot, layer.id, 1))}
                      className="p-1 text-neutral-400 hover:text-neutral-100 disabled:opacity-30"
                      title="Mover capa arriba en el orden"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...stagePlot,
                          layers: stagePlot.layers.map((l) => (l.id === layer.id ? { ...l, visible: !l.visible } : l)),
                        })
                      }
                      className="p-1 text-neutral-400 hover:text-neutral-100"
                      title="Mostrar / ocultar capa"
                    >
                      {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...stagePlot,
                          layers: stagePlot.layers.map((l) => (l.id === layer.id ? { ...l, locked: !l.locked } : l)),
                        })
                      }
                      className="p-1 text-neutral-400 hover:text-neutral-100"
                      title="Bloquear / desbloquear capa"
                    >
                      {layer.locked ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Unlock className="w-3.5 h-3.5" />}
                    </button>
                    {stagePlot.layers.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onChange(deleteStageLayer(stagePlot, layer.id))}
                        className="p-1 text-red-400 hover:text-red-300"
                        title="Eliminar capa (reasigna sus elementos)"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1 pt-1">
              <input
                type="text"
                value={newLayerName}
                onChange={(e) => setNewLayerName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newLayerName.trim()) {
                    onChange(addStageLayer(stagePlot, newLayerName, createUid('layer')));
                    setNewLayerName('');
                  }
                }}
                placeholder="Nueva capa..."
                className="flex-1 rounded border border-neutral-700 bg-[#141619] px-2 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newLayerName.trim()) return;
                  onChange(addStageLayer(stagePlot, newLayerName, createUid('layer')));
                  setNewLayerName('');
                }}
                className="rounded bg-amber-600 hover:bg-amber-500 px-2.5 py-1 text-xs font-medium text-white"
              >
                + Capa
              </button>
            </div>
          </div>
        )}

        {/* Status banner for connect tool */}
        {tool === 'connect' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 rounded-md border border-teal-500/50 bg-[#1a1d23]/95 px-3.5 py-1.5 text-xs text-teal-300 shadow">
            {connectSource
              ? `Origen seleccionado (${connectSource.anchor}). Haz clic en un punto de anclaje de destino.`
              : 'Haz clic en un punto de anclaje (verde) o en un equipo para iniciar el cable.'}
          </div>
        )}

        {/* Canvas Viewport */}
        <div
          ref={containerRef}
          data-testid="stageplot-canvas-container"
          className="flex-1 relative overflow-hidden bg-[#111316]"
        >
          <KonvaStage
            ref={stageRef}
            width={viewportSize.width}
            height={viewportSize.height}
            scaleX={zoom}
            scaleY={zoom}
            x={panOffset.x}
            y={panOffset.y}
            draggable={tool === 'pan'}
            onDragEnd={(e) => {
              if (e.target === stageRef.current) {
                setPanOffset({ x: e.target.x(), y: e.target.y() });
              }
            }}
            onMouseDown={handleStageMouseDown}
            onWheel={(e) => {
              e.evt.preventDefault();
              const delta = e.evt.deltaY > 0 ? -0.07 : 0.07;
              setZoom((z) => Math.max(0.35, Math.min(2.4, Number((z + delta).toFixed(2)))));
            }}
          >
            <KonvaLayer>
              {/* Stage Floor */}
              <KonvaRect
                name="stage-floor"
                x={STAGE_PAD}
                y={STAGE_PAD}
                width={stageWidthPx}
                height={stageDepthPx}
                fill="#1b1e23"
                stroke="#4b5563"
                strokeWidth={2}
              />

              {/* Grid Lines */}
              {stagePlot.showGrid &&
                Array.from({ length: Math.floor(stagePlot.stageWidthMeters / stagePlot.gridStepMeters) }).map((_, idx) => {
                  const x = STAGE_PAD + (idx + 1) * stagePlot.gridStepMeters * PX_PER_M;
                  if (x >= STAGE_PAD + stageWidthPx) return null;
                  return (
                    <KonvaLine
                      key={`gx-${idx}`}
                      points={[x, STAGE_PAD, x, STAGE_PAD + stageDepthPx]}
                      stroke="#252932"
                      strokeWidth={1}
                      listening={false}
                    />
                  );
                })}
              {stagePlot.showGrid &&
                Array.from({ length: Math.floor(stagePlot.stageDepthMeters / stagePlot.gridStepMeters) }).map((_, idx) => {
                  const y = STAGE_PAD + (idx + 1) * stagePlot.gridStepMeters * PX_PER_M;
                  if (y >= STAGE_PAD + stageDepthPx) return null;
                  return (
                    <KonvaLine
                      key={`gy-${idx}`}
                      points={[STAGE_PAD, y, STAGE_PAD + stageWidthPx, y]}
                      stroke="#252932"
                      strokeWidth={1}
                      listening={false}
                    />
                  );
                })}

              {/* Center Line Guide */}
              <KonvaLine
                points={[STAGE_PAD + stageWidthPx / 2, STAGE_PAD, STAGE_PAD + stageWidthPx / 2, STAGE_PAD + stageDepthPx]}
                stroke="#334155"
                strokeWidth={1}
                dash={[5, 5]}
                listening={false}
              />

              {/* Smart Snap Guides during Drag */}
              {snapGuides.map((g, i) =>
                g.orientation === 'v' ? (
                  <KonvaLine
                    key={`sg-${i}`}
                    points={[STAGE_PAD + g.posMeters * PX_PER_M, STAGE_PAD, STAGE_PAD + g.posMeters * PX_PER_M, STAGE_PAD + stageDepthPx]}
                    stroke="#14b8a6"
                    strokeWidth={1.2}
                    dash={[4, 4]}
                    listening={false}
                  />
                ) : (
                  <KonvaLine
                    key={`sg-${i}`}
                    points={[STAGE_PAD, STAGE_PAD + g.posMeters * PX_PER_M, STAGE_PAD + stageWidthPx, STAGE_PAD + g.posMeters * PX_PER_M]}
                    stroke="#14b8a6"
                    strokeWidth={1.2}
                    dash={[4, 4]}
                    listening={false}
                  />
                )
              )}

              {/* Meter Rulers */}
              {stagePlot.showRuler && (
                <>
                  {Array.from({ length: Math.floor(stagePlot.stageWidthMeters) + 1 }).map((_, m) => (
                    <KonvaText
                      key={`rmx-${m}`}
                      x={STAGE_PAD + m * PX_PER_M - 8}
                      y={STAGE_PAD - 20}
                      text={`${m}m`}
                      fontSize={11}
                      fill="#9ca3af"
                      listening={false}
                    />
                  ))}
                  {Array.from({ length: Math.floor(stagePlot.stageDepthMeters) + 1 }).map((_, m) => (
                    <KonvaText
                      key={`rmy-${m}`}
                      x={STAGE_PAD - 30}
                      y={STAGE_PAD + m * PX_PER_M - 6}
                      text={`${m}m`}
                      fontSize={11}
                      fill="#9ca3af"
                      listening={false}
                    />
                  ))}
                </>
              )}

              {/* Audience Indicator */}
              <KonvaText
                x={STAGE_PAD}
                y={stagePlot.audienceSide === 'top' ? STAGE_PAD - 36 : STAGE_PAD + stageDepthPx + 14}
                width={stageWidthPx}
                align="center"
                text={`▲   ${stagePlot.stageOrientationLabel || 'PÚBLICO'}   ▲`}
                fontSize={13}
                fontStyle="bold"
                letterSpacing={3}
                fill="#f59e0b"
                listening={false}
              />

              {/* Smart Routed Connections */}
              {stagePlot.connections.map((conn) => {
                const from = stagePlot.shapes.find((s) => s.id === conn.fromShapeId);
                const to = stagePlot.shapes.find((s) => s.id === conn.toShapeId);
                if (!from || !to) return null;
                const routed = computeRoutedStageConnection(
                  from,
                  to,
                  conn,
                  stagePlot.connections,
                  PX_PER_M,
                  STAGE_PAD
                );
                const isSelected = selectedConnectionId === conn.id;
                const badgeText = [conn.label, conn.channel ? `CH ${conn.channel}` : '', conn.lengthMeters ? `${conn.lengthMeters}m` : '']
                  .filter(Boolean)
                  .join(' · ');
                const badgeW = Math.min(180, Math.max(96, badgeText.length * 6.5 + 16));

                return (
                  <KonvaGroup
                    key={conn.id}
                    onClick={(e) => {
                      e.cancelBubble = true;
                      onSelectConnection(conn.id);
                      onSelectShapes([]);
                    }}
                  >
                    {conn.isArrow ? (
                      <KonvaArrow
                        points={routed.curvePoints}
                        tension={0.45}
                        stroke={isSelected ? '#f59e0b' : conn.color || '#14b8a6'}
                        fill={isSelected ? '#f59e0b' : conn.color || '#14b8a6'}
                        strokeWidth={isSelected ? 3.5 : 2.2}
                        dash={conn.dashed ? [6, 4] : undefined}
                        pointerLength={8}
                        pointerWidth={7}
                      />
                    ) : (
                      <KonvaLine
                        points={routed.curvePoints}
                        tension={0.45}
                        stroke={isSelected ? '#f59e0b' : conn.color || '#14b8a6'}
                        strokeWidth={isSelected ? 3.5 : 2.2}
                        dash={conn.dashed ? [6, 4] : undefined}
                      />
                    )}
                    {badgeText && (
                      <KonvaGroup x={routed.mid.x - badgeW / 2} y={routed.mid.y - 9}>
                        <KonvaRect
                          width={badgeW}
                          height={18}
                          cornerRadius={3}
                          fill="#141619"
                          stroke={isSelected ? '#f59e0b' : conn.color || '#14b8a6'}
                          strokeWidth={1}
                        />
                        <KonvaText
                          width={badgeW}
                          height={18}
                          align="center"
                          verticalAlign="middle"
                          text={badgeText}
                          fontSize={10}
                          fill="#e5e7eb"
                        />
                      </KonvaGroup>
                    )}
                  </KonvaGroup>
                );
              })}

              {/* Shapes & Equipment ordered by Layers */}
              {orderedVisibleShapes.map((shape) => {
                const layer = layerMap.get(shape.layerId);
                const isLocked = shape.locked || Boolean(layer?.locked);
                const wPx = shape.width * PX_PER_M;
                const hPx = shape.height * PX_PER_M;
                const isConnectSource = connectSource?.shapeId === shape.id;

                return (
                  <KonvaGroup
                    key={shape.id}
                    ref={(node) => {
                      shapeNodeRefs.current[shape.id] = node;
                    }}
                    x={STAGE_PAD + shape.x * PX_PER_M}
                    y={STAGE_PAD + shape.y * PX_PER_M}
                    rotation={shape.rotation}
                    opacity={shape.opacity}
                    draggable={!isLocked && tool === 'select'}
                    onClick={(e) => {
                      e.cancelBubble = true;
                      handleShapeSelect(shape, e.evt.shiftKey);
                    }}
                    onDblClick={(e) => {
                      e.cancelBubble = true;
                      startInlineEdit(shape);
                    }}
                    onDragMove={(e) => handleDragMove(shape, e)}
                    onDragEnd={(e) => handleDragEnd(shape, e)}
                    onTransformEnd={(e) => handleTransformEnd(shape, e.target)}
                  >
                    {shape.kind === 'circle' && (
                      <KonvaCircle
                        x={wPx / 2}
                        y={hPx / 2}
                        radius={Math.min(wPx, hPx) / 2}
                        fill={shape.fill}
                        stroke={isConnectSource ? '#14b8a6' : shape.stroke}
                        strokeWidth={shape.strokeWidth}
                      />
                    )}
                    {shape.kind === 'ellipse' && (
                      <KonvaEllipse
                        x={wPx / 2}
                        y={hPx / 2}
                        radiusX={wPx / 2}
                        radiusY={hPx / 2}
                        fill={shape.fill}
                        stroke={isConnectSource ? '#14b8a6' : shape.stroke}
                        strokeWidth={shape.strokeWidth}
                      />
                    )}
                    {shape.kind === 'polygon' && (
                      <KonvaPolygon
                        x={wPx / 2}
                        y={hPx / 2}
                        sides={Math.max(3, shape.sides ?? 6)}
                        radius={Math.min(wPx, hPx) / 2}
                        fill={shape.fill}
                        stroke={isConnectSource ? '#14b8a6' : shape.stroke}
                        strokeWidth={shape.strokeWidth}
                      />
                    )}
                    {(shape.kind === 'line' || shape.kind === 'arrow') && (
                      shape.kind === 'arrow' ? (
                        <KonvaArrow
                          points={(shape.points ?? [0, 0, shape.width, 0]).map((v) => v * PX_PER_M)}
                          stroke={shape.stroke}
                          fill={shape.stroke}
                          strokeWidth={Math.max(2, shape.strokeWidth)}
                        />
                      ) : (
                        <KonvaLine
                          points={(shape.points ?? [0, 0, shape.width, 0]).map((v) => v * PX_PER_M)}
                          stroke={shape.stroke}
                          strokeWidth={Math.max(2, shape.strokeWidth)}
                        />
                      )
                    )}
                    {shape.kind === 'image' && shape.imageDataUrl && (
                      <KonvaLoadedImage dataUrl={shape.imageDataUrl} width={wPx} height={hPx} opacity={shape.opacity} />
                    )}
                    {(shape.kind === 'rect' || shape.kind === 'block' || shape.kind === 'equipment') && (
                      <KonvaRect
                        width={wPx}
                        height={hPx}
                        cornerRadius={shape.kind === 'block' ? 4 : 2}
                        fill={shape.fill}
                        stroke={isConnectSource ? '#14b8a6' : shape.stroke}
                        strokeWidth={isConnectSource ? 3 : shape.strokeWidth}
                      />
                    )}

                    {shape.symbol && shape.kind === 'equipment' && (
                      <KonvaRect
                        x={4}
                        y={4}
                        width={6}
                        height={6}
                        cornerRadius={1}
                        fill={shape.stroke}
                        listening={false}
                      />
                    )}

                    {shape.kind !== 'line' && shape.kind !== 'arrow' && (
                      <KonvaText
                        width={wPx}
                        height={hPx}
                        padding={4}
                        align="center"
                        verticalAlign="middle"
                        text={shape.name}
                        fontSize={shape.fontSize || 12}
                        fontStyle="bold"
                        fill={shape.textColor || '#f8fafc'}
                        wrap="word"
                        listening={false}
                      />
                    )}
                  </KonvaGroup>
                );
              })}

              {/* Interactive Connection Anchor Handles when Connect tool is active */}
              {tool === 'connect' &&
                orderedVisibleShapes.map((shape) =>
                  getAllShapeAnchors(shape, PX_PER_M, STAGE_PAD).map((pt) => {
                    const activeSource =
                      connectSource?.shapeId === shape.id && connectSource?.anchor === pt.anchor;
                    return (
                      <KonvaCircle
                        key={`anc-${shape.id}-${pt.anchor}`}
                        x={pt.x}
                        y={pt.y}
                        radius={activeSource ? 6.5 : 5}
                        fill={activeSource ? '#f59e0b' : '#14b8a6'}
                        stroke="#141619"
                        strokeWidth={1.5}
                        onClick={(e) => {
                          e.cancelBubble = true;
                          completeAnchorConnection(shape.id, pt.anchor);
                        }}
                      />
                    );
                  })
                )}

              <Transformer
                ref={transformerRef}
                rotateEnabled
                keepRatio={false}
                borderStroke="#f59e0b"
                anchorStroke="#f59e0b"
                anchorFill="#141619"
                anchorSize={7}
              />
            </KonvaLayer>
          </KonvaStage>

          {/* Inline Double-Click Text Rename Overlay */}
          {editingShape && (
            <div
              style={{
                left: panOffset.x + (STAGE_PAD + editingShape.x * PX_PER_M) * zoom,
                top: panOffset.y + (STAGE_PAD + editingShape.y * PX_PER_M) * zoom,
                width: Math.max(140, editingShape.width * PX_PER_M * zoom),
              }}
              className="absolute z-30"
            >
              <input
                autoFocus
                type="text"
                value={editingText}
                onChange={(e) => setEditingText(e.target.value)}
                onBlur={commitInlineEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitInlineEdit();
                  if (e.key === 'Escape') setEditingShapeId(null);
                }}
                className="w-full rounded border-2 border-amber-500 bg-[#141619] px-2 py-1 text-xs font-semibold text-white shadow-lg focus:outline-none"
              />
            </div>
          )}

          <div className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-neutral-500 bg-[#141619]/80 px-2 py-1 rounded">
            Doble clic para renombrar · Shift+clic multiselección · Herramienta Conectar muestra puntos de anclaje
          </div>
        </div>
      </div>
    </div>
  );
};
