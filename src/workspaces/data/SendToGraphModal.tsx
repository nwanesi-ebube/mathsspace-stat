import { AlertTriangle, LineChart, Send } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../components/Modal.tsx';
import {
  computeGraphFromDataset,
  createDefaultGraphConfig,
} from '../../engines/graphs/compute.ts';
import {
  GRAPH_TYPE_META,
  type GraphLinkMode,
  type GraphType,
  type OgiveCurveStyle,
} from '../../engines/graphs/types.ts';
import { useSettings } from '../../settings/SettingsContext.tsx';
import type { ProjectDataset } from '../../types/index.ts';
import { SpecialChartsSvg } from '../graph/SpecialChartsSvg.tsx';
import { StatisticalGraphSvg } from '../graph/StatisticalGraphSvg.tsx';

interface SendToGraphModalProps {
  open: boolean;
  dataset: ProjectDataset;
  onClose: () => void;
  onSend: (options: {
    graphType: GraphType;
    linkMode: GraphLinkMode;
    ogiveStyle: OgiveCurveStyle;
  }) => void;
}

function defaultGraphTypeForMode(mode: ProjectDataset['mode']): GraphType {
  if (mode === 'grouped') return 'histogram';
  if (mode === 'paired') return 'scatter';
  return 'bar';
}

export function SendToGraphModal({
  open,
  dataset,
  onClose,
  onSend,
}: SendToGraphModalProps) {
  const { palette, settings } = useSettings();
  const [graphType, setGraphType] = useState<GraphType>(() =>
    defaultGraphTypeForMode(dataset.mode),
  );
  const [linkMode, setLinkMode] = useState<GraphLinkMode>('linked');
  const [ogiveStyle, setOgiveStyle] = useState<OgiveCurveStyle>('smooth');

  useEffect(() => {
    if (open) {
      setGraphType(defaultGraphTypeForMode(dataset.mode));
      setLinkMode('linked');
    }
  }, [open, dataset.id, dataset.mode]);

  const series = useMemo(
    () => computeGraphFromDataset(dataset, graphType),
    [dataset, graphType],
  );

  const previewConfig = useMemo(
    () =>
      createDefaultGraphConfig({
        graphType,
        mode: 'auto',
        datasetId: dataset.id,
        linkMode,
        ogiveStyle,
      }),
    [dataset.id, graphType, linkMode, ogiveStyle],
  );

  return (
    <Modal
      open={open}
      title={`Graph preview — ${dataset.name}`}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 min-h-[40px] text-sm font-semibold border control-surface cursor-pointer"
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
            disabled={!series.ok}
            onClick={() => {
              onSend({ graphType, linkMode, ogiveStyle });
              onClose();
            }}
            className="inline-flex items-center gap-2 px-4 min-h-[40px] text-sm font-semibold control-surface disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <Send size={15} aria-hidden="true" />
            <span>Send to Graph Studio</span>
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="preview-graph-type" className="text-xs font-bold">
              Graph type
            </label>
            <select
              id="preview-graph-type"
              value={graphType}
              onChange={(e) => setGraphType(e.target.value as GraphType)}
              className="px-3 min-h-[40px] text-xs font-semibold border control-surface"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              {GRAPH_TYPE_META.map((meta) => (
                <option key={meta.id} value={meta.id}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-xs font-bold">Data link</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(['linked', 'frozen'] as GraphLinkMode[]).map((lm) => (
                <button
                  key={lm}
                  type="button"
                  aria-pressed={linkMode === lm}
                  onClick={() => setLinkMode(lm)}
                  className="min-h-[40px] text-xs font-semibold border control-surface cursor-pointer"
                  style={{
                    backgroundColor:
                      linkMode === lm ? 'var(--color-primary)' : 'var(--color-background)',
                    borderColor:
                      linkMode === lm ? 'var(--color-primary)' : 'var(--color-strong-border)',
                    color:
                      linkMode === lm ? 'var(--color-primary-text)' : 'var(--color-text)',
                  }}
                >
                  {lm === 'linked' ? 'Linked (live)' : 'Frozen copy'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {graphType === 'ogive-less-than' || graphType === 'ogive-greater-than' ? (
          <div className="flex items-center gap-2 text-xs">
            <span className="font-bold">Curve:</span>
            {(['smooth', 'straight'] as OgiveCurveStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                aria-pressed={ogiveStyle === style}
                onClick={() => setOgiveStyle(style)}
                className="px-3 min-h-[34px] font-semibold border control-surface cursor-pointer"
                style={{
                  backgroundColor:
                    ogiveStyle === style ? 'var(--color-primary)' : 'var(--color-background)',
                  borderColor:
                    ogiveStyle === style ? 'var(--color-primary)' : 'var(--color-strong-border)',
                  color:
                    ogiveStyle === style ? 'var(--color-primary-text)' : 'var(--color-text)',
                }}
              >
                {style === 'smooth' ? 'Smooth (monotone)' : 'Straight'}
              </button>
            ))}
          </div>
        ) : null}

        {series.ok ? (
          <div className="flex flex-col gap-2">
            {series.warnings.map((w, i) => (
              <p
                key={i}
                className="text-xs px-3 py-2 border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-primary)',
                }}
              >
                {w}
              </p>
            ))}
            <div className="overflow-x-auto">
              {graphType === 'pie' ||
              graphType === 'pictogram' ||
              graphType === 'scatter' ||
              graphType === 'box-plot' ? (
                <SpecialChartsSvg
                  config={previewConfig}
                  series={series}
                  palette={palette}
                  pixelsPerCm={settings.pixelsPerCm}
                  compact
                />
              ) : (
                <StatisticalGraphSvg
                  config={previewConfig}
                  series={series}
                  palette={palette}
                  pixelsPerCm={settings.pixelsPerCm}
                  compact
                />
              )}
            </div>
          </div>
        ) : (
          <div
            role="alert"
            className="border p-4 control-surface flex items-start gap-3"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-strong-border)',
            }}
          >
            <AlertTriangle size={18} className="shrink-0 mt-0.5" style={{ color: 'var(--color-accent)' }} />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-bold">{series.errorReason}</p>
              {series.errorTip ? (
                <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
                  {series.errorTip}
                </p>
              ) : null}
            </div>
          </div>
        )}

        <p className="text-[11px] flex items-center gap-1.5" style={{ color: 'var(--color-muted-text)' }}>
          <LineChart size={12} aria-hidden="true" />
          <span>Opens a new graph page in Graph Studio without altering your dataset.</span>
        </p>
      </div>
    </Modal>
  );
}
