import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createFrozenSnapshot } from '../engines/graphs/compute.ts';
import type {
  GraphLinkMode,
  GraphType,
  OgiveCurveStyle,
} from '../engines/graphs/types.ts';
import type { WorkspaceSplitLayout } from '../engines/layout/types.ts';
import { useSettings } from '../settings/SettingsContext.tsx';
import {
  MATHSPACE_EXTENSION,
  MATHSPACE_MIME,
  packMathspaceArchive,
  rekeyUnpackedArchive,
  unpackMathspaceArchive,
} from '../exporters/mathspaceArchive.ts';
import {
  openFileWithFallback,
  sanitiseFilename,
  saveBytesWithFallback,
} from '../storage/fileAccess.ts';
import {
  createDefaultGraphPage,
  createProjectRecord,
  generateId,
  getDesktopBridge,
  getStorageAdapter,
  sanitiseProjectTitle,
} from '../storage/index.ts';
import { createProjectTabLockManager } from '../storage/projectTabLock.ts';
import type {
  ProjectCanvasPage,
  ProjectDataset,
  ProjectDialogMode,
  ProjectRecord,
  ProjectSnapshot,
  SaveStatus,
  StorageUsageInfo,
} from '../types/index.ts';

export interface ActiveCanvasController {
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  canPaste: boolean;
  activePageTitle: string;
  undo: () => void;
  redo: () => void;
  cut: () => void;
  copy: () => void;
  paste: () => void;
  duplicateSelection: () => void;
  deleteSelection: () => void;
  addPage: () => void;
  clearPage: () => void;
  insertText: () => void;
  insertEquation: () => void;
  insertImage: () => void;
  insertTable: () => void;
  insertLink: () => void;
  openShapesPicker: () => void;
  toggleTemplatesPanel: () => void;
}

export interface ActiveDataController {
  hasActiveDataset: boolean;
  openImport: () => void;
  exportCsv: () => void;
  exportXlsx: () => void;
  printFrequencyTable: () => void;
}

const AUTOSAVE_DELAY_MS = 1000;

interface ProjectContextValue {
  isLoading: boolean;
  projects: ProjectRecord[];
  recentProjects: ProjectRecord[];
  deletedProjects: ProjectRecord[];
  activeProject: ProjectRecord | null;
  lastProject: ProjectRecord | null;
  saveStatus: SaveStatus;
  saveError: string | null;
  lastSavedAt: string | null;
  isOnline: boolean;
  tabConflict: boolean;
  tabConflictDismissed: boolean;
  dismissTabConflict: () => void;
  storageUsage: StorageUsageInfo;
  refreshStorageUsage: () => Promise<void>;
  requestPersistentStorage: () => Promise<void>;

  dialogMode: ProjectDialogMode;
  renameTargetId: string | null;
  openDialog: (mode: Exclude<ProjectDialogMode, null>, renameId?: string) => void;
  closeDialog: () => void;

  createProject: (title?: string) => Promise<ProjectRecord>;
  openProject: (id: string) => Promise<void>;
  renameProject: (id: string, title: string, saveImmediately?: boolean) => Promise<void>;
  updateActiveTitle: (title: string) => void;
  duplicateProject: (id: string) => Promise<ProjectRecord | null>;
  closeProject: () => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  restoreProject: (id: string) => Promise<void>;
  permanentlyDeleteProject: (id: string) => Promise<void>;
  saveNow: () => Promise<void>;
  retrySave: () => Promise<void>;

  snapshots: ProjectSnapshot[];
  refreshSnapshots: (projectId?: string) => Promise<void>;
  createManualSnapshot: () => Promise<void>;
  restoreFromSnapshot: (snapshotId: string) => Promise<void>;

  updateActiveProjectPages: (
    nextPages: ProjectCanvasPage[],
    nextActivePageId?: string | null,
  ) => void;
  updateActiveProjectGraphPages: (
    nextPages: ProjectCanvasPage[],
    nextActivePageId?: string | null,
  ) => void;
  sendDatasetToGraph: (options: {
    datasetId: string;
    graphType: GraphType;
    linkMode?: GraphLinkMode;
    ogiveStyle?: OgiveCurveStyle;
    title?: string;
  }) => void;
  updateActiveProjectDatasets: (nextDatasets: ProjectDataset[]) => void;
  updateActiveProjectReferenceFiles: (
    nextFiles: ProjectRecord['referenceFiles'],
    activeRefId?: string | null,
  ) => void;
  updateActiveProjectLayout: (nextLayout: WorkspaceSplitLayout) => void;
  updateActiveProjectProperties: (patch: {
    title: string;
    author?: string;
    subject?: string;
    description?: string;
  }) => void;
  saveMathspaceFile: (mode: 'save-as' | 'copy') => Promise<boolean>;
  openMathspaceFile: (mode: 'open' | 'import') => Promise<boolean>;
  canvasController: ActiveCanvasController | null;
  setCanvasController: (controller: ActiveCanvasController | null) => void;
  dataController: ActiveDataController | null;
  setDataController: (controller: ActiveDataController | null) => void;
  templatesPanelOpen: boolean;
  setTemplatesPanelOpen: (open: boolean) => void;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const { settings, setActiveRoute, requestConfirmation, pushToast, recordExportHistory } =
    useSettings();

  const [isLoading, setIsLoading] = useState(true);
  const [allProjects, setAllProjects] = useState<ProjectRecord[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectRecord | null>(null);
  const [lastProjectId, setLastProjectId] = useState<string | null>(null);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [tabConflict, setTabConflict] = useState(false);
  const [tabConflictDismissed, setTabConflictDismissed] = useState(false);

  const [storageUsage, setStorageUsage] = useState<StorageUsageInfo>({
    supported: false,
    persisted: null,
    usageBytes: null,
    quotaBytes: null,
  });

  const [dialogMode, setDialogMode] = useState<ProjectDialogMode>(null);
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<ProjectSnapshot[]>([]);
  const [canvasController, setCanvasController] = useState<ActiveCanvasController | null>(null);
  const [dataController, setDataController] = useState<ActiveDataController | null>(null);
  const [templatesPanelOpen, setTemplatesPanelOpen] = useState<boolean>(false);

  const pendingProjectRef = useRef<ProjectRecord | null>(null);
  const activeProjectRef = useRef<ProjectRecord | null>(null);
  const inFlightSaveRef = useRef<Promise<boolean> | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);
  const lockManagerRef = useRef<ReturnType<typeof createProjectTabLockManager> | null>(null);
  const settingsRef = useRef(settings);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    activeProjectRef.current = activeProject;
  }, [activeProject]);

  const refreshStorageUsage = useCallback(async () => {
    const adapter = getStorageAdapter();
    const info = await adapter.getStorageUsage();
    setStorageUsage(info);
  }, []);

  const refreshProjectsList = useCallback(async () => {
    const adapter = getStorageAdapter();
    const list = await adapter.listProjects({ includeDeleted: true });
    setAllProjects(list);
    return list;
  }, []);

  const refreshSnapshots = useCallback(async (projectId?: string) => {
    const targetId = projectId ?? activeProjectRef.current?.id;
    if (!targetId) {
      setSnapshots([]);
      return;
    }
    const adapter = getStorageAdapter();
    const list = await adapter.listSnapshots(targetId);
    setSnapshots(list);
  }, []);

  const commitSave = useCallback(
    async (projectToSave: ProjectRecord): Promise<boolean> => {
      const task = (async (): Promise<boolean> => {
        const adapter = getStorageAdapter();
        setSaveStatus('saving');
        setSaveError(null);
        try {
          const saved = await adapter.saveProject(projectToSave);
          // Only mark pending cleared if no newer edit arrived while the transaction was in flight.
          if (pendingProjectRef.current?.updatedAt === projectToSave.updatedAt) {
            pendingProjectRef.current = null;
          }
          setAllProjects((prev) => {
            const exists = prev.some((p) => p.id === saved.id);
            const next = exists
              ? prev.map((p) => (p.id === saved.id ? saved : p))
              : [saved, ...prev];
            return [...next].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
          });
          setSaveStatus('saved');
          setLastSavedAt(saved.updatedAt);

          // Background recovery snapshot check (at most once every 5 minutes, last 10 kept).
          const createdSnap = await adapter.maybeCreateSnapshot(saved);
          if (createdSnap && activeProjectRef.current?.id === saved.id) {
            await refreshSnapshots(saved.id);
          }
          void refreshStorageUsage();
          return true;
        } catch (err) {
          const message =
            err instanceof Error && err.message
              ? err.message
              : 'Unable to write to local IndexedDB storage.';
          setSaveStatus('error');
          setSaveError(message);
          return false;
        }
      })();
      inFlightSaveRef.current = task;
      try {
        return await task;
      } finally {
        if (inFlightSaveRef.current === task) {
          inFlightSaveRef.current = null;
        }
      }
    },
    [refreshSnapshots, refreshStorageUsage],
  );

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (inFlightSaveRef.current) {
      await inFlightSaveRef.current.catch(() => false);
    }
    const pending = pendingProjectRef.current;
    if (!pending) {
      return;
    }
    await commitSave(pending);
  }, [commitSave]);

  const scheduleAutosave = useCallback(
    (project: ProjectRecord) => {
      pendingProjectRef.current = project;
      setSaveStatus('dirty');
      setSaveError(null);

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        const toSave = pendingProjectRef.current;
        if (toSave) {
          void commitSave(toSave);
        }
      }, AUTOSAVE_DELAY_MS);
    },
    [commitSave],
  );

  // Online / offline listeners.
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Electron desktop close hook: wait until pending/in-flight autosave finishes.
  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop) return;
    desktop.onBeforeClose(() => flushPendingSave());
  }, [flushPendingSave]);

  // Multi-tab lock manager.
  useEffect(() => {
    const manager = createProjectTabLockManager((hasConflict) => {
      setTabConflict(hasConflict);
      if (hasConflict) {
        setTabConflictDismissed(false);
      }
    });
    lockManagerRef.current = manager;
    return () => {
      manager.destroy();
      lockManagerRef.current = null;
    };
  }, []);

  // Keep lock synchronized with active project.
  useEffect(() => {
    lockManagerRef.current?.claim(activeProject?.id ?? null);
  }, [activeProject?.id]);

  // Initial load: read IndexedDB projects, reopen last project, and request persistent storage.
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const adapter = getStorageAdapter();
        const [list, storedLastId] = await Promise.all([
          adapter.listProjects({ includeDeleted: true }),
          adapter.getLastProjectId(),
        ]);
        if (cancelled) return;

        setAllProjects(list);
        setLastProjectId(storedLastId);

        if (storedLastId) {
          const match = list.find((p) => p.id === storedLastId && p.deletedAt === null);
          if (match) {
            setActiveProject(match);
            setSaveStatus('saved');
            setLastSavedAt(match.updatedAt);
            const snaps = await adapter.listSnapshots(match.id);
            if (!cancelled) {
              setSnapshots(snaps);
            }
          }
        }

        // Request persistent storage silently once on start.
        if (adapter.requestPersistentStorage) {
          await adapter.requestPersistentStorage();
        }
        const info = await adapter.getStorageUsage();
        if (!cancelled) {
          setStorageUsage(info);
        }
      } catch (err) {
        if (!cancelled) {
          setSaveStatus('error');
          setSaveError(
            err instanceof Error ? err.message : 'Unable to open local project storage.',
          );
        }
      } finally {
        if (!cancelled) {
          hydratedRef.current = true;
          setIsLoading(false);
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Immediately flush pending autosave when page is hidden or tab is closing.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingSave();
      }
    };
    const handlePageHide = () => {
      void flushPendingSave();
      lockManagerRef.current?.release();
    };
    const handleBeforeUnload = () => {
      void flushPendingSave();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [flushPendingSave]);

  const requestPersistentStorage = useCallback(async () => {
    const adapter = getStorageAdapter();
    const granted = await adapter.requestPersistentStorage();
    await refreshStorageUsage();
    if (granted === true) {
      pushToast('Persistent local storage granted.');
    } else if (granted === false) {
      pushToast('Browser kept storage as best-effort; data remains saved locally.');
    } else {
      pushToast('Persistent storage API is not supported in this browser.');
    }
  }, [pushToast, refreshStorageUsage]);

  const openDialog = useCallback(
    (mode: Exclude<ProjectDialogMode, null>, renameId?: string) => {
      setRenameTargetId(renameId ?? activeProjectRef.current?.id ?? null);
      setDialogMode(mode);
      if (mode === 'recovery') {
        void refreshSnapshots();
      }
      if (mode === 'open' || mode === 'deleted') {
        void refreshProjectsList();
        void refreshStorageUsage();
      }
    },
    [refreshProjectsList, refreshSnapshots, refreshStorageUsage],
  );

  const closeDialog = useCallback(() => {
    setDialogMode(null);
    setRenameTargetId(null);
  }, []);

  const openProject = useCallback(
    async (id: string) => {
      await flushPendingSave();
      const adapter = getStorageAdapter();
      const found = await adapter.getProject(id);
      if (!found || found.deletedAt !== null) {
        pushToast('That project could not be found.');
        return;
      }
      const now = new Date().toISOString();
      const opened: ProjectRecord = {
        ...found,
        lastOpenedAt: now,
      };
      const saved = await adapter.saveProject(opened);
      await adapter.setLastProjectId(saved.id);
      setActiveProject(saved);
      setLastProjectId(saved.id);
      setSaveStatus('saved');
      setLastSavedAt(saved.updatedAt);
      setTabConflictDismissed(false);
      await refreshProjectsList();
      await refreshSnapshots(saved.id);
      // Restore the studio route saved in the project layout (unless user is in settings).
      if (saved.layout.activeRoute !== 'settings') {
        setActiveRoute(saved.layout.activeRoute);
      }
    },
    [flushPendingSave, pushToast, refreshProjectsList, refreshSnapshots, setActiveRoute],
  );

  const createProject = useCallback(
    async (title?: string) => {
      await flushPendingSave();
      const adapter = getStorageAdapter();
      const s = settingsRef.current;
      const targetRoute =
        s.activeRoute === 'home' || s.activeRoute === 'settings' ? 'writing' : s.activeRoute;
      const project = createProjectRecord({
        title,
        activeRoute: targetRoute,
        sidebarMode: s.panels.sidebarMode,
        propertiesPanelOpen: s.panels.propertiesPanelOpen,
        propertiesPanelWidth: s.panels.propertiesPanelWidth,
      });
      const saved = await adapter.saveProject(project);
      await adapter.setLastProjectId(saved.id);
      await adapter.maybeCreateSnapshot(saved, { force: true, reason: 'auto' });
      setActiveProject(saved);
      setLastProjectId(saved.id);
      setSaveStatus('saved');
      setLastSavedAt(saved.updatedAt);
      setTabConflictDismissed(false);
      setActiveRoute(targetRoute);
      await refreshProjectsList();
      await refreshSnapshots(saved.id);
      void refreshStorageUsage();
      return saved;
    },
    [
      flushPendingSave,
      refreshProjectsList,
      refreshSnapshots,
      refreshStorageUsage,
      setActiveRoute,
    ],
  );

  const updateActiveTitle = useCallback(
    (title: string) => {
      setActiveProject((prev) => {
        if (!prev) return prev;
        const updated: ProjectRecord = {
          ...prev,
          title,
          updatedAt: new Date().toISOString(),
        };
        scheduleAutosave({
          ...updated,
          title: sanitiseProjectTitle(title),
        });
        return updated;
      });
    },
    [scheduleAutosave],
  );

  const renameProject = useCallback(
    async (id: string, rawTitle: string, saveImmediately = true) => {
      const nextTitle = sanitiseProjectTitle(rawTitle);
      const now = new Date().toISOString();

      if (activeProjectRef.current?.id === id) {
        const updated: ProjectRecord = {
          ...activeProjectRef.current,
          title: nextTitle,
          updatedAt: now,
        };
        setActiveProject(updated);
        if (saveImmediately) {
          pendingProjectRef.current = updated;
          await flushPendingSave();
        } else {
          scheduleAutosave(updated);
        }
        return;
      }

      const adapter = getStorageAdapter();
      const target = await adapter.getProject(id);
      if (!target) return;
      await adapter.saveProject({ ...target, title: nextTitle, updatedAt: now });
      await refreshProjectsList();
    },
    [flushPendingSave, refreshProjectsList, scheduleAutosave],
  );

  const duplicateProject = useCallback(
    async (id: string) => {
      await flushPendingSave();
      const adapter = getStorageAdapter();
      const source = await adapter.getProject(id);
      if (!source) return null;

      const copy = createProjectRecord({
        title: `${source.title} (copy)`,
        activeRoute: source.layout.activeRoute,
        sidebarMode: source.layout.sidebarMode,
        propertiesPanelOpen: source.layout.propertiesPanelOpen,
        propertiesPanelWidth: source.layout.propertiesPanelWidth,
      });
      copy.canvasPages = JSON.parse(JSON.stringify(source.canvasPages)) as ProjectRecord['canvasPages'];
      copy.graphPages = JSON.parse(
        JSON.stringify(source.graphPages ?? []),
      ) as ProjectRecord['graphPages'];
      copy.datasets = JSON.parse(JSON.stringify(source.datasets)) as ProjectRecord['datasets'];
      copy.referenceFiles = JSON.parse(
        JSON.stringify(source.referenceFiles),
      ) as ProjectRecord['referenceFiles'];
      copy.activeCanvasPageId = copy.canvasPages[0]?.id ?? null;
      copy.activeGraphPageId = copy.graphPages?.[0]?.id ?? null;
      copy.projectSettings = { ...source.projectSettings };

      const saved = await adapter.saveProject(copy);
      await adapter.setLastProjectId(saved.id);
      setActiveProject(saved);
      setLastProjectId(saved.id);
      setSaveStatus('saved');
      setLastSavedAt(saved.updatedAt);
      setTabConflictDismissed(false);
      await refreshProjectsList();
      await refreshSnapshots(saved.id);
      pushToast(`Created "${saved.title}".`);
      return saved;
    },
    [flushPendingSave, pushToast, refreshProjectsList, refreshSnapshots],
  );

  const closeProject = useCallback(async () => {
    await flushPendingSave();
    const adapter = getStorageAdapter();
    await adapter.setLastProjectId(null);
    setActiveProject(null);
    setLastProjectId(null);
    setSnapshots([]);
    setSaveStatus('idle');
    setSaveError(null);
    setTabConflictDismissed(false);
    setActiveRoute('home');
  }, [flushPendingSave, setActiveRoute]);

  const restoreProject = useCallback(
    async (id: string) => {
      const adapter = getStorageAdapter();
      const restored = await adapter.restoreProject(id);
      if (!restored) return;
      await refreshProjectsList();
      pushToast(`Restored "${restored.title}".`);
    },
    [pushToast, refreshProjectsList],
  );

  const deleteProject = useCallback(
    async (id: string) => {
      const target = allProjects.find((p) => p.id === id) ?? activeProjectRef.current;
      const title = target?.title ?? 'project';

      requestConfirmation({
        title: `Delete "${title}"?`,
        message:
          'This moves the project to Recently deleted so you can restore it later. You can also undo straight away.',
        confirmLabel: 'Move to Recently deleted',
        destructive: true,
        onConfirm: () => {
          void (async () => {
            if (activeProjectRef.current?.id === id) {
              await flushPendingSave();
            }
            const adapter = getStorageAdapter();
            await adapter.softDeleteProject(id);
            if (activeProjectRef.current?.id === id) {
              await adapter.setLastProjectId(null);
              setActiveProject(null);
              setLastProjectId(null);
              setSnapshots([]);
              setSaveStatus('idle');
              setActiveRoute('home');
            }
            await refreshProjectsList();
            pushToast(`Moved "${title}" to Recently deleted.`, () => {
              void restoreProject(id);
            });
          })();
        },
      });
    },
    [
      allProjects,
      flushPendingSave,
      pushToast,
      refreshProjectsList,
      requestConfirmation,
      restoreProject,
      setActiveRoute,
    ],
  );

  const permanentlyDeleteProject = useCallback(
    async (id: string) => {
      const target = allProjects.find((p) => p.id === id);
      const title = target?.title ?? 'project';

      requestConfirmation({
        title: `Delete "${title}" permanently?`,
        message:
          'This removes the project and all of its recovery snapshots from this device permanently. This cannot be undone.',
        confirmLabel: 'Delete permanently',
        destructive: true,
        onConfirm: () => {
          void (async () => {
            const adapter = getStorageAdapter();
            await adapter.permanentlyDeleteProject(id);
            await refreshProjectsList();
            void refreshStorageUsage();
            pushToast(`Permanently deleted "${title}".`);
          })();
        },
      });
    },
    [allProjects, pushToast, refreshProjectsList, refreshStorageUsage, requestConfirmation],
  );

  const saveNow = useCallback(async () => {
    const current = pendingProjectRef.current ?? activeProjectRef.current;
    if (!current) {
      return;
    }
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const ok = await commitSave({
      ...current,
      title: sanitiseProjectTitle(current.title),
      updatedAt: new Date().toISOString(),
    });
    if (ok) {
      pushToast('Project saved locally.');
    }
  }, [commitSave, pushToast]);

  const retrySave = useCallback(async () => {
    const target = pendingProjectRef.current ?? activeProjectRef.current;
    if (!target) return;
    await commitSave(target);
  }, [commitSave]);

  const createManualSnapshot = useCallback(async () => {
    const current = activeProjectRef.current;
    if (!current) return;
    await flushPendingSave();
    const adapter = getStorageAdapter();
    const snap = await adapter.maybeCreateSnapshot(
      pendingProjectRef.current ?? current,
      { force: true, reason: 'manual' },
    );
    if (snap) {
      await refreshSnapshots(current.id);
      void refreshStorageUsage();
      pushToast('Recovery snapshot saved.');
    }
  }, [flushPendingSave, pushToast, refreshSnapshots, refreshStorageUsage]);

  const restoreFromSnapshot = useCallback(
    async (snapshotId: string) => {
      const target = snapshots.find((s) => s.id === snapshotId);
      if (!target) return;

      requestConfirmation({
        title: 'Restore recovery snapshot?',
        message: `Restore "${target.projectTitle}" from ${new Date(
          target.createdAt,
        ).toLocaleString('en-GB')}? A backup snapshot of the current state will be kept automatically.`,
        confirmLabel: 'Restore snapshot',
        destructive: false,
        onConfirm: () => {
          void (async () => {
            const adapter = getStorageAdapter();
            const restored = await adapter.restoreSnapshot(snapshotId);
            if (!restored) {
              pushToast('Snapshot could not be restored.');
              return;
            }
            setActiveProject(restored);
            setSaveStatus('saved');
            setLastSavedAt(restored.updatedAt);
            await refreshProjectsList();
            await refreshSnapshots(restored.id);
            pushToast(`Restored snapshot "${restored.title}".`);
          })();
        },
      });
    },
    [pushToast, refreshProjectsList, refreshSnapshots, requestConfirmation, snapshots],
  );

  // Persist active route inside the open project's layout without interrupting user work.
  useEffect(() => {
    if (!hydratedRef.current || !activeProjectRef.current) {
      return;
    }
    if (settings.activeRoute === 'settings') {
      return;
    }
    const prev = activeProjectRef.current;
    if (prev.layout.activeRoute === settings.activeRoute) {
      return;
    }
    const updated: ProjectRecord = {
      ...prev,
      updatedAt: new Date().toISOString(),
      layout: {
        ...prev.layout,
        activeRoute: settings.activeRoute,
      },
    };
    setActiveProject(updated);
    scheduleAutosave(updated);
  }, [settings.activeRoute, scheduleAutosave]);

  const projects = useMemo(
    () =>
      allProjects
        .filter((p) => p.deletedAt === null)
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
    [allProjects],
  );

  const recentProjects = useMemo(() => projects.slice(0, 5), [projects]);

  const deletedProjects = useMemo(
    () =>
      allProjects
        .filter((p) => p.deletedAt !== null)
        .sort((a, b) => Date.parse(b.deletedAt ?? '') - Date.parse(a.deletedAt ?? '')),
    [allProjects],
  );

  const lastProject = useMemo(() => {
    if (activeProject) return activeProject;
    if (lastProjectId) {
      const match = projects.find((p) => p.id === lastProjectId);
      if (match) return match;
    }
    return projects[0] ?? null;
  }, [activeProject, lastProjectId, projects]);

  const updateActiveProjectPages = useCallback(
    (nextPages: ProjectCanvasPage[], nextActivePageId?: string | null) => {
      const current = activeProjectRef.current;
      if (!current) return;
      const updated: ProjectRecord = {
        ...current,
        updatedAt: new Date().toISOString(),
        canvasPages: nextPages,
        activeCanvasPageId:
          nextActivePageId !== undefined ? nextActivePageId : current.activeCanvasPageId,
      };
      activeProjectRef.current = updated;
      setActiveProject(updated);
      scheduleAutosave(updated);
    },
    [scheduleAutosave],
  );

  const updateActiveProjectGraphPages = useCallback(
    (nextPages: ProjectCanvasPage[], nextActivePageId?: string | null) => {
      const current = activeProjectRef.current;
      if (!current) return;
      const updated: ProjectRecord = {
        ...current,
        updatedAt: new Date().toISOString(),
        graphPages: nextPages,
        activeGraphPageId:
          nextActivePageId !== undefined ? nextActivePageId : current.activeGraphPageId,
      };
      activeProjectRef.current = updated;
      setActiveProject(updated);
      scheduleAutosave(updated);
    },
    [scheduleAutosave],
  );

  const sendDatasetToGraph = useCallback(
    (options: {
      datasetId: string;
      graphType: GraphType;
      linkMode?: GraphLinkMode;
      ogiveStyle?: OgiveCurveStyle;
      title?: string;
    }) => {
      const current = activeProjectRef.current;
      if (!current) return;
      const dataset = current.datasets.find((d) => d.id === options.datasetId);
      if (!dataset) return;
      const existingPages = current.graphPages ?? [];
      const activePages = existingPages.filter((p) => p.deletedAt === null);
      const nextOrder = activePages.length;
      const linkMode: GraphLinkMode = options.linkMode ?? 'linked';
      const newPage = createDefaultGraphPage(
        options.title?.trim() || `${dataset.name} (${nextOrder + 1})`,
        nextOrder,
        {
          mode: 'auto',
          datasetId: dataset.id,
          graphType: options.graphType,
          linkMode,
          frozenSnapshot: linkMode === 'frozen' ? createFrozenSnapshot(dataset) : null,
          ogiveStyle: options.ogiveStyle ?? 'smooth',
          title: '',
        },
      );
      const updated: ProjectRecord = {
        ...current,
        updatedAt: new Date().toISOString(),
        graphPages: [...existingPages, newPage],
        activeGraphPageId: newPage.id,
        layout: {
          ...current.layout,
          activeRoute: 'graph',
        },
      };
      activeProjectRef.current = updated;
      setActiveProject(updated);
      scheduleAutosave(updated);
      setActiveRoute('graph');
      pushToast(`Sent "${dataset.name}" to Graph Studio.`);
    },
    [pushToast, scheduleAutosave, setActiveRoute],
  );

  const updateActiveProjectDatasets = useCallback(
    (nextDatasets: ProjectDataset[]) => {
      const current = activeProjectRef.current;
      if (!current) return;
      const updated: ProjectRecord = {
        ...current,
        updatedAt: new Date().toISOString(),
        datasets: nextDatasets,
      };
      activeProjectRef.current = updated;
      setActiveProject(updated);
      scheduleAutosave(updated);
    },
    [scheduleAutosave],
  );

  const updateActiveProjectReferenceFiles = useCallback(
    (nextFiles: ProjectRecord['referenceFiles'], activeRefId?: string | null) => {
      const current = activeProjectRef.current;
      if (!current) return;
      const updated: ProjectRecord = {
        ...current,
        updatedAt: new Date().toISOString(),
        referenceFiles: nextFiles,
        activeReferenceFileId:
          activeRefId === undefined ? current.activeReferenceFileId : activeRefId,
      };
      activeProjectRef.current = updated;
      setActiveProject(updated);
      scheduleAutosave(updated);
    },
    [scheduleAutosave],
  );

  const updateActiveProjectLayout = useCallback(
    (nextLayout: WorkspaceSplitLayout) => {
      const current = activeProjectRef.current;
      if (!current) return;
      const updated: ProjectRecord = {
        ...current,
        updatedAt: new Date().toISOString(),
        workspaceLayout: nextLayout,
      };
      activeProjectRef.current = updated;
      setActiveProject(updated);
      scheduleAutosave(updated);
    },
    [scheduleAutosave],
  );

  const updateActiveProjectProperties = useCallback(
    (patch: {
      title: string;
      author?: string;
      subject?: string;
      description?: string;
    }) => {
      const current = activeProjectRef.current;
      if (!current) return;
      const updated: ProjectRecord = {
        ...current,
        title: sanitiseProjectTitle(patch.title),
        updatedAt: new Date().toISOString(),
        projectSettings: {
          ...current.projectSettings,
          author: patch.author?.trim().slice(0, 120) || undefined,
          subject: patch.subject?.trim().slice(0, 120) || undefined,
          description: patch.description?.trim().slice(0, 1000) || undefined,
        },
      };
      activeProjectRef.current = updated;
      setActiveProject(updated);
      scheduleAutosave(updated);
      pushToast('Project properties updated.');
    },
    [pushToast, scheduleAutosave],
  );

  const saveMathspaceFile = useCallback(
    async (mode: 'save-as' | 'copy'): Promise<boolean> => {
      const current = activeProjectRef.current;
      if (!current) {
        pushToast('Open or create a project first.');
        return false;
      }
      try {
        const adapter = getStorageAdapter();
        const [images, pdfs] = await Promise.all([
          adapter.listProjectImages(current.id),
          adapter.listProjectPdfs(current.id),
        ]);
        const projectToPack: ProjectRecord =
          mode === 'copy'
            ? { ...current, title: `${current.title} (Copy)` }
            : current;
        const { bytes } = packMathspaceArchive({
          project: projectToPack,
          images,
          pdfs,
          appName: settings.appName,
        });
        const filename = `${sanitiseFilename(projectToPack.title, 'project')}${MATHSPACE_EXTENSION}`;
        const result = await saveBytesWithFallback(bytes, {
          suggestedName: filename,
          mimeType: MATHSPACE_MIME,
          description: 'MathSpace Studio project archive',
          extensions: [MATHSPACE_EXTENSION],
        });
        if (result === 'cancelled') return false;
        recordExportHistory({
          name: filename,
          type: 'mathspace',
          projectId: current.id,
          sizeBytes: bytes.byteLength,
        });
        pushToast(
          mode === 'copy'
            ? `Saved copy as ${filename}.`
            : `Saved project file ${filename}.`,
        );
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not save .mathspace file.';
        pushToast(message);
        return false;
      }
    },
    [pushToast, recordExportHistory, settings.appName],
  );

  const openMathspaceFile = useCallback(
    async (mode: 'open' | 'import'): Promise<boolean> => {
      try {
        const picked = await openFileWithFallback({
          description: 'MathSpace Studio project archive (.mathspace)',
          extensions: [MATHSPACE_EXTENSION, '.zip'],
          accept: '.mathspace,.zip,application/zip,application/vnd.mathspace+zip',
        });
        if (!picked) return false;

        // Validate and unpack completely in memory first — never damages the active project on failure.
        const unpacked = unpackMathspaceArchive(picked.bytes);
        const adapter = getStorageAdapter();
        const existingSameId = await adapter.getProject(unpacked.project.id);

        const shouldRekey = mode === 'import' || Boolean(existingSameId);
        const finalPackage = shouldRekey
          ? rekeyUnpackedArchive(
              unpacked,
              generateId('proj'),
              mode === 'import' && existingSameId
                ? `${unpacked.project.title} (Imported)`
                : unpacked.project.title,
            )
          : unpacked;

        for (const img of finalPackage.images) {
          await adapter.saveImage(img);
        }
        for (const pdf of finalPackage.pdfs) {
          await adapter.savePdf(pdf);
        }
        const saved = await adapter.saveProject(finalPackage.project);
        await adapter.setLastProjectId(saved.id);
        setAllProjects(await adapter.listProjects({ includeDeleted: true }));
        activeProjectRef.current = saved;
        setActiveProject(saved);
        setLastProjectId(saved.id);
        setActiveRoute(
          saved.layout.activeRoute === 'settings' ? 'home' : saved.layout.activeRoute || 'writing',
        );
        pushToast(
          unpacked.migratedFromVersion < saved.schemaVersion
            ? `Imported "${saved.title}" (migrated from schema v${unpacked.migratedFromVersion} to v${saved.schemaVersion}).`
            : `Opened "${saved.title}" from ${picked.name}.`,
        );
        return true;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Could not open file. Your current project was left unchanged.';
        pushToast(message);
        return false;
      }
    },
    [pushToast, setActiveRoute],
  );

  const value = useMemo<ProjectContextValue>(
    () => ({
      isLoading,
      projects,
      recentProjects,
      deletedProjects,
      activeProject,
      lastProject,
      saveStatus,
      saveError,
      lastSavedAt,
      isOnline,
      tabConflict,
      tabConflictDismissed,
      dismissTabConflict: () => setTabConflictDismissed(true),
      storageUsage,
      refreshStorageUsage,
      requestPersistentStorage,
      dialogMode,
      renameTargetId,
      openDialog,
      closeDialog,
      createProject,
      openProject,
      renameProject,
      updateActiveTitle,
      duplicateProject,
      closeProject,
      deleteProject,
      restoreProject,
      permanentlyDeleteProject,
      saveNow,
      retrySave,
      snapshots,
      refreshSnapshots,
      createManualSnapshot,
      restoreFromSnapshot,
      updateActiveProjectPages,
      updateActiveProjectGraphPages,
      sendDatasetToGraph,
      updateActiveProjectDatasets,
      updateActiveProjectReferenceFiles,
      updateActiveProjectLayout,
      updateActiveProjectProperties,
      saveMathspaceFile,
      openMathspaceFile,
      canvasController,
      setCanvasController,
      dataController,
      setDataController,
      templatesPanelOpen,
      setTemplatesPanelOpen,
    }),
    [
      isLoading,
      projects,
      recentProjects,
      deletedProjects,
      activeProject,
      lastProject,
      saveStatus,
      saveError,
      lastSavedAt,
      isOnline,
      tabConflict,
      tabConflictDismissed,
      storageUsage,
      refreshStorageUsage,
      requestPersistentStorage,
      dialogMode,
      renameTargetId,
      openDialog,
      closeDialog,
      createProject,
      openProject,
      renameProject,
      updateActiveTitle,
      duplicateProject,
      closeProject,
      deleteProject,
      restoreProject,
      permanentlyDeleteProject,
      saveNow,
      retrySave,
      snapshots,
      refreshSnapshots,
      createManualSnapshot,
      restoreFromSnapshot,
      updateActiveProjectPages,
      updateActiveProjectGraphPages,
      sendDatasetToGraph,
      updateActiveProjectDatasets,
      updateActiveProjectReferenceFiles,
      updateActiveProjectLayout,
      updateActiveProjectProperties,
      saveMathspaceFile,
      openMathspaceFile,
      canvasController,
      dataController,
      templatesPanelOpen,
    ],
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProjects(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) {
    throw new Error('useProjects must be used inside ProjectProvider');
  }
  return ctx;
}
