import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { createUid } from '../data/templates';
import type { HospitalityItem, HospitalityStatus, StageFlowProject, UILanguage } from '../types/stageflow';

interface HospitalityRiderViewProps {
  project: StageFlowProject;
  lang: UILanguage;
  onUpdateProject: (next: StageFlowProject) => void;
}

const HOSPITALITY_CATEGORIES = [
  'Camerinos',
  'Mobiliario y espejos',
  'Catering y comidas',
  'Bebidas / Agua / Café',
  'Alergias / Dietas',
  'Transporte',
  'Alojamiento',
  'Accesibilidad',
  'Otro',
];

export const HospitalityRiderView: React.FC<HospitalityRiderViewProps> = ({
  project,
  lang,
  onUpdateProject,
}) => {
  const hosp = project.hospitalityRider;
  const ca = lang === 'ca';

  const updateHosp = (patch: Partial<StageFlowProject['hospitalityRider']>) => {
    onUpdateProject({
      ...project,
      hospitalityRider: { ...hosp, ...patch },
    });
  };

  const addItem = () => {
    const newItem: HospitalityItem = {
      id: createUid('hosp'),
      category: 'Catering y comidas',
      item: '',
      quantity: 1,
      unit: 'uds',
      responsible: '',
      status: 'Pendiente',
      notes: '',
    };
    updateHosp({ items: [...hosp.items, newItem] });
  };

  const updateItem = <K extends keyof HospitalityItem>(id: string, key: K, val: HospitalityItem[K]) => {
    updateHosp({
      items: hosp.items.map((i) => (i.id === id ? { ...i, [key]: val } : i)),
    });
  };

  return (
    <div className="h-full overflow-y-auto p-6 max-w-6xl mx-auto space-y-6">
      <div className="rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-5 space-y-4">
        <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
          Hospitality Rider — {project.metadata.showName}
        </h1>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Cantidad de camerinos</span>
            <input
              type="number"
              min={0}
              value={hosp.dressingRoomsCount}
              onChange={(e) => updateHosp({ dressingRoomsCount: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5 font-mono tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Características de camerinos</span>
            <input
              type="text"
              value={hosp.dressingRoomSpecs}
              onChange={(e) => updateHosp({ dressingRoomSpecs: e.target.value })}
              placeholder="Con llave, acceso directo a escenario, climatización..."
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Mobiliario y espejos</span>
            <textarea
              rows={2}
              value={hosp.furnitureAndMirrors}
              onChange={(e) => updateHosp({ furnitureAndMirrors: e.target.value })}
              placeholder="Mesas, sillas, sofá, burro de ropa, espejo cuerpo entero..."
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Enchufes e iluminación</span>
            <textarea
              rows={2}
              value={hosp.powerAndLighting}
              onChange={(e) => updateHosp({ powerAndLighting: e.target.value })}
              placeholder="Regletas disponibles, luz regulable en espejo..."
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Catering y comidas</span>
            <textarea
              rows={2}
              value={hosp.cateringAndMeals}
              onChange={(e) => updateHosp({ cateringAndMeals: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Bebidas, agua y café</span>
            <textarea
              rows={2}
              value={hosp.beveragesWaterCoffee}
              onChange={(e) => updateHosp({ beveragesWaterCoffee: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Necesidades alimentarias, alergias e intolerancias</span>
            <textarea
              rows={2}
              value={hosp.dietaryAndAllergies}
              onChange={(e) => updateHosp({ dietaryAndAllergies: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Horarios de hospitalidad</span>
            <textarea
              rows={2}
              value={hosp.hospitalitySchedules}
              onChange={(e) => updateHosp({ hospitalitySchedules: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Transporte y carga/descarga</span>
            <textarea
              rows={2}
              value={hosp.transportAndParking}
              onChange={(e) => updateHosp({ transportAndParking: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Alojamiento</span>
            <textarea
              rows={2}
              value={hosp.accommodation}
              onChange={(e) => updateHosp({ accommodation: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Accesibilidad</span>
            <textarea
              rows={2}
              value={hosp.accessibility}
              onChange={(e) => updateHosp({ accessibility: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-neutral-500">Observaciones especiales</span>
            <textarea
              rows={2}
              value={hosp.specialNotes}
              onChange={(e) => updateHosp({ specialNotes: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-1.5"
            />
          </label>
        </div>
      </div>

      {/* Structured Hospitality Items Table */}
      <div className="rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            {ca ? 'Llistat de necessitats i seguiment' : 'Listado de necesidades y estado'}
          </h2>
          <button
            type="button"
            onClick={addItem}
            className="flex items-center gap-1 rounded bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Plus className="w-3.5 h-3.5" /> Añadir elemento
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 text-left">
                <th className="py-2 pr-2">Categoría</th>
                <th className="py-2 pr-2">Elemento</th>
                <th className="py-2 pr-2 w-20">Cant.</th>
                <th className="py-2 pr-2 w-24">Unidad</th>
                <th className="py-2 pr-2">Responsable</th>
                <th className="py-2 pr-2 w-32">Estado</th>
                <th className="py-2 pr-2">Notas</th>
                <th className="py-2 w-10"></th>
              </tr>
            </thead>
            <tbody>
              {hosp.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-neutral-500">
                    No hay elementos en la tabla de hospitalidad. Pulsa «Añadir elemento» para empezar.
                  </td>
                </tr>
              ) : (
                hosp.items.map((item) => (
                  <tr key={item.id} className="border-b border-neutral-200/60 dark:border-neutral-800/60">
                    <td className="py-1.5 pr-2">
                      <select
                        value={item.category}
                        onChange={(e) => updateItem(item.id, 'category', e.target.value)}
                        className="rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1"
                      >
                        {HOSPITALITY_CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        type="text"
                        value={item.item}
                        onChange={(e) => updateItem(item.id, 'item', e.target.value)}
                        placeholder="Ej. Agua mineral 50cl"
                        className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1"
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        type="number"
                        min={0}
                        value={item.quantity}
                        onChange={(e) => updateItem(item.id, 'quantity', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1 font-mono tabular-nums"
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        type="text"
                        value={item.unit}
                        onChange={(e) => updateItem(item.id, 'unit', e.target.value)}
                        className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1"
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        type="text"
                        value={item.responsible}
                        onChange={(e) => updateItem(item.id, 'responsible', e.target.value)}
                        className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1"
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <select
                        value={item.status}
                        onChange={(e) => updateItem(item.id, 'status', e.target.value as HospitalityStatus)}
                        className={`w-full rounded border px-2 py-1 font-medium ${
                          item.status === 'Confirmado'
                            ? 'border-teal-500/40 bg-teal-500/10 text-teal-400'
                            : item.status === 'Solicitado'
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                            : 'border-neutral-700 bg-[#141619] text-neutral-300'
                        }`}
                      >
                        <option value="Pendiente">Pendiente</option>
                        <option value="Solicitado">Solicitado</option>
                        <option value="Confirmado">Confirmado</option>
                      </select>
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        type="text"
                        value={item.notes}
                        onChange={(e) => updateItem(item.id, 'notes', e.target.value)}
                        className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2 py-1"
                      />
                    </td>
                    <td className="py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => updateHosp({ items: hosp.items.filter((i) => i.id !== item.id) })}
                        className="p-1 text-red-400 hover:bg-red-500/15 rounded"
                        aria-label="Eliminar elemento"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
