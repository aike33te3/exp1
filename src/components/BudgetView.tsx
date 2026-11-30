import React, { useMemo, useState } from 'react';
import { Download, Link, Plus, Trash2 } from 'lucide-react';
import { createUid } from '../data/templates';
import type { BudgetCategory, BudgetItem, StageFlowProject, UILanguage } from '../types/stageflow';
import { calculateBudgetTotals, formatEuroES } from '../utils/calculations';
import { exportBudgetToXLSX } from '../utils/exporters';

const BUDGET_CATEGORIES: BudgetCategory[] = [
  'Material',
  'Alquiler',
  'Transporte',
  'Personal',
  'Dietas',
  'Alojamiento',
  'Gastos adicionales',
];

interface BudgetViewProps {
  project: StageFlowProject;
  lang: UILanguage;
  onUpdateProject: (next: StageFlowProject) => void;
}

export const BudgetView: React.FC<BudgetViewProps> = ({ project, lang, onUpdateProject }) => {
  const [catFilter, setCatFilter] = useState<string>('all');
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const ca = lang === 'ca';
  const items = project.budget;

  const totals = useMemo(() => calculateBudgetTotals(items), [items]);
  const filtered = useMemo(
    () => (catFilter === 'all' ? items : items.filter((b) => b.category === catFilter)),
    [items, catFilter]
  );

  const setItems = (next: BudgetItem[]) => {
    onUpdateProject({ ...project, budget: next });
  };

  const addItem = () => {
    const newItem: BudgetItem = {
      id: createUid('bud'),
      category: 'Alquiler',
      concept: '',
      quantity: 1,
      unitPrice: 0,
      taxRate: 21,
      notes: '',
    };
    setItems([...items, newItem]);
  };

  const updateItem = <K extends keyof BudgetItem>(id: string, key: K, val: BudgetItem[K]) => {
    setItems(items.map((b) => (b.id === id ? { ...b, [key]: val } : b)));
  };

  const handleImportFromInventory = () => {
    const candidates = project.inventory.filter((m) => m.neededQty > 0 && (m.unitPrice > 0 || m.ownership === 'rented'));
    if (candidates.length === 0) {
      setSyncMsg('No hay ítems alquilados o con precio unitario en el inventario.');
      return;
    }
    const existingLinks = new Set(items.map((b) => b.linkedMaterialId).filter(Boolean));
    const additions: BudgetItem[] = [];
    for (const m of candidates) {
      if (existingLinks.has(m.id)) continue;
      additions.push({
        id: createUid('bud'),
        category: m.ownership === 'rented' ? 'Alquiler' : 'Material',
        concept: `${m.name}${m.model ? ` (${m.model})` : ''}`,
        quantity: m.neededQty,
        unitPrice: m.unitPrice,
        taxRate: 21,
        notes: m.supplier ? `Proveedor: ${m.supplier}` : '',
        linkedMaterialId: m.id,
      });
    }
    if (additions.length === 0) {
      setSyncMsg('Todos los equipos del inventario ya están vinculados al presupuesto.');
      return;
    }
    setItems([...items, ...additions]);
    setSyncMsg(`Importadas ${additions.length} partidas desde Inventario.`);
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-neutral-100 dark:bg-[#141619]">
      <div className="border-b border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addItem}
            className="flex items-center gap-1 rounded bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Plus className="w-3.5 h-3.5" /> {ca ? 'Afegir partida' : 'Añadir partida'}
          </button>
          <button
            type="button"
            onClick={handleImportFromInventory}
            className="flex items-center gap-1 rounded border border-teal-500/40 bg-teal-500/10 px-3 py-1.5 text-xs font-medium text-teal-400 hover:bg-teal-500/20"
          >
            <Link className="w-3.5 h-3.5" /> Importar desde Inventario
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1"
          >
            <option value="all">Todas las categorías</option>
            {BUDGET_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => exportBudgetToXLSX(items, `${project.metadata.showName}_Presupuesto`)}
            className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2.5 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Download className="w-3.5 h-3.5" /> XLSX
          </button>
        </div>
      </div>

      {/* Totals Strip */}
      <div className="border-b border-neutral-200 dark:border-[#2a2f38] bg-neutral-50 dark:bg-[#171a20] px-4 py-2 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <span className="text-neutral-500">Base imponible: </span>
            <strong className="font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
              {formatEuroES(totals.subtotal)}
            </strong>
          </div>
          <div>
            <span className="text-neutral-500">Impuestos (IVA): </span>
            <strong className="font-mono tabular-nums text-amber-400">
              {formatEuroES(totals.totalTax)}
            </strong>
          </div>
          <div>
            <span className="text-neutral-500">Total general: </span>
            <strong className="font-mono tabular-nums text-sm text-teal-400">
              {formatEuroES(totals.grandTotal)}
            </strong>
          </div>
        </div>
        {syncMsg && <span className="text-teal-400">{syncMsg}</span>}
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-neutral-200 dark:bg-[#1e2229] text-neutral-700 dark:text-neutral-300 border-b border-neutral-300 dark:border-neutral-700 text-left">
            <tr>
              <th className="px-2.5 py-2 w-40">Categoría</th>
              <th className="px-2.5 py-2">Concepto</th>
              <th className="px-2.5 py-2 w-24 text-right">Cantidad</th>
              <th className="px-2.5 py-2 w-28 text-right">Precio Unit. (€)</th>
              <th className="px-2.5 py-2 w-20 text-right">IVA %</th>
              <th className="px-2.5 py-2 w-28 text-right">Subtotal</th>
              <th className="px-2.5 py-2 w-28 text-right">Total</th>
              <th className="px-2.5 py-2">Observaciones</th>
              <th className="px-2.5 py-2 w-10"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-neutral-500">
                  No hay partidas en el presupuesto. Pulsa «Añadir partida» o importa desde Inventario.
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const sub = item.quantity * item.unitPrice;
                const total = sub * (1 + item.taxRate / 100);
                return (
                  <tr key={item.id} className="border-b border-neutral-200 dark:border-[#232730] hover:bg-neutral-200/40 dark:hover:bg-[#1d2128]">
                    <td className="px-2 py-1">
                      <select
                        value={item.category}
                        onChange={(e) => updateItem(item.id, 'category', e.target.value as BudgetCategory)}
                        className="w-full rounded border border-neutral-700/60 bg-transparent px-1.5 py-1"
                      >
                        {BUDGET_CATEGORIES.map((c) => (
                          <option key={c} value={c} className="bg-[#1a1d23]">{c}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="text"
                        value={item.concept}
                        onChange={(e) => updateItem(item.id, 'concept', e.target.value)}
                        className="w-full bg-transparent px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={item.quantity}
                        onChange={(e) => updateItem(item.id, 'quantity', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full bg-transparent text-right font-mono tabular-nums px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="number"
                        min={0}
                        step={0.01}
                        value={item.unitPrice}
                        onChange={(e) => updateItem(item.id, 'unitPrice', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full bg-transparent text-right font-mono tabular-nums px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={item.taxRate}
                        onChange={(e) => updateItem(item.id, 'taxRate', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full bg-transparent text-right font-mono tabular-nums px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2.5 py-1 text-right font-mono tabular-nums text-neutral-400">
                      {formatEuroES(sub)}
                    </td>
                    <td className="px-2.5 py-1 text-right font-mono tabular-nums font-semibold text-neutral-100">
                      {formatEuroES(total)}
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="text"
                        value={item.notes}
                        onChange={(e) => updateItem(item.id, 'notes', e.target.value)}
                        className="w-full bg-transparent px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((b) => b.id !== item.id))}
                        className="p-1 text-red-400 hover:bg-red-500/15 rounded"
                        aria-label="Eliminar partida"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
