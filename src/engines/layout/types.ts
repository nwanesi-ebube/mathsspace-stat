import type { StudioId } from '../../types/index.ts';

export type SplitLayoutPresetId =
  | 'single'
  | 'graph-data'
  | 'graph-reference'
  | 'graph-writing'
  | 'writing-reference';

export type SplitDirection = 'horizontal' | 'vertical';

export type SplitPaneSlot = 'primary' | 'secondary';

export type SplitMaximisedPane = 'none' | SplitPaneSlot;

export type MobileSplitMode = 'tabs' | 'stack';

export interface WorkspaceSplitLayout {
  preset: SplitLayoutPresetId;
  primaryStudio: StudioId;
  secondaryStudio: StudioId;
  direction: SplitDirection;
  /** Fraction allocated to the primary pane (0.15 to 0.85). */
  ratio: number;
  maximisedPane: SplitMaximisedPane;
  /** On phones / narrow screens (< 768px), switch between tabs or stack vertically. */
  mobileMode: MobileSplitMode;
  mobileActiveSlot: SplitPaneSlot;
}

export interface SplitPresetMeta {
  id: SplitLayoutPresetId;
  label: string;
  shortLabel: string;
  primaryStudio: StudioId;
  secondaryStudio: StudioId;
}

export type ToolbarDockEdge = 'floating' | 'left' | 'right' | 'top' | 'bottom';

export type ToolbarOrientation = 'horizontal' | 'vertical';

export interface ToolbarPosition {
  x: number;
  y: number;
}

export type QuickToolCategory = StudioId | 'workspace';

export interface QuickToolDefinition {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  studio: QuickToolCategory;
}

export interface QuickToolbarSetup {
  id: string;
  name: string;
  dockEdge: ToolbarDockEdge;
  orientation: ToolbarOrientation;
  collapsed: boolean;
  favourites: string[];
  hiddenTools: string[];
  customOrder: Partial<Record<StudioId, string[]>>;
  createdAt: string;
}

export interface QuickToolbarConfig {
  visible: boolean;
  dockEdge: ToolbarDockEdge;
  orientation: ToolbarOrientation;
  collapsed: boolean;
  floatingPos: ToolbarPosition;
  favourites: string[];
  recentTools: string[];
  hiddenTools: string[];
  customOrder: Partial<Record<StudioId, string[]>>;
  savedSetups: QuickToolbarSetup[];
}

export type ShortcutCategory = 'Navigation' | 'Split Screen' | 'Toolbar & Panels' | 'Project';

export type ShortcutActionId =
  | 'nav.home'
  | 'nav.graph'
  | 'nav.data'
  | 'nav.writing'
  | 'nav.reference'
  | 'nav.settings'
  | 'split.single'
  | 'split.graph-data'
  | 'split.graph-reference'
  | 'split.graph-writing'
  | 'split.writing-reference'
  | 'split.swap'
  | 'split.equalise'
  | 'split.toggle-direction'
  | 'split.fullscreen'
  | 'toolbar.toggle'
  | 'toolbar.collapse'
  | 'toolbar.shortcuts'
  | 'panel.menu-bar'
  | 'panel.sidebar'
  | 'panel.properties'
  | 'project.save'
  | 'project.open'
  | 'project.new';

export interface KeyboardShortcutBinding {
  actionId: ShortcutActionId;
  combo: string;
}

export interface ShortcutDefinition {
  actionId: ShortcutActionId;
  label: string;
  description: string;
  category: ShortcutCategory;
  defaultCombo: string;
  /** Whether the shortcut can still trigger while focus is inside a text field. */
  allowWhileTyping?: boolean;
}
