import {
  BookOpen,
  Home,
  LineChart,
  PenTool,
  Settings,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import type { RouteId, StudioId } from '../types/index.ts';

export interface NavRouteItem {
  id: RouteId;
  label: string;
  shortLabel: string;
  description: string;
  plannedDays: string;
  icon: LucideIcon;
}

export const HOME_ROUTE: NavRouteItem = {
  id: 'home',
  label: 'Home',
  shortLabel: 'Home',
  description: 'Workspace overview, studio shortcuts, and recent work.',
  plannedDays: 'Day 1',
  icon: Home,
};

export const STUDIO_ROUTES: readonly NavRouteItem[] = [
  {
    id: 'graph',
    label: 'Graph Studio',
    shortLabel: 'Graphs',
    description: 'Coordinate planes, plotted curves, statistical charts, and annotations.',
    plannedDays: 'Days 9–11',
    icon: LineChart,
  },
  {
    id: 'data',
    label: 'Data Studio',
    shortLabel: 'Data',
    description: 'Spreadsheets, raw and grouped statistics with full step-by-step working.',
    plannedDays: 'Days 6–8',
    icon: Table2,
  },
  {
    id: 'writing',
    label: 'Writing Studio',
    shortLabel: 'Writing',
    description: 'Multi-page digital exercise book with low-latency ink, equations, and shapes.',
    plannedDays: 'Days 3–5',
    icon: PenTool,
  },
  {
    id: 'reference',
    label: 'Reference Studio',
    shortLabel: 'Reference',
    description: 'Read and annotate PDFs, images, diagrams, audio, and video beside your work.',
    plannedDays: 'Days 12–13',
    icon: BookOpen,
  },
] as const;

export const SETTINGS_ROUTE: NavRouteItem = {
  id: 'settings',
  label: 'Settings',
  shortLabel: 'Settings',
  description: 'App name, themes, custom colours, contrast checks, density, and layout.',
  plannedDays: 'Day 1',
  icon: Settings,
};

export const ALL_ROUTES: readonly NavRouteItem[] = [
  HOME_ROUTE,
  ...STUDIO_ROUTES,
  SETTINGS_ROUTE,
];

export function getRouteMeta(id: RouteId): NavRouteItem {
  return ALL_ROUTES.find((route) => route.id === id) ?? HOME_ROUTE;
}

export function isStudioId(id: RouteId): id is StudioId {
  return id === 'graph' || id === 'data' || id === 'writing' || id === 'reference';
}
