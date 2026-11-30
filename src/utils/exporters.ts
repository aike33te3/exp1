import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { DOSSIER_LABELS } from '../i18n/translations';
import type {
  BudgetItem,
  DiagramDocument,
  ExportLanguage,
  InputChannelRow,
  MaterialItem,
  StageFlowProject,
  StagePlotData,
  StageShape,
} from '../types/stageflow';
import { calculateBudgetTotals, calculateMaterialPending, formatEuroES } from './calculations';

export type DossierSectionId =
  | 'cover'
  | 'general'
  | 'system'
  | 'stageplot'
  | 'inputlist'
  | 'diagrams'
  | 'techrider'
  | 'hospitality'
  | 'inventory'
  | 'observations';

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadTextFile(content: string, filename: string, mime = 'application/json'): void {
  downloadBlob(new Blob([content], { type: mime }), filename);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getShapeAnchorPoint(shape: StageShape, anchor: 'center' | 'top' | 'bottom' | 'left' | 'right' = 'center', pxPerM: number) {
  const cx = (shape.x + shape.width / 2) * pxPerM;
  const cy = (shape.y + shape.height / 2) * pxPerM;
  switch (anchor) {
    case 'top':
      return { x: cx, y: shape.y * pxPerM };
    case 'bottom':
      return { x: cx, y: (shape.y + shape.height) * pxPerM };
    case 'left':
      return { x: shape.x * pxPerM, y: cy };
    case 'right':
      return { x: (shape.x + shape.width) * pxPerM, y: cy };
    default:
      return { x: cx, y: cy };
  }
}

export function buildStagePlotSVG(stagePlot: StagePlotData): string {
  const pxPerM = 90;
  const pad = 48;
  const stageW = Math.max(2, stagePlot.stageWidthMeters) * pxPerM;
  const stageD = Math.max(2, stagePlot.stageDepthMeters) * pxPerM;
  const totalW = stageW + pad * 2;
  const totalH = stageD + pad * 2 + 32;

  const lines: string[] = [];
  lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">`);
  lines.push(`<rect width="${totalW}" height="${totalH}" fill="#141619"/>`);
  lines.push(`<rect x="${pad}" y="${pad}" width="${stageW}" height="${stageD}" fill="#1b1e23" stroke="#4b5563" stroke-width="2"/>`);

  if (stagePlot.showGrid) {
    const step = Math.max(0.25, stagePlot.gridStepMeters) * pxPerM;
    for (let x = step; x < stageW; x += step) {
      lines.push(`<line x1="${pad + x}" y1="${pad}" x2="${pad + x}" y2="${pad + stageD}" stroke="#272b33" stroke-width="1"/>`);
    }
    for (let y = step; y < stageD; y += step) {
      lines.push(`<line x1="${pad}" y1="${pad + y}" x2="${pad + stageW}" y2="${pad + y}" stroke="#272b33" stroke-width="1"/>`);
    }
  }

  // Ruler dimensions
  lines.push(`<text x="${pad + stageW / 2}" y="${pad - 14}" fill="#9ca3af" font-size="13" font-family="sans-serif" text-anchor="middle">${stagePlot.stageWidthMeters.toFixed(1)} m</text>`);
  lines.push(`<text x="${pad - 16}" y="${pad + stageD / 2}" fill="#9ca3af" font-size="13" font-family="sans-serif" text-anchor="middle" transform="rotate(-90 ${pad - 16} ${pad + stageD / 2})">${stagePlot.stageDepthMeters.toFixed(1)} m</text>`);

  const layerVisible = new Map(stagePlot.layers.map((l) => [l.id, l.visible]));

  for (const shape of stagePlot.shapes) {
    if (layerVisible.get(shape.layerId) === false) continue;
    const sx = pad + shape.x * pxPerM;
    const sy = pad + shape.y * pxPerM;
    const sw = shape.width * pxPerM;
    const sh = shape.height * pxPerM;
    const cx = sx + sw / 2;
    const cy = sy + sh / 2;
    const transform = shape.rotation ? ` transform="rotate(${shape.rotation} ${cx} ${cy})"` : '';

    lines.push(`<g opacity="${shape.opacity}"${transform}>`);
    if (shape.kind === 'circle' || shape.kind === 'ellipse') {
      lines.push(`<ellipse cx="${cx}" cy="${cy}" rx="${sw / 2}" ry="${sh / 2}" fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}"/>`);
    } else if (shape.kind === 'line' || shape.kind === 'arrow') {
      const pts = shape.points && shape.points.length >= 4 ? shape.points : [0, 0, shape.width, shape.height];
      const x1 = sx + pts[0] * pxPerM;
      const y1 = sy + pts[1] * pxPerM;
      const x2 = sx + pts[2] * pxPerM;
      const y2 = sy + pts[3] * pxPerM;
      lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${shape.stroke}" stroke-width="${Math.max(2, shape.strokeWidth)}"/>`);
    } else if (shape.kind === 'text') {
      lines.push(`<text x="${sx}" y="${sy + shape.fontSize}" fill="${shape.textColor}" font-size="${shape.fontSize}" font-family="sans-serif" font-weight="600">${escapeXml(shape.name)}</text>`);
    } else {
      lines.push(`<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="4" fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}"/>`);
    }

    if (shape.kind !== 'text' && shape.name) {
      lines.push(
        `<text x="${cx}" y="${cy + 4}" fill="${shape.textColor || '#f8fafc'}" font-size="${shape.fontSize || 11}" font-family="sans-serif" font-weight="600" text-anchor="middle">${escapeXml(shape.name)}</text>`
      );
    }
    lines.push('</g>');
  }

  for (const conn of stagePlot.connections) {
    const fromShape = stagePlot.shapes.find((s) => s.id === conn.fromShapeId);
    const toShape = stagePlot.shapes.find((s) => s.id === conn.toShapeId);
    if (!fromShape || !toShape) continue;
    const p1 = getShapeAnchorPoint(fromShape, conn.fromAnchor, pxPerM);
    const p2 = getShapeAnchorPoint(toShape, conn.toAnchor, pxPerM);
    const x1 = pad + p1.x;
    const y1 = pad + p1.y;
    const x2 = pad + p2.x;
    const y2 = pad + p2.y;
    lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${conn.color || '#14b8a6'}" stroke-width="2" ${conn.dashed ? 'stroke-dasharray="6 4"' : ''}/>`);
    if (conn.label) {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      lines.push(`<rect x="${mx - 52}" y="${my - 10}" width="104" height="18" rx="3" fill="#141619" stroke="${conn.color || '#14b8a6'}" stroke-width="1"/>`);
      lines.push(`<text x="${mx}" y="${my + 3}" fill="#e5e7eb" font-size="10" font-family="sans-serif" text-anchor="middle">${escapeXml(conn.label)}</text>`);
    }
  }

  const audY = stagePlot.audienceSide === 'top' ? 22 : pad + stageD + 26;
  lines.push(`<text x="${pad + stageW / 2}" y="${audY}" fill="#f59e0b" font-size="13" font-family="sans-serif" font-weight="700" text-anchor="middle" letter-spacing="3">${escapeXml(stagePlot.stageOrientationLabel || 'PÚBLICO')}</text>`);
  lines.push('</svg>');
  return lines.join('\n');
}

export async function renderStagePlotOffscreenPNG(stagePlot: StagePlotData): Promise<{ dataUrl: string; width: number; height: number }> {
  const pxPerM = 110;
  const pad = 52;
  const stageW = Math.max(2, stagePlot.stageWidthMeters) * pxPerM;
  const stageD = Math.max(2, stagePlot.stageDepthMeters) * pxPerM;
  const totalW = Math.round(stageW + pad * 2);
  const totalH = Math.round(stageD + pad * 2 + 36);

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: '', width: totalW, height: totalH };
  }

  ctx.fillStyle = '#141619';
  ctx.fillRect(0, 0, totalW, totalH);

  ctx.fillStyle = '#1b1e23';
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.fillRect(pad, pad, stageW, stageD);
  ctx.strokeRect(pad, pad, stageW, stageD);

  if (stagePlot.showGrid) {
    const step = Math.max(0.25, stagePlot.gridStepMeters) * pxPerM;
    ctx.strokeStyle = '#262b33';
    ctx.lineWidth = 1;
    for (let x = step; x < stageW; x += step) {
      ctx.beginPath();
      ctx.moveTo(pad + x, pad);
      ctx.lineTo(pad + x, pad + stageD);
      ctx.stroke();
    }
    for (let y = step; y < stageD; y += step) {
      ctx.beginPath();
      ctx.moveTo(pad, pad + y);
      ctx.lineTo(pad + stageW, pad + y);
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${stagePlot.stageWidthMeters.toFixed(1)} m`, pad + stageW / 2, pad - 16);

  ctx.save();
  ctx.translate(pad - 18, pad + stageD / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(`${stagePlot.stageDepthMeters.toFixed(1)} m`, 0, 0);
  ctx.restore();

  const layerVisible = new Map(stagePlot.layers.map((l) => [l.id, l.visible]));

  for (const shape of stagePlot.shapes) {
    if (layerVisible.get(shape.layerId) === false) continue;
    const sx = pad + shape.x * pxPerM;
    const sy = pad + shape.y * pxPerM;
    const sw = shape.width * pxPerM;
    const sh = shape.height * pxPerM;
    const cx = sx + sw / 2;
    const cy = sy + sh / 2;

    ctx.save();
    ctx.globalAlpha = shape.opacity ?? 1;
    if (shape.rotation) {
      ctx.translate(cx, cy);
      ctx.rotate((shape.rotation * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }

    if (shape.kind === 'circle' || shape.kind === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(4, sw / 2), Math.max(4, sh / 2), 0, 0, Math.PI * 2);
      ctx.fillStyle = shape.fill;
      ctx.fill();
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = shape.strokeWidth;
      ctx.stroke();
    } else if (shape.kind === 'line' || shape.kind === 'arrow') {
      const pts = shape.points && shape.points.length >= 4 ? shape.points : [0, 0, shape.width, shape.height];
      ctx.beginPath();
      ctx.moveTo(sx + pts[0] * pxPerM, sy + pts[1] * pxPerM);
      ctx.lineTo(sx + pts[2] * pxPerM, sy + pts[3] * pxPerM);
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = Math.max(2, shape.strokeWidth);
      ctx.stroke();
    } else if (shape.kind !== 'text') {
      ctx.fillStyle = shape.fill;
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = shape.strokeWidth;
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeRect(sx, sy, sw, sh);
    }

    if (shape.name) {
      ctx.fillStyle = shape.textColor || '#f8fafc';
      ctx.font = `600 ${Math.max(10, shape.fontSize || 11)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shape.name, cx, cy, Math.max(40, sw - 8));
    }
    ctx.restore();
  }

  for (const conn of stagePlot.connections) {
    const fromShape = stagePlot.shapes.find((s) => s.id === conn.fromShapeId);
    const toShape = stagePlot.shapes.find((s) => s.id === conn.toShapeId);
    if (!fromShape || !toShape) continue;
    const p1 = getShapeAnchorPoint(fromShape, conn.fromAnchor, pxPerM);
    const p2 = getShapeAnchorPoint(toShape, conn.toAnchor, pxPerM);
    const x1 = pad + p1.x;
    const y1 = pad + p1.y;
    const x2 = pad + p2.x;
    const y2 = pad + p2.y;
    ctx.save();
    ctx.strokeStyle = conn.color || '#14b8a6';
    ctx.lineWidth = 2.2;
    if (conn.dashed) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (conn.label) {
      ctx.setLineDash([]);
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      ctx.fillStyle = '#141619';
      ctx.fillRect(mx - 54, my - 9, 108, 18);
      ctx.strokeRect(mx - 54, my - 9, 108, 18);
      ctx.fillStyle = '#e5e7eb';
      ctx.font = '500 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(conn.label, mx, my, 100);
    }
    ctx.restore();
  }

  ctx.fillStyle = '#f59e0b';
  ctx.font = '700 13px sans-serif';
  ctx.textAlign = 'center';
  const audY = stagePlot.audienceSide === 'top' ? 24 : pad + stageD + 26;
  ctx.fillText(stagePlot.stageOrientationLabel || 'PÚBLICO', pad + stageW / 2, audY);

  return { dataUrl: canvas.toDataURL('image/png'), width: totalW, height: totalH };
}

export async function renderDiagramOffscreenPNG(diagram: DiagramDocument): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (diagram.nodes.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of diagram.nodes) {
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + (n.data.width || 200));
    maxY = Math.max(maxY, n.position.y + (n.data.height || 140));
  }
  const pad = 48;
  const w = Math.max(400, Math.round(maxX - minX + pad * 2));
  const h = Math.max(260, Math.round(maxY - minY + pad * 2));
  const ox = -minX + pad;
  const oy = -minY + pad;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#141619';
  ctx.fillRect(0, 0, w, h);

  // Edges first
  for (const edge of diagram.edges) {
    const src = diagram.nodes.find((n) => n.id === edge.source);
    const dst = diagram.nodes.find((n) => n.id === edge.target);
    if (!src || !dst) continue;
    const x1 = ox + src.position.x + (src.data.width || 200);
    const y1 = oy + src.position.y + (src.data.height || 140) / 2;
    const x2 = ox + dst.position.x;
    const y2 = oy + dst.position.y + (dst.data.height || 140) / 2;

    ctx.strokeStyle = edge.data?.color || '#14b8a6';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(x1 + 60, y1, x2 - 60, y2, x2, y2);
    ctx.stroke();

    if (edge.data?.label) {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      ctx.fillStyle = '#1b1e23';
      ctx.fillRect(mx - 58, my - 9, 116, 18);
      ctx.fillStyle = '#e5e7eb';
      ctx.font = '500 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(edge.data.label, mx, my, 110);
    }
  }

  for (const node of diagram.nodes) {
    const nx = ox + node.position.x;
    const ny = oy + node.position.y;
    const nw = node.data.width || 200;
    const nh = node.data.height || 140;

    ctx.fillStyle = node.data.color || '#1e222a';
    ctx.strokeStyle = node.data.borderColor || '#4b5563';
    ctx.lineWidth = 2;
    ctx.fillRect(nx, ny, nw, nh);
    ctx.strokeRect(nx, ny, nw, nh);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(node.data.label, nx + 10, ny + 10, nw - 20);

    const ports = node.data.ports || [];
    ctx.font = '500 10px monospace';
    ports.slice(0, 6).forEach((p, idx) => {
      const py = ny + 34 + idx * 18;
      ctx.fillStyle = '#9ca3af';
      ctx.fillText(`${p.direction.toUpperCase()} · ${p.name} (${p.connectorType})`, nx + 10, py, nw - 20);
    });
  }

  return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
}

export function exportInputListToXLSX(rows: InputChannelRow[], customCols: string[], filename: string): void {
  const data = rows.map((r) => {
    const base: Record<string, string> = {
      CH: r.ch,
      Instrumento: r.instrument,
      Músico: r.musician,
      Micrófono: r.micBrand,
      Modelo: r.model,
      Tipo: r.micType,
      DI: r.di,
      Pie: r.stand,
      Conexión: r.connection,
      'Phantom 48V': r.phantom48v ? 'Sí' : 'No',
      'Stage Position': r.stagePosition,
      Monitor: r.monitor,
      Observaciones: r.notes,
    };
    for (const c of customCols) {
      base[c] = r.customFields?.[c] ?? '';
    }
    return base;
  });

  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Input List');
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportInputListToCSV(rows: InputChannelRow[], customCols: string[], filename: string): void {
  const headers = ['CH', 'Instrumento', 'Músico', 'Micrófono', 'Modelo', 'Tipo', 'DI', 'Pie', 'Conexión', 'Phantom 48V', 'Stage Position', 'Monitor', 'Observaciones', ...customCols];
  const escape = (v: string) => `"${(v ?? '').replace(/"/g, '""')}"`;
  const csvLines = [headers.map(escape).join(',')];
  for (const r of rows) {
    const line = [
      r.ch, r.instrument, r.musician, r.micBrand, r.model, r.micType, r.di, r.stand, r.connection,
      r.phantom48v ? 'Sí' : 'No', r.stagePosition, r.monitor, r.notes,
      ...customCols.map((c) => r.customFields?.[c] ?? ''),
    ];
    csvLines.push(line.map(escape).join(','));
  }
  downloadTextFile(csvLines.join('\n'), filename.endsWith('.csv') ? filename : `${filename}.csv`, 'text/csv;charset=utf-8;');
}

export async function importInputListFromSpreadsheet(file: File): Promise<Omit<InputChannelRow, 'id'>[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return json.map((row, idx) => {
    const pick = (...keys: string[]) => {
      for (const k of keys) {
        const match = Object.keys(row).find((rk) => rk.toLowerCase().trim() === k.toLowerCase());
        if (match && row[match] !== undefined) return String(row[match]);
      }
      return '';
    };
    const phantomRaw = pick('Phantom 48V', '48V', 'Phantom').toLowerCase();
    return {
      ch: pick('CH', 'Canal', 'Channel') || String(idx + 1),
      instrument: pick('Instrumento', 'Instrument', 'Fuente', 'Source'),
      musician: pick('Músico', 'Musician', 'Artista'),
      micBrand: pick('Micrófono', 'Microfono', 'Mic', 'Marca'),
      model: pick('Modelo', 'Model'),
      micType: pick('Tipo', 'Type'),
      di: pick('DI'),
      stand: pick('Pie', 'Stand'),
      connection: pick('Conexión', 'Conexion', 'Connection', 'Patch'),
      phantom48v: ['sí', 'si', 'yes', 'true', '1', '48v', 'x'].includes(phantomRaw),
      stagePosition: pick('Stage Position', 'Posición', 'Posicion'),
      monitor: pick('Monitor', 'Monitores', 'Aux'),
      notes: pick('Observaciones', 'Notes', 'Notas'),
    };
  });
}

export function exportInventoryToXLSX(items: MaterialItem[], filename: string): void {
  const data = items.map((m) => ({
    Categoría: m.category,
    Nombre: m.name,
    Modelo: m.model,
    Necesario: m.neededQty,
    Disponible: m.availableQty,
    Pendiente: calculateMaterialPending(m.neededQty, m.availableQty),
    Propiedad: m.ownership === 'own' ? 'Propio' : 'Alquilado',
    Proveedor: m.supplier,
    'Precio Unitario (€)': m.unitPrice,
    Estado: m.status,
    Observaciones: m.notes,
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Material');
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportBudgetToXLSX(items: BudgetItem[], filename: string): void {
  const totals = calculateBudgetTotals(items);
  const data: Record<string, string | number>[] = items.map((b) => {
    const sub = b.quantity * b.unitPrice;
    const tax = sub * (b.taxRate / 100);
    return {
      Categoría: b.category,
      Concepto: b.concept,
      Cantidad: b.quantity,
      'Precio Unitario (€)': b.unitPrice,
      'IVA (%)': b.taxRate,
      'Subtotal (€)': sub,
      'Total con IVA (€)': sub + tax,
      Observaciones: b.notes,
    };
  });
  data.push({
    Categoría: 'TOTAL',
    Concepto: 'Resumen General',
    Cantidad: '',
    'Precio Unitario (€)': '',
    'IVA (%)': '',
    'Subtotal (€)': totals.subtotal,
    'Total con IVA (€)': totals.grandTotal,
    Observaciones: `IVA total: ${formatEuroES(totals.totalTax)}`,
  });
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Presupuesto');
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export async function generateTechnicalDossierPDF(params: {
  project: StageFlowProject;
  sections: DossierSectionId[];
  language: ExportLanguage;
  stagePlotPngOverride?: string;
}): Promise<void> {
  const { project, sections, language, stagePlotPngOverride } = params;
  const L = DOSSIER_LABELS[language];
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;
  const tocEntries: { title: string; page: number }[] = [];

  const ensureSpace = (neededMm: number) => {
    const curY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
    if (curY + neededMm > pageH - 22) {
      doc.addPage();
      y = 24;
    }
  };

  let y = 24;

  // 1. COVER
  if (sections.includes('cover')) {
    doc.setFillColor(20, 22, 25);
    doc.rect(0, 0, pageW, pageH, 'F');
    doc.setFillColor(245, 158, 11);
    doc.rect(margin, 28, 28, 2.5, 'F');

    if (project.technicalRider.logoDataUrl) {
      try {
        doc.addImage(project.technicalRider.logoDataUrl, 'PNG', pageW - margin - 34, 22, 34, 34);
      } catch {
        // ignore invalid image
      }
    }

    doc.setTextColor(245, 158, 11);
    doc.setFontSize(11);
    doc.text('STAGEFLOW STUDIO · TECHNICAL PRODUCTION DOSSIER', margin, 40);

    doc.setTextColor(248, 250, 252);
    doc.setFontSize(26);
    const titleLines = doc.splitTextToSize(project.metadata.showName || 'Proyecto Técnico', pageW - margin * 2);
    doc.text(titleLines, margin, 56);

    doc.setTextColor(156, 163, 175);
    doc.setFontSize(13);
    if (project.metadata.artistOrBand) {
      doc.text(project.metadata.artistOrBand, margin, 74 + (titleLines.length - 1) * 9);
    }

    const metaRows = [
      [L.venue, project.metadata.venue || '-'],
      [L.date, project.metadata.date || '-'],
      [L.organizer, project.metadata.organizerCompany || '-'],
      [L.soundCo, project.metadata.soundCompany || '-'],
      [L.prodMgr, project.metadata.productionManager || '-'],
      [L.techMgr, project.metadata.technicalManager || '-'],
      [L.contacts, project.metadata.contacts || '-'],
      [L.components, String(project.metadata.componentCount || '-')],
    ];

    autoTable(doc, {
      startY: 105,
      margin: { left: margin, right: margin },
      theme: 'plain',
      styles: { textColor: [229, 231, 235], fontSize: 10, cellPadding: 3 },
      columnStyles: { 0: { fontStyle: 'bold', textColor: [245, 158, 11], cellWidth: 55 } },
      body: metaRows,
    });

    doc.addPage();
    y = 24;
  }

  // Reserve TOC page if more than 1 content section
  const tocPageNumber = doc.getNumberOfPages();
  doc.addPage();
  y = 24;

  const addSectionHeader = (title: string) => {
    if (y > pageH - 40) {
      doc.addPage();
      y = 24;
    }
    tocEntries.push({ title, page: doc.getNumberOfPages() });
    doc.setDrawColor(245, 158, 11);
    doc.setLineWidth(0.6);
    doc.line(margin, y + 2, margin + 18, y + 2);
    doc.setTextColor(20, 22, 25);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(title, margin, y);
    doc.setFont('helvetica', 'normal');
    y += 9;
  };

  for (const sec of sections) {
    if (sec === 'cover') continue;

    if (sec === 'general') {
      addSectionHeader(L.generalData);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 9.5, cellPadding: 2.5 },
        headStyles: { fillColor: [30, 34, 42] },
        head: [['Campo', 'Valor']],
        body: [
          [L.show, project.metadata.showName || '-'],
          [L.artist, project.metadata.artistOrBand || '-'],
          [L.venue, `${project.metadata.venue || '-'} ${project.metadata.location ? `(${project.metadata.location})` : ''}`],
          [L.date, project.metadata.date || '-'],
          [L.organizer, project.metadata.organizerCompany || '-'],
          [L.soundCo, project.metadata.soundCompany || '-'],
          [L.prodMgr, project.metadata.productionManager || '-'],
          [L.techMgr, project.metadata.technicalManager || '-'],
          [L.contacts, project.metadata.contacts || '-'],
          [L.components, String(project.metadata.componentCount || '-')],
          ['Descripción', project.metadata.description || '-'],
        ],
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    }

    if (sec === 'system') {
      addSectionHeader(L.systemSpecs);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 9.5, cellPadding: 2.5 },
        headStyles: { fillColor: [30, 34, 42] },
        body: [
          ['Sistema PA', project.systemSpecs.paSystem || '-'],
          ['Control FOH', project.systemSpecs.fohConsole || '-'],
          ['Control Monitores', project.systemSpecs.monitorConsole || '-'],
          ['Monitorización', project.systemSpecs.monitoringSystem || '-'],
          ['Stageboxes', project.systemSpecs.stageboxes || '-'],
          ['Electricidad', project.systemSpecs.powerSupply || '-'],
          ['Red / Comms', project.systemSpecs.commsAndNetwork || '-'],
          ['Notas', project.systemSpecs.generalNotes || '-'],
        ],
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    }

    if (sec === 'stageplot') {
      ensureSpace(95);
      addSectionHeader(L.stagePlot);
      const rendered = stagePlotPngOverride
        ? { dataUrl: stagePlotPngOverride, width: 1000, height: 700 }
        : await renderStagePlotOffscreenPNG(project.stagePlot);
      if (rendered.dataUrl) {
        const maxImgW = pageW - margin * 2;
        const aspect = rendered.height / Math.max(1, rendered.width);
        const imgH = Math.min(115, maxImgW * aspect);
        const imgW = imgH / aspect;
        doc.addImage(rendered.dataUrl, 'PNG', margin + (maxImgW - imgW) / 2, y, imgW, imgH);
        y += imgH + 8;
      }
    }

    if (sec === 'inputlist') {
      ensureSpace(40);
      addSectionHeader(L.inputList);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [20, 22, 25], textColor: [245, 158, 11] },
        head: [['CH', 'Instrumento', 'Micrófono / Modelo', 'DI', 'Pie', 'Conexión', '48V', 'Posición', 'Monitor']],
        body: project.inputList.map((r) => [
          r.ch,
          r.instrument,
          [r.micBrand, r.model].filter(Boolean).join(' ') || '-',
          r.di || '-',
          r.stand || '-',
          r.connection || '-',
          r.phantom48v ? '48V' : '-',
          r.stagePosition || '-',
          r.monitor || '-',
        ]),
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    }

    if (sec === 'diagrams') {
      ensureSpace(50);
      addSectionHeader(L.diagrams);
      for (const diag of project.diagrams) {
        const img = await renderDiagramOffscreenPNG(diag);
        if (img && img.dataUrl) {
          const maxImgW = pageW - margin * 2;
          const aspect = img.height / Math.max(1, img.width);
          const imgH = Math.min(85, maxImgW * aspect);
          const imgW = imgH / aspect;
          if (y + imgH > pageH - 22) {
            doc.addPage();
            y = 24;
          }
          doc.setFontSize(10);
          doc.text(diag.name, margin, y);
          y += 4;
          doc.addImage(img.dataUrl, 'PNG', margin, y, imgW, imgH);
          y += imgH + 6;
        }
        if (diag.edges.length > 0) {
          autoTable(doc, {
            startY: y,
            margin: { left: margin, right: margin },
            styles: { fontSize: 8, cellPadding: 2 },
            headStyles: { fillColor: [30, 34, 42] },
            head: [['Origen', 'Destino', 'Cable', 'Canal', 'Long.', 'Etiqueta']],
            body: diag.edges.map((e) => {
              const src = diag.nodes.find((n) => n.id === e.source)?.data.label ?? e.source;
              const dst = diag.nodes.find((n) => n.id === e.target)?.data.label ?? e.target;
              return [src, dst, e.data.cableType, e.data.channel || '-', `${e.data.lengthMeters || 0} m`, e.data.label || '-'];
            }),
          });
          y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
        }
      }
    }

    if (sec === 'techrider') {
      ensureSpace(35);
      addSectionHeader(L.technicalRider);
      const riderRows = project.technicalRider.sections
        .filter((s) => s.content.trim())
        .map((s) => [s.title, s.content]);
      if (riderRows.length > 0) {
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          styles: { fontSize: 9, cellPadding: 2.5 },
          headStyles: { fillColor: [30, 34, 42] },
          columnStyles: { 0: { fontStyle: 'bold', cellWidth: 55 } },
          head: [['Apartado', 'Especificación']],
          body: riderRows,
        });
        y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
      }
    }

    if (sec === 'hospitality') {
      ensureSpace(35);
      addSectionHeader(L.hospitalityRider);
      const hosp = project.hospitalityRider;
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 9, cellPadding: 2.5 },
        headStyles: { fillColor: [30, 34, 42] },
        body: [
          ['Camerinos', `${hosp.dressingRoomsCount} · ${hosp.dressingRoomSpecs || '-'}`],
          ['Catering y comidas', hosp.cateringAndMeals || '-'],
          ['Bebidas / Agua / Café', hosp.beveragesWaterCoffee || '-'],
          ['Alergias e intolerancias', hosp.dietaryAndAllergies || '-'],
          ['Horarios y transporte', `${hosp.hospitalitySchedules || ''} ${hosp.transportAndParking || ''}`.trim() || '-'],
          ['Alojamiento', hosp.accommodation || '-'],
        ],
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
      if (hosp.items.length > 0) {
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          styles: { fontSize: 8.5, cellPadding: 2 },
          headStyles: { fillColor: [30, 34, 42] },
          head: [['Categoría', 'Elemento', 'Cant.', 'Unidad', 'Responsable', 'Estado']],
          body: hosp.items.map((i) => [i.category, i.item, String(i.quantity), i.unit, i.responsible || '-', i.status]),
        });
        y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
      }
    }

    if (sec === 'inventory') {
      ensureSpace(35);
      addSectionHeader(L.inventory);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 8.5, cellPadding: 2 },
        headStyles: { fillColor: [30, 34, 42] },
        head: [['Categoría', 'Equipo', 'Modelo', 'Necesario', 'Disponible', 'Pendiente', 'Tipo', 'Estado']],
        body: project.inventory.map((m) => [
          m.category,
          m.name,
          m.model || '-',
          String(m.neededQty),
          String(m.availableQty),
          String(calculateMaterialPending(m.neededQty, m.availableQty)),
          m.ownership === 'own' ? 'Propio' : 'Alquiler',
          m.status,
        ]),
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    }

    if (sec === 'observations') {
      ensureSpace(25);
      addSectionHeader(L.observations);
      doc.setFontSize(10);
      doc.setTextColor(45, 50, 58);
      const obsLines = doc.splitTextToSize(project.metadata.observations || 'Sin observaciones adicionales.', pageW - margin * 2);
      doc.text(obsLines, margin, y);
      y += obsLines.length * 5 + 8;
    }
  }

  // Render TOC on reserved page
  doc.setPage(tocPageNumber);
  doc.setTextColor(20, 22, 25);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(L.toc, margin, 30);
  doc.setFont('helvetica', 'normal');
  autoTable(doc, {
    startY: 38,
    margin: { left: margin, right: margin },
    theme: 'striped',
    styles: { fontSize: 10.5, cellPadding: 3 },
    headStyles: { fillColor: [20, 22, 25], textColor: [245, 158, 11] },
    head: [[L.toc, L.page]],
    body: tocEntries.map((t) => [t.title, String(t.page)]),
  });

  // Add headers and footers across all non-cover pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 && sections.includes('cover')) continue;
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(120, 125, 135);
    doc.text(project.technicalRider.headerText || project.metadata.showName, margin, 12);
    doc.text(project.technicalRider.footerText || 'StageFlow Studio', margin, pageH - 10);
    if (project.technicalRider.showPageNumbers) {
      doc.text(`${L.page} ${p} ${L.of} ${totalPages}`, pageW - margin, pageH - 10, { align: 'right' });
    }
  }

  const safeTitle = (project.metadata.showName || 'StageFlow_Dossier').replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`${safeTitle}_Dossier_${language.toUpperCase()}.pdf`);
}
