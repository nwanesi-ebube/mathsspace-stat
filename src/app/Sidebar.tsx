import {
  ChevronLeft,
  ChevronRight,
  Download,
  FilePlus2,
  FolderOpen,
  LayoutTemplate,
  PanelLeftClose,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Logo } from '../components/Logo.tsx';
import { useSettings } from '../settings/SettingsContext.tsx';
import type { RouteId } from '../types/index.ts';
import { HOME_ROUTE, SETTINGS_ROUTE, STUDIO_ROUTES } from './navigation.ts';
import { useProjects } from './ProjectContext.tsx';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const {
    settings,
    setActiveRoute,
    setSidebarMode,
    openExportDialog,
    clearExportHistory,
    requestConfirmation,
  } = useSettings();
  const {
    projects,
    recentProjects,
    deletedProjects,
    activeProject,
    openProject,
    openDialog,
    templatesPanelOpen,
    setTemplatesPanelOpen,
  } = useProjects();
  const drawerCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }
    drawerCloseRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleSelectRoute = (route: RouteId) => {
    setActiveRoute(route);
    if (mobileOpen) {
      onCloseMobile();
    }
  };

  const handleSelectProject = (id: string) => {
    void openProject(id);
    if (mobileOpen) {
      onCloseMobile();
    }
  };

  const mode = settings.panels.sidebarMode;
  const isIconsOnly = mode === 'icons';

  const renderNavItem = (item: typeof HOME_ROUTE, forceFull: boolean) => {
    const Icon = item.icon;
    const isActive = settings.activeRoute === item.id;
    const compact = !forceFull && isIconsOnly;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelectRoute(item.id)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={compact ? item.label : undefined}
        title={compact ? item.label : undefined}
        className={`w-full flex items-center ${compact ? 'justify-center px-0' : 'gap-3 px-3'} min-h-[44px] text-sm control-surface app-transition cursor-pointer whitespace-nowrap`}
        style={{
          backgroundColor: isActive ? 'var(--color-primary)' : 'transparent',
          color: isActive ? 'var(--color-primary-text)' : 'var(--color-text)',
          fontWeight: isActive ? 700 : 500,
        }}
        onMouseEnter={(e) => {
          if (!isActive) {
            e.currentTarget.style.backgroundColor = 'var(--color-hover-surface)';
          }
        }}
        onMouseLeave={(e) => {
          if (!isActive) {
            e.currentTarget.style.backgroundColor = 'transparent';
          }
        }}
      >
        <Icon
          style={{ width: 'var(--toolbar-icon-size)', height: 'var(--toolbar-icon-size)' }}
          className="shrink-0"
          aria-hidden="true"
        />
        {!compact ? <span className="truncate">{item.label}</span> : null}
      </button>
    );
  };

  const renderNavBody = (forceFull: boolean) => {
    const compact = !forceFull && isIconsOnly;
    return (
      <nav
        aria-label="Primary navigation"
        className="flex flex-col flex-1 min-h-0 overflow-y-auto p-2 gap-1"
      >
        {renderNavItem(HOME_ROUTE, forceFull)}

        <div className="my-2 border-t" style={{ borderColor: 'var(--color-border)' }} />
        {!compact ? (
          <div
            className="px-3 pb-1 text-xs font-semibold"
            style={{ color: 'var(--color-muted-text)' }}
          >
            Studios
          </div>
        ) : null}

        <div className="flex flex-col gap-1">
          {STUDIO_ROUTES.map((route) => renderNavItem(route, forceFull))}
          <button
            type="button"
            onClick={() => {
              setActiveRoute('writing');
              setTemplatesPanelOpen(true);
              if (mobileOpen) onCloseMobile();
            }}
            aria-label={compact ? 'Templates' : undefined}
            title={compact ? 'Page templates & size' : 'Open page templates and size panel'}
            className={`w-full flex items-center ${compact ? 'justify-center px-0' : 'gap-3 px-3'} min-h-[44px] text-sm control-surface app-transition cursor-pointer whitespace-nowrap`}
            style={{
              backgroundColor:
                settings.activeRoute === 'writing' && templatesPanelOpen
                  ? 'var(--color-hover-surface)'
                  : 'transparent',
              color:
                settings.activeRoute === 'writing' && templatesPanelOpen
                  ? 'var(--color-primary)'
                  : 'var(--color-text)',
              fontWeight: settings.activeRoute === 'writing' && templatesPanelOpen ? 700 : 500,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--color-hover-surface)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor =
                settings.activeRoute === 'writing' && templatesPanelOpen
                  ? 'var(--color-hover-surface)'
                  : 'transparent';
            }}
          >
            <LayoutTemplate
              style={{ width: 'var(--toolbar-icon-size)', height: 'var(--toolbar-icon-size)' }}
              className="shrink-0"
              aria-hidden="true"
            />
            {!compact ? <span className="truncate">Templates</span> : null}
          </button>
        </div>

        <div className="my-2 border-t" style={{ borderColor: 'var(--color-border)' }} />

        {compact ? (
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => openDialog('new')}
              aria-label="New project"
              title="New project (Alt+N)"
              className="w-full flex items-center justify-center min-h-[44px] control-surface app-transition cursor-pointer"
              style={{ color: 'var(--color-text)' }}
            >
              <FilePlus2 size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => openDialog('open')}
              aria-label="Open saved projects"
              title="Open project (Ctrl+O)"
              className="w-full flex items-center justify-center min-h-[44px] control-surface app-transition cursor-pointer"
              style={{ color: 'var(--color-text)' }}
            >
              <FolderOpen size={18} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Recent projects */}
            <div>
              <div className="flex items-center justify-between px-3 pb-1">
                <span
                  className="text-xs font-semibold"
                  style={{ color: 'var(--color-muted-text)' }}
                >
                  Recent
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (mobileOpen) onCloseMobile();
                    openDialog('new');
                  }}
                  aria-label="New project"
                  title="New project (Alt+N)"
                  className="text-xs font-semibold px-1.5 py-0.5 control-surface cursor-pointer"
                  style={{ color: 'var(--color-primary)' }}
                >
                  New
                </button>
              </div>
              {recentProjects.length === 0 ? (
                <p className="px-3 text-xs" style={{ color: 'var(--color-muted-text)' }}>
                  No recent projects yet.
                </p>
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {recentProjects.slice(0, 3).map((project) => {
                    const isOpen = activeProject?.id === project.id;
                    return (
                      <li key={`rec-${project.id}`}>
                        <button
                          type="button"
                          onClick={() => handleSelectProject(project.id)}
                          title={project.title}
                          className="w-full flex items-center px-3 min-h-[40px] text-left text-xs control-surface app-transition cursor-pointer truncate"
                          style={{
                            backgroundColor: isOpen ? 'var(--color-hover-surface)' : 'transparent',
                            color: isOpen ? 'var(--color-primary)' : 'var(--color-text)',
                            fontWeight: isOpen ? 700 : 500,
                          }}
                        >
                          <span className="truncate">{project.title}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Saved projects */}
            <div>
              <div className="flex items-center justify-between px-3 pb-1">
                <span
                  className="text-xs font-semibold"
                  style={{ color: 'var(--color-muted-text)' }}
                >
                  Saved projects
                </span>
                <span className="text-xs tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
                  {projects.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (mobileOpen) onCloseMobile();
                  openDialog('open');
                }}
                className="w-full flex items-center gap-2.5 px-3 min-h-[44px] text-left text-xs font-semibold control-surface app-transition cursor-pointer"
                style={{ color: 'var(--color-text)' }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--color-hover-surface)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                <FolderOpen size={15} aria-hidden="true" />
                <span>Browse all projects</span>
              </button>

              {deletedProjects.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (mobileOpen) onCloseMobile();
                    openDialog('deleted');
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 min-h-[40px] text-left text-xs control-surface app-transition cursor-pointer"
                  style={{ color: 'var(--color-muted-text)' }}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Recently deleted</span>
                  </span>
                  <span className="tabular-nums font-semibold">{deletedProjects.length}</span>
                </button>
              ) : null}
            </div>

            {/* Export history */}
            <div>
              <div className="flex items-center justify-between px-3 pb-1">
                <span
                  className="text-xs font-semibold"
                  style={{ color: 'var(--color-muted-text)' }}
                >
                  Export history
                </span>
                {settings.exportHistory.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirmation({
                        title: 'Clear export history?',
                        message:
                          'This clears the list of recent exports from the sidebar. Your exported files are not deleted.',
                        confirmLabel: 'Clear history',
                        destructive: false,
                        onConfirm: clearExportHistory,
                      })
                    }
                    className="text-[11px] font-semibold px-1.5 py-0.5 control-surface cursor-pointer"
                    style={{ color: 'var(--color-muted-text)' }}
                  >
                    Clear
                  </button>
                ) : null}
              </div>
              {settings.exportHistory.length === 0 ? (
                <p className="px-3 text-xs" style={{ color: 'var(--color-muted-text)' }}>
                  No exports yet.
                </p>
              ) : (
                <ul className="flex flex-col gap-0.5 max-h-[160px] overflow-y-auto px-1">
                  {settings.exportHistory.slice(0, 8).map((entry) => {
                    const typeLabels: Record<typeof entry.type, string> = {
                      mathspace: '.mathspace',
                      'graph-pdf': 'Graph PDF',
                      'graph-png': 'Graph PNG',
                      'graph-svg': 'Graph SVG',
                      'writing-pdf': 'Writing PDF',
                      'reference-pdf': 'Ref PDF',
                      'stats-pdf': 'Stats PDF',
                      csv: 'CSV',
                      xlsx: 'XLSX',
                    };
                    return (
                      <li
                        key={entry.id}
                        className="px-2 py-1.5 rounded text-xs"
                        style={{ color: 'var(--color-text)' }}
                        title={`${entry.name} (${typeLabels[entry.type]})`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Download size={12} className="shrink-0" style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                          <span className="font-medium truncate">{entry.name}</span>
                        </div>
                        <div
                          className="text-[11px] pl-4 tabular-nums"
                          style={{ color: 'var(--color-muted-text)' }}
                        >
                          {typeLabels[entry.type]} ·{' '}
                          {new Date(entry.createdAt).toLocaleDateString('en-GB')}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <button
                type="button"
                onClick={() => {
                  if (mobileOpen) onCloseMobile();
                  openExportDialog('graph');
                }}
                className="w-full flex items-center gap-2.5 px-3 min-h-[38px] text-left text-xs font-semibold control-surface app-transition cursor-pointer mt-1"
                style={{ color: 'var(--color-primary)' }}
              >
                <Download size={14} aria-hidden="true" />
                <span>Export & print…</span>
              </button>
            </div>
          </div>
        )}

        <div className="mt-auto pt-3">
          <div className="mb-2 border-t" style={{ borderColor: 'var(--color-border)' }} />
          {renderNavItem(SETTINGS_ROUTE, forceFull)}
        </div>
      </nav>
    );
  };

  return (
    <>
      {mode !== 'hidden' ? (
        <aside
          aria-label="Workspace sidebar"
          className={`hidden md:flex flex-col shrink-0 border-r min-h-0 ${
            isIconsOnly ? 'w-[60px]' : 'w-[228px]'
          }`}
          style={{
            zIndex: 'var(--z-panel)',
            backgroundColor: 'var(--color-sidebar)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-text)',
          }}
        >
          {renderNavBody(false)}

          <div
            className={`border-t p-2 flex items-center ${
              isIconsOnly ? 'flex-col gap-1' : 'justify-between gap-1'
            }`}
            style={{ borderColor: 'var(--color-border)' }}
          >
            <button
              type="button"
              onClick={() => setSidebarMode(isIconsOnly ? 'full' : 'icons')}
              aria-label={isIconsOnly ? 'Expand sidebar' : 'Collapse sidebar to icons'}
              title={isIconsOnly ? 'Expand sidebar' : 'Collapse to icons'}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-2.5 text-xs font-semibold control-surface app-transition cursor-pointer whitespace-nowrap"
              style={{ color: 'var(--color-muted-text)' }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--color-hover-surface)';
                e.currentTarget.style.color = 'var(--color-text)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = 'var(--color-muted-text)';
              }}
            >
              {isIconsOnly ? (
                <ChevronRight size={18} aria-hidden="true" />
              ) : (
                <>
                  <ChevronLeft size={16} aria-hidden="true" />
                  <span>Icons only</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSidebarMode('hidden')}
              aria-label="Hide sidebar"
              title="Hide sidebar (Ctrl+Alt+S)"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] control-surface app-transition cursor-pointer"
              style={{ color: 'var(--color-muted-text)' }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--color-hover-surface)';
                e.currentTarget.style.color = 'var(--color-text)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = 'var(--color-muted-text)';
              }}
            >
              <PanelLeftClose size={18} aria-hidden="true" />
            </button>
          </div>
        </aside>
      ) : null}

      {mobileOpen ? (
        <div className="md:hidden fixed inset-0 flex" style={{ zIndex: 'var(--z-drawer)' }}>
          <div
            className="fixed inset-0"
            style={{ backgroundColor: 'rgba(10, 16, 22, 0.52)' }}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Navigation drawer"
            className="relative flex flex-col w-[272px] max-w-[85vw] h-full border-r"
            style={{
              backgroundColor: 'var(--color-sidebar)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <div
              className="flex items-center justify-between gap-2 border-b px-3 py-2 min-h-[52px]"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Logo size={24} className="shrink-0" />
                <span className="text-sm font-bold truncate">{settings.appName}</span>
              </div>
              <button
                ref={drawerCloseRef}
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] control-surface app-transition cursor-pointer"
                style={{ color: 'var(--color-muted-text)' }}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            {renderNavBody(true)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
