import test from 'node:test';
import assert from 'node:assert/strict';
import type { DiagramBlockLibraryPayload, DiagramDocument, LibraryItem } from '../types/stageflow';
import {
  alignDiagramNodes,
  applyDiagramEdgesDeletion,
  applyDiagramNodesDeletion,
  distributeDiagramNodes,
  duplicateDiagramNodes,
  instantiateDiagramNodeFromLibraryItem,
  isDiagramBlockLibraryItem,
  serializeDiagramNodeToLibraryItem,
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

test('duplicateDiagramNodes duplicates internal edges between selected nodes and omits external edges', () => {
  const diag = makeSampleDiagram();
  let seq = 1;
  const uid = (pfx: string) => `${pfx}-dup-${seq++}`;

  // Select n1 and n2 ONLY (e1 is internal n1->n2; e2 goes from n2->n3 so it MUST NOT be duplicated)
  const res = duplicateDiagramNodes(diag.nodes, ['n1', 'n2'], uid, diag.edges);

  assert.equal(res.createdIds.length, 2);
  assert.equal(res.nextNodes.length, 5);
  assert.equal(res.createdEdgeIds.length, 1);
  assert.equal(res.nextEdges.length, 3);

  const dupN1 = res.nextNodes.find((n) => n.id === res.createdIds[0])!;
  const dupN2 = res.nextNodes.find((n) => n.id === res.createdIds[1])!;
  const dupEdge = res.nextEdges.find((e) => e.id === res.createdEdgeIds[0])!;

  // Edge connects new nodes & remapped port handles cleanly
  assert.equal(dupEdge.source, dupN1.id);
  assert.equal(dupEdge.target, dupN2.id);
  assert.equal(dupEdge.sourceHandle, dupN1.data.ports[0].id);
  assert.equal(dupEdge.targetHandle, dupN2.data.ports[0].id);
  assert.equal(dupEdge.data.sourcePortId, dupN1.data.ports[0].id);
  assert.equal(dupEdge.data.targetPortId, dupN2.data.ports[0].id);

  // Preserves edge metadata (route, cableType, direction, color, label)
  assert.equal(dupEdge.data.cableType, 'AES50');
  assert.equal(dupEdge.data.routeType, 'smoothstep');
  assert.equal(dupEdge.data.direction, 'bi');
  assert.equal(dupEdge.data.label, 'Snake Digital');

  // Originals remain untouched
  assert.equal(diag.nodes.length, 3);
  assert.equal(diag.edges.length, 2);
  assert.equal(diag.edges[0].source, 'n1');
  assert.equal(diag.edges[0].target, 'n2');
});

test('serializeDiagramNodeToLibraryItem and instantiateDiagramNodeFromLibraryItem preserve full block fidelity & legacy fallback', () => {
  const diag = makeSampleDiagram();
  const customNode = {
    ...diag.nodes[1],
    data: {
      ...diag.nodes[1].data,
      label: 'Mesa FOH Custom',
      category: 'Consolas',
      description: 'Dante + AES50 redundante',
      kind: 'console' as const,
      color: '#2a1f16',
      borderColor: '#ec4899',
      width: 340,
      height: 180,
      ports: [
        {
          id: 'orig-p1',
          name: 'Dante Pri',
          direction: 'bidir' as const,
          connectorType: 'Ethernet' as const,
          signalType: 'network' as const,
          customProperties: { VLAN: '10', Redundancia: 'Primary' },
        },
      ],
    },
  };

  const serialized = serializeDiagramNodeToLibraryItem(customNode);
  const libItem: LibraryItem = {
    id: 'lib-custom-1',
    createdAt: 123456,
    ...serialized,
  };

  assert.equal(isDiagramBlockLibraryItem(libItem), true);
  assert.equal(libItem.category, 'Consolas');
  const payload = libItem.payload as DiagramBlockLibraryPayload | undefined;
  assert.equal(payload?.payloadKind, 'diagram-block-v1');

  let seq = 1;
  const restored = instantiateDiagramNodeFromLibraryItem(libItem, { x: 500, y: 300 }, (p) => `${p}-new-${seq++}`);
  assert.equal(restored.position.x, 500);
  assert.equal(restored.position.y, 300);
  assert.equal(restored.data.label, 'Mesa FOH Custom');
  assert.equal(restored.data.category, 'Consolas');
  assert.equal(restored.data.kind, 'console');
  assert.equal(restored.data.description, 'Dante + AES50 redundante');
  assert.equal(restored.data.color, '#2a1f16');
  assert.equal(restored.data.borderColor, '#ec4899');
  assert.equal(restored.data.width, 340);
  assert.equal(restored.data.height, 180);
  assert.equal(restored.data.ports.length, 1);
  assert.notEqual(restored.data.ports[0].id, 'orig-p1');
  assert.deepEqual(restored.data.ports[0].customProperties, { VLAN: '10', Redundancia: 'Primary' });

  // Zero-port custom block is recognized & round-trips with dimensions/colors
  const zeroPortBlock = serializeDiagramNodeToLibraryItem({
    ...customNode,
    data: { ...customNode.data, label: 'Nota / Zona', ports: [], width: 300, height: 90 },
  });
  const zeroLibItem: LibraryItem = { id: 'lib-zero', createdAt: 123456, ...zeroPortBlock };
  assert.equal(isDiagramBlockLibraryItem(zeroLibItem), true);
  const zeroRestored = instantiateDiagramNodeFromLibraryItem(zeroLibItem, { x: 10, y: 20 }, (p) => `${p}-z-${seq++}`);
  assert.equal(zeroRestored.data.ports.length, 0);
  assert.equal(zeroRestored.data.width, 300);
  assert.equal(zeroRestored.data.height, 90);

  // Legacy library item without payload still instantiates cleanly
  const legacyLibItem: LibraryItem = {
    id: 'lib-legacy',
    category: 'Bloques personalizados',
    name: 'Legacy Stagebox',
    color: '#14b8a6',
    notes: 'Bloque antiguo',
    createdAt: 1000,
    ports: [{ id: 'lp1', name: 'XLR 1', direction: 'out', connectorType: 'XLR', signalType: 'audio-mic' }],
  };
  assert.equal(isDiagramBlockLibraryItem(legacyLibItem), true);
  const legacyNode = instantiateDiagramNodeFromLibraryItem(legacyLibItem, { x: 40, y: 50 }, (p) => `${p}-leg-${seq++}`);
  assert.equal(legacyNode.data.label, 'Legacy Stagebox');
  assert.equal(legacyNode.data.borderColor, '#14b8a6');
  assert.equal(legacyNode.data.ports.length, 1);
  assert.notEqual(legacyNode.data.ports[0].id, 'lp1');
});
