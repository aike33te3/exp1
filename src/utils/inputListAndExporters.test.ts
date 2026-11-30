import test from 'node:test';
import assert from 'node:assert/strict';
import type { DiagramDocument, InputChannelRow, StagePlotData } from '../types/stageflow';
import { detectInputListIssues } from './calculations';
import {
  buildDiagramSVG,
  buildStagePlotSVG,
  computeStageExportLayout,
  getDiagramPortCoords,
} from './exporters';
import {
  applyCellRangeBatchUpdate,
  applyRectangularCellPaste,
  extractCellRangeTSV,
  parseSpreadsheetJsonToInputRows,
  parseTSVToInputRows,
  rowsToTSV,
  sortInputRowsPreservingSections,
} from './inputListLogic';

test('rowsToTSV and parseTSVToInputRows preserve standard, section, and customFields columns round-trip', () => {
  const sampleRows: InputChannelRow[] = [
    {
      id: 'sec1',
      rowType: 'section',
      ch: '',
      instrument: 'BATERÍA',
      musician: '',
      micBrand: '',
      model: '',
      micType: '',
      di: '',
      stand: '',
      connection: '',
      phantom48v: false,
      stagePosition: '',
      monitor: '',
      notes: '',
    },
    {
      id: 'r1',
      ch: '1',
      instrument: 'Bombo In',
      musician: 'Carlos',
      micBrand: 'Shure',
      model: 'Beta 91A',
      micType: 'Condensador',
      di: 'No',
      stand: 'Interior',
      connection: 'SB1-01',
      phantom48v: true,
      stagePosition: 'Centro',
      monitor: 'M4 Drum',
      notes: 'LPF 30Hz',
      customFields: { Rack: 'R1', Subsnake: 'A-01' },
    },
  ];
  const tsv = rowsToTSV(sampleRows, ['Rack', 'Subsnake'], true);
  assert.ok(tsv.includes('Rack\tSubsnake'));
  assert.ok(tsv.includes('---\tBATERÍA'));
  assert.ok(tsv.includes('R1\tA-01'));

  let uidSeq = 1;
  const parsed = parseTSVToInputRows(tsv, 1, [], () => `id-${uidSeq++}`);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].rowType, 'section');
  assert.equal(parsed.rows[0].instrument, 'BATERÍA');
  assert.deepEqual(parsed.detectedCustomCols, ['Rack', 'Subsnake']);
  assert.equal(parsed.rows[1].phantom48v, true);
  assert.equal(parsed.rows[1].customFields?.Rack, 'R1');
  assert.equal(parsed.rows[1].customFields?.Subsnake, 'A-01');
});

test('parseSpreadsheetJsonToInputRows detects and preserves unknown spreadsheet columns', () => {
  const json = [
    {
      CH: '12',
      Instrumento: 'Teclado L',
      Músico: 'Laura',
      'Phantom 48V': 'Sí',
      Zona: 'Escenario Dcha',
      Splitter: 'B-12',
    },
  ];
  const res = parseSpreadsheetJsonToInputRows(json, []);
  assert.deepEqual(res.detectedCustomColumns, ['Zona', 'Splitter']);
  assert.equal(res.rows[0].ch, '12');
  assert.equal(res.rows[0].phantom48v, true);
  assert.equal(res.rows[0].customFields?.Zona, 'Escenario Dcha');
  assert.equal(res.rows[0].customFields?.Splitter, 'B-12');
});

test('rectangular range extract, batch edit, paste, and section validation work cleanly', () => {
  const rows: InputChannelRow[] = [
    {
      id: 'sec',
      rowType: 'section',
      ch: '',
      instrument: 'CUERDAS',
      musician: '',
      micBrand: '',
      model: '',
      micType: '',
      di: '',
      stand: '',
      connection: '',
      phantom48v: false,
      stagePosition: '',
      monitor: '',
      notes: '',
    },
    {
      id: 'c1',
      ch: '1',
      instrument: 'Guitarra',
      musician: 'Ana',
      micBrand: 'Shure',
      model: 'SM57',
      micType: 'Dinámico',
      di: 'No',
      stand: 'Corto',
      connection: 'SB-01',
      phantom48v: false,
      stagePosition: 'Izq',
      monitor: 'M1',
      notes: '',
      customFields: { Zona: 'Z1' },
    },
    {
      id: 'c2',
      ch: '2',
      instrument: 'Bajo',
      musician: 'Luis',
      micBrand: 'BSS',
      model: 'AR133',
      micType: 'DI',
      di: 'Activa',
      stand: 'No',
      connection: 'SB-02',
      phantom48v: true,
      stagePosition: 'Centro',
      monitor: 'M2',
      notes: '',
      customFields: { Zona: 'Z2' },
    },
  ];

  // Validation ignores section divider row
  const report = detectInputListIssues(rows);
  assert.equal(report.incompleteCount, 0);
  assert.equal(report.rowWarnings['sec'], undefined);

  // Extract 2x2 rectangle (rows 1..2, cols 9..10 => stagePosition & monitor)
  const rect = extractCellRangeTSV(rows, ['Zona'], { r1: 1, c1: 9, r2: 2, c2: 10 });
  assert.equal(rect, 'Izq\tM1\nCentro\tM2');

  // Batch edit Zona custom column across rows 1..2
  const batched = applyCellRangeBatchUpdate(
    rows,
    rows.map((r) => r.id),
    { r1: 1, c1: 12, r2: 2, c2: 12 },
    ['Zona'],
    'ESCENARIO A'
  );
  assert.equal(batched[1].customFields?.Zona, 'ESCENARIO A');
  assert.equal(batched[2].customFields?.Zona, 'ESCENARIO A');

  // Paste rectangular Excel block starting at row 1, col 9
  const pasted = applyRectangularCellPaste(
    rows,
    rows.map((r) => r.id),
    1,
    9,
    'Dcha\tIEM 1\nFondo\tIEM 2',
    ['Zona']
  );
  assert.equal(pasted.updatedCells, 4);
  assert.equal(pasted.nextRows[1].stagePosition, 'Dcha');
  assert.equal(pasted.nextRows[1].monitor, 'IEM 1');
  assert.equal(pasted.nextRows[2].stagePosition, 'Fondo');
  assert.equal(pasted.nextRows[2].monitor, 'IEM 2');
});

test('computeStageExportLayout produces full-stage dimensions and clamps large stages within maxCanvasPx', () => {
  const regularPlot: StagePlotData = {
    stageWidthMeters: 12,
    stageDepthMeters: 8,
    gridStepMeters: 0.5,
    snapToGrid: true,
    showGrid: true,
    showRuler: true,
    audienceSide: 'bottom',
    stageOrientationLabel: 'PÚBLICO',
    layers: [{ id: 'l1', name: 'Base', visible: true, locked: false }],
    shapes: [],
    connections: [],
  };
  const layout = computeStageExportLayout(regularPlot, { scale: 2 });
  assert.ok(layout.stageW > 1800);
  assert.ok(Math.abs(layout.stageW / layout.stageD - 1.5) < 0.01);

  const hugeStage: StagePlotData = {
    ...regularPlot,
    stageWidthMeters: 40,
    stageDepthMeters: 30,
  };
  const clamped = computeStageExportLayout(hugeStage, { scale: 2, maxCanvasPx: 4096 });
  assert.ok(clamped.totalW <= 4096);
  assert.ok(clamped.totalH <= 4096);
  // Preserves 40:30 aspect ratio cleanly
  assert.ok(Math.abs(clamped.stageW / clamped.stageD - 40 / 30) < 0.01);
});

test('buildStagePlotSVG renders polygons, rulers, bidirectional arrowheads, hidden layers, and badges', () => {
  const plot: StagePlotData = {
    stageWidthMeters: 10,
    stageDepthMeters: 8,
    gridStepMeters: 0.5,
    snapToGrid: true,
    showGrid: true,
    showRuler: true,
    audienceSide: 'bottom',
    stageOrientationLabel: 'PÚBLICO',
    layers: [
      { id: 'vis', name: 'Visible', visible: true, locked: false },
      { id: 'hid', name: 'Oculta', visible: false, locked: false },
    ],
    shapes: [
      {
        id: 's1',
        kind: 'polygon',
        sides: 5,
        name: 'Pentágono',
        x: 1,
        y: 1,
        width: 1.5,
        height: 1.5,
        rotation: 0,
        fill: '#1e293b',
        stroke: '#f59e0b',
        strokeWidth: 2,
        opacity: 1,
        fontSize: 12,
        textColor: '#ffffff',
        locked: false,
        layerId: 'vis',
      },
      {
        id: 's2',
        kind: 'rect',
        name: 'Oculto',
        x: 5,
        y: 2,
        width: 1,
        height: 1,
        rotation: 0,
        fill: '#111',
        stroke: '#fff',
        strokeWidth: 1,
        opacity: 1,
        fontSize: 12,
        textColor: '#fff',
        locked: false,
        layerId: 'hid',
      },
      {
        id: 's3',
        kind: 'ellipse',
        name: 'Elipse',
        x: 6,
        y: 2,
        width: 2,
        height: 1,
        rotation: 0,
        fill: '#1e293b',
        stroke: '#14b8a6',
        strokeWidth: 2,
        opacity: 1,
        fontSize: 12,
        textColor: '#fff',
        locked: false,
        layerId: 'vis',
      },
    ],
    connections: [
      {
        id: 'c1',
        fromShapeId: 's1',
        toShapeId: 's3',
        fromAnchor: 'right',
        toAnchor: 'left',
        cableType: 'XLR',
        channel: '5',
        lengthMeters: 8,
        label: 'Send',
        color: '#14b8a6',
        dashed: false,
        isArrow: true,
        direction: 'bi',
      },
    ],
  };

  const svg = buildStagePlotSVG(plot);
  assert.ok(svg.includes('<polygon points='));
  assert.ok(svg.includes('<ellipse '));
  assert.ok(svg.includes('marker-end="url(#arrow-'));
  assert.ok(svg.includes('marker-start="url(#arrow-start-'));
  assert.ok(svg.includes('>0m</text>'));
  assert.ok(svg.includes('Send · CH 5 · 8m'));
  assert.equal(svg.includes('Oculto'), false);
});

test('buildDiagramSVG aligns ports, supports smoothstep/straight routes, and highlights incompatible edges', () => {
  const diagram: DiagramDocument = {
    id: 'd1',
    name: 'Test Signal Flow',
    nodes: [
      {
        id: 'n1',
        position: { x: 100, y: 100 },
        data: {
          label: 'Console',
          description: 'FOH',
          kind: 'rect',
          color: '#1b1e23',
          borderColor: '#f59e0b',
          width: 200,
          height: 120,
          ports: [
            { id: 'pOut', name: 'Main L', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
            { id: 'pPwr', name: 'AC', direction: 'out', connectorType: 'Alimentación eléctrica', signalType: 'power' },
          ],
        },
      },
      {
        id: 'n2',
        position: { x: 450, y: 100 },
        data: {
          label: 'Processor',
          description: 'DSP',
          kind: 'rect',
          color: '#1b1e23',
          borderColor: '#14b8a6',
          width: 200,
          height: 120,
          ports: [{ id: 'pIn', name: 'In A', direction: 'in', connectorType: 'XLR', signalType: 'audio-line' }],
        },
      },
    ],
    edges: [
      {
        id: 'e1',
        source: 'n1',
        target: 'n2',
        sourceHandle: 'pOut',
        targetHandle: 'pIn',
        data: {
          sourcePortId: 'pOut',
          targetPortId: 'pIn',
          signalType: 'audio-line',
          cableType: 'XLR',
          channel: 'L',
          lengthMeters: 5,
          color: '#14b8a6',
          direction: 'uni',
          routeType: 'smoothstep',
          label: 'Master L',
          notes: '',
        },
      },
      {
        id: 'eBad',
        source: 'n1',
        target: 'n2',
        sourceHandle: 'pPwr',
        targetHandle: 'pIn',
        data: {
          sourcePortId: 'pPwr',
          targetPortId: 'pIn',
          signalType: 'power',
          cableType: 'Alimentación eléctrica',
          channel: '',
          lengthMeters: 2,
          color: '#14b8a6',
          direction: 'uni',
          routeType: 'straight',
          label: 'Bad',
          notes: '',
        },
      },
    ],
  };

  const p1 = getDiagramPortCoords(diagram.nodes[0], 'pOut', -52, -52, 'right');
  const p2 = getDiagramPortCoords(diagram.nodes[1], 'pIn', -52, -52, 'left');
  const mx = (p1.x + p2.x) / 2;
  const svg = buildDiagramSVG(diagram);

  assert.ok(svg.includes(`d="M${p1.x},${p1.y} L${mx},${p1.y} L${mx},${p2.y} L${p2.x},${p2.y}"`));
  assert.ok(svg.includes('Master L · XLR · CH L'));
  assert.ok(svg.includes('#ef4444'));
  assert.ok(svg.includes('INCOMPATIBLE'));
});

test('sortInputRowsPreservingSections sorts channels strictly inside each section without moving headers', () => {
  const mkRow = (
    id: string,
    overrides: Partial<InputChannelRow>
  ): InputChannelRow => ({
    id,
    rowType: 'channel',
    ch: '',
    instrument: '',
    musician: '',
    micBrand: '',
    model: '',
    micType: '',
    di: '',
    stand: '',
    connection: '',
    phantom48v: false,
    stagePosition: '',
    monitor: '',
    notes: '',
    ...overrides,
  });

  const rows: InputChannelRow[] = [
    mkRow('lead-b', { ch: '2', instrument: 'Zeta Intro', musician: 'Luis', connection: 'SB-02' }),
    mkRow('lead-a', { ch: '1', instrument: 'Alfa Intro', musician: 'Ana', connection: 'SB-01' }),
    mkRow('sec-drums', { rowType: 'section', instrument: 'BATERÍA' }),
    mkRow('d-10', { ch: '10', instrument: 'Tom 2', musician: 'Carlos', connection: 'SB-10' }),
    mkRow('d-3', { ch: '3', instrument: 'Bombo', musician: 'Carlos', connection: 'SB-03' }),
    mkRow('d-5', { ch: '5', instrument: 'Caja', musician: 'Carlos', connection: 'SB-05' }),
    mkRow('sec-empty', { rowType: 'section', instrument: 'METALES (Vacía)' }),
    mkRow('sec-vox', { rowType: 'section', instrument: 'VOCES' }),
    mkRow('v-2', { ch: '12', instrument: 'Coro 2', musician: 'Sofía', connection: 'SB-12' }),
    mkRow('v-1', { ch: '11', instrument: 'Voz Principal', musician: 'Marta', connection: 'SB-11' }),
  ];

  // Sort by numeric channel ascending
  const byChAsc = sortInputRowsPreservingSections(rows, 'ch', true);
  assert.deepEqual(
    byChAsc.map((r) => r.id),
    ['lead-a', 'lead-b', 'sec-drums', 'd-3', 'd-5', 'd-10', 'sec-empty', 'sec-vox', 'v-1', 'v-2']
  );

  // Sort by instrument descending (headers stay anchored, channels never cross sections)
  const byInstDesc = sortInputRowsPreservingSections(rows, 'instrument', false);
  assert.deepEqual(
    byInstDesc.map((r) => r.id),
    ['lead-b', 'lead-a', 'sec-drums', 'd-10', 'd-5', 'd-3', 'sec-empty', 'sec-vox', 'v-1', 'v-2']
  );

  // Sort by connection ascending
  const byConnAsc = sortInputRowsPreservingSections(rows, 'connection', true);
  assert.equal(byConnAsc[2].id, 'sec-drums');
  assert.deepEqual(
    byConnAsc.slice(3, 6).map((r) => r.ch),
    ['3', '5', '10']
  );
  assert.equal(byConnAsc[6].id, 'sec-empty');
  assert.equal(byConnAsc[7].id, 'sec-vox');
  assert.deepEqual(
    byConnAsc.slice(8, 10).map((r) => r.id),
    ['v-1', 'v-2']
  );
});
