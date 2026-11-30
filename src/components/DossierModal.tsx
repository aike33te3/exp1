import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Download, X } from 'lucide-react';
import type { ExportLanguage, StageFlowProject } from '../types/stageflow';
import { generateTechnicalDossierPDF, type DossierSectionId } from '../utils/exporters';

const INITIAL_SECTIONS: { id: DossierSectionId; label: string }[] = [
  { id: 'cover', label: '1. Portada' },
  { id: 'general', label: '2. Datos generales' },
  { id: 'system', label: '3. Características técnicas del sistema' },
  { id: 'stageplot', label: '4. Stage Plot' },
  { id: 'inputlist', label: '5. Input List / Input Patch' },
  { id: 'diagrams', label: '6. Diagramas de conexiones' },
  { id: 'techrider', label: '7. Technical Rider' },
  { id: 'hospitality', label: '8. Hospitality Rider' },
  { id: 'inventory', label: '9. Necesidades de material' },
  { id: 'observations', label: '10. Observaciones' },
];

interface DossierModalProps {
  project: StageFlowProject;
  defaultLang: ExportLanguage;
  onClose: () => void;
}

export const DossierModal: React.FC<DossierModalProps> = ({ project, defaultLang, onClose }) => {
  const [orderedSections, setOrderedSections] = useState(INITIAL_SECTIONS);
  const [enabledIds, setEnabledIds] = useState<Set<DossierSectionId>>(
    new Set(INITIAL_SECTIONS.map((s) => s.id))
  );
  const [exportLang, setExportLang] = useState<ExportLanguage>(defaultLang);
  const [isGenerating, setIsGenerating] = useState(false);

  const move = (idx: number, delta: number) => {
    const target = idx + delta;
    if (target < 0 || target >= orderedSections.length) return;
    const copy = [...orderedSections];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setOrderedSections(copy);
  };

  const toggle = (id: DossierSectionId) => {
    const next = new Set(enabledIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setEnabledIds(next);
  };

  const handleGenerate = async (singleSection?: DossierSectionId) => {
    setIsGenerating(true);
    try {
      const selected = singleSection
        ? [singleSection]
        : orderedSections.filter((s) => enabledIds.has(s.id)).map((s) => s.id);
      if (selected.length === 0) return;
      await generateTechnicalDossierPDF({
        project,
        sections: selected,
        language: exportLang,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-lg rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1a1d23] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Generador de Dossier Técnico en PDF
            </h2>
            <p className="text-xs text-neutral-500">
              Selecciona qué apartados incluir, su orden y el idioma del documento.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-100" aria-label="Cerrar">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-medium text-neutral-600 dark:text-neutral-300">Idioma del documento PDF</span>
            <select
              value={exportLang}
              onChange={(e) => setExportLang(e.target.value as ExportLanguage)}
              className="rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5"
            >
              <option value="es">Español</option>
              <option value="ca">Català</option>
              <option value="en">English</option>
            </select>
          </div>

          <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
            {orderedSections.map((sec, idx) => (
              <div
                key={sec.id}
                className="flex items-center justify-between rounded border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141619] px-3 py-2"
              >
                <label className="flex items-center gap-2.5 cursor-pointer flex-1">
                  <input
                    type="checkbox"
                    checked={enabledIds.has(sec.id)}
                    onChange={() => toggle(sec.id)}
                  />
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">{sec.label}</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleGenerate(sec.id)}
                    className="rounded border border-neutral-700 px-2 py-0.5 text-[10px] text-neutral-400 hover:text-neutral-100"
                    title="Exportar solo esta sección"
                  >
                    Solo PDF
                  </button>
                  <button type="button" onClick={() => move(idx, -1)} className="p-1 text-neutral-400 hover:text-neutral-100" aria-label="Subir sección">
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => move(idx, 1)} className="p-1 text-neutral-400 hover:text-neutral-100" aria-label="Bajar sección">
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-neutral-200 dark:border-neutral-800 px-5 py-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-neutral-300 dark:border-neutral-700 px-3.5 py-2 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isGenerating || enabledIds.size === 0}
            onClick={() => handleGenerate()}
            className="flex items-center gap-1.5 rounded bg-amber-600 hover:bg-amber-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isGenerating ? 'Generando PDF...' : 'Generar Dossier Completo'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
