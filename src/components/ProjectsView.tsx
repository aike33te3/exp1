import React, { useEffect, useState } from 'react';
import {
  Archive,
  Copy,
  Download,
  FolderOpen,
  History,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { PROJECT_TEMPLATES } from '../data/templates';
import {
  exportFullWorkspaceBackup,
  getProjectRevisions,
  importFullWorkspaceBackup,
} from '../db/database';
import type { ProjectRevision, StageFlowProject, UILanguage } from '../types/stageflow';
import { downloadTextFile } from '../utils/exporters';

interface ProjectsViewProps {
  activeProject: StageFlowProject;
  projects: StageFlowProject[];
  lang: UILanguage;
  onUpdateProject: (updated: StageFlowProject, revisionSummary?: string) => void;
  onOpenProject: (id: string) => void;
  onCreateFromTemplate: (templateId: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onToggleArchive: (id: string) => void;
  onImportProjectFile: (file: File) => void;
  onFlushPendingSave?: () => Promise<boolean>;
  onReloadWorkspace: () => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  activeProject,
  projects,
  lang,
  onUpdateProject,
  onOpenProject,
  onCreateFromTemplate,
  onDuplicateProject,
  onDeleteProject,
  onToggleArchive,
  onImportProjectFile,
  onFlushPendingSave,
  onReloadWorkspace,
}) => {
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [revisions, setRevisions] = useState<ProjectRevision[]>([]);
  const [activeTab, setActiveTab] = useState<'metadata' | 'system' | 'history'>('metadata');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const ca = lang === 'ca';

  useEffect(() => {
    getProjectRevisions(activeProject.id).then(setRevisions).catch(() => setRevisions([]));
  }, [activeProject.id, activeProject.updatedAt]);

  const filteredProjects = projects.filter((p) => {
    if (!showArchived && p.archived) return false;
    if (showArchived && !p.archived) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.metadata.showName.toLowerCase().includes(q) ||
      p.metadata.artistOrBand.toLowerCase().includes(q) ||
      p.metadata.venue.toLowerCase().includes(q)
    );
  });

  const updateMeta = (field: keyof StageFlowProject['metadata'], val: string) => {
    onUpdateProject({
      ...activeProject,
      metadata: { ...activeProject.metadata, [field]: val },
    });
  };

  const updateSpecs = (field: keyof StageFlowProject['systemSpecs'], val: string) => {
    onUpdateProject({
      ...activeProject,
      systemSpecs: { ...activeProject.systemSpecs, [field]: val },
    });
  };

  const handleExportProject = () => {
    const safeName = (activeProject.metadata.showName || 'proyecto').replace(/[^a-zA-Z0-9_-]+/g, '_');
    downloadTextFile(JSON.stringify(activeProject, null, 2), `${safeName}.stageflow.json`);
    setStatusMsg(ca ? 'Projecte exportat en format transferible (.stageflow.json).' : 'Proyecto exportado en paquete transferible (.stageflow.json).');
  };

  const handleBackupWorkspace = async () => {
    if (onFlushPendingSave) {
      const ok = await onFlushPendingSave();
      if (!ok) {
        setStatusMsg('No se pudieron guardar los cambios pendientes antes del backup.');
        return;
      }
    }
    const json = await exportFullWorkspaceBackup();
    downloadTextFile(json, `StageFlow_Backup_${new Date().toISOString().slice(0, 10)}.json`);
    setStatusMsg(ca ? 'Còpia de seguretat completa exportada.' : 'Copia de seguridad completa exportada.');
  };

  const handleRestoreWorkspace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importFullWorkspaceBackup(text);
      onReloadWorkspace();
      setStatusMsg(`Restaurados ${res.importedProjects} proyectos y ${res.importedLibraries} elementos de biblioteca.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Error al importar copia de seguridad.');
    }
    e.target.value = '';
  };

  return (
    <div className="h-full overflow-y-auto p-6 max-w-7xl mx-auto">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Project List & Templates */}
        <div className="xl:col-span-5 space-y-4">
          <div className="rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                {ca ? 'Gestor de projectes' : 'Gestor de proyectos'}
              </h2>
              <div className="flex items-center gap-1.5">
                <label className="cursor-pointer flex items-center gap-1 rounded-md border border-neutral-300 dark:border-neutral-700 px-2.5 py-1.5 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{ca ? 'Importar' : 'Importar'}</span>
                  <input
                    type="file"
                    accept=".json,.stageflow.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onImportProjectFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => onCreateFromTemplate('banda-musical')}
                  className="flex items-center gap-1 rounded-md bg-amber-600 hover:bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{ca ? 'Nou' : 'Nuevo'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={ca ? 'Cercar projecte, artista, recinte...' : 'Buscar proyecto, artista, recinto...'}
                  className="w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowArchived(!showArchived)}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  showArchived
                    ? 'border-amber-500 bg-amber-500/15 text-amber-400'
                    : 'border-neutral-300 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400'
                }`}
              >
                {showArchived ? (ca ? 'Arxivats' : 'Archivados') : (ca ? 'Actius' : 'Activos')}
              </button>
            </div>

            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {filteredProjects.length === 0 ? (
                <div className="py-8 text-center text-xs text-neutral-500">
                  {ca ? 'No hi ha projectes en aquesta vista.' : 'No hay proyectos en esta vista.'}
                </div>
              ) : (
                filteredProjects.map((p) => {
                  const isCurrent = p.id === activeProject.id;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-md border p-3 transition-colors ${
                        isCurrent
                          ? 'border-amber-500/70 bg-amber-500/10'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141619]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                            {p.metadata.showName}
                          </div>
                          <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                            {p.metadata.artistOrBand || '-'} · {p.metadata.venue || '-'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenProject(p.id)}
                          className="flex items-center gap-1 rounded bg-neutral-200 dark:bg-neutral-800 hover:bg-amber-600 hover:text-white px-2 py-1 text-[11px] font-medium transition-colors shrink-0"
                        >
                          <FolderOpen className="w-3 h-3" />
                          <span>{isCurrent ? (ca ? 'Obert' : 'Abierto') : (ca ? 'Obrir' : 'Abrir')}</span>
                        </button>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between text-[11px] text-neutral-500">
                        <span className="tabular-nums">
                          {new Date(p.updatedAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onDuplicateProject(p.id)}
                            title="Duplicar proyecto"
                            aria-label={`Duplicar ${p.metadata.showName}`}
                            className="p-1 rounded hover:bg-neutral-200 dark:hover:bg-neutral-700"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleArchive(p.id)}
                            title={p.archived ? 'Restaurar' : 'Archivar'}
                            aria-label={`${p.archived ? 'Restaurar' : 'Archivar'} ${p.metadata.showName}`}
                            className="p-1 rounded hover:bg-neutral-200 dark:hover:bg-neutral-700"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                          {projects.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onDeleteProject(p.id)}
                              title="Eliminar"
                              aria-label={`Eliminar ${p.metadata.showName}`}
                              className="p-1 rounded text-red-500 hover:bg-red-500/15"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Backups & Templates */}
          <div className="rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-4 space-y-3">
            <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
              {ca ? 'Plantilles ràpides' : 'Crear desde plantilla'}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {PROJECT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onCreateFromTemplate(tpl.id)}
                  className="text-left rounded border border-neutral-200 dark:border-neutral-800 px-2.5 py-2 text-xs hover:border-amber-500/60 hover:bg-amber-500/5 transition-colors truncate"
                >
                  + {tpl.name}
                </button>
              ))}
            </div>
            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportProject}
                className="flex items-center gap-1.5 rounded border border-neutral-300 dark:border-neutral-700 px-2.5 py-1.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar .stageflow.json</span>
              </button>
              <button
                type="button"
                onClick={handleBackupWorkspace}
                className="flex items-center gap-1.5 rounded border border-neutral-300 dark:border-neutral-700 px-2.5 py-1.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Backup completo</span>
              </button>
              <label className="cursor-pointer flex items-center gap-1.5 rounded border border-neutral-300 dark:border-neutral-700 px-2.5 py-1.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800">
                <Upload className="w-3.5 h-3.5" />
                <span>Restaurar backup</span>
                <input type="file" accept=".json" className="hidden" onChange={handleRestoreWorkspace} />
              </label>
            </div>
            {statusMsg && <p className="text-xs text-teal-500">{statusMsg}</p>}
          </div>
        </div>

        {/* Right: Active Project Details / System Specs / Revisions */}
        <div className="xl:col-span-7 rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-3 mb-4">
            <div className="flex items-center gap-1 bg-neutral-100 dark:bg-[#141619] p-1 rounded-md">
              <button
                type="button"
                onClick={() => setActiveTab('metadata')}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                  activeTab === 'metadata'
                    ? 'bg-white dark:bg-[#232730] text-neutral-900 dark:text-neutral-100 shadow-xs'
                    : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                {ca ? 'Dades generals' : 'Datos generales'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('system')}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                  activeTab === 'system'
                    ? 'bg-white dark:bg-[#232730] text-neutral-900 dark:text-neutral-100 shadow-xs'
                    : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                {ca ? 'Sistema de sonorització' : 'Características del sistema'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors flex items-center gap-1 ${
                  activeTab === 'history'
                    ? 'bg-white dark:bg-[#232730] text-neutral-900 dark:text-neutral-100 shadow-xs'
                    : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>{ca ? 'Historial' : 'Historial'} ({revisions.length})</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => onUpdateProject(activeProject, 'Punto de control manual')}
              className="rounded-md border border-teal-500/40 bg-teal-500/10 px-3 py-1.5 text-xs font-medium text-teal-600 dark:text-teal-300 hover:bg-teal-500/20"
            >
              {ca ? 'Guardar punt de recuperació' : 'Guardar punto de recuperación'}
            </button>
          </div>

          {activeTab === 'metadata' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {[
                { key: 'showName', label: 'Nombre del espectáculo' },
                { key: 'artistOrBand', label: 'Artista o grupo' },
                { key: 'organizerCompany', label: 'Empresa organizadora' },
                { key: 'soundCompany', label: 'Empresa de sonorización' },
                { key: 'venue', label: 'Recinto' },
                { key: 'location', label: 'Ubicación' },
                { key: 'date', label: 'Fecha', type: 'date' },
                { key: 'componentCount', label: 'Número de componentes' },
                { key: 'productionManager', label: 'Responsable de producción' },
                { key: 'technicalManager', label: 'Responsable técnico' },
              ].map((f) => (
                <label key={f.key} className="block space-y-1">
                  <span className="font-medium text-neutral-600 dark:text-neutral-300">{f.label}</span>
                  <input
                    type={f.type || 'text'}
                    value={String(activeProject.metadata[f.key as keyof StageFlowProject['metadata']] ?? '')}
                    onChange={(e) => updateMeta(f.key as keyof StageFlowProject['metadata'], e.target.value)}
                    className="w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-2 text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-amber-500"
                  />
                </label>
              ))}
              <label className="block space-y-1 md:col-span-2">
                <span className="font-medium text-neutral-600 dark:text-neutral-300">Contactos</span>
                <input
                  type="text"
                  value={activeProject.metadata.contacts}
                  onChange={(e) => updateMeta('contacts', e.target.value)}
                  placeholder="Teléfonos, correos de producción y técnica..."
                  className="w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-2 text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-amber-500"
                />
              </label>
              <label className="block space-y-1 md:col-span-2">
                <span className="font-medium text-neutral-600 dark:text-neutral-300">Descripción</span>
                <textarea
                  rows={3}
                  value={activeProject.metadata.description}
                  onChange={(e) => updateMeta('description', e.target.value)}
                  className="w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-2 text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-amber-500"
                />
              </label>
              <label className="block space-y-1 md:col-span-2">
                <span className="font-medium text-neutral-600 dark:text-neutral-300">Observaciones</span>
                <textarea
                  rows={3}
                  value={activeProject.metadata.observations}
                  onChange={(e) => updateMeta('observations', e.target.value)}
                  className="w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-2 text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-amber-500"
                />
              </label>
            </div>
          )}

          {activeTab === 'system' && (
            <div className="space-y-3 text-xs">
              {[
                { key: 'paSystem', label: 'Sistema de PA (Sonorización principal)' },
                { key: 'fohConsole', label: 'Control FOH (Mesa y procesado)' },
                { key: 'monitorConsole', label: 'Control de Monitorización' },
                { key: 'monitoringSystem', label: 'Monitores de escenario / In-Ears / Sidefills' },
                { key: 'stageboxes', label: 'Stageboxes y mangueras de señal' },
                { key: 'powerSupply', label: 'Acometida eléctrica y distribución' },
                { key: 'commsAndNetwork', label: 'Intercomunicación y red de audio/control' },
              ].map((f) => (
                <label key={f.key} className="block space-y-1">
                  <span className="font-medium text-neutral-600 dark:text-neutral-300">{f.label}</span>
                  <textarea
                    rows={2}
                    value={activeProject.systemSpecs[f.key as keyof StageFlowProject['systemSpecs']]}
                    onChange={(e) => updateSpecs(f.key as keyof StageFlowProject['systemSpecs'], e.target.value)}
                    className="w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-2 text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-amber-500"
                  />
                </label>
              ))}
              <label className="block space-y-1">
                <span className="font-medium text-neutral-600 dark:text-neutral-300">Notas generales del sistema</span>
                <textarea
                  rows={3}
                  value={activeProject.systemSpecs.generalNotes}
                  onChange={(e) => updateSpecs('generalNotes', e.target.value)}
                  className="w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-3 py-2 text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-amber-500"
                />
              </label>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {revisions.length === 0 ? (
                <p className="text-xs text-neutral-500 py-8 text-center">
                  No hay revisiones guardadas todavía para este proyecto.
                </p>
              ) : (
                revisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="flex items-center justify-between gap-3 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141619] px-3.5 py-2.5"
                  >
                    <div>
                      <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">{rev.summary}</div>
                      <div className="text-[11px] text-neutral-500 tabular-nums">
                        {new Date(rev.savedAt).toLocaleString('es-ES')} · {rev.snapshot.stagePlot.shapes.length} objetos · {rev.snapshot.inputList.length} canales
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateProject(rev.snapshot, `Restaurado desde ${new Date(rev.savedAt).toLocaleTimeString('es-ES')}`)}
                      className="flex items-center gap-1 rounded border border-amber-500/40 px-2.5 py-1 text-xs font-medium text-amber-500 hover:bg-amber-500/15"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restaurar</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
