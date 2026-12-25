import type {
  ColourRole,
  CustomColourOverrides,
  ResolvedTheme,
  ThemePalette,
} from '../types/index.ts';
import { normaliseHexColour, pickReadableTextColour } from './contrast.ts';

export interface ColourRoleMeta {
  role: ColourRole;
  label: string;
  description: string;
}

export const COLOUR_ROLE_LIST: readonly ColourRoleMeta[] = [
  {
    role: 'primary',
    label: 'Primary',
    description: 'Primary buttons, active navigation, and focus outlines.',
  },
  {
    role: 'secondary',
    label: 'Secondary',
    description: 'Supporting series, secondary controls, and accents.',
  },
  {
    role: 'accent',
    label: 'Accent',
    description: 'Key markers, warnings, and destructive confirmations.',
  },
  {
    role: 'background',
    label: 'Background',
    description: 'Outer workspace canvas behind studio sheets.',
  },
  {
    role: 'sidebar',
    label: 'Sidebar',
    description: 'Left navigation rail and mobile drawer surface.',
  },
  {
    role: 'toolbar',
    label: 'Toolbar',
    description: 'Top menu bar, properties header, and status bar.',
  },
  {
    role: 'graphBackground',
    label: 'Graph background',
    description: 'Canvas behind plotted graphs and diagrams.',
  },
  {
    role: 'grid',
    label: 'Grid',
    description: 'Exercise-book drafting lines and coordinate grid.',
  },
  {
    role: 'page',
    label: 'Page',
    description: 'Writing sheet and document surface.',
  },
  {
    role: 'highlight',
    label: 'Highlight',
    description: 'Emphasis markers and selected region highlights.',
  },
] as const;

export const THEME_LABELS: Record<ResolvedTheme, string> = {
  'exercise-book': 'Exercise Book',
  chalkboard: 'Chalkboard',
};

export const BASE_PALETTES: Record<ResolvedTheme, ThemePalette> = {
  'exercise-book': {
    background: '#F7F9FB',
    surface: '#FFFFFF',
    text: '#1B2430',
    primary: '#1F4E8C',
    secondary: '#3A6073',
    grid: '#9CC5BF',
    accent: '#B93A30',
    highlight: '#F2C14E',
    sidebar: '#EFF3F6',
    toolbar: '#FFFFFF',
    graphBackground: '#FFFFFF',
    page: '#FFFFFF',
    mutedText: '#4A5868',
    border: '#D5DDE5',
    strongBorder: '#9EB0C0',
    primaryText: '#FFFFFF',
    accentText: '#FFFFFF',
    highlightText: '#1B2430',
    hoverSurface: '#E7EEF3',
  },
  chalkboard: {
    background: '#18231F',
    surface: '#22312B',
    text: '#ECF1EA',
    primary: '#8FC1FF',
    secondary: '#9BC4B2',
    grid: '#3F5B52',
    accent: '#FF8F80',
    highlight: '#E8C468',
    sidebar: '#141D1A',
    toolbar: '#1E2B26',
    graphBackground: '#1B2823',
    page: '#22312B',
    mutedText: '#B7C7BE',
    border: '#334A42',
    strongBorder: '#4E6E62',
    primaryText: '#111B24',
    accentText: '#1A1210',
    highlightText: '#18231F',
    hoverSurface: '#2A3D36',
  },
};

export function resolvePalette(
  theme: ResolvedTheme,
  overrides: CustomColourOverrides,
): ThemePalette {
  const base = BASE_PALETTES[theme];
  const merged: ThemePalette = { ...base };

  for (const { role } of COLOUR_ROLE_LIST) {
    const raw = overrides[role];
    if (!raw) continue;
    const valid = normaliseHexColour(raw);
    if (valid) {
      merged[role] = valid;
    }
  }

  // Always derive readable button/highlight ink colours so dark text is used on
  // Chalkboard primary (#8FC1FF) and whenever a user picks a bright primary/accent.
  merged.primaryText = pickReadableTextColour(merged.primary, '#111B24', '#FFFFFF');
  merged.accentText = pickReadableTextColour(merged.accent, '#1A1210', '#FFFFFF');
  merged.highlightText = pickReadableTextColour(merged.highlight, '#18231F', '#FFFFFF');

  return merged;
}
