import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYBOARD_SHORTCUTS,
  DEFAULT_QUICK_TOOLBAR,
  DEFAULT_WORKSPACE_LAYOUT,
  SHORTCUT_DEFINITIONS,
  SPLIT_MAX_RATIO,
  SPLIT_MIN_RATIO,
  applySplitPreset,
  applyToolbarSetup,
  clampSplitRatio,
  clampToolbarPosition,
  deleteToolbarSetup,
  equaliseSplit,
  findShortcutConflict,
  getShortcutReasonIfInvalid,
  getToolsForStudio,
  isReservedBrowserShortcut,
  matchShortcutEvent,
  maximiseSplitPanel,
  minimiseSplitPanel,
  moveToolInOrder,
  recordRecentTool,
  restoreDefaultToolbar,
  restoreSplitPanels,
  sanitiseQuickToolbarConfig,
  sanitiseShortcutBindings,
  sanitiseWorkspaceSplitLayout,
  saveToolbarSetup,
  snapToolbarToEdge,
  swapSplitPanels,
  toggleFavouriteTool,
  toggleHiddenTool,
} from '../src/engines/layout/index.ts';
import { sanitiseSettings } from '../src/settings/defaults.ts';
import { createProjectRecord, migrateProjectRecord } from '../src/storage/projectModel.ts';
import { PROJECT_SCHEMA_VERSION } from '../src/types/index.ts';

describe('Day 14: Split screen layout engine', () => {
  it('supports all four split presets and preserves studio isolation', () => {
    const base = { ...DEFAULT_WORKSPACE_LAYOUT };
    const gd = applySplitPreset(base, 'graph-data');
    expect(gd.primaryStudio).toBe('graph');
    expect(gd.secondaryStudio).toBe('data');

    const gr = applySplitPreset(gd, 'graph-reference');
    expect(gr.primaryStudio).toBe('graph');
    expect(gr.secondaryStudio).toBe('reference');

    const gw = applySplitPreset(gr, 'graph-writing');
    expect(gw.primaryStudio).toBe('graph');
    expect(gw.secondaryStudio).toBe('writing');

    const wr = applySplitPreset(gw, 'writing-reference');
    expect(wr.primaryStudio).toBe('writing');
    expect(wr.secondaryStudio).toBe('reference');

    const single = applySplitPreset(wr, 'single', 'reference');
    expect(single.preset).toBe('single');
    expect(single.primaryStudio).toBe('reference');
  });

  it('clamps divider ratios, swaps panels, maximises, minimises, and equalises', () => {
    expect(clampSplitRatio(0.01)).toBe(SPLIT_MIN_RATIO);
    expect(clampSplitRatio(0.99)).toBe(SPLIT_MAX_RATIO);
    expect(clampSplitRatio(Number.NaN)).toBe(0.5);

    let layout = applySplitPreset(DEFAULT_WORKSPACE_LAYOUT, 'graph-data');
    layout = { ...layout, ratio: 0.35 };
    const maxPrimary = maximiseSplitPanel(layout, 'primary');
    expect(maxPrimary.maximisedPane).toBe('primary');

    const swapped = swapSplitPanels(maxPrimary);
    expect(swapped.primaryStudio).toBe('data');
    expect(swapped.secondaryStudio).toBe('graph');
    expect(swapped.maximisedPane).toBe('secondary');

    const minSecondary = minimiseSplitPanel(swapped, 'secondary');
    expect(minSecondary.maximisedPane).toBe('primary');

    const restored = restoreSplitPanels(minSecondary);
    expect(restored.maximisedPane).toBe('none');

    const eq = equaliseSplit({ ...restored, ratio: 0.72 });
    expect(eq.ratio).toBe(0.5);
  });

  it('sanitises and migrates per-project workspaceLayout safely at schema v10', () => {
    expect(PROJECT_SCHEMA_VERSION).toBe(10);
    const created = createProjectRecord({ title: 'Split Test' });
    expect(created.workspaceLayout?.preset).toBe('single');

    const migrated = migrateProjectRecord({
      ...created,
      schemaVersion: 9,
      workspaceLayout: {
        preset: 'writing-reference',
        primaryStudio: 'writing',
        secondaryStudio: 'writing', // invalid duplicate — sanitiser fixes it
        direction: 'vertical',
        ratio: 5, // clamped to 0.85
        maximisedPane: 'primary',
        mobileMode: 'stack',
        mobileActiveSlot: 'secondary',
      },
    });
    expect(migrated.schemaVersion).toBe(10);
    expect(migrated.workspaceLayout?.secondaryStudio).toBe('reference');
    expect(migrated.workspaceLayout?.ratio).toBe(SPLIT_MAX_RATIO);
    expect(migrated.workspaceLayout?.direction).toBe('vertical');
    expect(migrated.workspaceLayout?.mobileMode).toBe('stack');

    const fallback = sanitiseWorkspaceSplitLayout(null);
    expect(fallback.preset).toBe('single');
  });
});

describe('Day 14: Floating and dockable quick toolbar', () => {
  it('always keeps the floating toolbar inside the viewport on shrink or rotation', () => {
    const pos = clampToolbarPosition(
      { x: 1400, y: 900 },
      { width: 320, height: 56 },
      { width: 390, height: 844 }, // rotated phone
    );
    expect(pos.x).toBeGreaterThanOrEqual(8);
    expect(pos.x + 320).toBeLessThanOrEqual(390 - 8);
    expect(pos.y).toBeGreaterThanOrEqual(8);
    expect(pos.y + 56).toBeLessThanOrEqual(844 - 8);

    const neg = clampToolbarPosition(
      { x: -200, y: -50 },
      { width: 200, height: 48 },
      { width: 1024, height: 768 },
    );
    expect(neg).toEqual({ x: 8, y: 8 });
  });

  it('snaps to edges with matching orientation and tracks favourites, recents, hidden, order, and setups', () => {
    let cfg = snapToolbarToEdge(DEFAULT_QUICK_TOOLBAR, 'left');
    expect(cfg.dockEdge).toBe('left');
    expect(cfg.orientation).toBe('vertical');

    cfg = snapToolbarToEdge(cfg, 'bottom');
    expect(cfg.dockEdge).toBe('bottom');
    expect(cfg.orientation).toBe('horizontal');

    cfg = toggleFavouriteTool(cfg, 'writing.text');
    expect(cfg.favourites).toContain('writing.text');

    cfg = recordRecentTool(cfg, 'data.import');
    cfg = recordRecentTool(cfg, 'writing.equation');
    cfg = recordRecentTool(cfg, 'data.import');
    expect(cfg.recentTools[0]).toBe('data.import');
    expect(cfg.recentTools.filter((id) => id === 'data.import')).toHaveLength(1);

    cfg = toggleHiddenTool(cfg, 'writing.link');
    const writingTools = getToolsForStudio('writing', cfg);
    expect(writingTools.some((t) => t.id === 'writing.link')).toBe(false);

    const beforeFirst = getToolsForStudio('writing', cfg)[0].id;
    cfg = moveToolInOrder(cfg, 'writing', beforeFirst, 1);
    expect(getToolsForStudio('writing', cfg)[1].id).toBe(beforeFirst);

    cfg = saveToolbarSetup(cfg, 'Exam Marking', 'setup-1');
    expect(cfg.savedSetups).toHaveLength(1);

    const reset = restoreDefaultToolbar(true);
    expect(reset.dockEdge).toBe('floating');
    expect(reset.hiddenTools).toHaveLength(0);

    const applied = applyToolbarSetup({ ...reset, savedSetups: cfg.savedSetups }, 'setup-1');
    expect(applied.dockEdge).toBe('bottom');
    expect(applied.favourites).toContain('writing.text');

    const afterDelete = deleteToolbarSetup(applied, 'setup-1');
    expect(afterDelete.savedSetups).toHaveLength(0);

    const sanitised = sanitiseQuickToolbarConfig({
      dockEdge: 'invalid-edge',
      floatingPos: { x: 100, y: 200 },
      favourites: ['writing.text', 'nonexistent.tool', 'writing.text'],
    });
    expect(sanitised.dockEdge).toBe('floating');
    expect(sanitised.favourites).toEqual(['writing.text']);
  });
});

describe('Day 14: Editable keyboard shortcuts', () => {
  it('contains zero browser-reserved defaults', () => {
    for (const def of SHORTCUT_DEFINITIONS) {
      expect(
        isReservedBrowserShortcut(def.defaultCombo),
        `Default shortcut ${def.defaultCombo} for ${def.actionId} must not be browser-reserved`,
      ).toBe(false);
    }
  });

  it('rejects browser-reserved combos and detects duplicates', () => {
    expect(isReservedBrowserShortcut('Ctrl+T')).toBe(true);
    expect(isReservedBrowserShortcut('Ctrl+W')).toBe(true);
    expect(isReservedBrowserShortcut('Ctrl+R')).toBe(true);
    expect(isReservedBrowserShortcut('F5')).toBe(true);
    expect(isReservedBrowserShortcut('F11')).toBe(true);
    expect(getShortcutReasonIfInvalid('Ctrl+Tab')).toMatch(/reserved by the browser/i);

    const conflict = findShortcutConflict(DEFAULT_KEYBOARD_SHORTCUTS, 'nav.graph', 'Alt+2');
    expect(conflict?.actionId).toBe('nav.data');

    const sanitised = sanitiseShortcutBindings([
      { actionId: 'nav.graph', combo: 'Ctrl+T' }, // blocked -> falls back to default
      { actionId: 'nav.data', combo: 'Alt+Shift+G' }, // allowed
    ]);
    expect(sanitised.find((b) => b.actionId === 'nav.graph')?.combo).toBe('Alt+1');
    expect(sanitised.find((b) => b.actionId === 'nav.data')?.combo).toBe('Alt+Shift+G');

    const matched = matchShortcutEvent(
      sanitised,
      { key: 'g', ctrlKey: false, metaKey: false, altKey: true, shiftKey: true },
      false,
    );
    expect(matched).toBe('nav.data');

    // Non-typing shortcuts must not fire while editing text.
    const blockedWhileTyping = matchShortcutEvent(
      sanitised,
      { key: 'g', ctrlKey: false, metaKey: false, altKey: true, shiftKey: true },
      true,
    );
    expect(blockedWhileTyping).toBeNull();
  });

  it('round-trips Day 14 settings cleanly through sanitiseSettings', () => {
    const parsed = sanitiseSettings({
      quickToolbar: { dockEdge: 'right', collapsed: true, floatingPos: { x: 40, y: 80 } },
      keyboardShortcuts: [{ actionId: 'split.swap', combo: 'Alt+Shift+W' }],
    });
    expect(parsed.quickToolbar.dockEdge).toBe('right');
    expect(parsed.quickToolbar.collapsed).toBe(true);
    expect(parsed.keyboardShortcuts.find((b) => b.actionId === 'split.swap')?.combo).toBe(
      'Alt+Shift+W',
    );
  });
});
