import type {
  DiagramDocument,
  HospitalityRiderData,
  LibraryItem,
  RiderSection,
  StageFlowProject,
  StagePlotData,
  SystemSpecs,
} from '../types/stageflow';

export interface ProjectTemplateDescriptor {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  componentCount: number | string;
  build: () => StageFlowProject;
}

export function createUid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultRiderSections(): RiderSection[] {
  return [
    { id: 'sec-1', key: 'cover', title: '1. Portada', content: '' },
    { id: 'sec-2', key: 'general', title: '2. Información general', content: '' },
    { id: 'sec-3', key: 'system', title: '3. Características generales del sistema', content: '' },
    { id: 'sec-4', key: 'pa', title: '4. PA (Sistema de sonorización principal)', content: '' },
    { id: 'sec-5', key: 'foh', title: '5. Control FOH', content: '' },
    { id: 'sec-6', key: 'monitoring', title: '6. Monitorización', content: '' },
    { id: 'sec-7', key: 'stage', title: '7. Escenario', content: '', includeStagePlot: true },
    { id: 'sec-8', key: 'mics', title: '8. Microfonía', content: '', includeInputList: true },
    { id: 'sec-9', key: 'backline', title: '9. Backline', content: '' },
    { id: 'sec-10', key: 'cabling', title: '10. Cableado y señal', content: '', includeDiagram: true },
    { id: 'sec-11', key: 'power', title: '11. Electricidad', content: '' },
    { id: 'sec-12', key: 'crew', title: '12. Personal técnico', content: '' },
    { id: 'sec-13', key: 'special', title: '13. Necesidades especiales', content: '' },
    { id: 'sec-14', key: 'observations', title: '14. Observaciones', content: '' },
  ];
}

export function createEmptyHospitality(): HospitalityRiderData {
  return {
    dressingRoomsCount: 1,
    dressingRoomSpecs: '',
    furnitureAndMirrors: '',
    powerAndLighting: '',
    cateringAndMeals: '',
    beveragesWaterCoffee: '',
    dietaryAndAllergies: '',
    hospitalitySchedules: '',
    transportAndParking: '',
    accommodation: '',
    accessibility: '',
    specialNotes: '',
    items: [],
  };
}

export function createBlankStagePlot(width = 8, depth = 6): StagePlotData {
  return {
    stageWidthMeters: width,
    stageDepthMeters: depth,
    gridStepMeters: 0.5,
    snapToGrid: true,
    showGrid: true,
    showRuler: true,
    audienceSide: 'bottom',
    stageOrientationLabel: 'PÚBLICO',
    layers: [
      { id: 'layer-infra', name: 'Infraestructura', visible: true, locked: false },
      { id: 'layer-equip', name: 'Equipos e Instrumentos', visible: true, locked: false },
      { id: 'layer-notes', name: 'Anotaciones', visible: true, locked: false },
    ],
    shapes: [],
    connections: [],
  };
}

export function createBlankDiagram(): DiagramDocument {
  return {
    id: createUid('diag'),
    name: 'Diagrama principal de señal',
    nodes: [],
    edges: [],
  };
}

export function createEmptyProject(params: {
  templateId: string;
  showName: string;
  artistOrBand?: string;
  venue?: string;
  componentCount?: number | string;
  description?: string;
  stageWidth?: number;
  stageDepth?: number;
}): StageFlowProject {
  const now = Date.now();
  const diagram = createBlankDiagram();
  const systemSpecs: SystemSpecs = {
    paSystem: '',
    fohConsole: '',
    monitorConsole: '',
    monitoringSystem: '',
    stageboxes: '',
    powerSupply: '',
    commsAndNetwork: '',
    generalNotes: '',
  };

  return {
    id: createUid('proj'),
    templateId: params.templateId,
    createdAt: now,
    updatedAt: now,
    archived: false,
    metadata: {
      showName: params.showName,
      artistOrBand: params.artistOrBand ?? '',
      organizerCompany: '',
      soundCompany: '',
      venue: params.venue ?? '',
      location: '',
      date: '',
      productionManager: '',
      technicalManager: '',
      contacts: '',
      componentCount: params.componentCount ?? '',
      description: params.description ?? '',
      observations: '',
    },
    systemSpecs,
    stagePlot: createBlankStagePlot(params.stageWidth ?? 8, params.stageDepth ?? 6),
    diagrams: [diagram],
    activeDiagramId: diagram.id,
    inputList: [],
    inputListCustomColumns: [],
    inputListTemplates: [],
    technicalRider: {
      subtitle: 'Documento técnico de producción',
      accentColor: '#f59e0b',
      headerText: params.showName,
      footerText: 'StageFlow Studio — Producción Técnica',
      showPageNumbers: true,
      sections: createDefaultRiderSections(),
    },
    hospitalityRider: createEmptyHospitality(),
    inventory: [],
    budget: [],
    schedule: [],
  };
}

export function buildActivitat1Project(): StageFlowProject {
  const base = createEmptyProject({
    templateId: 'activitat-1',
    showName: 'Rider de so - Activitat 1',
    artistOrBand: 'Grupo de 5 componentes (ejemplo editable)',
    venue: 'Polideportivo municipal pequeño',
    componentCount: '5 (4 definidos + 5.º pendiente de definir)',
    description:
      'Plantilla académica editable para la actividad 1: actuación de 5 componentes (guitarra, bajo, teclado, batería y 5.º componente pendiente de definir) en un pequeño polideportivo.',
    stageWidth: 8,
    stageDepth: 6,
  });

  base.systemSpecs = {
    paSystem: '[Ejemplo editable — pendiente de definir según cobertura del polideportivo y empresa de sonorización]',
    fohConsole: '[Ejemplo editable — mesa digital con canales suficientes para la Input List + retornos]',
    monitorConsole: '[Ejemplo editable — mezcla desde FOH o consola de monitores según disponibilidad]',
    monitoringSystem: '[Ejemplo editable — cuñas de suelo / envíos auxiliares por definir]',
    stageboxes: '[Ejemplo editable — Stagebox digital o manguera analógica en escenario]',
    powerSupply: '[Ejemplo editable — tomas con toma de tierra independientes para sonido y backline]',
    commsAndNetwork: '[Ejemplo editable — por definir]',
    generalNotes:
      'Todos los apartados de esta plantilla son ejemplos editables. Sustituye cada campo con los requisitos reales acordados con la empresa de sonorización.',
  };

  base.stagePlot.shapes = [
    {
      id: 'act1-riser',
      kind: 'rect',
      name: 'TARIMA BATERÍA (2x2m)',
      category: 'Infraestructura',
      symbol: 'riser',
      x: 3.0,
      y: 0.6,
      width: 2.0,
      height: 1.8,
      rotation: 0,
      fill: '#232830',
      stroke: '#64748b',
      strokeWidth: 1.5,
      opacity: 0.9,
      fontSize: 11,
      textColor: '#cbd5e1',
      locked: false,
      layerId: 'layer-infra',
    },
    {
      id: 'act1-drums',
      kind: 'equipment',
      name: 'Batería',
      category: 'Instrumentos',
      symbol: 'drums',
      x: 3.3,
      y: 0.85,
      width: 1.4,
      height: 1.2,
      rotation: 0,
      fill: '#2b313b',
      stroke: '#f59e0b',
      strokeWidth: 1.8,
      opacity: 1,
      fontSize: 12,
      textColor: '#f8fafc',
      locked: false,
      layerId: 'layer-equip',
      linkedChannelIds: ['act1-ch1', 'act1-ch2', 'act1-ch3', 'act1-ch4', 'act1-ch5', 'act1-ch6'],
    },
    {
      id: 'act1-bass',
      kind: 'equipment',
      name: 'Amplificador Bajo',
      category: 'Instrumentos',
      symbol: 'bass',
      x: 5.7,
      y: 1.2,
      width: 1.1,
      height: 0.8,
      rotation: 0,
      fill: '#1e293b',
      stroke: '#14b8a6',
      strokeWidth: 1.8,
      opacity: 1,
      fontSize: 11,
      textColor: '#f8fafc',
      locked: false,
      layerId: 'layer-equip',
      linkedChannelIds: ['act1-ch7'],
    },
    {
      id: 'act1-gtr',
      kind: 'equipment',
      name: 'Amplificador Guitarra',
      category: 'Instrumentos',
      symbol: 'guitar',
      x: 1.2,
      y: 1.3,
      width: 1.1,
      height: 0.8,
      rotation: 0,
      fill: '#1e293b',
      stroke: '#f59e0b',
      strokeWidth: 1.8,
      opacity: 1,
      fontSize: 11,
      textColor: '#f8fafc',
      locked: false,
      layerId: 'layer-equip',
      linkedChannelIds: ['act1-ch8'],
    },
    {
      id: 'act1-keys',
      kind: 'equipment',
      name: 'Teclado (Estéreo)',
      category: 'Instrumentos',
      symbol: 'keys',
      x: 5.5,
      y: 3.2,
      width: 1.4,
      height: 0.65,
      rotation: 0,
      fill: '#1e293b',
      stroke: '#14b8a6',
      strokeWidth: 1.8,
      opacity: 1,
      fontSize: 11,
      textColor: '#f8fafc',
      locked: false,
      layerId: 'layer-equip',
      linkedChannelIds: ['act1-ch9', 'act1-ch10'],
    },
    {
      id: 'act1-comp5',
      kind: 'block',
      name: '5.º COMPONENTE (Pendiente de definir)',
      category: 'Instrumentos',
      symbol: 'mic',
      x: 3.2,
      y: 3.6,
      width: 1.6,
      height: 0.85,
      rotation: 0,
      fill: '#2a2217',
      stroke: '#f59e0b',
      strokeWidth: 1.5,
      opacity: 0.95,
      fontSize: 11,
      textColor: '#fde68a',
      locked: false,
      layerId: 'layer-equip',
      linkedChannelIds: ['act1-ch11'],
    },
    {
      id: 'act1-sb1',
      kind: 'block',
      name: 'STAGEBOX 01',
      category: 'Audio',
      symbol: 'stagebox',
      x: 0.4,
      y: 0.5,
      width: 1.0,
      height: 0.6,
      rotation: 0,
      fill: '#182424',
      stroke: '#14b8a6',
      strokeWidth: 1.8,
      opacity: 1,
      fontSize: 11,
      textColor: '#99f6e4',
      locked: false,
      layerId: 'layer-equip',
    },
    {
      id: 'act1-mon1',
      kind: 'equipment',
      name: 'MONITOR 01',
      category: 'Audio',
      symbol: 'wedge',
      x: 1.4,
      y: 4.7,
      width: 0.7,
      height: 0.45,
      rotation: 0,
      fill: '#20242b',
      stroke: '#94a3b8',
      strokeWidth: 1.5,
      opacity: 1,
      fontSize: 10,
      textColor: '#e2e8f0',
      locked: false,
      layerId: 'layer-equip',
    },
    {
      id: 'act1-mon2',
      kind: 'equipment',
      name: 'MONITOR 02',
      category: 'Audio',
      symbol: 'wedge',
      x: 3.65,
      y: 4.7,
      width: 0.7,
      height: 0.45,
      rotation: 0,
      fill: '#20242b',
      stroke: '#94a3b8',
      strokeWidth: 1.5,
      opacity: 1,
      fontSize: 10,
      textColor: '#e2e8f0',
      locked: false,
      layerId: 'layer-equip',
    },
    {
      id: 'act1-mon3',
      kind: 'equipment',
      name: 'MONITOR 03',
      category: 'Audio',
      symbol: 'wedge',
      x: 5.9,
      y: 4.7,
      width: 0.7,
      height: 0.45,
      rotation: 0,
      fill: '#20242b',
      stroke: '#94a3b8',
      strokeWidth: 1.5,
      opacity: 1,
      fontSize: 10,
      textColor: '#e2e8f0',
      locked: false,
      layerId: 'layer-equip',
    },
    {
      id: 'act1-pwr',
      kind: 'block',
      name: 'DISTRIBUIDOR ELÉCTRICO',
      category: 'Infraestructura',
      symbol: 'power',
      x: 6.5,
      y: 0.5,
      width: 1.1,
      height: 0.55,
      rotation: 0,
      fill: '#2c1e1e',
      stroke: '#ef4444',
      strokeWidth: 1.5,
      opacity: 1,
      fontSize: 10,
      textColor: '#fecaca',
      locked: false,
      layerId: 'layer-infra',
    },
  ];

  base.stagePlot.connections = [
    {
      id: 'act1-conn-1',
      fromShapeId: 'act1-drums',
      toShapeId: 'act1-sb1',
      fromAnchor: 'left',
      toAnchor: 'right',
      cableType: 'XLR',
      label: 'Submanguera CH 1-6',
      color: '#f59e0b',
      isArrow: true,
    },
    {
      id: 'act1-conn-2',
      fromShapeId: 'act1-gtr',
      toShapeId: 'act1-sb1',
      fromAnchor: 'left',
      toAnchor: 'bottom',
      cableType: 'XLR',
      label: 'CH 8',
      color: '#14b8a6',
      isArrow: true,
    },
  ];

  base.inputList = [
    { id: 'act1-ch1', ch: '1', instrument: 'Bombo (Ejemplo editable)', musician: 'Batería', micBrand: '', model: 'Micrófono Bombo (por definir)', micType: 'Dinámico', di: 'No', stand: 'Pie corto', connection: 'SB1-01', phantom48v: false, stagePosition: 'Fondo centro', monitor: 'M4 (ejemplo)', notes: 'Ejemplo editable', linkedStageShapeId: 'act1-drums' },
    { id: 'act1-ch2', ch: '2', instrument: 'Caja (Ejemplo editable)', musician: 'Batería', micBrand: '', model: 'Micrófono Caja (por definir)', micType: 'Dinámico', di: 'No', stand: 'Pie corto / Pinza', connection: 'SB1-02', phantom48v: false, stagePosition: 'Fondo centro', monitor: 'M4 (ejemplo)', notes: 'Ejemplo editable', linkedStageShapeId: 'act1-drums' },
    { id: 'act1-ch3', ch: '3', instrument: 'Hi-Hat (Ejemplo editable)', musician: 'Batería', micBrand: '', model: 'Condensador lápiz (por definir)', micType: 'Condensador', di: 'No', stand: 'Jirafa', connection: 'SB1-03', phantom48v: true, stagePosition: 'Fondo centro', monitor: 'M4 (ejemplo)', notes: 'Ejemplo editable', linkedStageShapeId: 'act1-drums' },
    { id: 'act1-ch4', ch: '4', instrument: 'Tom 1 / Rack (Ejemplo)', musician: 'Batería', micBrand: '', model: 'Por definir', micType: 'Dinámico', di: 'No', stand: 'Pinza', connection: 'SB1-04', phantom48v: false, stagePosition: 'Fondo centro', monitor: 'M4 (ejemplo)', notes: 'Ejemplo editable', linkedStageShapeId: 'act1-drums' },
    { id: 'act1-ch5', ch: '5', instrument: 'Tom Base (Ejemplo)', musician: 'Batería', micBrand: '', model: 'Por definir', micType: 'Dinámico', di: 'No', stand: 'Pinza', connection: 'SB1-05', phantom48v: false, stagePosition: 'Fondo centro', monitor: 'M4 (ejemplo)', notes: 'Ejemplo editable', linkedStageShapeId: 'act1-drums' },
    { id: 'act1-ch6', ch: '6', instrument: 'Overheads L/R (Ejemplo)', musician: 'Batería', micBrand: '', model: 'Condensador (por definir)', micType: 'Condensador', di: 'No', stand: 'Jirafa alta', connection: 'SB1-06', phantom48v: true, stagePosition: 'Fondo centro', monitor: '-', notes: 'Ajustar a 1 o 2 canales según necesidad', linkedStageShapeId: 'act1-drums' },
    { id: 'act1-ch7', ch: '7', instrument: 'Bajo eléctrico (Ejemplo)', musician: 'Bajista', micBrand: '', model: 'Salida DI / Micro ampli', micType: 'DI', di: 'DI Activa/Pasiva', stand: 'No', connection: 'SB1-07', phantom48v: true, stagePosition: 'Fondo derecha', monitor: 'M3 (ejemplo)', notes: 'Ejemplo editable', linkedStageShapeId: 'act1-bass' },
    { id: 'act1-ch8', ch: '8', instrument: 'Guitarra eléctrica (Ejemplo)', musician: 'Guitarrista', micBrand: '', model: 'Micrófono ampli (por definir)', micType: 'Dinámico', di: 'No', stand: 'Pie corto', connection: 'SB1-08', phantom48v: false, stagePosition: 'Fondo izquierda', monitor: 'M1 (ejemplo)', notes: 'Ejemplo editable', linkedStageShapeId: 'act1-gtr' },
    { id: 'act1-ch9', ch: '9', instrument: 'Teclado L (Ejemplo)', musician: 'Teclista', micBrand: '', model: 'Línea estéreo L', micType: 'Línea', di: 'DI Estéreo', stand: 'No', connection: 'SB1-09', phantom48v: true, stagePosition: 'Centro derecha', monitor: 'M3 (ejemplo)', notes: 'Ejemplo editable', linkedStageShapeId: 'act1-keys' },
    { id: 'act1-ch10', ch: '10', instrument: 'Teclado R (Ejemplo)', musician: 'Teclista', micBrand: '', model: 'Línea estéreo R', micType: 'Línea', di: 'DI Estéreo', stand: 'No', connection: 'SB1-10', phantom48v: true, stagePosition: 'Centro derecha', monitor: 'M3 (ejemplo)', notes: 'Ejemplo editable', linkedStageShapeId: 'act1-keys' },
    { id: 'act1-ch11', ch: '11', instrument: '5.º Componente (Pendiente de definir)', musician: 'Por definir', micBrand: '', model: 'Por definir', micType: '', di: '', stand: '', connection: 'SB1-11', phantom48v: false, stagePosition: 'Centro frente', monitor: 'M2 (ejemplo)', notes: 'Función del 5.º componente pendiente de confirmar', linkedStageShapeId: 'act1-comp5' },
  ];

  base.diagrams = [
    {
      id: 'act1-diag-1',
      name: 'Esquema general de señal (Ejemplo editable)',
      nodes: [
        {
          id: 'node-sb1',
          position: { x: 40, y: 120 },
          data: {
            label: 'STAGEBOX 01',
            kind: 'stagebox',
            description: 'Caja de escenario digital / analógica',
            width: 220,
            height: 170,
            color: '#182424',
            borderColor: '#14b8a6',
            ports: [
              { id: 'sb1-in1', name: 'INPUT 01-16', direction: 'in', connectorType: 'XLR', signalType: 'audio-mic' },
              { id: 'sb1-out1', name: 'OUTPUT 01-04 (MON)', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
              { id: 'sb1-aes', name: 'DIGITAL OUT', direction: 'out', connectorType: 'AES50', signalType: 'digital-audio' },
            ],
          },
        },
        {
          id: 'node-foh',
          position: { x: 460, y: 110 },
          data: {
            label: 'MESA FOH (Ejemplo)',
            kind: 'console',
            description: 'Control principal de mezcla',
            width: 230,
            height: 185,
            color: '#25211a',
            borderColor: '#f59e0b',
            ports: [
              { id: 'foh-aes', name: 'DIGITAL IN', direction: 'in', connectorType: 'AES50', signalType: 'digital-audio' },
              { id: 'foh-lr', name: 'MAIN L/R', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
              { id: 'foh-aux', name: 'AUX 01-04', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
            ],
          },
        },
        {
          id: 'node-pa',
          position: { x: 880, y: 120 },
          data: {
            label: 'SISTEMA PA (Por definir)',
            kind: 'pa',
            description: 'Amplificación y recintos principales',
            width: 210,
            height: 140,
            color: '#1e222a',
            borderColor: '#64748b',
            ports: [
              { id: 'pa-in', name: 'MAIN L/R IN', direction: 'in', connectorType: 'XLR', signalType: 'audio-line' },
            ],
          },
        },
      ],
      edges: [
        {
          id: 'edge-sb-foh',
          source: 'node-sb1',
          target: 'node-foh',
          sourceHandle: 'sb1-aes',
          targetHandle: 'foh-aes',
          data: {
            sourcePortId: 'sb1-aes',
            targetPortId: 'foh-aes',
            signalType: 'digital-audio',
            cableType: 'AES50',
            channel: '1-16',
            lengthMeters: 30,
            color: '#14b8a6',
            direction: 'bi',
            label: 'Manguera digital 30m',
            notes: 'Ejemplo editable',
          },
        },
        {
          id: 'edge-foh-pa',
          source: 'node-foh',
          target: 'node-pa',
          sourceHandle: 'foh-lr',
          targetHandle: 'pa-in',
          data: {
            sourcePortId: 'foh-lr',
            targetPortId: 'pa-in',
            signalType: 'audio-line',
            cableType: 'XLR',
            channel: 'L/R',
            lengthMeters: 15,
            color: '#f59e0b',
            direction: 'uni',
            label: 'Envío Main L/R',
            notes: 'Ejemplo editable',
          },
        },
      ],
    },
  ];
  base.activeDiagramId = base.diagrams[0].id;

  base.technicalRider.sections = createDefaultRiderSections().map((s) => {
    if (s.key === 'general') {
      return {
        ...s,
        content:
          'Actividad 1: Preparación de Rider de Sonido para grupo de 5 componentes (guitarra, bajo, teclado, batería y 5.º componente pendiente de definir) en un pequeño polideportivo. Todos los datos marcados como ejemplo son editables.',
      };
    }
    if (s.key === 'system') {
      return {
        ...s,
        content:
          'Sistema de sonorización a confirmar con la empresa proveedora según dimensiones reales del polideportivo y tiempos de reverberación del recinto.',
      };
    }
    return s;
  });

  return base;
}

export const PROJECT_TEMPLATES: ProjectTemplateDescriptor[] = [
  {
    id: 'activitat-1',
    name: 'Rider de so - Activitat 1',
    subtitle: '5 componentes en polideportivo pequeño (guitarra, bajo, teclado, batería + 5.º por definir)',
    category: 'Académico',
    componentCount: 5,
    build: buildActivitat1Project,
  },
  {
    id: 'banda-musical',
    name: 'Banda musical',
    subtitle: 'Plantilla limpia para banda de directo',
    category: 'Música',
    componentCount: '',
    build: () => createEmptyProject({ templateId: 'banda-musical', showName: 'Nueva Banda Musical', stageWidth: 10, stageDepth: 7 }),
  },
  {
    id: 'grupo-cinco',
    name: 'Grupo de cinco componentes',
    subtitle: 'Escenario estándar 8×6m vacío para 5 músicos',
    category: 'Música',
    componentCount: 5,
    build: () => createEmptyProject({ templateId: 'grupo-cinco', showName: 'Grupo 5 Componentes', componentCount: 5, stageWidth: 8, stageDepth: 6 }),
  },
  {
    id: 'solista',
    name: 'Solista',
    subtitle: 'Formato íntimo 5×4m vacío',
    category: 'Música',
    componentCount: 1,
    build: () => createEmptyProject({ templateId: 'solista', showName: 'Nuevo Proyecto Solista', componentCount: 1, stageWidth: 5, stageDepth: 4 }),
  },
  {
    id: 'dj',
    name: 'DJ',
    subtitle: 'Cabina, monitores booth y control FOH',
    category: 'Electrónica',
    componentCount: 1,
    build: () => createEmptyProject({ templateId: 'dj', showName: 'Nuevo Set DJ', componentCount: 1, stageWidth: 6, stageDepth: 4 }),
  },
  {
    id: 'duo',
    name: 'Dúo',
    subtitle: 'Escenario compacto 6×4m vacío',
    category: 'Música',
    componentCount: 2,
    build: () => createEmptyProject({ templateId: 'duo', showName: 'Nuevo Dúo', componentCount: 2, stageWidth: 6, stageDepth: 4 }),
  },
  {
    id: 'trio',
    name: 'Trío',
    subtitle: 'Escenario 7×5m vacío',
    category: 'Música',
    componentCount: 3,
    build: () => createEmptyProject({ templateId: 'trio', showName: 'Nuevo Trío', componentCount: 3, stageWidth: 7, stageDepth: 5 }),
  },
  {
    id: 'teatro',
    name: 'Teatro',
    subtitle: 'Caja escénica 12×9m para producción teatral',
    category: 'Escénicas',
    componentCount: '',
    build: () => createEmptyProject({ templateId: 'teatro', showName: 'Nueva Producción Teatral', stageWidth: 12, stageDepth: 9 }),
  },
  {
    id: 'festival',
    name: 'Festival',
    subtitle: 'Escenario principal 16×12m y cambio rápido',
    category: 'Gran formato',
    componentCount: '',
    build: () => createEmptyProject({ templateId: 'festival', showName: 'Nuevo Festival', stageWidth: 16, stageDepth: 12 }),
  },
  {
    id: 'audiovisual',
    name: 'Evento audiovisual',
    subtitle: 'Congreso, streaming y sonorización corporativa',
    category: 'Audiovisual',
    componentCount: '',
    build: () => createEmptyProject({ templateId: 'audiovisual', showName: 'Nuevo Evento Audiovisual', stageWidth: 10, stageDepth: 6 }),
  },
];

export const STARTER_LIBRARY_ITEMS: Omit<LibraryItem, 'createdAt'>[] = [
  // Instrumentos
  { id: 'lib-drums', category: 'Equipos', name: 'Batería', symbol: 'drums', widthMeters: 1.5, heightMeters: 1.3, color: '#f59e0b', notes: 'Kit acústico estándar' },
  { id: 'lib-guitar', category: 'Equipos', name: 'Amplificador Guitarra', symbol: 'guitar', widthMeters: 0.9, heightMeters: 0.6, color: '#f59e0b' },
  { id: 'lib-bass', category: 'Equipos', name: 'Amplificador Bajo', symbol: 'bass', widthMeters: 1.0, heightMeters: 0.7, color: '#14b8a6' },
  { id: 'lib-keys', category: 'Equipos', name: 'Teclado', symbol: 'keys', widthMeters: 1.4, heightMeters: 0.6, color: '#14b8a6' },
  { id: 'lib-piano', category: 'Equipos', name: 'Piano', symbol: 'piano', widthMeters: 1.8, heightMeters: 1.5, color: '#94a3b8' },
  { id: 'lib-sax', category: 'Equipos', name: 'Saxofón', symbol: 'sax', widthMeters: 0.7, heightMeters: 0.7, color: '#eab308' },
  { id: 'lib-trumpet', category: 'Equipos', name: 'Trompeta', symbol: 'trumpet', widthMeters: 0.7, heightMeters: 0.7, color: '#eab308' },
  { id: 'lib-violin', category: 'Equipos', name: 'Violín', symbol: 'violin', widthMeters: 0.7, heightMeters: 0.7, color: '#d97706' },
  { id: 'lib-perc', category: 'Equipos', name: 'Percusión', symbol: 'percussion', widthMeters: 1.4, heightMeters: 1.1, color: '#f59e0b' },
  // Audio
  { id: 'lib-mic', category: 'Micrófonos', name: 'Micrófono Vocal', symbol: 'mic', widthMeters: 0.45, heightMeters: 0.45, color: '#e5e7eb' },
  { id: 'lib-wedge', category: 'Monitores', name: 'Monitor de suelo (Cuña)', symbol: 'wedge', widthMeters: 0.7, heightMeters: 0.45, color: '#94a3b8' },
  { id: 'lib-sidefill', category: 'Monitores', name: 'Sidefill', symbol: 'sidefill', widthMeters: 0.9, heightMeters: 0.7, color: '#64748b' },
  { id: 'lib-pa', category: 'Altavoces', name: 'Altavoz PA', symbol: 'pa', widthMeters: 0.9, heightMeters: 0.7, color: '#38bdf8' },
  { id: 'lib-sub', category: 'Altavoces', name: 'Subgrave', symbol: 'sub', widthMeters: 1.0, heightMeters: 0.8, color: '#0284c7' },
  { id: 'lib-amp', category: 'Equipos', name: 'Amplificador / Rack Etapas', symbol: 'amp', widthMeters: 0.8, heightMeters: 0.6, color: '#64748b' },
  { id: 'lib-console', category: 'Mesas de mezclas', name: 'Mesa de mezclas', symbol: 'console', widthMeters: 1.4, heightMeters: 0.8, color: '#f59e0b' },
  { id: 'lib-stagebox', category: 'Bloques personalizados', name: 'Stagebox', symbol: 'stagebox', widthMeters: 0.9, heightMeters: 0.55, color: '#14b8a6' },
  { id: 'lib-di', category: 'Equipos', name: 'Caja DI', symbol: 'di', widthMeters: 0.4, heightMeters: 0.35, color: '#14b8a6' },
  { id: 'lib-rack', category: 'Bloques personalizados', name: 'Rack Procesadores', symbol: 'rack', widthMeters: 0.8, heightMeters: 0.6, color: '#8b5cf6' },
  // Infraestructura
  { id: 'lib-riser', category: 'Formas', name: 'Tarima / Riser 2×2m', symbol: 'riser', widthMeters: 2.0, heightMeters: 2.0, color: '#475569' },
  { id: 'lib-power', category: 'Equipos', name: 'Distribuidor Eléctrico', symbol: 'power', widthMeters: 0.9, heightMeters: 0.5, color: '#ef4444' },
  { id: 'lib-outlet', category: 'Conectores', name: 'Toma Schuko 230V', symbol: 'outlet', widthMeters: 0.4, heightMeters: 0.4, color: '#ef4444' },
  { id: 'lib-dressing', category: 'Formas', name: 'Zona Camerinos / Técnica', symbol: 'zone', widthMeters: 2.0, heightMeters: 1.4, color: '#64748b' },
];
