import { AlertTriangle, Copy, FolderOpen, History, X } from 'lucide-react';
import { useId } from 'react';
import { useProjects } from '../app/ProjectContext.tsx';

/**
 * Compact bar shown above workspaces when a project is open so users can rename
 * inline (triggering 1-second autosave) and immediately see multi-tab conflicts.
 */
export function ActiveProjectBar() {
  const {
    activeProject,
    updateActiveTitle,
    tabConflict,
    tabConflictDismissed,
    dismissTabConflict,
    duplicateProject,
    openDialog,
    saveStatus,
  } = useProjects();
  const titleId = useId();

  if (!activeProject) {
    return null;
  }

  return (
    <div className="shrink-0 flex flex-col">
      {tabConflict && !tabConflictDismissed ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs"
          style={{
            backgroundColor: 'var(--color-highlight)',
            color: 'var(--color-highlight-text)',
            borderColor: 'var(--color-strong-border)',
          }}
        >
          <div className="flex items-center gap-2 font-semibold min-w-0">
            <AlertTriangle size={16} aria-hidden="true" className="shrink-0" />
            <span>
              This project is also open in another tab. Changes saved in either tab may overwrite
              the other.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void duplicateProject(activeProject.id)}
              className="inline-flex items-center gap-1 px-2.5 min-h-[36px] text-xs font-bold border control-surface cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text)',
                borderColor: 'var(--color-strong-border)',
              }}
            >
              <Copy size={13} aria-hidden="true" />
              <span>Duplicate copy</span>
            </button>
            <button
              type="button"
              onClick={() => openDialog('open')}
              className="inline-flex items-center gap-1 px-2.5 min-h-[36px] text-xs font-bold border control-surface cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text)',
                borderColor: 'var(--color-strong-border)',
              }}
            >
              <FolderOpen size={13} aria-hidden="true" />
              <span>Open another</span>
            </button>
            <button
              type="button"
              onClick={dismissTabConflict}
              aria-label="Dismiss duplicate tab warning"
              className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] control-surface cursor-pointer"
              style={{ color: 'var(--color-highlight-text)' }}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1 border-b min-h-[44px]"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          color: 'var(--color-text)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <label htmlFor={titleId} className="sr-only">
            Active project title
          </label>
          <input
            id={titleId}
            type="text"
            maxLength={120}
            value={activeProject.title}
            onChange={(event) => updateActiveTitle(event.target.value)}
            placeholder="Untitled project"
            className="min-w-0 flex-1 max-w-md min-h-[36px] px-2 text-sm font-bold border border-transparent hover:border-[var(--color-border)] focus:border-[var(--color-primary)] control-surface bg-transparent"
            style={{ color: 'var(--color-text)' }}
          />
          {saveStatus === 'dirty' || saveStatus === 'saving' ? (
            <span className="text-xs shrink-0" style={{ color: 'var(--color-muted-text)' }}>
              Saving…
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => openDialog('recovery')}
          className="inline-flex items-center gap-1.5 px-2.5 min-h-[36px] text-xs font-semibold control-surface app-transition cursor-pointer whitespace-nowrap shrink-0"
          style={{ color: 'var(--color-muted-text)' }}
        >
          <History size={14} aria-hidden="true" />
          <span className="hidden sm:inline">Recovery</span>
        </button>
      </div>
    </div>
  );
}
