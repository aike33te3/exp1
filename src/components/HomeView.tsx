import React from 'react';
import {
  FileText,
  FolderPlus,
  Layers,
  Network,
  Plus,
  SlidersHorizontal,
  Table2,
  ClipboardList,
  ArrowRight,
  Download,
} from 'lucide-react';
import { PROJECT_TEMPLATES } from '../data/templates';
import type { ModuleId, StageFlowProject, UILanguage } from '../types/stageflow';

interface HomeViewProps {
  project: StageFlowProject;
  projects: StageFlowProject[];
  lang: UILanguage;
  onOpenProject: (id: string) => void;
  onCreateFromTemplate: (templateId: string) => void;
  onNavigate: (mod: ModuleId) => void;
  onOpenDossierModal: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  project,
  projects,
  lang,
  onOpenProject,
  onCreateFromTemplate,
  onNavigate,
  onOpenDossierModal,
}) => {
  const activeProjects = projects.filter((p) => !p.archived);
  const ca = lang === 'ca';

  const quickActions: { id: ModuleId; title: string; desc: string; icon: React.ReactNode; accent: string }[] = [
    {
      id: 'stageplot',
      title: 'Stage Plot 2D',
      desc: ca ? 'Dibuixa l’escenari, equips i connexions' : 'Diseña escenario, equipos y conexiones',
      icon: <Layers className="w-4 h-4 text-amber-400" />,
      accent: 'border-amber-500/30 hover:border-amber-500/60',
    },
    {
      id: 'diagrams',
      title: ca ? 'Diagrames tècnics' : 'Diagramas técnicos',
      desc: ca ? 'Blocs, ports personalitzats i cablejat' : 'Bloques, puertos personalizados y cableado',
      icon: <Network className="w-4 h-4 text-teal-400" />,
      accent: 'border-teal-500/30 hover:border-teal-500/60',
    },
    {
      id: 'inputlist',
      title: 'Input List / Patch',
      desc: ca ? 'Full de càlcul de canals, micros i 48V' : 'Hoja de canales, microfonía, DI y 48V',
      icon: <Table2 className="w-4 h-4 text-amber-400" />,
      accent: 'border-neutral-700 hover:border-amber-500/50',
    },
    {
      id: 'techrider',
      title: 'Technical Rider',
      desc: ca ? 'Documentació tècnica i especificacions' : 'Documento técnico y especificaciones',
      icon: <FileText className="w-4 h-4 text-teal-400" />,
      accent: 'border-neutral-700 hover:border-teal-500/50',
    },
  ];

  return (
    <div className="h-full overflow-y-auto p-6 space-y-8 max-w-6xl mx-auto">
      {/* Active Project Header */}
      <section className="rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span>{ca ? 'Projecte actiu' : 'Proyecto activo'}</span>
              <span aria-hidden="true">·</span>
              <span>{project.metadata.venue || (ca ? 'Recinte sense definir' : 'Recinto sin definir')}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{project.inputList.length} {ca ? 'canals' : 'canales'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{project.stagePlot.shapes.length} {ca ? 'elements' : 'elementos'}</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              {project.metadata.showName}
            </h1>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl">
              {project.metadata.artistOrBand || project.metadata.description || (ca ? 'Prepara el rider, el stage plot, l’input list i el dossier tècnic.' : 'Prepara el rider técnico, stage plot, input list y dossier en PDF.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="flex items-center gap-1.5 rounded-md border border-neutral-300 dark:border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{ca ? 'Editar dades del projecte' : 'Editar datos del proyecto'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenDossierModal}
              className="flex items-center gap-1.5 rounded-md bg-amber-600 hover:bg-amber-500 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{ca ? 'Generar Dossier PDF' : 'Generar Dossier PDF'}</span>
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {quickActions.map((qa) => (
            <button
              key={qa.id}
              type="button"
              onClick={() => onNavigate(qa.id)}
              className={`group flex flex-col justify-between text-left rounded-md border bg-neutral-50 dark:bg-[#141619] p-4 transition-colors ${qa.accent}`}
            >
              <div className="flex items-center justify-between">
                {qa.icon}
                <ArrowRight className="w-3.5 h-3.5 text-neutral-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div className="mt-3">
                <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{qa.title}</div>
                <div className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{qa.desc}</div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Projects & Quick Create */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              {ca ? 'Projectes recents' : 'Proyectos recientes'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline"
            >
              {ca ? 'Gestionar tots' : 'Gestionar todos'}
            </button>
          </div>
          <div className="space-y-2 flex-1">
            {activeProjects.slice(0, 6).map((p) => {
              const isCurrent = p.id === project.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenProject(p.id)}
                  className={`w-full text-left rounded-md border px-3.5 py-2.5 transition-colors flex items-center justify-between gap-3 ${
                    isCurrent
                      ? 'border-amber-500/60 bg-amber-500/10'
                      : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-[#141619]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                      {p.metadata.showName}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                      {p.metadata.venue || (ca ? 'Sense recinte' : 'Sin recinto')} · {p.inputList.length} CH
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-neutral-400 tabular-nums shrink-0">
                    {new Date(p.updatedAt).toLocaleDateString('es-ES')}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Templates */}
        <section className="lg:col-span-7 rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                {ca ? 'Plantilles de producció' : 'Plantillas de producción'}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {ca ? 'Inclou la plantilla acadèmica «Rider de so - Activitat 1» i formats professionals.' : 'Incluye la plantilla académica «Rider de so - Activitat 1» y formatos estándar.'}
              </p>
            </div>
            <FolderPlus className="w-4 h-4 text-neutral-400" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PROJECT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onCreateFromTemplate(tpl.id)}
                className={`text-left rounded-md border p-3 transition-colors flex items-start justify-between gap-2 ${
                  tpl.id === 'activitat-1'
                    ? 'border-amber-500/40 bg-amber-500/5 hover:bg-amber-500/10 sm:col-span-2'
                    : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-[#141619]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <ClipboardList className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                      {tpl.name}
                    </span>
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0">
                      · {tpl.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2">
                    {tpl.subtitle}
                  </p>
                </div>
                <Plus className="w-4 h-4 text-neutral-400 shrink-0 mt-0.5" />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
