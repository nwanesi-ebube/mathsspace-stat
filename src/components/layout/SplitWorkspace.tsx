import {
  ArrowLeftRight,
  Columns2,
  Equal,
  EyeOff,
  Maximize2,
  Minimize2,
  Rows2,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from '../../app/ErrorBoundary.tsx';
import { getRouteMeta } from '../../app/navigation.ts';
import { useProjects } from '../../app/ProjectContext.tsx';
import {
  DEFAULT_WORKSPACE_LAYOUT,
  SPLIT_KEYBOARD_STEP,
  SPLIT_PRESETS,
  STUDIO_LABELS,
  applySplitPreset,
  clampSplitRatio,
  equaliseSplit,
  maximiseSplitPanel,
  minimiseSplitPanel,
  restoreSplitPanels,
  setSplitDirection,
  swapSplitPanels,
  type SplitLayoutPresetId,
  type SplitPaneSlot,
  type WorkspaceSplitLayout,
} from '../../engines/layout/index.ts';
import { useSettings } from '../../settings/SettingsContext.tsx';
import type { StudioId } from '../../types/index.ts';

const LazyGraphStudio = lazy(() =>
  import('../../workspaces/graph/GraphStudio.tsx').then((m) => ({ default: m.GraphStudio })),
);
const LazyDataStudio = lazy(() =>
  import('../../workspaces/data/DataStudio.tsx').then((m) => ({ default: m.DataStudio })),
);
const LazyWritingStudio = lazy(() =>
  import('../../workspaces/writing/WritingStudio.tsx').then((m) => ({ default: m.WritingStudio })),
);
const LazyReferenceStudio = lazy(() =>
  import('../../workspaces/reference/ReferenceStudio.tsx').then((m) => ({
    default: m.ReferenceStudio,
  })),
);

function StudioLoadingFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex-1 min-h-[200px] flex flex-col items-center justify-center gap-2 p-6 text-sm"
      style={{
        backgroundColor: 'var(--color-background)',
        color: 'var(--color-muted-text)',
      }}
    >
      <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
        Loading {label}…
      </span>
      <span className="text-xs">Preparing studio locally from this device.</span>
    </div>
  );
}

function renderStudioNode(studio: StudioId, onReturnHome: () => void) {
  const label = STUDIO_LABELS[studio];
  let node: React.ReactNode;
  switch (studio) {
    case 'graph':
      node = <LazyGraphStudio />;
      break;
    case 'data':
      node = <LazyDataStudio />;
      break;
    case 'writing':
      node = <LazyWritingStudio />;
      break;
    case 'reference':
      node = <LazyReferenceStudio />;
      break;
  }
  return (
    <ErrorBoundary studioName={label} onReturnHome={onReturnHome}>
      <Suspense fallback={<StudioLoadingFallback label={label} />}>{node}</Suspense>
    </ErrorBoundary>
  );
}

const MemoStudioBody = React.memo(function MemoStudioBody({
  studio,
  onReturnHome,
}: {
  studio: StudioId;
  onReturnHome: () => void;
}) {
  return <>{renderStudioNode(studio, onReturnHome)}</>;
});

export function SplitWorkspace({ activeRouteStudio }: { activeRouteStudio: StudioId }) {
  const { settings, activeStudioPanel, setActiveStudioPanel, setActiveRoute } = useSettings();
  const { activeProject, updateActiveProjectLayout } = useProjects();

  const containerRef = useRef<HTMLDivElement>(null);
  const splitAreaRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isNarrow, setIsNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  // Local fallback layout when no project is open yet.
  const [ephemeralLayout, setEphemeralLayout] = useState<WorkspaceSplitLayout>({
    ...DEFAULT_WORKSPACE_LAYOUT,
    primaryStudio: activeRouteStudio,
  });

  const rawLayout = activeProject?.workspaceLayout ?? ephemeralLayout;
  const layout: WorkspaceSplitLayout = useMemo(() => {
    if (rawLayout.preset === 'single') {
      return {
        ...rawLayout,
        primaryStudio: activeRouteStudio,
        maximisedPane: 'none',
      };
    }
    return rawLayout;
  }, [rawLayout, activeRouteStudio]);

  const commitLayout = useCallback(
    (next: WorkspaceSplitLayout) => {
      if (activeProject) {
        updateActiveProjectLayout(next);
      } else {
        setEphemeralLayout(next);
      }
    },
    [activeProject, updateActiveProjectLayout],
  );

  // Track narrow phone viewports via matchMedia.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(max-width: 767px)');
    const handleChange = () => setIsNarrow(mq.matches);
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Track native fullscreen state cleanly.
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const node = containerRef.current;
    if (!node) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {
        setIsFullscreen(false);
      });
    } else if (typeof node.requestFullscreen === 'function') {
      void node.requestFullscreen().catch(() => {
        setIsFullscreen((prev) => !prev);
      });
    } else {
      setIsFullscreen((prev) => !prev);
    }
  }, []);

  const returnHome = useCallback(() => setActiveRoute('home'), [setActiveRoute]);

  const isSplit = layout.preset !== 'single';
  const showPrimary = !isSplit || layout.maximisedPane !== 'secondary';
  const showSecondary = isSplit && layout.maximisedPane !== 'primary';
  const dividerVisible = isSplit && showPrimary && showSecondary && !isNarrow;

  const updateRatioFromClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      const el = splitAreaRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const raw =
        layout.direction === 'horizontal'
          ? (clientX - rect.left) / rect.width
          : (clientY - rect.top) / rect.height;
      const clamped = clampSplitRatio(raw);
      commitLayout({ ...layout, ratio: clamped });
    },
    [commitLayout, layout],
  );

  const handleDividerPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    updateRatioFromClientPoint(event.clientX, event.clientY);
  };

  const handleDividerPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateRatioFromClientPoint(event.clientX, event.clientY);
  };

  const handleDividerPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      setDragging(false);
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if capture was already released.
      }
    }
  };

  const handleDividerKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? SPLIT_KEYBOARD_STEP * 2.5 : SPLIT_KEYBOARD_STEP;
    const isHoriz = layout.direction === 'horizontal';
    if ((isHoriz && event.key === 'ArrowLeft') || (!isHoriz && event.key === 'ArrowUp')) {
      event.preventDefault();
      commitLayout({ ...layout, ratio: clampSplitRatio(layout.ratio - step) });
    } else if ((isHoriz && event.key === 'ArrowRight') || (!isHoriz && event.key === 'ArrowDown')) {
      event.preventDefault();
      commitLayout({ ...layout, ratio: clampSplitRatio(layout.ratio + step) });
    } else if (event.key === 'Home') {
      event.preventDefault();
      commitLayout({ ...layout, ratio: 0.15 });
    } else if (event.key === 'End') {
      event.preventDefault();
      commitLayout({ ...layout, ratio: 0.85 });
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      commitLayout(equaliseSplit(layout));
    }
  };

  // Emit a lightweight resize signal when split ratios/swaps change so SVG/Canvas views settle crisply.
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
    return () => window.cancelAnimationFrame(id);
  }, [layout.preset, layout.direction, layout.ratio, layout.maximisedPane, layout.primaryStudio, layout.secondaryStudio, isNarrow, layout.mobileMode]);

  const handlePresetClick = (preset: SplitLayoutPresetId) => {
    const next = applySplitPreset(layout, preset, activeStudioPanel);
    commitLayout(next);
    if (preset === 'single') {
      setActiveRoute(next.primaryStudio);
    } else {
      setActiveStudioPanel(next.primaryStudio);
    }
  };

  const renderPanelFrame = (slot: SplitPaneSlot, studio: StudioId, style: React.CSSProperties) => {
    const meta = getRouteMeta(studio);
    const Icon = meta.icon;
    const isActive = isSplit ? activeStudioPanel === studio : true;
    const isMaximised = isSplit && layout.maximisedPane === slot;

    return (
      <section
        key={studio}
        aria-label={meta.label}
        onPointerDownCapture={() => setActiveStudioPanel(studio)}
        onFocusCapture={() => setActiveStudioPanel(studio)}
        className="flex flex-col min-w-0 min-h-0 overflow-hidden"
        style={{
          ...style,
          backgroundColor: 'var(--color-background)',
          outline:
            isSplit && isActive
              ? '2px solid var(--color-primary)'
              : '1px solid var(--color-border)',
          outlineOffset: '-2px',
          contain: 'layout style',
        }}
      >
        {isSplit ? (
          <div
            className="flex items-center justify-between gap-2 px-2.5 border-b shrink-0 min-h-[38px]"
            style={{
              backgroundColor: isActive ? 'var(--color-hover-surface)' : 'var(--color-toolbar)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Icon
                size={14}
                aria-hidden="true"
                style={{ color: isActive ? 'var(--color-primary)' : 'var(--color-muted-text)' }}
              />
              <span
                className="text-xs font-bold truncate"
                style={{ color: isActive ? 'var(--color-text)' : 'var(--color-muted-text)' }}
              >
                {meta.label}
              </span>
              {isActive ? (
                <span
                  className="hidden sm:inline text-[11px] font-semibold px-1.5 py-0.5 rounded"
                  style={{
                    backgroundColor: 'var(--color-primary)',
                    color: 'var(--color-primary-text)',
                  }}
                >
                  Active
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => commitLayout(minimiseSplitPanel(layout, slot))}
                title={`Hide ${meta.label}`}
                aria-label={`Hide ${meta.label}`}
                className="inline-flex items-center justify-center w-7 h-7 control-surface app-transition cursor-pointer"
                style={{ color: 'var(--color-text)' }}
              >
                <EyeOff size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => commitLayout(maximiseSplitPanel(layout, slot))}
                title={isMaximised ? `Restore split view` : `Maximise ${meta.label}`}
                aria-label={isMaximised ? `Restore split view` : `Maximise ${meta.label}`}
                className="inline-flex items-center justify-center w-7 h-7 control-surface app-transition cursor-pointer"
                style={{ color: 'var(--color-text)' }}
              >
                {isMaximised ? (
                  <Minimize2 size={13} aria-hidden="true" />
                ) : (
                  <Maximize2 size={13} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex-1 min-w-0 min-h-0 overflow-auto flex flex-col">
          <MemoStudioBody studio={studio} onReturnHome={returnHome} />
        </div>
      </section>
    );
  };

  const ratioPercent = Math.round(layout.ratio * 100);
  const primaryStyle: React.CSSProperties =
    !isSplit || layout.maximisedPane === 'primary' || isNarrow
      ? { flex: '1 1 100%' }
      : {
          flex: `0 0 calc(${layout.ratio * 100}% - 4px)`,
        };
  const secondaryStyle: React.CSSProperties =
    layout.maximisedPane === 'secondary' || isNarrow
      ? { flex: '1 1 100%' }
      : {
          flex: `1 1 0%`,
        };

  return (
    <div
      ref={containerRef}
      className={
        isFullscreen && !document.fullscreenElement
          ? 'fixed inset-0 z-50 flex flex-col min-h-0 min-w-0 overflow-hidden'
          : 'flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden'
      }
      style={{
        backgroundColor: 'var(--color-background)',
        color: 'var(--color-text)',
      }}
    >
      {/* Compact split-layout control strip */}
      <div
        role="toolbar"
        aria-label="Workspace split screen controls"
        className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1 border-b shrink-0"
        style={{
          backgroundColor: 'var(--color-toolbar)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="flex items-center gap-1 overflow-x-auto max-w-full">
          {SPLIT_PRESETS.map((preset) => {
            const active = layout.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handlePresetClick(preset.id)}
                aria-pressed={active}
                title={preset.label}
                className="inline-flex items-center gap-1 px-2 min-h-[32px] text-xs font-semibold control-surface app-transition whitespace-nowrap cursor-pointer border"
                style={{
                  backgroundColor: active ? 'var(--color-primary)' : 'transparent',
                  color: active ? 'var(--color-primary-text)' : 'var(--color-text)',
                  borderColor: active ? 'var(--color-primary)' : 'transparent',
                }}
              >
                {preset.id === 'single' ? <Square size={12} aria-hidden="true" /> : null}
                <span className="hidden sm:inline">{preset.label}</span>
                <span className="sm:hidden">{preset.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isSplit ? (
            <>
              {layout.maximisedPane !== 'none' ? (
                <button
                  type="button"
                  onClick={() => commitLayout(restoreSplitPanels(layout))}
                  title="Show both panels"
                  className="inline-flex items-center gap-1 px-2 min-h-[32px] text-xs font-semibold control-surface app-transition cursor-pointer border"
                  style={{
                    backgroundColor: 'var(--color-hover-surface)',
                    borderColor: 'var(--color-strong-border)',
                    color: 'var(--color-text)',
                  }}
                >
                  <SlidersHorizontal size={12} aria-hidden="true" />
                  <span>Restore split</span>
                </button>
              ) : null}

              {!isNarrow ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      commitLayout(
                        setSplitDirection(
                          layout,
                          layout.direction === 'horizontal' ? 'vertical' : 'horizontal',
                        ),
                      )
                    }
                    title={
                      layout.direction === 'horizontal'
                        ? 'Switch to top and bottom'
                        : 'Switch to side by side'
                    }
                    aria-label={
                      layout.direction === 'horizontal'
                        ? 'Switch to top and bottom layout'
                        : 'Switch to side by side layout'
                    }
                    className="inline-flex items-center justify-center w-8 h-8 control-surface app-transition cursor-pointer"
                    style={{ color: 'var(--color-text)' }}
                  >
                    {layout.direction === 'horizontal' ? (
                      <Rows2 size={14} aria-hidden="true" />
                    ) : (
                      <Columns2 size={14} aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => commitLayout(equaliseSplit(layout))}
                    title="Equalise panel sizes (50/50)"
                    aria-label="Equalise panel sizes"
                    className="inline-flex items-center justify-center w-8 h-8 control-surface app-transition cursor-pointer"
                    style={{ color: 'var(--color-text)' }}
                  >
                    <Equal size={14} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    commitLayout({
                      ...layout,
                      mobileMode: layout.mobileMode === 'tabs' ? 'stack' : 'tabs',
                    })
                  }
                  title={
                    layout.mobileMode === 'tabs'
                      ? 'Stack panels vertically'
                      : 'Switch between panels with tabs'
                  }
                  className="inline-flex items-center gap-1 px-2 min-h-[32px] text-xs font-semibold control-surface app-transition cursor-pointer border"
                  style={{
                    borderColor: 'var(--color-border)',
                    color: 'var(--color-text)',
                  }}
                >
                  <span>{layout.mobileMode === 'tabs' ? 'Stack' : 'Tabs'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => commitLayout(swapSplitPanels(layout))}
                title="Swap panels"
                aria-label="Swap panels"
                className="inline-flex items-center justify-center w-8 h-8 control-surface app-transition cursor-pointer"
                style={{ color: 'var(--color-text)' }}
              >
                <ArrowLeftRight size={14} aria-hidden="true" />
              </button>
            </>
          ) : null}

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit full screen' : 'Full screen'}
            aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
            className="inline-flex items-center justify-center w-8 h-8 control-surface app-transition cursor-pointer"
            style={{ color: 'var(--color-text)' }}
          >
            {isFullscreen ? (
              <Minimize2 size={14} aria-hidden="true" />
            ) : (
              <Maximize2 size={14} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile tabbed switcher when viewport is narrow */}
      {isSplit && isNarrow && layout.mobileMode === 'tabs' ? (
        <div
          role="tablist"
          aria-label="Switch active panel"
          className="grid grid-cols-2 border-b shrink-0"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          {(['primary', 'secondary'] as const).map((slot) => {
            const studio = slot === 'primary' ? layout.primaryStudio : layout.secondaryStudio;
            const selected = layout.mobileActiveSlot === slot;
            return (
              <button
                key={slot}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  commitLayout({ ...layout, mobileActiveSlot: slot, maximisedPane: 'none' });
                  setActiveStudioPanel(studio);
                }}
                className="min-h-[40px] px-3 text-xs font-bold border-b-2 cursor-pointer app-transition"
                style={{
                  borderColor: selected ? 'var(--color-primary)' : 'transparent',
                  color: selected ? 'var(--color-primary)' : 'var(--color-muted-text)',
                  backgroundColor: selected ? 'var(--color-hover-surface)' : 'transparent',
                }}
              >
                {STUDIO_LABELS[studio]}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Main split workspace area */}
      <div
        ref={splitAreaRef}
        className={`flex-1 min-h-0 min-w-0 flex overflow-hidden ${
          !isSplit
            ? 'flex-col'
            : isNarrow
              ? layout.mobileMode === 'stack'
                ? 'flex-col overflow-y-auto'
                : 'flex-col'
              : layout.direction === 'horizontal'
                ? 'flex-row'
                : 'flex-col'
        }`}
        style={{
          userSelect: dragging ? 'none' : undefined,
        }}
      >
        {isNarrow && isSplit && layout.mobileMode === 'tabs' ? (
          layout.mobileActiveSlot === 'primary'
            ? renderPanelFrame('primary', layout.primaryStudio, { flex: '1 1 100%' })
            : renderPanelFrame('secondary', layout.secondaryStudio, { flex: '1 1 100%' })
        ) : (
          <>
            {showPrimary
              ? renderPanelFrame(
                  'primary',
                  layout.primaryStudio,
                  isNarrow && isSplit && layout.mobileMode === 'stack'
                    ? { flex: '0 0 65vh', minHeight: '340px' }
                    : primaryStyle,
                )
              : null}

            {dividerVisible ? (
              <div
                role="separator"
                tabIndex={0}
                aria-orientation={layout.direction === 'horizontal' ? 'vertical' : 'horizontal'}
                aria-label="Resize split panels"
                aria-valuemin={15}
                aria-valuemax={85}
                aria-valuenow={ratioPercent}
                title="Drag or use arrow keys to resize. Double-click to equalise."
                onPointerDown={handleDividerPointerDown}
                onPointerMove={handleDividerPointerMove}
                onPointerUp={handleDividerPointerUp}
                onPointerCancel={handleDividerPointerUp}
                onKeyDown={handleDividerKeyDown}
                onDoubleClick={() => commitLayout(equaliseSplit(layout))}
                className={`shrink-0 flex items-center justify-center app-transition focus:outline-none focus-visible:ring-2 ${
                  layout.direction === 'horizontal'
                    ? 'w-2 cursor-col-resize h-full'
                    : 'h-2 cursor-row-resize w-full'
                }`}
                style={{
                  backgroundColor: dragging ? 'var(--color-primary)' : 'var(--color-border)',
                  touchAction: 'none',
                }}
              >
                <span
                  aria-hidden="true"
                  className={
                    layout.direction === 'horizontal'
                      ? 'w-0.5 h-8 rounded-full'
                      : 'h-0.5 w-8 rounded-full'
                  }
                  style={{
                    backgroundColor: dragging
                      ? 'var(--color-primary-text)'
                      : 'var(--color-strong-border)',
                  }}
                />
              </div>
            ) : null}

            {showSecondary
              ? renderPanelFrame(
                  'secondary',
                  layout.secondaryStudio,
                  isNarrow && isSplit && layout.mobileMode === 'stack'
                    ? { flex: '0 0 65vh', minHeight: '340px' }
                    : secondaryStyle,
                )
              : null}
          </>
        )}
      </div>

      {/* Tiny screen-reader note for active app name propagation */}
      <span className="sr-only">
        {settings.appName} — Active panel: {STUDIO_LABELS[activeStudioPanel]}
      </span>
    </div>
  );
}
