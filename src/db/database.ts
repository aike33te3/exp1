import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  LibraryItem,
  ProjectRevision,
  StageFlowProject,
} from '../types/stageflow';
import { buildActivitat1Project, createUid, STARTER_LIBRARY_ITEMS } from '../data/templates';
import { CURRENT_SCHEMA_VERSION, migrateProject, validateWorkspaceBackup } from '../utils/projectMigrations';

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
    this.version(2)
      .stores({
        projects: 'id, schemaVersion, updatedAt, archived, metadata.showName',
        libraries: 'id, category, name, createdAt',
        revisions: 'id, projectId, savedAt',
        settings: 'id',
      })
      .upgrade(async (tx) => {
        await tx
          .table('projects')
          .toCollection()
          .modify((proj: Partial<StageFlowProject>) => {
            const migrated = migrateProject(proj);
            Object.assign(proj, migrated);
          });
      });
    this.version(3)
      .stores({
        projects: 'id, schemaVersion, updatedAt, archived, metadata.showName',
        libraries: 'id, category, name, createdAt',
        revisions: 'id, projectId, savedAt',
        settings: 'id',
      })
      .upgrade(async (tx) => {
        await tx
          .table('projects')
          .toCollection()
          .modify((proj: Partial<StageFlowProject>) => {
            const migrated = migrateProject(proj);
            Object.assign(proj, migrated);
          });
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
    const starter = migrateProject(buildActivitat1Project());
    await db.projects.put(starter);
    await saveProjectRevision(starter, 'Proyecto inicial (Plantilla Activitat 1)');
    settings = { ...settings, lastActiveProjectId: starter.id };
    await db.settings.put(settings);
    projects = [starter];
  } else {
    // Normalize any legacy projects transparently
    projects = projects.map((p) => (p.schemaVersion === CURRENT_SCHEMA_VERSION ? p : migrateProject(p)));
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
    schemaVersion: CURRENT_SCHEMA_VERSION,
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
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      projects,
      libraries,
      settings,
    },
    null,
    2
  );
}

export async function importFullWorkspaceBackup(
  jsonText: string
): Promise<{ importedProjects: number; importedLibraries: number; restoredSettings: boolean }> {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  const check = validateWorkspaceBackup(raw);
  if (!check.valid) {
    throw new Error(check.error || 'Archivo de copia de seguridad no válido.');
  }

  await db.projects.bulkPut(check.projects);
  if (check.libraries.length > 0) {
    await db.libraries.bulkPut(check.libraries);
  }
  if (check.settings) {
    await db.settings.put(check.settings);
  }
  return {
    importedProjects: check.projects.length,
    importedLibraries: check.libraries.length,
    restoredSettings: Boolean(check.settings),
  };
}
