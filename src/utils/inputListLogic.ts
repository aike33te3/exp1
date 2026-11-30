import type { InputChannelRow } from '../types/stageflow';

const STANDARD_HEADERS = [
  'CH',
  'Instrumento',
  'Músico',
  'Micrófono',
  'Modelo',
  'Tipo',
  'DI',
  'Pie',
  'Conexión',
  'Phantom 48V',
  'Stage Position',
  'Monitor',
  'Observaciones',
];

const KNOWN_ALIASES = new Set([
  'ch',
  'canal',
  'channel',
  'instrumento',
  'instrument',
  'fuente',
  'source',
  'músico',
  'musico',
  'musician',
  'artista',
  'micrófono',
  'microfono',
  'mic',
  'marca',
  'modelo',
  'model',
  'tipo',
  'type',
  'di',
  'pie',
  'stand',
  'conexión',
  'conexion',
  'connection',
  'patch',
  'phantom 48v',
  '48v',
  'phantom',
  'stage position',
  'posición',
  'posicion',
  'monitor',
  'monitores',
  'aux',
  'observaciones',
  'notes',
  'notas',
]);

export function parsePhantomBoolean(raw: string): boolean {
  return ['sí', 'si', 'yes', 'true', '1', '48v', 'x'].includes(raw.trim().toLowerCase());
}

export const INPUT_TEXT_COL_FIELDS = [
  'ch',
  'instrument',
  'musician',
  'micBrand',
  'model',
  'micType',
  'di',
  'stand',
  'connection',
  'stagePosition',
  'monitor',
  'notes',
] as const;

export function getInputCellValue(
  row: InputChannelRow,
  colIdx: number,
  customCols: string[]
): string {
  if (colIdx < 0) return '';
  if (colIdx < INPUT_TEXT_COL_FIELDS.length) {
    const field = INPUT_TEXT_COL_FIELDS[colIdx];
    return String(row[field] ?? '');
  }
  const customCol = customCols[colIdx - INPUT_TEXT_COL_FIELDS.length];
  if (!customCol) return '';
  return row.customFields?.[customCol] ?? '';
}

export function setInputCellValue(
  row: InputChannelRow,
  colIdx: number,
  value: string,
  customCols: string[]
): InputChannelRow {
  if (colIdx < 0) return row;
  if (colIdx < INPUT_TEXT_COL_FIELDS.length) {
    const field = INPUT_TEXT_COL_FIELDS[colIdx];
    return { ...row, [field]: value };
  }
  const customCol = customCols[colIdx - INPUT_TEXT_COL_FIELDS.length];
  if (!customCol) return row;
  return {
    ...row,
    customFields: {
      ...(row.customFields || {}),
      [customCol]: value,
    },
  };
}

export interface CellRangeRect {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export function normalizeCellRange(range: CellRangeRect): CellRangeRect {
  return {
    r1: Math.min(range.r1, range.r2),
    c1: Math.min(range.c1, range.c2),
    r2: Math.max(range.r1, range.r2),
    c2: Math.max(range.c1, range.c2),
  };
}

export function extractCellRangeTSV(
  rows: InputChannelRow[],
  customCols: string[],
  range: CellRangeRect
): string {
  const norm = normalizeCellRange(range);
  const lines: string[] = [];
  for (let r = norm.r1; r <= norm.r2; r++) {
    const row = rows[r];
    if (!row) continue;
    const cells: string[] = [];
    for (let c = norm.c1; c <= norm.c2; c++) {
      cells.push(getInputCellValue(row, c, customCols).replace(/[\t\r\n]+/g, ' '));
    }
    lines.push(cells.join('\t'));
  }
  return lines.join('\n');
}

export function applyCellRangeBatchUpdate(
  allRows: InputChannelRow[],
  displayedRowIds: string[],
  range: CellRangeRect,
  customCols: string[],
  value: string
): InputChannelRow[] {
  const norm = normalizeCellRange(range);
  const targetIds = new Set<string>();
  for (let r = norm.r1; r <= norm.r2; r++) {
    const id = displayedRowIds[r];
    if (id) targetIds.add(id);
  }
  if (targetIds.size === 0) return allRows;

  return allRows.map((row) => {
    if (!targetIds.has(row.id) || row.rowType === 'section') return row;
    let updated = row;
    for (let c = norm.c1; c <= norm.c2; c++) {
      updated = setInputCellValue(updated, c, value, customCols);
    }
    return updated;
  });
}

export type InputListSortField = 'ch' | 'instrument' | 'musician' | 'connection' | 'stagePosition';

/**
 * Sorts Input List channel rows strictly within each section (`rowType === 'section'`),
 * keeping section headers anchored to their own group and preserving relative section order.
 */
export function sortInputRowsPreservingSections(
  rows: InputChannelRow[],
  sortField: InputListSortField,
  sortAsc: boolean
): InputChannelRow[] {
  const compareChannels = (a: InputChannelRow, b: InputChannelRow): number => {
    if (sortField === 'ch') {
      const na = parseInt(a.ch, 10);
      const nb = parseInt(b.ch, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) {
        return sortAsc ? na - nb : nb - na;
      }
    }
    const cmp = a[sortField].localeCompare(b[sortField], undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    return sortAsc ? cmp : -cmp;
  };

  const leadingChannels: InputChannelRow[] = [];
  const groups: { header: InputChannelRow; channels: InputChannelRow[] }[] = [];

  for (const row of rows) {
    if (row.rowType === 'section') {
      groups.push({ header: row, channels: [] });
    } else if (groups.length === 0) {
      leadingChannels.push(row);
    } else {
      groups[groups.length - 1].channels.push(row);
    }
  }

  leadingChannels.sort(compareChannels);
  const result: InputChannelRow[] = [...leadingChannels];
  for (const g of groups) {
    g.channels.sort(compareChannels);
    result.push(g.header, ...g.channels);
  }
  return result;
}

export function applyRectangularCellPaste(
  allRows: InputChannelRow[],
  displayedRowIds: string[],
  startRowIdx: number,
  startColIdx: number,
  tsvText: string,
  customCols: string[]
): { nextRows: InputChannelRow[]; updatedCells: number } {
  const rawLines = tsvText.replace(/\r/g, '').split('\n');
  while (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') {
    rawLines.pop();
  }
  if (rawLines.length === 0) return { nextRows: allRows, updatedCells: 0 };

  const matrix = rawLines.map((line) => line.split('\t'));
  const patchById = new Map<string, { colOffset: number; val: string }[]>();
  const totalCols = INPUT_TEXT_COL_FIELDS.length + customCols.length;
  let updatedCells = 0;

  matrix.forEach((cols, rOffset) => {
    const rowId = displayedRowIds[startRowIdx + rOffset];
    if (!rowId) return;
    const patches: { colOffset: number; val: string }[] = [];
    cols.forEach((val, cOffset) => {
      const targetCol = startColIdx + cOffset;
      if (targetCol < totalCols) {
        patches.push({ colOffset: targetCol, val });
        updatedCells += 1;
      }
    });
    if (patches.length > 0) {
      patchById.set(rowId, patches);
    }
  });

  if (updatedCells === 0) return { nextRows: allRows, updatedCells: 0 };

  const nextRows = allRows.map((row) => {
    const patches = patchById.get(row.id);
    if (!patches || row.rowType === 'section') return row;
    let updated = row;
    for (const p of patches) {
      updated = setInputCellValue(updated, p.colOffset, p.val, customCols);
    }
    return updated;
  });

  return { nextRows, updatedCells };
}

export function rowsToTSV(
  rows: InputChannelRow[],
  customCols: string[],
  includeHeaders = false
): string {
  const lines: string[] = [];
  if (includeHeaders) {
    lines.push([...STANDARD_HEADERS, ...customCols].join('\t'));
  }
  for (const r of rows) {
    const clean = (v: string | undefined) => (v ?? '').replace(/[\t\r\n]+/g, ' ');
    if (r.rowType === 'section') {
      lines.push(['---', clean(r.instrument || 'SECCIÓN'), ...new Array(11 + customCols.length).fill('')].join('\t'));
      continue;
    }
    lines.push(
      [
        clean(r.ch),
        clean(r.instrument),
        clean(r.musician),
        clean(r.micBrand),
        clean(r.model),
        clean(r.micType),
        clean(r.di),
        clean(r.stand),
        clean(r.connection),
        r.phantom48v ? '48V' : 'No',
        clean(r.stagePosition),
        clean(r.monitor),
        clean(r.notes),
        ...customCols.map((c) => clean(r.customFields?.[c] ?? '')),
      ].join('\t')
    );
  }
  return lines.join('\n');
}

export function parseTSVToInputRows(
  tsvText: string,
  startingChannel: number,
  existingCustomCols: string[],
  uidFn: () => string
): { rows: InputChannelRow[]; detectedCustomCols: string[] } {
  const rawLines = tsvText.trim().split(/\r?\n/).filter((l) => l.length > 0);
  if (rawLines.length === 0) return { rows: [], detectedCustomCols: [] };

  const firstCells = rawLines[0].split('\t').map((s) => s.trim());
  const looksLikeHeader =
    firstCells.length >= 2 &&
    (firstCells[0].toLowerCase() === 'ch' || firstCells[0].toLowerCase() === 'canal') &&
    ['instrumento', 'instrument', 'fuente', 'source'].includes((firstCells[1] || '').toLowerCase());

  let customColHeaders = [...existingCustomCols];
  let dataLines = rawLines;

  if (looksLikeHeader) {
    dataLines = rawLines.slice(1);
    const trailingHeaders = firstCells.slice(STANDARD_HEADERS.length).filter(Boolean);
    for (const h of trailingHeaders) {
      if (!customColHeaders.includes(h)) customColHeaders.push(h);
    }
  } else {
    // Check if pasted rows have more columns than 13 + existingCustomCols
    const maxCols = Math.max(...rawLines.map((l) => l.split('\t').length));
    const extraCount = maxCols - STANDARD_HEADERS.length;
    for (let i = customColHeaders.length; i < extraCount; i++) {
      customColHeaders.push(`Extra ${i + 1}`);
    }
  }

  let nextCh = startingChannel;
  const rows: InputChannelRow[] = dataLines.map((line) => {
    const c = line.split('\t');
    if (c[0]?.trim() === '---') {
      return {
        id: uidFn(),
        rowType: 'section',
        ch: '',
        instrument: c[1] ?? 'SECCIÓN',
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
        customFields: {},
      };
    }

    const customFields: Record<string, string> = {};
    customColHeaders.forEach((colName, idx) => {
      const val = c[STANDARD_HEADERS.length + idx];
      if (val !== undefined && val !== '') {
        customFields[colName] = val;
      }
    });

    return {
      id: uidFn(),
      rowType: 'channel',
      ch: c[0]?.trim() || String(nextCh++),
      instrument: c[1] ?? '',
      musician: c[2] ?? '',
      micBrand: c[3] ?? '',
      model: c[4] ?? '',
      micType: c[5] ?? '',
      di: c[6] ?? '',
      stand: c[7] ?? '',
      connection: c[8] ?? '',
      phantom48v: parsePhantomBoolean(c[9] ?? ''),
      stagePosition: c[10] ?? '',
      monitor: c[11] ?? '',
      notes: c[12] ?? '',
      customFields,
    };
  });

  const detectedCustomCols = customColHeaders.filter((c) => !existingCustomCols.includes(c));
  return { rows, detectedCustomCols };
}

export function parseSpreadsheetJsonToInputRows(
  jsonRows: Record<string, unknown>[],
  existingCustomCols: string[] = []
): { rows: Omit<InputChannelRow, 'id'>[]; detectedCustomColumns: string[] } {
  const extraColSet = new Set<string>(existingCustomCols);
  const orderedExtraCols: string[] = [];

  for (const row of jsonRows) {
    for (const key of Object.keys(row)) {
      const trimmed = key.trim();
      if (!trimmed) continue;
      if (!KNOWN_ALIASES.has(trimmed.toLowerCase()) && !extraColSet.has(trimmed)) {
        extraColSet.add(trimmed);
        orderedExtraCols.push(trimmed);
      } else if (!KNOWN_ALIASES.has(trimmed.toLowerCase()) && !orderedExtraCols.includes(trimmed)) {
        orderedExtraCols.push(trimmed);
      }
    }
  }

  const allCustomCols = Array.from(new Set([...existingCustomCols, ...orderedExtraCols]));

  const rows: Omit<InputChannelRow, 'id'>[] = jsonRows.map((row, idx) => {
    const pick = (...keys: string[]) => {
      for (const k of keys) {
        const match = Object.keys(row).find((rk) => rk.toLowerCase().trim() === k.toLowerCase());
        if (match && row[match] !== undefined) return String(row[match]);
      }
      return '';
    };

    const chVal = pick('CH', 'Canal', 'Channel');
    if (chVal.trim() === '---') {
      return {
        rowType: 'section',
        ch: '',
        instrument: pick('Instrumento', 'Instrument', 'Fuente', 'Source') || 'SECCIÓN',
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
        customFields: {},
      };
    }

    const customFields: Record<string, string> = {};
    for (const col of allCustomCols) {
      const match = Object.keys(row).find((rk) => rk.trim() === col);
      if (match && row[match] !== undefined && String(row[match]) !== '') {
        customFields[col] = String(row[match]);
      }
    }

    return {
      rowType: 'channel',
      ch: chVal || String(idx + 1),
      instrument: pick('Instrumento', 'Instrument', 'Fuente', 'Source'),
      musician: pick('Músico', 'Musician', 'Artista'),
      micBrand: pick('Micrófono', 'Microfono', 'Mic', 'Marca'),
      model: pick('Modelo', 'Model'),
      micType: pick('Tipo', 'Type'),
      di: pick('DI'),
      stand: pick('Pie', 'Stand'),
      connection: pick('Conexión', 'Conexion', 'Connection', 'Patch'),
      phantom48v: parsePhantomBoolean(pick('Phantom 48V', '48V', 'Phantom')),
      stagePosition: pick('Stage Position', 'Posición', 'Posicion'),
      monitor: pick('Monitor', 'Monitores', 'Aux'),
      notes: pick('Observaciones', 'Notes', 'Notas'),
      customFields,
    };
  });

  return {
    rows,
    detectedCustomColumns: orderedExtraCols,
  };
}
