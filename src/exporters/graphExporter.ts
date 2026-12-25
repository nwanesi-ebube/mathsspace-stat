import { PDFDocument, rgb } from 'pdf-lib';
import {
  buildAxisTicks,
  computeGraphFromDataset,
  computeGraphFromManualItems,
  resolveEffectiveAxisScale,
  snapshotToDataset,
} from '../engines/graphs/compute.ts';
import { computeOverlaySummary } from '../engines/graphs/overlays.ts';
import type { ComputedGraphSeries, GraphPageConfig } from '../engines/graphs/types.ts';
import type { ProjectCanvasPage, ProjectDataset } from '../types/index.ts';
import {
  CM_TO_PT,
  drawWrappedPdfText,
  embedMathFonts,
  getPaperSizePt,
  hexToRgb,
  mmToPt,
  type ExportPaperOrientation,
  type ExportPaperPreset,
  type PdfFontBytes,
} from './pdfFonts.ts';

export interface GraphExportOptions {
  pageSize: ExportPaperPreset;
  orientation: ExportPaperOrientation;
  marginMm: number;
  includeBackground: boolean;
  includeGrid: boolean;
  includeAnnotations: boolean;
  includeStats: boolean;
  /** When true, major grid squares are drawn at exact 1 cm = 28.3464567 pt when printed at 100%. */
  exactCentimetreGrid: boolean;
  appName?: string;
}

export const DEFAULT_GRAPH_EXPORT_OPTIONS: GraphExportOptions = {
  pageSize: 'A4',
  orientation: 'landscape',
  marginMm: 14,
  includeBackground: true,
  includeGrid: true,
  includeAnnotations: true,
  includeStats: true,
  exactCentimetreGrid: true,
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveGraphSeries(
  config: GraphPageConfig,
  datasets: ProjectDataset[],
): { series: ComputedGraphSeries; dataset: ProjectDataset | null } {
  const linkedDataset = datasets.find((d) => d.id === config.datasetId) ?? null;
  const effectiveDataset =
    config.linkMode === 'frozen' && config.frozenSnapshot
      ? snapshotToDataset(config.frozenSnapshot, config.datasetId ?? 'frozen')
      : linkedDataset;

  if (config.mode === 'manual') {
    return {
      series: computeGraphFromManualItems(config.manualItems, config.graphType),
      dataset: effectiveDataset,
    };
  }
  if (!effectiveDataset) {
    return {
      series: computeGraphFromManualItems(config.manualItems, config.graphType),
      dataset: null,
    };
  }
  return {
    series: computeGraphFromDataset(effectiveDataset, config.graphType, {
      pictogramUnitsPerSymbol: config.pictogram?.unitsPerSymbol,
    }),
    dataset: effectiveDataset,
  };
}

function formatTick(val: number): string {
  if (!Number.isFinite(val)) return '';
  if (Math.abs(val) < 1e-9) return '0';
  if (Math.abs(val - Math.round(val)) < 1e-7) return String(Math.round(val));
  return Number(val.toPrecision(4)).toString();
}

/**
 * Generates a standalone vector SVG of the graph page with generous padding
 * so titles, axis labels, legends, and annotations are never cut off.
 */
export function buildGraphSvgString(
  page: ProjectCanvasPage,
  datasets: ProjectDataset[],
  options: GraphExportOptions,
): string {
  const config = page.graphConfig;
  if (!config) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><text x="20" y="40" font-family="DejaVu Sans, sans-serif" font-size="16">No graph configured on this page.</text></svg>';
  }

  const { series, dataset } = resolveGraphSeries(config, datasets);
  const w = 1000;
  const h = options.includeStats ? 720 : 620;
  const padLeft = 88;
  const padRight = 56;
  const padTop = 76;
  const padBottom = options.includeStats ? 168 : 84;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;

  const xScale = resolveEffectiveAxisScale(
    config.xScale,
    series.dataXMin,
    series.dataXMax,
    plotW / (96 / 2.54),
    { preferZeroStart: series.isCategoricalX },
  );
  const yScale = resolveEffectiveAxisScale(
    config.yScale,
    Math.min(0, series.dataYMin),
    series.dataYMax,
    plotH / (96 / 2.54),
    { preferZeroStart: true },
  );
  const xSpan = Math.max(1e-9, xScale.end - xScale.start);
  const ySpan = Math.max(1e-9, yScale.end - yScale.start);
  const mapX = (x: number) => padLeft + ((x - xScale.start) / xSpan) * plotW;
  const mapY = (y: number) => padTop + plotH - ((y - yScale.start) / ySpan) * plotH;

  const bgColour = config.style?.backgroundColour || '#FFFFFF';
  const majorGridColour = config.style?.majorGridColour || '#B8D4D0';
  const minorGridColour = config.style?.minorGridColour || '#E3F0EE';
  const axisColour = config.style?.axisColour || '#1B2430';
  const seriesColour = config.colour || '#1F4E8C';
  const title = config.title || series.defaultTitle || page.title;
  const xTitle = config.xAxisTitle || series.defaultXAxisTitle || 'x';
  const yTitle = config.yAxisTitle || series.defaultYAxisTitle || 'y';

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
  );
  parts.push(
    `<style>text{font-family:'DejaVu Sans','Atkinson Hyperlegible',Arial,sans-serif;fill:#1B2430;}</style>`,
  );
  if (options.includeBackground) {
    parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${escapeXml(bgColour)}" />`);
  }

  // Title
  parts.push(
    `<text x="${w / 2}" y="42" text-anchor="middle" font-size="22" font-weight="700">${escapeXml(title)}</text>`,
  );

  // Plot frame & grids
  const xTicks = buildAxisTicks(xScale.start, xScale.end, xScale.interval);
  const yTicks = buildAxisTicks(yScale.start, yScale.end, yScale.interval);
  if (options.includeGrid) {
    const minorDivs = Math.max(2, config.grid.minorDivisions || 5);
    if (config.grid.showMinor) {
      const mxStep = xScale.interval / minorDivs;
      const myStep = yScale.interval / minorDivs;
      for (let v = xScale.start; v <= xScale.end + 1e-6; v += mxStep) {
        const px = mapX(v);
        parts.push(
          `<line x1="${px.toFixed(2)}" y1="${padTop}" x2="${px.toFixed(2)}" y2="${padTop + plotH}" stroke="${escapeXml(minorGridColour)}" stroke-width="0.7" />`,
        );
      }
      for (let v = yScale.start; v <= yScale.end + 1e-6; v += myStep) {
        const py = mapY(v);
        parts.push(
          `<line x1="${padLeft}" y1="${py.toFixed(2)}" x2="${padLeft + plotW}" y2="${py.toFixed(2)}" stroke="${escapeXml(minorGridColour)}" stroke-width="0.7" />`,
        );
      }
    }
    if (config.grid.showMajor) {
      for (const tx of xTicks) {
        const px = mapX(tx);
        parts.push(
          `<line x1="${px.toFixed(2)}" y1="${padTop}" x2="${px.toFixed(2)}" y2="${padTop + plotH}" stroke="${escapeXml(majorGridColour)}" stroke-width="1.1" />`,
        );
      }
      for (const ty of yTicks) {
        const py = mapY(ty);
        parts.push(
          `<line x1="${padLeft}" y1="${py.toFixed(2)}" x2="${padLeft + plotW}" y2="${py.toFixed(2)}" stroke="${escapeXml(majorGridColour)}" stroke-width="1.1" />`,
        );
      }
    }
  }

  // Pie chart special rendering
  if (series.graphType === 'pie' && series.pieSlices && series.pieSlices.length > 0) {
    const cx = padLeft + plotW * 0.42;
    const cy = padTop + plotH * 0.5;
    const radius = Math.min(plotW * 0.34, plotH * 0.42);
    let angleRad = -Math.PI / 2;
    for (const slice of series.pieSlices) {
      const sweep = (slice.angle * Math.PI) / 180;
      const x1 = cx + Math.cos(angleRad) * radius;
      const y1 = cy + Math.sin(angleRad) * radius;
      const x2 = cx + Math.cos(angleRad + sweep) * radius;
      const y2 = cy + Math.sin(angleRad + sweep) * radius;
      const largeArc = slice.angle > 180 ? 1 : 0;
      parts.push(
        `<path d="M ${cx.toFixed(2)} ${cy.toFixed(2)} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${escapeXml(slice.colour)}" stroke="#FFFFFF" stroke-width="1.5" />`,
      );
      angleRad += sweep;
    }
    let ly = padTop + 32;
    for (const slice of series.pieSlices) {
      parts.push(
        `<rect x="${padLeft + plotW * 0.72}" y="${ly - 11}" width="14" height="14" fill="${escapeXml(slice.colour)}" />`,
      );
      parts.push(
        `<text x="${padLeft + plotW * 0.72 + 22}" y="${ly}" font-size="13">${escapeXml(`${slice.label}: ${slice.frequency} (${slice.percentage.toFixed(1)}%, ${slice.angle.toFixed(1)}°)`)}</text>`,
      );
      ly += 24;
    }
  } else {
    // Axes
    parts.push(
      `<rect x="${padLeft}" y="${padTop}" width="${plotW}" height="${plotH}" fill="none" stroke="${escapeXml(axisColour)}" stroke-width="1.4" />`,
    );

    // Bars (bar chart or histogram)
    const zeroY = mapY(Math.max(yScale.start, Math.min(yScale.end, 0)));
    for (const bar of series.bars) {
      const bx1 = mapX(bar.x0);
      const bx2 = mapX(bar.x1);
      const byTop = mapY(bar.y);
      const bw = Math.max(1, bx2 - bx1);
      const bh = Math.max(0, zeroY - byTop);
      parts.push(
        `<rect x="${bx1.toFixed(2)}" y="${byTop.toFixed(2)}" width="${bw.toFixed(2)}" height="${bh.toFixed(2)}" fill="${escapeXml(seriesColour)}" fill-opacity="0.78" stroke="#1B2430" stroke-width="0.9" />`,
      );
    }

    // Points / polylines
    if (series.points.length > 0) {
      if (series.graphType !== 'scatter') {
        const d = series.points
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${mapX(pt.x).toFixed(2)} ${mapY(pt.y).toFixed(2)}`)
          .join(' ');
        parts.push(
          `<path d="${d}" fill="none" stroke="${escapeXml(seriesColour)}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />`,
        );
      }
      for (const pt of series.points) {
        parts.push(
          `<circle cx="${mapX(pt.x).toFixed(2)}" cy="${mapY(pt.y).toFixed(2)}" r="4" fill="${escapeXml(seriesColour)}" stroke="#FFFFFF" stroke-width="1.2" />`,
        );
      }
    }

    // Tick labels
    if (series.isCategoricalX && series.categoryLabels.length > 0) {
      series.bars.forEach((bar, idx) => {
        const label = series.categoryLabels[idx] ?? bar.label;
        const cx = (mapX(bar.x0) + mapX(bar.x1)) / 2;
        parts.push(
          `<text x="${cx.toFixed(2)}" y="${padTop + plotH + 22}" text-anchor="middle" font-size="12">${escapeXml(label)}</text>`,
        );
      });
    } else {
      for (const tx of xTicks) {
        parts.push(
          `<text x="${mapX(tx).toFixed(2)}" y="${padTop + plotH + 22}" text-anchor="middle" font-size="12">${escapeXml(formatTick(tx))}</text>`,
        );
      }
    }
    for (const ty of yTicks) {
      parts.push(
        `<text x="${padLeft - 10}" y="${(mapY(ty) + 4).toFixed(2)}" text-anchor="end" font-size="12">${escapeXml(formatTick(ty))}</text>`,
      );
    }

    // Axis titles
    parts.push(
      `<text x="${padLeft + plotW / 2}" y="${padTop + plotH + 52}" text-anchor="middle" font-size="15" font-weight="600">${escapeXml(xTitle)}</text>`,
    );
    parts.push(
      `<text x="26" y="${padTop + plotH / 2}" text-anchor="middle" font-size="15" font-weight="600" transform="rotate(-90 26 ${padTop + plotH / 2})">${escapeXml(yTitle)}</text>`,
    );
  }

  // Annotations in graph data coordinates
  if (options.includeAnnotations && config.annotationsVisible !== false && config.annotations) {
    for (const ann of config.annotations) {
      if (ann.points.length === 0) continue;
      if (ann.kind === 'text' || ann.kind === 'label' || ann.kind === 'coordinate-marker') {
        const p = ann.points[0];
        const label = ann.text || `(${formatTick(p.x)}, ${formatTick(p.y)})`;
        parts.push(
          `<text x="${mapX(p.x).toFixed(2)}" y="${(mapY(p.y) - 6).toFixed(2)}" font-size="13" font-weight="600" fill="${escapeXml(ann.colour)}">${escapeXml(label)}</text>`,
        );
      } else if (ann.points.length >= 2) {
        const d = ann.points
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${mapX(pt.x).toFixed(2)} ${mapY(pt.y).toFixed(2)}`)
          .join(' ');
        const dash = ann.kind === 'dashed' ? ' stroke-dasharray="6 4"' : '';
        parts.push(
          `<path d="${d}" fill="none" stroke="${escapeXml(ann.colour)}" stroke-width="${ann.thickness}" stroke-opacity="${ann.opacity}"${dash} />`,
        );
      }
    }
  }

  // Stats summary footer
  if (options.includeStats && dataset) {
    const summary = computeOverlaySummary(
      dataset,
      config.graphType,
      config.overlays,
      config.ogiveStyle,
      series,
    );
    const items = summary.descriptors
      .filter((d) => d.enabled && d.valueText)
      .slice(0, 6)
      .map((d) => `${d.label}: ${d.valueText}`);
    const footerLine = items.length > 0 ? items.join('   |   ') : `Dataset: ${dataset.name}`;
    parts.push(
      `<rect x="${padLeft}" y="${h - 76}" width="${plotW}" height="52" rx="4" fill="#F4F6F9" stroke="#C5CDD8" />`,
    );
    parts.push(
      `<text x="${padLeft + 14}" y="${h - 54}" font-size="12" font-weight="700">${escapeXml(`Statistics Summary — ${dataset.name}`)}</text>`,
    );
    parts.push(
      `<text x="${padLeft + 14}" y="${h - 36}" font-size="11.5">${escapeXml(footerLine)}</text>`,
    );
  }

  parts.push('</svg>');
  return parts.join('\n');
}

/**
 * Generates an exact physical-scale Graph PDF via pdf-lib.
 * When `exactCentimetreGrid` is enabled, every 1 cm grid square measures EXACTLY
 * 28.346456692913385 PDF points (1.000 cm) when printed at 100%.
 */
export async function buildGraphPdfBytes(
  page: ProjectCanvasPage,
  datasets: ProjectDataset[],
  options: GraphExportOptions,
  fontBytes?: PdfFontBytes,
): Promise<Uint8Array> {
  const config = page.graphConfig;
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(config?.title || page.title);
  pdfDoc.setCreator(options.appName || 'MathSpace Studio');
  const fonts = await embedMathFonts(pdfDoc, fontBytes);

  const [pageW, pageH] = getPaperSizePt(options.pageSize, options.orientation);
  const pdfPage = pdfDoc.addPage([pageW, pageH]);
  const marginPt = mmToPt(Math.max(8, Math.min(30, options.marginMm)));

  if (!config) {
    pdfPage.drawText('No graph configured on this page.', {
      x: marginPt,
      y: pageH - marginPt - 24,
      size: 14,
      font: fonts.bold,
      color: rgb(0.11, 0.14, 0.19),
    });
    return pdfDoc.save();
  }

  const { series, dataset } = resolveGraphSeries(config, datasets);
  const bgRgb = hexToRgb(config.style?.backgroundColour || '#FFFFFF', rgb(1, 1, 1));
  if (options.includeBackground) {
    pdfPage.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: bgRgb });
  }

  const title = config.title || series.defaultTitle || page.title;
  pdfPage.drawText(title, {
    x: marginPt,
    y: pageH - marginPt - 18,
    size: 15,
    font: fonts.bold,
    color: rgb(0.11, 0.14, 0.19),
  });

  const subtitle = options.exactCentimetreGrid
    ? 'Scale note: Printed at 100%, each major grid square measures exactly 1 cm × 1 cm.'
    : 'Scale note: Fitted to page margins.';
  pdfPage.drawText(subtitle, {
    x: marginPt,
    y: pageH - marginPt - 34,
    size: 8.5,
    font: fonts.regular,
    color: rgb(0.32, 0.37, 0.44),
  });

  const availLeft = marginPt + 44;
  const availRight = pageW - marginPt - 12;
  const statsReservePt = options.includeStats ? 66 : 16;
  const availBottom = marginPt + 38 + statsReservePt;
  const availTop = pageH - marginPt - 54;
  const maxPlotW = Math.max(120, availRight - availLeft);
  const maxPlotH = Math.max(120, availTop - availBottom);

  const cmPt = CM_TO_PT;
  const gridCols = Math.max(1, Math.floor(maxPlotW / cmPt));
  const gridRows = Math.max(1, Math.floor(maxPlotH / cmPt));

  // Snap plot box to exact whole centimetres when exactCentimetreGrid is enabled!
  const plotW = options.exactCentimetreGrid ? gridCols * cmPt : maxPlotW;
  const plotH = options.exactCentimetreGrid ? gridRows * cmPt : maxPlotH;
  const plotLeft = availLeft;
  const plotBottom = availTop - plotH;

  const xScale = resolveEffectiveAxisScale(
    config.xScale,
    series.dataXMin,
    series.dataXMax,
    plotW / cmPt,
    { preferZeroStart: series.isCategoricalX },
  );
  const yScale = resolveEffectiveAxisScale(
    config.yScale,
    Math.min(0, series.dataYMin),
    series.dataYMax,
    plotH / cmPt,
    { preferZeroStart: true },
  );
  const xSpan = Math.max(1e-9, xScale.end - xScale.start);
  const ySpan = Math.max(1e-9, yScale.end - yScale.start);
  const mapX = (x: number) => plotLeft + ((x - xScale.start) / xSpan) * plotW;
  const mapY = (y: number) => plotBottom + ((y - yScale.start) / ySpan) * plotH;

  const majorCol = hexToRgb(config.style?.majorGridColour || '#9CC5BF', rgb(0.61, 0.77, 0.75));
  const minorCol = hexToRgb(config.style?.minorGridColour || '#DCEBE8', rgb(0.86, 0.92, 0.91));
  const axisCol = hexToRgb(config.style?.axisColour || '#1B2430', rgb(0.11, 0.14, 0.19));
  const seriesCol = hexToRgb(config.colour || '#1F4E8C', rgb(0.12, 0.31, 0.55));

  // Draw EXACT 1 cm grid squares (with 2 mm minor subdivisions)
  if (options.includeGrid) {
    if (options.exactCentimetreGrid) {
      const minorPt = cmPt / 5; // 2 mm subdivisions
      for (let i = 0; i <= gridCols * 5; i += 1) {
        const x = plotLeft + i * minorPt;
        const isMajor = i % 5 === 0;
        pdfPage.drawLine({
          start: { x, y: plotBottom },
          end: { x, y: plotBottom + plotH },
          thickness: isMajor ? 0.65 : 0.25,
          color: isMajor ? majorCol : minorCol,
        });
      }
      for (let j = 0; j <= gridRows * 5; j += 1) {
        const y = plotBottom + j * minorPt;
        const isMajor = j % 5 === 0;
        pdfPage.drawLine({
          start: { x: plotLeft, y },
          end: { x: plotLeft + plotW, y },
          thickness: isMajor ? 0.65 : 0.25,
          color: isMajor ? majorCol : minorCol,
        });
      }
    } else {
      const xTicks = buildAxisTicks(xScale.start, xScale.end, xScale.interval);
      const yTicks = buildAxisTicks(yScale.start, yScale.end, yScale.interval);
      for (const tx of xTicks) {
        const px = mapX(tx);
        pdfPage.drawLine({
          start: { x: px, y: plotBottom },
          end: { x: px, y: plotBottom + plotH },
          thickness: 0.6,
          color: majorCol,
        });
      }
      for (const ty of yTicks) {
        const py = mapY(ty);
        pdfPage.drawLine({
          start: { x: plotLeft, y: py },
          end: { x: plotLeft + plotW, y: py },
          thickness: 0.6,
          color: majorCol,
        });
      }
    }
  }

  // Frame border
  pdfPage.drawRectangle({
    x: plotLeft,
    y: plotBottom,
    width: plotW,
    height: plotH,
    borderColor: axisCol,
    borderWidth: 1.0,
  });

  // Bars
  const zeroY = mapY(Math.max(yScale.start, Math.min(yScale.end, 0)));
  for (const bar of series.bars) {
    const bx1 = mapX(bar.x0);
    const bx2 = mapX(bar.x1);
    const byTop = mapY(bar.y);
    pdfPage.drawRectangle({
      x: bx1,
      y: Math.min(zeroY, byTop),
      width: Math.max(0.8, bx2 - bx1),
      height: Math.max(0.5, Math.abs(byTop - zeroY)),
      color: seriesCol,
      opacity: 0.78,
      borderColor: axisCol,
      borderWidth: 0.6,
    });
  }

  // Connected lines & points
  if (series.points.length > 0) {
    if (series.graphType !== 'scatter') {
      for (let i = 1; i < series.points.length; i += 1) {
        const a = series.points[i - 1];
        const b = series.points[i];
        pdfPage.drawLine({
          start: { x: mapX(a.x), y: mapY(a.y) },
          end: { x: mapX(b.x), y: mapY(b.y) },
          thickness: 1.8,
          color: seriesCol,
        });
      }
    }
    for (const pt of series.points) {
      pdfPage.drawCircle({
        x: mapX(pt.x),
        y: mapY(pt.y),
        size: 3,
        color: seriesCol,
        borderColor: rgb(1, 1, 1),
        borderWidth: 0.8,
      });
    }
  }

  // Pie legend fallback if pie chart
  if (series.graphType === 'pie' && series.pieSlices) {
    let ly = plotBottom + plotH - 24;
    for (const slice of series.pieSlices) {
      pdfPage.drawRectangle({
        x: plotLeft + 18,
        y: ly - 3,
        width: 10,
        height: 10,
        color: hexToRgb(slice.colour, seriesCol),
      });
      pdfPage.drawText(
        `${slice.label}: f = ${slice.frequency}  (${slice.percentage.toFixed(1)}%, ${slice.angle.toFixed(1)}°)`,
        { x: plotLeft + 34, y: ly - 1, size: 9.5, font: fonts.regular, color: axisCol },
      );
      ly -= 18;
    }
  }

  // Tick labels
  const xTicks = buildAxisTicks(xScale.start, xScale.end, xScale.interval);
  const yTicks = buildAxisTicks(yScale.start, yScale.end, yScale.interval);
  if (series.isCategoricalX && series.categoryLabels.length > 0) {
    series.bars.forEach((bar, idx) => {
      const label = series.categoryLabels[idx] ?? bar.label;
      const cx = (mapX(bar.x0) + mapX(bar.x1)) / 2;
      const tw = fonts.regular.widthOfTextAtSize(label, 8);
      pdfPage.drawText(label, {
        x: cx - tw / 2,
        y: plotBottom - 12,
        size: 8,
        font: fonts.regular,
        color: axisCol,
      });
    });
  } else {
    for (const tx of xTicks) {
      const label = formatTick(tx);
      const tw = fonts.regular.widthOfTextAtSize(label, 8);
      pdfPage.drawText(label, {
        x: mapX(tx) - tw / 2,
        y: plotBottom - 12,
        size: 8,
        font: fonts.regular,
        color: axisCol,
      });
    }
  }
  for (const ty of yTicks) {
    const label = formatTick(ty);
    const tw = fonts.regular.widthOfTextAtSize(label, 8);
    pdfPage.drawText(label, {
      x: plotLeft - tw - 6,
      y: mapY(ty) - 2.5,
      size: 8,
      font: fonts.regular,
      color: axisCol,
    });
  }

  // Axis titles
  const xTitle = config.xAxisTitle || series.defaultXAxisTitle || 'x';
  const yTitle = config.yAxisTitle || series.defaultYAxisTitle || 'y';
  pdfPage.drawText(xTitle, {
    x: plotLeft + plotW / 2 - fonts.bold.widthOfTextAtSize(xTitle, 10) / 2,
    y: plotBottom - 28,
    size: 10,
    font: fonts.bold,
    color: axisCol,
  });
  pdfPage.drawText(yTitle, {
    x: marginPt,
    y: plotBottom + plotH + 6,
    size: 9.5,
    font: fonts.bold,
    color: axisCol,
  });

  // Annotations
  if (options.includeAnnotations && config.annotationsVisible !== false && config.annotations) {
    for (const ann of config.annotations) {
      if (ann.points.length === 0) continue;
      const col = hexToRgb(ann.colour, axisCol);
      if (ann.kind === 'text' || ann.kind === 'label' || ann.kind === 'coordinate-marker') {
        const pt = ann.points[0];
        const text = ann.text || `(${formatTick(pt.x)}, ${formatTick(pt.y)})`;
        pdfPage.drawText(text, {
          x: mapX(pt.x),
          y: mapY(pt.y) + 4,
          size: 8.5,
          font: fonts.bold,
          color: col,
        });
      } else {
        for (let i = 1; i < ann.points.length; i += 1) {
          const a = ann.points[i - 1];
          const b = ann.points[i];
          pdfPage.drawLine({
            start: { x: mapX(a.x), y: mapY(a.y) },
            end: { x: mapX(b.x), y: mapY(b.y) },
            thickness: Math.max(0.6, ann.thickness * 0.75),
            color: col,
            opacity: ann.opacity,
            dashArray: ann.kind === 'dashed' ? [4, 3] : undefined,
          });
        }
      }
    }
  }

  // Statistics footer
  if (options.includeStats && dataset) {
    const summary = computeOverlaySummary(
      dataset,
      config.graphType,
      config.overlays,
      config.ogiveStyle,
      series,
    );
    const items = summary.descriptors
      .filter((d) => d.enabled && d.valueText)
      .slice(0, 6)
      .map((d) => `${d.label}: ${d.valueText}`);
    const boxY = marginPt;
    pdfPage.drawRectangle({
      x: marginPt,
      y: boxY,
      width: pageW - marginPt * 2,
      height: 50,
      color: rgb(0.96, 0.97, 0.98),
      borderColor: rgb(0.75, 0.8, 0.86),
      borderWidth: 0.7,
    });
    pdfPage.drawText(`Statistics Summary — ${dataset.name}`, {
      x: marginPt + 10,
      y: boxY + 34,
      size: 9,
      font: fonts.bold,
      color: axisCol,
    });
    drawWrappedPdfText(pdfPage, items.join('   |   ') || 'No statistics computed.', {
      x: marginPt + 10,
      y: boxY + 19,
      maxWidth: pageW - marginPt * 2 - 20,
      font: fonts.regular,
      size: 8.5,
      colour: axisCol,
    });
  }

  return pdfDoc.save();
}

/** Rasterises a standalone SVG string to high-resolution PNG bytes in the browser. */
export async function renderSvgToPngBytes(svgString: string, scale = 2): Promise<Uint8Array> {
  const widthMatch = svgString.match(/width="(\d+(?:\.\d+)?)"/);
  const heightMatch = svgString.match(/height="(\d+(?:\.\d+)?)"/);
  const width = widthMatch ? Number(widthMatch[1]) : 1000;
  const height = heightMatch ? Number(heightMatch[1]) : 720;

  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not render graph SVG to PNG.'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG encoding failed.'))),
        'image/png',
      );
    });
    return new Uint8Array(await pngBlob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
