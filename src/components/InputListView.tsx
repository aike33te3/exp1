import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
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
  FolderPlus,
  Hash,
  MapPin,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createUid } from '../data/templates';
import type { InputChannelRow, StageFlowProject, StageShape, UILanguage } from '../types/stageflow';
import { detectInputListIssues, nextAvailableChannel } from '../utils/calculations';
import {
  exportInputListToCSV,
  exportInputListToXLSX,
  importInputListFromSpreadsheet,
} from '../utils/exporters';
import {
  applyCellRangeBatchUpdate,
  applyRectangularCellPaste,
  extractCellRangeTSV,
  normalizeCellRange,
  parseTSVToInputRows,
  rowsToTSV,
  type CellRangeRect,
} from '../utils/inputListLogic';

interface InputListViewProps {
  project: StageFlowProject;
  lang: UILanguage;
  onUpdateProject: (next: StageFlowProject) => void;
  onLocateStageShape: (shapeId: string) => void;
}

type SortField = 'ch' | 'instrument' | 'musician' | 'connection' | 'stagePosition';

const TEXT_FIELDS_LEFT = [
  'instrument',
  'musician',
  'micBrand',
  'model',
  'micType',
  'di',
  'stand',
  'connection',
] as const;

interface InputListRowItemProps {
  row: InputChannelRow;
  rowIdx: number;
  customCols: string[];
  isSelected: boolean;
  warnings: string[];
  stageShapes: StageShape[];
  normRange: CellRangeRect | null;
  onToggleSelect: (id: string, checked: boolean) => void;
  onMoveRow: (id: string, delta: number) => void;
  onUpdateCell: <K extends keyof InputChannelRow>(id: string, field: K, val: InputChannelRow[K]) => void;
  onUpdateCustomField: (id: string, col: string, val: string) => void;
  onLocateStageShape: (shapeId: string) => void;
  onCellMouseDown: (e: React.MouseEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => void;
  onCellFocus: (rowIdx: number, colIdx: number) => void;
  onCellKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => void;
}

const InputListRowItem = memo(function InputListRowItem({
  row,
  rowIdx,
  customCols,
  isSelected,
  warnings,
  stageShapes,
  normRange,
  onToggleSelect,
  onMoveRow,
  onUpdateCell,
  onUpdateCustomField,
  onLocateStageShape,
  onCellMouseDown,
  onCellFocus,
  onCellKeyDown,
}: InputListRowItemProps) {
  const isCellSelected = (colIdx: number) =>
    normRange !== null &&
    rowIdx >= normRange.r1 &&
    rowIdx <= normRange.r2 &&
    colIdx >= normRange.c1 &&
    colIdx <= normRange.c2;

  if (row.rowType === 'section') {
    const colSpanAfterActions = 14 + customCols.length;
    return (
      <tr className="border-b border-amber-500/30 bg-amber-500/10 dark:bg-[#232833]">
        <td className="px-2 py-1 text-center border-r border-neutral-200 dark:border-neutral-800">
          <input
            type="checkbox"
            aria-label={`Seleccionar sección ${row.instrument || rowIdx + 1}`}
            checked={isSelected}
            onChange={(e) => onToggleSelect(row.id, e.target.checked)}
          />
        </td>
        <td className="px-1 py-1 text-center border-r border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center justify-center gap-0.5">
            <button
              type="button"
              onClick={() => onMoveRow(row.id, -1)}
              className="p-0.5 text-neutral-500 hover:text-neutral-200"
              aria-label={`Subir sección ${rowIdx + 1}`}
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onMoveRow(row.id, 1)}
              className="p-0.5 text-neutral-500 hover:text-neutral-200"
              aria-label={`Bajar sección ${rowIdx + 1}`}
            >
              <ArrowDown className="w-3 h-3" />
            </button>
          </div>
        </td>
        <td colSpan={colSpanAfterActions} className="px-2 py-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-500 shrink-0">
              GRUPO / SECCIÓN
            </span>
            <input
              type="text"
              value={row.instrument}
              aria-label={`Título de sección ${rowIdx + 1}`}
              placeholder="Ej. BATERÍA / PERCUSIÓN, METALES, ESCENARIO B..."
              data-row-idx={rowIdx}
              data-col-idx={1}
              onKeyDown={(e) => onCellKeyDown(e, rowIdx, 1)}
              onChange={(e) => onUpdateCell(row.id, 'instrument', e.target.value)}
              className="flex-1 bg-transparent font-semibold text-amber-400 focus:outline-none focus:bg-amber-500/10 px-1.5 py-0.5 rounded"
            />
          </div>
        </td>
      </tr>
    );
  }

  const hasDup = warnings.some((w) => w.includes('duplicado'));
  // Column indices for keyboard navigation & range selection:
  // 0: ch, 1..8: TEXT_FIELDS_LEFT, 9: stagePosition, 10: monitor, 11: notes, 12+: customCols

  return (
    <tr
      style={row.color ? { backgroundColor: `${row.color}18` } : undefined}
      className={`border-b border-neutral-200 dark:border-[#232730] hover:bg-neutral-200/50 dark:hover:bg-[#1d2128] ${
        hasDup ? 'bg-red-500/10' : ''
      }`}
    >
      <td className="px-2 py-1 text-center border-r border-neutral-200 dark:border-neutral-800">
        <input
          type="checkbox"
          aria-label={`Seleccionar canal ${row.ch}`}
          checked={isSelected}
          onChange={(e) => onToggleSelect(row.id, e.target.checked)}
        />
      </td>
      <td className="px-1 py-1 text-center border-r border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center justify-center gap-0.5">
          <button
            type="button"
            onClick={() => onMoveRow(row.id, -1)}
            className="p-0.5 text-neutral-500 hover:text-neutral-200"
            aria-label={`Subir fila ${row.ch}`}
          >
            <ArrowUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onMoveRow(row.id, 1)}
            className="p-0.5 text-neutral-500 hover:text-neutral-200"
            aria-label={`Bajar fila ${row.ch}`}
          >
            <ArrowDown className="w-3 h-3" />
          </button>
        </div>
      </td>

      <td
        className={`p-0 border-r border-neutral-200 dark:border-neutral-800 ${
          isCellSelected(0) ? 'bg-amber-500/15 ring-1 ring-inset ring-amber-400/70' : ''
        }`}
      >
        <div className="flex items-center">
          <input
            type="text"
            value={row.ch}
            aria-label={`Canal fila ${rowIdx + 1}`}
            data-row-idx={rowIdx}
            data-col-idx={0}
            onMouseDown={(e) => onCellMouseDown(e, rowIdx, 0)}
            onFocus={() => onCellFocus(rowIdx, 0)}
            onKeyDown={(e) => onCellKeyDown(e, rowIdx, 0)}
            onChange={(e) => onUpdateCell(row.id, 'ch', e.target.value)}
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

      {TEXT_FIELDS_LEFT.map((field, fIdx) => {
        const colIdx = 1 + fIdx;
        return (
          <td
            key={field}
            className={`p-0 border-r border-neutral-200 dark:border-neutral-800 ${
              isCellSelected(colIdx) ? 'bg-amber-500/15 ring-1 ring-inset ring-amber-400/70' : ''
            }`}
          >
            <input
              type="text"
              value={row[field]}
              aria-label={`${field} canal ${row.ch}`}
              data-row-idx={rowIdx}
              data-col-idx={colIdx}
              onMouseDown={(e) => onCellMouseDown(e, rowIdx, colIdx)}
              onFocus={() => onCellFocus(rowIdx, colIdx)}
              onKeyDown={(e) => onCellKeyDown(e, rowIdx, colIdx)}
              onChange={(e) => onUpdateCell(row.id, field, e.target.value)}
              className="w-full bg-transparent px-2 py-1.5 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:bg-amber-500/10"
            />
          </td>
        );
      })}

      <td className="px-2 py-1 text-center border-r border-neutral-200 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => onUpdateCell(row.id, 'phantom48v', !row.phantom48v)}
          aria-label={`48V canal ${row.ch}`}
          className={`rounded px-2 py-0.5 text-[10px] font-mono font-semibold ${
            row.phantom48v
              ? 'bg-red-500/20 text-red-400 border border-red-500/40'
              : 'text-neutral-500 hover:bg-neutral-800'
          }`}
        >
          {row.phantom48v ? '+48V' : '-'}
        </button>
      </td>

      <td
        className={`p-0 border-r border-neutral-200 dark:border-neutral-800 ${
          isCellSelected(9) ? 'bg-amber-500/15 ring-1 ring-inset ring-amber-400/70' : ''
        }`}
      >
        <input
          type="text"
          value={row.stagePosition}
          aria-label={`Stage Position canal ${row.ch}`}
          data-row-idx={rowIdx}
          data-col-idx={9}
          onMouseDown={(e) => onCellMouseDown(e, rowIdx, 9)}
          onFocus={() => onCellFocus(rowIdx, 9)}
          onKeyDown={(e) => onCellKeyDown(e, rowIdx, 9)}
          onChange={(e) => onUpdateCell(row.id, 'stagePosition', e.target.value)}
          className="w-full bg-transparent px-2 py-1.5 focus:outline-none focus:bg-amber-500/10"
        />
      </td>
      <td
        className={`p-0 border-r border-neutral-200 dark:border-neutral-800 ${
          isCellSelected(10) ? 'bg-amber-500/15 ring-1 ring-inset ring-amber-400/70' : ''
        }`}
      >
        <input
          type="text"
          value={row.monitor}
          aria-label={`Monitor canal ${row.ch}`}
          data-row-idx={rowIdx}
          data-col-idx={10}
          onMouseDown={(e) => onCellMouseDown(e, rowIdx, 10)}
          onFocus={() => onCellFocus(rowIdx, 10)}
          onKeyDown={(e) => onCellKeyDown(e, rowIdx, 10)}
          onChange={(e) => onUpdateCell(row.id, 'monitor', e.target.value)}
          className="w-full bg-transparent px-2 py-1.5 focus:outline-none focus:bg-amber-500/10"
        />
      </td>

      <td className="px-1.5 py-1 border-r border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-1">
          <select
            aria-label={`Vincular Stage Plot canal ${row.ch}`}
            value={row.linkedStageShapeId || ''}
            onChange={(e) => onUpdateCell(row.id, 'linkedStageShapeId', e.target.value || undefined)}
            className="flex-1 min-w-0 bg-transparent text-[11px] border border-neutral-700/50 rounded px-1 py-0.5"
          >
            <option value="">Sin vincular</option>
            {stageShapes.map((s) => (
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
              aria-label={`Localizar ${row.instrument || row.ch} en Stage Plot`}
              className="p-1 rounded text-teal-400 hover:bg-teal-500/15"
            >
              <MapPin className="w-3 h-3" />
            </button>
          )}
        </div>
      </td>

      <td
        className={`p-0 border-r border-neutral-200 dark:border-neutral-800 ${
          isCellSelected(11) ? 'bg-amber-500/15 ring-1 ring-inset ring-amber-400/70' : ''
        }`}
      >
        <input
          type="text"
          value={row.notes}
          aria-label={`Observaciones canal ${row.ch}`}
          data-row-idx={rowIdx}
          data-col-idx={11}
          onMouseDown={(e) => onCellMouseDown(e, rowIdx, 11)}
          onFocus={() => onCellFocus(rowIdx, 11)}
          onKeyDown={(e) => onCellKeyDown(e, rowIdx, 11)}
          onChange={(e) => onUpdateCell(row.id, 'notes', e.target.value)}
          className="w-full bg-transparent px-2 py-1.5 focus:outline-none focus:bg-amber-500/10"
        />
      </td>

      {customCols.map((c, cIdx) => {
        const colIdx = 12 + cIdx;
        return (
          <td
            key={c}
            className={`p-0 border-r border-neutral-200 dark:border-neutral-800 ${
              isCellSelected(colIdx) ? 'bg-amber-500/15 ring-1 ring-inset ring-amber-400/70' : ''
            }`}
          >
            <input
              type="text"
              value={row.customFields?.[c] ?? ''}
              aria-label={`${c} canal ${row.ch}`}
              data-row-idx={rowIdx}
              data-col-idx={colIdx}
              onMouseDown={(e) => onCellMouseDown(e, rowIdx, colIdx)}
              onFocus={() => onCellFocus(rowIdx, colIdx)}
              onKeyDown={(e) => onCellKeyDown(e, rowIdx, colIdx)}
              onChange={(e) => onUpdateCustomField(row.id, c, e.target.value)}
              className="w-full bg-transparent px-2 py-1.5 focus:outline-none focus:bg-amber-500/10"
            />
          </td>
        );
      })}

      <td className="px-2 py-1 text-center">
        <input
          type="color"
          aria-label={`Color canal ${row.ch}`}
          value={row.color || '#1f242c'}
          onChange={(e) => onUpdateCell(row.id, 'color', e.target.value)}
          className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
        />
      </td>
    </tr>
  );
});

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
  const [activeCell, setActiveCell] = useState<{ rowIdx: number; colIdx: number } | null>(null);
  const [selectionRange, setSelectionRange] = useState<CellRangeRect | null>(null);
  const [batchValue, setBatchValue] = useState('');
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

  const tableRef = useRef<HTMLTableElement | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;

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
          r.notes.toLowerCase().includes(q) ||
          Object.values(r.customFields || {}).some((v) => v.toLowerCase().includes(q))
      );
    }
    if (filterMode === '48v') {
      list = list.filter((r) => r.rowType !== 'section' && r.phantom48v);
    } else if (filterMode === 'issues') {
      list = list.filter((r) => r.rowType !== 'section' && Boolean(report.rowWarnings[r.id]?.length));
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

  const normRange = useMemo(
    () => (selectionRange ? normalizeCellRange(selectionRange) : null),
    [selectionRange]
  );

  const selectedCellCount = useMemo(() => {
    if (!normRange) return 0;
    return (normRange.r2 - normRange.r1 + 1) * (normRange.c2 - normRange.c1 + 1);
  }, [normRange]);

  const setRows = useCallback(
    (nextRows: InputChannelRow[]) => {
      onUpdateProject({ ...projectRef.current, inputList: nextRows });
    },
    [onUpdateProject]
  );

  const updateCell = useCallback(
    <K extends keyof InputChannelRow>(id: string, field: K, val: InputChannelRow[K]) => {
      const curr = projectRef.current;
      onUpdateProject({
        ...curr,
        inputList: curr.inputList.map((r) => (r.id === id ? { ...r, [field]: val } : r)),
      });
    },
    [onUpdateProject]
  );

  const updateCustomField = useCallback(
    (id: string, col: string, val: string) => {
      const curr = projectRef.current;
      onUpdateProject({
        ...curr,
        inputList: curr.inputList.map((r) =>
          r.id === id ? { ...r, customFields: { ...(r.customFields || {}), [col]: val } } : r
        ),
      });
    },
    [onUpdateProject]
  );

  const handleToggleSelect = useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const handleMoveRow = useCallback(
    (id: string, delta: number) => {
      const currRows = projectRef.current.inputList;
      const idx = currRows.findIndex((r) => r.id === id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= currRows.length) return;
      const copy = [...currRows];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      setRows(copy);
    },
    [setRows]
  );

  const totalTextCols = 12 + customCols.length;
  const displayedLenRef = useRef(displayedRows.length);
  displayedLenRef.current = displayedRows.length;

  const activeCellRef = useRef(activeCell);
  activeCellRef.current = activeCell;
  const selectionRangeRef = useRef(selectionRange);
  selectionRangeRef.current = selectionRange;

  const handleCellMouseDown = useCallback(
    (e: React.MouseEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => {
      if (e.shiftKey && activeCellRef.current) {
        e.preventDefault();
        const anchor = activeCellRef.current;
        setSelectionRange({ r1: anchor.rowIdx, c1: anchor.colIdx, r2: rowIdx, c2: colIdx });
        return;
      }
      setActiveCell({ rowIdx, colIdx });
      setSelectionRange({ r1: rowIdx, c1: colIdx, r2: rowIdx, c2: colIdx });
    },
    []
  );

  const handleCellFocus = useCallback((rowIdx: number, colIdx: number) => {
    setActiveCell((prev) => {
      if (!prev) {
        setSelectionRange({ r1: rowIdx, c1: colIdx, r2: rowIdx, c2: colIdx });
        return { rowIdx, colIdx };
      }
      return prev;
    });
  }, []);

  const handleCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => {
      if (e.key === 'Escape') {
        setSelectionRange(null);
        setActiveCell({ rowIdx, colIdx });
        return;
      }

      if (e.shiftKey && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const anchor = activeCellRef.current ?? { rowIdx, colIdx };
        const currRange = selectionRangeRef.current ?? {
          r1: anchor.rowIdx,
          c1: anchor.colIdx,
          r2: rowIdx,
          c2: colIdx,
        };
        let nextR2 = currRange.r2;
        let nextC2 = currRange.c2;
        if (e.key === 'ArrowDown') nextR2 = Math.min(displayedLenRef.current - 1, nextR2 + 1);
        if (e.key === 'ArrowUp') nextR2 = Math.max(0, nextR2 - 1);
        if (e.key === 'ArrowRight') nextC2 = Math.min(totalTextCols - 1, nextC2 + 1);
        if (e.key === 'ArrowLeft') nextC2 = Math.max(0, nextC2 - 1);
        setActiveCell(anchor);
        setSelectionRange({ r1: anchor.rowIdx, c1: anchor.colIdx, r2: nextR2, c2: nextC2 });
        return;
      }

      let targetRow = rowIdx;
      let targetCol = colIdx;
      const inputEl = e.currentTarget;

      if (e.key === 'Tab') {
        e.preventDefault();
        if (e.shiftKey) {
          if (colIdx > 0) targetCol = colIdx - 1;
          else if (rowIdx > 0) {
            targetRow = rowIdx - 1;
            targetCol = totalTextCols - 1;
          } else return;
        } else {
          if (colIdx + 1 < totalTextCols) targetCol = colIdx + 1;
          else if (rowIdx + 1 < displayedLenRef.current) {
            targetRow = rowIdx + 1;
            targetCol = 0;
          } else return;
        }
      } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
        if (rowIdx + 1 < displayedLenRef.current) {
          targetRow = rowIdx + 1;
        } else {
          return;
        }
      } else if (e.key === 'ArrowUp') {
        if (rowIdx - 1 >= 0) {
          targetRow = rowIdx - 1;
        } else {
          return;
        }
      } else if (e.key === 'ArrowRight') {
        const atEnd =
          inputEl.selectionStart === inputEl.value.length &&
          inputEl.selectionEnd === inputEl.value.length;
        if (!atEnd || colIdx + 1 >= totalTextCols) return;
        targetCol = colIdx + 1;
      } else if (e.key === 'ArrowLeft') {
        const atStart = inputEl.selectionStart === 0 && inputEl.selectionEnd === 0;
        if (!atStart || colIdx - 1 < 0) return;
        targetCol = colIdx - 1;
      } else {
        return;
      }

      const nextInput = tableRef.current?.querySelector<HTMLInputElement>(
        `input[data-row-idx="${targetRow}"][data-col-idx="${targetCol}"]`
      );
      if (nextInput) {
        e.preventDefault();
        setActiveCell({ rowIdx: targetRow, colIdx: targetCol });
        setSelectionRange({ r1: targetRow, c1: targetCol, r2: targetRow, c2: targetCol });
        nextInput.focus();
        nextInput.select();
      }
    },
    [totalTextCols]
  );

  const handleAddRow = () => {
    const newRow: InputChannelRow = {
      id: createUid('ch'),
      rowType: 'channel',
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
      customFields: {},
    };
    setRows([...rows, newRow]);
  };

  const handleAddSectionRow = () => {
    const newSec: InputChannelRow = {
      id: createUid('sec'),
      rowType: 'section',
      ch: '',
      instrument: 'NUEVA SECCIÓN / GRUPO',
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
    setRows([...rows, newSec]);
  };

  const handleDuplicateSelected = () => {
    if (selectedIds.size === 0) return;
    let nextCh = Number(nextAvailableChannel(rows));
    const additions: InputChannelRow[] = [];
    for (const r of rows) {
      if (selectedIds.has(r.id)) {
        additions.push({
          ...r,
          id: createUid('ch'),
          ch: r.rowType === 'section' ? '' : String(nextCh++),
          customFields: r.customFields ? { ...r.customFields } : {},
        });
      }
    }
    setRows([...rows, ...additions]);
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    setRows(rows.filter((r) => !selectedIds.has(r.id)));
    setSelectedIds(new Set());
  };

  const handleAutoNumber = () => {
    let chNum = 1;
    setRows(
      rows.map((r) => (r.rowType === 'section' ? r : { ...r, ch: String(chNum++) }))
    );
    setStatusBanner('Canales renumerados automáticamente (1..' + (chNum - 1) + ').');
  };

  const handleApplyBatchToSelection = (overrideValue?: string) => {
    const val = overrideValue !== undefined ? overrideValue : batchValue;
    const displayedIds = displayedRows.map((r) => r.id);
    if (normRange && selectedCellCount > 1) {
      setRows(applyCellRangeBatchUpdate(rows, displayedIds, normRange, customCols, val));
      setStatusBanner(`Aplicado "${val}" a ${selectedCellCount} celdas seleccionadas.`);
      return;
    }
    if (selectedIds.size > 0 && activeCell) {
      const targetRows = rows.filter((r) => selectedIds.has(r.id));
      const rangeForRows: CellRangeRect = {
        r1: 0,
        c1: activeCell.colIdx,
        r2: displayedRows.length - 1,
        c2: activeCell.colIdx,
      };
      const selectedDisplayedIds = displayedRows.map((r) => (selectedIds.has(r.id) ? r.id : ''));
      setRows(applyCellRangeBatchUpdate(rows, selectedDisplayedIds, rangeForRows, customCols, val));
      setStatusBanner(`Aplicado "${val}" a ${targetRows.length} filas seleccionadas.`);
    }
  };

  const handleBatchPhantom = (val: boolean) => {
    const targetIds = new Set<string>(selectedIds);
    if (targetIds.size === 0 && normRange) {
      for (let r = normRange.r1; r <= normRange.r2; r++) {
        if (displayedRows[r]) targetIds.add(displayedRows[r].id);
      }
    }
    if (targetIds.size === 0) return;
    setRows(
      rows.map((r) =>
        targetIds.has(r.id) && r.rowType !== 'section' ? { ...r, phantom48v: val } : r
      )
    );
    setStatusBanner(`Phantom +48V ${val ? 'activado' : 'desactivado'} en ${targetIds.size} filas.`);
  };

  const handleCopyTSV = async () => {
    if (normRange && selectedCellCount > 1 && selectedIds.size === 0) {
      const rectTsv = extractCellRangeTSV(displayedRows, customCols, normRange);
      try {
        await navigator.clipboard.writeText(rectTsv);
        setStatusBanner(`Copiado rango de ${selectedCellCount} celdas al portapapeles.`);
      } catch {
        setStatusBanner('No se pudo acceder al portapapeles del navegador.');
      }
      return;
    }
    const targets = selectedIds.size > 0 ? rows.filter((r) => selectedIds.has(r.id)) : displayedRows;
    const tsv = rowsToTSV(targets, customCols, true);
    try {
      await navigator.clipboard.writeText(tsv);
      setStatusBanner(`Copiadas ${targets.length} filas al portapapeles (con cabeceras y columnas personalizadas).`);
    } catch {
      setStatusBanner('No se pudo acceder al portapapeles del navegador.');
    }
  };

  const handlePasteTSV = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return;
      const firstLine = text.trim().split(/\r?\n/)[0] || '';
      const looksLikeFullTable = /^ch\t/i.test(firstLine) || /^canal\t/i.test(firstLine);

      if (!looksLikeFullTable && activeCell && displayedRows.length > 0 && normRange && (selectedCellCount > 1 || firstLine.split('\t').length < 6)) {
        const { nextRows, updatedCells } = applyRectangularCellPaste(
          rows,
          displayedRows.map((r) => r.id),
          normRange.r1,
          normRange.c1,
          text,
          customCols
        );
        if (updatedCells > 0) {
          setRows(nextRows);
          setStatusBanner(`Pegado rectangular aplicado en ${updatedCells} celdas.`);
          return;
        }
      }

      const { rows: imported, detectedCustomCols } = parseTSVToInputRows(
        text,
        Number(nextAvailableChannel(rows)),
        customCols,
        () => createUid('ch')
      );
      const mergedCustomCols = Array.from(new Set([...customCols, ...detectedCustomCols]));
      onUpdateProject({
        ...project,
        inputList: [...rows, ...imported],
        inputListCustomColumns: mergedCustomCols,
      });
      setStatusBanner(`Pegadas ${imported.length} filas nuevas.`);
    } catch {
      setStatusBanner('Permiso de portapapeles denegado o vacío.');
    }
  };

  const handleTableCopy = (e: React.ClipboardEvent<HTMLTableElement>) => {
    if (normRange && selectedCellCount > 1) {
      e.preventDefault();
      const rectTsv = extractCellRangeTSV(displayedRows, customCols, normRange);
      e.clipboardData.setData('text/plain', rectTsv);
      setStatusBanner(`Copiado rango de ${selectedCellCount} celdas al portapapeles.`);
    }
  };

  const handleTablePaste = (e: React.ClipboardEvent<HTMLTableElement>) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    const isMultiCellPaste = text.includes('\t') || text.includes('\n');
    if (!isMultiCellPaste || !activeCell) return;
    const firstLine = text.trim().split(/\r?\n/)[0] || '';
    if (/^ch\t/i.test(firstLine) || /^canal\t/i.test(firstLine)) return;

    e.preventDefault();
    const startR = normRange ? normRange.r1 : activeCell.rowIdx;
    const startC = normRange ? normRange.c1 : activeCell.colIdx;
    const { nextRows, updatedCells } = applyRectangularCellPaste(
      rows,
      displayedRows.map((r) => r.id),
      startR,
      startC,
      text,
      customCols
    );
    if (updatedCells > 0) {
      setRows(nextRows);
      setStatusBanner(`Pegado rectangular aplicado en ${updatedCells} celdas.`);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { rows: parsedRows, detectedCustomColumns } = await importInputListFromSpreadsheet(
        file,
        customCols
      );
      const newRows: InputChannelRow[] = parsedRows.map((p) => ({ ...p, id: createUid('ch') }));
      const mergedCustomCols = Array.from(new Set([...customCols, ...detectedCustomColumns]));
      onUpdateProject({
        ...project,
        inputList: [...rows, ...newRows],
        inputListCustomColumns: mergedCustomCols,
      });
      setStatusBanner(
        `Importados ${newRows.length} canales desde ${file.name}${
          detectedCustomColumns.length > 0
            ? ` (+${detectedCustomColumns.length} columnas personalizadas)`
            : ''
        }.`
      );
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

  const handleRemoveCustomColumn = (colName: string) => {
    onUpdateProject({
      ...project,
      inputListCustomColumns: customCols.filter((c) => c !== colName),
    });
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
            onClick={handleAddSectionRow}
            className="flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-500 hover:bg-amber-500/20"
            title="Insertar separador / grupo de canales"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>+ Separador / Grupo</span>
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
            title="Copiar rango de celdas o filas seleccionadas (TSV)"
            aria-label="Copiar filas TSV"
          >
            <ClipboardCopy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handlePasteTSV}
            className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
            title="Pegar celdas o filas desde Excel / portapapeles"
            aria-label="Pegar filas TSV"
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
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddCustomColumn();
              }}
              placeholder="+ Columna personalizada"
              aria-label="Nueva columna personalizada"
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
              aria-label="Nombre de plantilla Input List"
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

      {/* Contextual Batch Multi-Cell / Multi-Row Edit Bar */}
      {(selectedCellCount > 1 || selectedIds.size > 0) && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-amber-400">
            Edición múltiple (
            {selectedCellCount > 1 ? `${selectedCellCount} celdas` : `${selectedIds.size} filas`})
          </span>
          <input
            type="text"
            value={batchValue}
            onChange={(e) => setBatchValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleApplyBatchToSelection();
            }}
            placeholder="Valor para aplicar a selección..."
            aria-label="Valor para edición múltiple"
            className="w-52 rounded border border-amber-500/40 bg-[#141619] px-2 py-0.5 text-xs text-neutral-100"
          />
          <button
            type="button"
            onClick={() => handleApplyBatchToSelection()}
            className="rounded bg-amber-600 hover:bg-amber-500 px-2.5 py-0.5 text-[11px] font-semibold text-white"
          >
            Aplicar a selección
          </button>
          {selectedCellCount > 1 && (
            <button
              type="button"
              onClick={() => handleApplyBatchToSelection('')}
              className="rounded border border-neutral-600 px-2 py-0.5 text-[11px] text-neutral-300 hover:bg-neutral-800"
            >
              Limpiar celdas
            </button>
          )}
          <div className="flex items-center gap-1 border-l border-amber-500/30 pl-2">
            <button
              type="button"
              onClick={() => handleBatchPhantom(true)}
              className="rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-400 hover:bg-red-500/20"
            >
              +48V Sí
            </button>
            <button
              type="button"
              onClick={() => handleBatchPhantom(false)}
              className="rounded border border-neutral-600 px-2 py-0.5 text-[11px] text-neutral-300 hover:bg-neutral-800"
            >
              +48V No
            </button>
          </div>
          {selectedCellCount > 1 && (
            <button
              type="button"
              onClick={() => setSelectionRange(null)}
              className="ml-auto text-[11px] text-neutral-400 hover:text-neutral-100"
            >
              Esc · Quitar rango
            </button>
          )}
        </div>
      )}

      {/* Spreadsheet Grid */}
      <div className="flex-1 overflow-auto">
        <table
          ref={tableRef}
          onCopy={handleTableCopy}
          onPaste={handleTablePaste}
          className="w-full border-collapse text-xs"
        >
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
                      aria-label={`Ajustar anchura ${col.label}`}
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
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate">{c}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomColumn(c)}
                      title={`Eliminar columna ${c}`}
                      aria-label={`Eliminar columna ${c}`}
                      className="text-neutral-500 hover:text-red-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </th>
              ))}
              <th className="w-14 px-2 py-2 text-center font-semibold">Color</th>
            </tr>
          </thead>

          <tbody>
            {displayedRows.map((row, rowIdx) => (
              <InputListRowItem
                key={row.id}
                row={row}
                rowIdx={rowIdx}
                customCols={customCols}
                isSelected={selectedIds.has(row.id)}
                warnings={report.rowWarnings[row.id] || []}
                stageShapes={project.stagePlot.shapes}
                normRange={normRange}
                onToggleSelect={handleToggleSelect}
                onMoveRow={handleMoveRow}
                onUpdateCell={updateCell}
                onUpdateCustomField={updateCustomField}
                onLocateStageShape={onLocateStageShape}
                onCellMouseDown={handleCellMouseDown}
                onCellFocus={handleCellFocus}
                onCellKeyDown={handleCellKeyDown}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

