import type {
  KeyboardShortcutBinding,
  ShortcutActionId,
  ShortcutDefinition,
} from './types.ts';

/**
 * Editable shortcut catalogue using combinations that do NOT conflict with
 * standard browser-reserved shortcuts (Ctrl+T, Ctrl+W, Ctrl+N, Ctrl+R, etc.).
 */
export const SHORTCUT_DEFINITIONS: readonly ShortcutDefinition[] = [
  // Project
  {
    actionId: 'project.save',
    label: 'Save project',
    description: 'Save the active project immediately',
    category: 'Project',
    defaultCombo: 'Ctrl+S',
    allowWhileTyping: true,
  },
  {
    actionId: 'project.open',
    label: 'Open project…',
    description: 'Open the project picker dialogue',
    category: 'Project',
    defaultCombo: 'Ctrl+O',
    allowWhileTyping: true,
  },
  {
    actionId: 'project.new',
    label: 'New project…',
    description: 'Create a new project',
    category: 'Project',
    defaultCombo: 'Alt+N',
    allowWhileTyping: true,
  },

  // Navigation
  {
    actionId: 'nav.home',
    label: 'Go to Home',
    description: 'Open the Home workspace overview',
    category: 'Navigation',
    defaultCombo: 'Alt+H',
  },
  {
    actionId: 'nav.graph',
    label: 'Go to Graph Studio',
    description: 'Switch to or focus Graph Studio',
    category: 'Navigation',
    defaultCombo: 'Alt+1',
  },
  {
    actionId: 'nav.data',
    label: 'Go to Data Studio',
    description: 'Switch to or focus Data Studio',
    category: 'Navigation',
    defaultCombo: 'Alt+2',
  },
  {
    actionId: 'nav.writing',
    label: 'Go to Writing Studio',
    description: 'Switch to or focus Writing Studio',
    category: 'Navigation',
    defaultCombo: 'Alt+3',
  },
  {
    actionId: 'nav.reference',
    label: 'Go to Reference Studio',
    description: 'Switch to or focus Reference Studio',
    category: 'Navigation',
    defaultCombo: 'Alt+4',
  },
  {
    actionId: 'nav.settings',
    label: 'Open Settings',
    description: 'Open application settings',
    category: 'Navigation',
    defaultCombo: 'Alt+5',
  },

  // Split Screen
  {
    actionId: 'split.single',
    label: 'Single studio view',
    description: 'Show only the active studio',
    category: 'Split Screen',
    defaultCombo: 'Alt+Shift+0',
  },
  {
    actionId: 'split.graph-data',
    label: 'Split: Graph + Data',
    description: 'Show Graph Studio and Data Studio together',
    category: 'Split Screen',
    defaultCombo: 'Alt+Shift+1',
  },
  {
    actionId: 'split.graph-reference',
    label: 'Split: Graph + Reference',
    description: 'Show Graph Studio and Reference Studio together',
    category: 'Split Screen',
    defaultCombo: 'Alt+Shift+2',
  },
  {
    actionId: 'split.graph-writing',
    label: 'Split: Graph + Writing',
    description: 'Show Graph Studio and Writing Studio together',
    category: 'Split Screen',
    defaultCombo: 'Alt+Shift+3',
  },
  {
    actionId: 'split.writing-reference',
    label: 'Split: Writing + Reference',
    description: 'Show Writing Studio and Reference Studio together',
    category: 'Split Screen',
    defaultCombo: 'Alt+Shift+4',
  },
  {
    actionId: 'split.swap',
    label: 'Swap split panels',
    description: 'Swap the positions of the two open panels',
    category: 'Split Screen',
    defaultCombo: 'Alt+Shift+S',
  },
  {
    actionId: 'split.equalise',
    label: 'Equalise split panels',
    description: 'Reset the divider to a 50/50 split',
    category: 'Split Screen',
    defaultCombo: 'Alt+Shift+E',
  },
  {
    actionId: 'split.toggle-direction',
    label: 'Switch side-by-side / top-bottom',
    description: 'Flip the split orientation between columns and rows',
    category: 'Split Screen',
    defaultCombo: 'Alt+Shift+D',
  },
  {
    actionId: 'split.fullscreen',
    label: 'Toggle full screen',
    description: 'Enter or exit workspace full-screen view',
    category: 'Split Screen',
    defaultCombo: 'Alt+Shift+F',
  },

  // Toolbar & Panels
  {
    actionId: 'toolbar.toggle',
    label: 'Show or hide Quick Toolbar',
    description: 'Toggle visibility of the floating/docked quick toolbar',
    category: 'Toolbar & Panels',
    defaultCombo: 'Alt+Shift+T',
  },
  {
    actionId: 'toolbar.collapse',
    label: 'Collapse or expand Quick Toolbar',
    description: 'Shrink or expand the quick toolbar',
    category: 'Toolbar & Panels',
    defaultCombo: 'Alt+Shift+C',
  },
  {
    actionId: 'toolbar.shortcuts',
    label: 'Keyboard shortcuts dialogue',
    description: 'Open the editable keyboard shortcuts list',
    category: 'Toolbar & Panels',
    defaultCombo: 'Alt+Shift+K',
  },
  {
    actionId: 'panel.menu-bar',
    label: 'Toggle menu bar',
    description: 'Show or hide the top menu bar',
    category: 'Toolbar & Panels',
    defaultCombo: 'Ctrl+Shift+M',
    allowWhileTyping: true,
  },
  {
    actionId: 'panel.sidebar',
    label: 'Cycle sidebar mode',
    description: 'Switch sidebar between full, icons only, and hidden',
    category: 'Toolbar & Panels',
    defaultCombo: 'Ctrl+Alt+S',
  },
  {
    actionId: 'panel.properties',
    label: 'Toggle properties panel',
    description: 'Show or hide the right-hand properties panel',
    category: 'Toolbar & Panels',
    defaultCombo: 'Ctrl+Alt+P',
  },
] as const;

export const DEFAULT_KEYBOARD_SHORTCUTS: KeyboardShortcutBinding[] = SHORTCUT_DEFINITIONS.map(
  (def) => ({
    actionId: def.actionId,
    combo: def.defaultCombo,
  }),
);

const VALID_ACTION_IDS = new Set<ShortcutActionId>(SHORTCUT_DEFINITIONS.map((d) => d.actionId));

const RESERVED_BROWSER_COMBOS = new Set<string>([
  'Ctrl+T',
  'Ctrl+W',
  'Ctrl+N',
  'Ctrl+Shift+N',
  'Ctrl+Shift+T',
  'Ctrl+Q',
  'Ctrl+R',
  'Ctrl+Shift+R',
  'Ctrl+Tab',
  'Ctrl+Shift+Tab',
  'Ctrl+L',
  'Ctrl+D',
  'Ctrl+H',
  'Ctrl+J',
  'Ctrl+P',
  'Ctrl+U',
  'Ctrl+F',
  'Ctrl+G',
  'Ctrl+Shift+G',
  'Ctrl+Shift+I',
  'Ctrl+Shift+J',
  'Ctrl+Shift+C',
  'Ctrl+Shift+B',
  'Ctrl+Shift+Del',
  'Ctrl+F4',
  'Ctrl+F5',
  'Ctrl+PageUp',
  'Ctrl+PageDown',
  'Ctrl+1',
  'Ctrl+2',
  'Ctrl+3',
  'Ctrl+4',
  'Ctrl+5',
  'Ctrl+6',
  'Ctrl+7',
  'Ctrl+8',
  'Ctrl+9',
  'Ctrl+=',
  'Ctrl+-',
  'Ctrl+0',
  'Alt+F4',
  'Alt+Left',
  'Alt+Right',
  'Alt+Home',
  'Alt+D',
  'Alt+Tab',
  'Alt+Shift+Tab',
  'F1',
  'F3',
  'F5',
  'F6',
  'F11',
  'F12',
]);

const MODIFIER_NAMES = new Set(['ctrl', 'control', 'meta', 'cmd', 'command', 'alt', 'option', 'shift']);

function normaliseKeyToken(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower === ' ') return 'Space';
  if (lower === 'arrowup') return 'Up';
  if (lower === 'arrowdown') return 'Down';
  if (lower === 'arrowleft') return 'Left';
  if (lower === 'arrowright') return 'Right';
  if (lower === 'escape') return 'Esc';
  if (lower === 'delete') return 'Del';
  if (lower === 'pageup') return 'PageUp';
  if (lower === 'pagedown') return 'PageDown';
  if (lower === 'tab') return 'Tab';
  if (lower === 'enter') return 'Enter';
  if (lower === 'backspace') return 'Backspace';
  if (lower === 'home') return 'Home';
  if (lower === 'end') return 'End';
  if (/^f([1-9]|1[0-2])$/i.test(trimmed)) return trimmed.toUpperCase();
  if (trimmed.length === 1) return trimmed.toUpperCase();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function normaliseShortcutCombo(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const parts = raw
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return '';

  let hasCtrl = false;
  let hasAlt = false;
  let hasShift = false;
  let mainKey = '';

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === 'ctrl' || lower === 'control' || lower === 'meta' || lower === 'cmd' || lower === 'command') {
      hasCtrl = true;
    } else if (lower === 'alt' || lower === 'option') {
      hasAlt = true;
    } else if (lower === 'shift') {
      hasShift = true;
    } else {
      mainKey = normaliseKeyToken(part);
    }
  }

  if (!mainKey) return '';
  const tokens: string[] = [];
  if (hasCtrl) tokens.push('Ctrl');
  if (hasAlt) tokens.push('Alt');
  if (hasShift) tokens.push('Shift');
  tokens.push(mainKey);
  return tokens.join('+');
}

export function parseComboFromKeyFields(input: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): string | null {
  const lower = input.key.toLowerCase();
  if (MODIFIER_NAMES.has(lower) || lower === 'dead' || lower === 'unidentified') {
    return null;
  }
  const hasCtrl = input.ctrlKey || input.metaKey;
  const hasAlt = input.altKey;
  const isFunctionKey = /^f([1-9]|1[0-2])$/i.test(input.key);
  // Require at least Ctrl/Meta, Alt, or a function key so single typing keys aren't hijacked.
  if (!hasCtrl && !hasAlt && !isFunctionKey) {
    return null;
  }
  const tokens: string[] = [];
  if (hasCtrl) tokens.push('Ctrl');
  if (hasAlt) tokens.push('Alt');
  if (input.shiftKey) tokens.push('Shift');
  const mainKey = normaliseKeyToken(input.key);
  if (!mainKey) return null;
  tokens.push(mainKey);
  return tokens.join('+');
}

export function isReservedBrowserShortcut(combo: string): boolean {
  const normalised = normaliseShortcutCombo(combo);
  if (!normalised) return false;
  return RESERVED_BROWSER_COMBOS.has(normalised);
}

export function getShortcutReasonIfInvalid(combo: string): string | null {
  const normalised = normaliseShortcutCombo(combo);
  if (!normalised) {
    return 'Press Ctrl, Alt, or a function key together with another key.';
  }
  if (isReservedBrowserShortcut(normalised)) {
    return `${normalised} is reserved by the browser. Please choose a different combination.`;
  }
  return null;
}

export function findShortcutConflict(
  bindings: readonly KeyboardShortcutBinding[],
  actionId: ShortcutActionId,
  combo: string,
): ShortcutDefinition | null {
  const normalised = normaliseShortcutCombo(combo);
  if (!normalised) return null;
  const match = bindings.find(
    (b) => b.actionId !== actionId && normaliseShortcutCombo(b.combo) === normalised,
  );
  if (!match) return null;
  return SHORTCUT_DEFINITIONS.find((d) => d.actionId === match.actionId) ?? null;
}

export function getShortcutCombo(
  bindings: readonly KeyboardShortcutBinding[],
  actionId: ShortcutActionId,
): string {
  const found = bindings.find((b) => b.actionId === actionId);
  if (found) return found.combo;
  return SHORTCUT_DEFINITIONS.find((d) => d.actionId === actionId)?.defaultCombo ?? '';
}

export function sanitiseShortcutBindings(raw: unknown): KeyboardShortcutBinding[] {
  const overrides = new Map<ShortcutActionId, string>();
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const actionId = e.actionId as ShortcutActionId;
      if (!VALID_ACTION_IDS.has(actionId)) continue;
      if (typeof e.combo !== 'string') continue;
      if (e.combo === '') {
        overrides.set(actionId, '');
        continue;
      }
      const normalised = normaliseShortcutCombo(e.combo);
      if (normalised && !isReservedBrowserShortcut(normalised)) {
        overrides.set(actionId, normalised);
      }
    }
  }
  return SHORTCUT_DEFINITIONS.map((def) => ({
    actionId: def.actionId,
    combo: overrides.has(def.actionId) ? (overrides.get(def.actionId) ?? '') : def.defaultCombo,
  }));
}

export function cloneShortcutBindings(
  bindings: readonly KeyboardShortcutBinding[],
): KeyboardShortcutBinding[] {
  return bindings.map((b) => ({ actionId: b.actionId, combo: b.combo }));
}

export function matchShortcutEvent(
  bindings: readonly KeyboardShortcutBinding[],
  event: {
    key: string;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
  },
  isEditingText: boolean,
): ShortcutActionId | null {
  const combo = parseComboFromKeyFields(event);
  if (!combo) return null;
  for (const binding of bindings) {
    if (!binding.combo) continue;
    if (normaliseShortcutCombo(binding.combo) !== combo) continue;
    const def = SHORTCUT_DEFINITIONS.find((d) => d.actionId === binding.actionId);
    if (!def) continue;
    if (isEditingText && !def.allowWhileTyping) continue;
    return binding.actionId;
  }
  return null;
}
