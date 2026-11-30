import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { DOSSIER_LABELS } from '../i18n/translations';
import type {
  BudgetItem,
  DiagramDocument,
  DiagramNodeRecord,
  ExportLanguage,
  InputChannelRow,
  MaterialItem,
  StageFlowProject,
  StagePlotData,
  StageShape,
} from '../types/stageflow';
import {
  calculateBudgetTotals,
  calculateMaterialPending,
  checkPortCompatibility,
  formatEuroES,
} from './calculations';
import { parseSpreadsheetJsonToInputRows } from './inputListLogic';
import { computeRoutedStageConnection } from './stagePlotLogic';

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

function getPolygonVertices(cx: number, cy: number, radius: number, sides: number): { x: number; y: number }[] {
  const count = Math.max(3, Math.round(sides));
  const verts: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    // Konva RegularPolygon starts at top (-PI/2)
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    verts.push({
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    });
  }
  return verts;
}

function orderShapesByLayers(stagePlot: StagePlotData): StageShape[] {
  const layerOrder = new Map(stagePlot.layers.map((l, idx) => [l.id, idx]));
  const layerVisible = new Map(stagePlot.layers.map((l) => [l.id, l.visible]));
  return stagePlot.shapes
    .filter((s) => layerVisible.get(s.layerId) !== false)
    .slice()
    .sort((a, b) => (layerOrder.get(a.layerId) ?? 999) - (layerOrder.get(b.layerId) ?? 999));
}

export interface StageExportLayout {
  pxPerM: number;
  pad: number;
  stageW: number;
  stageD: number;
  totalW: number;
  totalH: number;
  scaleFactor: number;
}

export function computeStageExportLayout(
  stagePlot: StagePlotData,
  options?: { scale?: number; maxCanvasPx?: number }
): StageExportLayout {
  const widthM = Math.max(2, Number(stagePlot.stageWidthMeters) || 8);
  const depthM = Math.max(2, Number(stagePlot.stageDepthMeters) || 6);
  const requestedScale = Math.max(0.5, options?.scale ?? 1.2);
  const maxCanvasPx = Math.max(1024, options?.maxCanvasPx ?? 4096);
  const basePad = 52;
  const bottomAudiencePad = 36;
  const padScale = Math.min(1.3, Math.max(0.75, requestedScale));
  const pad = Math.round(basePad * padScale);
  const bottomPad = Math.round(bottomAudiencePad * padScale);
  const maxStagePxW = maxCanvasPx - pad * 2;
  const maxStagePxH = maxCanvasPx - pad * 2 - bottomPad;

  const desiredPxPerM = 95 * requestedScale;
  const clampedPxPerM = Math.min(desiredPxPerM, maxStagePxW / widthM, maxStagePxH / depthM);
  const pxPerM = Math.max(8, clampedPxPerM);
  const scaleFactor = Math.max(0.5, pxPerM / 95);
  const stageW = widthM * pxPerM;
  const stageD = depthM * pxPerM;
  const totalW = Math.min(maxCanvasPx, Math.round(stageW + pad * 2));
  const totalH = Math.min(maxCanvasPx, Math.round(stageD + pad * 2 + bottomPad));

  return { pxPerM, pad, stageW, stageD, totalW, totalH, scaleFactor };
}

export function buildStagePlotSVG(stagePlot: StagePlotData): string {
  const pxPerM = 90;
  const pad = 48;
  const widthM = Math.max(2, stagePlot.stageWidthMeters);
  const depthM = Math.max(2, stagePlot.stageDepthMeters);
  const stageW = widthM * pxPerM;
  const stageD = depthM * pxPerM;
  const totalW = stageW + pad * 2;
  const totalH = stageD + pad * 2 + 34;

  const lines: string[] = [];
  lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">`);
  lines.push('<defs>');
  const markerEndIds = new Map<string, string>();
  const markerStartIds = new Map<string, string>();
  const ensureMarkers = (color: string) => {
    const clean = color || '#14b8a6';
    if (!markerEndIds.has(clean)) {
      const idx = markerEndIds.size + 1;
      const endId = `arrow-${idx}`;
      const startId = `arrow-start-${idx}`;
      markerEndIds.set(clean, endId);
      markerStartIds.set(clean, startId);
      lines.push(
        `<marker id="${endId}" markerWidth="9" markerHeight="9" refX="7" refY="3.5" orient="auto" markerUnits="strokeWidth">` +
          `<path d="M0,0 L0,7 L8,3.5 z" fill="${escapeXml(clean)}"/>` +
        `</marker>`
      );
      lines.push(
        `<marker id="${startId}" markerWidth="9" markerHeight="9" refX="1" refY="3.5" orient="auto" markerUnits="strokeWidth">` +
          `<path d="M8,0 L8,7 L0,3.5 z" fill="${escapeXml(clean)}"/>` +
        `</marker>`
      );
    }
    return { endId: markerEndIds.get(clean)!, startId: markerStartIds.get(clean)! };
  };
  for (const s of stagePlot.shapes) {
    if (s.kind === 'arrow') ensureMarkers(s.stroke);
  }
  for (const c of stagePlot.connections) {
    if (c.isArrow) ensureMarkers(c.color || '#14b8a6');
  }
  lines.push('</defs>');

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

  if (stagePlot.showRuler) {
    const maxW = Math.floor(widthM);
    for (let m = 0; m <= maxW; m++) {
      lines.push(
        `<text x="${pad + m * pxPerM}" y="${pad - 6}" fill="#6b7280" font-size="10" font-family="monospace" text-anchor="middle">${m}m</text>`
      );
    }
    const maxD = Math.floor(depthM);
    for (let m = 0; m <= maxD; m++) {
      lines.push(
        `<text x="${pad - 6}" y="${pad + m * pxPerM + 3}" fill="#6b7280" font-size="10" font-family="monospace" text-anchor="end">${m}m</text>`
      );
    }
  }

  lines.push(`<line x1="${pad + stageW / 2}" y1="${pad}" x2="${pad + stageW / 2}" y2="${pad + stageD}" stroke="#334155" stroke-width="1" stroke-dasharray="5 5"/>`);
  lines.push(`<text x="${pad + stageW / 2}" y="${pad - 20}" fill="#9ca3af" font-size="13" font-family="sans-serif" text-anchor="middle">${stagePlot.stageWidthMeters.toFixed(1)} m</text>`);
  lines.push(`<text x="${pad - 26}" y="${pad + stageD / 2}" fill="#9ca3af" font-size="13" font-family="sans-serif" text-anchor="middle" transform="rotate(-90 ${pad - 26} ${pad + stageD / 2})">${stagePlot.stageDepthMeters.toFixed(1)} m</text>`);

  const orderedShapes = orderShapesByLayers(stagePlot);

  for (const shape of orderedShapes) {
    const sx = pad + shape.x * pxPerM;
    const sy = pad + shape.y * pxPerM;
    const sw = shape.width * pxPerM;
    const sh = shape.height * pxPerM;
    const cx = sx + sw / 2;
    const cy = sy + sh / 2;
    const transform = shape.rotation ? ` transform="rotate(${shape.rotation} ${cx} ${cy})"` : '';

    lines.push(`<g opacity="${shape.opacity ?? 1}"${transform}>`);
    if (shape.kind === 'circle' || shape.kind === 'ellipse') {
      const rx = shape.kind === 'circle' ? Math.min(sw, sh) / 2 : sw / 2;
      const ry = shape.kind === 'circle' ? Math.min(sw, sh) / 2 : sh / 2;
      lines.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}"/>`);
    } else if (shape.kind === 'polygon') {
      const verts = getPolygonVertices(cx, cy, Math.min(sw, sh) / 2, shape.sides ?? 6);
      const ptsAttr = verts.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' ');
      lines.push(`<polygon points="${ptsAttr}" fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}"/>`);
    } else if (shape.kind === 'line' || shape.kind === 'arrow') {
      const pts = shape.points && shape.points.length >= 4 ? shape.points : [0, 0, shape.width, 0];
      const polyPts: string[] = [];
      for (let i = 0; i < pts.length - 1; i += 2) {
        polyPts.push(`${(sx + pts[i] * pxPerM).toFixed(1)},${(sy + pts[i + 1] * pxPerM).toFixed(1)}`);
      }
      const markerAttr = shape.kind === 'arrow' ? ` marker-end="url(#${ensureMarkers(shape.stroke).endId})"` : '';
      lines.push(`<polyline points="${polyPts.join(' ')}" fill="none" stroke="${shape.stroke}" stroke-width="${Math.max(2, shape.strokeWidth)}"${markerAttr}/>`);
    } else if (shape.kind === 'image' && shape.imageDataUrl) {
      lines.push(`<image href="${escapeXml(shape.imageDataUrl)}" x="${sx}" y="${sy}" width="${sw}" height="${sh}" preserveAspectRatio="xMidYMid meet"/>`);
    } else if (shape.kind === 'text') {
      lines.push(`<text x="${cx}" y="${cy + (shape.fontSize || 12) / 3}" fill="${shape.textColor || '#f8fafc'}" font-size="${shape.fontSize || 12}" font-family="sans-serif" font-weight="600" text-anchor="middle">${escapeXml(shape.name)}</text>`);
    } else {
      lines.push(`<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="4" fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}"/>`);
    }

    if (shape.kind !== 'text' && shape.kind !== 'line' && shape.kind !== 'arrow' && shape.name) {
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
    const routed = computeRoutedStageConnection(fromShape, toShape, conn, stagePlot.connections, pxPerM, pad);
    const color = conn.color || '#14b8a6';
    const markers = conn.isArrow ? ensureMarkers(color) : null;
    const markerAttr = markers
      ? ` marker-end="url(#${markers.endId})"${conn.direction === 'bi' ? ` marker-start="url(#${markers.startId})"` : ''}`
      : '';
    const dashAttr = conn.dashed ? ' stroke-dasharray="6 4"' : '';
    lines.push(
      `<path d="M${routed.p1.x.toFixed(1)},${routed.p1.y.toFixed(1)} Q${routed.mid.x.toFixed(1)},${routed.mid.y.toFixed(1)} ${routed.p2.x.toFixed(1)},${routed.p2.y.toFixed(1)}" fill="none" stroke="${escapeXml(color)}" stroke-width="2.2"${dashAttr}${markerAttr}/>`
    );
    const badgeText = [conn.label, conn.channel ? `CH ${conn.channel}` : '', conn.lengthMeters ? `${conn.lengthMeters}m` : '']
      .filter(Boolean)
      .join(' · ');
    if (badgeText) {
      const w = Math.min(180, Math.max(88, badgeText.length * 6.5 + 16));
      lines.push(`<rect x="${routed.mid.x - w / 2}" y="${routed.mid.y - 10}" width="${w}" height="18" rx="3" fill="#141619" stroke="${escapeXml(color)}" stroke-width="1"/>`);
      lines.push(`<text x="${routed.mid.x}" y="${routed.mid.y + 3}" fill="#e5e7eb" font-size="10" font-family="sans-serif" text-anchor="middle">${escapeXml(badgeText)}</text>`);
    }
  }

  const audY = stagePlot.audienceSide === 'top' ? 18 : pad + stageD + 26;
  const audText = `▲   ${stagePlot.stageOrientationLabel || 'PÚBLICO'}   ▲`;
  lines.push(`<text x="${pad + stageW / 2}" y="${audY}" fill="#f59e0b" font-size="13" font-family="sans-serif" font-weight="700" text-anchor="middle" letter-spacing="3">${escapeXml(audText)}</text>`);
  lines.push('</svg>');
  return lines.join('\n');
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCanvasArrowhead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
  size = 9
) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle - Math.PI / 6), toY - size * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(toX - size * Math.cos(angle + Math.PI / 6), toY - size * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export async function renderStagePlotOffscreenPNG(
  stagePlot: StagePlotData,
  options?: { scale?: number; maxCanvasPx?: number }
): Promise<{ dataUrl: string; width: number; height: number }> {
  const { pxPerM, pad, stageW, stageD, totalW, totalH, scaleFactor } = computeStageExportLayout(stagePlot, options);
  const widthM = Math.max(2, Number(stagePlot.stageWidthMeters) || 8);
  const depthM = Math.max(2, Number(stagePlot.stageDepthMeters) || 6);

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
  ctx.lineWidth = Math.max(1.5, 2 * scaleFactor);
  ctx.fillRect(pad, pad, stageW, stageD);
  ctx.strokeRect(pad, pad, stageW, stageD);

  if (stagePlot.showGrid) {
    const step = Math.max(0.25, stagePlot.gridStepMeters) * pxPerM;
    ctx.strokeStyle = '#262b33';
    ctx.lineWidth = Math.max(0.8, 1 * scaleFactor);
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

  // Dashed symmetry centerline
  ctx.save();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(1, 1 * scaleFactor);
  ctx.setLineDash([5 * scaleFactor, 5 * scaleFactor]);
  ctx.beginPath();
  ctx.moveTo(pad + stageW / 2, pad);
  ctx.lineTo(pad + stageW / 2, pad + stageD);
  ctx.stroke();
  ctx.restore();

  // Ruler ticks & meter labels
  if (stagePlot.showRuler) {
    const tickFontPx = Math.max(9, Math.round(10 * scaleFactor));
    ctx.fillStyle = '#6b7280';
    ctx.font = `500 ${tickFontPx}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const stepM = widthM > 20 ? 2 : 1;
    for (let m = 0; m <= Math.floor(widthM); m += stepM) {
      ctx.fillText(`${m}m`, pad + m * pxPerM, pad - Math.max(5, Math.round(6 * scaleFactor)));
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const stepDM = depthM > 16 ? 2 : 1;
    for (let m = 0; m <= Math.floor(depthM); m += stepDM) {
      ctx.fillText(`${m}m`, pad - Math.max(5, Math.round(6 * scaleFactor)), pad + m * pxPerM);
    }
  }

  const labelFontPx = Math.max(11, Math.round(13 * scaleFactor));
  ctx.fillStyle = '#9ca3af';
  ctx.font = `600 ${labelFontPx}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`${stagePlot.stageWidthMeters.toFixed(1)} m`, pad + stageW / 2, pad - Math.round(20 * scaleFactor));

  ctx.save();
  ctx.translate(pad - Math.round(26 * scaleFactor), pad + stageD / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(`${stagePlot.stageDepthMeters.toFixed(1)} m`, 0, 0);
  ctx.restore();

  const orderedShapes = orderShapesByLayers(stagePlot);

  // Preload image shapes concurrently
  const imageCache = new Map<string, HTMLImageElement>();
  await Promise.all(
    orderedShapes
      .filter((s) => s.kind === 'image' && s.imageDataUrl)
      .map(async (s) => {
        const img = await loadImageElement(s.imageDataUrl!);
        if (img) imageCache.set(s.id, img);
      })
  );

  for (const shape of orderedShapes) {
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

    const strokeW = Math.max(1, (shape.strokeWidth ?? 1.8) * scaleFactor);

    if (shape.kind === 'circle' || shape.kind === 'ellipse') {
      const rx = shape.kind === 'circle' ? Math.min(sw, sh) / 2 : sw / 2;
      const ry = shape.kind === 'circle' ? Math.min(sw, sh) / 2 : sh / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(4, rx), Math.max(4, ry), 0, 0, Math.PI * 2);
      ctx.fillStyle = shape.fill;
      ctx.fill();
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = strokeW;
      ctx.stroke();
    } else if (shape.kind === 'polygon') {
      const verts = getPolygonVertices(cx, cy, Math.min(sw, sh) / 2, shape.sides ?? 6);
      ctx.beginPath();
      verts.forEach((v, idx) => {
        if (idx === 0) ctx.moveTo(v.x, v.y);
        else ctx.lineTo(v.x, v.y);
      });
      ctx.closePath();
      ctx.fillStyle = shape.fill;
      ctx.fill();
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = strokeW;
      ctx.stroke();
    } else if (shape.kind === 'line' || shape.kind === 'arrow') {
      const pts = shape.points && shape.points.length >= 4 ? shape.points : [0, 0, shape.width, 0];
      ctx.beginPath();
      for (let i = 0; i < pts.length - 1; i += 2) {
        const px = sx + pts[i] * pxPerM;
        const py = sy + pts[i + 1] * pxPerM;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = Math.max(2 * scaleFactor, strokeW);
      ctx.stroke();
      if (shape.kind === 'arrow' && pts.length >= 4) {
        const len = pts.length;
        drawCanvasArrowhead(
          ctx,
          sx + pts[len - 4] * pxPerM,
          sy + pts[len - 3] * pxPerM,
          sx + pts[len - 2] * pxPerM,
          sy + pts[len - 1] * pxPerM,
          shape.stroke,
          Math.max(7, 9 * scaleFactor)
        );
      }
    } else if (shape.kind === 'image') {
      const img = imageCache.get(shape.id);
      if (img) {
        const ratio = Math.min(sw / Math.max(1, img.width), sh / Math.max(1, img.height));
        const dw = img.width * ratio;
        const dh = img.height * ratio;
        ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
      }
    } else if (shape.kind !== 'text') {
      ctx.fillStyle = shape.fill;
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = strokeW;
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeRect(sx, sy, sw, sh);
    }

    if (shape.kind !== 'line' && shape.kind !== 'arrow' && shape.name) {
      ctx.fillStyle = shape.textColor || '#f8fafc';
      const fontPx = Math.max(9, Math.round((shape.fontSize || 11) * scaleFactor));
      ctx.font = `600 ${fontPx}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shape.name, cx, cy, Math.max(36, sw - 8));
    }
    ctx.restore();
  }

  for (const conn of stagePlot.connections) {
    const fromShape = stagePlot.shapes.find((s) => s.id === conn.fromShapeId);
    const toShape = stagePlot.shapes.find((s) => s.id === conn.toShapeId);
    if (!fromShape || !toShape) continue;
    const routed = computeRoutedStageConnection(fromShape, toShape, conn, stagePlot.connections, pxPerM, pad);
    const color = conn.color || '#14b8a6';
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, 2.2 * scaleFactor);
    if (conn.dashed) ctx.setLineDash([6 * scaleFactor, 4 * scaleFactor]);
    ctx.beginPath();
    ctx.moveTo(routed.p1.x, routed.p1.y);
    ctx.quadraticCurveTo(routed.mid.x, routed.mid.y, routed.p2.x, routed.p2.y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (conn.isArrow) {
      const arrowSize = Math.max(6, 8 * scaleFactor);
      drawCanvasArrowhead(ctx, routed.mid.x, routed.mid.y, routed.p2.x, routed.p2.y, color, arrowSize);
      if (conn.direction === 'bi') {
        drawCanvasArrowhead(ctx, routed.mid.x, routed.mid.y, routed.p1.x, routed.p1.y, color, arrowSize);
      }
    }
    const badgeText = [conn.label, conn.channel ? `CH ${conn.channel}` : '', conn.lengthMeters ? `${conn.lengthMeters}m` : '']
      .filter(Boolean)
      .join(' · ');
    if (badgeText) {
      const badgeFontPx = Math.max(9, Math.round(10 * scaleFactor));
      const bw = Math.min(240 * scaleFactor, Math.max(94 * scaleFactor, badgeText.length * 6.5 * scaleFactor + 16 * scaleFactor));
      const bh = Math.round(18 * scaleFactor);
      ctx.fillStyle = '#141619';
      ctx.fillRect(routed.mid.x - bw / 2, routed.mid.y - bh / 2, bw, bh);
      ctx.strokeRect(routed.mid.x - bw / 2, routed.mid.y - bh / 2, bw, bh);
      ctx.fillStyle = '#e5e7eb';
      ctx.font = `500 ${badgeFontPx}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, routed.mid.x, routed.mid.y, bw - 8);
    }
    ctx.restore();
  }

  ctx.fillStyle = '#f59e0b';
  ctx.font = `700 ${Math.max(11, Math.round(13 * scaleFactor))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const audY = stagePlot.audienceSide === 'top' ? Math.max(16, Math.round(20 * scaleFactor)) : pad + stageD + Math.round(26 * scaleFactor);
  ctx.fillText(`▲   ${stagePlot.stageOrientationLabel || 'PÚBLICO'}   ▲`, pad + stageW / 2, audY);

  return { dataUrl: canvas.toDataURL('image/png'), width: totalW, height: totalH };
}

/**
 * Computes exact port handle coordinates matching EquipmentBlockNode layout in DiagramEditor.
 */
export function getDiagramPortCoords(
  node: DiagramNodeRecord,
  portId: string | undefined,
  ox = 0,
  oy = 0,
  fallbackSide: 'left' | 'right' = 'right'
): { x: number; y: number } {
  const nw = node.data.width || 220;
  const ports = node.data.ports || [];
  const headerH = node.data.description && node.data.kind !== 'circle' ? 46 : 36;
  const rowH = 22;
  const neededH = Math.max(node.data.height || 120, headerH + ports.length * rowH + 14);

  const idx = portId ? ports.findIndex((p) => p.id === portId) : -1;
  if (idx >= 0) {
    const port = ports[idx];
    const isLeft = port.direction === 'in';
    return {
      x: ox + node.position.x + (isLeft ? 0 : nw),
      y: oy + node.position.y + headerH + idx * rowH + rowH / 2,
    };
  }
  return {
    x: ox + node.position.x + (fallbackSide === 'left' ? 0 : nw),
    y: oy + node.position.y + neededH / 2,
  };
}

function computeDiagramBounds(diagram: DiagramDocument) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of diagram.nodes) {
    const nw = n.data.width || 220;
    const nh = Math.max(n.data.height || 120, 48 + (n.data.ports?.length || 0) * 22);
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + nw);
    maxY = Math.max(maxY, n.position.y + nh);
  }
  const pad = 48;
  const w = Math.max(460, Math.round(maxX - minX + pad * 2));
  const h = Math.max(280, Math.round(maxY - minY + pad * 2));
  return { ox: -minX + pad, oy: -minY + pad, w, h };
}

export function buildDiagramSVG(diagram: DiagramDocument): string {
  if (diagram.nodes.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240"><rect width="480" height="240" fill="#141619"/><text x="240" y="120" fill="#9ca3af" font-size="14" font-family="sans-serif" text-anchor="middle">${escapeXml(diagram.name)}</text></svg>`;
  }
  const { ox, oy, w, h } = computeDiagramBounds(diagram);
  const lines: string[] = [];
  lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`);
  lines.push('<defs>');
  const diagEndMarkers = new Map<string, string>();
  const diagStartMarkers = new Map<string, string>();
  const ensureDiagMarkers = (color: string) => {
    if (!diagEndMarkers.has(color)) {
      const idx = diagEndMarkers.size + 1;
      const eid = `dedge-end-${idx}`;
      const sid = `dedge-start-${idx}`;
      diagEndMarkers.set(color, eid);
      diagStartMarkers.set(color, sid);
      lines.push(
        `<marker id="${eid}" markerWidth="8" markerHeight="8" refX="6.5" refY="3.5" orient="auto" markerUnits="strokeWidth">` +
          `<path d="M0,0 L0,7 L7.5,3.5 z" fill="${escapeXml(color)}"/>` +
        `</marker>`
      );
      lines.push(
        `<marker id="${sid}" markerWidth="8" markerHeight="8" refX="1" refY="3.5" orient="auto" markerUnits="strokeWidth">` +
          `<path d="M7.5,0 L7.5,7 L0,3.5 z" fill="${escapeXml(color)}"/>` +
        `</marker>`
      );
    }
    return { endId: diagEndMarkers.get(color)!, startId: diagStartMarkers.get(color)! };
  };

  const resolvedEdges = diagram.edges.map((edge) => {
    const src = diagram.nodes.find((n) => n.id === edge.source);
    const dst = diagram.nodes.find((n) => n.id === edge.target);
    const sp = src?.data.ports.find((p) => p.id === (edge.sourceHandle || edge.data?.sourcePortId));
    const tp = dst?.data.ports.find((p) => p.id === (edge.targetHandle || edge.data?.targetPortId));
    const compat = checkPortCompatibility(sp, tp);
    const color =
      compat.status === 'incompatible'
        ? '#ef4444'
        : compat.status === 'adapter'
        ? '#f59e0b'
        : edge.data?.color || '#14b8a6';
    ensureDiagMarkers(color);
    return { edge, src, dst, compat, color };
  });
  lines.push('</defs>');
  lines.push(`<rect width="${w}" height="${h}" fill="#141619"/>`);

  // Edges connected to exact port handle coords
  for (const { edge, src, dst, compat, color } of resolvedEdges) {
    if (!src || !dst) continue;
    const p1 = getDiagramPortCoords(src, edge.sourceHandle || edge.data?.sourcePortId, ox, oy, 'right');
    const p2 = getDiagramPortCoords(dst, edge.targetHandle || edge.data?.targetPortId, ox, oy, 'left');
    const routeType = edge.data?.routeType ?? 'bezier';
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    let dAttr: string;
    if (routeType === 'straight') {
      dAttr = `M${p1.x},${p1.y} L${p2.x},${p2.y}`;
    } else if (routeType === 'smoothstep') {
      dAttr = `M${p1.x},${p1.y} L${mx},${p1.y} L${mx},${p2.y} L${p2.x},${p2.y}`;
    } else {
      const c1x = p1.x + Math.max(45, Math.abs(p2.x - p1.x) * 0.4);
      const c2x = p2.x - Math.max(45, Math.abs(p2.x - p1.x) * 0.4);
      dAttr = `M${p1.x},${p1.y} C${c1x},${p1.y} ${c2x},${p2.y} ${p2.x},${p2.y}`;
    }

    const markers = ensureDiagMarkers(color);
    const dashAttr = compat.status === 'adapter' ? ' stroke-dasharray="6 3"' : '';
    const markerAttrs = ` marker-end="url(#${markers.endId})"${edge.data?.direction === 'bi' ? ` marker-start="url(#${markers.startId})"` : ''}`;
    lines.push(
      `<path d="${dAttr}" fill="none" stroke="${escapeXml(color)}" stroke-width="2.2"${dashAttr}${markerAttrs}/>`
    );
    const labelText = [
      edge.data?.label,
      edge.data?.cableType,
      edge.data?.channel ? `CH ${edge.data.channel}` : '',
      compat.status === 'adapter' ? 'ADAPT.' : compat.status === 'incompatible' ? 'INCOMPATIBLE' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (labelText) {
      const bw = Math.min(220, Math.max(96, labelText.length * 6.3 + 16));
      lines.push(`<rect x="${mx - bw / 2}" y="${my - 10}" width="${bw}" height="18" rx="3" fill="#1b1e23" stroke="${escapeXml(color)}" stroke-width="1"/>`);
      lines.push(`<text x="${mx}" y="${my + 3}" fill="#e5e7eb" font-size="10" font-family="monospace" text-anchor="middle">${escapeXml(labelText)}</text>`);
    }
  }

  for (const node of diagram.nodes) {
    const nx = ox + node.position.x;
    const ny = oy + node.position.y;
    const nw = node.data.width || 220;
    const ports = node.data.ports || [];
    const headerH = node.data.description && node.data.kind !== 'circle' ? 46 : 36;
    const rowH = 22;
    const nh = Math.max(node.data.height || 120, headerH + ports.length * rowH + 14);
    const rx = node.data.kind === 'circle' ? Math.min(nw, nh) / 2 : 6;

    lines.push(`<rect x="${nx}" y="${ny}" width="${nw}" height="${nh}" rx="${rx}" fill="${escapeXml(node.data.color || '#1b1e23')}" stroke="${escapeXml(node.data.borderColor || '#3f4652')}" stroke-width="2"/>`);
    lines.push(`<text x="${nx + 12}" y="${ny + 20}" fill="#f8fafc" font-size="12" font-family="sans-serif" font-weight="700">${escapeXml(node.data.label)}</text>`);
    if (node.data.description && node.data.kind !== 'circle') {
      lines.push(`<text x="${nx + 12}" y="${ny + 34}" fill="#9ca3af" font-size="10" font-family="sans-serif">${escapeXml(node.data.description)}</text>`);
    }

    ports.forEach((p, idx) => {
      const py = ny + headerH + idx * rowH + rowH / 2;
      const isLeft = p.direction === 'in';
      const hx = isLeft ? nx : nx + nw;
      lines.push(`<circle cx="${hx}" cy="${py}" r="4" fill="#f59e0b" stroke="#141619" stroke-width="1.5"/>`);
      const textX = isLeft ? nx + 12 : nx + nw - 12;
      const anchor = isLeft ? 'start' : 'end';
      lines.push(
        `<text x="${textX}" y="${py + 3}" fill="#d1d5db" font-size="10" font-family="monospace" text-anchor="${anchor}">${escapeXml(`${p.name} (${p.connectorType})`)}</text>`
      );
    });
  }

  lines.push('</svg>');
  return lines.join('\n');
}

export async function renderDiagramOffscreenPNG(diagram: DiagramDocument): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (diagram.nodes.length === 0) return null;
  const { ox, oy, w, h } = computeDiagramBounds(diagram);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#141619';
  ctx.fillRect(0, 0, w, h);

  // Edges connected to exact port handles
  for (const edge of diagram.edges) {
    const src = diagram.nodes.find((n) => n.id === edge.source);
    const dst = diagram.nodes.find((n) => n.id === edge.target);
    if (!src || !dst) continue;
    const p1 = getDiagramPortCoords(src, edge.sourceHandle || edge.data?.sourcePortId, ox, oy, 'right');
    const p2 = getDiagramPortCoords(dst, edge.targetHandle || edge.data?.targetPortId, ox, oy, 'left');
    const sp = src.data.ports.find((p) => p.id === (edge.sourceHandle || edge.data?.sourcePortId));
    const tp = dst.data.ports.find((p) => p.id === (edge.targetHandle || edge.data?.targetPortId));
    const compat = checkPortCompatibility(sp, tp);
    const color =
      compat.status === 'incompatible'
        ? '#ef4444'
        : compat.status === 'adapter'
        ? '#f59e0b'
        : edge.data?.color || '#14b8a6';
    const routeType = edge.data?.routeType ?? 'bezier';
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    if (compat.status === 'adapter') ctx.setLineDash([6, 3]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    let endFromX = mx;
    let endFromY = my;
    let startToX = mx;
    let startToY = my;
    if (routeType === 'straight') {
      ctx.lineTo(p2.x, p2.y);
      endFromX = p1.x;
      endFromY = p1.y;
      startToX = p2.x;
      startToY = p2.y;
    } else if (routeType === 'smoothstep') {
      ctx.lineTo(mx, p1.y);
      ctx.lineTo(mx, p2.y);
      ctx.lineTo(p2.x, p2.y);
      endFromX = mx;
      endFromY = p2.y;
      startToX = mx;
      startToY = p1.y;
    } else {
      const c1x = p1.x + Math.max(45, Math.abs(p2.x - p1.x) * 0.4);
      const c2x = p2.x - Math.max(45, Math.abs(p2.x - p1.x) * 0.4);
      ctx.bezierCurveTo(c1x, p1.y, c2x, p2.y, p2.x, p2.y);
      endFromX = c2x;
      endFromY = p2.y;
      startToX = c1x;
      startToY = p1.y;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    drawCanvasArrowhead(ctx, endFromX, endFromY, p2.x, p2.y, color, 8);
    if (edge.data?.direction === 'bi') {
      drawCanvasArrowhead(ctx, startToX, startToY, p1.x, p1.y, color, 8);
    }

    const labelText = [
      edge.data?.label,
      edge.data?.cableType,
      edge.data?.channel ? `CH ${edge.data.channel}` : '',
      compat.status === 'adapter' ? 'ADAPT.' : compat.status === 'incompatible' ? 'INCOMPATIBLE' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (labelText) {
      const bw = Math.min(220, Math.max(96, labelText.length * 6.3 + 16));
      ctx.fillStyle = '#1b1e23';
      ctx.strokeStyle = color;
      ctx.fillRect(mx - bw / 2, my - 9, bw, 18);
      ctx.strokeRect(mx - bw / 2, my - 9, bw, 18);
      ctx.fillStyle = '#e5e7eb';
      ctx.font = '500 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, mx, my, bw - 8);
    }
  }

  for (const node of diagram.nodes) {
    const nx = ox + node.position.x;
    const ny = oy + node.position.y;
    const nw = node.data.width || 220;
    const ports = node.data.ports || [];
    const headerH = node.data.description && node.data.kind !== 'circle' ? 46 : 36;
    const rowH = 22;
    const nh = Math.max(node.data.height || 120, headerH + ports.length * rowH + 14);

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

    if (node.data.description && node.data.kind !== 'circle') {
      ctx.fillStyle = '#9ca3af';
      ctx.font = '400 10px sans-serif';
      ctx.fillText(node.data.description, nx + 10, ny + 26, nw - 20);
    }

    ctx.font = '500 10px monospace';
    ctx.textBaseline = 'middle';
    ports.forEach((p, idx) => {
      const py = ny + headerH + idx * rowH + rowH / 2;
      const isLeft = p.direction === 'in';
      const hx = isLeft ? nx : nx + nw;

      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(hx, py, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#d1d5db';
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.fillText(`${p.name} (${p.connectorType})`, isLeft ? nx + 10 : nx + nw - 10, py, nw - 24);
    });
  }

  return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
}

export async function exportDiagramToPDF(diagram: DiagramDocument): Promise<void> {
  const rendered = await renderDiagramOffscreenPNG(diagram);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;

  doc.setFontSize(14);
  doc.setTextColor(20, 22, 25);
  doc.text(`Diagrama técnico: ${diagram.name}`, margin, 14);

  let tableStartY = 22;
  if (rendered && rendered.dataUrl) {
    const availW = pageW - margin * 2;
    const availH = pageH - 65;
    const ratio = Math.min(availW / rendered.width, availH / rendered.height);
    const drawW = rendered.width * ratio;
    const drawH = rendered.height * ratio;
    doc.addImage(rendered.dataUrl, 'PNG', margin + (availW - drawW) / 2, 20, drawW, drawH);
    tableStartY = 24 + drawH;
  }

  if (diagram.edges.length > 0) {
    if (tableStartY > pageH - 42) {
      doc.addPage();
      tableStartY = 18;
    }
    autoTable(doc, {
      startY: tableStartY,
      margin: { left: margin, right: margin },
      styles: { fontSize: 8.5, cellPadding: 2 },
      headStyles: { fillColor: [20, 22, 25], textColor: [245, 158, 11] },
      head: [['Origen', 'Puerto Origen', 'Destino', 'Puerto Destino', 'Cable', 'Canal', 'Long. (m)', 'Etiqueta']],
      body: diagram.edges.map((e) => {
        const src = diagram.nodes.find((n) => n.id === e.source);
        const dst = diagram.nodes.find((n) => n.id === e.target);
        const sp = src?.data.ports.find((p) => p.id === (e.sourceHandle || e.data.sourcePortId));
        const tp = dst?.data.ports.find((p) => p.id === (e.targetHandle || e.data.targetPortId));
        return [
          src?.data.label ?? e.source,
          sp?.name ?? '-',
          dst?.data.label ?? e.target,
          tp?.name ?? '-',
          e.data.cableType,
          e.data.channel || '-',
          String(e.data.lengthMeters || 0),
          e.data.label || '-',
        ];
      }),
    });
  }

  const safe = (diagram.name || 'Diagrama').replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`${safe}.pdf`);
}

export function exportInputListToXLSX(rows: InputChannelRow[], customCols: string[], filename: string): void {
  const data = rows.map((r) => {
    if (r.rowType === 'section') {
      const secRow: Record<string, string> = {
        CH: '---',
        Instrumento: r.instrument || 'SECCIÓN',
        Músico: '',
        Micrófono: '',
        Modelo: '',
        Tipo: '',
        DI: '',
        Pie: '',
        Conexión: '',
        'Phantom 48V': '',
        'Stage Position': '',
        Monitor: '',
        Observaciones: r.notes || '',
      };
      for (const c of customCols) secRow[c] = '';
      return secRow;
    }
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
    if (r.rowType === 'section') {
      const line = ['---', r.instrument || 'SECCIÓN', '', '', '', '', '', '', '', '', '', '', r.notes || '', ...customCols.map(() => '')];
      csvLines.push(line.map(escape).join(','));
      continue;
    }
    const line = [
      r.ch, r.instrument, r.musician, r.micBrand, r.model, r.micType, r.di, r.stand, r.connection,
      r.phantom48v ? 'Sí' : 'No', r.stagePosition, r.monitor, r.notes,
      ...customCols.map((c) => r.customFields?.[c] ?? ''),
    ];
    csvLines.push(line.map(escape).join(','));
  }
  downloadTextFile(csvLines.join('\n'), filename.endsWith('.csv') ? filename : `${filename}.csv`, 'text/csv;charset=utf-8;');
}

export async function importInputListFromSpreadsheet(
  file: File,
  existingCustomCols: string[] = []
): Promise<{ rows: Omit<InputChannelRow, 'id'>[]; detectedCustomColumns: string[] }> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return parseSpreadsheetJsonToInputRows(json, existingCustomCols);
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
  const bottomLimit = pageH - 20;
  const tocEntries: { title: string; page: number }[] = [];

  let y = 22;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 22;
    }
  };

  const readTableFinalY = (fallback: number): number => {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
    return typeof finalY === 'number' && Number.isFinite(finalY) ? finalY : fallback;
  };

  const hasCover = sections.includes('cover');
  const nonCoverSections = sections.filter((s) => s !== 'cover');
  const includeToc = nonCoverSections.length >= 2;

  // 1. COVER
  if (hasCover) {
    doc.setFillColor(20, 22, 25);
    doc.rect(0, 0, pageW, pageH, 'F');
    doc.setFillColor(245, 158, 11);
    doc.rect(margin, 28, 28, 2.5, 'F');

    if (project.technicalRider.logoDataUrl) {
      try {
        const props = doc.getImageProperties(project.technicalRider.logoDataUrl);
        const maxLogo = 34;
        const ratio = Math.min(maxLogo / Math.max(1, props.width), maxLogo / Math.max(1, props.height));
        const lw = props.width * ratio;
        const lh = props.height * ratio;
        doc.addImage(project.technicalRider.logoDataUrl, props.fileType || 'PNG', pageW - margin - lw, 22, lw, lh);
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

    if (nonCoverSections.length > 0) {
      doc.addPage();
      y = 22;
    }
  }

  let tocPageNumber: number | null = null;
  if (includeToc) {
    tocPageNumber = doc.getNumberOfPages();
    doc.addPage();
    y = 22;
  }

  const addSectionHeader = (title: string) => {
    ensureSpace(26);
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

  for (const sec of nonCoverSections) {
    if (sec === 'general') {
      addSectionHeader(L.generalData);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: 20 },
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
      y = readTableFinalY(y) + 10;
    }

    if (sec === 'system') {
      addSectionHeader(L.systemSpecs);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: 20 },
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
      y = readTableFinalY(y) + 10;
    }

    if (sec === 'stageplot') {
      ensureSpace(105);
      addSectionHeader(L.stagePlot);
      const rendered = stagePlotPngOverride
        ? { dataUrl: stagePlotPngOverride, width: 1000, height: 700 }
        : await renderStagePlotOffscreenPNG(project.stagePlot);
      if (rendered.dataUrl) {
        const maxImgW = pageW - margin * 2;
        const maxAvailH = Math.min(125, bottomLimit - y);
        const ratio = Math.min(maxImgW / Math.max(1, rendered.width), maxAvailH / Math.max(1, rendered.height));
        const imgW = rendered.width * ratio;
        const imgH = rendered.height * ratio;
        doc.addImage(rendered.dataUrl, 'PNG', margin + (maxImgW - imgW) / 2, y, imgW, imgH);
        y += imgH + 10;
      }
    }

    if (sec === 'inputlist') {
      ensureSpace(35);
      addSectionHeader(L.inputList);
      const customCols = project.inputListCustomColumns || [];
      const colSpanCount = 9 + customCols.length;
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: 20 },
        styles: { fontSize: customCols.length > 0 ? 7.2 : 8, cellPadding: 2 },
        headStyles: { fillColor: [20, 22, 25], textColor: [245, 158, 11] },
        head: [['CH', 'Instrumento', 'Micrófono / Modelo', 'DI', 'Pie', 'Conexión', '48V', 'Posición', 'Monitor', ...customCols]],
        body: project.inputList.map((r) => {
          if (r.rowType === 'section') {
            return [
              {
                content: r.instrument || 'SECCIÓN',
                colSpan: colSpanCount,
                styles: {
                  fillColor: [39, 44, 54],
                  textColor: [245, 158, 11],
                  fontStyle: 'bold',
                },
              },
            ];
          }
          return [
            r.ch,
            r.instrument,
            [r.micBrand, r.model].filter(Boolean).join(' ') || '-',
            r.di || '-',
            r.stand || '-',
            r.connection || '-',
            r.phantom48v ? '48V' : '-',
            r.stagePosition || '-',
            r.monitor || '-',
            ...customCols.map((c) => r.customFields?.[c] || '-'),
          ];
        }),
      });
      y = readTableFinalY(y) + 10;
    }

    if (sec === 'diagrams') {
      ensureSpace(55);
      addSectionHeader(L.diagrams);
      for (const diag of project.diagrams) {
        const img = await renderDiagramOffscreenPNG(diag);
        if (img && img.dataUrl) {
          const maxImgW = pageW - margin * 2;
          const aspect = img.height / Math.max(1, img.width);
          const imgH = Math.min(88, maxImgW * aspect);
          const imgW = imgH / Math.max(0.01, aspect);
          ensureSpace(imgH + 16);
          doc.setFontSize(10);
          doc.setTextColor(30, 34, 42);
          doc.text(diag.name, margin, y);
          y += 4;
          doc.addImage(img.dataUrl, 'PNG', margin + (maxImgW - imgW) / 2, y, imgW, imgH);
          y += imgH + 6;
        }
        if (diag.edges.length > 0) {
          ensureSpace(24);
          autoTable(doc, {
            startY: y,
            margin: { left: margin, right: margin, bottom: 20 },
            styles: { fontSize: 8, cellPadding: 2 },
            headStyles: { fillColor: [30, 34, 42] },
            head: [['Origen', 'Destino', 'Cable', 'Canal', 'Long.', 'Etiqueta']],
            body: diag.edges.map((e) => {
              const src = diag.nodes.find((n) => n.id === e.source)?.data.label ?? e.source;
              const dst = diag.nodes.find((n) => n.id === e.target)?.data.label ?? e.target;
              return [src, dst, e.data.cableType, e.data.channel || '-', `${e.data.lengthMeters || 0} m`, e.data.label || '-'];
            }),
          });
          y = readTableFinalY(y) + 8;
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
          margin: { left: margin, right: margin, bottom: 20 },
          styles: { fontSize: 9, cellPadding: 2.5 },
          headStyles: { fillColor: [30, 34, 42] },
          columnStyles: { 0: { fontStyle: 'bold', cellWidth: 55 } },
          head: [['Apartado', 'Especificación']],
          body: riderRows,
        });
        y = readTableFinalY(y) + 8;
      }
      // Also embed attached section images proportionally
      for (const rsec of project.technicalRider.sections) {
        if (!rsec.imageDataUrl) continue;
        try {
          const props = doc.getImageProperties(rsec.imageDataUrl);
          const maxW = pageW - margin * 2;
          const maxH = 65;
          const ratio = Math.min(maxW / Math.max(1, props.width), maxH / Math.max(1, props.height));
          const dw = props.width * ratio;
          const dh = props.height * ratio;
          ensureSpace(dh + 14);
          doc.setFontSize(9.5);
          doc.setTextColor(45, 50, 58);
          doc.text(rsec.title, margin, y);
          y += 4;
          doc.addImage(rsec.imageDataUrl, props.fileType || 'PNG', margin, y, dw, dh);
          y += dh + 6;
        } catch {
          // ignore unreadable image
        }
      }
    }

    if (sec === 'hospitality') {
      ensureSpace(35);
      addSectionHeader(L.hospitalityRider);
      const hosp = project.hospitalityRider;
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: 20 },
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
      y = readTableFinalY(y) + 6;
      if (hosp.items.length > 0) {
        ensureSpace(24);
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin, bottom: 20 },
          styles: { fontSize: 8.5, cellPadding: 2 },
          headStyles: { fillColor: [30, 34, 42] },
          head: [['Categoría', 'Elemento', 'Cant.', 'Unidad', 'Responsable', 'Estado']],
          body: hosp.items.map((i) => [i.category, i.item, String(i.quantity), i.unit, i.responsible || '-', i.status]),
        });
        y = readTableFinalY(y) + 10;
      }
    }

    if (sec === 'inventory') {
      ensureSpace(35);
      addSectionHeader(L.inventory);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: 20 },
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
      y = readTableFinalY(y) + 10;
    }

    if (sec === 'observations') {
      ensureSpace(25);
      addSectionHeader(L.observations);
      doc.setFontSize(10);
      doc.setTextColor(45, 50, 58);
      const obsLines = doc.splitTextToSize(project.metadata.observations || 'Sin observaciones adicionales.', pageW - margin * 2);
      for (const line of obsLines) {
        ensureSpace(7);
        doc.text(line, margin, y);
        y += 5;
      }
      y += 6;
    }
  }

  // Render TOC on reserved page if enabled
  if (tocPageNumber !== null) {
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
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 && hasCover) continue;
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
