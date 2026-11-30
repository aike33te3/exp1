import test from 'node:test';
import assert from 'node:assert/strict';
import type { DiagramDocument } from '../types/stageflow';
import {
  alignDiagramNodes,
  applyDiagramEdgesDeletion,
  applyDiagramNodesDeletion,
  distributeDiagramNodes,
  duplicateDiagramNodes,
} from './diagramLogic';

function makeSampleDiagram(): DiagramDocument {
  return {
    id: 'diag-1',
    name: 'Sistema Principal',
    nodes: [
      {
        id: 'n1',
        position: { x: 100, y: 100 },
        data: {
          label: 'Stagebox',
          description: 'Stagebox 32x16',
          kind: 'stagebox',
          color: '#182424',
          borderColor: '#14b8a6',
          width: 220,
          height: 120,
          ports: [{ id: 'p1', name: 'AES50 A', direction: 'out', connectorType: 'AES50', signalType: 'digital-audio' }],
        },
      },
      {
        id: 'n2',
        position: { x: 420, y: 180 },
        data: {
          label: 'Mesa FOH',
          description: 'Consola principal',
          kind: 'console',
          color: '#25211a',
          borderColor: '#f59e0b',
          width: 220,
          height: 120,
          ports: [
            { id: 'p2', name: 'AES50 IN', direction: 'in', connectorType: 'AES50', signalType: 'digital-audio' },
            { id: 'p3', name: 'MAIN L', direction: 'out', connectorType: 'XLR', signalType: 'audio-line' },
          ],
        },
      },
      {
        id: 'n3',
        position: { x: 760, y: 260 },
        data: {
          label: 'Procesador PA',
          description: 'Matrix DSP',
          kind: 'processor',
          color: '#221e2b',
          borderColor: '#a855f7',
          width: 220,
          height: 120,
          ports: [{ id: 'p4', name: 'IN L', direction: 'in', connectorType: 'XLR', signalType: 'audio-line' }],
        },
      },
    ],
    edges: [
      {
        id: 'e1',
        source: 'n1',
        target: 'n2',
        sourceHandle: 'p1',
        targetHandle: 'p2',
        data: {
          sourcePortId: 'p1',
          targetPortId: 'p2',
          signalType: 'digital-audio',
          cableType: 'AES50',
          channel: '1-32',
          lengthMeters: 50,
          color: '#2dd4bf',
          direction: 'bi',
          routeType: 'smoothstep',
          label: 'Snake Digital',
          notes: '',
        },
      },
      {
        id: 'e2',
        source: 'n2',
        target: 'n3',
        sourceHandle: 'p3',
        targetHandle: 'p4',
        data: {
          sourcePortId: 'p3',
          targetPortId: 'p4',
          signalType: 'audio-line',
          cableType: 'XLR',
          channel: 'L',
          lengthMeters: 5,
          color: '#f59e0b',
          direction: 'uni',
          routeType: 'bezier',
          label: 'Master L',
          notes: '',
        },
      },
    ],
  };
}

test('applyDiagramNodesDeletion deletes nodes and cascades to connected edges without altering unrelated edges', () => {
  const diag = makeSampleDiagram();
  // Delete n1 -> e1 must disappear, e2 (n2 -> n3) must remain
  const afterDelN1 = applyDiagramNodesDeletion(diag, ['n1']);
  assert.deepEqual(afterDelN1.nodes.map((n) => n.id), ['n2', 'n3']);
  assert.deepEqual(afterDelN1.edges.map((e) => e.id), ['e2']);

  // Delete n2 -> both e1 and e2 must disappear
  const afterDelN2 = applyDiagramNodesDeletion(diag, ['n2']);
  assert.deepEqual(afterDelN2.nodes.map((n) => n.id), ['n1', 'n3']);
  assert.equal(afterDelN2.edges.length, 0);
});

test('applyDiagramEdgesDeletion deletes targeted edges while preserving nodes', () => {
  const diag = makeSampleDiagram();
  const after = applyDiagramEdgesDeletion(diag, ['e1']);
  assert.equal(after.nodes.length, 3);
  assert.deepEqual(after.edges.map((e) => e.id), ['e2']);
});

test('alignDiagramNodes, distributeDiagramNodes, and duplicateDiagramNodes work on multi-selection', () => {
  const diag = makeSampleDiagram();
  const alignedTop = alignDiagramNodes(diag.nodes, ['n1', 'n2', 'n3'], 'top');
  assert.deepEqual(alignedTop.map((n) => n.position.y), [100, 100, 100]);

  const distributedX = distributeDiagramNodes(diag.nodes, ['n1', 'n2', 'n3'], 'horizontal');
  // n1 at 100, n3 at 760 -> middle node n2 centered at 430
  assert.equal(distributedX[1].position.x, 430);

  let seq = 1;
  const dup = duplicateDiagramNodes(diag.nodes, ['n1', 'n3'], (pfx) => `${pfx}-${seq++}`);
  assert.equal(dup.nextNodes.length, 5);
  assert.equal(dup.createdIds.length, 2);
  assert.equal(dup.nextNodes[3].data.label, 'Stagebox (Copia)');
  assert.notEqual(dup.nextNodes[3].data.ports[0].id, diag.nodes[0].data.ports[0].id);
});
