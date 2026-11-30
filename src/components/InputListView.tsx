import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Download,
  Hash,
  MapPin,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { createUid } from '../data/templates';
import type { InputChannelRow, StageFlowProject, UILanguage } from '../types/stageflow';
import { detectInputListIssues, nextAvailableChannel } from '../utils/calculations';
import {
  exportInputListToCSV,
  exportInputListToXLSX,
  importInputListFromSpreadsheet,
} from '../utils/exporters';

interface InputListViewProps {
  project: StageFlowProject;
  lang: UILanguage;
  onUpdateProject: (next: StageFlowProject) => void;
  onLocateStageShape: (shapeId: string) => void;
}

type SortField = 'ch' | 'instrument' | 'musician' | 'connection' | 'stagePosition';

export const InputListView: React.FC<InputListViewProps> = ({
  project,
  lang,
  onUpdateProject,
  onLocateStageShape,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | '48v' | 'issues'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [newColName, setNewColName] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [colWidths, setColWidths] = useState<Record<string, number>>({
    ch: 52,
    instrument: 150,
    musician: 92,
    micBrand: 86,
    model: 128,
    micType: 84,
    di: 82,
    stand: 88,
    connection: 84,
    stagePosition: 102,
    monitor: 90,
    notes: 130,
  });

  const ca = lang === 'ca';
  const rows = project.inputList;
  const customCols = project.inputListCustomColumns || [];
  const report = useMemo(() => detectInputListIssues(rows), [rows]);

  const displayedRows = useMemo(() => {
    let list = [...rows];
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (r) =>
          r.ch.toLowerCase().includes(q) ||
          r.instrument.toLowerCase().includes(q) ||
          r.musician.toLowerCase().includes(q) ||
          r.micBrand.toLowerCase().includes(q) ||
          r.model.toLowerCase().includes(q) ||
          r.connection.toLowerCase().includes(q) ||
          r.notes.toLowerCase().includes(q)
      );
    }
    if (filterMode === '48v') {
      list = list.filter((r) => r.phantom48v);
    } else if (filterMode === 'issues') {
      list = list.filter((r) => Boolean(report.rowWarnings[r.id]?.length));
    }

    if (sortField) {
      list.sort((a, b) => {
        if (sortField === 'ch') {
          const na = parseInt(a.ch, 10);
          const nb = parseInt(b.ch, 10);
          if (!Number.isNaN(na) && !Number.isNaN(nb)) {
            return sortAsc ? na - nb : nb - na;
          }
        }
        return sortAsc
          ? a[sortField].localeCompare(b[sortField])
          : b[sortField].localeCompare(a[sortField]);
      });
    }
    return list;
  }, [rows, search, filterMode, sortField, sortAsc, report.rowWarnings]);

  const setRows = (nextRows: InputChannelRow[]) => {
    onUpdateProject({ ...project, inputList: nextRows });
  };

  const updateCell = <K extends keyof InputChannelRow>(id: string, field: K, val: InputChannelRow[K]) => {
    setRows(rows.map((r) => (r.id === id ? { ...r, [field]: val } : r)));
  };

  const updateCustomField = (id: string, col: string, val: string) => {
    setRows(
      rows.map((r) =>
        r.id === id ? { ...r, customFields: { ...(r.customFields || {}), [col]: val } } : r
      )
    );
  };

  const handleAddRow = () => {
    const newRow: InputChannelRow = {
      id: createUid('ch'),
      ch: nextAvailableChannel(rows),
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
    };
    setRows([...rows, newRow]);
  };

  const handleDuplicateSelected = () => {
    if (selectedIds.size === 0) return;
    let nextCh = Number(nextAvailableChannel(rows));
    const additions: InputChannelRow[] = [];
    for (const r of rows) {
      if (selectedIds.has(r.id)) {
        additions.push({ ...r, id: createUid('ch'), ch: String(nextCh++) });
      }
    }
    setRows([...rows, ...additions]);
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    setRows(rows.filter((r) => !selectedIds.has(r.id)));
    setSelectedIds(new Set());
  };

  const handleMoveRow = (id: string, delta: number) => {
    const idx = rows.findIndex((r) => r.id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= rows.length) return;
    const copy = [...rows];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setRows(copy);
  };

  const handleAutoNumber = () => {
    setRows(rows.map((r, i) => ({ ...r, ch: String(i + 1) })));
    setStatusBanner('Canales renumerados automáticamente (1..' + rows.length + ').');
  };

  const handleCopyTSV = async () => {
    const targets = selectedIds.size > 0 ? rows.filter((r) => selectedIds.has(r.id)) : displayedRows;
    const tsv = targets
      .map((r) =>
        [
          r.ch, r.instrument, r.musician, r.micBrand, r.model, r.micType, r.di,
          r.stand, r.connection, r.phantom48v ? '48V' : 'No', r.stagePosition, r.monitor, r.notes,
        ].join('\t')
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      setStatusBanner(`Copiadas ${targets.length} filas al portapapeles (formato compatible Excel).`);
    } catch {
      setStatusBanner('No se pudo acceder al portapapeles del navegador.');
    }
  };

  const handlePasteTSV = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return;
      const lines = text.trim().split(/\r?\n/);
      let nextCh = Number(nextAvailableChannel(rows));
      const imported: InputChannelRow[] = lines.map((line) => {
        const c = line.split('\t');
        return {
          id: createUid('ch'),
          ch: c[0]?.trim() || String(nextCh++),
          instrument: c[1] ?? '',
          musician: c[2] ?? '',
          micBrand: c[3] ?? '',
          model: c[4] ?? '',
          micType: c[5] ?? '',
          di: c[6] ?? '',
          stand: c[7] ?? '',
          connection: c[8] ?? '',
          phantom48v: ['sí', 'si', 'yes', '48v', 'true', '1'].includes((c[9] ?? '').toLowerCase().trim()),
          stagePosition: c[10] ?? '',
          monitor: c[11] ?? '',
          notes: c[12] ?? '',
        };
      });
      setRows([...rows, ...imported]);
      setStatusBanner(`Pegadas ${imported.length} filas nuevas.`);
    } catch {
      setStatusBanner('Permiso de portapapeles denegado o vacío.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await importInputListFromSpreadsheet(file);
      const newRows: InputChannelRow[] = parsed.map((p) => ({ ...p, id: createUid('ch') }));
      setRows([...rows, ...newRows]);
      setStatusBanner(`Importados ${newRows.length} canales desde ${file.name}.`);
    } catch {
      setStatusBanner('Error al leer la hoja de cálculo.');
    }
    e.target.value = '';
  };

  const handleAddCustomColumn = () => {
    const name = newColName.trim();
    if (!name || customCols.includes(name)) return;
    onUpdateProject({
      ...project,
      inputListCustomColumns: [...customCols, name],
    });
    setNewColName('');
  };

  const handleSaveTemplate = () => {
    const name = templateName.trim();
    if (!name) return;
    const tpl = {
      id: createUid('iltpl'),
      name,
      rows: rows.map(({ id: _id, ...rest }) => rest),
    };
    onUpdateProject({
      ...project,
      inputListTemplates: [...(project.inputListTemplates || []), tpl],
    });
    setTemplateName('');
    setStatusBanner(`Plantilla "${name}" guardada en el proyecto.`);
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-neutral-100 dark:bg-[#141619]">
      {/* Spreadsheet Toolbar */}
      <div className="border-b border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAddRow}
            className="flex items-center gap-1 rounded bg-amber-600 hover:bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{ca ? 'Afegir canal' : 'Añadir canal'}</span>
          </button>
          <button
            type="button"
            onClick={handleDuplicateSelected}
            disabled={selectedIds.size === 0}
            className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1.5 text-xs disabled:opacity-40 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicar</span>
          </button>
          <button
            type="button"
            onClick={handleDeleteSelected}
            disabled={selectedIds.size === 0}
            className="flex items-center gap-1 rounded border border-red-500/40 px-2 py-1.5 text-xs text-red-400 disabled:opacity-40 hover:bg-red-500/10"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar</span>
          </button>
          <button
            type="button"
            onClick={handleAutoNumber}
            className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
            title="Numerar canales secuencialmente 1..N"
          >
            <Hash className="w-3.5 h-3.5" />
            <span>Numerar 1..N</span>
          </button>
          <button
            type="button"
            onClick={handleCopyTSV}
            className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
            title="Copiar filas seleccionadas (TSV)"
          >
            <ClipboardCopy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handlePasteTSV}
            className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
            title="Pegar filas desde Excel / portapapeles"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar canal, instrumento, micro..."
              className="w-48 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] pl-7 pr-2 py-1 text-xs"
            />
          </div>
          <div className="flex items-center rounded border border-neutral-300 dark:border-neutral-700 overflow-hidden">
            {[
              { id: 'all', label: `Todos (${rows.length})` },
              { id: '48v', label: `48V (${rows.filter((r) => r.phantom48v).length})` },
              { id: 'issues', label: `Avisos (${Object.keys(report.rowWarnings).length})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id as 'all' | '48v' | 'issues')}
                className={`px-2 py-1 text-[11px] font-medium ${
                  filterMode === f.id
                    ? 'bg-amber-600 text-white'
                    : 'bg-transparent text-neutral-500 hover:text-neutral-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <label className="cursor-pointer flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <Upload className="w-3.5 h-3.5" />
            <span>XLSX/CSV</span>
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleImportFile} />
          </label>
          <button
            type="button"
            onClick={() => exportInputListToXLSX(rows, customCols, `${project.metadata.showName}_InputList`)}
            className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Download className="w-3.5 h-3.5" /> XLSX
          </button>
          <button
            type="button"
            onClick={() => exportInputListToCSV(rows, customCols, `${project.metadata.showName}_InputList`)}
            className="rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            CSV
          </button>
        </div>
      </div>

      {/* Validation & Custom Columns / Templates Bar */}
      <div className="border-b border-neutral-200 dark:border-[#2a2f38] bg-neutral-50 dark:bg-[#171a20] px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          {report.duplicateCount > 0 && (
            <span className="flex items-center gap-1 text-red-400 font-medium">
              <AlertCircle className="w-3.5 h-3.5" />
              Canales duplicados: {report.duplicateChannels.join(', ')}
            </span>
          )}
          {report.incompleteCount > 0 && (
            <span className="text-amber-400">
              {report.incompleteCount} canales con datos por completar
            </span>
          )}
          {statusBanner && <span className="text-teal-400">{statusBanner}</span>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="+ Columna personalizada"
              className="w-36 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141619] px-2 py-0.5 text-[11px]"
            />
            <button
              type="button"
              onClick={handleAddCustomColumn}
              className="rounded bg-neutral-200 dark:bg-neutral-800 px-2 py-0.5 hover:bg-amber-600 hover:text-white"
            >
              Añadir
            </button>
          </div>
          <div className="flex items-center gap-1 border-l border-neutral-700 pl-2">
            <input
              type="text"
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="Nombre plantilla..."
              className="w-32 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141619] px-2 py-0.5 text-[11px]"
            />
            <button
              type="button"
              onClick={handleSaveTemplate}
              className="flex items-center gap-1 rounded bg-neutral-200 dark:bg-neutral-800 px-2 py-0.5 hover:bg-teal-600 hover:text-white"
            >
              <Bookmark className="w-3 h-3" /> Guardar
            </button>
            {(project.inputListTemplates?.length ?? 0) > 0 && (
              <select
                aria-label="Cargar plantilla de Input List"
                defaultValue=""
                onChange={(e) => {
                  const tpl = project.inputListTemplates.find((t) => t.id === e.target.value);
                  if (tpl) {
                    setRows(tpl.rows.map((r) => ({ ...r, id: createUid('ch') })));
                    setStatusBanner(`Cargada plantilla "${tpl.name}".`);
                  }
                }}
                className="rounded border border-neutral-700 bg-[#141619] px-1.5 py-0.5 text-[11px]"
              >
                <option value="">Cargar plantilla...</option>
                {project.inputListTemplates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>

      {/* Spreadsheet Grid */}
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-neutral-200 dark:bg-[#1e2229] text-neutral-700 dark:text-neutral-300 border-b border-neutral-300 dark:border-neutral-700">
            <tr>
              <th className="w-8 px-2 py-2 text-center border-r border-neutral-300 dark:border-neutral-800">
                <input
                  type="checkbox"
                  aria-label="Seleccionar todos"
                  checked={displayedRows.length > 0 && displayedRows.every((r) => selectedIds.has(r.id))}
                  onChange={(e) => {
                    if (e.target.checked) setSelectedIds(new Set(displayedRows.map((r) => r.id)));
                    else setSelectedIds(new Set());
                  }}
                />
              </th>
              <th className="w-14 px-1 py-2 text-center border-r border-neutral-300 dark:border-neutral-800">Orden</th>
              {[
                { key: 'ch', label: 'CH', sortable: true },
                { key: 'instrument', label: 'Instrumento', sortable: true },
                { key: 'musician', label: 'Músico', sortable: true },
                { key: 'micBrand', label: 'Micrófono', sortable: false },
                { key: 'model', label: 'Modelo', sortable: false },
                { key: 'micType', label: 'Tipo', sortable: false },
                { key: 'di', label: 'DI', sortable: false },
                { key: 'stand', label: 'Pie', sortable: false },
                { key: 'connection', label: 'Conexión', sortable: true },
              ].map((col) => (
                <th
                  key={col.key}
                  style={{ minWidth: colWidths[col.key] || 110 }}
                  className="px-2 py-2 text-left font-semibold border-r border-neutral-300 dark:border-neutral-800 select-none"
                >
                  <div className="flex items-center justify-between gap-1">
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => handleSort(col.key as SortField)}
                        className="flex items-center gap-1 hover:text-amber-400"
                      >
                        <span>{col.label}</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    ) : (
                      <span>{col.label}</span>
                    )}
                    <button
                      type="button"
                      title="Ampliar anchura"
                      onClick={() =>
                        setColWidths((w) => ({
                          ...w,
                          [col.key]: (w[col.key] || 110) > 200 ? 110 : (w[col.key] || 110) + 30,
                        }))
                      }
                      className="text-[10px] text-neutral-500 hover:text-neutral-200 px-0.5"
                    >
                      ↔
                    </button>
                  </div>
                </th>
              ))}
              <th className="w-16 px-2 py-2 text-center font-semibold border-r border-neutral-300 dark:border-neutral-800">
                48V
              </th>
              <th style={{ minWidth: colWidths.stagePosition }} className="px-2 py-2 text-left font-semibold border-r border-neutral-300 dark:border-neutral-800">
                Stage Position
              </th>
              <th style={{ minWidth: colWidths.monitor }} className="px-2 py-2 text-left font-semibold border-r border-neutral-300 dark:border-neutral-800">
                Monitor
              </th>
              <th className="min-w-[140px] px-2 py-2 text-left font-semibold border-r border-neutral-300 dark:border-neutral-800">
                Stage Plot
              </th>
              <th style={{ minWidth: colWidths.notes }} className="px-2 py-2 text-left font-semibold border-r border-neutral-300 dark:border-neutral-800">
                Observaciones
              </th>
              {customCols.map((c) => (
                <th key={c} className="min-w-[120px] px-2 py-2 text-left font-semibold border-r border-neutral-300 dark:border-neutral-800">
                  {c}
                </th>
              ))}
              <th className="w-14 px-2 py-2 text-center font-semibold">Color</th>
            </tr>
          </thead>

          <tbody>
            {displayedRows.map((row) => {
              const warnings = report.rowWarnings[row.id] || [];
              const hasDup = warnings.some((w) => w.includes('duplicado'));
              return (
                <tr
                  key={row.id}
                  style={row.color ? { backgroundColor: `${row.color}18` } : undefined}
                  className={`border-b border-neutral-200 dark:border-[#232730] hover:bg-neutral-200/50 dark:hover:bg-[#1d2128] ${
                    hasDup ? 'bg-red-500/10' : ''
                  }`}
                >
                  <td className="px-2 py-1 text-center border-r border-neutral-200 dark:border-neutral-800">
                    <input
                      type="checkbox"
                      aria-label={`Seleccionar canal ${row.ch}`}
                      checked={selectedIds.has(row.id)}
                      onChange={(e) => {
                        const next = new Set(selectedIds);
                        if (e.target.checked) next.add(row.id);
                        else next.delete(row.id);
                        setSelectedIds(next);
                      }}
                    />
                  </td>
                  <td className="px-1 py-1 text-center border-r border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center justify-center gap-0.5">
                      <button type="button" onClick={() => handleMoveRow(row.id, -1)} className="p-0.5 text-neutral-500 hover:text-neutral-200" aria-label="Subir fila">
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => handleMoveRow(row.id, 1)} className="p-0.5 text-neutral-500 hover:text-neutral-200" aria-label="Bajar fila">
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </td>

                  <td className="p-0 border-r border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center">
                      <input
                        type="text"
                        value={row.ch}
                        aria-label="CH"
                        onChange={(e) => updateCell(row.id, 'ch', e.target.value)}
                        className={`w-full bg-transparent px-2 py-1.5 font-mono tabular-nums font-semibold focus:outline-none focus:bg-amber-500/10 ${
                          hasDup ? 'text-red-400' : 'text-amber-500'
                        }`}
                      />
                      {warnings.length > 0 && (
                        <span title={warnings.join(' · ')} className="pr-1 text-amber-400">
                          <AlertCircle className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </td>

                  {(
                    [
                      'instrument',
                      'musician',
                      'micBrand',
                      'model',
                      'micType',
                      'di',
                      'stand',
                      'connection',
                    ] as const
                  ).map((field) => (
                    <td key={field} className="p-0 border-r border-neutral-200 dark:border-neutral-800">
                      <input
                        type="text"
                        value={row[field]}
                        onChange={(e) => updateCell(row.id, field, e.target.value)}
                        className="w-full bg-transparent px-2 py-1.5 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                  ))}

                  <td className="px-2 py-1 text-center border-r border-neutral-200 dark:border-neutral-800">
                    <button
                      type="button"
                      onClick={() => updateCell(row.id, 'phantom48v', !row.phantom48v)}
                      className={`rounded px-2 py-0.5 text-[10px] font-mono font-semibold ${
                        row.phantom48v
                          ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                          : 'text-neutral-500 hover:bg-neutral-800'
                      }`}
                    >
                      {row.phantom48v ? '+48V' : '-'}
                    </button>
                  </td>

                  <td className="p-0 border-r border-neutral-200 dark:border-neutral-800">
                    <input
                      type="text"
                      value={row.stagePosition}
                      onChange={(e) => updateCell(row.id, 'stagePosition', e.target.value)}
                      className="w-full bg-transparent px-2 py-1.5 focus:outline-none focus:bg-amber-500/10"
                    />
                  </td>
                  <td className="p-0 border-r border-neutral-200 dark:border-neutral-800">
                    <input
                      type="text"
                      value={row.monitor}
                      onChange={(e) => updateCell(row.id, 'monitor', e.target.value)}
                      className="w-full bg-transparent px-2 py-1.5 focus:outline-none focus:bg-amber-500/10"
                    />
                  </td>

                  {/* Link to Stage Plot shape */}
                  <td className="px-1.5 py-1 border-r border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center gap-1">
                      <select
                        value={row.linkedStageShapeId || ''}
                        onChange={(e) => updateCell(row.id, 'linkedStageShapeId', e.target.value || undefined)}
                        className="flex-1 min-w-0 bg-transparent text-[11px] border border-neutral-700/50 rounded px-1 py-0.5"
                      >
                        <option value="">Sin vincular</option>
                        {project.stagePlot.shapes.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      {row.linkedStageShapeId && (
                        <button
                          type="button"
                          onClick={() => onLocateStageShape(row.linkedStageShapeId!)}
                          title="Localizar en Stage Plot"
                          className="p-1 rounded text-teal-400 hover:bg-teal-500/15"
                        >
                          <MapPin className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>

                  <td className="p-0 border-r border-neutral-200 dark:border-neutral-800">
                    <input
                      type="text"
                      value={row.notes}
                      onChange={(e) => updateCell(row.id, 'notes', e.target.value)}
                      className="w-full bg-transparent px-2 py-1.5 focus:outline-none focus:bg-amber-500/10"
                    />
                  </td>

                  {customCols.map((c) => (
                    <td key={c} className="p-0 border-r border-neutral-200 dark:border-neutral-800">
                      <input
                        type="text"
                        value={row.customFields?.[c] ?? ''}
                        onChange={(e) => updateCustomField(row.id, c, e.target.value)}
                        className="w-full bg-transparent px-2 py-1.5 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                  ))}

                  <td className="px-2 py-1 text-center">
                    <input
                      type="color"
                      value={row.color || '#1f242c'}
                      onChange={(e) => updateCell(row.id, 'color', e.target.value)}
                      className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
