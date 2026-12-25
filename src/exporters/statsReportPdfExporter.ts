import { PDFDocument, rgb, type PDFPage } from 'pdf-lib';
import { computeGraphFromDataset } from '../engines/graphs/compute.ts';
import type { GraphType } from '../engines/graphs/types.ts';
import { analyseDataset } from '../engines/statistics/engine.ts';
import { formatStatNumber } from '../engines/statistics/format.ts';
import { analyseGroupedDataset } from '../engines/statistics/grouped.ts';
import type { WorkedStatistic } from '../engines/statistics/types.ts';
import type { ProjectDataset } from '../types/index.ts';
import {
  drawWrappedPdfText,
  embedMathFonts,
  getPaperSizePt,
  mmToPt,
  type EmbeddedPdfFonts,
  type ExportPaperOrientation,
  type ExportPaperPreset,
  type PdfFontBytes,
} from './pdfFonts.ts';

export interface StatsReportOptions {
  pageSize: ExportPaperPreset;
  orientation: ExportPaperOrientation;
  includeRawData: boolean;
  includeFrequencyTable: boolean;
  includeWorking: boolean;
  includeGraph: boolean;
  graphType?: GraphType;
  projectTitle?: string;
  appName?: string;
}

export const DEFAULT_STATS_REPORT_OPTIONS: StatsReportOptions = {
  pageSize: 'A4',
  orientation: 'portrait',
  includeRawData: true,
  includeFrequencyTable: true,
  includeWorking: true,
  includeGraph: true,
};

function formatWorkedValue(stat: WorkedStatistic, dp: number): string {
  if (stat.status === 'no-mode') return 'No mode';
  if (stat.status === 'undefined') return `Undefined (${stat.undefinedReason ?? 'insufficient data'})`;
  if (stat.value === null) return '—';
  if (Array.isArray(stat.value)) return stat.value.map((v) => formatStatNumber(v, dp)).join(', ');
  if (typeof stat.value === 'number') return formatStatNumber(stat.value, dp);
  return String(stat.value);
}

/**
 * Generates a full Statistics Report PDF with embedded DejaVu Sans TTF fonts
 * so Σ, σ, √, ≤, ≥, π, superscripts, ×, ÷, −, ±, ≠, ≈ render crisply with no garbled glyphs.
 */
export async function buildStatsReportPdfBytes(
  dataset: ProjectDataset,
  options: StatsReportOptions,
  fontBytes?: PdfFontBytes,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Statistics Report — ${dataset.name}`);
  pdfDoc.setCreator(options.appName || 'MathSpace Studio');
  const fonts: EmbeddedPdfFonts = await embedMathFonts(pdfDoc, fontBytes);
  const [pageW, pageH] = getPaperSizePt(options.pageSize, options.orientation);
  const margin = mmToPt(14);
  const contentW = pageW - margin * 2;
  const dp = dataset.roundingPlaces ?? 3;

  let page: PDFPage = pdfDoc.addPage([pageW, pageH]);
  let cursorY = pageH - margin;

  const ensureSpace = (neededPt: number) => {
    if (cursorY - neededPt < margin) {
      page = pdfDoc.addPage([pageW, pageH]);
      cursorY = pageH - margin;
    }
  };

  // Title banner
  page.drawRectangle({
    x: margin,
    y: cursorY - 52,
    width: contentW,
    height: 52,
    color: rgb(0.12, 0.31, 0.55),
  });
  page.drawText(`Statistics Report: ${dataset.name}`, {
    x: margin + 12,
    y: cursorY - 22,
    size: 14,
    font: fonts.bold,
    color: rgb(1, 1, 1),
  });
  const metaLine = `${options.projectTitle ? `${options.projectTitle}  |  ` : ''}Mode: ${dataset.mode}  |  Display rounding: ${dp} d.p.  |  Generated: ${new Date().toLocaleDateString('en-GB')}`;
  page.drawText(metaLine, {
    x: margin + 12,
    y: cursorY - 40,
    size: 8.5,
    font: fonts.regular,
    color: rgb(0.9, 0.94, 1),
  });
  cursorY -= 68;

  // Symbol key confirming embedded Unicode maths fonts
  const addSectionHeading = (title: string) => {
    ensureSpace(28);
    page.drawText(title, {
      x: margin,
      y: cursorY - 12,
      size: 11.5,
      font: fonts.bold,
      color: rgb(0.12, 0.31, 0.55),
    });
    page.drawLine({
      start: { x: margin, y: cursorY - 16 },
      end: { x: margin + contentW, y: cursorY - 16 },
      thickness: 0.7,
      color: rgb(0.75, 0.8, 0.86),
    });
    cursorY -= 26;
  };

  const renderStatRow = (stat: WorkedStatistic) => {
    const valStr = formatWorkedValue(stat, dp);
    const estHeight = options.includeWorking ? 58 : 18;
    ensureSpace(estHeight);
    page.drawText(`${stat.label}${stat.symbol ? ` (${stat.symbol})` : ''}:`, {
      x: margin,
      y: cursorY - 10,
      size: 9.5,
      font: fonts.bold,
      color: rgb(0.11, 0.14, 0.19),
    });
    page.drawText(valStr, {
      x: margin + 165,
      y: cursorY - 10,
      size: 9.5,
      font: fonts.bold,
      color: rgb(0.12, 0.31, 0.55),
    });
    cursorY -= 15;
    if (options.includeWorking) {
      if (stat.formula) {
        cursorY = drawWrappedPdfText(page, `Formula: ${stat.formula}`, {
          x: margin + 10,
          y: cursorY - 2,
          maxWidth: contentW - 14,
          font: fonts.regular,
          size: 8.2,
          colour: rgb(0.28, 0.33, 0.4),
        });
      }
      if (stat.substituted) {
        cursorY = drawWrappedPdfText(page, `Substituted: ${stat.substituted}`, {
          x: margin + 10,
          y: cursorY,
          maxWidth: contentW - 14,
          font: fonts.regular,
          size: 8.2,
          colour: rgb(0.28, 0.33, 0.4),
        });
      }
      for (const step of stat.steps.slice(0, 3)) {
        ensureSpace(14);
        cursorY = drawWrappedPdfText(page, `• ${step}`, {
          x: margin + 14,
          y: cursorY,
          maxWidth: contentW - 20,
          font: fonts.regular,
          size: 8,
          colour: rgb(0.32, 0.37, 0.44),
        });
      }
      cursorY -= 5;
    }
  };

  if (dataset.mode === 'grouped') {
    const grouped = analyseGroupedDataset(dataset.rows, {
      intervalStyle: dataset.intervalStyle ?? 'inclusive',
      assumedMean: dataset.assumedMean ?? null,
      customPercentile: dataset.customPercentile ?? 90,
      roundingPlaces: dp,
    });

    addSectionHeading(
      `Method: Grouped Data Estimates (${dataset.intervalStyle === 'continuous' ? 'Continuous' : 'Inclusive'} intervals)`,
    );

    if (options.includeFrequencyTable && grouped.classes.length > 0) {
      const headers = ['Interval', 'Boundaries', 'h', 'x', 'f', 'cf <', 'cf >', 'f × x', 'Density'];
      const colWidths = [74, 84, 34, 42, 34, 38, 38, 52, 54];
      const drawHeader = () => {
        ensureSpace(22);
        let cx = margin;
        page.drawRectangle({
          x: margin,
          y: cursorY - 16,
          width: contentW,
          height: 16,
          color: rgb(0.92, 0.94, 0.97),
        });
        headers.forEach((h, i) => {
          page.drawText(h, { x: cx + 3, y: cursorY - 11.5, size: 7.5, font: fonts.bold });
          cx += colWidths[i] ?? 48;
        });
        cursorY -= 18;
      };
      drawHeader();
      for (const cls of grouped.classes) {
        if (cursorY < margin + 18) {
          page = pdfDoc.addPage([pageW, pageH]);
          cursorY = pageH - margin;
          drawHeader();
        }
        const cells = [
          cls.label,
          cls.lowerBoundary !== null && cls.upperBoundary !== null
            ? `${formatStatNumber(cls.lowerBoundary, dp)}–${formatStatNumber(cls.upperBoundary, dp)}`
            : '—',
          cls.width !== null ? formatStatNumber(cls.width, dp) : '—',
          cls.classMark !== null ? formatStatNumber(cls.classMark, dp) : '—',
          String(cls.frequency),
          String(cls.cfLessThan),
          String(cls.cfGreaterThan),
          cls.fx !== null ? formatStatNumber(cls.fx, dp) : '—',
          cls.frequencyDensity !== null ? formatStatNumber(cls.frequencyDensity, dp) : '—',
        ];
        let cx = margin;
        cells.forEach((val, i) => {
          page.drawText(val, { x: cx + 3, y: cursorY - 10, size: 7.5, font: fonts.regular });
          cx += colWidths[i] ?? 48;
        });
        cursorY -= 13;
      }
      cursorY -= 10;
    }

    addSectionHeading('Summary Statistics & Estimates');
    renderStatRow(grouped.meanDirect);
    renderStatRow(grouped.meanAssumed);
    renderStatRow(grouped.median);
    renderStatRow(grouped.mode);
    renderStatRow(grouped.q1);
    renderStatRow(grouped.q3);
    renderStatRow(grouped.iqr);
    renderStatRow(grouped.customPercentile);
  } else {
    const analysis = analyseDataset(dataset.mode, dataset.rows, {
      quartileMethod: dataset.quartileMethod ?? 'linear-n-plus-1',
      customPercentile: dataset.customPercentile ?? 90,
      roundingPlaces: dp,
    });

    if (analysis.numeric) {
      addSectionHeading(`Method: ${analysis.numeric.quartileMethodLabel}`);
      if (options.includeFrequencyTable && analysis.numeric.frequencies.length > 0) {
        ensureSpace(22);
        page.drawText('Value          Frequency', {
          x: margin,
          y: cursorY - 10,
          size: 8.5,
          font: fonts.bold,
        });
        cursorY -= 15;
        for (const entry of analysis.numeric.frequencies.slice(0, 120)) {
          ensureSpace(14);
          page.drawText(`${formatStatNumber(entry.value, dp)}`, {
            x: margin,
            y: cursorY - 9,
            size: 8.2,
            font: fonts.regular,
          });
          page.drawText(`${entry.frequency}`, {
            x: margin + 90,
            y: cursorY - 9,
            size: 8.2,
            font: fonts.regular,
          });
          cursorY -= 12;
        }
        cursorY -= 8;
      }

      addSectionHeading('Summary Statistics');
      renderStatRow(analysis.numeric.mean);
      renderStatRow(analysis.numeric.median);
      renderStatRow(analysis.numeric.mode);
      renderStatRow(analysis.numeric.range);
      renderStatRow(analysis.numeric.q1);
      renderStatRow(analysis.numeric.q3);
      renderStatRow(analysis.numeric.iqr);
      renderStatRow(analysis.numeric.customPercentile);

      if (analysis.numeric.deciles.length > 0) {
        addSectionHeading('Deciles (D1 to D9)');
        const decileStr = analysis.numeric.deciles
          .map((d) => `${d.label} = ${formatWorkedValue(d.stat, dp)}`)
          .join('   |   ');
        cursorY = drawWrappedPdfText(page, decileStr, {
          x: margin,
          y: cursorY - 4,
          maxWidth: contentW,
          font: fonts.regular,
          size: 8.8,
        });
        cursorY -= 10;
      }
    } else if (analysis.category) {
      addSectionHeading('Category Frequency Table');
      for (const entry of analysis.category.entries) {
        ensureSpace(14);
        page.drawText(
          `${entry.category}   —   f = ${entry.frequency}   (${entry.percentage.toFixed(1)}%)`,
          { x: margin, y: cursorY - 9, size: 8.5, font: fonts.regular },
        );
        cursorY -= 13;
      }
      cursorY -= 8;
      renderStatRow(analysis.category.mode);
    } else if (analysis.paired) {
      addSectionHeading('Paired Regression & Correlation (Calculated)');
      renderStatRow(analysis.paired.equation);
      renderStatRow(analysis.paired.pearsonR);
      renderStatRow(analysis.paired.rSquared);
      renderStatRow(analysis.paired.slope);
      renderStatRow(analysis.paired.intercept);
    }
  }

  // Raw data section
  if (options.includeRawData && dataset.rows.length > 0) {
    addSectionHeading('Raw Data Table');
    const headerLine = dataset.columns.join('   |   ');
    cursorY = drawWrappedPdfText(page, headerLine, {
      x: margin,
      y: cursorY - 2,
      maxWidth: contentW,
      font: fonts.bold,
      size: 8.2,
    });
    for (const row of dataset.rows.slice(0, 80)) {
      ensureSpace(13);
      const rowText = row.map((c) => (c === null || c === undefined ? '' : String(c))).join('   |   ');
      cursorY = drawWrappedPdfText(page, rowText, {
        x: margin,
        y: cursorY,
        maxWidth: contentW,
        font: fonts.regular,
        size: 8,
      });
    }
    if (dataset.rows.length > 80) {
      cursorY = drawWrappedPdfText(
        page,
        `… (${dataset.rows.length - 80} additional rows omitted from preview table)`,
        { x: margin, y: cursorY, maxWidth: contentW, font: fonts.regular, size: 8 },
      );
    }
    cursorY -= 8;
  }

  // Embedded vector graph
  if (options.includeGraph) {
    const chosenGraphType: GraphType =
      options.graphType ??
      (dataset.mode === 'grouped'
        ? 'histogram'
        : dataset.mode === 'category-frequency'
          ? 'bar'
          : dataset.mode === 'paired'
            ? 'scatter'
            : 'bar');
    const series = computeGraphFromDataset(dataset, chosenGraphType);
    if (series.ok && (series.bars.length > 0 || series.points.length > 0)) {
      ensureSpace(210);
      addSectionHeading(`Graph: ${series.defaultTitle}`);
      const gLeft = margin + 28;
      const gW = contentW - 44;
      const gH = 148;
      const gBottom = cursorY - gH;
      const xSpan = Math.max(1e-9, series.dataXMax - series.dataXMin);
      const yMin = Math.min(0, series.dataYMin);
      const ySpan = Math.max(1e-9, series.dataYMax - yMin);
      const mx = (x: number) => gLeft + ((x - series.dataXMin) / xSpan) * gW;
      const my = (y: number) => gBottom + ((y - yMin) / ySpan) * gH;

      page.drawRectangle({
        x: gLeft,
        y: gBottom,
        width: gW,
        height: gH,
        borderColor: rgb(0.25, 0.3, 0.38),
        borderWidth: 0.8,
      });
      for (const bar of series.bars) {
        const x1 = mx(bar.x0);
        const x2 = mx(bar.x1);
        const yTop = my(bar.y);
        page.drawRectangle({
          x: x1,
          y: gBottom,
          width: Math.max(1, x2 - x1),
          height: Math.max(1, yTop - gBottom),
          color: rgb(0.12, 0.31, 0.55),
          opacity: 0.78,
          borderColor: rgb(0.1, 0.14, 0.2),
          borderWidth: 0.4,
        });
      }
      if (series.points.length > 0) {
        if (chosenGraphType !== 'scatter') {
          for (let i = 1; i < series.points.length; i += 1) {
            page.drawLine({
              start: { x: mx(series.points[i - 1].x), y: my(series.points[i - 1].y) },
              end: { x: mx(series.points[i].x), y: my(series.points[i].y) },
              thickness: 1.5,
              color: rgb(0.12, 0.31, 0.55),
            });
          }
        }
        for (const pt of series.points) {
          page.drawCircle({
            x: mx(pt.x),
            y: my(pt.y),
            size: 2.5,
            color: rgb(0.12, 0.31, 0.55),
          });
        }
      }
      cursorY = gBottom - 18;
    }
  }

  return pdfDoc.save();
}
