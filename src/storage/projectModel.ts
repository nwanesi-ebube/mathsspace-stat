import {
  sanitiseAxesConfig,
  sanitiseGraphAnnotations,
  sanitiseLabelOffsets,
  sanitiseVisualStyle,
} from '../engines/graphs/annotations.ts';
import {
  DEFAULT_WORKSPACE_LAYOUT,
  sanitiseWorkspaceSplitLayout,
} from '../engines/layout/layout.ts';
import { sanitiseMediaAnnotations } from '../engines/media/geometry.ts';
import type { ReferenceMediaKind } from '../engines/media/types.ts';
import {
  normalisePdfRotation,
  sanitisePdfAnnotationStore,
} from '../engines/pdf/coordinates.ts';
import {
  createDefaultAxisScale,
  createDefaultGraphConfig,
  sanitiseScalePreset,
} from '../engines/graphs/compute.ts';
import type {
  AxisScaleConfig,
  FrozenDatasetSnapshot,
  GraphPageConfig,
  GraphPaperOrientation,
  GraphPaperPreset,
  GraphType,
  HandLineEndpoint,
  ManualPlotItem,
  PictogramSymbol,
} from '../engines/graphs/types.ts';
import {
  PROJECT_SCHEMA_VERSION,
  type CanvasShape,
  type CustomTemplateConfig,
  type DatasetMode,
  type InkStroke,
  type IntervalStyle,
  type LineStyle,
  type PageObject,
  type PageOrientation,
  type PageSizePreset,
  type PageTemplate,
  type PenId,
  type ProjectCanvasPage,
  type ProjectDataset,
  type ProjectRecord,
  type ProjectSnapshot,
  type QuartileMethod,
  type RouteId,
  type ShapeKind,
  type SidebarMode,
} from '../types/index.ts';

export const DEFAULT_PROJECT_TITLE = 'Untitled project';
export const MAX_SNAPSHOTS_PER_PROJECT = 10;
export const SNAPSHOT_MIN_INTERVAL_MS = 5 * 60 * 1000;
export const DEFAULT_PAGE_WIDTH = 794; // A4 portrait at 96 dpi
export const DEFAULT_PAGE_HEIGHT = 1123;

const VALID_PEN_IDS = new Set<PenId>([
  'fountain',
  'ballpoint',
  'pencil',
  'brush',
  'marker',
  'highlighter',
  'shape-pen',
]);

const VALID_SHAPE_KINDS = new Set<ShapeKind>([
  'line',
  'arrow',
  'double-arrow',
  'rectangle',
  'square',
  'circle',
  'ellipse',
  'triangle',
  'polygon',
  'arc',
  'curve',
  'number-line',
  'axes',
  'cube',
  'cylinder',
  'cone',
]);

const VALID_TEMPLATES = new Set<PageTemplate>([
  'blank',
  'ruled',
  'wide-ruled',
  'narrow-ruled',
  'square-grid',
  'small-graph',
  'large-graph',
  'dotted',
  'isometric',
  'coordinate-plane',
  'maths-working',
  'stats-graph',
  'custom',
]);

export function normaliseTemplate(raw: unknown): PageTemplate {
  if (raw === 'lined') return 'ruled';
  if (raw === 'grid') return 'square-grid';
  if (typeof raw === 'string' && VALID_TEMPLATES.has(raw as PageTemplate)) {
    return raw as PageTemplate;
  }
  return 'ruled';
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function sanitiseProjectTitle(value: string): string {
  const trimmed = value.trim().slice(0, 120);
  return trimmed.length > 0 ? trimmed : DEFAULT_PROJECT_TITLE;
}

export function cloneProject<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createDefaultCanvasPage(
  title = 'Page 1',
  order = 0,
  template: PageTemplate = 'ruled',
  nowIso = new Date().toISOString(),
): ProjectCanvasPage {
  return {
    id: generateId('page'),
    title,
    order,
    template: normaliseTemplate(template),
    pageSizePreset: 'A4',
    orientation: 'portrait',
    width: DEFAULT_PAGE_WIDTH,
    height: DEFAULT_PAGE_HEIGHT,
    strokes: [],
    shapes: [],
    objects: [],
    viewport: {
      zoom: 1,
      panX: DEFAULT_PAGE_WIDTH / 2,
      panY: DEFAULT_PAGE_HEIGHT / 2,
    },
    deletedAt: null,
    updatedAt: nowIso,
  };
}

export function createDefaultGraphPage(
  title = 'Graph 1',
  order = 0,
  graphConfig?: Partial<GraphPageConfig>,
  nowIso = new Date().toISOString(),
): ProjectCanvasPage {
  return {
    id: generateId('gpage'),
    title,
    order,
    template: 'stats-graph',
    pageSizePreset: 'A4',
    orientation: 'landscape',
    width: 1123,
    height: 794,
    strokes: [],
    shapes: [],
    objects: [],
    graphConfig: createDefaultGraphConfig(graphConfig),
    viewport: {
      zoom: 1,
      panX: 1123 / 2,
      panY: 794 / 2,
    },
    deletedAt: null,
    updatedAt: nowIso,
  };
}

const VALID_DATASET_MODES = new Set<DatasetMode>([
  'raw',
  'value-frequency',
  'category-frequency',
  'paired',
  'grouped',
]);

const VALID_INTERVAL_STYLES = new Set<IntervalStyle>(['inclusive', 'continuous']);

const VALID_QUARTILE_METHODS = new Set<QuartileMethod>([
  'linear-n-plus-1',
  'median-of-halves',
  'excel-inclusive',
]);

export function getDefaultColumnsForMode(mode: DatasetMode): string[] {
  switch (mode) {
    case 'raw':
      return ['Value'];
    case 'value-frequency':
      return ['Value', 'Frequency'];
    case 'category-frequency':
      return ['Category', 'Frequency'];
    case 'paired':
      return ['x', 'y'];
    case 'grouped':
      return ['Lower limit', 'Upper limit', 'Frequency'];
  }
}

export function createDataset(
  name = 'Dataset 1',
  mode: DatasetMode = 'raw',
  nowIso = new Date().toISOString(),
): ProjectDataset {
  const columns = getDefaultColumnsForMode(mode);
  const emptyRows = Array.from({ length: 5 }, () => columns.map(() => ''));
  return {
    id: generateId('data'),
    name: name.trim().slice(0, 80) || 'Untitled dataset',
    mode,
    columns,
    rows: emptyRows,
    quartileMethod: 'linear-n-plus-1',
    roundingPlaces: 3,
    customPercentile: 90,
    intervalStyle: 'inclusive',
    assumedMean: null,
    updatedAt: nowIso,
  };
}

function sanitiseDataset(raw: unknown, fallbackIndex: number, now: string): ProjectDataset | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  const mode: DatasetMode =
    typeof d.mode === 'string' && VALID_DATASET_MODES.has(d.mode as DatasetMode)
      ? (d.mode as DatasetMode)
      : 'raw';
  const defaultCols = getDefaultColumnsForMode(mode);
  const columns =
    Array.isArray(d.columns) && d.columns.length >= defaultCols.length
      ? d.columns.slice(0, defaultCols.length).map((c, idx) =>
          typeof c === 'string' && c.trim().length > 0 ? c.trim().slice(0, 40) : defaultCols[idx],
        )
      : defaultCols;
  const rows: (string | number | null)[][] = Array.isArray(d.rows)
    ? d.rows
        .filter((r): r is unknown[] => Array.isArray(r))
        .map((r) =>
          columns.map((_, idx) => {
            const cell = r[idx];
            if (cell === null || cell === undefined) return '';
            if (typeof cell === 'number') return Number.isFinite(cell) ? cell : '';
            if (typeof cell === 'string') return cell;
            return String(cell);
          }),
        )
    : [];
  const quartileMethod: QuartileMethod =
    typeof d.quartileMethod === 'string' &&
    VALID_QUARTILE_METHODS.has(d.quartileMethod as QuartileMethod)
      ? (d.quartileMethod as QuartileMethod)
      : 'linear-n-plus-1';
  const roundingPlaces =
    typeof d.roundingPlaces === 'number' && Number.isFinite(d.roundingPlaces)
      ? Math.max(0, Math.min(10, Math.round(d.roundingPlaces)))
      : 3;
  const customPercentile =
    typeof d.customPercentile === 'number' && Number.isFinite(d.customPercentile)
      ? Math.max(0, Math.min(100, d.customPercentile))
      : 90;
  const intervalStyle: IntervalStyle =
    typeof d.intervalStyle === 'string' && VALID_INTERVAL_STYLES.has(d.intervalStyle as IntervalStyle)
      ? (d.intervalStyle as IntervalStyle)
      : 'inclusive';
  const assumedMean =
    typeof d.assumedMean === 'number' && Number.isFinite(d.assumedMean)
      ? d.assumedMean
      : null;

  return {
    id: typeof d.id === 'string' && d.id.length > 0 ? d.id : generateId('data'),
    name:
      typeof d.name === 'string' && d.name.trim().length > 0
        ? d.name.trim().slice(0, 80)
        : `Dataset ${fallbackIndex + 1}`,
    mode,
    columns,
    rows,
    quartileMethod,
    roundingPlaces,
    customPercentile,
    intervalStyle,
    assumedMean,
    updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : now,
  };
}

function sanitiseStroke(raw: unknown): InkStroke | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (typeof s.id !== 'string' || typeof s.colour !== 'string' || typeof s.width !== 'number') {
    return null;
  }
  if (!Array.isArray(s.points)) return null;
  const points = s.points
    .map((pt) => {
      if (!pt || typeof pt !== 'object') return null;
      const p = pt as Record<string, unknown>;
      if (typeof p.x !== 'number' || typeof p.y !== 'number') return null;
      const point: InkStroke['points'][number] = {
        x: p.x,
        y: p.y,
        pressure: typeof p.pressure === 'number' && Number.isFinite(p.pressure) ? p.pressure : 0.5,
      };
      if (typeof p.time === 'number' && Number.isFinite(p.time)) {
        point.time = p.time;
      }
      return point;
    })
    .filter((p): p is InkStroke['points'][number] => p !== null);
  if (points.length === 0) return null;

  const stroke: InkStroke = {
    id: s.id,
    colour: s.colour,
    width: Number.isFinite(s.width) && s.width > 0 ? s.width : 2.5,
    points,
    createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
  };
  if (VALID_PEN_IDS.has(s.penId as PenId)) {
    stroke.penId = s.penId as PenId;
  }
  if (typeof s.opacity === 'number' && Number.isFinite(s.opacity)) {
    stroke.opacity = Math.max(0.05, Math.min(1, s.opacity));
  }
  if (s.lineStyle === 'solid' || s.lineStyle === 'dashed') {
    stroke.lineStyle = s.lineStyle as LineStyle;
  }
  if (typeof s.pressureEnabled === 'boolean') {
    stroke.pressureEnabled = s.pressureEnabled;
  }
  return stroke;
}

function sanitiseShape(raw: unknown): CanvasShape | null {
  if (!raw || typeof raw !== 'object') return null;
  const sh = raw as Record<string, unknown>;
  if (typeof sh.id !== 'string' || !VALID_SHAPE_KINDS.has(sh.kind as ShapeKind)) {
    return null;
  }
  if (
    typeof sh.x !== 'number' ||
    typeof sh.y !== 'number' ||
    typeof sh.width !== 'number' ||
    typeof sh.height !== 'number' ||
    typeof sh.colour !== 'string'
  ) {
    return null;
  }
  const shape: CanvasShape = {
    id: sh.id,
    kind: sh.kind as ShapeKind,
    x: Number.isFinite(sh.x) ? sh.x : 0,
    y: Number.isFinite(sh.y) ? sh.y : 0,
    width: Number.isFinite(sh.width) ? sh.width : 40,
    height: Number.isFinite(sh.height) ? sh.height : 40,
    rotation: typeof sh.rotation === 'number' && Number.isFinite(sh.rotation) ? sh.rotation : 0,
    colour: sh.colour,
    strokeWidth:
      typeof sh.strokeWidth === 'number' && Number.isFinite(sh.strokeWidth) && sh.strokeWidth > 0
        ? sh.strokeWidth
        : 2.5,
    opacity:
      typeof sh.opacity === 'number' && Number.isFinite(sh.opacity)
        ? Math.max(0.05, Math.min(1, sh.opacity))
        : 1,
    lineStyle: sh.lineStyle === 'dashed' ? 'dashed' : 'solid',
    createdAt: typeof sh.createdAt === 'string' ? sh.createdAt : new Date().toISOString(),
  };
  if (typeof sh.sides === 'number' && Number.isFinite(sh.sides)) {
    shape.sides = Math.max(3, Math.min(10, Math.round(sh.sides)));
  }
  return shape;
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitisePageObject(raw: unknown): PageObject | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (
    typeof o.id !== 'string' ||
    typeof o.x !== 'number' ||
    typeof o.y !== 'number' ||
    typeof o.width !== 'number' ||
    typeof o.height !== 'number'
  ) {
    return null;
  }
  const base = {
    id: o.id,
    x: Number.isFinite(o.x) ? o.x : 40,
    y: Number.isFinite(o.y) ? o.y : 40,
    width: Number.isFinite(o.width) && o.width >= 40 ? o.width : 200,
    height: Number.isFinite(o.height) && o.height >= 28 ? o.height : 64,
    createdAt: typeof o.createdAt === 'string' ? o.createdAt : new Date().toISOString(),
  };

  if (o.kind === 'text') {
    return {
      ...base,
      kind: 'text',
      text: typeof o.text === 'string' ? o.text : '',
      fontSize:
        typeof o.fontSize === 'number' && Number.isFinite(o.fontSize)
          ? Math.max(10, Math.min(96, o.fontSize))
          : 18,
      colour: typeof o.colour === 'string' ? o.colour : '#1B2430',
    };
  }

  if (o.kind === 'equation') {
    return {
      ...base,
      kind: 'equation',
      latex: typeof o.latex === 'string' ? o.latex : '',
      fontSize:
        typeof o.fontSize === 'number' && Number.isFinite(o.fontSize)
          ? Math.max(14, Math.min(72, o.fontSize))
          : 26,
      colour: typeof o.colour === 'string' ? o.colour : '#1B2430',
    };
  }

  if (o.kind === 'image' && typeof o.imageId === 'string') {
    return {
      ...base,
      kind: 'image',
      imageId: o.imageId,
      name: typeof o.name === 'string' ? o.name : 'Image',
      naturalWidth:
        typeof o.naturalWidth === 'number' && o.naturalWidth > 0 ? o.naturalWidth : base.width,
      naturalHeight:
        typeof o.naturalHeight === 'number' && o.naturalHeight > 0 ? o.naturalHeight : base.height,
    };
  }

  if (o.kind === 'table' && Array.isArray(o.cells)) {
    const cells = o.cells
      .filter((row): row is unknown[] => Array.isArray(row))
      .map((row) => row.map((cell) => (typeof cell === 'string' ? cell : String(cell ?? ''))));
    const rows = Math.max(1, cells.length);
    const cols = Math.max(1, cells[0]?.length ?? 1);
    return {
      ...base,
      kind: 'table',
      rows,
      cols,
      cells,
      fontSize:
        typeof o.fontSize === 'number' && Number.isFinite(o.fontSize)
          ? Math.max(10, Math.min(36, o.fontSize))
          : 15,
      colour: typeof o.colour === 'string' ? o.colour : '#1B2430',
    };
  }

  if (o.kind === 'link' && typeof o.url === 'string' && isSafeHttpUrl(o.url)) {
    return {
      ...base,
      kind: 'link',
      label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : o.url,
      url: o.url,
      colour: typeof o.colour === 'string' ? o.colour : '#1F4E8C',
    };
  }

  return null;
}

function sanitiseCustomTemplate(raw: unknown): CustomTemplateConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const c = raw as Record<string, unknown>;
  const pattern =
    c.pattern === 'blank' ||
    c.pattern === 'ruled' ||
    c.pattern === 'grid' ||
    c.pattern === 'dotted' ||
    c.pattern === 'isometric'
      ? c.pattern
      : 'grid';
  return {
    pattern,
    spacing:
      typeof c.spacing === 'number' && Number.isFinite(c.spacing)
        ? Math.max(12, Math.min(120, Math.round(c.spacing)))
        : 32,
    backgroundColour: typeof c.backgroundColour === 'string' ? c.backgroundColour : '#FFFFFF',
    lineColour: typeof c.lineColour === 'string' ? c.lineColour : '#9CC5BF',
    accentColour: typeof c.accentColour === 'string' ? c.accentColour : '#B93A30',
  };
}

const VALID_GRAPH_TYPES = new Set<GraphType>([
  'bar',
  'histogram',
  'frequency-polygon',
  'ogive-less-than',
  'ogive-greater-than',
  'line',
  'pie',
  'pictogram',
  'scatter',
  'box-plot',
]);

const VALID_PICTOGRAM_SYMBOLS = new Set<PictogramSymbol>([
  'circle',
  'star',
  'square',
  'triangle',
  'person',
  'book',
]);

function sanitiseAxisScale(raw: unknown): AxisScaleConfig {
  const base = createDefaultAxisScale();
  if (!raw || typeof raw !== 'object') return base;
  const s = raw as Record<string, unknown>;
  const start = typeof s.start === 'number' && Number.isFinite(s.start) ? s.start : base.start;
  const end = typeof s.end === 'number' && Number.isFinite(s.end) && s.end > start ? s.end : start + 10;
  const divisions =
    typeof s.divisions === 'number' && Number.isFinite(s.divisions)
      ? Math.max(1, Math.min(40, Math.round(s.divisions)))
      : base.divisions;
  const interval =
    typeof s.interval === 'number' && Number.isFinite(s.interval) && s.interval > 0
      ? s.interval
      : (end - start) / divisions;
  const labelInterval =
    typeof s.labelInterval === 'number' && Number.isFinite(s.labelInterval) && s.labelInterval > 0
      ? s.labelInterval
      : interval;
  const unitsPerCm =
    typeof s.unitsPerCm === 'number' && Number.isFinite(s.unitsPerCm) && s.unitsPerCm > 0
      ? s.unitsPerCm
      : base.unitsPerCm;
  return {
    preset: sanitiseScalePreset(s.preset),
    start,
    end,
    interval,
    divisions,
    labelInterval,
    unitsPerCm,
  };
}

function sanitiseFrozenSnapshot(raw: unknown): FrozenDatasetSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Record<string, unknown>;
  const mode: DatasetMode =
    typeof f.mode === 'string' && VALID_DATASET_MODES.has(f.mode as DatasetMode)
      ? (f.mode as DatasetMode)
      : 'raw';
  const columns = Array.isArray(f.columns) ? f.columns.map((c) => String(c ?? '')) : [];
  const rows: (string | number | null)[][] = Array.isArray(f.rows)
    ? f.rows
        .filter((r): r is unknown[] => Array.isArray(r))
        .map((r) =>
          r.map((cell) => {
            if (cell === null || cell === undefined) return '';
            if (typeof cell === 'number') return Number.isFinite(cell) ? cell : '';
            return String(cell);
          }),
        )
    : [];
  const intervalStyle: IntervalStyle =
    f.intervalStyle === 'continuous' ? 'continuous' : 'inclusive';
  return {
    name: typeof f.name === 'string' ? f.name : 'Dataset',
    mode,
    columns,
    rows,
    intervalStyle,
    capturedAt: typeof f.capturedAt === 'string' ? f.capturedAt : new Date().toISOString(),
    signature: typeof f.signature === 'string' ? f.signature : '',
  };
}

function sanitiseManualItems(raw: unknown): ManualPlotItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const m = entry as Record<string, unknown>;
      if (typeof m.x !== 'number' || !Number.isFinite(m.x)) return null;
      if (typeof m.y !== 'number' || !Number.isFinite(m.y)) return null;
      const item: ManualPlotItem = {
        id: typeof m.id === 'string' && m.id ? m.id : generateId('pt'),
        x: m.x,
        y: m.y,
      };
      if (typeof m.label === 'string') item.label = m.label.slice(0, 60);
      if (typeof m.xEnd === 'number' && Number.isFinite(m.xEnd)) item.xEnd = m.xEnd;
      return item;
    })
    .filter((i): i is ManualPlotItem => i !== null);
}

function sanitiseGraphConfig(raw: unknown): GraphPageConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const g = raw as Record<string, unknown>;
  const base = createDefaultGraphConfig();
  const gridRaw = g.grid && typeof g.grid === 'object' ? (g.grid as Record<string, unknown>) : {};
  const paperRaw =
    g.paper && typeof g.paper === 'object' ? (g.paper as Record<string, unknown>) : {};
  const paperPreset: GraphPaperPreset =
    paperRaw.preset === 'A3' || paperRaw.preset === 'custom' ? paperRaw.preset : 'A4';
  const orientation: GraphPaperOrientation =
    paperRaw.orientation === 'portrait' ? 'portrait' : 'landscape';

  return {
    graphType: VALID_GRAPH_TYPES.has(g.graphType as GraphType)
      ? (g.graphType as GraphType)
      : base.graphType,
    mode: g.mode === 'manual' ? 'manual' : 'auto',
    datasetId: typeof g.datasetId === 'string' && g.datasetId.length > 0 ? g.datasetId : null,
    linkMode: g.linkMode === 'frozen' ? 'frozen' : 'linked',
    frozenSnapshot: sanitiseFrozenSnapshot(g.frozenSnapshot),
    ogiveStyle: g.ogiveStyle === 'straight' ? 'straight' : 'smooth',
    title: typeof g.title === 'string' ? g.title.slice(0, 120) : '',
    xAxisTitle: typeof g.xAxisTitle === 'string' ? g.xAxisTitle.slice(0, 80) : '',
    yAxisTitle: typeof g.yAxisTitle === 'string' ? g.yAxisTitle.slice(0, 80) : '',
    xScale: sanitiseAxisScale(g.xScale),
    yScale: sanitiseAxisScale(g.yScale),
    grid: {
      showMajor: typeof gridRaw.showMajor === 'boolean' ? gridRaw.showMajor : true,
      showMinor: typeof gridRaw.showMinor === 'boolean' ? gridRaw.showMinor : true,
      minorDivisions:
        typeof gridRaw.minorDivisions === 'number' && Number.isFinite(gridRaw.minorDivisions)
          ? Math.max(2, Math.min(10, Math.round(gridRaw.minorDivisions)))
          : 5,
    },
    paper: {
      preset: paperPreset,
      orientation,
      widthMm:
        typeof paperRaw.widthMm === 'number' && Number.isFinite(paperRaw.widthMm)
          ? Math.max(100, Math.min(1000, Math.round(paperRaw.widthMm)))
          : base.paper.widthMm,
      heightMm:
        typeof paperRaw.heightMm === 'number' && Number.isFinite(paperRaw.heightMm)
          ? Math.max(100, Math.min(1000, Math.round(paperRaw.heightMm)))
          : base.paper.heightMm,
    },
    manualItems: sanitiseManualItems(g.manualItems),
    colour: typeof g.colour === 'string' ? g.colour : undefined,
    pie: (() => {
      const p = g.pie && typeof g.pie === 'object' ? (g.pie as Record<string, unknown>) : {};
      return {
        showFrequency: typeof p.showFrequency === 'boolean' ? p.showFrequency : base.pie.showFrequency,
        showPercentage: typeof p.showPercentage === 'boolean' ? p.showPercentage : base.pie.showPercentage,
        showAngle: typeof p.showAngle === 'boolean' ? p.showAngle : base.pie.showAngle,
      };
    })(),
    pictogram: (() => {
      const p =
        g.pictogram && typeof g.pictogram === 'object'
          ? (g.pictogram as Record<string, unknown>)
          : {};
      return {
        symbol: VALID_PICTOGRAM_SYMBOLS.has(p.symbol as PictogramSymbol)
          ? (p.symbol as PictogramSymbol)
          : base.pictogram.symbol,
        unitsPerSymbol:
          typeof p.unitsPerSymbol === 'number' &&
          Number.isFinite(p.unitsPerSymbol) &&
          p.unitsPerSymbol > 0
            ? p.unitsPerSymbol
            : base.pictogram.unitsPerSymbol,
      };
    })(),
    scatter: (() => {
      const s =
        g.scatter && typeof g.scatter === 'object' ? (g.scatter as Record<string, unknown>) : {};
      let estimateLine: [HandLineEndpoint, HandLineEndpoint] | null = null;
      if (Array.isArray(s.estimateLine) && s.estimateLine.length === 2) {
        const a = s.estimateLine[0] as Record<string, unknown> | null;
        const b = s.estimateLine[1] as Record<string, unknown> | null;
        if (
          a &&
          b &&
          typeof a.x === 'number' &&
          Number.isFinite(a.x) &&
          typeof a.y === 'number' &&
          Number.isFinite(a.y) &&
          typeof b.x === 'number' &&
          Number.isFinite(b.x) &&
          typeof b.y === 'number' &&
          Number.isFinite(b.y)
        ) {
          estimateLine = [
            { x: a.x, y: a.y },
            { x: b.x, y: b.y },
          ];
        }
      }
      return {
        showRegressionLine:
          typeof s.showRegressionLine === 'boolean'
            ? s.showRegressionLine
            : base.scatter.showRegressionLine,
        showEstimateLine:
          typeof s.showEstimateLine === 'boolean'
            ? s.showEstimateLine
            : base.scatter.showEstimateLine,
        estimateLine,
      };
    })(),
    boxPlot: (() => {
      const b =
        g.boxPlot && typeof g.boxPlot === 'object' ? (g.boxPlot as Record<string, unknown>) : {};
      return {
        showOutliers:
          typeof b.showOutliers === 'boolean' ? b.showOutliers : base.boxPlot.showOutliers,
      };
    })(),
    overlays: (() => {
      const o =
        g.overlays && typeof g.overlays === 'object' ? (g.overlays as Record<string, unknown>) : {};
      return {
        modalClass: typeof o.modalClass === 'boolean' ? o.modalClass : false,
        mean: typeof o.mean === 'boolean' ? o.mean : false,
        median: typeof o.median === 'boolean' ? o.median : false,
        q1: typeof o.q1 === 'boolean' ? o.q1 : false,
        q3: typeof o.q3 === 'boolean' ? o.q3 : false,
        iqr: typeof o.iqr === 'boolean' ? o.iqr : false,
        percentile: typeof o.percentile === 'boolean' ? o.percentile : false,
        percentileValue:
          typeof o.percentileValue === 'number' && Number.isFinite(o.percentileValue)
            ? Math.max(1, Math.min(99, Math.round(o.percentileValue)))
            : 90,
        decile: typeof o.decile === 'boolean' ? o.decile : false,
        decileIndex:
          typeof o.decileIndex === 'number' && Number.isFinite(o.decileIndex)
            ? Math.max(1, Math.min(9, Math.round(o.decileIndex)))
            : 5,
        cumulativeFrequencies:
          typeof o.cumulativeFrequencies === 'boolean' ? o.cumulativeFrequencies : false,
        total: typeof o.total === 'boolean' ? o.total : false,
        classBoundaries: typeof o.classBoundaries === 'boolean' ? o.classBoundaries : false,
        classMarks: typeof o.classMarks === 'boolean' ? o.classMarks : false,
      };
    })(),
    axes: sanitiseAxesConfig(g.axes),
    style: sanitiseVisualStyle(g.style),
    labelOffsets: sanitiseLabelOffsets(g.labelOffsets),
    annotations: sanitiseGraphAnnotations(g.annotations),
    annotationsVisible:
      typeof g.annotationsVisible === 'boolean' ? g.annotationsVisible : true,
  };
}

function migrateCanvasPage(raw: unknown, fallbackOrder: number, now: string): ProjectCanvasPage {
  if (!raw || typeof raw !== 'object') {
    return createDefaultCanvasPage(`Page ${fallbackOrder + 1}`, fallbackOrder, 'ruled', now);
  }
  const p = raw as Record<string, unknown>;
  const width =
    typeof p.width === 'number' && Number.isFinite(p.width) && p.width >= 200
      ? p.width
      : DEFAULT_PAGE_WIDTH;
  const height =
    typeof p.height === 'number' && Number.isFinite(p.height) && p.height >= 200
      ? p.height
      : DEFAULT_PAGE_HEIGHT;
  const vpRaw =
    p.viewport && typeof p.viewport === 'object' ? (p.viewport as Record<string, unknown>) : {};
  const template = normaliseTemplate(p.template);
  const pageSizePreset: PageSizePreset =
    p.pageSizePreset === 'A4' ||
    p.pageSizePreset === 'A3' ||
    p.pageSizePreset === '16:9' ||
    p.pageSizePreset === 'custom'
      ? p.pageSizePreset
      : 'A4';
  const orientation: PageOrientation =
    p.orientation === 'landscape' ? 'landscape' : 'portrait';
  const strokes = Array.isArray(p.strokes)
    ? p.strokes.map(sanitiseStroke).filter((s): s is InkStroke => s !== null)
    : [];
  const shapes = Array.isArray(p.shapes)
    ? p.shapes.map(sanitiseShape).filter((sh): sh is CanvasShape => sh !== null)
    : [];
  const objects = Array.isArray(p.objects)
    ? p.objects.map(sanitisePageObject).filter((o): o is PageObject => o !== null)
    : [];

  const graphConfig = sanitiseGraphConfig(p.graphConfig);

  const migratedPage: ProjectCanvasPage = {
    id: typeof p.id === 'string' && p.id.length > 0 ? p.id : generateId('page'),
    title:
      typeof p.title === 'string' && p.title.trim().length > 0
        ? p.title.trim().slice(0, 80)
        : `Page ${fallbackOrder + 1}`,
    order: typeof p.order === 'number' && Number.isFinite(p.order) ? p.order : fallbackOrder,
    template,
    customTemplate: sanitiseCustomTemplate(p.customTemplate),
    pageSizePreset,
    orientation,
    width,
    height,
    strokes,
    shapes,
    objects,
    viewport: {
      zoom:
        typeof vpRaw.zoom === 'number' && Number.isFinite(vpRaw.zoom)
          ? Math.max(0.25, Math.min(4, vpRaw.zoom))
          : 1,
      panX:
        typeof vpRaw.panX === 'number' && Number.isFinite(vpRaw.panX) ? vpRaw.panX : width / 2,
      panY:
        typeof vpRaw.panY === 'number' && Number.isFinite(vpRaw.panY) ? vpRaw.panY : height / 2,
    },
    deletedAt: typeof p.deletedAt === 'string' ? p.deletedAt : null,
    updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : now,
  };
  if (typeof p.backgroundImageId === 'string' && p.backgroundImageId.length > 0) {
    migratedPage.backgroundImageId = p.backgroundImageId;
  }
  if (graphConfig) {
    migratedPage.graphConfig = graphConfig;
  }
  return migratedPage;
}

export interface CreateProjectOptions {
  id?: string;
  title?: string;
  activeRoute?: RouteId;
  sidebarMode?: SidebarMode;
  propertiesPanelOpen?: boolean;
  propertiesPanelWidth?: number;
  nowIso?: string;
}

export function createProjectRecord(options: CreateProjectOptions = {}): ProjectRecord {
  const now = options.nowIso ?? new Date().toISOString();
  const firstPage = createDefaultCanvasPage('Page 1', 0, 'ruled', now);
  const firstGraphPage = createDefaultGraphPage('Graph 1', 0, undefined, now);
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: options.id ?? generateId('proj'),
    title: sanitiseProjectTitle(options.title ?? DEFAULT_PROJECT_TITLE),
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    deletedAt: null,
    activeCanvasPageId: firstPage.id,
    canvasPages: [firstPage],
    activeGraphPageId: firstGraphPage.id,
    graphPages: [firstGraphPage],
    datasets: [],
    referenceFiles: [],
    layout: {
      activeRoute: options.activeRoute ?? 'home',
      sidebarMode: options.sidebarMode ?? 'full',
      propertiesPanelOpen: options.propertiesPanelOpen ?? false,
      propertiesPanelWidth: options.propertiesPanelWidth ?? 280,
    },
    workspaceLayout: { ...DEFAULT_WORKSPACE_LAYOUT },
    projectSettings: {
      defaultPageTemplate: 'ruled',
      unitSystem: 'metric',
    },
  };
}

/**
 * Migrates any stored project record to the latest PROJECT_SCHEMA_VERSION.
 */
export function migrateProjectRecord(raw: unknown): ProjectRecord {
  if (!raw || typeof raw !== 'object') {
    return createProjectRecord();
  }

  const input = raw as Record<string, unknown>;
  const version = typeof input.schemaVersion === 'number' ? input.schemaVersion : 0;
  const now = new Date().toISOString();

  const layoutRaw =
    input.layout && typeof input.layout === 'object'
      ? (input.layout as Record<string, unknown>)
      : {};
  const settingsRaw =
    input.projectSettings && typeof input.projectSettings === 'object'
      ? (input.projectSettings as Record<string, unknown>)
      : {};

  let canvasPages: ProjectCanvasPage[] = Array.isArray(input.canvasPages)
    ? input.canvasPages.map((p, idx) => migrateCanvasPage(p, idx, now))
    : [];

  const activeCount = canvasPages.filter((p) => p.deletedAt === null).length;
  if (activeCount === 0) {
    canvasPages = [
      ...canvasPages,
      createDefaultCanvasPage('Page 1', canvasPages.length, 'ruled', now),
    ];
  }

  const activePages = canvasPages
    .filter((p) => p.deletedAt === null)
    .sort((a, b) => a.order - b.order);

  const requestedActiveId =
    typeof input.activeCanvasPageId === 'string' ? input.activeCanvasPageId : null;
  const activeCanvasPageId = activePages.some((p) => p.id === requestedActiveId)
    ? requestedActiveId
    : (activePages[0]?.id ?? null);

  let graphPages: ProjectCanvasPage[] = Array.isArray(input.graphPages)
    ? input.graphPages.map((p, idx) => {
        const migrated = migrateCanvasPage(p, idx, now);
        if (!migrated.graphConfig) {
          migrated.graphConfig = createDefaultGraphConfig();
        }
        return migrated;
      })
    : [];
  const activeGraphCount = graphPages.filter((p) => p.deletedAt === null).length;
  if (activeGraphCount === 0) {
    graphPages = [...graphPages, createDefaultGraphPage('Graph 1', graphPages.length, undefined, now)];
  }
  const activeGraphPagesList = graphPages
    .filter((p) => p.deletedAt === null)
    .sort((a, b) => a.order - b.order);
  const requestedGraphId =
    typeof input.activeGraphPageId === 'string' ? input.activeGraphPageId : null;
  const activeGraphPageId = activeGraphPagesList.some((p) => p.id === requestedGraphId)
    ? requestedGraphId
    : (activeGraphPagesList[0]?.id ?? null);

  return {
    schemaVersion: Math.max(version, PROJECT_SCHEMA_VERSION),
    id: typeof input.id === 'string' && input.id.length > 0 ? input.id : generateId('proj'),
    title: sanitiseProjectTitle(
      typeof input.title === 'string' ? input.title : DEFAULT_PROJECT_TITLE,
    ),
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : now,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : now,
    lastOpenedAt: typeof input.lastOpenedAt === 'string' ? input.lastOpenedAt : null,
    deletedAt: typeof input.deletedAt === 'string' ? input.deletedAt : null,
    activeCanvasPageId,
    canvasPages,
    activeGraphPageId,
    graphPages,
    datasets: Array.isArray(input.datasets)
      ? input.datasets
          .map((d, idx) => sanitiseDataset(d, idx, now))
          .filter((d): d is ProjectDataset => d !== null)
      : [],
    referenceFiles: Array.isArray(input.referenceFiles)
      ? input.referenceFiles
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
          .map((r, idx) => ({
            id: typeof r.id === 'string' && r.id ? r.id : `ref-${idx}`,
            name: typeof r.name === 'string' && r.name ? r.name : 'Document.pdf',
            mimeType: typeof r.mimeType === 'string' && r.mimeType ? r.mimeType : 'application/pdf',
            size: typeof r.size === 'number' && Number.isFinite(r.size) ? Math.max(0, r.size) : 0,
            addedAt: typeof r.addedAt === 'string' ? r.addedAt : now,
            mediaKind:
              r.mediaKind === 'pdf' ||
              r.mediaKind === 'image' ||
              r.mediaKind === 'audio' ||
              r.mediaKind === 'video'
                ? (r.mediaKind as ReferenceMediaKind)
                : undefined,
            naturalWidth:
              typeof r.naturalWidth === 'number' && Number.isFinite(r.naturalWidth) && r.naturalWidth > 0
                ? Math.round(r.naturalWidth)
                : undefined,
            naturalHeight:
              typeof r.naturalHeight === 'number' && Number.isFinite(r.naturalHeight) && r.naturalHeight > 0
                ? Math.round(r.naturalHeight)
                : undefined,
            flipH: typeof r.flipH === 'boolean' ? r.flipH : undefined,
            flipV: typeof r.flipV === 'boolean' ? r.flipV : undefined,
            mediaAnnotations: r.mediaAnnotations
              ? sanitiseMediaAnnotations(r.mediaAnnotations)
              : undefined,
            pageCount:
              typeof r.pageCount === 'number' && Number.isInteger(r.pageCount) && r.pageCount > 0
                ? r.pageCount
                : undefined,
            lastPage:
              typeof r.lastPage === 'number' && Number.isInteger(r.lastPage) && r.lastPage >= 1
                ? r.lastPage
                : undefined,
            rotation:
              typeof r.rotation === 'number' ? normalisePdfRotation(r.rotation) : undefined,
            annotations: r.annotations ? sanitisePdfAnnotationStore(r.annotations) : undefined,
          }))
      : [],
    activeReferenceFileId:
      typeof input.activeReferenceFileId === 'string' ? input.activeReferenceFileId : null,
    layout: {
      activeRoute:
        typeof layoutRaw.activeRoute === 'string'
          ? (layoutRaw.activeRoute as RouteId)
          : 'home',
      sidebarMode:
        layoutRaw.sidebarMode === 'icons' || layoutRaw.sidebarMode === 'hidden'
          ? layoutRaw.sidebarMode
          : 'full',
      propertiesPanelOpen:
        typeof layoutRaw.propertiesPanelOpen === 'boolean'
          ? layoutRaw.propertiesPanelOpen
          : false,
      propertiesPanelWidth:
        typeof layoutRaw.propertiesPanelWidth === 'number' &&
        Number.isFinite(layoutRaw.propertiesPanelWidth)
          ? Math.max(220, Math.min(480, Math.round(layoutRaw.propertiesPanelWidth)))
          : 280,
    },
    workspaceLayout: sanitiseWorkspaceSplitLayout(input.workspaceLayout),
    projectSettings: {
      defaultPageTemplate: normaliseTemplate(settingsRaw.defaultPageTemplate),
      unitSystem: settingsRaw.unitSystem === 'imperial' ? 'imperial' : 'metric',
      author: typeof settingsRaw.author === 'string' ? settingsRaw.author.slice(0, 120) : undefined,
      subject: typeof settingsRaw.subject === 'string' ? settingsRaw.subject.slice(0, 120) : undefined,
      description:
        typeof settingsRaw.description === 'string'
          ? settingsRaw.description.slice(0, 1000)
          : undefined,
    },
  };
}

export function shouldCreateSnapshot(
  existing: ProjectSnapshot[],
  force: boolean,
  nowMs: number,
): boolean {
  if (force || existing.length === 0) {
    return true;
  }
  const latest = existing.reduce((newest, item) =>
    Date.parse(item.createdAt) > Date.parse(newest.createdAt) ? item : newest,
  );
  const latestMs = Date.parse(latest.createdAt);
  if (!Number.isFinite(latestMs)) {
    return true;
  }
  return nowMs - latestMs >= SNAPSHOT_MIN_INTERVAL_MS;
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) {
    return 'Unknown';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
