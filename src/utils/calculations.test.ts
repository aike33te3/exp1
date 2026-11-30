import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMaterialPending,
  calculateBudgetTotals,
  formatEuroES,
  detectInputListIssues,
  checkPortCompatibility,
  calculateAutoMaterialNeeds,
  validateProjectBundle,
  nextAvailableChannel,
} from './calculations';
import type { PortDef, StageFlowProject } from '../types/stageflow';

test('calculateMaterialPending computes missing quantities without negatives', () => {
  assert.equal(calculateMaterialPending(10, 4), 6);
  assert.equal(calculateMaterialPending(4, 10), 0);
  assert.equal(calculateMaterialPending(0, 0), 0);
});

test('calculateBudgetTotals computes subtotal, IVA, grand total and category breakdown', () => {
  const totals = calculateBudgetTotals([
    { id: '1', category: 'Alquiler', concept: 'Mesa FOH', quantity: 1, unitPrice: 350, taxRate: 21, notes: '' },
    { id: '2', category: 'Personal', concept: 'Técnico FOH', quantity: 2, unitPrice: 200, taxRate: 21, notes: '' },
  ]);
  assert.equal(totals.subtotal, 750);
  assert.equal(totals.totalTax, 157.5);
  assert.equal(totals.grandTotal, 907.5);
  assert.equal(totals.byCategory['Alquiler'].total, 423.5);
  assert.equal(totals.byCategory['Personal'].total, 484);
});

test('formatEuroES uses Spanish euro formatting', () => {
  const formatted = formatEuroES(1234.5);
  assert.ok(formatted.includes('1234,50') || formatted.includes('1.234,50'));
  assert.ok(formatted.includes('€'));
});

test('detectInputListIssues catches duplicate channels and incomplete entries', () => {
  const report = detectInputListIssues([
    {
      id: 'r1', ch: '1', instrument: 'Bombo', musician: 'Ana', micBrand: 'Shure', model: 'Beta 52A',
      micType: 'Dinámico', di: '', stand: 'Corto', connection: 'XLR 1', phantom48v: false,
      stagePosition: 'Centro', monitor: 'M4', notes: '',
    },
    {
      id: 'r2', ch: '1', instrument: '', musician: '', micBrand: '', model: '',
      micType: '', di: '', stand: '', connection: '', phantom48v: false,
      stagePosition: '', monitor: '', notes: '',
    },
  ]);
  assert.deepEqual(report.duplicateChannels, ['1']);
  assert.equal(report.duplicateCount, 1);
  assert.equal(report.incompleteCount, 1);
  assert.ok(report.rowWarnings['r1'].some((w) => w.includes('duplicado')));
  assert.ok(report.rowWarnings['r2'].some((w) => w.includes('Falta instrumento')));
});

test('checkPortCompatibility detects compatible, adapter-required, and incompatible connections', () => {
  const xlrOut: PortDef = { id: 'p1', name: 'OUT 1', direction: 'out', connectorType: 'XLR', signalType: 'audio-mic' };
  const xlrIn: PortDef = { id: 'p2', name: 'IN 1', direction: 'in', connectorType: 'XLR', signalType: 'audio-mic' };
  const trsIn: PortDef = { id: 'p2b', name: 'TRS IN', direction: 'in', connectorType: 'TRS', signalType: 'audio-line' };
  const powerOut: PortDef = { id: 'p3', name: '230V', direction: 'out', connectorType: 'Alimentación eléctrica', signalType: 'power' };
  const speakonOut: PortDef = { id: 'p4', name: 'SPK', direction: 'out', connectorType: 'Speakon', signalType: 'audio-speaker' };
  const danteBidir: PortDef = { id: 'p5', name: 'Dante Pri', direction: 'bidir', connectorType: 'Dante', signalType: 'digital-audio' };
  const ethBidir: PortDef = { id: 'p6', name: 'Switch 1', direction: 'bidir', connectorType: 'Ethernet', signalType: 'network' };
  const fiberBidir: PortDef = { id: 'p7', name: 'SFP', direction: 'bidir', connectorType: 'Fibra óptica', signalType: 'network' };
  const midiOut: PortDef = { id: 'p8', name: 'MIDI Out', direction: 'out', connectorType: 'MIDI', signalType: 'control' };
  const usbIn: PortDef = { id: 'p9', name: 'USB In', direction: 'in', connectorType: 'USB', signalType: 'control' };
  const aes50Bidir: PortDef = { id: 'p10', name: 'AES50 A', direction: 'bidir', connectorType: 'AES50', signalType: 'digital-audio' };

  const okRes = checkPortCompatibility(xlrOut, xlrIn);
  assert.equal(okRes.severity, 'ok');
  assert.equal(okRes.status, 'compatible');

  const dirErr = checkPortCompatibility(xlrIn, xlrIn);
  assert.equal(dirErr.severity, 'error');
  assert.equal(dirErr.status, 'incompatible');

  assert.equal(checkPortCompatibility(powerOut, xlrIn).status, 'incompatible');
  assert.equal(checkPortCompatibility(speakonOut, xlrIn).status, 'incompatible');
  assert.equal(checkPortCompatibility(danteBidir, ethBidir).status, 'compatible');

  const xlrTrs = checkPortCompatibility(xlrOut, trsIn);
  assert.equal(xlrTrs.status, 'adapter');
  assert.equal(xlrTrs.severity, 'warning');

  const midiUsb = checkPortCompatibility(midiOut, usbIn);
  assert.equal(midiUsb.status, 'adapter');

  const danteFiber = checkPortCompatibility(danteBidir, fiberBidir);
  assert.equal(danteFiber.status, 'adapter');

  const aesDante = checkPortCompatibility(aes50Bidir, danteBidir);
  assert.equal(aesDante.status, 'incompatible');
  assert.equal(aesDante.severity, 'error');
});

test('calculateAutoMaterialNeeds aggregates microphones, DIs, stands, monitors, and cables', () => {
  const mockProject = {
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    archived: false,
    metadata: {
      showName: 'Test', artistOrBand: '', organizerCompany: '', soundCompany: '', venue: '', location: '',
      date: '', productionManager: '', technicalManager: '', contacts: '', componentCount: 5, description: '', observations: '',
    },
    systemSpecs: { paSystem: '', fohConsole: '', monitorConsole: '', monitoringSystem: '', stageboxes: '', powerSupply: '', commsAndNetwork: '', generalNotes: '' },
    stagePlot: {
      stageWidthMeters: 8, stageDepthMeters: 6, gridStepMeters: 0.5, snapToGrid: true, showGrid: true, showRuler: true,
      audienceSide: 'bottom', stageOrientationLabel: 'PÚBLICO', layers: [],
      shapes: [
        { id: 's1', kind: 'equipment', symbol: 'wedge', name: 'Monitor 01', x: 1, y: 1, width: 0.6, height: 0.4, rotation: 0, fill: '#111', stroke: '#fff', strokeWidth: 1, opacity: 1, fontSize: 12, textColor: '#fff', locked: false, layerId: 'l1' },
      ],
      connections: [],
    },
    diagrams: [
      {
        id: 'd1', name: 'Audio', nodes: [],
        edges: [{ id: 'e1', source: 'a', target: 'b', data: { sourcePortId: 'p1', targetPortId: 'p2', signalType: 'audio-mic', cableType: 'XLR', channel: '1', lengthMeters: 10, color: '#fff', direction: 'uni', label: '', notes: '' } }],
      },
    ],
    activeDiagramId: 'd1',
    inputList: [
      { id: 'i1', ch: '1', instrument: 'Voz', musician: 'A', micBrand: 'Shure', model: 'SM58', micType: 'Dinámico', di: 'No', stand: 'Jirafa', connection: 'SB1-01', phantom48v: false, stagePosition: 'Centro', monitor: 'M1', notes: '' },
      { id: 'i2', ch: '2', instrument: 'Bajo', musician: 'B', micBrand: '', model: '', micType: '', di: 'Activa', stand: 'No', connection: 'SB1-02', phantom48v: true, stagePosition: 'Derecha', monitor: 'M2', notes: '' },
    ],
    inputListCustomColumns: [],
    inputListTemplates: [],
    technicalRider: { subtitle: '', accentColor: '#f59e0b', headerText: '', footerText: '', showPageNumbers: true, sections: [] },
    hospitalityRider: { dressingRoomsCount: 1, dressingRoomSpecs: '', furnitureAndMirrors: '', powerAndLighting: '', cateringAndMeals: '', beveragesWaterCoffee: '', dietaryAndAllergies: '', hospitalitySchedules: '', transportAndParking: '', accommodation: '', accessibility: '', specialNotes: '', items: [] },
    inventory: [],
    budget: [],
    schedule: [],
  } as StageFlowProject;

  const needs = calculateAutoMaterialNeeds(mockProject);
  assert.ok(needs.some((n) => n.category === 'Microfonía' && n.name.includes('SM58') && n.neededQty === 1));
  assert.ok(needs.some((n) => n.category === 'DI' && n.neededQty === 1));
  assert.ok(needs.some((n) => n.category === 'Monitores' && n.neededQty === 1));
  assert.ok(needs.some((n) => n.category === 'Cables' && n.name.includes('XLR')));
});

test('nextAvailableChannel and validateProjectBundle behave safely', () => {
  assert.equal(nextAvailableChannel([]), '1');
  assert.equal(validateProjectBundle(null).valid, false);
  assert.equal(validateProjectBundle({ id: '1', metadata: { showName: 'A' }, stagePlot: { shapes: [] }, inputList: [] }).valid, true);
});
