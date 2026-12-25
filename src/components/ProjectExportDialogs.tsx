import {
  Download,
  Eye,
  FileArchive,
  FileText,
  Image,
  LineChart,
  PenTool,
  Printer,
  Sigma,
  Upload,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useProjects } from '../app/ProjectContext.tsx';
import {
  DEFAULT_GRAPH_EXPORT_OPTIONS,
  DEFAULT_STATS_REPORT_OPTIONS,
  DEFAULT_WRITING_EXPORT_OPTIONS,
  buildAnnotatedReferencePdfBytes,
  buildGraphPdfBytes,
  buildGraphSvgString,
  buildStatsReportPdfBytes,
  buildWritingPdfBytes,
  renderSvgToPngBytes,
  type ExportPaperOrientation,
  type ExportPaperPreset,
  type WritingExportScope,
} from '../exporters/index.ts';
import { useSettings } from '../settings/SettingsContext.tsx';
import { sanitiseFilename, saveBytesWithFallback } from '../storage/fileAccess.ts';
import { formatBytes, getStorageAdapter } from '../storage/index.ts';
import { Modal } from './Modal.tsx';

type ExportTab = 'graph' | 'writing' | 'reference' | 'stats' | 'mathspace';

export function ProjectExportDialogs() {
  const {
    settings,
    exportDialogOpen,
    exportDialogTab,
    openExportDialog,
    closeExportDialog,
    recordExportHistory,
    pushToast,
  } = useSettings();
  const { activeProject, saveMathspaceFile, openMathspaceFile } = useProjects();

  const [tab, setTab] = useState<ExportTab>(exportDialogTab);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFilename, setPreviewFilename] = useState<string>('preview.pdf');
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Graph options
  const [graphPageId, setGraphPageId] = useState<string>('');
  const [graphPageSize, setGraphPageSize] = useState<ExportPaperPreset>(DEFAULT_GRAPH_EXPORT_OPTIONS.pageSize);
  const [graphOrient, setGraphOrient] = useState<ExportPaperOrientation>(DEFAULT_GRAPH_EXPORT_OPTIONS.orientation);
  const [graphMargin, setGraphMargin] = useState<number>(DEFAULT_GRAPH_EXPORT_OPTIONS.marginMm);
  const [graphBg, setGraphBg] = useState(true);
  const [graphGrid, setGraphGrid] = useState(true);
  const [graphAnnotations, setGraphAnnotations] = useState(true);
  const [graphStats, setGraphStats] = useState(true);
  const [graphExactCm, setGraphExactCm] = useState(true);

  // Writing options
  const [writingScope, setWritingScope] = useState<WritingExportScope>(DEFAULT_WRITING_EXPORT_OPTIONS.scope);
  const [selectedWritingIds, setSelectedWritingIds] = useState<string[]>([]);
  const [writingSize, setWritingSize] = useState<ExportPaperPreset>(DEFAULT_WRITING_EXPORT_OPTIONS.pageSize);
  const [writingOrient, setWritingOrient] = useState<ExportPaperOrientation>(DEFAULT_WRITING_EXPORT_OPTIONS.orientation);
  const [writingTemplate, setWritingTemplate] = useState(true);

  // Reference options
  const [refFileId, setRefFileId] = useState<string>('');
  const [refIncludeNotes, setRefIncludeNotes] = useState(true);

  // Stats report options
  const [statsDatasetId, setStatsDatasetId] = useState<string>('');
  const [statsSize, setStatsSize] = useState<ExportPaperPreset>(DEFAULT_STATS_REPORT_OPTIONS.pageSize);
  const [statsOrient, setStatsOrient] = useState<ExportPaperOrientation>(DEFAULT_STATS_REPORT_OPTIONS.orientation);
  const [statsRawData, setStatsRawData] = useState(true);
  const [statsFreqTable, setStatsFreqTable] = useState(true);
  const [statsWorking, setStatsWorking] = useState(true);
  const [statsGraph, setStatsGraph] = useState(true);

  useEffect(() => {
    setTab(exportDialogTab);
  }, [exportDialogTab, exportDialogOpen]);

  useEffect(() => {
    if (!activeProject) return;
    const graphs = (activeProject.graphPages ?? []).filter((p) => p.deletedAt === null);
    setGraphPageId(activeProject.activeGraphPageId ?? graphs[0]?.id ?? '');
    const writings = activeProject.canvasPages.filter((p) => p.deletedAt === null);
    setSelectedWritingIds(writings.map((p) => p.id));
    setRefFileId(activeProject.activeReferenceFileId ?? activeProject.referenceFiles[0]?.id ?? '');
    setStatsDatasetId(activeProject.datasets[0]?.id ?? '');
  }, [activeProject, exportDialogOpen]);

  // Clean up preview blob URL safely.
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const closePreview = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setPreviewBytes(null);
  };

  const openPdfPreview = (bytes: Uint8Array, filename: string) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const blob = new Blob(
      [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
      { type: 'application/pdf' },
    );
    setPreviewUrl(URL.createObjectURL(blob));
    setPreviewFilename(filename);
    setPreviewBytes(bytes);
  };

  const handleGraphExport = async (format: 'pdf' | 'svg' | 'png', previewOnly = false) => {
    if (!activeProject) return;
    const graphs = (activeProject.graphPages ?? []).filter((p) => p.deletedAt === null);
    const target = graphs.find((p) => p.id === graphPageId) ?? graphs[0];
    if (!target) {
      setErrorMsg('Add a graph page first before exporting.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const opts = {
        pageSize: graphPageSize,
        orientation: graphOrient,
        marginMm: graphMargin,
        includeBackground: graphBg,
        includeGrid: graphGrid,
        includeAnnotations: graphAnnotations,
        includeStats: graphStats,
        exactCentimetreGrid: graphExactCm,
        appName: settings.appName,
      };
      const base = sanitiseFilename(target.graphConfig?.title || target.title, 'graph');

      if (format === 'pdf') {
        const bytes = await buildGraphPdfBytes(target, activeProject.datasets, opts);
        const filename = `${base}.pdf`;
        if (previewOnly) {
          openPdfPreview(bytes, filename);
        } else {
          const res = await saveBytesWithFallback(bytes, {
            suggestedName: filename,
            mimeType: 'application/pdf',
            description: 'PDF document',
            extensions: ['.pdf'],
          });
          if (res !== 'cancelled') {
            recordExportHistory({ name: filename, type: 'graph-pdf', projectId: activeProject.id, sizeBytes: bytes.byteLength });
            pushToast(`Exported ${filename}.`);
          }
        }
      } else if (format === 'svg') {
        const svg = buildGraphSvgString(target, activeProject.datasets, opts);
        const bytes = new TextEncoder().encode(svg);
        const filename = `${base}.svg`;
        const res = await saveBytesWithFallback(bytes, {
          suggestedName: filename,
          mimeType: 'image/svg+xml',
          description: 'SVG vector image',
          extensions: ['.svg'],
        });
        if (res !== 'cancelled') {
          recordExportHistory({ name: filename, type: 'graph-svg', projectId: activeProject.id, sizeBytes: bytes.byteLength });
          pushToast(`Exported ${filename}.`);
        }
      } else {
        const svg = buildGraphSvgString(target, activeProject.datasets, opts);
        const bytes = await renderSvgToPngBytes(svg, 2);
        const filename = `${base}.png`;
        const res = await saveBytesWithFallback(bytes, {
          suggestedName: filename,
          mimeType: 'image/png',
          description: 'PNG image',
          extensions: ['.png'],
        });
        if (res !== 'cancelled') {
          recordExportHistory({ name: filename, type: 'graph-png', projectId: activeProject.id, sizeBytes: bytes.byteLength });
          pushToast(`Exported ${filename}.`);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Graph export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleWritingExport = async (previewOnly = false) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const adapter = getStorageAdapter();
      const images = await adapter.listProjectImages(activeProject.id);
      const bytes = await buildWritingPdfBytes(
        activeProject.canvasPages,
        activeProject.activeCanvasPageId,
        images,
        {
          scope: writingScope,
          selectedPageIds: selectedWritingIds,
          pageSize: writingSize,
          orientation: writingOrient,
          marginMm: 12,
          includeTemplate: writingTemplate,
          appName: settings.appName,
        },
      );
      const filename = `${sanitiseFilename(activeProject.title, 'writing')}-notes.pdf`;
      if (previewOnly) {
        openPdfPreview(bytes, filename);
      } else {
        const res = await saveBytesWithFallback(bytes, {
          suggestedName: filename,
          mimeType: 'application/pdf',
          description: 'PDF document',
          extensions: ['.pdf'],
        });
        if (res !== 'cancelled') {
          recordExportHistory({ name: filename, type: 'writing-pdf', projectId: activeProject.id, sizeBytes: bytes.byteLength });
          pushToast(`Exported ${filename}.`);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Writing PDF export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReferenceExport = async (previewOnly = false) => {
    if (!activeProject) return;
    const refMeta =
      activeProject.referenceFiles.find((r) => r.id === refFileId) ?? activeProject.referenceFiles[0];
    if (!refMeta) {
      setErrorMsg('Open a PDF in Reference Studio first.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const adapter = getStorageAdapter();
      const stored = await adapter.getPdf(refMeta.id);
      if (!stored) {
        throw new Error('The stored PDF binary could not be found on this device.');
      }
      const bytes = await buildAnnotatedReferencePdfBytes(
        stored.data,
        refMeta.annotations,
        refMeta.name,
        { includeNoteSummaryPages: refIncludeNotes, appName: settings.appName },
      );
      const base = sanitiseFilename(refMeta.name.replace(/\.pdf$/i, ''), 'reference');
      const filename = `${base}-annotated.pdf`;
      if (previewOnly) {
        openPdfPreview(bytes, filename);
      } else {
        const res = await saveBytesWithFallback(bytes, {
          suggestedName: filename,
          mimeType: 'application/pdf',
          description: 'Annotated PDF document',
          extensions: ['.pdf'],
        });
        if (res !== 'cancelled') {
          recordExportHistory({ name: filename, type: 'reference-pdf', projectId: activeProject.id, sizeBytes: bytes.byteLength });
          pushToast(`Exported ${filename} (original kept untouched).`);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reference PDF export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatsExport = async (previewOnly = false) => {
    if (!activeProject) return;
    const dataset =
      activeProject.datasets.find((d) => d.id === statsDatasetId) ?? activeProject.datasets[0];
    if (!dataset) {
      setErrorMsg('Create a dataset in Data Studio first.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const bytes = await buildStatsReportPdfBytes(dataset, {
        pageSize: statsSize,
        orientation: statsOrient,
        includeRawData: statsRawData,
        includeFrequencyTable: statsFreqTable,
        includeWorking: statsWorking,
        includeGraph: statsGraph,
        projectTitle: activeProject.title,
        appName: settings.appName,
      });
      const filename = `${sanitiseFilename(dataset.name, 'statistics')}-report.pdf`;
      if (previewOnly) {
        openPdfPreview(bytes, filename);
      } else {
        const res = await saveBytesWithFallback(bytes, {
          suggestedName: filename,
          mimeType: 'application/pdf',
          description: 'Statistics Report PDF',
          extensions: ['.pdf'],
        });
        if (res !== 'cancelled') {
          recordExportHistory({ name: filename, type: 'stats-pdf', projectId: activeProject.id, sizeBytes: bytes.byteLength });
          pushToast(`Exported ${filename}.`);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Statistics report export failed.');
    } finally {
      setBusy(false);
    }
  };

  const graphs = (activeProject?.graphPages ?? []).filter((p) => p.deletedAt === null);
  const writings = (activeProject?.canvasPages ?? []).filter((p) => p.deletedAt === null);
  const refs = activeProject?.referenceFiles ?? [];
  const datasets = activeProject?.datasets ?? [];

  const tabs: { id: ExportTab; label: string; icon: React.ReactNode }[] = [
    { id: 'graph', label: 'Graph', icon: <LineChart size={14} aria-hidden="true" /> },
    { id: 'writing', label: 'Writing PDF', icon: <PenTool size={14} aria-hidden="true" /> },
    { id: 'reference', label: 'Reference PDF', icon: <FileText size={14} aria-hidden="true" /> },
    { id: 'stats', label: 'Statistics PDF', icon: <Sigma size={14} aria-hidden="true" /> },
    { id: 'mathspace', label: '.mathspace File', icon: <FileArchive size={14} aria-hidden="true" /> },
  ];

  return (
    <>
      <Modal
        open={exportDialogOpen}
        title="Export and print"
        onClose={closeExportDialog}
        maxWidthClass="max-w-2xl"
        footer={
          <button
            type="button"
            onClick={closeExportDialog}
            className="inline-flex items-center justify-center px-5 min-h-[40px] text-sm font-semibold control-surface cursor-pointer"
            style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-primary-text)' }}
          >
            Close
          </button>
        }
      >
        <div className="flex flex-col gap-4 text-sm">
          <div className="flex flex-wrap gap-1 border-b pb-2" style={{ borderColor: 'var(--color-border)' }}>
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  openExportDialog(t.id);
                  setErrorMsg(null);
                }}
                aria-pressed={tab === t.id}
                className="inline-flex items-center gap-1.5 px-3 min-h-[34px] text-xs font-semibold border control-surface cursor-pointer"
                style={{
                  backgroundColor: tab === t.id ? 'var(--color-primary)' : 'transparent',
                  color: tab === t.id ? 'var(--color-primary-text)' : 'var(--color-text)',
                  borderColor: tab === t.id ? 'var(--color-primary)' : 'var(--color-border)',
                }}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="px-3 py-2 text-xs font-semibold border rounded"
              style={{
                borderColor: 'var(--color-accent)',
                color: 'var(--color-accent)',
                backgroundColor: 'var(--color-hover-surface)',
              }}
            >
              {errorMsg}
            </div>
          ) : null}

          {!activeProject && tab !== 'mathspace' ? (
            <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
              Open or create a project first to export graphs, writing pages, PDFs, or statistics reports.
            </p>
          ) : null}

          {/* GRAPH TAB */}
          {tab === 'graph' && activeProject ? (
            <div className="flex flex-col gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Graph page</span>
                <select
                  value={graphPageId}
                  onChange={(e) => setGraphPageId(e.target.value)}
                  className="px-2.5 min-h-[36px] border rounded"
                  style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}
                >
                  {graphs.map((g) => (
                    <option key={g.id} value={g.id}>{g.title}</option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Page size</span>
                  <select
                    value={graphPageSize}
                    onChange={(e) => setGraphPageSize(e.target.value as ExportPaperPreset)}
                    className="px-2.5 min-h-[36px] border rounded"
                    style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}
                  >
                    <option value="A4">A4</option>
                    <option value="A3">A3</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Orientation</span>
                  <select
                    value={graphOrient}
                    onChange={(e) => setGraphOrient(e.target.value as ExportPaperOrientation)}
                    className="px-2.5 min-h-[36px] border rounded"
                    style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}
                  >
                    <option value="landscape">Landscape</option>
                    <option value="portrait">Portrait</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Margin (mm)</span>
                  <input
                    type="number"
                    min={8}
                    max={30}
                    value={graphMargin}
                    onChange={(e) => setGraphMargin(Number(e.target.value) || 14)}
                    className="px-2.5 min-h-[36px] border rounded tabular-nums"
                    style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2"><input type="checkbox" checked={graphBg} onChange={(e) => setGraphBg(e.target.checked)} /> Background</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={graphGrid} onChange={(e) => setGraphGrid(e.target.checked)} /> Grid lines</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={graphAnnotations} onChange={(e) => setGraphAnnotations(e.target.checked)} /> Annotations</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={graphStats} onChange={(e) => setGraphStats(e.target.checked)} /> Statistics summary</label>
                <label className="flex items-center gap-2 col-span-2 font-semibold">
                  <input type="checkbox" checked={graphExactCm} onChange={(e) => setGraphExactCm(e.target.checked)} />
                  Exact 1 cm grid squares in PDF (printed at 100%, 1 square = 1.00 cm)
                </label>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button disabled={busy} type="button" onClick={() => void handleGraphExport('pdf', true)} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold border control-surface cursor-pointer" style={{ borderColor: 'var(--color-strong-border)' }}>
                  <Eye size={14} aria-hidden="true" /> Print preview PDF
                </button>
                <button disabled={busy} type="button" onClick={() => void handleGraphExport('pdf', false)} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold control-surface cursor-pointer" style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-primary-text)' }}>
                  <Download size={14} aria-hidden="true" /> Export PDF
                </button>
                <button disabled={busy} type="button" onClick={() => void handleGraphExport('svg', false)} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold border control-surface cursor-pointer" style={{ borderColor: 'var(--color-strong-border)' }}>
                  <Image size={14} aria-hidden="true" /> Export SVG
                </button>
                <button disabled={busy} type="button" onClick={() => void handleGraphExport('png', false)} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold border control-surface cursor-pointer" style={{ borderColor: 'var(--color-strong-border)' }}>
                  <Image size={14} aria-hidden="true" /> Export PNG
                </button>
              </div>
            </div>
          ) : null}

          {/* WRITING TAB */}
          {tab === 'writing' && activeProject ? (
            <div className="flex flex-col gap-3 text-xs">
              <div className="flex flex-wrap gap-3">
                {(['current', 'selected', 'all'] as WritingExportScope[]).map((s) => (
                  <label key={s} className="flex items-center gap-1.5 capitalize">
                    <input type="radio" name="writing-scope" checked={writingScope === s} onChange={() => setWritingScope(s)} />
                    <span>{s === 'current' ? 'Current page' : s === 'selected' ? 'Selected pages' : 'All pages'}</span>
                  </label>
                ))}
              </div>
              {writingScope === 'selected' ? (
                <div className="border rounded p-2 max-h-[120px] overflow-y-auto flex flex-col gap-1" style={{ borderColor: 'var(--color-border)' }}>
                  {writings.map((p) => (
                    <label key={p.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedWritingIds.includes(p.id)}
                        onChange={(e) =>
                          setSelectedWritingIds((prev) =>
                            e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id),
                          )
                        }
                      />
                      <span>{p.title}</span>
                    </label>
                  ))}
                </div>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Page size</span>
                  <select value={writingSize} onChange={(e) => setWritingSize(e.target.value as ExportPaperPreset)} className="px-2.5 min-h-[36px] border rounded" style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}>
                    <option value="A4">A4</option>
                    <option value="A3">A3</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Orientation</span>
                  <select value={writingOrient} onChange={(e) => setWritingOrient(e.target.value as ExportPaperOrientation)} className="px-2.5 min-h-[36px] border rounded" style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}>
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={writingTemplate} onChange={(e) => setWritingTemplate(e.target.checked)} />
                Include page template lines / grid
              </label>
              <p style={{ color: 'var(--color-muted-text)' }}>
                Handwriting and objects that extend past page margins are automatically fitted so nothing is cut off.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <button disabled={busy} type="button" onClick={() => void handleWritingExport(true)} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold border control-surface cursor-pointer" style={{ borderColor: 'var(--color-strong-border)' }}>
                  <Eye size={14} aria-hidden="true" /> Print preview
                </button>
                <button disabled={busy} type="button" onClick={() => void handleWritingExport(false)} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold control-surface cursor-pointer" style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-primary-text)' }}>
                  <Download size={14} aria-hidden="true" /> Export Writing PDF
                </button>
              </div>
            </div>
          ) : null}

          {/* REFERENCE PDF TAB */}
          {tab === 'reference' && activeProject ? (
            <div className="flex flex-col gap-3 text-xs">
              {refs.length === 0 ? (
                <p style={{ color: 'var(--color-muted-text)' }}>No PDF files are loaded in this project yet.</p>
              ) : (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">PDF document</span>
                    <select value={refFileId} onChange={(e) => setRefFileId(e.target.value)} className="px-2.5 min-h-[36px] border rounded" style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}>
                      {refs.map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={refIncludeNotes} onChange={(e) => setRefIncludeNotes(e.target.checked)} />
                    Append sticky note summary pages
                  </label>
                  <p style={{ color: 'var(--color-muted-text)' }}>
                    Exports a brand-new PDF file with highlights, ink, shapes, and notes flattened in place. The original PDF stays untouched in local storage.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button disabled={busy} type="button" onClick={() => void handleReferenceExport(true)} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold border control-surface cursor-pointer" style={{ borderColor: 'var(--color-strong-border)' }}>
                      <Eye size={14} aria-hidden="true" /> Print preview
                    </button>
                    <button disabled={busy} type="button" onClick={() => void handleReferenceExport(false)} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold control-surface cursor-pointer" style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-primary-text)' }}>
                      <Download size={14} aria-hidden="true" /> Export Annotated PDF
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {/* STATS REPORT TAB */}
          {tab === 'stats' && activeProject ? (
            <div className="flex flex-col gap-3 text-xs">
              {datasets.length === 0 ? (
                <p style={{ color: 'var(--color-muted-text)' }}>No datasets in this project yet. Add one in Data Studio.</p>
              ) : (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">Dataset</span>
                    <select value={statsDatasetId} onChange={(e) => setStatsDatasetId(e.target.value)} className="px-2.5 min-h-[36px] border rounded" style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}>
                      {datasets.map((d) => (
                        <option key={d.id} value={d.id}>{d.name} ({d.mode})</option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold">Page size</span>
                      <select value={statsSize} onChange={(e) => setStatsSize(e.target.value as ExportPaperPreset)} className="px-2.5 min-h-[36px] border rounded" style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}>
                        <option value="A4">A4</option>
                        <option value="A3">A3</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold">Orientation</span>
                      <select value={statsOrient} onChange={(e) => setStatsOrient(e.target.value as ExportPaperOrientation)} className="px-2.5 min-h-[36px] border rounded" style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}>
                        <option value="portrait">Portrait</option>
                        <option value="landscape">Landscape</option>
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={statsRawData} onChange={(e) => setStatsRawData(e.target.checked)} /> Data table</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={statsFreqTable} onChange={(e) => setStatsFreqTable(e.target.checked)} /> Frequency table</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={statsWorking} onChange={(e) => setStatsWorking(e.target.checked)} /> Formulas & working</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={statsGraph} onChange={(e) => setStatsGraph(e.target.checked)} /> Embedded graph</label>
                  </div>
                  <p style={{ color: 'var(--color-muted-text)' }}>
                    Embeds DejaVu Sans fonts locally so symbols (Σ, σ, √, ≤, ≥, π, ², ³, ×, ÷, −, ±) always render cleanly offline.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button disabled={busy} type="button" onClick={() => void handleStatsExport(true)} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold border control-surface cursor-pointer" style={{ borderColor: 'var(--color-strong-border)' }}>
                      <Eye size={14} aria-hidden="true" /> Print preview
                    </button>
                    <button disabled={busy} type="button" onClick={() => void handleStatsExport(false)} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold control-surface cursor-pointer" style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-primary-text)' }}>
                      <Download size={14} aria-hidden="true" /> Export Statistics PDF
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {/* .MATHSPACE TAB */}
          {tab === 'mathspace' ? (
            <div className="flex flex-col gap-3 text-xs">
              <p style={{ color: 'var(--color-muted-text)' }}>
                A <strong>.mathspace</strong> file bundles your project, manifest, pages, graphs, datasets, images, and PDFs into a single offline ZIP archive. Damaged or unsafe files are rejected without affecting your current project.
              </p>
              <div className="flex flex-wrap gap-2">
                <button disabled={!activeProject || busy} type="button" onClick={() => void saveMathspaceFile('save-as')} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold control-surface cursor-pointer disabled:opacity-45" style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-primary-text)' }}>
                  <Download size={14} aria-hidden="true" /> Save As (.mathspace)
                </button>
                <button disabled={!activeProject || busy} type="button" onClick={() => void saveMathspaceFile('copy')} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold border control-surface cursor-pointer disabled:opacity-45" style={{ borderColor: 'var(--color-strong-border)' }}>
                  <FileArchive size={14} aria-hidden="true" /> Save a copy
                </button>
                <button disabled={busy} type="button" onClick={() => void openMathspaceFile('open')} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold border control-surface cursor-pointer" style={{ borderColor: 'var(--color-strong-border)' }}>
                  <Upload size={14} aria-hidden="true" /> Open .mathspace…
                </button>
                <button disabled={busy} type="button" onClick={() => void openMathspaceFile('import')} className="inline-flex items-center gap-1.5 px-3 min-h-[38px] font-semibold border control-surface cursor-pointer" style={{ borderColor: 'var(--color-strong-border)' }}>
                  <Upload size={14} aria-hidden="true" /> Import as new project…
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>

      {/* Embedded Print Preview Modal (never uses window.open) */}
      <Modal
        open={Boolean(previewUrl)}
        title={`Print preview — ${previewFilename}`}
        onClose={closePreview}
        maxWidthClass="max-w-4xl"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => {
                try {
                  iframeRef.current?.contentWindow?.print();
                } catch {
                  pushToast('Use Download PDF to print from your system PDF viewer.');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-semibold border control-surface cursor-pointer"
              style={{ borderColor: 'var(--color-strong-border)' }}
            >
              <Printer size={14} aria-hidden="true" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!previewBytes) return;
                const res = await saveBytesWithFallback(previewBytes, {
                  suggestedName: previewFilename,
                  mimeType: 'application/pdf',
                  description: 'PDF document',
                  extensions: ['.pdf'],
                });
                if (res !== 'cancelled') {
                  pushToast(`Saved ${previewFilename}.`);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 min-h-[38px] text-xs font-semibold control-surface cursor-pointer"
              style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-primary-text)' }}
            >
              <Download size={14} aria-hidden="true" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={closePreview}
              className="inline-flex items-center justify-center px-4 min-h-[38px] text-xs font-semibold border control-surface cursor-pointer"
              style={{ borderColor: 'var(--color-border)' }}
            >
              Close
            </button>
          </div>
        }
      >
        {previewUrl ? (
          <iframe
            ref={iframeRef}
            src={previewUrl}
            title={`Print preview of ${previewFilename}`}
            className="w-full h-[65dvh] border rounded bg-white"
            style={{ borderColor: 'var(--color-border)' }}
          />
        ) : null}
      </Modal>
    </>
  );
}

export function ProjectPropertiesDialog() {
  const { activeProject, dialogMode, closeDialog, updateActiveProjectProperties } = useProjects();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');

  const open = dialogMode === 'properties' && Boolean(activeProject);

  useEffect(() => {
    if (!open || !activeProject) return;
    setTitle(activeProject.title);
    setAuthor(activeProject.projectSettings.author ?? '');
    setSubject(activeProject.projectSettings.subject ?? '');
    setDescription(activeProject.projectSettings.description ?? '');
  }, [open, activeProject]);

  if (!activeProject) return null;

  const totalRefSize = activeProject.referenceFiles.reduce((acc, r) => acc + r.size, 0);

  return (
    <Modal
      open={open}
      title="Project properties"
      onClose={closeDialog}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={closeDialog}
            className="px-4 min-h-[38px] text-xs font-semibold border control-surface cursor-pointer"
            style={{ borderColor: 'var(--color-border)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              updateActiveProjectProperties({ title, author, subject, description });
              closeDialog();
            }}
            className="px-4 min-h-[38px] text-xs font-semibold control-surface cursor-pointer"
            style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-primary-text)' }}
          >
            Save properties
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-xs">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Project title</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="px-3 min-h-[36px] border rounded"
            style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}
          />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Author</span>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Optional"
              className="px-3 min-h-[36px] border rounded"
              style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Subject / Class</span>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Optional"
              className="px-3 min-h-[36px] border rounded"
              style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}
            />
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Description</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Optional notes about this project"
            className="px-3 py-2 border rounded resize-none"
            style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)' }}
          />
        </label>

        <dl className="mt-2 divide-y border-t border-b" style={{ borderColor: 'var(--color-border)' }}>
          <div className="flex justify-between py-2">
            <dt style={{ color: 'var(--color-muted-text)' }}>Schema version</dt>
            <dd className="font-semibold tabular-nums">v{activeProject.schemaVersion}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt style={{ color: 'var(--color-muted-text)' }}>Writing pages</dt>
            <dd className="font-semibold tabular-nums">{activeProject.canvasPages.filter((p) => p.deletedAt === null).length}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt style={{ color: 'var(--color-muted-text)' }}>Graph pages</dt>
            <dd className="font-semibold tabular-nums">{(activeProject.graphPages ?? []).filter((p) => p.deletedAt === null).length}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt style={{ color: 'var(--color-muted-text)' }}>Datasets</dt>
            <dd className="font-semibold tabular-nums">{activeProject.datasets.length}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt style={{ color: 'var(--color-muted-text)' }}>Reference PDFs</dt>
            <dd className="font-semibold tabular-nums">{activeProject.referenceFiles.length} ({formatBytes(totalRefSize)})</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt style={{ color: 'var(--color-muted-text)' }}>Created</dt>
            <dd className="tabular-nums">{new Date(activeProject.createdAt).toLocaleString('en-GB')}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt style={{ color: 'var(--color-muted-text)' }}>Last updated</dt>
            <dd className="tabular-nums">{new Date(activeProject.updatedAt).toLocaleString('en-GB')}</dd>
          </div>
        </dl>
      </div>
    </Modal>
  );
}
