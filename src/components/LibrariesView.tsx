import React, { useMemo, useState } from 'react';
import { Download, Plus, Search, Trash2, Upload } from 'lucide-react';
import { createUid } from '../data/templates';
import type { LibraryItem, UILanguage } from '../types/stageflow';
import { downloadTextFile } from '../utils/exporters';

const DEFAULT_CATEGORIES = [
  'Micrófonos',
  'Altavoces',
  'Monitores',
  'Mesas de mezclas',
  'Equipos',
  'Conectores',
  'Bloques personalizados',
  'Formas',
  'Stage Plots',
  'Plantillas',
  'Inputs',
  'Riders',
];

interface LibrariesViewProps {
  items: LibraryItem[];
  lang: UILanguage;
  onAddItem: (item: Omit<LibraryItem, 'id' | 'createdAt'>) => void;
  onDeleteItem: (id: string) => void;
  onImportItems: (items: LibraryItem[]) => void;
}

export const LibrariesView: React.FC<LibrariesViewProps> = ({
  items,
  lang,
  onAddItem,
  onDeleteItem,
  onImportItems,
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [newCatName, setNewCatName] = useState('');

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Micrófonos');
  const [model, setModel] = useState('');
  const [widthM, setWidthM] = useState(0.8);
  const [heightM, setHeightM] = useState(0.6);
  const [color, setColor] = useState('#f59e0b');
  const [notes, setNotes] = useState('');

  const ca = lang === 'ca';

  const allCategories = useMemo(() => {
    const set = new Set([...DEFAULT_CATEGORIES, ...customCategories, ...items.map((i) => i.category)]);
    return Array.from(set);
  }, [customCategories, items]);

  const filtered = useMemo(() => {
    return items.filter((i) => {
      if (catFilter !== 'all' && i.category !== catFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          i.name.toLowerCase().includes(q) ||
          (i.model || '').toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, catFilter, search]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddItem({
      category,
      name: name.trim(),
      model: model.trim() || undefined,
      symbol: 'equipment',
      widthMeters: widthM,
      heightMeters: heightM,
      color,
      notes: notes.trim() || undefined,
    });
    setName('');
    setModel('');
    setNotes('');
  };

  const handleExportLibrary = () => {
    downloadTextFile(JSON.stringify(items, null, 2), 'StageFlow_Biblioteca.json');
  };

  const handleImportLibrary = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as LibraryItem[];
      if (Array.isArray(parsed)) {
        onImportItems(parsed.map((p) => ({ ...p, id: p.id || createUid('lib'), createdAt: p.createdAt || Date.now() })));
      }
    } catch {
      // ignore malformed
    }
    e.target.value = '';
  };

  return (
    <div className="h-full overflow-y-auto p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            {ca ? 'Biblioteques personalitzades' : 'Bibliotecas personalizadas'}
          </h1>
          <p className="text-xs text-neutral-500">
            Añade y organiza tus equipos, micrófonos, bloques y formatos sin datos inventados.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <label className="cursor-pointer flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2.5 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <Upload className="w-3.5 h-3.5" /> Importar biblioteca
            <input type="file" accept=".json" className="hidden" onChange={handleImportLibrary} />
          </label>
          <button
            type="button"
            onClick={handleExportLibrary}
            className="flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2.5 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Download className="w-3.5 h-3.5" /> Exportar biblioteca
          </button>
        </div>
      </div>

      {/* Create New Library Element + Custom Category */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleCreate}
          className="lg:col-span-5 rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-4 space-y-3 text-xs"
        >
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Añadir equipo o bloque propio
          </h2>
          <label className="block space-y-1">
            <span className="text-neutral-500">Nombre *</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Micrófono dinámico voz, Cuña 12..."
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-neutral-500">Categoría</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1.5"
              >
                {allCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Modelo (manual)</span>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5"
              />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1">
              <span className="text-neutral-500">Ancho (m)</span>
              <input
                type="number"
                min={0.2}
                step={0.1}
                value={widthM}
                onChange={(e) => setWidthM(Number(e.target.value) || 0.8)}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Fondo (m)</span>
              <input
                type="number"
                min={0.2}
                step={0.1}
                value={heightM}
                onChange={(e) => setHeightM(Number(e.target.value) || 0.6)}
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-neutral-500">Color</span>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-full h-7 rounded border border-neutral-700 bg-transparent"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-neutral-500">Notas técnicas</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5"
            />
          </label>
          <button
            type="submit"
            className="w-full flex items-center justify-center gap-1 rounded bg-amber-600 hover:bg-amber-500 py-2 font-semibold text-white"
          >
            <Plus className="w-3.5 h-3.5" /> Guardar en biblioteca
          </button>

          <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nueva categoría propia..."
              className="flex-1 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1"
            />
            <button
              type="button"
              onClick={() => {
                if (newCatName.trim() && !allCategories.includes(newCatName.trim())) {
                  setCustomCategories([...customCategories, newCatName.trim()]);
                  setCategory(newCatName.trim());
                  setNewCatName('');
                }
              }}
              className="rounded border border-neutral-700 px-2.5 py-1 hover:bg-neutral-800"
            >
              Crear
            </button>
          </div>
        </form>

        {/* Library Items List */}
        <div className="lg:col-span-7 rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-4 flex flex-col space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar en biblioteca..."
                className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] pl-8 pr-3 py-1.5"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5"
            >
              <option value="all">Todas ({items.length})</option>
              {allCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[500px] overflow-y-auto pr-1">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="rounded border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141619] p-3 flex items-start justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      style={{ backgroundColor: item.color || '#f59e0b' }}
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                    />
                    <span className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">{item.name}</span>
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    {item.category} {item.model ? `· ${item.model}` : ''} · {item.widthMeters ?? 1}×{item.heightMeters ?? 0.7}m
                  </div>
                  {item.notes && <div className="text-[11px] text-neutral-400 truncate">{item.notes}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteItem(item.id)}
                  className="p-1 text-red-400 hover:bg-red-500/15 rounded shrink-0"
                  aria-label={`Eliminar ${item.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
