import type { GraphPageConfig, GraphPreset } from '../engines/graphs/types.ts';
import type {
  KeyboardShortcutBinding,
  QuickToolbarConfig,
  WorkspaceSplitLayout,
} from '../engines/layout/types.ts';

export type RouteId =
  | 'home'
  | 'graph'
  | 'data'
  | 'writing'
  | 'reference'
  | 'settings';

export type StudioId = 'graph' | 'data' | 'writing' | 'reference';

export type ThemeMode = 'exercise-book' | 'chalkboard' | 'system';

export type ResolvedTheme = 'exercise-book' | 'chalkboard';

export type DensityMode = 'compact' | 'comfortable' | 'spacious';

export type InterfaceScale = 90 | 100 | 110 | 120;

export type TextSizeMode = 'small' | 'medium' | 'large' | 'extra-large';

export type ToolbarIconSize = 'small' | 'medium' | 'large';

export type SidebarMode = 'full' | 'icons' | 'hidden';

export type ColourRole =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'background'
  | 'sidebar'
  | 'toolbar'
  | 'graphBackground'
  | 'grid'
  | 'page'
  | 'highlight';

export interface ThemePalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  sidebar: string;
  toolbar: string;
  graphBackground: string;
  grid: string;
  page: string;
  highlight: string;
  text: string;
  mutedText: string;
  border: string;
  strongBorder: string;
  primaryText: string;
  accentText: string;
  highlightText: string;
  hoverSurface: string;
}

export type CustomColourOverrides = Partial<Record<ColourRole, string>>;

export interface PanelState {
  menuBarVisible: boolean;
  sidebarMode: SidebarMode;
  propertiesPanelOpen: boolean;
  propertiesPanelWidth: number;
}

export type PenId =
  | 'fountain'
  | 'ballpoint'
  | 'pencil'
  | 'brush'
  | 'marker'
  | 'highlighter'
  | 'shape-pen';

export type LineStyle = 'solid' | 'dashed';

export type CursorMarker = 'dot' | 'circle' | 'none';

export type EraserMode = 'partial' | 'object';

export interface PenPresetConfig {
  colour: string;
  width: number;
  opacity: number;
  pressureEnabled: boolean;
  lineStyle: LineStyle;
}

export type ShapeKind =
  | 'line'
  | 'arrow'
  | 'double-arrow'
  | 'rectangle'
  | 'square'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'polygon'
  | 'arc'
  | 'curve'
  | 'number-line'
  | 'axes'
  | 'cube'
  | 'cylinder'
  | 'cone';

export type InkTool =
  | 'pen'
  | 'eraser'
  | 'select-rect'
  | 'select-lasso'
  | 'shape'
  | 'pan';

export interface AppSettings {
  appName: string;
  themeMode: ThemeMode;
  customColours: Record<ResolvedTheme, CustomColourOverrides>;
  density: DensityMode;
  interfaceScale: InterfaceScale;
  textSize: TextSizeMode;
  toolbarIconSize: ToolbarIconSize;
  lowLatencyCanvas: boolean;
  pixelsPerCm: number;
  cursorMarker: CursorMarker;
  eraserMode: EraserMode;
  eraserSize: number;
  activePenId: PenId;
  penPresets: Record<PenId, PenPresetConfig>;
  selectedShapeKind: ShapeKind;
  polygonSides: number;
  toolbarCollapsed: boolean;
  graphPresets: GraphPreset[];
  quickToolbar: QuickToolbarConfig;
  keyboardShortcuts: KeyboardShortcutBinding[];
  exportHistory: ExportHistoryEntry[];
  panels: PanelState;
  activeRoute: RouteId;
}

export type ExportHistoryKind =
  | 'mathspace'
  | 'graph-pdf'
  | 'graph-png'
  | 'graph-svg'
  | 'writing-pdf'
  | 'reference-pdf'
  | 'stats-pdf'
  | 'csv'
  | 'xlsx';

export interface ExportHistoryEntry {
  id: string;
  name: string;
  type: ExportHistoryKind;
  createdAt: string;
  projectId?: string;
  sizeBytes?: number;
}

export interface ContrastCheckResult {
  role: ColourRole;
  ratio: number;
  minRatio: number;
  comparedAgainstLabel: string;
  comparedAgainstHex: string;
  isLowContrast: boolean;
  note: string;
}

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  requireMatchText?: string;
  requireMatchLabel?: string;
  onConfirm: () => void;
}

export interface ToastMessage {
  id: string;
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

/* -------------------------------------------------------------------------- */
/* Day 2–5: Project Model, Canvas Pages, Ink, Shapes, Objects & Templates     */
/* -------------------------------------------------------------------------- */

import type { MediaAnnotationStore, ReferenceMediaKind } from '../engines/media/types.ts';
import type { PdfAnnotationStore, PdfRotation } from '../engines/pdf/types.ts';

export const PROJECT_SCHEMA_VERSION = 10;

export type PageTemplate =
  | 'blank'
  | 'ruled'
  | 'wide-ruled'
  | 'narrow-ruled'
  | 'square-grid'
  | 'small-graph'
  | 'large-graph'
  | 'dotted'
  | 'isometric'
  | 'coordinate-plane'
  | 'maths-working'
  | 'stats-graph'
  | 'custom';

export interface CustomTemplateConfig {
  pattern: 'blank' | 'ruled' | 'grid' | 'dotted' | 'isometric';
  spacing: number;
  backgroundColour: string;
  lineColour: string;
  accentColour: string;
}

export type PageSizePreset = 'A4' | 'A3' | '16:9' | 'custom';

export type PageOrientation = 'portrait' | 'landscape';

export interface InkPoint {
  x: number;
  y: number;
  pressure: number;
  time?: number;
}

export interface InkStroke {
  id: string;
  colour: string;
  width: number;
  penId?: PenId;
  opacity?: number;
  lineStyle?: LineStyle;
  pressureEnabled?: boolean;
  points: InkPoint[];
  createdAt: string;
}

export interface CanvasShape {
  id: string;
  kind: ShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number; // radians around centre
  colour: string;
  strokeWidth: number;
  opacity: number;
  lineStyle: LineStyle;
  sides?: number; // for regular polygon
  createdAt: string;
}

export interface PageObjectBase {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  createdAt: string;
}

export interface TextObject extends PageObjectBase {
  kind: 'text';
  text: string;
  fontSize: number;
  colour: string;
}

export interface EquationObject extends PageObjectBase {
  kind: 'equation';
  latex: string;
  fontSize: number;
  colour: string;
}

export interface ImageObject extends PageObjectBase {
  kind: 'image';
  imageId: string;
  name: string;
  naturalWidth: number;
  naturalHeight: number;
}

export interface TableObject extends PageObjectBase {
  kind: 'table';
  rows: number;
  cols: number;
  cells: string[][];
  fontSize: number;
  colour: string;
}

export interface LinkObject extends PageObjectBase {
  kind: 'link';
  label: string;
  url: string;
  colour: string;
}

export type PageObject =
  | TextObject
  | EquationObject
  | ImageObject
  | TableObject
  | LinkObject;

export interface StoredImageAsset {
  id: string;
  projectId: string;
  name: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  dataUrl: string;
  createdAt: string;
}

export interface PageContentSnapshot {
  strokes: InkStroke[];
  shapes: CanvasShape[];
  objects: PageObject[];
}

export interface ClipboardPayload {
  strokes: InkStroke[];
  shapes: CanvasShape[];
}

export interface PageViewport {
  zoom: number;
  panX: number;
  panY: number;
}

export interface ProjectCanvasPage {
  id: string;
  title: string;
  order: number;
  template: PageTemplate;
  customTemplate?: CustomTemplateConfig;
  pageSizePreset: PageSizePreset;
  orientation: PageOrientation;
  width: number;
  height: number;
  strokes: InkStroke[];
  shapes: CanvasShape[];
  objects: PageObject[];
  backgroundImageId?: string | null;
  graphConfig?: GraphPageConfig;
  viewport: PageViewport;
  deletedAt: string | null;
  updatedAt: string;
}

export type DatasetMode =
  | 'raw'
  | 'value-frequency'
  | 'category-frequency'
  | 'paired'
  | 'grouped';

export type IntervalStyle = 'inclusive' | 'continuous';

export type QuartileMethod = 'linear-n-plus-1' | 'median-of-halves' | 'excel-inclusive';

export interface ProjectDataset {
  id: string;
  name: string;
  mode: DatasetMode;
  columns: string[];
  rows: (string | number | null)[][];
  quartileMethod?: QuartileMethod;
  roundingPlaces?: number;
  customPercentile?: number;
  intervalStyle?: IntervalStyle;
  assumedMean?: number | null;
  updatedAt?: string;
}

export interface ProjectReferenceFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  addedAt: string;
  mediaKind?: ReferenceMediaKind;
  naturalWidth?: number;
  naturalHeight?: number;
  flipH?: boolean;
  flipV?: boolean;
  mediaAnnotations?: MediaAnnotationStore;
  pageCount?: number;
  lastPage?: number;
  rotation?: PdfRotation;
  annotations?: PdfAnnotationStore;
}

export interface ProjectLayoutState {
  activeRoute: RouteId;
  sidebarMode: SidebarMode;
  propertiesPanelOpen: boolean;
  propertiesPanelWidth: number;
}

export interface ProjectSpecificSettings {
  defaultPageTemplate: PageTemplate;
  unitSystem: 'metric' | 'imperial';
  author?: string;
  subject?: string;
  description?: string;
}

export interface ProjectRecord {
  schemaVersion: number;
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
  deletedAt: string | null;
  activeCanvasPageId: string | null;
  canvasPages: ProjectCanvasPage[];
  activeGraphPageId?: string | null;
  graphPages?: ProjectCanvasPage[];
  activeReferenceFileId?: string | null;
  datasets: ProjectDataset[];
  referenceFiles: ProjectReferenceFile[];
  layout: ProjectLayoutState;
  workspaceLayout?: WorkspaceSplitLayout;
  projectSettings: ProjectSpecificSettings;
}

export type SnapshotReason = 'auto' | 'manual' | 'before-restore';

export interface ProjectSnapshot {
  id: string;
  projectId: string;
  createdAt: string;
  reason: SnapshotReason;
  projectTitle: string;
  project: ProjectRecord;
}

export interface StorageUsageInfo {
  supported: boolean;
  persisted: boolean | null;
  usageBytes: number | null;
  quotaBytes: number | null;
}

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export type ProjectDialogMode =
  | 'new'
  | 'open'
  | 'deleted'
  | 'rename'
  | 'recovery'
  | 'properties'
  | null;
