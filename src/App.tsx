import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Coffee,
  Download,
  FileText,
  FolderKanban,
  Home,
  Layers,
  Moon,
  Network,
  Package,
  PanelRight,
  Receipt,
  Redo2,
  Save,
  Settings,
  Sun,
  Table2,
  Undo2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { BudgetView } from './components/BudgetView';
import { HomeView } from './components/HomeView';
import { HospitalityRiderView } from './components/HospitalityRiderView';
import { InputListView } from './components/InputListView';
import { InventoryView } from './components/InventoryView';
import { LibrariesView } from './components/LibrariesView';
import { ProjectsView } from './components/ProjectsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RightInspector } from './components/RightInspector';
import { ScheduleView } from './components/ScheduleView';
import { TechnicalRiderView } from './components/TechnicalRiderView';
import { createUid, PROJECT_TEMPLATES } from './data/templates';
import {
  db,
  initializeDatabaseIfEmpty,
  saveProjectRevision,
  saveProjectToDB,
} from './db/database';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { MODULE_LABELS, UI_TEXT } from './i18n/translations';
import type {
  AppSettings,
  ExportLanguage,
  LibraryItem,
  ModuleId,
  StageFlowProject,
  ThemeMode,
  UILanguage,
} from './types/stageflow';
import { validateProjectBundle } from './utils/calculations';
import { downloadTextFile } from './utils/exporters';
import { duplicateProjectRecord } from './utils/projectMigrations';
import {
  createEmptyHistory,
  ProjectSaveQueue,
  pushUndoSnapshot,
  stepRedo,
  stepUndo,
  type UndoHistoryState,
} from './utils/saveManager';

const StagePlotEditor = lazy(() =>
  import('./components/StagePlotEditor').then((m) => ({ default: m.StagePlotEditor }))
);
const DiagramEditor = lazy(() =>
  import('./components/DiagramEditor').then((m) => ({ default: m.DiagramEditor }))
);
const DossierModal = lazy(() =>
  import('./components/DossierModal').then((m) => ({ default: m.DossierModal }))
);

const NAV_ITEMS: { id: ModuleId; icon: React.ReactNode }[] = [
  { id: 'home', icon: <Home className="w-4 h-4" /> },
  { id: 'projects', icon: <FolderKanban className="w-4 h-4" /> },
  { id: 'stageplot', icon: <Layers className="w-4 h-4" /> },
  { id: 'diagrams', icon: <Network className="w-4 h-4" /> },
  { id: 'inputlist', icon: <Table2 className="w-4 h-4" /> },
  { id: 'techrider', icon: <FileText className="w-4 h-4" /> },
  { id: 'hospitality', icon: <Coffee className="w-4 h-4" /> },
  { id: 'inventory', icon: <Package className="w-4 h-4" /> },
  { id: 'budget', icon: <Receipt className="w-4 h-4" /> },
  { id: 'schedule', icon: <CalendarClock className="w-4 h-4" /> },
  { id: 'libraries', icon: <BookOpen className="w-4 h-4" /> },
];

export default function App() {
  const isOnline = useOnlineStatus();
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>({
    id: 'global',
    theme: 'dark',
    uiLanguage: 'es',
    defaultExportLanguage: 'es',
    autosaveEnabled: true,
  });
  const [projects, setProjects] = useState<StageFlowProject[]>([]);
  const [activeProject, setActiveProject] = useState<StageFlowProject | null>(null);
  const [libraries, setLibraries] = useState<LibraryItem[]>([]);
  const [activeModule, setActiveModule] = useState<ModuleId>('home');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved');
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);

  // Coalesced Undo / Redo history
  const [history, setHistory] = useState<UndoHistoryState<StageFlowProject>>(() => createEmptyHistory());

  // Selection states shared with RightInspector
  const [selectedStageShapeIds, setSelectedStageShapeIds] = useState<string[]>([]);
  const [selectedStageConnId, setSelectedStageConnId] = useState<string | null>(null);
  const [selectedDiagramNodeId, setSelectedDiagramNodeId] = useState<string | null>(null);
  const [selectedDiagramEdgeId, setSelectedDiagramEdgeId] = useState<string | null>(null);

  const [showInspector, setShowInspector] = useState(true);
  const [showDossierModal, setShowDossierModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const activeProjectRef = useRef<StageFlowProject | null>(null);
  const projectsRef = useRef<StageFlowProject[]>([]);
  const settingsRef = useRef<AppSettings>(settings);
  const autosaveEnabledRef = useRef<boolean>(true);
  const activeModuleRef = useRef<ModuleId>('home');
  const saveStateRef = useRef<'saved' | 'saving' | 'dirty' | 'error'>('saved');

  const saveQueueRef = useRef<ProjectSaveQueue | null>(null);
  if (!saveQueueRef.current) {
    saveQueueRef.current = new ProjectSaveQueue({
      writer: async (proj, revisionSummary) => {
        const saved = await saveProjectToDB(proj);
        if (revisionSummary) {
          await saveProjectRevision(saved, revisionSummary);
        }
        return saved;
      },
      onStatusChange: (status, errMsg) => {
        saveStateRef.current = status;
        setSaveState(status);
        setSaveErrorMsg(errMsg);
      },
      onProjectPersisted: (saved, isLatestForProject) => {
        if (!isLatestForProject) return;
        setProjects((list) => list.map((p) => (p.id === saved.id ? saved : p)));
      },
    });
  }

  useEffect(() => {
    activeProjectRef.current = activeProject;
  }, [activeProject]);

  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  useEffect(() => {
    settingsRef.current = settings;
    autosaveEnabledRef.current = settings.autosaveEnabled;
  }, [settings]);

  useEffect(() => {
    activeModuleRef.current = activeModule;
  }, [activeModule]);

  const loadWorkspace = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    saveQueueRef.current?.resetAll();
    const data = await initializeDatabaseIfEmpty();
    settingsRef.current = data.settings;
    autosaveEnabledRef.current = data.settings.autosaveEnabled;
    setSettings(data.settings);
    projectsRef.current = data.projects;
    setProjects(data.projects);
    setLibraries(data.libraries);
    const preferred =
      data.projects.find((p) => p.id === data.settings.lastActiveProjectId) ?? data.projects[0];
    setActiveProject(preferred);
    activeProjectRef.current = preferred;
    setHistory(createEmptyHistory());
    setSelectedStageShapeIds([]);
    setSelectedStageConnId(null);
    setSelectedDiagramNodeId(null);
    setSelectedDiagramEdgeId(null);
    saveStateRef.current = 'saved';
    setSaveState('saved');
    setSaveErrorMsg(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  // Apply Dark / Light theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = settings.uiLanguage;
  }, [settings.theme, settings.uiLanguage]);

  const showToast = (msg: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
      toastTimerRef.current = null;
    }, 3200);
  };

  const persistSettings = async (next: AppSettings) => {
    settingsRef.current = next;
    autosaveEnabledRef.current = next.autosaveEnabled;
    setSettings(next);
    await db.settings.put(next);
  };

  const flushPendingSave = useCallback(async (): Promise<boolean> => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const queue = saveQueueRef.current;
    if (!queue) return true;
    return queue.flush();
  }, []);

  // Best-effort flush on visibilitychange & pagehide; warn on beforeunload only if unsaved work remains
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && saveQueueRef.current?.hasPending()) {
        void flushPendingSave();
      }
    };
    const handlePageHide = () => {
      if (saveQueueRef.current?.hasPending()) {
        void flushPendingSave();
      }
    };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const queue = saveQueueRef.current;
      if (queue?.hasPending()) {
        void flushPendingSave();
        if (!autosaveEnabledRef.current || saveStateRef.current === 'error' || saveStateRef.current === 'saving') {
          e.preventDefault();
          e.returnValue = '';
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [flushPendingSave]);

  const updateActiveProject = useCallback(
    (next: StageFlowProject, revisionSummary?: string) => {
      const prev = activeProjectRef.current;
      const stamped: StageFlowProject = { ...next, updatedAt: Date.now() };
      activeProjectRef.current = stamped;

      if (prev && prev.id === stamped.id) {
        const coalesceKey = revisionSummary ? undefined : `${activeModuleRef.current}`;
        setHistory((h) => pushUndoSnapshot(h, prev, Date.now(), coalesceKey));
      }

      setActiveProject(stamped);
      setProjects((list) => list.map((p) => (p.id === stamped.id ? stamped : p)));

      const shouldAutosave = autosaveEnabledRef.current || Boolean(revisionSummary);
      saveQueueRef.current?.enqueue(stamped, revisionSummary, !shouldAutosave);

      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);

      if (shouldAutosave) {
        saveStateRef.current = 'saving';
        setSaveState('saving');
        setSaveErrorMsg(null);
        saveTimerRef.current = window.setTimeout(() => {
          void flushPendingSave();
        }, 350);
      } else {
        saveStateRef.current = 'dirty';
        setSaveState('dirty');
        setSaveErrorMsg(null);
      }
    },
    [flushPendingSave]
  );

  const handleUndo = useCallback(() => {
    const current = activeProjectRef.current;
    if (!current) return;
    const { history: nextHistory, restored } = stepUndo(history, current);
    if (!restored) return;
    const stamped = { ...restored, updatedAt: Date.now() };
    setHistory(nextHistory);
    activeProjectRef.current = stamped;
    setActiveProject(stamped);
    setProjects((list) => list.map((p) => (p.id === stamped.id ? stamped : p)));
    saveQueueRef.current?.enqueue(stamped, undefined, !autosaveEnabledRef.current);
    if (autosaveEnabledRef.current) {
      void flushPendingSave();
    } else {
      saveStateRef.current = 'dirty';
      setSaveState('dirty');
    }
  }, [history, flushPendingSave]);

  const handleRedo = useCallback(() => {
    const current = activeProjectRef.current;
    if (!current) return;
    const { history: nextHistory, restored } = stepRedo(history, current);
    if (!restored) return;
    const stamped = { ...restored, updatedAt: Date.now() };
    setHistory(nextHistory);
    activeProjectRef.current = stamped;
    setActiveProject(stamped);
    setProjects((list) => list.map((p) => (p.id === stamped.id ? stamped : p)));
    saveQueueRef.current?.enqueue(stamped, undefined, !autosaveEnabledRef.current);
    if (autosaveEnabledRef.current) {
      void flushPendingSave();
    } else {
      saveStateRef.current = 'dirty';
      setSaveState('dirty');
    }
  }, [history, flushPendingSave]);

  // Global keyboard shortcuts Ctrl+Z / Ctrl+Y / Ctrl+S
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (activeProjectRef.current && !saveQueueRef.current?.hasPending(activeProjectRef.current.id)) {
          saveQueueRef.current?.enqueue(activeProjectRef.current, undefined, false);
        }
        void flushPendingSave().then((ok) => {
          if (ok) showToast('Proyecto guardado localmente.');
        });
        return;
      }
      const target = e.target as HTMLElement | null;
      const isInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (isInput) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, flushPendingSave]);

  const handleOpenProject = async (id: string) => {
    const ok = await flushPendingSave();
    if (!ok) {
      showToast('Error al guardar cambios pendientes antes de cambiar de proyecto.');
      return;
    }
    const freshFromDb = await db.projects.get(id);
    const target = freshFromDb ?? projectsRef.current.find((p) => p.id === id);
    if (!target) return;
    activeProjectRef.current = target;
    setActiveProject(target);
    setHistory(createEmptyHistory());
    saveStateRef.current = 'saved';
    setSaveState('saved');
    setSaveErrorMsg(null);
    setSelectedStageShapeIds([]);
    setSelectedStageConnId(null);
    setSelectedDiagramNodeId(null);
    setSelectedDiagramEdgeId(null);
    await persistSettings({ ...settingsRef.current, lastActiveProjectId: id });
  };

  const handleCreateFromTemplate = async (templateId: string) => {
    const ok = await flushPendingSave();
    if (!ok) {
      showToast('Error al guardar cambios pendientes antes de crear un nuevo proyecto.');
      return;
    }
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === templateId) ?? PROJECT_TEMPLATES[0];
    const newProj = tpl.build();
    await saveProjectToDB(newProj);
    await saveProjectRevision(newProj, `Creado desde plantilla: ${tpl.name}`);
    const nextList = [newProj, ...projectsRef.current];
    projectsRef.current = nextList;
    setProjects(nextList);
    activeProjectRef.current = newProj;
    setActiveProject(newProj);
    setHistory(createEmptyHistory());
    setSelectedStageShapeIds([]);
    setSelectedStageConnId(null);
    setSelectedDiagramNodeId(null);
    setSelectedDiagramEdgeId(null);
    saveStateRef.current = 'saved';
    setSaveState('saved');
    setSaveErrorMsg(null);
    await persistSettings({ ...settingsRef.current, lastActiveProjectId: newProj.id });
    setActiveModule('projects');
    showToast(`Proyecto "${newProj.metadata.showName}" creado.`);
  };

  const handleDuplicateProject = async (id: string) => {
    const ok = await flushPendingSave();
    if (!ok) {
      showToast('Error al guardar cambios pendientes antes de duplicar el proyecto.');
      return;
    }
    const orig = (await db.projects.get(id)) ?? projectsRef.current.find((p) => p.id === id);
    if (!orig) return;
    const copy = duplicateProjectRecord(orig, createUid);
    const savedCopy = await saveProjectToDB(copy);
    await saveProjectRevision(savedCopy, `Duplicado desde "${orig.metadata.showName}"`);
    const nextList = [savedCopy, ...projectsRef.current];
    projectsRef.current = nextList;
    setProjects(nextList);
    activeProjectRef.current = savedCopy;
    setActiveProject(savedCopy);
    setHistory(createEmptyHistory());
    setSelectedStageShapeIds([]);
    setSelectedStageConnId(null);
    setSelectedDiagramNodeId(null);
    setSelectedDiagramEdgeId(null);
    saveStateRef.current = 'saved';
    setSaveState('saved');
    setSaveErrorMsg(null);
    await persistSettings({ ...settingsRef.current, lastActiveProjectId: savedCopy.id });
    showToast('Proyecto duplicado.');
  };

  const handleDeleteProject = async (id: string) => {
    if (projectsRef.current.length <= 1) return;
    const wasActive = activeProjectRef.current?.id === id;
    if (wasActive && saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const doDbDelete = async () => {
      await db.projects.delete(id);
      await db.revisions.where('projectId').equals(id).delete();
    };
    if (saveQueueRef.current) {
      await saveQueueRef.current.deleteProject(id, doDbDelete);
    } else {
      await doDbDelete();
    }

    const remaining = projectsRef.current.filter((p) => p.id !== id);
    projectsRef.current = remaining;
    setProjects(remaining);

    if (wasActive) {
      const candidate = remaining.find((p) => !p.archived) ?? remaining[0];
      if (candidate) {
        const freshNext = (await db.projects.get(candidate.id)) ?? candidate;
        activeProjectRef.current = freshNext;
        setActiveProject(freshNext);
        setHistory(createEmptyHistory());
        setSelectedStageShapeIds([]);
        setSelectedStageConnId(null);
        setSelectedDiagramNodeId(null);
        setSelectedDiagramEdgeId(null);
        saveStateRef.current = 'saved';
        setSaveState('saved');
        setSaveErrorMsg(null);
        await persistSettings({ ...settingsRef.current, lastActiveProjectId: freshNext.id });
      }
    } else if (settingsRef.current.lastActiveProjectId === id) {
      const fallbackId = activeProjectRef.current?.id ?? remaining[0]?.id;
      if (fallbackId) {
        await persistSettings({ ...settingsRef.current, lastActiveProjectId: fallbackId });
      }
    }
    showToast('Proyecto eliminado.');
  };

  const handleToggleArchive = async (id: string) => {
    const ok = await flushPendingSave();
    if (!ok) {
      showToast('Error al guardar cambios pendientes antes de archivar.');
      return;
    }
    const target = (await db.projects.get(id)) ?? projectsRef.current.find((p) => p.id === id);
    if (!target) return;
    const updated = { ...target, archived: !target.archived, updatedAt: Date.now() };
    await db.projects.put(updated);
    const nextList = projectsRef.current.map((p) => (p.id === id ? updated : p));
    projectsRef.current = nextList;
    setProjects(nextList);
    if (activeProjectRef.current?.id === id) {
      activeProjectRef.current = updated;
      setActiveProject(updated);
    }
  };

  const handleImportProjectFile = async (file: File) => {
    try {
      const ok = await flushPendingSave();
      if (!ok) {
        showToast('Error al guardar cambios pendientes antes de importar el proyecto.');
        return;
      }
      const parsed = JSON.parse(await file.text());
      const check = validateProjectBundle(parsed);
      if (!check.valid || !check.project) {
        showToast(check.error || 'Archivo de proyecto inválido.');
        return;
      }
      const imported: StageFlowProject = {
        ...check.project,
        id: createUid('proj'),
        updatedAt: Date.now(),
      };
      const savedImported = await saveProjectToDB(imported);
      const nextList = [savedImported, ...projectsRef.current];
      projectsRef.current = nextList;
      setProjects(nextList);
      activeProjectRef.current = savedImported;
      setActiveProject(savedImported);
      setHistory(createEmptyHistory());
      setSelectedStageShapeIds([]);
      setSelectedStageConnId(null);
      setSelectedDiagramNodeId(null);
      setSelectedDiagramEdgeId(null);
      saveStateRef.current = 'saved';
      setSaveState('saved');
      setSaveErrorMsg(null);
      await persistSettings({ ...settingsRef.current, lastActiveProjectId: savedImported.id });
      showToast(`Proyecto "${savedImported.metadata.showName}" importado correctamente.`);
    } catch {
      showToast('No se pudo leer el archivo JSON.');
    }
  };

  const handleAddLibraryItem = async (item: Omit<LibraryItem, 'id' | 'createdAt'>) => {
    const full: LibraryItem = { ...item, id: createUid('lib'), createdAt: Date.now() };
    await db.libraries.put(full);
    setLibraries((prev) => [full, ...prev]);
    showToast(`Guardado "${full.name}" en biblioteca.`);
  };

  const handleDeleteLibraryItem = async (id: string) => {
    await db.libraries.delete(id);
    setLibraries((prev) => prev.filter((i) => i.id !== id));
  };

  const handleImportLibraryItems = async (items: LibraryItem[]) => {
    await db.libraries.bulkPut(items);
    const all = await db.libraries.toArray();
    setLibraries(all);
    showToast(`Importados ${items.length} elementos a la biblioteca.`);
  };

  if (loading || !activeProject) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#141619] text-neutral-200 text-sm">
        Cargando StageFlow Studio...
      </div>
    );
  }

  const lang = settings.uiLanguage;
  const T = UI_TEXT[lang];
  const modLabels = MODULE_LABELS[lang];

  const selectModule = (mod: ModuleId) => {
    setActiveModule(mod);
    if (['inputlist', 'inventory', 'budget', 'schedule'].includes(mod)) {
      setShowInspector(false);
    } else if (['stageplot', 'diagrams', 'home'].includes(mod)) {
      setShowInspector(true);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-neutral-100 dark:bg-[#141619] text-neutral-900 dark:text-[#e5e7eb]">
      {/* TOP BAR */}
      <header className="h-12 shrink-0 border-b border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] px-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <img src="/icon.svg" alt="" className="w-5 h-5 rounded-xs" />
            <span className="font-display font-semibold text-sm tracking-tight whitespace-nowrap">
              {T.appName}
            </span>
          </div>

          <span className="text-neutral-300 dark:text-neutral-700" aria-hidden="true">/</span>

          <select
            aria-label="Proyecto activo"
            value={activeProject.id}
            onChange={(e) => handleOpenProject(e.target.value)}
            className="max-w-[230px] truncate rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1 text-xs font-medium"
          >
            {projects.filter((p) => !p.archived).map((p) => (
              <option key={p.id} value={p.id}>
                {p.metadata.showName}
              </option>
            ))}
          </select>

          {saveState === 'error' ? (
            <button
              type="button"
              onClick={() => void flushPendingSave()}
              title={saveErrorMsg || T.saveError}
              className="hidden md:flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-400 hover:bg-red-500/20 whitespace-nowrap"
            >
              <AlertTriangle className="w-3 h-3" />
              <span>{T.retrySave}</span>
            </button>
          ) : saveState === 'dirty' ? (
            <button
              type="button"
              onClick={() => void flushPendingSave()}
              title="Cambios pendientes de guardar (Ctrl+S)"
              className="hidden md:flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-400 hover:bg-amber-500/20 whitespace-nowrap"
            >
              <Save className="w-3 h-3" />
              <span>{T.saveNow}</span>
            </button>
          ) : (
            <span className="hidden md:inline text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
              {saveState === 'saving' ? T.saving : T.saved}
            </span>
          )}

          {!isOnline && (
            <span className="hidden lg:flex items-center gap-1 text-[11px] text-amber-500 whitespace-nowrap">
              <WifiOff className="w-3 h-3" /> {T.offline}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.undoStack.length === 0}
            title={T.undo}
            aria-label={T.undo}
            className="p-1.5 rounded border border-transparent hover:border-neutral-300 dark:hover:border-neutral-700 disabled:opacity-35"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={history.redoStack.length === 0}
            title={T.redo}
            aria-label={T.redo}
            className="p-1.5 rounded border border-transparent hover:border-neutral-300 dark:hover:border-neutral-700 disabled:opacity-35"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <label className="cursor-pointer hidden sm:flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2.5 py-1.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>{T.importBtn}</span>
            <input
              type="file"
              accept=".json,.stageflow.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportProjectFile(f);
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              const safe = (activeProject.metadata.showName || 'proyecto').replace(/[^a-zA-Z0-9_-]+/g, '_');
              downloadTextFile(JSON.stringify(activeProject, null, 2), `${safe}.stageflow.json`);
              showToast('Proyecto exportado en JSON.');
            }}
            className="hidden sm:flex items-center gap-1 rounded border border-neutral-300 dark:border-neutral-700 px-2.5 py-1.5 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{T.exportBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDossierModal(true)}
            className="flex items-center gap-1.5 rounded bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{T.dossierPdf}</span>
          </button>

          <PWAInstallButton label={T.installApp} />

          <button
            type="button"
            onClick={() => setShowInspector((v) => !v)}
            title={T.inspector}
            aria-label={T.inspector}
            className={`p-1.5 rounded border ${
              showInspector
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-500'
                : 'border-neutral-300 dark:border-neutral-700 text-neutral-500'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title={T.settings}
            aria-label={T.settings}
            className="p-1.5 rounded border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE: LEFT SIDEBAR + CENTER + RIGHT INSPECTOR */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Navigation Sidebar */}
        <nav
          aria-label="Módulos de producción"
          className="w-48 xl:w-52 shrink-0 border-r border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#171a20] flex flex-col justify-between py-2.5 px-2 overflow-y-auto"
        >
          <div className="space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const active = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectModule(item.id)}
                  className={`w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors text-left ${
                    active
                      ? 'bg-amber-600/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                      : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-[#1f232b] border border-transparent'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{modLabels[item.id]}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-3 mt-3 border-t border-neutral-200 dark:border-neutral-800 px-1 space-y-2 text-[11px]">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  persistSettings({
                    ...settings,
                    theme: settings.theme === 'dark' ? 'light' : 'dark',
                  })
                }
                className="flex items-center gap-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200"
              >
                {settings.theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{settings.theme === 'dark' ? T.lightMode : T.darkMode}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  persistSettings({
                    ...settings,
                    uiLanguage: settings.uiLanguage === 'es' ? 'ca' : 'es',
                  })
                }
                className="rounded border border-neutral-300 dark:border-neutral-700 px-1.5 py-0.5 font-mono uppercase text-[10px]"
              >
                {settings.uiLanguage}
              </button>
            </div>
          </div>
        </nav>

        {/* Center Active Tool */}
        <main className="flex-1 min-w-0 overflow-hidden relative">
          <Suspense
            fallback={
              <div className="h-full flex items-center justify-center text-xs text-neutral-500">
                Cargando módulo...
              </div>
            }
          >
            {activeModule === 'home' && (
              <HomeView
                project={activeProject}
                projects={projects}
                lang={lang}
                onOpenProject={handleOpenProject}
                onCreateFromTemplate={handleCreateFromTemplate}
                onNavigate={selectModule}
                onOpenDossierModal={() => setShowDossierModal(true)}
              />
            )}

            {activeModule === 'projects' && (
              <ProjectsView
                activeProject={activeProject}
                projects={projects}
                lang={lang}
                onUpdateProject={updateActiveProject}
                onOpenProject={handleOpenProject}
                onCreateFromTemplate={handleCreateFromTemplate}
                onDuplicateProject={handleDuplicateProject}
                onDeleteProject={handleDeleteProject}
                onToggleArchive={handleToggleArchive}
                onImportProjectFile={handleImportProjectFile}
                onFlushPendingSave={flushPendingSave}
                onReloadWorkspace={loadWorkspace}
              />
            )}

            {activeModule === 'stageplot' && (
              <StagePlotEditor
                stagePlot={activeProject.stagePlot}
                libraryItems={libraries}
                lang={lang}
                selectedShapeIds={selectedStageShapeIds}
                selectedConnectionId={selectedStageConnId}
                onSelectShapes={setSelectedStageShapeIds}
                onSelectConnection={setSelectedStageConnId}
                onChange={(nextStagePlot) =>
                  updateActiveProject({ ...activeProject, stagePlot: nextStagePlot })
                }
                onSaveToLibrary={handleAddLibraryItem}
              />
            )}

            {activeModule === 'diagrams' && (
              <DiagramEditor
                diagrams={activeProject.diagrams}
                activeDiagramId={activeProject.activeDiagramId}
                libraryItems={libraries}
                lang={lang}
                selectedNodeId={selectedDiagramNodeId}
                selectedEdgeId={selectedDiagramEdgeId}
                onSelectNode={setSelectedDiagramNodeId}
                onSelectEdge={setSelectedDiagramEdgeId}
                onSelectDiagram={(id) =>
                  updateActiveProject({ ...activeProject, activeDiagramId: id })
                }
                onChangeDiagrams={(nextDiagrams, nextActiveId) =>
                  updateActiveProject({
                    ...activeProject,
                    diagrams: nextDiagrams,
                    activeDiagramId: nextActiveId ?? activeProject.activeDiagramId,
                  })
                }
                onSaveBlockToLibrary={handleAddLibraryItem}
              />
            )}

            {activeModule === 'inputlist' && (
              <InputListView
                project={activeProject}
                lang={lang}
                onUpdateProject={updateActiveProject}
                onLocateStageShape={(shapeId) => {
                  setSelectedStageShapeIds([shapeId]);
                  selectModule('stageplot');
                }}
              />
            )}

            {activeModule === 'techrider' && (
              <TechnicalRiderView
                project={activeProject}
                lang={lang}
                onUpdateProject={updateActiveProject}
                onOpenDossierModal={() => setShowDossierModal(true)}
              />
            )}

            {activeModule === 'hospitality' && (
              <HospitalityRiderView
                project={activeProject}
                lang={lang}
                onUpdateProject={updateActiveProject}
              />
            )}

            {activeModule === 'inventory' && (
              <InventoryView
                project={activeProject}
                lang={lang}
                onUpdateProject={updateActiveProject}
              />
            )}

            {activeModule === 'budget' && (
              <BudgetView
                project={activeProject}
                lang={lang}
                onUpdateProject={updateActiveProject}
              />
            )}

            {activeModule === 'schedule' && (
              <ScheduleView
                project={activeProject}
                lang={lang}
                onUpdateProject={updateActiveProject}
              />
            )}

            {activeModule === 'libraries' && (
              <LibrariesView
                items={libraries}
                lang={lang}
                onAddItem={handleAddLibraryItem}
                onDeleteItem={handleDeleteLibraryItem}
                onImportItems={handleImportLibraryItems}
              />
            )}
          </Suspense>
        </main>

        {/* Right Contextual Inspector Panel */}
        {showInspector && (
          <aside className="hidden lg:block w-72 shrink-0 border-l border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#181b21] overflow-hidden">
            <RightInspector
              activeModule={activeModule}
              project={activeProject}
              lang={lang}
              selectedStageShapeIds={selectedStageShapeIds}
              selectedStageConnId={selectedStageConnId}
              selectedDiagramNodeId={selectedDiagramNodeId}
              selectedDiagramEdgeId={selectedDiagramEdgeId}
              onUpdateProject={updateActiveProject}
              onNavigateToChannel={() => setActiveModule('inputlist')}
            />
          </aside>
        )}
      </div>

      {/* Dossier PDF Modal */}
      {showDossierModal && (
        <Suspense fallback={null}>
          <DossierModal
            project={activeProject}
            defaultLang={settings.defaultExportLanguage}
            onClose={() => setShowDossierModal(false)}
          />
        </Suspense>
      )}

      {/* Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1a1d23] p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <h2 className="text-sm font-semibold">{T.settings} — StageFlow Studio</h2>
              <button type="button" onClick={() => setShowSettingsModal(false)} aria-label="Cerrar">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="flex items-center justify-between">
                <span>Tema visual</span>
                <select
                  value={settings.theme}
                  onChange={(e) => persistSettings({ ...settings, theme: e.target.value as ThemeMode })}
                  className="rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1"
                >
                  <option value="dark">Oscuro (Carbón Pro)</option>
                  <option value="light">Claro</option>
                </select>
              </label>
              <label className="flex items-center justify-between">
                <span>Idioma de la interfaz</span>
                <select
                  value={settings.uiLanguage}
                  onChange={(e) => persistSettings({ ...settings, uiLanguage: e.target.value as UILanguage })}
                  className="rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1"
                >
                  <option value="es">Español</option>
                  <option value="ca">Català</option>
                </select>
              </label>
              <label className="flex items-center justify-between">
                <span>Idioma por defecto en Dossier PDF</span>
                <select
                  value={settings.defaultExportLanguage}
                  onChange={(e) =>
                    persistSettings({ ...settings, defaultExportLanguage: e.target.value as ExportLanguage })
                  }
                  className="rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141619] px-2.5 py-1"
                >
                  <option value="es">Español</option>
                  <option value="ca">Català</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label className="flex items-center justify-between pt-1">
                <span>Guardado automático en IndexedDB</span>
                <input
                  type="checkbox"
                  checked={settings.autosaveEnabled}
                  onChange={(e) => {
                    const nextAutosave = e.target.checked;
                    void persistSettings({ ...settings, autosaveEnabled: nextAutosave });
                    if (nextAutosave && saveQueueRef.current?.hasPending()) {
                      void flushPendingSave();
                    }
                  }}
                />
              </label>
            </div>
            <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 text-[11px] text-neutral-500">
              Todos los datos se almacenan localmente en IndexedDB (sin servidores externos ni cuentas obligatorias). Usa Ctrl+S para forzar guardado manual.
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-50 rounded-md border border-teal-500/40 bg-[#1a1d23] px-3.5 py-2 text-xs text-teal-300 shadow-lg">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
