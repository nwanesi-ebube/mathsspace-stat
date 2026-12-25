import {
  ArrowRight,
  Copy,
  FilePlus2,
  FolderOpen,
  History,
  Trash2,
} from 'lucide-react';
import { STUDIO_ROUTES } from '../../app/navigation.ts';
import { useProjects } from '../../app/ProjectContext.tsx';
import { Logo } from '../../components/Logo.tsx';
import { useSettings } from '../../settings/SettingsContext.tsx';
import { THEME_LABELS } from '../../settings/themes.ts';
import { formatBytes } from '../../storage/index.ts';

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function HomeWorkspace() {
  const { settings, resolvedTheme, setActiveRoute } = useSettings();
  const {
    recentProjects,
    deletedProjects,
    activeProject,
    lastProject,
    openProject,
    openDialog,
    duplicateProject,
    deleteProject,
    storageUsage,
  } = useProjects();

  return (
    <div
      className="w-full max-w-[1040px] mx-auto flex flex-col gap-10"
      style={{ padding: 'var(--density-panel-pad)' }}
    >
      {/* Masthead */}
      <section
        className="flex flex-col gap-5 pb-7 border-b"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <div className="flex items-start gap-4 min-w-0">
          <Logo size={48} className="shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-balance break-words">
              {settings.appName}
            </h1>
            <p
              className="mt-1.5 text-sm leading-relaxed max-w-prose"
              style={{ color: 'var(--color-muted-text)' }}
            >
              An offline-first mathematics workspace for teachers and students. Start a new
              project, open saved work from this device, or jump into any studio below.
            </p>
            <p className="mt-2 text-xs tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
              Theme: {THEME_LABELS[resolvedTheme]} · Local storage used:{' '}
              {formatBytes(storageUsage.usageBytes)}
              {storageUsage.persisted === true ? ' (persistent)' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openDialog('new')}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <FilePlus2 size={16} aria-hidden="true" />
            <span>New project</span>
          </button>

          <button
            type="button"
            onClick={() => openDialog('open')}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <FolderOpen size={16} aria-hidden="true" />
            <span>Open project</span>
          </button>

          {lastProject ? (
            <button
              type="button"
              onClick={() => {
                if (activeProject?.id === lastProject.id) {
                  setActiveRoute(
                    lastProject.layout.activeRoute === 'home'
                      ? 'writing'
                      : lastProject.layout.activeRoute,
                  );
                } else {
                  void openProject(lastProject.id);
                }
              }}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap max-w-full"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-primary)',
              }}
            >
              <History size={16} aria-hidden="true" className="shrink-0" />
              <span className="truncate max-w-[260px]">
                Continue previous work: {lastProject.title}
              </span>
            </button>
          ) : null}
        </div>
      </section>

      {/* Recent projects */}
      <section aria-labelledby="recent-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
          <h2 id="recent-heading" className="text-base font-bold">
            Recent projects
          </h2>
          <div className="flex items-center gap-3 text-xs">
            {deletedProjects.length > 0 ? (
              <button
                type="button"
                onClick={() => openDialog('deleted')}
                className="font-semibold cursor-pointer underline-offset-2 hover:underline"
                style={{ color: 'var(--color-muted-text)' }}
              >
                Recently deleted ({deletedProjects.length})
              </button>
            ) : null}
            {recentProjects.length > 0 ? (
              <button
                type="button"
                onClick={() => openDialog('open')}
                className="font-semibold cursor-pointer underline-offset-2 hover:underline"
                style={{ color: 'var(--color-primary)' }}
              >
                View all
              </button>
            ) : null}
          </div>
        </div>

        {recentProjects.length === 0 ? (
          <div
            className="border border-dashed px-5 py-7 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 panel-surface"
            style={{
              borderColor: 'var(--color-strong-border)',
              backgroundColor: 'var(--color-surface)',
            }}
          >
            <div className="flex items-start gap-3 min-w-0">
              <FolderOpen
                size={20}
                aria-hidden="true"
                className="shrink-0 mt-0.5"
                style={{ color: 'var(--color-muted-text)' }}
              />
              <div>
                <p className="text-sm font-bold">No projects saved yet</p>
                <p
                  className="mt-1 text-xs leading-relaxed max-w-prose"
                  style={{ color: 'var(--color-muted-text)' }}
                >
                  Create your first project to enable automatic saving in IndexedDB, recovery
                  snapshots, and session reopening.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openDialog('new')}
              className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
              }}
            >
              Create first project
            </button>
          </div>
        ) : (
          <ul
            className="border-t border-b divide-y"
            style={{
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface)',
            }}
          >
            {recentProjects.map((project) => {
              const isOpen = activeProject?.id === project.id;
              return (
                <li
                  key={project.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <button
                    type="button"
                    onClick={() => void openProject(project.id)}
                    className="flex-1 min-w-[180px] text-left min-h-[44px] cursor-pointer"
                  >
                    <span className="block text-sm font-bold truncate">
                      {project.title}
                      {isOpen ? (
                        <span
                          className="ml-2 text-xs font-normal"
                          style={{ color: 'var(--color-primary)' }}
                        >
                          (open)
                        </span>
                      ) : null}
                    </span>
                    <span
                      className="block text-xs tabular-nums mt-0.5"
                      style={{ color: 'var(--color-muted-text)' }}
                    >
                      Updated {formatShortDate(project.updatedAt)}
                    </span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openDialog('rename', project.id)}
                      className="px-3 min-h-[44px] text-xs font-semibold border control-surface app-transition cursor-pointer"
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
                      onClick={() => void duplicateProject(project.id)}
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
                      onClick={() => void deleteProject(project.id)}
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
        )}
      </section>

      {/* Studios directory */}
      <section aria-labelledby="studios-heading">
        <div className="flex items-baseline justify-between gap-4 mb-3">
          <h2 id="studios-heading" className="text-base font-bold">
            Studios
          </h2>
          <span className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
            Four workspaces · One document environment
          </span>
        </div>

        <div
          className="border-t border-b divide-y"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          {STUDIO_ROUTES.map((studio) => {
            const Icon = studio.icon;
            return (
              <button
                key={studio.id}
                type="button"
                onClick={() => setActiveRoute(studio.id)}
                className="w-full flex items-center justify-between gap-4 px-4 py-4 min-h-[68px] text-left app-transition cursor-pointer"
                style={{ color: 'var(--color-text)' }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--color-hover-surface)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <Icon
                    size={20}
                    aria-hidden="true"
                    className="shrink-0 mt-0.5"
                    style={{ color: 'var(--color-primary)' }}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-sm font-bold">{studio.label}</span>
                      <span className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
                        Planned {studio.plannedDays}
                      </span>
                    </div>
                    <p
                      className="text-xs mt-1 leading-relaxed"
                      style={{ color: 'var(--color-muted-text)' }}
                    >
                      {studio.description}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  size={18}
                  aria-hidden="true"
                  className="shrink-0"
                  style={{ color: 'var(--color-muted-text)' }}
                />
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
