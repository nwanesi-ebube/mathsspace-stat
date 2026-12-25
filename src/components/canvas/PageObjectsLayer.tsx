import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Pencil, Trash2 } from 'lucide-react';
import type { MathfieldElement } from 'mathlive';
import { getStorageAdapter } from '../../storage/index.ts';
import { generateId } from '../../storage/projectModel.ts';
import type {
  EquationObject,
  ImageObject,
  LinkObject,
  PageObject,
  PageViewport,
  StoredImageAsset,
  TableObject,
  TextObject,
  ThemePalette,
} from '../../types/index.ts';
import { ensureMathLiveOfflineConfigured } from './mathliveConfig.ts';
import { isSafeLinkUrl } from './ObjectModals.tsx';

const imageDataUrlCache = new Map<string, string>();

/**
 * Reads an image file (from picker, drop, or clipboard paste), stores its bytes
 * in IndexedDB via StorageAdapter, and returns a lightweight ImageObject centred
 * near the current viewport.
 */
export async function importImageFileToStorage(
  file: File,
  projectId: string,
  centreX: number,
  centreY: number,
): Promise<ImageObject> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files can be inserted.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const dims = await new Promise<{ width: number; height: number }>((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth > 0 ? img.naturalWidth : 320,
        height: img.naturalHeight > 0 ? img.naturalHeight : 240,
      });
    };
    img.onerror = () => resolve({ width: 320, height: 240 });
    img.src = dataUrl;
  });

  const assetId = generateId('imgasset');
  const asset: StoredImageAsset = {
    id: assetId,
    projectId,
    name: file.name || 'Pasted image',
    mimeType: file.type || 'image/png',
    size: file.size || dataUrl.length,
    width: dims.width,
    height: dims.height,
    dataUrl,
    createdAt: new Date().toISOString(),
  };

  const adapter = getStorageAdapter();
  await adapter.saveImage(asset);
  imageDataUrlCache.set(asset.id, dataUrl);

  const maxW = 360;
  const maxH = 300;
  const scale = Math.min(1, maxW / dims.width, maxH / dims.height);
  const w = Math.max(80, Math.round(dims.width * scale));
  const h = Math.max(60, Math.round(dims.height * scale));

  return {
    id: generateId('image'),
    kind: 'image',
    imageId: asset.id,
    name: asset.name,
    naturalWidth: dims.width,
    naturalHeight: dims.height,
    x: Math.max(16, Math.round(centreX - w / 2)),
    y: Math.max(16, Math.round(centreY - h / 2)),
    width: w,
    height: h,
    createdAt: asset.createdAt,
  };
}

function MathLiveDisplay({
  latex,
  colour,
  fontSize,
}: {
  latex: string;
  colour: string;
  fontSize: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mfRef = useRef<MathfieldElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const MFE = ensureMathLiveOfflineConfigured();
    const mf = new MFE();
    mf.readOnly = true;
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.tabIndex = -1;
    mf.value = latex;
    mf.style.display = 'inline-block';
    mf.style.background = 'transparent';
    mf.style.border = 'none';
    mf.style.padding = '0';
    mf.style.margin = '0';
    mf.style.pointerEvents = 'none';
    mf.style.color = colour;
    mf.style.fontSize = `${fontSize}px`;
    mf.style.maxWidth = '100%';
    host.innerHTML = '';
    host.appendChild(mf);
    mfRef.current = mf;

    return () => {
      mf.remove();
      mfRef.current = null;
    };
  }, [latex, colour, fontSize]);

  return (
    <div
      ref={hostRef}
      className="flex items-center justify-center w-full h-full overflow-hidden pointer-events-none select-none"
    />
  );
}

function StoredImageView({ obj }: { obj: ImageObject }) {
  const [src, setSrc] = useState<string | null>(() => imageDataUrlCache.get(obj.imageId) ?? null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const cached = imageDataUrlCache.get(obj.imageId);
    if (cached) {
      setSrc(cached);
      setMissing(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const asset = await getStorageAdapter().getImage(obj.imageId);
      if (cancelled) return;
      if (asset?.dataUrl) {
        imageDataUrlCache.set(obj.imageId, asset.dataUrl);
        setSrc(asset.dataUrl);
        setMissing(false);
      } else {
        setMissing(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [obj.imageId]);

  if (missing) {
    return (
      <div
        className="flex items-center justify-center w-full h-full text-xs border border-dashed px-2 text-center"
        style={{
          borderColor: 'var(--color-strong-border)',
          color: 'var(--color-muted-text)',
          backgroundColor: 'var(--color-sidebar)',
        }}
      >
        Image unavailable offline ({obj.name})
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className="flex items-center justify-center w-full h-full text-xs"
        style={{ color: 'var(--color-muted-text)', backgroundColor: 'var(--color-sidebar)' }}
      >
        Loading image…
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={obj.name}
      draggable={false}
      className="w-full h-full object-contain block pointer-events-none select-none"
    />
  );
}

interface PageObjectsLayerProps {
  objects: PageObject[];
  viewport: PageViewport;
  containerWidth: number;
  containerHeight: number;
  selectedObjectId: string | null;
  editingTextId: string | null;
  palette: ThemePalette;
  isDarkTheme: boolean;
  onSelectObject: (id: string | null) => void;
  onStartEditText: (id: string | null) => void;
  onUpdateObject: (id: string, patch: Partial<PageObject>, commitUndo: boolean) => void;
  onOpenEditModal: (obj: PageObject) => void;
  onDeleteObject: (id: string) => void;
}

const TEXT_SIZES = [14, 16, 18, 22, 26, 32];
const QUICK_SWATCHES_LIGHT = ['#1B2430', '#1F4E8C', '#B93A30', '#2E6F40', '#7C3AED'];
const QUICK_SWATCHES_DARK = ['#ECF1EA', '#8FC1FF', '#FF8F80', '#9BC4B2', '#D4A8FF'];

export function PageObjectsLayer({
  objects,
  viewport,
  containerWidth,
  containerHeight,
  selectedObjectId,
  editingTextId,
  palette,
  isDarkTheme,
  onSelectObject,
  onStartEditText,
  onUpdateObject,
  onOpenEditModal,
  onDeleteObject,
}: PageObjectsLayerProps) {
  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    moved: boolean;
  } | null>(null);

  const [draftTransform, setDraftTransform] = useState<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  if (objects.length === 0 || containerWidth <= 0 || containerHeight <= 0) {
    return null;
  }

  const swatches = isDarkTheme ? QUICK_SWATCHES_DARK : QUICK_SWATCHES_LIGHT;
  const z = Math.max(0.1, viewport.zoom);

  const beginDrag = (
    event: React.PointerEvent,
    obj: PageObject,
    mode: 'move' | 'resize',
  ) => {
    event.stopPropagation();
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    onSelectObject(obj.id);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dragRef.current = {
      id: obj.id,
      mode,
      startClientX: event.clientX,
      startClientY: event.clientY,
      origX: obj.x,
      origY: obj.y,
      origW: obj.width,
      origH: obj.height,
      moved: false,
    };
    setDraftTransform({
      id: obj.id,
      x: obj.x,
      y: obj.y,
      width: obj.width,
      height: obj.height,
    });
  };

  const handleDragMove = (event: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    event.stopPropagation();
    const dx = (event.clientX - d.startClientX) / z;
    const dy = (event.clientY - d.startClientY) / z;
    if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) {
      d.moved = true;
    }
    if (d.mode === 'move') {
      setDraftTransform({
        id: d.id,
        x: Math.round(d.origX + dx),
        y: Math.round(d.origY + dy),
        width: d.origW,
        height: d.origH,
      });
    } else {
      setDraftTransform({
        id: d.id,
        x: d.origX,
        y: d.origY,
        width: Math.max(60, Math.round(d.origW + dx)),
        height: Math.max(36, Math.round(d.origH + dy)),
      });
    }
  };

  const endDrag = (event: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    event.stopPropagation();
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    const finalDraft = draftTransform;
    dragRef.current = null;
    setDraftTransform(null);
    if (d.moved && finalDraft && finalDraft.id === d.id) {
      onUpdateObject(
        d.id,
        {
          x: finalDraft.x,
          y: finalDraft.y,
          width: finalDraft.width,
          height: finalDraft.height,
        },
        true,
      );
    }
  };

  return (
    <div
      className="absolute inset-0 overflow-hidden pointer-events-none"
      aria-label="Page objects layer"
    >
      <div
        className="absolute top-0 left-0 origin-top-left pointer-events-none"
        style={{
          transform: `translate(${containerWidth / 2}px, ${containerHeight / 2}px) scale(${z}) translate(${-viewport.panX}px, ${-viewport.panY}px)`,
        }}
      >
        {objects.map((obj) => {
          const isSelected = selectedObjectId === obj.id;
          const isEditingText = obj.kind === 'text' && editingTextId === obj.id;
          const draft = draftTransform?.id === obj.id ? draftTransform : null;
          const x = draft?.x ?? obj.x;
          const y = draft?.y ?? obj.y;
          const w = draft?.width ?? obj.width;
          const h = draft?.height ?? obj.height;

          const invScale = 1 / z;

          return (
            <div
              key={obj.id}
              data-page-object="true"
              data-object-kind={obj.kind}
              style={{
                position: 'absolute',
                left: `${x}px`,
                top: `${y}px`,
                width: `${w}px`,
                height: `${h}px`,
                pointerEvents: 'auto',
                outline: isSelected ? `${2 * invScale}px solid ${palette.primary}` : 'none',
                outlineOffset: `${2 * invScale}px`,
                borderRadius: '2px',
              }}
              onPointerDown={(e) => {
                if (isEditingText) {
                  e.stopPropagation();
                  return;
                }
                beginDrag(e, obj, 'move');
              }}
              onPointerMove={handleDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (obj.kind === 'text') {
                  onStartEditText(obj.id);
                } else if (obj.kind === 'equation' || obj.kind === 'table' || obj.kind === 'link') {
                  onOpenEditModal(obj);
                }
              }}
              onContextMenu={(e) => {
                // Keep normal browser context menu inside editable text boxes.
                if (isEditingText) {
                  e.stopPropagation();
                }
              }}
            >
              {/* Object content by kind */}
              {obj.kind === 'text' ? (
                <TextObjectContent
                  obj={obj}
                  editing={isEditingText}
                  onCommit={(text) => {
                    onUpdateObject(obj.id, { text }, true);
                  }}
                  onDone={() => onStartEditText(null)}
                />
              ) : obj.kind === 'equation' ? (
                <EquationObjectContent obj={obj} />
              ) : obj.kind === 'image' ? (
                <StoredImageView obj={obj} />
              ) : obj.kind === 'table' ? (
                <TableObjectContent obj={obj} />
              ) : (
                <LinkObjectContent obj={obj} />
              )}

              {/* Contextual floating controls for the selected object */}
              {isSelected ? (
                <>
                  <div
                    className="absolute left-0 flex items-center gap-1 border px-1.5 py-0.5 panel-surface whitespace-nowrap"
                    style={{
                      bottom: '100%',
                      marginBottom: `${6 * invScale}px`,
                      transformOrigin: 'left bottom',
                      transform: `scale(${Math.max(0.75, Math.min(1.6, invScale))})`,
                      backgroundColor: 'var(--color-surface)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                      zIndex: 20,
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    {obj.kind === 'text' ? (
                      <>
                        <select
                          aria-label="Text size"
                          value={obj.fontSize}
                          onChange={(e) =>
                            onUpdateObject(obj.id, { fontSize: Number(e.target.value) }, true)
                          }
                          className="text-xs bg-transparent border px-1 min-h-[26px] control-surface"
                          style={{ borderColor: 'var(--color-border)' }}
                        >
                          {TEXT_SIZES.map((sz) => (
                            <option key={sz} value={sz}>
                              {sz}px
                            </option>
                          ))}
                        </select>
                        {swatches.slice(0, 4).map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Text colour ${hex}`}
                            onClick={() => onUpdateObject(obj.id, { colour: hex }, true)}
                            className="w-5 h-5 border cursor-pointer shrink-0"
                            style={{
                              backgroundColor: hex,
                              borderColor: 'var(--color-strong-border)',
                              borderRadius: '3px',
                            }}
                          />
                        ))}
                        <input
                          type="color"
                          aria-label="Custom text colour"
                          value={obj.colour}
                          onChange={(e) =>
                            onUpdateObject(obj.id, { colour: e.target.value }, true)
                          }
                          className="w-5 h-5 cursor-pointer shrink-0"
                        />
                      </>
                    ) : null}

                    {obj.kind !== 'image' ? (
                      <button
                        type="button"
                        aria-label={`Edit ${obj.kind}`}
                        title={`Edit ${obj.kind}`}
                        onClick={() => {
                          if (obj.kind === 'text') {
                            onStartEditText(obj.id);
                          } else {
                            onOpenEditModal(obj);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-1.5 min-h-[26px] text-xs font-semibold cursor-pointer hover:bg-[var(--color-hover-surface)] control-surface"
                      >
                        <Pencil size={12} aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      aria-label={`Delete ${obj.kind}`}
                      title={`Delete ${obj.kind}`}
                      onClick={() => onDeleteObject(obj.id)}
                      className="inline-flex items-center justify-center min-w-[26px] min-h-[26px] cursor-pointer hover:bg-[var(--color-hover-surface)] control-surface"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>

                  {/* Bottom-right resize handle */}
                  <div
                    role="separator"
                    aria-label={`Resize ${obj.kind}`}
                    title="Drag to resize"
                    onPointerDown={(e) => beginDrag(e, obj, 'resize')}
                    onPointerMove={handleDragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className="absolute border cursor-nwse-resize"
                    style={{
                      width: `${14 * invScale}px`,
                      height: `${14 * invScale}px`,
                      right: `${-7 * invScale}px`,
                      bottom: `${-7 * invScale}px`,
                      backgroundColor: palette.primary,
                      borderColor: palette.surface,
                      borderWidth: `${2 * invScale}px`,
                      borderRadius: '2px',
                    }}
                  />
                </>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TextObjectContent({
  obj,
  editing,
  onCommit,
  onDone,
}: {
  obj: TextObject;
  editing: boolean;
  onCommit: (text: string) => void;
  onDone: () => void;
}) {
  const [val, setVal] = useState(obj.text);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setVal(obj.text);
  }, [obj.text]);

  useEffect(() => {
    if (editing && taRef.current) {
      taRef.current.focus();
      taRef.current.select();
    }
  }, [editing]);

  if (editing) {
    return (
      <textarea
        ref={taRef}
        value={val}
        aria-label="Edit text box"
        onChange={(e) => setVal(e.target.value)}
        onBlur={() => {
          if (val !== obj.text) onCommit(val);
          onDone();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            if (val !== obj.text) onCommit(val);
            onDone();
          }
        }}
        className="w-full h-full p-2 resize-none border focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
        style={{
          fontSize: `${obj.fontSize}px`,
          color: obj.colour,
          backgroundColor: 'var(--color-page)',
          borderColor: 'var(--color-primary)',
          lineHeight: 1.35,
        }}
      />
    );
  }

  return (
    <div
      className="w-full h-full p-2 whitespace-pre-wrap break-words overflow-hidden cursor-move select-none"
      style={{
        fontSize: `${obj.fontSize}px`,
        color: obj.colour,
        lineHeight: 1.35,
      }}
    >
      {obj.text || 'Double-click to type…'}
    </div>
  );
}

function EquationObjectContent({ obj }: { obj: EquationObject }) {
  return (
    <div
      className="w-full h-full flex items-center justify-center p-1 cursor-move"
      title="Double-click to edit equation"
    >
      <MathLiveDisplay latex={obj.latex} colour={obj.colour} fontSize={obj.fontSize} />
    </div>
  );
}

function TableObjectContent({ obj }: { obj: TableObject }) {
  return (
    <div className="w-full h-full overflow-hidden cursor-move select-none">
      <table
        className="w-full h-full border-collapse table-fixed"
        style={{
          fontSize: `${obj.fontSize}px`,
          color: obj.colour,
          backgroundColor: 'var(--color-page)',
        }}
      >
        <tbody>
          {obj.cells.map((row, r) => (
            <tr key={r}>
              {row.map((cell, c) => (
                <td
                  key={c}
                  className="border px-2 py-1 truncate"
                  style={{
                    borderColor: 'var(--color-strong-border)',
                    backgroundColor: r === 0 ? 'var(--color-sidebar)' : 'transparent',
                    fontWeight: r === 0 ? 700 : 400,
                  }}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LinkObjectContent({ obj }: { obj: LinkObject }) {
  const safe = isSafeLinkUrl(obj.url);
  if (!safe) {
    return (
      <div className="w-full h-full flex items-center px-2 text-xs" style={{ color: 'var(--color-accent)' }}>
        Invalid link
      </div>
    );
  }
  return (
    <div
      className="w-full h-full flex items-center gap-1.5 px-2.5 border control-surface cursor-move overflow-hidden"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-border)',
      }}
    >
      <a
        href={obj.url}
        target="_blank"
        rel="noopener noreferrer"
        onPointerDown={(e) => e.stopPropagation()}
        className="inline-flex items-center gap-1.5 text-sm font-semibold underline truncate"
        style={{ color: obj.colour }}
        title={`Opens ${obj.url} in a new tab`}
      >
        <ExternalLink size={14} className="shrink-0" aria-hidden="true" />
        <span className="truncate">{obj.label}</span>
      </a>
    </div>
  );
}
