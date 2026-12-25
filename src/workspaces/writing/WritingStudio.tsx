import { FilePlus2, FolderOpen, PenTool } from 'lucide-react';
import { useProjects } from '../../app/ProjectContext.tsx';
import { CanvasPages } from '../../components/canvas/CanvasPages.tsx';

export function WritingStudio() {
  const { activeProject, createProject, openDialog, updateActiveProjectPages } = useProjects();

  if (!activeProject) {
    return (
      <div
        className="flex-1 flex flex-col w-full max-w-[960px] mx-auto gap-5"
        style={{ padding: 'var(--density-panel-pad)' }}
      >
        <div
          className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b"
          style={{ borderColor: 'var(--color-border)' }}
        >
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight flex items-center gap-2.5">
              <PenTool size={22} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
              <span>Writing Studio</span>
            </h1>
            <p className="mt-1 text-sm" style={{ color: 'var(--color-muted-text)' }}>
              Multi-page exercise book with low-latency ink, pressure support, and per-page undo.
            </p>
          </div>
        </div>

        <section
          aria-label="Exercise book page preview"
          className="flex-1 min-h-[300px] border lined-page-surface panel-surface flex items-center justify-center p-6"
          style={{ borderColor: 'var(--color-strong-border)' }}
        >
          <div
            className="max-w-md border px-6 py-5 panel-surface"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            <h2 className="text-base font-bold">Open a project to start writing</h2>
            <p
              className="mt-2 text-sm leading-relaxed"
              style={{ color: 'var(--color-muted-text)' }}
            >
              Your pages and handwriting are saved automatically inside a project on this device.
              Create a new project or open an existing one to start drawing.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void createProject()}
                className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer whitespace-nowrap"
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
                className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                <FolderOpen size={16} aria-hidden="true" />
                <span>Open project</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <CanvasPages
      pages={activeProject.canvasPages}
      activePageId={activeProject.activeCanvasPageId}
      defaultTemplate={activeProject.projectSettings.defaultPageTemplate}
      onPagesChange={updateActiveProjectPages}
    />
  );
}
