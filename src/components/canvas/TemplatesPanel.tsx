import { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import {
  DEFAULT_CUSTOM_TEMPLATE,
  PAGE_SIZE_PRESETS,
  TEMPLATE_META_LIST,
  computePageDimensions,
  drawTemplateLayer,
  findOutOfBoundsContent,
} from '../../engines/ink/templates.ts';
import type {
  CustomTemplateConfig,
  PageOrientation,
  PageSizePreset,
  PageTemplate,
  ProjectCanvasPage,
  ThemePalette,
} from '../../types/index.ts';

interface TemplatesPanelProps {
  page: ProjectCanvasPage;
  palette: ThemePalette;
  onClose: () => void;
  onApplyTemplate: (template: PageTemplate, customTemplate?: CustomTemplateConfig) => void;
  onApplyPageSize: (
    preset: PageSizePreset,
    orientation: PageOrientation,
    width: number,
    height: number,
  ) => void;
}

const TEMPLATE_GROUPS: { id: 'writing' | 'grids' | 'maths' | 'custom'; label: string }[] = [
  { id: 'writing', label: 'Writing paper' },
  { id: 'grids', label: 'Grids & dot paper' },
  { id: 'maths', label: 'Mathematics' },
  { id: 'custom', label: 'Custom' },
];

const SIZE_PRESETS: PageSizePreset[] = ['A4', 'A3', '16:9', 'custom'];

function TemplatePreviewThumb({
  template,
  customTemplate,
  palette,
}: {
  template: PageTemplate;
  customTemplate?: CustomTemplateConfig;
  palette: ThemePalette;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.scale(0.25, 0.25);
    drawTemplateLayer(
      ctx,
      { width: w * 4, height: h * 4, template, customTemplate },
      palette,
    );
    ctx.restore();
  }, [template, customTemplate, palette]);

  return (
    <canvas
      ref={ref}
      width={68}
      height={88}
      aria-hidden="true"
      className="block w-full h-[64px] object-cover border"
      style={{ borderColor: 'var(--color-border)', borderRadius: '2px' }}
    />
  );
}

export function TemplatesPanel({
  page,
  palette,
  onClose,
  onApplyTemplate,
  onApplyPageSize,
}: TemplatesPanelProps) {
  const custom = page.customTemplate ?? DEFAULT_CUSTOM_TEMPLATE;
  const preset = page.pageSizePreset ?? 'A4';
  const orientation = page.orientation ?? 'portrait';

  const [customW, setCustomW] = useState(String(page.width));
  const [customH, setCustomH] = useState(String(page.height));
  const customWId = useId();
  const customHId = useId();
  const patternId = useId();
  const spacingId = useId();

  useEffect(() => {
    setCustomW(String(page.width));
    setCustomH(String(page.height));
  }, [page.id, page.width, page.height]);

  const outOfBounds = findOutOfBoundsContent(page, page.width, page.height);

  const handleSelectPreset = (nextPreset: PageSizePreset) => {
    const dims = computePageDimensions(
      nextPreset,
      orientation,
      Number(customW) || page.width,
      Number(customH) || page.height,
    );
    onApplyPageSize(nextPreset, orientation, dims.width, dims.height);
  };

  const handleSelectOrientation = (nextOrientation: PageOrientation) => {
    const dims =
      preset === 'custom'
        ? {
            width: nextOrientation === 'landscape' ? Math.max(page.width, page.height) : Math.min(page.width, page.height),
            height: nextOrientation === 'landscape' ? Math.min(page.width, page.height) : Math.max(page.width, page.height),
          }
        : computePageDimensions(preset, nextOrientation);
    onApplyPageSize(preset, nextOrientation, dims.width, dims.height);
  };

  const handleApplyCustomDims = () => {
    const dims = computePageDimensions('custom', orientation, Number(customW), Number(customH));
    onApplyPageSize('custom', orientation, dims.width, dims.height);
  };

  const updateCustom = (patch: Partial<CustomTemplateConfig>) => {
    onApplyTemplate('custom', { ...custom, ...patch });
  };

  return (
    <aside
      aria-label="Page templates and size"
      className="flex flex-col w-[276px] max-w-[85vw] border-l shrink-0 min-h-0 overflow-y-auto p-3 gap-4"
      style={{
        backgroundColor: 'var(--color-sidebar)',
        borderColor: 'var(--color-border)',
        color: 'var(--color-text)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold">Templates & page size</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close templates panel"
          className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] control-surface cursor-pointer hover:bg-[var(--color-hover-surface)]"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <p className="text-xs leading-snug -mt-2" style={{ color: 'var(--color-muted-text)' }}>
        Templates sit on their own layer so erasing cannot remove them. Changing template or size never deletes your work.
      </p>

      {/* Out-of-bounds warning */}
      {outOfBounds.total > 0 ? (
        <div
          role="alert"
          className="flex items-start gap-2 p-2.5 text-xs border control-surface"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-accent)',
            color: 'var(--color-text)',
          }}
        >
          <AlertTriangle
            size={15}
            className="shrink-0 mt-0.5"
            style={{ color: 'var(--color-accent)' }}
            aria-hidden="true"
          />
          <p className="leading-snug">
            <strong>{outOfBounds.total}</strong>{' '}
            {outOfBounds.total === 1 ? 'item extends' : 'items extend'} outside the current page boundary ({page.width} × {page.height}). Nothing was deleted — enlarge the page or switch orientation to bring everything inside.
          </p>
        </div>
      ) : null}

      {/* Page size & orientation */}
      <section className="flex flex-col gap-2 border-b pb-3" style={{ borderColor: 'var(--color-border)' }}>
        <h3 className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--color-muted-text)' }}>
          Page size
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          {SIZE_PRESETS.map((p) => {
            const active = preset === p;
            const title = p === 'custom' ? 'Custom dimensions' : PAGE_SIZE_PRESETS[p].label;
            return (
              <button
                key={p}
                type="button"
                aria-pressed={active}
                title={title}
                onClick={() => handleSelectPreset(p)}
                className="min-h-[34px] px-2 text-xs font-semibold border control-surface cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--color-primary)' : 'var(--color-surface)',
                  color: active ? 'var(--color-primary-text)' : 'var(--color-text)',
                  borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                }}
              >
                {p === 'custom' ? 'Custom' : p}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-1.5 mt-0.5">
          {(['portrait', 'landscape'] as const).map((o) => {
            const active = orientation === o;
            return (
              <button
                key={o}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectOrientation(o)}
                className="min-h-[34px] px-2 text-xs font-semibold border control-surface cursor-pointer capitalize"
                style={{
                  backgroundColor: active ? 'var(--color-hover-surface)' : 'var(--color-surface)',
                  color: 'var(--color-text)',
                  borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                }}
              >
                {o}
              </button>
            );
          })}
        </div>

        {preset === 'custom' ? (
          <div className="flex flex-col gap-1.5 pt-1 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <label htmlFor={customWId} className="flex flex-col gap-0.5 font-semibold">
                <span>Width (px)</span>
                <input
                  id={customWId}
                  type="number"
                  min={200}
                  max={4000}
                  value={customW}
                  onChange={(e) => setCustomW(e.target.value)}
                  className="min-h-[32px] px-2 border control-surface tabular-nums"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-strong-border)',
                  }}
                />
              </label>
              <label htmlFor={customHId} className="flex flex-col gap-0.5 font-semibold">
                <span>Height (px)</span>
                <input
                  id={customHId}
                  type="number"
                  min={200}
                  max={4000}
                  value={customH}
                  onChange={(e) => setCustomH(e.target.value)}
                  className="min-h-[32px] px-2 border control-surface tabular-nums"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-strong-border)',
                  }}
                />
              </label>
            </div>
            <button
              type="button"
              onClick={handleApplyCustomDims}
              className="min-h-[34px] px-3 text-xs font-semibold control-surface cursor-pointer"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
              }}
            >
              Apply custom size
            </button>
          </div>
        ) : (
          <p className="text-xs tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
            Current: {page.width} × {page.height} px
          </p>
        )}
      </section>

      {/* Template groups */}
      {TEMPLATE_GROUPS.map((group) => {
        const items = TEMPLATE_META_LIST.filter((t) => t.group === group.id);
        return (
          <section key={group.id} className="flex flex-col gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--color-muted-text)' }}>
              {group.label}
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              {items.map((tpl) => {
                const active = page.template === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    aria-pressed={active}
                    title={tpl.description}
                    onClick={() =>
                      onApplyTemplate(tpl.id, tpl.id === 'custom' ? custom : page.customTemplate)
                    }
                    className="flex flex-col gap-1 p-1.5 text-left border control-surface cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--color-hover-surface)' : 'var(--color-surface)',
                      borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                      boxShadow: active ? '0 0 0 1px var(--color-primary)' : 'none',
                    }}
                  >
                    <TemplatePreviewThumb
                      template={tpl.id}
                      customTemplate={tpl.id === 'custom' ? custom : undefined}
                      palette={palette}
                    />
                    <span className="text-[11px] font-semibold leading-tight truncate w-full">
                      {tpl.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}

      {/* Custom template editor */}
      {page.template === 'custom' ? (
        <section
          className="flex flex-col gap-2.5 p-2.5 border control-surface text-xs"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
          }}
        >
          <h3 className="font-bold">Custom template settings</h3>

          <label htmlFor={patternId} className="flex flex-col gap-1 font-semibold">
            <span>Pattern</span>
            <select
              id={patternId}
              value={custom.pattern}
              onChange={(e) =>
                updateCustom({ pattern: e.target.value as CustomTemplateConfig['pattern'] })
              }
              className="min-h-[34px] px-2 border control-surface"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
              }}
            >
              <option value="blank">Blank</option>
              <option value="ruled">Ruled lines</option>
              <option value="grid">Square grid</option>
              <option value="dotted">Dotted</option>
              <option value="isometric">Isometric</option>
            </select>
          </label>

          <label htmlFor={spacingId} className="flex flex-col gap-1 font-semibold">
            <span className="flex justify-between">
              <span>Spacing</span>
              <span className="tabular-nums">{custom.spacing} px</span>
            </span>
            <input
              id={spacingId}
              type="range"
              min={12}
              max={120}
              step={2}
              value={custom.spacing}
              onChange={(e) => updateCustom({ spacing: Number(e.target.value) })}
            />
          </label>

          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col items-start gap-1 font-semibold">
              <span>Page</span>
              <input
                type="color"
                aria-label="Custom background colour"
                value={custom.backgroundColour}
                onChange={(e) => updateCustom({ backgroundColour: e.target.value })}
                className="w-full h-8 cursor-pointer"
              />
            </label>
            <label className="flex flex-col items-start gap-1 font-semibold">
              <span>Lines</span>
              <input
                type="color"
                aria-label="Custom line colour"
                value={custom.lineColour}
                onChange={(e) => updateCustom({ lineColour: e.target.value })}
                className="w-full h-8 cursor-pointer"
              />
            </label>
            <label className="flex flex-col items-start gap-1 font-semibold">
              <span>Margin</span>
              <input
                type="color"
                aria-label="Custom margin accent colour"
                value={custom.accentColour}
                onChange={(e) => updateCustom({ accentColour: e.target.value })}
                className="w-full h-8 cursor-pointer"
              />
            </label>
          </div>
        </section>
      ) : null}
    </aside>
  );
}
