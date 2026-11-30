import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Download, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { createUid } from '../data/templates';
import type { RiderSection, StageFlowProject, UILanguage } from '../types/stageflow';
import { renderStagePlotOffscreenPNG } from '../utils/exporters';

interface TechnicalRiderViewProps {
  project: StageFlowProject;
  lang: UILanguage;
  onUpdateProject: (next: StageFlowProject) => void;
  onOpenDossierModal: () => void;
}

export const TechnicalRiderView: React.FC<TechnicalRiderViewProps> = ({
  project,
  lang,
  onUpdateProject,
  onOpenDossierModal,
}) => {
  const [stagePreview, setStagePreview] = useState<string>('');
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const ca = lang === 'ca';
  const rider = project.technicalRider;

  useEffect(() => {
    renderStagePlotOffscreenPNG(project.stagePlot)
      .then((res) => setStagePreview(res.dataUrl))
      .catch(() => setStagePreview(''));
  }, [project.stagePlot]);

  const updateRider = (patch: Partial<StageFlowProject['technicalRider']>) => {
    onUpdateProject({
      ...project,
      technicalRider: { ...rider, ...patch },
    });
  };

  const updateSection = (id: string, patch: Partial<RiderSection>) => {
    updateRider({
      sections: rider.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const moveSection = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= rider.sections.length) return;
    const copy = [...rider.sections];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    updateRider({ sections: copy });
  };

  const addCustomSection = () => {
    const title = newSectionTitle.trim();
    if (!title) return;
    const sec: RiderSection = {
      id: createUid('rsec'),
      key: 'custom',
      title,
      content: '',
      isCustom: true,
    };
    updateRider({ sections: [...rider.sections, sec] });
    setNewSectionTitle('');
  };

  const handleUploadLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateRider({ logoDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUploadSectionPhoto = (secId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateSection(secId, { imageDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="h-full overflow-y-auto p-6 max-w-6xl mx-auto space-y-6">
      {/* Header & Visual Identity */}
      <section className="rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
              Technical Rider — {project.metadata.showName}
            </h1>
            <p className="text-xs text-neutral-500">
              {ca ? 'Sincronitzat automàticament amb les dades generals, Stage Plot i Input List.' : 'Sincronizado automáticamente con los datos generales, Stage Plot e Input List.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenDossierModal}
            className="flex items-center gap-1.5 rounded-md bg-amber-600 hover:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar Dossier PDF</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs pt-2 border-t border-neutral-200 dark:border-neutral-800">
          <label className="block space-y-1">
            <span className="text-neutral-500">Encabezado</span>
            <input
              type="text"
              value={rider.headerText}
              onChange={(e) => updateRider({ headerText: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-neutral-500">Pie de página</span>
            <input
              type="text"
              value={rider.footerText}
              onChange={(e) => updateRider({ footerText: e.target.value })}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1.5"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-neutral-500">Identidad visual (Color)</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={rider.accentColor}
                onChange={(e) => updateRider({ accentColor: e.target.value })}
                className="h-8 w-12 rounded border border-neutral-700 bg-transparent"
              />
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={rider.showPageNumbers}
                  onChange={(e) => updateRider({ showPageNumbers: e.target.checked })}
                />
                <span>Numeración</span>
              </label>
            </div>
          </label>
          <div className="space-y-1">
            <span className="text-neutral-500 block">Logotipo</span>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2.5 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{rider.logoDataUrl ? 'Cambiar logo' : 'Subir logo'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleUploadLogo} />
              </label>
              {rider.logoDataUrl && (
                <img src={rider.logoDataUrl} alt="Logo" referrerPolicy="no-referrer" className="h-8 w-8 object-contain rounded bg-neutral-900 p-0.5" />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Auto-Linked Project Summary Card */}
      <section className="rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold text-amber-500">Datos enlazados del proyecto</h2>
          <div><strong>Espectáculo:</strong> {project.metadata.showName}</div>
          <div><strong>Artista / Grupo:</strong> {project.metadata.artistOrBand || '-'}</div>
          <div><strong>Recinto:</strong> {project.metadata.venue || '-'}</div>
          <div><strong>Empresa sonido:</strong> {project.metadata.soundCompany || '-'}</div>
          <div><strong>PA:</strong> {project.systemSpecs.paSystem || '-'}</div>
          <div><strong>FOH:</strong> {project.systemSpecs.fohConsole || '-'}</div>
          <div><strong>Monitores:</strong> {project.systemSpecs.monitoringSystem || '-'}</div>
        </div>
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold text-teal-400">Vista previa Stage Plot & Patch</h2>
          {stagePreview ? (
            <img
              src={stagePreview}
              alt="Vista previa del Stage Plot"
              referrerPolicy="no-referrer"
              className="w-full max-h-44 object-contain rounded border border-neutral-800 bg-[#141619]"
            />
          ) : (
            <div className="h-32 rounded border border-neutral-800 flex items-center justify-center text-neutral-500">
              Stage Plot vacío
            </div>
          )}
          <div className="text-[11px] text-neutral-500 tabular-nums">
            {project.inputList.length} canales en Input List · {project.diagrams.length} diagramas técnicos
          </div>
        </div>
      </section>

      {/* Rider Sections */}
      <div className="space-y-4">
        {rider.sections.map((sec, idx) => (
          <section
            key={sec.id}
            className="rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={sec.title}
                onChange={(e) => updateSection(sec.id, { title: e.target.value })}
                className="flex-1 min-w-[240px] bg-transparent text-sm font-semibold text-neutral-900 dark:text-neutral-100 focus:outline-none border-b border-transparent focus:border-amber-500"
              />
              <div className="flex items-center gap-1.5 text-xs">
                <label className="cursor-pointer flex items-center gap-1 rounded border border-neutral-700 px-2 py-1 text-[11px] hover:bg-neutral-800">
                  <ImagePlus className="w-3 h-3" /> Foto
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadSectionPhoto(sec.id, e)} />
                </label>
                <button type="button" onClick={() => moveSection(idx, -1)} className="p-1 text-neutral-400 hover:text-neutral-200" title="Subir">
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => moveSection(idx, 1)} className="p-1 text-neutral-400 hover:text-neutral-200" title="Bajar">
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                {sec.isCustom && (
                  <button
                    type="button"
                    onClick={() => updateRider({ sections: rider.sections.filter((s) => s.id !== sec.id) })}
                    className="p-1 text-red-400 hover:bg-red-500/15 rounded"
                    title="Eliminar apartado"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <textarea
              rows={3}
              value={sec.content}
              onChange={(e) => updateSection(sec.id, { content: e.target.value })}
              placeholder={`Escribe las especificaciones de ${sec.title}...`}
              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-2 text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-amber-500"
            />

            {sec.imageDataUrl && (
              <div className="flex items-start gap-3">
                <img src={sec.imageDataUrl} alt={sec.title} referrerPolicy="no-referrer" className="h-28 rounded border border-neutral-700 object-contain" />
                <button
                  type="button"
                  onClick={() => updateSection(sec.id, { imageDataUrl: undefined })}
                  className="text-xs text-red-400 hover:underline"
                >
                  Quitar fotografía
                </button>
              </div>
            )}

            {sec.includeInputList && project.inputList.length > 0 && (
              <div className="text-[11px] text-neutral-400 bg-[#141619] rounded border border-neutral-800 p-2.5">
                <strong>Input List enlazada ({project.inputList.length} canales):</strong>{' '}
                {project.inputList.slice(0, 6).map((r) => `CH${r.ch} ${r.instrument}`).join(' · ')}
                {project.inputList.length > 6 ? ' ...' : ''}
              </div>
            )}
          </section>
        ))}

        {/* Add Custom Section */}
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-neutral-700 p-4">
          <input
            type="text"
            value={newSectionTitle}
            onChange={(e) => setNewSectionTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addCustomSection()}
            placeholder="Título del nuevo apartado personalizado..."
            className="flex-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1a1d23] px-3 py-2 text-xs"
          />
          <button
            type="button"
            onClick={addCustomSection}
            className="flex items-center gap-1 rounded bg-teal-600 hover:bg-teal-500 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Plus className="w-3.5 h-3.5" /> Añadir apartado
          </button>
        </div>
      </div>
    </div>
  );
};
