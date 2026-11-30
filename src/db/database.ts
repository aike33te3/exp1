import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  LibraryItem,
  ProjectRevision,
  StageFlowProject,
} from '../types/stageflow';
import { buildActivitat1Project, createUid, STARTER_LIBRARY_ITEMS } from '../data/templates';

export class StageFlowDB extends Dexie {
  projects!: Table<StageFlowProject, string>;
  libraries!: Table<LibraryItem, string>;
  revisions!: Table<ProjectRevision, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('StageFlowStudioDB');
    this.version(1).stores({
      projects: 'id, updatedAt, archived, metadata.showName',
      libraries: 'id, category, name, createdAt',
      revisions: 'id, projectId, savedAt',
      settings: 'id',
    });
  }
}

export const db = new StageFlowDB();

export async function initializeDatabaseIfEmpty(): Promise<{
  settings: AppSettings;
  projects: StageFlowProject[];
  libraries: LibraryItem[];
}> {
  let settings = await db.settings.get('global');
  if (!settings) {
    settings = {
      id: 'global',
      theme: 'dark',
      uiLanguage: 'es',
      defaultExportLanguage: 'es',
      autosaveEnabled: true,
    };
    await db.settings.put(settings);
  }

  let projects = await db.projects.orderBy('updatedAt').reverse().toArray();
  if (projects.length === 0) {
    const starter = buildActivitat1Project();
    await db.projects.put(starter);
    await saveProjectRevision(starter, 'Proyecto inicial (Plantilla Activitat 1)');
    settings = { ...settings, lastActiveProjectId: starter.id };
    await db.settings.put(settings);
    projects = [starter];
  }

  let libraries = await db.libraries.toArray();
  if (libraries.length === 0) {
    const now = Date.now();
    const seeded: LibraryItem[] = STARTER_LIBRARY_ITEMS.map((item) => ({
      ...item,
      createdAt: now,
    }));
    await db.libraries.bulkPut(seeded);
    libraries = seeded;
  }

  return { settings, projects, libraries };
}

export async function saveProjectToDB(project: StageFlowProject): Promise<StageFlowProject> {
  const updated: StageFlowProject = {
    ...project,
    updatedAt: Date.now(),
  };
  await db.projects.put(updated);
  return updated;
}

export async function saveProjectRevision(project: StageFlowProject, summary: string): Promise<void> {
  const rev: ProjectRevision = {
    id: createUid('rev'),
    projectId: project.id,
    savedAt: Date.now(),
    summary,
    snapshot: structuredClone(project),
  };
  await db.revisions.put(rev);

  // Keep max 25 revisions per project to keep IndexedDB lean
  const allRevs = await db.revisions.where('projectId').equals(project.id).sortBy('savedAt');
  if (allRevs.length > 25) {
    const toDelete = allRevs.slice(0, allRevs.length - 25).map((r) => r.id);
    await db.revisions.bulkDelete(toDelete);
  }
}

export async function getProjectRevisions(projectId: string): Promise<ProjectRevision[]> {
  const revs = await db.revisions.where('projectId').equals(projectId).sortBy('savedAt');
  return revs.reverse();
}

export async function exportFullWorkspaceBackup(): Promise<string> {
  const [projects, libraries, settings] = await Promise.all([
    db.projects.toArray(),
    db.libraries.toArray(),
    db.settings.get('global'),
  ]);
  return JSON.stringify(
    {
      format: 'stageflow-workspace-backup-v1',
      exportedAt: new Date().toISOString(),
      projects,
      libraries,
      settings,
    },
    null,
    2
  );
}

export async function importFullWorkspaceBackup(jsonText: string): Promise<{ importedProjects: number; importedLibraries: number }> {
  const parsed = JSON.parse(jsonText) as {
    format?: string;
    projects?: StageFlowProject[];
    libraries?: LibraryItem[];
  };
  if (parsed.format !== 'stageflow-workspace-backup-v1' || !Array.isArray(parsed.projects)) {
    throw new Error('Archivo de copia de seguridad no válido.');
  }
  await db.projects.bulkPut(parsed.projects);
  let libCount = 0;
  if (Array.isArray(parsed.libraries) && parsed.libraries.length > 0) {
    await db.libraries.bulkPut(parsed.libraries);
    libCount = parsed.libraries.length;
  }
  return { importedProjects: parsed.projects.length, importedLibraries: libCount };
}
