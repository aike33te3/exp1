import React, { useMemo, useState } from 'react';
import { Calculator, Download, Plus, Search, Trash2 } from 'lucide-react';
import { createUid } from '../data/templates';
import type {
  MaterialCategory,
  MaterialItem,
  MaterialOwnership,
  MaterialStatus,
  StageFlowProject,
  UILanguage,
} from '../types/stageflow';
import { calculateAutoMaterialNeeds, calculateMaterialPending, formatEuroES } from '../utils/calculations';
import { exportInventoryToXLSX } from '../utils/exporters';

const MATERIAL_CATEGORIES: MaterialCategory[] = [
  'Microfonía',
  'Pies de micrófono',
  'Cables',
  'Conectores',
  'DI',
  'Altavoces',
  'Subgraves',
  'Monitores',
  'Mesas',
  'Procesadores',
  'Backline',
  'Electricidad',
  'Estructuras',
  'Material auxiliar',
];

interface InventoryViewProps {
  project: StageFlowProject;
  lang: UILanguage;
  onUpdateProject: (next: StageFlowProject) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({ project, lang, onUpdateProject }) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [ownFilter, setOwnFilter] = useState<'all' | 'own' | 'rented'>('all');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const ca = lang === 'ca';

  const items = project.inventory;

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (ownFilter !== 'all' && item.ownership !== ownFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.model.toLowerCase().includes(q) ||
          item.supplier.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, catFilter, ownFilter, search]);

  const setItems = (next: MaterialItem[]) => {
    onUpdateProject({ ...project, inventory: next });
  };

  const addItem = () => {
    const newItem: MaterialItem = {
      id: createUid('mat'),
      category: 'Microfonía',
      name: '',
      model: '',
      neededQty: 1,
      availableQty: 0,
      supplier: '',
      unitPrice: 0,
      ownership: 'own',
      status: 'Pendiente',
      notes: '',
    };
    setItems([...items, newItem]);
  };

  const updateItem = <K extends keyof MaterialItem>(id: string, key: K, val: MaterialItem[K]) => {
    setItems(items.map((m) => (m.id === id ? { ...m, [key]: val } : m)));
  };

  const handleCalculateFromProject = () => {
    const derived = calculateAutoMaterialNeeds(project);
    if (derived.length === 0) {
      setSyncMessage('No se detectaron equipos en Input List, Stage Plot o Diagramas.');
      return;
    }

    const merged = [...items];
    let added = 0;
    let updated = 0;
    for (const d of derived) {
      const existingIdx = merged.findIndex(
        (m) => m.category === d.category && m.name.toLowerCase() === d.name.toLowerCase()
      );
      if (existingIdx >= 0) {
        merged[existingIdx] = {
          ...merged[existingIdx],
          neededQty: Math.max(merged[existingIdx].neededQty, d.neededQty),
          autoSourceTag: d.autoSourceTag,
        };
        updated += 1;
      } else {
        merged.push(d);
        added += 1;
      }
    }
    setItems(merged);
    setSyncMessage(`Cálculo completado: ${added} nuevos ítems añadidos, ${updated} actualizados desde el proyecto.`);
  };

  const totalPending = items.reduce((acc, m) => acc + calculateMaterialPending(m.neededQty, m.availableQty), 0);
  const totalEstimatedValue = items.reduce((acc, m) => acc + m.neededQty * m.unitPrice, 0);

  return (
    <div className="h-full flex flex-col overflow-hidden bg-neutral-100 dark:bg-[#141619]">
      <div className="border-b border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addItem}
            className="flex items-center gap-1 rounded bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Plus className="w-3.5 h-3.5" /> {ca ? 'Afegir material' : 'Añadir material'}
          </button>
          <button
            type="button"
            onClick={handleCalculateFromProject}
            className="flex items-center gap-1.5 rounded border border-teal-500/40 bg-teal-500/10 px-3 py-1.5 text-xs font-medium text-teal-400 hover:bg-teal-500/20"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Calcular desde Stage Plot / Input List</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar equipo, proveedor..."
              className="w-44 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] pl-7 pr-2 py-1"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1"
          >
            <option value="all">Todas las categorías</option>
            {MATERIAL_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={ownFilter}
            onChange={(e) => setOwnFilter(e.target.value as 'all' | 'own' | 'rented')}
            className="rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1"
          >
            <option value="all">Propio y alquilado</option>
            <option value="own">Solo propio</option>
            <option value="rented">Solo alquilado</option>
          </select>
          <button
            type="button"
            onClick={() => exportInventoryToXLSX(items, `${project.metadata.showName}_Inventario`)}
            className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2.5 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Download className="w-3.5 h-3.5" /> XLSX
          </button>
        </div>
      </div>

      {/* Summary bar */}
      <div className="border-b border-neutral-200 dark:border-[#2a2f38] bg-neutral-50 dark:bg-[#171a20] px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 text-neutral-500">
          <span>Ítems: <strong className="text-neutral-200 tabular-nums">{items.length}</strong></span>
          <span>Unidades pendientes: <strong className="text-amber-400 tabular-nums">{totalPending}</strong></span>
          <span>Valoración total: <strong className="text-teal-400 tabular-nums">{formatEuroES(totalEstimatedValue)}</strong></span>
        </div>
        {syncMessage && <span className="text-teal-400">{syncMessage}</span>}
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-neutral-200 dark:bg-[#1e2229] text-neutral-700 dark:text-neutral-300 border-b border-neutral-300 dark:border-neutral-700 text-left">
            <tr>
              <th className="px-2.5 py-2">Categoría</th>
              <th className="px-2.5 py-2">Nombre</th>
              <th className="px-2.5 py-2">Modelo</th>
              <th className="px-2.5 py-2 w-20 text-right">Necesario</th>
              <th className="px-2.5 py-2 w-20 text-right">Disponible</th>
              <th className="px-2.5 py-2 w-20 text-right">Pendiente</th>
              <th className="px-2.5 py-2 w-24">Tipo</th>
              <th className="px-2.5 py-2">Proveedor</th>
              <th className="px-2.5 py-2 w-24 text-right">Precio (€)</th>
              <th className="px-2.5 py-2 w-28">Estado</th>
              <th className="px-2.5 py-2">Observaciones</th>
              <th className="px-2 py-2 w-10"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={12} className="py-12 text-center text-neutral-500">
                  No hay material registrado. Añade líneas manualmente o pulsa «Calcular desde Stage Plot / Input List».
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const pending = calculateMaterialPending(item.neededQty, item.availableQty);
                return (
                  <tr key={item.id} className="border-b border-neutral-200 dark:border-[#232730] hover:bg-neutral-200/40 dark:hover:bg-[#1d2128]">
                    <td className="px-2 py-1">
                      <select
                        value={item.category}
                        onChange={(e) => updateItem(item.id, 'category', e.target.value as MaterialCategory)}
                        className="rounded border border-neutral-700/60 bg-transparent px-1.5 py-1"
                      >
                        {MATERIAL_CATEGORIES.map((c) => (
                          <option key={c} value={c} className="bg-[#1a1d23]">{c}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => updateItem(item.id, 'name', e.target.value)}
                        className="w-full bg-transparent px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="text"
                        value={item.model}
                        onChange={(e) => updateItem(item.id, 'model', e.target.value)}
                        className="w-full bg-transparent px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="number"
                        min={0}
                        value={item.neededQty}
                        onChange={(e) => updateItem(item.id, 'neededQty', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full bg-transparent text-right font-mono tabular-nums px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="number"
                        min={0}
                        value={item.availableQty}
                        onChange={(e) => updateItem(item.id, 'availableQty', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full bg-transparent text-right font-mono tabular-nums px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className={`px-2.5 py-1 text-right font-mono tabular-nums font-semibold ${pending > 0 ? 'text-amber-400' : 'text-teal-400'}`}>
                      {pending}
                    </td>
                    <td className="px-2 py-1">
                      <select
                        value={item.ownership}
                        onChange={(e) => updateItem(item.id, 'ownership', e.target.value as MaterialOwnership)}
                        className="rounded border border-neutral-700/60 bg-transparent px-1.5 py-1"
                      >
                        <option value="own" className="bg-[#1a1d23]">Propio</option>
                        <option value="rented" className="bg-[#1a1d23]">Alquilado</option>
                      </select>
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="text"
                        value={item.supplier}
                        onChange={(e) => updateItem(item.id, 'supplier', e.target.value)}
                        className="w-full bg-transparent px-1 py-1 focus:outline-none focus:bg-amber-500/10"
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
                      <select
                        value={item.status}
                        onChange={(e) => updateItem(item.id, 'status', e.target.value as MaterialStatus)}
                        className="rounded border border-neutral-700/60 bg-transparent px-1.5 py-1"
                      >
                        <option value="Disponible" className="bg-[#1a1d23]">Disponible</option>
                        <option value="Parcial" className="bg-[#1a1d23]">Parcial</option>
                        <option value="Pendiente" className="bg-[#1a1d23]">Pendiente</option>
                        <option value="Alquilado" className="bg-[#1a1d23]">Alquilado</option>
                        <option value="Confirmado" className="bg-[#1a1d23]">Confirmado</option>
                      </select>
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
                        onClick={() => setItems(items.filter((m) => m.id !== item.id))}
                        className="p-1 text-red-400 hover:bg-red-500/15 rounded"
                        aria-label="Eliminar material"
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
