import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  Download,
  Eraser,
  FolderOpen,
  Layers,
  LineChart,
  Pencil,
  Plus,
  Printer,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useProjects } from '../../app/ProjectContext.tsx';
import { Modal } from '../../components/Modal.tsx';
import {
  analyseDataset,
  isCellBlank,
  sortDatasetRows,
  type ValidationIssue,
} from '../../engines/statistics/index.ts';
import {
  buildExportFileName,
  exportDatasetToCsv,
  exportDatasetToXlsxBuffer,
  printFrequencyTable,
} from '../../exporters/index.ts';
import { detectFileFormat } from '../../importers/index.ts';
import { useSettings } from '../../settings/SettingsContext.tsx';
import { saveBytesWithFallback } from '../../storage/fileAccess.ts';
import {
  createDataset,
  generateId,
  getDefaultColumnsForMode,
} from '../../storage/projectModel.ts';
import type {
  DatasetMode,
  IntervalStyle,
  ProjectDataset,
  QuartileMethod,
} from '../../types/index.ts';
import { AutoGroupModal } from './AutoGroupModal.tsx';
import { GroupedWorkspace } from './GroupedWorkspace.tsx';
import { ImportSpreadsheetModal } from './ImportSpreadsheetModal.tsx';
import { PasteDataModal } from './PasteDataModal.tsx';
import { ResultsPanel } from './ResultsPanel.tsx';
import { SendToGraphModal } from './SendToGraphModal.tsx';
import { VirtualDataTable, type ScrollToRowRequest } from './VirtualDataTable.tsx';

const MODE_OPTIONS: { value: DatasetMode; label: string; description: string }[] = [
  {
    value: 'raw',
    label: 'Raw list',
    description: 'Individual numerical observations.',
  },
  {
    value: 'value-frequency',
    label: 'Value & frequency',
    description: 'Numerical values paired with whole-number counts.',
  },
  {
    value: 'category-frequency',
    label: 'Category & frequency',
    description: 'Labels paired with whole-number counts (for bar, pie, pictogram, line).',
  },
  {
    value: 'paired',
    label: 'Paired (x, y)',
    description: 'Two numerical columns for least-squares line and correlation r.',
  },
  {
    value: 'grouped',
    label: 'Grouped data',
    description: 'Class intervals and frequencies with boundaries, densities, and estimated statistics.',
  },
];

function hasAnyData(rows: (string | number | null)[][]): boolean {
  return rows.some((row) => row.some((cell) => !isCellBlank(cell)));
}

function cloneDataset(ds: ProjectDataset): ProjectDataset {
  return {
    ...ds,
    columns: [...ds.columns],
    rows: ds.rows.map((r) => [...r]),
  };
}

export function DataStudio() {
  const {
    activeProject,
    openDialog,
    updateActiveProjectDatasets,
    sendDatasetToGraph,
    setDataController,
  } = useProjects();
  const { requestConfirmation, pushToast, togglePropertiesPanel, settings } = useSettings();

  const datasets = activeProject?.datasets ?? [];
  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [autoGroupOpen, setAutoGroupOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [sendGraphOpen, setSendGraphOpen] = useState(false);
  const [droppedImportFile, setDroppedImportFile] = useState<File | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [scrollToRowRequest, setScrollToRowRequest] = useState<ScrollToRowRequest | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const seqRef = useRef(1);

  // Ensure selectedDatasetId always points to a valid dataset in the active project.
  useEffect(() => {
    if (datasets.length === 0) {
      setSelectedDatasetId(null);
      return;
    }
    if (!selectedDatasetId || !datasets.some((d) => d.id === selectedDatasetId)) {
      setSelectedDatasetId(datasets[0].id);
    }
  }, [datasets, selectedDatasetId]);

  const activeDataset = useMemo(
    () => datasets.find((d) => d.id === selectedDatasetId) ?? datasets[0] ?? null,
    [datasets, selectedDatasetId],
  );

  // Keep latest datasets in a ref so Undo callbacks never capture stale snapshots.
  const datasetsRef = useRef(datasets);
  useEffect(() => {
    datasetsRef.current = datasets;
  }, [datasets]);

  const commitDatasetUpdate = useCallback(
    (datasetId: string, updater: (ds: ProjectDataset) => ProjectDataset) => {
      const next = datasetsRef.current.map((ds) =>
        ds.id === datasetId ? { ...updater(ds), updatedAt: new Date().toISOString() } : ds,
      );
      updateActiveProjectDatasets(next);
    },
    [updateActiveProjectDatasets],
  );

  const handleCreateDataset = useCallback(() => {
    if (!activeProject) return;
    const baseNum = datasetsRef.current.length + 1;
    let candidate = `Dataset ${baseNum}`;
    const existingNames = new Set(datasetsRef.current.map((d) => d.name.toLowerCase()));
    let suffix = baseNum;
    while (existingNames.has(candidate.toLowerCase())) {
      suffix += 1;
      candidate = `Dataset ${suffix}`;
    }
    const created = createDataset(candidate, 'raw');
    updateActiveProjectDatasets([...datasetsRef.current, created]);
    setSelectedDatasetId(created.id);
    pushToast(`Created "${created.name}".`);
  }, [activeProject, pushToast, updateActiveProjectDatasets]);

  const handleOpenRename = () => {
    if (!activeDataset) return;
    setRenameDraft(activeDataset.name);
    setRenameOpen(true);
  };

  const handleConfirmRename = () => {
    if (!activeDataset) return;
    const trimmed = renameDraft.trim().slice(0, 80);
    if (!trimmed) return;
    commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, name: trimmed }));
    setRenameOpen(false);
    pushToast(`Renamed dataset to "${trimmed}".`);
  };

  const handleDuplicateDataset = () => {
    if (!activeDataset) return;
    const copy: ProjectDataset = {
      ...cloneDataset(activeDataset),
      id: generateId('data'),
      name: `${activeDataset.name} (copy)`.slice(0, 80),
      updatedAt: new Date().toISOString(),
    };
    const next = [...datasetsRef.current, copy];
    updateActiveProjectDatasets(next);
    setSelectedDatasetId(copy.id);
    pushToast(`Duplicated "${activeDataset.name}".`);
  };

  const handleDeleteDataset = () => {
    if (!activeDataset) return;
    const target = cloneDataset(activeDataset);
    const targetIndex = datasetsRef.current.findIndex((d) => d.id === target.id);

    requestConfirmation({
      title: `Delete "${target.name}"?`,
      message:
        'This removes the dataset and all of its rows from the current project. You can undo straight away.',
      confirmLabel: 'Delete dataset',
      destructive: true,
      onConfirm: () => {
        const remaining = datasetsRef.current.filter((d) => d.id !== target.id);
        updateActiveProjectDatasets(remaining);
        if (remaining.length > 0) {
          const nextIdx = Math.max(0, Math.min(remaining.length - 1, targetIndex));
          setSelectedDatasetId(remaining[nextIdx].id);
        } else {
          setSelectedDatasetId(null);
        }
        pushToast(`Deleted "${target.name}".`, () => {
          const restored = [...datasetsRef.current];
          const insertAt = Math.min(Math.max(0, targetIndex), restored.length);
          restored.splice(insertAt, 0, target);
          updateActiveProjectDatasets(restored);
          setSelectedDatasetId(target.id);
        });
      },
    });
  };

  const applyModeChange = useCallback(
    (datasetId: string, nextMode: DatasetMode) => {
      const target = datasetsRef.current.find((d) => d.id === datasetId);
      if (!target) return;
      const previous = cloneDataset(target);
      const nextCols = getDefaultColumnsForMode(nextMode);
      const adaptedRows = target.rows.map((row) =>
        nextCols.map((_, idx) => (row[idx] !== undefined ? row[idx] : '')),
      );
      commitDatasetUpdate(datasetId, (ds) => ({
        ...ds,
        mode: nextMode,
        columns: nextCols,
        rows: adaptedRows.length > 0 ? adaptedRows : Array.from({ length: 5 }, () => nextCols.map(() => '')),
      }));
      pushToast(`Switched mode to ${MODE_OPTIONS.find((m) => m.value === nextMode)?.label ?? nextMode}.`, () => {
        commitDatasetUpdate(datasetId, () => previous);
      });
    },
    [commitDatasetUpdate, pushToast],
  );

  const handleModeChange = (nextMode: DatasetMode) => {
    if (!activeDataset || activeDataset.mode === nextMode) return;
    const losingColumns =
      activeDataset.columns.length > getDefaultColumnsForMode(nextMode).length &&
      activeDataset.rows.some((r) =>
        r.slice(getDefaultColumnsForMode(nextMode).length).some((c) => !isCellBlank(c ?? '')),
      );
    if (losingColumns) {
      requestConfirmation({
        title: `Switch to ${MODE_OPTIONS.find((m) => m.value === nextMode)?.label ?? nextMode}?`,
        message:
          'Switching modes hides extra column(s) that contain data. You can undo straight away if needed.',
        confirmLabel: 'Switch mode',
        destructive: false,
        onConfirm: () => applyModeChange(activeDataset.id, nextMode),
      });
      return;
    }
    applyModeChange(activeDataset.id, nextMode);
  };

  const handleCellChange = useCallback(
    (rowIdx: number, colIdx: number, value: string) => {
      if (!activeDataset) return;
      const colCount = activeDataset.columns.length;
      commitDatasetUpdate(activeDataset.id, (ds) => {
        const nextRows = ds.rows.map((r) => [...r]);
        while (nextRows.length <= rowIdx) {
          nextRows.push(Array.from({ length: colCount }, () => ''));
        }
        const row = nextRows[rowIdx];
        while (row.length < colCount) {
          row.push('');
        }
        row[colIdx] = value;
        return { ...ds, rows: nextRows };
      });
    },
    [activeDataset, commitDatasetUpdate],
  );

  const handleAddRows = useCallback(
    (count: number) => {
      if (!activeDataset) return;
      const colCount = activeDataset.columns.length;
      commitDatasetUpdate(activeDataset.id, (ds) => ({
        ...ds,
        rows: [
          ...ds.rows,
          ...Array.from({ length: count }, () => Array.from({ length: colCount }, () => '')),
        ],
      }));
    },
    [activeDataset, commitDatasetUpdate],
  );

  const handleDeleteRow = useCallback(
    (rowIdx: number) => {
      if (!activeDataset) return;
      const previousRows = activeDataset.rows.map((r) => [...r]);
      const colCount = activeDataset.columns.length;
      commitDatasetUpdate(activeDataset.id, (ds) => {
        const nextRows = ds.rows.filter((_, idx) => idx !== rowIdx);
        return {
          ...ds,
          rows: nextRows.length > 0 ? nextRows : [Array.from({ length: colCount }, () => '')],
        };
      });
      pushToast(`Deleted row ${rowIdx + 1}.`, () => {
        commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, rows: previousRows }));
      });
    },
    [activeDataset, commitDatasetUpdate, pushToast],
  );

  const handlePasteRows = useCallback(
    (startRow: number, startCol: number, pasted: string[][]) => {
      if (!activeDataset || pasted.length === 0) return;
      const colCount = activeDataset.columns.length;
      const previousRows = activeDataset.rows.map((r) => [...r]);

      commitDatasetUpdate(activeDataset.id, (ds) => {
        const nextRows = ds.rows.map((r) => {
          const copy = [...r];
          while (copy.length < colCount) copy.push('');
          return copy;
        });

        for (let i = 0; i < pasted.length; i += 1) {
          const targetIdx = startRow + i;
          while (nextRows.length <= targetIdx) {
            nextRows.push(Array.from({ length: colCount }, () => ''));
          }
          const src = pasted[i];
          for (let j = 0; j < src.length; j += 1) {
            const targetCol = startCol + j;
            if (targetCol < colCount) {
              nextRows[targetIdx][targetCol] = src[j];
            }
          }
        }
        return { ...ds, rows: nextRows };
      });
      pushToast(
        `Pasted ${pasted.length.toLocaleString('en-GB')} ${pasted.length === 1 ? 'row' : 'rows'}.`,
        () => {
          commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, rows: previousRows }));
        },
      );
    },
    [activeDataset, commitDatasetUpdate, pushToast],
  );

  const handleModalPasteApply = useCallback(
    (pasted: string[][], strategy: 'append' | 'replace') => {
      if (!activeDataset || pasted.length === 0) return;
      const colCount = activeDataset.columns.length;
      const previousRows = activeDataset.rows.map((r) => [...r]);

      const applyNow = () => {
        commitDatasetUpdate(activeDataset.id, (ds) => {
          const normalised = pasted.map((row) =>
            Array.from({ length: colCount }, (_, idx) => row[idx] ?? ''),
          );
          if (strategy === 'replace') {
            return { ...ds, rows: normalised };
          }
          // Trim trailing completely blank placeholder rows before appending.
          const trimmedExisting = [...ds.rows];
          while (
            trimmedExisting.length > 0 &&
            trimmedExisting[trimmedExisting.length - 1].every(isCellBlank)
          ) {
            trimmedExisting.pop();
          }
          return { ...ds, rows: [...trimmedExisting, ...normalised] };
        });
        pushToast(
          `${strategy === 'replace' ? 'Replaced data with' : 'Appended'} ${pasted.length.toLocaleString('en-GB')} ${pasted.length === 1 ? 'row' : 'rows'}.`,
          () => {
            commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, rows: previousRows }));
          },
        );
      };

      if (strategy === 'replace' && hasAnyData(activeDataset.rows)) {
        requestConfirmation({
          title: 'Replace existing dataset rows?',
          message: `This replaces all rows currently in "${activeDataset.name}" with the ${pasted.length.toLocaleString('en-GB')} pasted rows. You can undo straight away.`,
          confirmLabel: 'Replace rows',
          destructive: true,
          onConfirm: applyNow,
        });
        return;
      }

      applyNow();
    },
    [activeDataset, commitDatasetUpdate, pushToast, requestConfirmation],
  );

  const handleSort = useCallback(
    (colIdx: number, direction: 'asc' | 'desc') => {
      if (!activeDataset) return;
      const previousRows = activeDataset.rows.map((r) => [...r]);
      const sorted = sortDatasetRows(activeDataset.mode, activeDataset.rows, direction, colIdx);
      commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, rows: sorted }));
      const colName = activeDataset.columns[colIdx] ?? `Column ${colIdx + 1}`;
      pushToast(`Sorted "${colName}" ${direction === 'asc' ? 'ascending' : 'descending'}.`, () => {
        commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, rows: previousRows }));
      });
    },
    [activeDataset, commitDatasetUpdate, pushToast],
  );

  const handleClearData = () => {
    if (!activeDataset) return;
    const targetName = activeDataset.name;
    const previousRows = activeDataset.rows.map((r) => [...r]);
    const colCount = activeDataset.columns.length;

    requestConfirmation({
      title: `Clear "${targetName}"?`,
      message:
        'This empties all rows in this dataset while keeping its name and mode. You can undo straight away.',
      confirmLabel: 'Clear data',
      destructive: true,
      onConfirm: () => {
        commitDatasetUpdate(activeDataset.id, (ds) => ({
          ...ds,
          rows: Array.from({ length: 5 }, () => Array.from({ length: colCount }, () => '')),
        }));
        pushToast(`Cleared "${targetName}".`, () => {
          commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, rows: previousRows }));
        });
      },
    });
  };

  const handleRoundingChange = useCallback(
    (places: number) => {
      if (!activeDataset) return;
      commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, roundingPlaces: places }));
    },
    [activeDataset, commitDatasetUpdate],
  );

  const handleQuartileMethodChange = useCallback(
    (method: QuartileMethod) => {
      if (!activeDataset) return;
      commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, quartileMethod: method }));
    },
    [activeDataset, commitDatasetUpdate],
  );

  const handleCustomPercentileChange = useCallback(
    (percentile: number) => {
      if (!activeDataset) return;
      commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, customPercentile: percentile }));
    },
    [activeDataset, commitDatasetUpdate],
  );

  const handleIntervalStyleChange = useCallback(
    (style: IntervalStyle) => {
      if (!activeDataset) return;
      commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, intervalStyle: style }));
    },
    [activeDataset, commitDatasetUpdate],
  );

  const handleAssumedMeanChange = useCallback(
    (val: number | null) => {
      if (!activeDataset) return;
      commitDatasetUpdate(activeDataset.id, (ds) => ({ ...ds, assumedMean: val }));
    },
    [activeDataset, commitDatasetUpdate],
  );

  const handleApplyAutoGroup = useCallback(
    (
      name: string,
      intervalStyle: IntervalStyle,
      groupedRows: string[][],
      target: 'new' | 'replace',
    ) => {
      if (target === 'replace' && activeDataset && activeDataset.mode === 'grouped') {
        const previous = cloneDataset(activeDataset);
        commitDatasetUpdate(activeDataset.id, (ds) => ({
          ...ds,
          intervalStyle,
          assumedMean: null,
          columns: getDefaultColumnsForMode('grouped'),
          rows: groupedRows,
        }));
        pushToast(`Grouped into ${groupedRows.length} classes.`, () => {
          commitDatasetUpdate(previous.id, () => previous);
        });
        return;
      }

      const created: ProjectDataset = {
        ...createDataset(name, 'grouped'),
        intervalStyle,
        assumedMean: null,
        rows: groupedRows,
      };
      updateActiveProjectDatasets([...datasetsRef.current, created]);
      setSelectedDatasetId(created.id);
      pushToast(`Created grouped dataset "${created.name}".`);
    },
    [activeDataset, commitDatasetUpdate, pushToast, updateActiveProjectDatasets],
  );

  const handleJumpToIssue = useCallback((issue: ValidationIssue) => {
    seqRef.current += 1;
    setScrollToRowRequest({ row: issue.row, col: issue.col, seq: seqRef.current });
  }, []);

  // Defer analysis recalculation on rapid typing inside 10,000-row datasets.
  const deferredRows = useDeferredValue(activeDataset?.rows ?? []);
  const activeMode: DatasetMode = activeDataset?.mode ?? 'raw';
  const quartileMethod: QuartileMethod = activeDataset?.quartileMethod ?? 'linear-n-plus-1';
  const roundingPlaces: number = activeDataset?.roundingPlaces ?? 3;
  const customPercentile: number = activeDataset?.customPercentile ?? 90;

  const analysis = useMemo(
    () =>
      analyseDataset(activeMode, deferredRows, {
        quartileMethod,
        customPercentile,
        roundingPlaces,
      }),
    [activeMode, deferredRows, quartileMethod, customPercentile, roundingPlaces],
  );

  // Close export menu on outside click or Escape.
  useEffect(() => {
    if (!exportMenuOpen) return;
    const handlePointer = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    window.addEventListener('mousedown', handlePointer);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [exportMenuOpen]);

  const handleOpenImport = useCallback(() => {
    setDroppedImportFile(null);
    setImportOpen(true);
  }, []);

  const handleConfirmImport = useCallback(
    (payload: {
      mode: DatasetMode;
      columns: string[];
      rows: string[][];
      destination: 'new' | 'replace';
      datasetName: string;
    }) => {
      if (payload.destination === 'replace' && activeDataset) {
        const previous = cloneDataset(activeDataset);
        commitDatasetUpdate(activeDataset.id, (ds) => ({
          ...ds,
          mode: payload.mode,
          columns: payload.columns,
          rows: payload.rows,
        }));
        pushToast(
          `Replaced "${previous.name}" with ${payload.rows.length.toLocaleString('en-GB')} imported rows.`,
          () => {
            commitDatasetUpdate(previous.id, () => previous);
          },
        );
        return;
      }

      const created: ProjectDataset = {
        ...createDataset(payload.datasetName, payload.mode),
        columns: payload.columns,
        rows: payload.rows,
      };
      updateActiveProjectDatasets([...datasetsRef.current, created]);
      setSelectedDatasetId(created.id);
      pushToast(
        `Imported "${created.name}" (${payload.rows.length.toLocaleString('en-GB')} rows).`,
      );
    },
    [activeDataset, commitDatasetUpdate, pushToast, updateActiveProjectDatasets],
  );

  const handleExportCsv = useCallback(() => {
    if (!activeDataset) return;
    setExportMenuOpen(false);
    const csv = exportDatasetToCsv(activeDataset);
    const fileName = buildExportFileName(activeDataset.name, 'csv');
    const bytes = new TextEncoder().encode(csv);
    void saveBytesWithFallback(bytes, {
      suggestedName: fileName,
      mimeType: 'text/csv;charset=utf-8',
      description: 'CSV spreadsheet',
      extensions: ['.csv'],
    }).then((res) => {
      if (res !== 'cancelled') pushToast(`Exported "${fileName}".`);
    });
  }, [activeDataset, pushToast]);

  const handleExportXlsx = useCallback(() => {
    if (!activeDataset) return;
    setExportMenuOpen(false);
    const bytes = exportDatasetToXlsxBuffer(activeDataset);
    const fileName = buildExportFileName(activeDataset.name, 'xlsx');
    void saveBytesWithFallback(bytes, {
      suggestedName: fileName,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      description: 'Excel workbook',
      extensions: ['.xlsx'],
    }).then((res) => {
      if (res !== 'cancelled') pushToast(`Exported "${fileName}".`);
    });
  }, [activeDataset, pushToast]);

  const handlePrintFrequencyTable = useCallback(() => {
    if (!activeDataset) return;
    setExportMenuOpen(false);
    printFrequencyTable(activeDataset, roundingPlaces);
  }, [activeDataset, roundingPlaces]);

  // Register contextual Data Studio actions in the TopMenuBar File menu.
  useEffect(() => {
    setDataController({
      hasActiveDataset: Boolean(activeDataset),
      openImport: handleOpenImport,
      exportCsv: handleExportCsv,
      exportXlsx: handleExportXlsx,
      printFrequencyTable: handlePrintFrequencyTable,
    });
    return () => setDataController(null);
  }, [
    activeDataset,
    handleExportCsv,
    handleExportXlsx,
    handleOpenImport,
    handlePrintFrequencyTable,
    setDataController,
  ]);

  const handleWorkspaceDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setFileDragOver(true);
    }
  };

  const handleWorkspaceDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) {
      setFileDragOver(false);
    }
  };

  const handleWorkspaceDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!detectFileFormat(file.name)) return;
    e.preventDefault();
    setFileDragOver(false);
    setDroppedImportFile(file);
    setImportOpen(true);
  };

  // No project open prompt
  if (!activeProject) {
    return (
      <div
        className="flex-1 flex flex-col items-center justify-center w-full max-w-lg mx-auto text-center gap-4"
        style={{ padding: 'var(--density-panel-pad)' }}
      >
        <div
          className="w-14 h-14 flex items-center justify-center panel-surface border"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-primary)',
          }}
        >
          <Table2 size={28} aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight">Data Studio</h1>
          <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--color-muted-text)' }}>
            Open or create a project to store datasets and work through ungrouped statistics locally.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
          <button
            type="button"
            onClick={() => openDialog('new')}
            className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <Plus size={16} aria-hidden="true" />
            <span>New project</span>
          </button>
          <button
            type="button"
            onClick={() => openDialog('open')}
            className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <FolderOpen size={16} aria-hidden="true" />
            <span>Open project</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex-1 flex flex-col w-full max-w-[1440px] mx-auto gap-4 min-w-0 relative"
      style={{
        padding: 'var(--density-panel-pad)',
        outline: fileDragOver ? '2px dashed var(--color-primary)' : undefined,
        outlineOffset: fileDragOver ? '-8px' : undefined,
      }}
      onDragOver={handleWorkspaceDragOver}
      onDragLeave={handleWorkspaceDragLeave}
      onDrop={handleWorkspaceDrop}
    >
      {/* Header */}
      <header
        className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2.5">
            <Table2 size={22} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <span>Data Studio</span>
          </h1>
          <p className="mt-1 text-xs" style={{ color: 'var(--color-muted-text)' }}>
            Editable datasets, spreadsheet import/export, grouped tables, and worked statistics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenImport}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[40px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <Upload size={14} aria-hidden="true" />
            <span>Import file</span>
          </button>

          {activeDataset ? (
            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                onClick={() => setExportMenuOpen((v) => !v)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[40px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                <Download size={14} aria-hidden="true" />
                <span>Export</span>
              </button>

              {exportMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Export options"
                  className="absolute right-0 mt-1.5 w-52 border panel-surface py-1 shadow-md"
                  style={{
                    zIndex: 'var(--z-menu)',
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-strong-border)',
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportCsv}
                    className="w-full flex items-center gap-2 px-3.5 min-h-[38px] text-xs font-semibold text-left cursor-pointer hover:opacity-85"
                    style={{ color: 'var(--color-text)' }}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>Export CSV (.csv)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportXlsx}
                    className="w-full flex items-center gap-2 px-3.5 min-h-[38px] text-xs font-semibold text-left cursor-pointer hover:opacity-85"
                    style={{ color: 'var(--color-text)' }}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>Export XLSX (.xlsx)</span>
                  </button>
                  <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handlePrintFrequencyTable}
                    className="w-full flex items-center gap-2 px-3.5 min-h-[38px] text-xs font-semibold text-left cursor-pointer hover:opacity-85"
                    style={{ color: 'var(--color-text)' }}
                  >
                    <Printer size={14} aria-hidden="true" />
                    <span>Print frequency table</span>
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {activeDataset ? (
            <button
              type="button"
              onClick={() => setSendGraphOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[40px] text-xs font-semibold control-surface app-transition cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
              }}
            >
              <LineChart size={14} aria-hidden="true" />
              <span>Graph preview</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={togglePropertiesPanel}
            className="inline-flex items-center justify-center px-3.5 min-h-[40px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            {settings.panels.propertiesPanelOpen ? 'Hide properties' : 'Show properties'}
          </button>
        </div>
      </header>

      {/* Dataset tabs bar */}
      <section aria-label="Datasets" className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
          {datasets.map((ds) => {
            const isSelected = activeDataset?.id === ds.id;
            return (
              <button
                key={ds.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedDatasetId(ds.id)}
                className="px-3.5 min-h-[40px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: isSelected ? 'var(--color-primary)' : 'var(--color-surface)',
                  borderColor: isSelected ? 'var(--color-primary)' : 'var(--color-strong-border)',
                  color: isSelected ? 'var(--color-primary-text)' : 'var(--color-text)',
                }}
              >
                {ds.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleCreateDataset}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap shrink-0"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-primary)',
            }}
          >
            <Plus size={14} aria-hidden="true" />
            <span>New dataset</span>
          </button>
        </div>

        {activeDataset ? (
          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={handleOpenRename}
              aria-label="Rename dataset"
              title="Rename dataset"
              className="inline-flex items-center gap-1 px-2.5 min-h-[38px] text-xs font-semibold border control-surface app-transition cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              <Pencil size={13} aria-hidden="true" />
              <span className="hidden sm:inline">Rename</span>
            </button>
            <button
              type="button"
              onClick={handleDuplicateDataset}
              aria-label="Duplicate dataset"
              title="Duplicate dataset"
              className="inline-flex items-center gap-1 px-2.5 min-h-[38px] text-xs font-semibold border control-surface app-transition cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              <Copy size={13} aria-hidden="true" />
              <span className="hidden sm:inline">Duplicate</span>
            </button>
            <button
              type="button"
              onClick={handleDeleteDataset}
              aria-label="Delete dataset"
              title="Delete dataset"
              className="inline-flex items-center gap-1 px-2.5 min-h-[38px] text-xs font-semibold border control-surface app-transition cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-accent)',
              }}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          </div>
        ) : null}
      </section>

      {!activeDataset ? (
        <div
          className="border panel-surface p-8 flex flex-col items-center justify-center gap-3 text-center"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <p className="text-sm font-semibold">No datasets in this project yet.</p>
          <button
            type="button"
            onClick={handleCreateDataset}
            className="inline-flex items-center gap-2 px-5 min-h-[44px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Create dataset</span>
          </button>
        </div>
      ) : (
        <>
          {/* Mode selector & table toolbar */}
          <div
            className="border control-surface p-3 flex flex-wrap items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="dataset-mode-select"
                className="text-xs font-bold whitespace-nowrap"
                style={{ color: 'var(--color-muted-text)' }}
              >
                Data mode
              </label>
              <select
                id="dataset-mode-select"
                value={activeDataset.mode}
                onChange={(e) => handleModeChange(e.target.value as DatasetMode)}
                className="min-h-[40px] px-3 text-xs font-semibold border control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                {MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span className="text-xs hidden xl:inline" style={{ color: 'var(--color-muted-text)' }}>
                {MODE_OPTIONS.find((m) => m.value === activeDataset.mode)?.description}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeDataset.mode === 'raw' || activeDataset.mode === 'value-frequency' ? (
                <button
                  type="button"
                  onClick={() => setAutoGroupOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-primary)',
                    color: 'var(--color-primary)',
                  }}
                >
                  <Layers size={14} aria-hidden="true" />
                  <span>Group into classes</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setPasteOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold control-surface app-transition cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-text)',
                }}
              >
                <ClipboardPaste size={14} aria-hidden="true" />
                <span>Paste data</span>
              </button>
              <button
                type="button"
                onClick={() => handleSort(0, 'asc')}
                className="inline-flex items-center gap-1 px-2.5 min-h-[40px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                <ArrowUp size={13} aria-hidden="true" />
                <span>Sort asc</span>
              </button>
              <button
                type="button"
                onClick={() => handleSort(0, 'desc')}
                className="inline-flex items-center gap-1 px-2.5 min-h-[40px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                <ArrowDown size={13} aria-hidden="true" />
                <span>Sort desc</span>
              </button>
              <button
                type="button"
                onClick={handleClearData}
                disabled={!hasAnyData(activeDataset.rows)}
                className="inline-flex items-center gap-1 px-2.5 min-h-[40px] text-xs font-semibold border control-surface app-transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-accent)',
                }}
              >
                <Eraser size={13} aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          {/* Responsive workspace body: grouped vs ungrouped */}
          {activeDataset.mode === 'grouped' ? (
            <GroupedWorkspace
              rows={activeDataset.rows}
              intervalStyle={activeDataset.intervalStyle ?? 'inclusive'}
              assumedMean={activeDataset.assumedMean ?? null}
              roundingPlaces={roundingPlaces}
              customPercentile={customPercentile}
              canGroupFromRaw={datasets.some(
                (d) => d.mode === 'raw' || d.mode === 'value-frequency',
              )}
              onIntervalStyleChange={handleIntervalStyleChange}
              onAssumedMeanChange={handleAssumedMeanChange}
              onRoundingChange={handleRoundingChange}
              onCustomPercentileChange={handleCustomPercentileChange}
              onCellChange={handleCellChange}
              onPasteRows={handlePasteRows}
              onAddRows={handleAddRows}
              onDeleteRow={handleDeleteRow}
              onOpenAutoGroup={() => setAutoGroupOpen(true)}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(320px,0.9fr)_minmax(380px,1.25fr)] gap-4 items-start min-w-0">
              <VirtualDataTable
                mode={activeDataset.mode}
                columns={activeDataset.columns}
                rows={activeDataset.rows}
                issueMap={analysis.issueMap}
                scrollToRowRequest={scrollToRowRequest}
                onCellChange={handleCellChange}
                onPasteRows={handlePasteRows}
                onDeleteRow={handleDeleteRow}
                onAddRows={handleAddRows}
                onSortColumn={handleSort}
              />

              <ResultsPanel
                analysis={analysis}
                columns={activeDataset.columns}
                roundingPlaces={roundingPlaces}
                quartileMethod={quartileMethod}
                customPercentile={customPercentile}
                onRoundingChange={handleRoundingChange}
                onQuartileMethodChange={handleQuartileMethodChange}
                onCustomPercentileChange={handleCustomPercentileChange}
                onJumpToIssue={handleJumpToIssue}
              />
            </div>
          )}

          {/* Auto-group raw data modal */}
          <AutoGroupModal
            open={autoGroupOpen}
            datasets={datasets}
            initialSourceDatasetId={
              activeDataset.mode === 'raw' || activeDataset.mode === 'value-frequency'
                ? activeDataset.id
                : null
            }
            initialIntervalStyle={activeDataset.intervalStyle ?? 'inclusive'}
            allowReplaceCurrent={activeDataset.mode === 'grouped'}
            onClose={() => setAutoGroupOpen(false)}
            onCreateGroupedDataset={handleApplyAutoGroup}
          />

          {/* Paste modal */}
          <PasteDataModal
            open={pasteOpen}
            mode={activeDataset.mode}
            hasExistingData={hasAnyData(activeDataset.rows)}
            onClose={() => setPasteOpen(false)}
            onApply={handleModalPasteApply}
          />

          {/* Rename modal */}
          <Modal
            open={renameOpen}
            title="Rename dataset"
            onClose={() => setRenameOpen(false)}
            maxWidthClass="max-w-sm"
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setRenameOpen(false)}
                  className="inline-flex items-center justify-center px-4 min-h-[40px] text-sm font-semibold border control-surface cursor-pointer"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-strong-border)',
                    color: 'var(--color-text)',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!renameDraft.trim()}
                  onClick={handleConfirmRename}
                  className="inline-flex items-center justify-center px-4 min-h-[40px] text-sm font-semibold control-surface disabled:opacity-45 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--color-primary)',
                    color: 'var(--color-primary-text)',
                  }}
                >
                  Save name
                </button>
              </>
            }
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleConfirmRename();
              }}
              className="flex flex-col gap-2"
            >
              <label htmlFor="rename-dataset-input" className="text-xs font-bold">
                Dataset name
              </label>
              <input
                id="rename-dataset-input"
                type="text"
                value={renameDraft}
                maxLength={80}
                onChange={(e) => setRenameDraft(e.target.value)}
                className="w-full px-3 min-h-[42px] text-sm border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              />
            </form>
          </Modal>
        </>
      )}

      {/* Spreadsheet import modal (always mounted so empty projects can import directly) */}
      <ImportSpreadsheetModal
        open={importOpen}
        initialFile={droppedImportFile}
        activeDatasetName={activeDataset?.name ?? null}
        defaultMode={activeDataset?.mode ?? 'raw'}
        onClose={() => {
          setImportOpen(false);
          setDroppedImportFile(null);
        }}
        onConfirmImport={handleConfirmImport}
      />

      {activeDataset ? (
        <SendToGraphModal
          open={sendGraphOpen}
          dataset={activeDataset}
          onClose={() => setSendGraphOpen(false)}
          onSend={({ graphType, linkMode, ogiveStyle }) => {
            sendDatasetToGraph({
              datasetId: activeDataset.id,
              graphType,
              linkMode,
              ogiveStyle,
            });
          }}
        />
      ) : null}
    </div>
  );
}
