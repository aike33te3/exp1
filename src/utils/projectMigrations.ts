import {
  createBlankDiagram,
  createBlankStagePlot,
  createDefaultRiderSections,
  createEmptyHospitality,
} from '../data/templates';
import type {
  AppSettings,
  DiagramDocument,
  InputChannelRow,
  LibraryItem,
  StageFlowProject,
} from '../types/stageflow';

export const CURRENT_SCHEMA_VERSION = 3;

function normalizeInputRow(r: Partial<InputChannelRow>, idx: number): InputChannelRow {
  const isSection = r.rowType === 'section';
  return {
    ...r,
    id: r.id || `ch-migrated-${idx + 1}`,
    rowType: isSection ? 'section' : 'channel',
    ch: isSection ? (r.ch ?? '') : (r.ch ?? String(idx + 1)),
    instrument: r.instrument ?? '',
    musician: r.musician ?? '',
    micBrand: r.micBrand ?? '',
    model: r.model ?? '',
    micType: r.micType ?? '',
    di: r.di ?? '',
    stand: r.stand ?? '',
    connection: r.connection ?? '',
    phantom48v: isSection ? false : Boolean(r.phantom48v),
    stagePosition: r.stagePosition ?? '',
    monitor: r.monitor ?? '',
    notes: r.notes ?? '',
    color: r.color,
    linkedStageShapeId: r.linkedStageShapeId,
    linkedDiagramNodeId: r.linkedDiagramNodeId,
    linkedPortId: r.linkedPortId,
    customFields: r.customFields && typeof r.customFields === 'object' ? { ...r.customFields } : {},
  };
}

export function migrateProject(raw: Partial<StageFlowProject>): StageFlowProject {
  const now = Date.now();
  const baseStage = createBlankStagePlot();
  const rawStage = raw.stagePlot;

  const layers =
    rawStage && Array.isArray(rawStage.layers) && rawStage.layers.length > 0
      ? rawStage.layers
      : baseStage.layers;

  const defaultLayerId = layers[1]?.id || layers[0]?.id || 'layer-equip';

  const shapes = Array.isArray(rawStage?.shapes)
    ? rawStage.shapes.map((s) => ({
        ...s,
        rotation: Number.isFinite(s.rotation) ? s.rotation : 0,
        opacity: Number.isFinite(s.opacity) ? s.opacity : 1,
        fontSize: Number.isFinite(s.fontSize) ? s.fontSize : 12,
        strokeWidth: Number.isFinite(s.strokeWidth) ? s.strokeWidth : 1.5,
        locked: Boolean(s.locked),
        layerId: s.layerId || defaultLayerId,
        sides: s.kind === 'polygon' ? Math.max(3, s.sides ?? 6) : s.sides,
      }))
    : [];

  const connections = Array.isArray(rawStage?.connections)
    ? rawStage.connections.map((c) => ({
        ...c,
        fromAnchor: c.fromAnchor ?? 'center',
        toAnchor: c.toAnchor ?? 'center',
        cableType: c.cableType || 'XLR',
        label: c.label ?? '',
        color: c.color || '#14b8a6',
        direction: c.direction ?? (c.isArrow ? 'uni' : 'bi'),
        lengthMeters: Number.isFinite(c.lengthMeters) ? c.lengthMeters : undefined,
        channel: c.channel ?? '',
        notes: c.notes ?? '',
      }))
    : [];

  const diagrams: DiagramDocument[] =
    Array.isArray(raw.diagrams) && raw.diagrams.length > 0
      ? raw.diagrams.map((d, idx) => ({
          id: d.id || `diag-${idx + 1}`,
          name: d.name || `Diagrama ${idx + 1}`,
          nodes: Array.isArray(d.nodes)
            ? d.nodes.map((n) => ({
                ...n,
                data: {
                  ...n.data,
                  description: n.data?.description ?? '',
                  width: n.data?.width || 220,
                  height: n.data?.height || 140,
                  color: n.data?.color || '#1b1e23',
                  borderColor: n.data?.borderColor || '#3f4652',
                  ports: Array.isArray(n.data?.ports)
                    ? n.data.ports.map((p) => ({
                        ...p,
                        customProperties: p.customProperties ?? {},
                      }))
                    : [],
                },
              }))
            : [],
          edges: Array.isArray(d.edges) ? d.edges : [],
        }))
      : [createBlankDiagram()];

  const inputList: InputChannelRow[] = Array.isArray(raw.inputList)
    ? raw.inputList.map((r, idx) => normalizeInputRow(r, idx))
    : [];

  const detectedCols = new Set<string>(Array.isArray(raw.inputListCustomColumns) ? raw.inputListCustomColumns : []);
  for (const row of inputList) {
    if (row.customFields) {
      for (const k of Object.keys(row.customFields)) {
        if (k.trim()) detectedCols.add(k);
      }
    }
  }

  return {
    id: raw.id || `proj-${now}`,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    templateId: raw.templateId,
    createdAt: Number.isFinite(raw.createdAt) ? (raw.createdAt as number) : now,
    updatedAt: Number.isFinite(raw.updatedAt) ? (raw.updatedAt as number) : now,
    archived: Boolean(raw.archived),
    metadata: {
      showName: raw.metadata?.showName || 'Proyecto sin título',
      artistOrBand: raw.metadata?.artistOrBand ?? '',
      organizerCompany: raw.metadata?.organizerCompany ?? '',
      soundCompany: raw.metadata?.soundCompany ?? '',
      venue: raw.metadata?.venue ?? '',
      location: raw.metadata?.location ?? '',
      date: raw.metadata?.date ?? '',
      productionManager: raw.metadata?.productionManager ?? '',
      technicalManager: raw.metadata?.technicalManager ?? '',
      contacts: raw.metadata?.contacts ?? '',
      componentCount: raw.metadata?.componentCount ?? '',
      description: raw.metadata?.description ?? '',
      observations: raw.metadata?.observations ?? '',
    },
    systemSpecs: {
      paSystem: raw.systemSpecs?.paSystem ?? '',
      fohConsole: raw.systemSpecs?.fohConsole ?? '',
      monitorConsole: raw.systemSpecs?.monitorConsole ?? '',
      monitoringSystem: raw.systemSpecs?.monitoringSystem ?? '',
      stageboxes: raw.systemSpecs?.stageboxes ?? '',
      powerSupply: raw.systemSpecs?.powerSupply ?? '',
      commsAndNetwork: raw.systemSpecs?.commsAndNetwork ?? '',
      generalNotes: raw.systemSpecs?.generalNotes ?? '',
    },
    stagePlot: {
      stageWidthMeters: Math.max(2, Number(rawStage?.stageWidthMeters) || baseStage.stageWidthMeters),
      stageDepthMeters: Math.max(2, Number(rawStage?.stageDepthMeters) || baseStage.stageDepthMeters),
      gridStepMeters: Math.max(0.1, Number(rawStage?.gridStepMeters) || baseStage.gridStepMeters),
      snapToGrid: rawStage?.snapToGrid ?? baseStage.snapToGrid,
      showGrid: rawStage?.showGrid ?? baseStage.showGrid,
      showRuler: rawStage?.showRuler ?? baseStage.showRuler,
      audienceSide: rawStage?.audienceSide === 'top' ? 'top' : 'bottom',
      stageOrientationLabel: rawStage?.stageOrientationLabel || baseStage.stageOrientationLabel,
      layers,
      shapes,
      connections,
    },
    diagrams,
    activeDiagramId:
      raw.activeDiagramId && diagrams.some((d) => d.id === raw.activeDiagramId)
        ? raw.activeDiagramId
        : diagrams[0].id,
    inputList,
    inputListCustomColumns: Array.from(detectedCols),
    inputListTemplates: Array.isArray(raw.inputListTemplates)
      ? raw.inputListTemplates.map((tpl, tIdx) => ({
          ...tpl,
          id: tpl.id || `iltpl-${tIdx + 1}`,
          name: tpl.name || `Plantilla ${tIdx + 1}`,
          rows: Array.isArray(tpl.rows)
            ? tpl.rows.map((tr, rIdx) => {
                const { id: _ignored, ...rest } = normalizeInputRow(tr, rIdx);
                return rest;
              })
            : [],
        }))
      : [],
    technicalRider: {
      subtitle: raw.technicalRider?.subtitle ?? 'Documento técnico de producción',
      logoDataUrl: raw.technicalRider?.logoDataUrl,
      accentColor: raw.technicalRider?.accentColor || '#f59e0b',
      headerText: raw.technicalRider?.headerText ?? raw.metadata?.showName ?? '',
      footerText: raw.technicalRider?.footerText ?? 'StageFlow Studio',
      showPageNumbers: raw.technicalRider?.showPageNumbers ?? true,
      sections:
        Array.isArray(raw.technicalRider?.sections) && raw.technicalRider.sections.length > 0
          ? raw.technicalRider.sections
          : createDefaultRiderSections(),
    },
    hospitalityRider: {
      ...createEmptyHospitality(),
      ...(raw.hospitalityRider ?? {}),
      items: Array.isArray(raw.hospitalityRider?.items) ? raw.hospitalityRider.items : [],
    },
    inventory: Array.isArray(raw.inventory) ? raw.inventory : [],
    budget: Array.isArray(raw.budget) ? raw.budget : [],
    schedule: Array.isArray(raw.schedule) ? raw.schedule : [],
  };
}

export function validateAndNormalizeProjectBundle(
  raw: unknown
): { valid: boolean; error?: string; project?: StageFlowProject } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'El archivo no contiene un objeto JSON válido.' };
  }
  const obj = raw as Partial<StageFlowProject>;
  if (!obj.id || typeof obj.id !== 'string') {
    return { valid: false, error: 'Falta el identificador obligatorio del proyecto (id).' };
  }
  if (!obj.metadata || typeof obj.metadata !== 'object' || typeof obj.metadata.showName !== 'string') {
    return { valid: false, error: 'Faltan metadatos obligatorios del proyecto (metadata.showName).' };
  }
  if (!obj.stagePlot || typeof obj.stagePlot !== 'object' || !Array.isArray(obj.stagePlot.shapes)) {
    return { valid: false, error: 'Estructura de Stage Plot inválida.' };
  }
  if (!Array.isArray(obj.inputList)) {
    return { valid: false, error: 'Estructura de Input List inválida.' };
  }
  if (obj.diagrams !== undefined && !Array.isArray(obj.diagrams)) {
    return { valid: false, error: 'Estructura de Diagramas inválida.' };
  }
  return { valid: true, project: migrateProject(obj) };
}

export function validateWorkspaceBackup(raw: unknown): {
  valid: boolean;
  error?: string;
  projects: StageFlowProject[];
  libraries: LibraryItem[];
  settings?: AppSettings;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'Archivo de copia de seguridad no válido.', projects: [], libraries: [] };
  }
  const parsed = raw as {
    format?: string;
    projects?: unknown[];
    libraries?: unknown[];
    settings?: Partial<AppSettings>;
  };

  if (parsed.format !== 'stageflow-workspace-backup-v1' || !Array.isArray(parsed.projects)) {
    return { valid: false, error: 'Formato de copia de seguridad no reconocido.', projects: [], libraries: [] };
  }

  const normalizedProjects: StageFlowProject[] = [];
  for (const item of parsed.projects) {
    const check = validateAndNormalizeProjectBundle(item);
    if (!check.valid || !check.project) {
      return {
        valid: false,
        error: `Proyecto corrupto en backup: ${check.error || 'estructura inválida'}`,
        projects: [],
        libraries: [],
      };
    }
    normalizedProjects.push(check.project);
  }

  const libraries: LibraryItem[] = Array.isArray(parsed.libraries)
    ? parsed.libraries
        .filter((l): l is LibraryItem => Boolean(l && typeof l === 'object' && 'id' in l && 'name' in l))
        .map((l) => ({
          ...l,
          category: l.category || 'Equipos',
          createdAt: Number.isFinite(l.createdAt) ? l.createdAt : Date.now(),
        }))
    : [];

  let settings: AppSettings | undefined;
  if (parsed.settings && typeof parsed.settings === 'object') {
    settings = {
      id: 'global',
      theme: parsed.settings.theme === 'light' ? 'light' : 'dark',
      uiLanguage: parsed.settings.uiLanguage === 'ca' ? 'ca' : 'es',
      defaultExportLanguage:
        parsed.settings.defaultExportLanguage === 'ca' || parsed.settings.defaultExportLanguage === 'en'
          ? parsed.settings.defaultExportLanguage
          : 'es',
      autosaveEnabled: parsed.settings.autosaveEnabled ?? true,
      lastActiveProjectId:
        typeof parsed.settings.lastActiveProjectId === 'string'
          ? parsed.settings.lastActiveProjectId
          : undefined,
      lastSavedAt: Number.isFinite(parsed.settings.lastSavedAt) ? parsed.settings.lastSavedAt : undefined,
    };
  }

  return {
    valid: true,
    projects: normalizedProjects,
    libraries,
    settings,
  };
}

/**
 * Deep-clones a project for duplication with fresh unique IDs across the project
 * and its internal entities while preserving all cross-module links.
 */
export function duplicateProjectRecord(
  orig: StageFlowProject,
  uidFn: (prefix: string) => string
): StageFlowProject {
  const cloned = structuredClone(orig);
  const now = Date.now();

  const layerIdMap = new Map<string, string>();
  const shapeIdMap = new Map<string, string>();
  const channelIdMap = new Map<string, string>();
  const diagIdMap = new Map<string, string>();
  const nodeIdMap = new Map<string, string>();
  const portIdMap = new Map<string, string>();
  const matIdMap = new Map<string, string>();

  for (const l of cloned.stagePlot.layers) {
    layerIdMap.set(l.id, uidFn('layer'));
  }
  for (const s of cloned.stagePlot.shapes) {
    shapeIdMap.set(s.id, uidFn('shp'));
  }
  for (const r of cloned.inputList) {
    channelIdMap.set(r.id, uidFn('ch'));
  }
  for (const d of cloned.diagrams) {
    diagIdMap.set(d.id, uidFn('diag'));
    for (const n of d.nodes) {
      nodeIdMap.set(n.id, uidFn('dnode'));
      for (const p of n.data.ports || []) {
        portIdMap.set(p.id, uidFn('port'));
      }
    }
  }
  for (const m of cloned.inventory) {
    matIdMap.set(m.id, uidFn('mat'));
  }

  return {
    ...cloned,
    id: uidFn('proj'),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    archived: false,
    metadata: {
      ...cloned.metadata,
      showName: `${cloned.metadata.showName} (Copia)`,
    },
    stagePlot: {
      ...cloned.stagePlot,
      layers: cloned.stagePlot.layers.map((l) => ({
        ...l,
        id: layerIdMap.get(l.id) ?? uidFn('layer'),
      })),
      shapes: cloned.stagePlot.shapes.map((s) => ({
        ...s,
        id: shapeIdMap.get(s.id) ?? uidFn('shp'),
        layerId: layerIdMap.get(s.layerId) ?? s.layerId,
        linkedChannelIds: s.linkedChannelIds?.map((cid) => channelIdMap.get(cid) ?? cid),
      })),
      connections: cloned.stagePlot.connections.map((c) => ({
        ...c,
        id: uidFn('sconn'),
        fromShapeId: shapeIdMap.get(c.fromShapeId) ?? c.fromShapeId,
        toShapeId: shapeIdMap.get(c.toShapeId) ?? c.toShapeId,
      })),
    },
    diagrams: cloned.diagrams.map((d) => ({
      ...d,
      id: diagIdMap.get(d.id) ?? uidFn('diag'),
      nodes: d.nodes.map((n) => ({
        ...n,
        id: nodeIdMap.get(n.id) ?? uidFn('dnode'),
        data: {
          ...n.data,
          ports: (n.data.ports || []).map((p) => ({
            ...p,
            id: portIdMap.get(p.id) ?? uidFn('port'),
          })),
        },
      })),
      edges: d.edges.map((e) => ({
        ...e,
        id: uidFn('edge'),
        source: nodeIdMap.get(e.source) ?? e.source,
        target: nodeIdMap.get(e.target) ?? e.target,
        sourceHandle: e.sourceHandle ? portIdMap.get(e.sourceHandle) ?? e.sourceHandle : undefined,
        targetHandle: e.targetHandle ? portIdMap.get(e.targetHandle) ?? e.targetHandle : undefined,
        data: {
          ...e.data,
          sourcePortId: portIdMap.get(e.data.sourcePortId) ?? e.data.sourcePortId,
          targetPortId: portIdMap.get(e.data.targetPortId) ?? e.data.targetPortId,
        },
      })),
    })),
    activeDiagramId: diagIdMap.get(cloned.activeDiagramId) ?? cloned.activeDiagramId,
    inputList: cloned.inputList.map((r) => ({
      ...r,
      id: channelIdMap.get(r.id) ?? uidFn('ch'),
      linkedStageShapeId: r.linkedStageShapeId ? shapeIdMap.get(r.linkedStageShapeId) ?? r.linkedStageShapeId : undefined,
      linkedDiagramNodeId: r.linkedDiagramNodeId ? nodeIdMap.get(r.linkedDiagramNodeId) ?? r.linkedDiagramNodeId : undefined,
      linkedPortId: r.linkedPortId ? portIdMap.get(r.linkedPortId) ?? r.linkedPortId : undefined,
    })),
    inputListTemplates: (cloned.inputListTemplates || []).map((t) => ({
      ...t,
      id: uidFn('iltpl'),
    })),
    technicalRider: {
      ...cloned.technicalRider,
      sections: cloned.technicalRider.sections.map((sec) => ({
        ...sec,
        id: uidFn('rsec'),
      })),
    },
    hospitalityRider: {
      ...cloned.hospitalityRider,
      items: cloned.hospitalityRider.items.map((item) => ({
        ...item,
        id: uidFn('hosp'),
      })),
    },
    inventory: cloned.inventory.map((m) => ({
      ...m,
      id: matIdMap.get(m.id) ?? uidFn('mat'),
    })),
    budget: cloned.budget.map((b) => ({
      ...b,
      id: uidFn('bud'),
      linkedMaterialId: b.linkedMaterialId ? matIdMap.get(b.linkedMaterialId) ?? b.linkedMaterialId : undefined,
    })),
    schedule: cloned.schedule.map((ev) => ({
      ...ev,
      id: uidFn('sch'),
    })),
  };
}
