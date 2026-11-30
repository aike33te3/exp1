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
    const customFields: Record<string, string> = {};
    customColHeaders.forEach((colName, idx) => {
      const val = c[STANDARD_HEADERS.length + idx];
      if (val !== undefined && val !== '') {
        customFields[colName] = val;
      }
    });

    return {
      id: uidFn(),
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

    const customFields: Record<string, string> = {};
    for (const col of allCustomCols) {
      const match = Object.keys(row).find((rk) => rk.trim() === col);
      if (match && row[match] !== undefined && String(row[match]) !== '') {
        customFields[col] = String(row[match]);
      }
    }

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
