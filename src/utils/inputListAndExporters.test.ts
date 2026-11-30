import test from 'node:test';
import assert from 'node:assert/strict';
import type { DiagramDocument, InputChannelRow, StagePlotData } from '../types/stageflow';
import { buildDiagramSVG, buildStagePlotSVG, getDiagramPortCoords } from './exporters';
import { parseSpreadsheetJsonToInputRows, parseTSVToInputRows, rowsToTSV } from './inputListLogic';

test('rowsToTSV and parseTSVToInputRows preserve standard and customFields columns round-trip', () => {
  const sampleRows: InputChannelRow[] = [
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
  assert.ok(tsv.includes('R1\tA-01'));

  let uidSeq = 1;
  const parsed = parseTSVToInputRows(tsv, 1, [], () => `id-${uidSeq++}`);
  assert.equal(parsed.rows.length, 1);
  assert.deepEqual(parsed.detectedCustomCols, ['Rack', 'Subsnake']);
  assert.equal(parsed.rows[0].phantom48v, true);
  assert.equal(parsed.rows[0].customFields?.Rack, 'R1');
  assert.equal(parsed.rows[0].customFields?.Subsnake, 'A-01');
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

test('buildStagePlotSVG renders polygons, arrowheads, hidden layers, and routed connection badges', () => {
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
      },
    ],
  };

  const svg = buildStagePlotSVG(plot);
  assert.ok(svg.includes('<polygon points='));
  assert.ok(svg.includes('<ellipse '));
  assert.ok(svg.includes('marker-end="url(#arrow-'));
  assert.ok(svg.includes('Send · CH 5 · 8m'));
  assert.equal(svg.includes('Oculto'), false);
});

test('buildDiagramSVG aligns edge endpoints precisely to port handle coordinates', () => {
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
          ports: [{ id: 'pOut', name: 'Main L', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' }],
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
          label: 'Master L',
          notes: '',
        },
      },
    ],
  };

  // Compute bounds offset matching buildDiagramSVG: minX=100, pad=48 -> ox = -52
  const p1 = getDiagramPortCoords(diagram.nodes[0], 'pOut', -52, -52, 'right');
  const p2 = getDiagramPortCoords(diagram.nodes[1], 'pIn', -52, -52, 'left');
  const svg = buildDiagramSVG(diagram);

  assert.ok(svg.includes(`d="M${p1.x},${p1.y} C`));
  assert.ok(svg.includes(`${p2.x},${p2.y}"`));
  assert.ok(svg.includes('Master L · XLR · CH L'));
});
