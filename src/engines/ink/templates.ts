import type {
  CustomTemplateConfig,
  PageOrientation,
  PageSizePreset,
  PageTemplate,
  ProjectCanvasPage,
  ThemePalette,
} from '../../types/index.ts';

export interface TemplateMeta {
  id: PageTemplate;
  label: string;
  description: string;
  group: 'writing' | 'grids' | 'maths' | 'custom';
}

export const TEMPLATE_META_LIST: readonly TemplateMeta[] = [
  { id: 'blank', label: 'Blank', description: 'Clean unmarked page.', group: 'writing' },
  { id: 'ruled', label: 'Ruled', description: 'Standard lined page with margin rule.', group: 'writing' },
  { id: 'wide-ruled', label: 'Wide ruled', description: 'Generous line spacing for neat notes.', group: 'writing' },
  { id: 'narrow-ruled', label: 'Narrow ruled', description: 'Tight spacing for dense working.', group: 'writing' },
  { id: 'square-grid', label: 'Square grid', description: 'Even squares for algebra and diagrams.', group: 'grids' },
  { id: 'small-graph', label: 'Small graph paper', description: 'Fine grid with stronger 5-unit lines.', group: 'grids' },
  { id: 'large-graph', label: 'Large graph paper', description: 'Bold grid for classroom demonstrations.', group: 'grids' },
  { id: 'dotted', label: 'Dotted', description: 'Light dot matrix for flexible layouts.', group: 'grids' },
  { id: 'isometric', label: 'Isometric', description: '60° triangular grid for 3D sketching.', group: 'grids' },
  { id: 'coordinate-plane', label: 'Coordinate plane', description: 'Four-quadrant labelled x/y axes with grid.', group: 'maths' },
  { id: 'maths-working', label: 'Mathematics working', description: 'Header line, ruled space, and working column.', group: 'maths' },
  { id: 'stats-graph', label: 'Statistics graph paper', description: 'Major/minor graph paper with axis margins.', group: 'maths' },
  { id: 'custom', label: 'Custom', description: 'Choose spacing, pattern, and colours.', group: 'custom' },
] as const;

export const DEFAULT_CUSTOM_TEMPLATE: CustomTemplateConfig = {
  pattern: 'grid',
  spacing: 32,
  backgroundColour: '#FFFFFF',
  lineColour: '#9CC5BF',
  accentColour: '#B93A30',
};

export interface PageSizeDimensions {
  width: number;
  height: number;
  label: string;
}

export const PAGE_SIZE_PRESETS: Record<Exclude<PageSizePreset, 'custom'>, PageSizeDimensions> = {
  A4: { width: 794, height: 1123, label: 'A4 (210 × 297 mm)' },
  A3: { width: 1123, height: 1587, label: 'A3 (297 × 420 mm)' },
  '16:9': { width: 1280, height: 720, label: '16:9 Widescreen' },
};

export function computePageDimensions(
  preset: PageSizePreset,
  orientation: PageOrientation,
  customWidth?: number,
  customHeight?: number,
): { width: number; height: number } {
  if (preset === 'custom') {
    const w = Math.max(200, Math.min(4000, Math.round(customWidth ?? 794)));
    const h = Math.max(200, Math.min(4000, Math.round(customHeight ?? 1123)));
    return { width: w, height: h };
  }
  const base = PAGE_SIZE_PRESETS[preset];
  const shortSide = Math.min(base.width, base.height);
  const longSide = Math.max(base.width, base.height);
  return orientation === 'landscape'
    ? { width: longSide, height: shortSide }
    : { width: shortSide, height: longSide };
}

export function getTemplateLabel(id: PageTemplate): string {
  return TEMPLATE_META_LIST.find((t) => t.id === id)?.label ?? 'Ruled';
}

export interface OutOfBoundsSummary {
  strokeCount: number;
  shapeCount: number;
  objectCount: number;
  total: number;
}

/**
 * Checks whether any content extends beyond a target page width/height so
 * resizing page dimensions never deletes work and warns the user clearly.
 */
export function findOutOfBoundsContent(
  page: Pick<ProjectCanvasPage, 'strokes' | 'shapes' | 'objects'>,
  targetWidth: number,
  targetHeight: number,
): OutOfBoundsSummary {
  let strokeCount = 0;
  for (const s of page.strokes) {
    if (s.points.some((p) => p.x < 0 || p.y < 0 || p.x > targetWidth || p.y > targetHeight)) {
      strokeCount += 1;
    }
  }

  let shapeCount = 0;
  for (const sh of page.shapes ?? []) {
    const minX = Math.min(sh.x, sh.x + sh.width);
    const maxX = Math.max(sh.x, sh.x + sh.width);
    const minY = Math.min(sh.y, sh.y + sh.height);
    const maxY = Math.max(sh.y, sh.y + sh.height);
    if (minX < 0 || minY < 0 || maxX > targetWidth || maxY > targetHeight) {
      shapeCount += 1;
    }
  }

  let objectCount = 0;
  for (const obj of page.objects ?? []) {
    if (
      obj.x < 0 ||
      obj.y < 0 ||
      obj.x + obj.width > targetWidth ||
      obj.y + obj.height > targetHeight
    ) {
      objectCount += 1;
    }
  }

  return {
    strokeCount,
    shapeCount,
    objectCount,
    total: strokeCount + shapeCount + objectCount,
  };
}

function drawRuledLines(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  step: number,
  lineColour: string,
  accentColour: string,
  marginX: number,
  topStart = 72,
): void {
  ctx.strokeStyle = lineColour;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = topStart; y < height - 28; y += step) {
    ctx.moveTo(24, y);
    ctx.lineTo(width - 24, y);
  }
  ctx.stroke();

  if (marginX > 0) {
    ctx.strokeStyle = accentColour;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.moveTo(marginX, 0);
    ctx.lineTo(marginX, height);
    ctx.stroke();
  }
}

function drawSquareGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  minorStep: number,
  majorEvery: number,
  lineColour: string,
  marginLeft = 0,
  marginBottom = 0,
): void {
  const right = width;
  const bottom = height - marginBottom;

  ctx.strokeStyle = lineColour;
  ctx.lineWidth = 0.8;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  for (let x = marginLeft; x <= right; x += minorStep) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, bottom);
  }
  for (let y = 0; y <= bottom; y += minorStep) {
    ctx.moveTo(marginLeft, y);
    ctx.lineTo(right, y);
  }
  ctx.stroke();

  if (majorEvery > 1) {
    const majorStep = minorStep * majorEvery;
    ctx.lineWidth = 1.25;
    ctx.globalAlpha = 0.62;
    ctx.beginPath();
    for (let x = marginLeft; x <= right; x += majorStep) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, bottom);
    }
    for (let y = 0; y <= bottom; y += majorStep) {
      ctx.moveTo(marginLeft, y);
      ctx.lineTo(right, y);
    }
    ctx.stroke();
  }
}

function drawIsometricGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spacing: number,
  lineColour: string,
): void {
  const s = Math.max(16, spacing);
  const dx = s * Math.cos(Math.PI / 6); // sqrt(3)/2 * s
  const dy = s * Math.sin(Math.PI / 6); // 0.5 * s
  const slope = dy / dx;

  ctx.strokeStyle = lineColour;
  ctx.lineWidth = 0.9;
  ctx.globalAlpha = 0.48;
  ctx.beginPath();

  // Vertical lines
  for (let x = 0; x <= width + dx; x += dx) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }

  // +30 deg diagonals
  const maxSpan = height + width * slope;
  for (let y0 = -width * slope; y0 <= maxSpan; y0 += s) {
    ctx.moveTo(0, y0);
    ctx.lineTo(width, y0 + width * slope);
  }

  // -30 deg diagonals
  for (let y0 = 0; y0 <= maxSpan + width * slope; y0 += s) {
    ctx.moveTo(0, y0);
    ctx.lineTo(width, y0 - width * slope);
  }

  ctx.stroke();
}

/**
 * Draws the dedicated page background + template layer.
 * Because this sits on its own layer beneath ink/shapes/objects, erasing can
 * never remove or damage any template lines.
 */
export function drawTemplateLayer(
  ctx: CanvasRenderingContext2D,
  page: Pick<ProjectCanvasPage, 'width' | 'height' | 'template' | 'customTemplate'>,
  palette: Pick<ThemePalette, 'page' | 'grid' | 'strongBorder' | 'accent' | 'text'>,
): void {
  const { width, height, template } = page;
  const custom = page.customTemplate ?? DEFAULT_CUSTOM_TEMPLATE;
  const bg = template === 'custom' ? custom.backgroundColour : palette.page;
  const lineColour = template === 'custom' ? custom.lineColour : palette.grid;
  const accentColour = template === 'custom' ? custom.accentColour : palette.accent;

  // Always paint opaque page background first.
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();

  switch (template) {
    case 'blank':
      break;

    case 'ruled':
      drawRuledLines(ctx, width, height, 36, lineColour, accentColour, 84, 72);
      break;

    case 'wide-ruled':
      drawRuledLines(ctx, width, height, 48, lineColour, accentColour, 88, 84);
      break;

    case 'narrow-ruled':
      drawRuledLines(ctx, width, height, 26, lineColour, accentColour, 76, 60);
      break;

    case 'square-grid':
      drawSquareGrid(ctx, width, height, 32, 0, lineColour);
      break;

    case 'small-graph':
      drawSquareGrid(ctx, width, height, 12, 5, lineColour);
      break;

    case 'large-graph':
      drawSquareGrid(ctx, width, height, 24, 4, lineColour);
      break;

    case 'dotted': {
      const step = 28;
      ctx.fillStyle = lineColour;
      ctx.globalAlpha = 0.72;
      for (let y = step; y < height; y += step) {
        for (let x = step; x < width; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'isometric':
      drawIsometricGrid(ctx, width, height, 30, lineColour);
      break;

    case 'coordinate-plane': {
      const step = 32;
      const cx = Math.round(width / 2 / step) * step;
      const cy = Math.round(height / 2 / step) * step;

      drawSquareGrid(ctx, width, height, step, 0, lineColour);

      // Axes
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = palette.text;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(20, cy);
      ctx.lineTo(width - 20, cy);
      ctx.moveTo(cx, height - 20);
      ctx.lineTo(cx, 20);
      ctx.stroke();

      // Axis arrowheads
      ctx.beginPath();
      ctx.moveTo(width - 20, cy);
      ctx.lineTo(width - 32, cy - 6);
      ctx.moveTo(width - 20, cy);
      ctx.lineTo(width - 32, cy + 6);
      ctx.moveTo(cx, 20);
      ctx.lineTo(cx - 6, 32);
      ctx.moveTo(cx, 20);
      ctx.lineTo(cx + 6, 32);
      ctx.stroke();

      // Numeric labels
      ctx.fillStyle = palette.text;
      ctx.font = '11px "Atkinson Hyperlegible", sans-serif';
      ctx.globalAlpha = 0.75;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let x = cx + step, n = 1; x < width - 38; x += step, n += 1) {
        if (n % 2 === 0 || width >= 900) ctx.fillText(String(n), x, cy + 6);
      }
      for (let x = cx - step, n = -1; x > 38; x -= step, n -= 1) {
        if (n % 2 === 0 || width >= 900) ctx.fillText(String(n), x, cy + 6);
      }
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let y = cy - step, n = 1; y > 38; y -= step, n += 1) {
        if (n % 2 === 0 || height >= 900) ctx.fillText(String(n), cx - 7, y);
      }
      for (let y = cy + step, n = -1; y < height - 38; y += step, n -= 1) {
        if (n % 2 === 0 || height >= 900) ctx.fillText(String(n), cx - 7, y);
      }
      ctx.font = 'italic bold 15px "Atkinson Hyperlegible", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('x', width - 16, cy - 14);
      ctx.fillText('y', cx + 10, 20);
      break;
    }

    case 'maths-working': {
      // Header bar rule
      ctx.strokeStyle = palette.text;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(28, 76);
      ctx.lineTo(width - 28, 76);
      ctx.stroke();

      ctx.fillStyle = palette.text;
      ctx.globalAlpha = 0.4;
      ctx.font = '12px "Atkinson Hyperlegible", sans-serif';
      ctx.fillText('Topic / Title:', 32, 40);
      ctx.fillText('Date:', width - 180, 40);

      // Left margin & right working column divider
      const splitX = Math.round(width * 0.68);
      drawRuledLines(ctx, width, height, 34, lineColour, accentColour, 72, 110);

      ctx.strokeStyle = accentColour;
      ctx.globalAlpha = 0.35;
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(splitX, 76);
      ctx.lineTo(splitX, height - 20);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = accentColour;
      ctx.globalAlpha = 0.5;
      ctx.font = 'bold 11px "Atkinson Hyperlegible", sans-serif';
      ctx.fillText('Working / Notes', splitX + 12, 98);
      break;
    }

    case 'stats-graph': {
      const marginLeft = 64;
      const marginBottom = 60;
      drawSquareGrid(ctx, width, height, 10, 5, lineColour, marginLeft, marginBottom);

      // Stronger axis border frame for statistics plots
      ctx.strokeStyle = palette.text;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(marginLeft, 16);
      ctx.lineTo(marginLeft, height - marginBottom);
      ctx.lineTo(width - 16, height - marginBottom);
      ctx.stroke();

      ctx.fillStyle = palette.text;
      ctx.globalAlpha = 0.42;
      ctx.font = '11px "Atkinson Hyperlegible", sans-serif';
      ctx.fillText('Axis / Label', width / 2, height - 24);
      break;
    }

    case 'custom': {
      const spacing = Math.max(12, Math.min(120, custom.spacing));
      if (custom.pattern === 'ruled') {
        drawRuledLines(ctx, width, height, spacing, lineColour, accentColour, 76, 64);
      } else if (custom.pattern === 'grid') {
        drawSquareGrid(ctx, width, height, spacing, 5, lineColour);
      } else if (custom.pattern === 'dotted') {
        ctx.fillStyle = lineColour;
        ctx.globalAlpha = 0.72;
        for (let y = spacing; y < height; y += spacing) {
          for (let x = spacing; x < width; x += spacing) {
            ctx.beginPath();
            ctx.arc(x, y, Math.max(1.2, spacing * 0.045), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (custom.pattern === 'isometric') {
        drawIsometricGrid(ctx, width, height, spacing, lineColour);
      }
      break;
    }
  }

  ctx.restore();

  // Crisp page border
  ctx.strokeStyle = palette.strongBorder;
  ctx.lineWidth = 1.25;
  ctx.strokeRect(0, 0, width, height);
}
