export type UILanguage = 'es' | 'ca';
export type ExportLanguage = 'es' | 'ca' | 'en';
export type ThemeMode = 'dark' | 'light';

export type ModuleId =
  | 'home'
  | 'projects'
  | 'stageplot'
  | 'diagrams'
  | 'inputlist'
  | 'techrider'
  | 'hospitality'
  | 'inventory'
  | 'budget'
  | 'schedule'
  | 'libraries';

export interface ProjectMetadata {
  showName: string;
  artistOrBand: string;
  organizerCompany: string;
  soundCompany: string;
  venue: string;
  location: string;
  date: string;
  productionManager: string;
  technicalManager: string;
  contacts: string;
  componentCount: number | string;
  description: string;
  observations: string;
}

export interface SystemSpecs {
  paSystem: string;
  fohConsole: string;
  monitorConsole: string;
  monitoringSystem: string;
  stageboxes: string;
  powerSupply: string;
  commsAndNetwork: string;
  generalNotes: string;
}

// --- STAGE PLOT (Konva 2D) ---
export type StageShapeKind =
  | 'rect'
  | 'circle'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'polygon'
  | 'text'
  | 'equipment'
  | 'block'
  | 'image';

export interface StageShape {
  id: string;
  kind: StageShapeKind;
  name: string;
  category?: string;
  symbol?: string; // e.g., 'drums', 'guitar', 'bass', 'keys', 'mic', 'wedge', 'stagebox', 'console', 'di', 'power', 'riser', 'pa'
  x: number; // meters from stage top-left origin
  y: number; // meters
  width: number; // meters
  height: number; // meters
  rotation: number; // degrees
  sides?: number; // polygon side count (default 6)
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  fontSize: number;
  textColor: string;
  locked: boolean;
  layerId: string;
  groupId?: string;
  points?: number[]; // relative meter coordinates for line/arrow/polygon
  imageDataUrl?: string;
  linkedChannelIds?: string[];
  notes?: string;
  customProps?: Record<string, string>;
}

export interface StageConnection {
  id: string;
  fromShapeId: string;
  toShapeId: string;
  fromAnchor?: 'center' | 'top' | 'bottom' | 'left' | 'right';
  toAnchor?: 'center' | 'top' | 'bottom' | 'left' | 'right';
  cableType: ConnectorType | string;
  label: string;
  color: string;
  isArrow?: boolean;
  dashed?: boolean;
  channel?: string;
  lengthMeters?: number;
  direction?: 'uni' | 'bi';
  notes?: string;
  curveOffset?: number;
}

export interface StageLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
}

export interface StagePlotData {
  stageWidthMeters: number;
  stageDepthMeters: number;
  gridStepMeters: number;
  snapToGrid: boolean;
  showGrid: boolean;
  showRuler: boolean;
  audienceSide: 'bottom' | 'top';
  stageOrientationLabel: string;
  layers: StageLayer[];
  shapes: StageShape[];
  connections: StageConnection[];
}

// --- TECHNICAL DIAGRAMS (React Flow + Patchbay/Audio Draw model) ---
export type ConnectorType =
  | 'XLR'
  | 'TRS'
  | 'TS'
  | 'Speakon'
  | 'RCA'
  | 'MIDI'
  | 'USB'
  | 'Ethernet'
  | 'Dante'
  | 'AES50'
  | 'AES/EBU'
  | 'ADAT'
  | 'DMX'
  | 'Fibra óptica'
  | 'Alimentación eléctrica'
  | 'Personalizado';

export type PortDirection = 'in' | 'out' | 'bidir';

export type SignalCategory =
  | 'audio-mic'
  | 'audio-line'
  | 'audio-speaker'
  | 'digital-audio'
  | 'network'
  | 'control'
  | 'power'
  | 'custom';

export interface PortDef {
  id: string;
  name: string;
  direction: PortDirection;
  connectorType: ConnectorType;
  signalType: SignalCategory;
  notes?: string;
  customProperties?: Record<string, string>;
}

export type DiagramNodeKind =
  | 'rect'
  | 'circle'
  | 'block'
  | 'console'
  | 'stagebox'
  | 'processor'
  | 'amp'
  | 'pa'
  | 'computer'
  | 'switch'
  | 'power'
  | 'custom';

export interface DiagramNodeData extends Record<string, unknown> {
  label: string;
  kind: DiagramNodeKind;
  description: string;
  category?: string;
  width: number;
  height: number;
  color: string;
  borderColor: string;
  ports: PortDef[];
  groupId?: string;
}

export interface DiagramNodeRecord {
  id: string;
  position: { x: number; y: number };
  data: DiagramNodeData;
}

export interface DiagramEdgeData extends Record<string, unknown> {
  sourcePortId: string;
  targetPortId: string;
  signalType: SignalCategory;
  cableType: ConnectorType;
  channel: string;
  lengthMeters: number;
  color: string;
  direction: 'uni' | 'bi';
  routeType?: 'bezier' | 'smoothstep' | 'straight';
  label: string;
  notes: string;
}

export interface DiagramEdgeRecord {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  data: DiagramEdgeData;
}

export interface DiagramDocument {
  id: string;
  name: string;
  nodes: DiagramNodeRecord[];
  edges: DiagramEdgeRecord[];
}

// --- INPUT LIST / INPUT PATCH ---
export interface InputChannelRow {
  id: string;
  rowType?: 'channel' | 'section';
  ch: string;
  instrument: string;
  musician: string;
  micBrand: string;
  model: string;
  micType: string;
  di: string;
  stand: string;
  connection: string;
  phantom48v: boolean;
  stagePosition: string;
  monitor: string;
  notes: string;
  color?: string;
  linkedStageShapeId?: string;
  linkedDiagramNodeId?: string;
  linkedPortId?: string;
  customFields?: Record<string, string>;
}

export interface InputListTemplate {
  id: string;
  name: string;
  rows: Omit<InputChannelRow, 'id'>[];
}

// --- TECHNICAL RIDER ---
export interface RiderSection {
  id: string;
  key: string;
  title: string;
  content: string;
  includeTable?: boolean;
  includeStagePlot?: boolean;
  includeDiagram?: boolean;
  includeInputList?: boolean;
  imageDataUrl?: string;
  isCustom?: boolean;
}

export interface TechnicalRiderData {
  subtitle: string;
  logoDataUrl?: string;
  accentColor: string;
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  sections: RiderSection[];
}

// --- HOSPITALITY RIDER ---
export type HospitalityStatus = 'Pendiente' | 'Solicitado' | 'Confirmado';

export interface HospitalityItem {
  id: string;
  category: string;
  item: string;
  quantity: number;
  unit: string;
  responsible: string;
  status: HospitalityStatus;
  notes: string;
}

export interface HospitalityRiderData {
  dressingRoomsCount: number;
  dressingRoomSpecs: string;
  furnitureAndMirrors: string;
  powerAndLighting: string;
  cateringAndMeals: string;
  beveragesWaterCoffee: string;
  dietaryAndAllergies: string;
  hospitalitySchedules: string;
  transportAndParking: string;
  accommodation: string;
  accessibility: string;
  specialNotes: string;
  items: HospitalityItem[];
}

// --- INVENTORY / MATERIAL ---
export type MaterialCategory =
  | 'Microfonía'
  | 'Pies de micrófono'
  | 'Cables'
  | 'Conectores'
  | 'DI'
  | 'Altavoces'
  | 'Subgraves'
  | 'Monitores'
  | 'Mesas'
  | 'Procesadores'
  | 'Backline'
  | 'Electricidad'
  | 'Estructuras'
  | 'Material auxiliar';

export type MaterialOwnership = 'own' | 'rented';
export type MaterialStatus = 'Disponible' | 'Parcial' | 'Pendiente' | 'Alquilado' | 'Confirmado';

export interface MaterialItem {
  id: string;
  category: MaterialCategory;
  name: string;
  model: string;
  neededQty: number;
  availableQty: number;
  supplier: string;
  unitPrice: number;
  ownership: MaterialOwnership;
  status: MaterialStatus;
  notes: string;
  autoSourceTag?: string;
}

// --- BUDGET ---
export type BudgetCategory =
  | 'Material'
  | 'Alquiler'
  | 'Transporte'
  | 'Personal'
  | 'Dietas'
  | 'Alojamiento'
  | 'Gastos adicionales';

export interface BudgetItem {
  id: string;
  category: BudgetCategory;
  concept: string;
  quantity: number;
  unitPrice: number;
  taxRate: number; // e.g. 21
  notes: string;
  linkedMaterialId?: string;
}

// --- SCHEDULE / PLANNING ---
export type SchedulePhase =
  | 'Montaje'
  | 'Pruebas de sonido'
  | 'Apertura'
  | 'Actuación'
  | 'Desmontaje'
  | 'Otro';

export type TaskStatus = 'Pendiente' | 'En curso' | 'Completado' | 'Incidencia';

export interface ScheduleEvent {
  id: string;
  date: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  phase: SchedulePhase;
  title: string;
  responsible: string;
  crew: string;
  status: TaskStatus;
  incidents: string;
  notes: string;
}

// --- PERSONAL LIBRARY ---
export type LibraryCategory =
  | 'Micrófonos'
  | 'Altavoces'
  | 'Monitores'
  | 'Mesas de mezclas'
  | 'Equipos'
  | 'Conectores'
  | 'Bloques personalizados'
  | 'Formas'
  | 'Stage Plots'
  | 'Plantillas'
  | 'Inputs'
  | 'Riders'
  | string;

export interface DiagramBlockLibraryPayload {
  payloadKind: 'diagram-block-v1';
  nodeData: DiagramNodeData;
}

export interface LibraryItem {
  id: string;
  category: LibraryCategory;
  name: string;
  model?: string;
  symbol?: string;
  widthMeters?: number;
  heightMeters?: number;
  color?: string;
  connectorType?: ConnectorType;
  ports?: PortDef[];
  notes?: string;
  payload?: unknown;
  createdAt: number;
}

// --- FULL PROJECT ---
export interface StageFlowProject {
  id: string;
  schemaVersion?: number;
  templateId?: string;
  createdAt: number;
  updatedAt: number;
  archived: boolean;
  metadata: ProjectMetadata;
  systemSpecs: SystemSpecs;
  stagePlot: StagePlotData;
  diagrams: DiagramDocument[];
  activeDiagramId: string;
  inputList: InputChannelRow[];
  inputListCustomColumns: string[];
  inputListTemplates: InputListTemplate[];
  technicalRider: TechnicalRiderData;
  hospitalityRider: HospitalityRiderData;
  inventory: MaterialItem[];
  budget: BudgetItem[];
  schedule: ScheduleEvent[];
}

export interface ProjectRevision {
  id: string;
  projectId: string;
  savedAt: number;
  summary: string;
  snapshot: StageFlowProject;
}

export interface AppSettings {
  id: 'global';
  theme: ThemeMode;
  uiLanguage: UILanguage;
  defaultExportLanguage: ExportLanguage;
  autosaveEnabled: boolean;
  lastActiveProjectId?: string;
  lastSavedAt?: number;
}
