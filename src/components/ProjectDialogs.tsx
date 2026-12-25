import { Copy, History, RotateCcw, Search, Trash2 } from 'lucide-react';
import React, { useEffect, useId, useMemo, useState } from 'react';
import { useProjects } from '../app/ProjectContext.tsx';
import { DEFAULT_PROJECT_TITLE, formatBytes } from '../storage/index.ts';
import { Modal } from './Modal.tsx';

function formatTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function reasonLabel(reason: 'auto' | 'manual' | 'before-restore'): string {
  switch (reason) {
    case 'manual':
      return 'Manual snapshot';
    case 'before-restore':
      return 'Backup before restore';
    default:
      return 'Automatic snapshot';
  }
}

export function ProjectDialogs() {
  const { dialogMode, closeDialog } = useProjects();

  if (dialogMode === 'new') {
    return <NewProjectModal onClose={closeDialog} />;
  }
  if (dialogMode === 'open' || dialogMode === 'deleted') {
    return <OpenProjectModal initialTab={dialogMode} onClose={closeDialog} />;
  }
  if (dialogMode === 'rename') {
    return <RenameProjectModal onClose={closeDialog} />;
  }
  if (dialogMode === 'recovery') {
    return <RecoveryModal onClose={closeDialog} />;
  }
  return null;
}

function NewProjectModal({ onClose }: { onClose: () => void }) {
  const { createProject } = useProjects();
  const [title, setTitle] = useState(DEFAULT_PROJECT_TITLE);
  const inputId = useId();

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    await createProject(title);
    onClose();
  };

  return (
    <Modal
      open
      title="New project"
      onClose={onClose}
      maxWidthClass="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="new-project-form"
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            Create project
          </button>
        </>
      }
    >
      <form id="new-project-form" onSubmit={handleSubmit} className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-sm font-bold">
          Project title
        </label>
        <input
          id={inputId}
          type="text"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onFocus={(event) => event.target.select()}
          className="w-full min-h-[44px] px-3 text-sm border control-surface"
          style={{
            backgroundColor: 'var(--color-background)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        />
        <p className="text-xs mt-1" style={{ color: 'var(--color-muted-text)' }}>
          Saved locally in IndexedDB on this device. You can rename it at any time.
        </p>
      </form>
    </Modal>
  );
}

function RenameProjectModal({ onClose }: { onClose: () => void }) {
  const { projects, activeProject, renameTargetId, renameProject } = useProjects();
  const target =
    projects.find((p) => p.id === renameTargetId) ??
    (activeProject?.id === renameTargetId ? activeProject : null) ??
    activeProject;

  const [title, setTitle] = useState(target?.title ?? '');
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  useEffect(() => {
    setTitle(target?.title ?? '');
  }, [target?.id, target?.title]);

  if (!target) {
    return null;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (title.trim().length === 0) {
      setError('Project title cannot be blank.');
      return;
    }
    await renameProject(target.id, title, true);
    onClose();
  };

  return (
    <Modal
      open
      title="Rename project"
      onClose={onClose}
      maxWidthClass="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="rename-project-form"
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            Save title
          </button>
        </>
      }
    >
      <form id="rename-project-form" onSubmit={handleSubmit} className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-sm font-bold">
          New title
        </label>
        <input
          id={inputId}
          type="text"
          maxLength={120}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            if (error) setError(null);
          }}
          aria-invalid={Boolean(error)}
          className="w-full min-h-[44px] px-3 text-sm border control-surface"
          style={{
            backgroundColor: 'var(--color-background)',
            borderColor: error ? 'var(--color-accent)' : 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        />
        {error ? (
          <p className="text-xs font-semibold" style={{ color: 'var(--color-accent)' }}>
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

function OpenProjectModal({
  initialTab,
  onClose,
}: {
  initialTab: 'open' | 'deleted';
  onClose: () => void;
}) {
  const {
    projects,
    deletedProjects,
    activeProject,
    openProject,
    duplicateProject,
    deleteProject,
    restoreProject,
    permanentlyDeleteProject,
    openDialog,
    storageUsage,
    requestPersistentStorage,
  } = useProjects();

  const [tab, setTab] = useState<'open' | 'deleted'>(initialTab);
  const [query, setQuery] = useState('');
  const searchId = useId();

  const filteredSaved = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => p.title.toLowerCase().includes(q));
  }, [projects, query]);

  const filteredDeleted = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return deletedProjects;
    return deletedProjects.filter((p) => p.title.toLowerCase().includes(q));
  }, [deletedProjects, query]);

  return (
    <Modal
      open
      title={tab === 'open' ? 'Open project' : 'Recently deleted projects'}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
            Storage used: <strong>{formatBytes(storageUsage.usageBytes)}</strong>
            {storageUsage.persisted === true ? ' · Persistent' : ''}
            {storageUsage.persisted === false ? ' · Best-effort' : ''}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {storageUsage.supported && storageUsage.persisted === false ? (
              <button
                type="button"
                onClick={() => void requestPersistentStorage()}
                className="inline-flex items-center justify-center px-3 min-h-[44px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                Keep storage persistent
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              Close
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1" role="tablist" aria-label="Project list filter">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'open'}
              onClick={() => setTab('open')}
              className="px-3.5 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer border whitespace-nowrap"
              style={{
                backgroundColor: tab === 'open' ? 'var(--color-primary)' : 'transparent',
                color: tab === 'open' ? 'var(--color-primary-text)' : 'var(--color-text)',
                borderColor: tab === 'open' ? 'var(--color-primary)' : 'transparent',
              }}
            >
              Saved ({projects.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'deleted'}
              onClick={() => setTab('deleted')}
              className="px-3.5 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer border whitespace-nowrap"
              style={{
                backgroundColor: tab === 'deleted' ? 'var(--color-primary)' : 'transparent',
                color: tab === 'deleted' ? 'var(--color-primary-text)' : 'var(--color-text)',
                borderColor: tab === 'deleted' ? 'var(--color-primary)' : 'transparent',
              }}
            >
              Recently deleted ({deletedProjects.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => openDialog('new')}
            className="inline-flex items-center justify-center px-3.5 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            New project
          </button>
        </div>

        <div className="relative">
          <label htmlFor={searchId} className="sr-only">
            Filter projects by title
          </label>
          <Search
            size={16}
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--color-muted-text)' }}
          />
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by title…"
            className="w-full min-h-[44px] pl-9 pr-3 text-sm border control-surface"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          />
        </div>

        {tab === 'open' ? (
          filteredSaved.length === 0 ? (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--color-muted-text)' }}>
              {projects.length === 0
                ? 'No saved projects yet. Create one to get started.'
                : 'No projects match your filter.'}
            </p>
          ) : (
            <ul
              className="divide-y border-t border-b max-h-[340px] overflow-y-auto"
              style={{ borderColor: 'var(--color-border)' }}
            >
              {filteredSaved.map((project) => {
                const isActive = activeProject?.id === project.id;
                return (
                  <li
                    key={project.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 px-1"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        void openProject(project.id);
                        onClose();
                      }}
                      className="flex-1 min-w-[160px] text-left py-1 min-h-[44px] cursor-pointer control-surface px-2"
                    >
                      <span className="block text-sm font-bold truncate">
                        {project.title}
                        {isActive ? (
                          <span
                            className="ml-2 text-xs font-normal"
                            style={{ color: 'var(--color-primary)' }}
                          >
                            (open)
                          </span>
                        ) : null}
                      </span>
                      <span
                        className="block text-xs tabular-nums"
                        style={{ color: 'var(--color-muted-text)' }}
                      >
                        Updated {formatTimestamp(project.updatedAt)}
                      </span>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openDialog('rename', project.id)}
                        className="px-2.5 min-h-[44px] text-xs font-semibold border control-surface app-transition cursor-pointer"
                        style={{
                          borderColor: 'var(--color-border)',
                          color: 'var(--color-text)',
                        }}
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate ${project.title}`}
                        title="Duplicate project"
                        onClick={() => {
                          void duplicateProject(project.id);
                          onClose();
                        }}
                        className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] border control-surface app-transition cursor-pointer"
                        style={{
                          borderColor: 'var(--color-border)',
                          color: 'var(--color-text)',
                        }}
                      >
                        <Copy size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${project.title}`}
                        title="Move to Recently deleted"
                        onClick={() => {
                          onClose();
                          void deleteProject(project.id);
                        }}
                        className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] border control-surface app-transition cursor-pointer"
                        style={{
                          borderColor: 'var(--color-border)',
                          color: 'var(--color-accent)',
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : filteredDeleted.length === 0 ? (
          <p className="py-6 text-center text-sm" style={{ color: 'var(--color-muted-text)' }}>
            {deletedProjects.length === 0
              ? 'No recently deleted projects.'
              : 'No deleted projects match your filter.'}
          </p>
        ) : (
          <ul
            className="divide-y border-t border-b max-h-[340px] overflow-y-auto"
            style={{ borderColor: 'var(--color-border)' }}
          >
            {filteredDeleted.map((project) => (
              <li
                key={project.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 px-1"
              >
                <div className="flex-1 min-w-[160px] px-2">
                  <p className="text-sm font-bold truncate">{project.title}</p>
                  <p
                    className="text-xs tabular-nums"
                    style={{ color: 'var(--color-muted-text)' }}
                  >
                    Deleted {formatTimestamp(project.deletedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void restoreProject(project.id)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-semibold control-surface app-transition cursor-pointer"
                    style={{
                      backgroundColor: 'var(--color-primary)',
                      color: 'var(--color-primary-text)',
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Restore</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      void permanentlyDeleteProject(project.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-semibold border control-surface app-transition cursor-pointer"
                    style={{
                      borderColor: 'var(--color-accent)',
                      color: 'var(--color-accent)',
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Delete permanently</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

function RecoveryModal({ onClose }: { onClose: () => void }) {
  const {
    activeProject,
    snapshots,
    createManualSnapshot,
    restoreFromSnapshot,
  } = useProjects();

  if (!activeProject) {
    return null;
  }

  return (
    <Modal
      open
      title="Recovery snapshots"
      onClose={onClose}
      maxWidthClass="max-w-xl"
      footer={
        <>
          <button
            type="button"
            onClick={() => void createManualSnapshot()}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <History size={16} aria-hidden="true" />
            <span>Save snapshot now</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Close
          </button>
        </>
      }
    >
      <p className="text-xs leading-relaxed mb-4" style={{ color: 'var(--color-muted-text)' }}>
        Up to 10 snapshots are kept locally for <strong>{activeProject.title}</strong>, captured at
        most once every 5 minutes during autosave. Restoring saves a backup of your current state
        first.
      </p>

      {snapshots.length === 0 ? (
        <p className="py-6 text-center text-sm" style={{ color: 'var(--color-muted-text)' }}>
          No snapshots recorded yet. Use <strong>Save snapshot now</strong> to capture one.
        </p>
      ) : (
        <ul
          className="divide-y border-t border-b max-h-[340px] overflow-y-auto"
          style={{ borderColor: 'var(--color-border)' }}
        >
          {snapshots.map((snap) => (
            <li
              key={snap.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{snap.projectTitle}</p>
                <p
                  className="text-xs tabular-nums"
                  style={{ color: 'var(--color-muted-text)' }}
                >
                  {formatTimestamp(snap.createdAt)} · {reasonLabel(snap.reason)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  void restoreFromSnapshot(snap.id);
                }}
                className="inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
                style={{
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Restore</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
