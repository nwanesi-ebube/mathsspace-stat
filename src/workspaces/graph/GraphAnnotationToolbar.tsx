import {
  ArrowUpRight,
  Circle,
  Crosshair,
  Eraser,
  Eye,
  EyeOff,
  Hand,
  Highlighter,
  Lasso,
  MapPin,
  Minus,
  MoreHorizontal,
  MousePointer2,
  Move,
  PenTool,
  Pencil,
  Redo2,
  Ruler,
  SeparatorHorizontal,
  SeparatorVertical,
  Square,
  Tag,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { GraphToolId } from '../../engines/graphs/types.ts';

interface ToolDef {
  id: GraphToolId;
  label: string;
  short: string;
  icon: ReactNode;
  group: 'nav' | 'draw';
}

const TOOLS: ToolDef[] = [
  { id: 'pointer', label: 'Pointer (inspect coordinates)', short: 'Pointer', icon: <MousePointer2 size={14} />, group: 'nav' },
  { id: 'select', label: 'Select / move annotations & labels', short: 'Select', icon: <MousePointer2 size={14} className="fill-current opacity-70" />, group: 'nav' },
  { id: 'lasso', label: 'Lasso select annotations', short: 'Lasso', icon: <Lasso size={14} />, group: 'nav' },
  { id: 'pan', label: 'Pan view', short: 'Pan', icon: <Hand size={14} />, group: 'nav' },
  { id: 'zoom', label: 'Zoom (click or drag box to zoom to selection)', short: 'Zoom', icon: <ZoomIn size={14} />, group: 'nav' },
  { id: 'move-axes', label: 'Move axes (drag unlocked x or y axis)', short: 'Move axes', icon: <Move size={14} />, group: 'nav' },

  { id: 'text', label: 'Text annotation', short: 'Text', icon: <Type size={14} />, group: 'draw' },
  { id: 'pen', label: 'Pen', short: 'Pen', icon: <PenTool size={14} />, group: 'draw' },
  { id: 'pencil', label: 'Pencil', short: 'Pencil', icon: <Pencil size={14} />, group: 'draw' },
  { id: 'highlighter', label: 'Highlighter', short: 'Highlight', icon: <Highlighter size={14} />, group: 'draw' },
  { id: 'line', label: 'Line', short: 'Line', icon: <Minus size={14} className="-rotate-45" />, group: 'draw' },
  { id: 'arrow', label: 'Arrow', short: 'Arrow', icon: <ArrowUpRight size={14} />, group: 'draw' },
  { id: 'horizontal', label: 'Horizontal guide line', short: 'H-line', icon: <SeparatorHorizontal size={14} />, group: 'draw' },
  { id: 'vertical', label: 'Vertical guide line', short: 'V-line', icon: <SeparatorVertical size={14} />, group: 'draw' },
  { id: 'dashed', label: 'Dashed line', short: 'Dashed', icon: <MoreHorizontal size={14} />, group: 'draw' },
  { id: 'rectangle', label: 'Rectangle', short: 'Rect', icon: <Square size={14} />, group: 'draw' },
  { id: 'circle', label: 'Circle', short: 'Circle', icon: <Circle size={14} />, group: 'draw' },
  { id: 'ellipse', label: 'Ellipse', short: 'Ellipse', icon: <Circle size={14} className="scale-x-125" />, group: 'draw' },
  { id: 'measurement-guide', label: 'Measurement guide (Δx, Δy, distance)', short: 'Measure', icon: <Ruler size={14} />, group: 'draw' },
  { id: 'coordinate-marker', label: 'Coordinate marker (x, y)', short: 'Coord', icon: <MapPin size={14} />, group: 'draw' },
  { id: 'point-marker', label: 'Point marker', short: 'Point', icon: <Crosshair size={14} />, group: 'draw' },
  { id: 'label', label: 'Callout label', short: 'Label', icon: <Tag size={14} />, group: 'draw' },
  { id: 'eraser', label: 'Annotation eraser', short: 'Erase', icon: <Eraser size={14} />, group: 'draw' },
];

const QUICK_COLOURS = ['#1F4E8C', '#B93A30', '#1F5E5B', '#B85D19', '#6E4F8C', '#1C1B18'];

interface GraphAnnotationToolbarProps {
  activeTool: GraphToolId;
  onToolChange: (tool: GraphToolId) => void;
  colour: string;
  onColourChange: (colour: string) => void;
  thickness: number;
  onThicknessChange: (thickness: number) => void;
  opacity: number;
  onOpacityChange: (opacity: number) => void;
  annotationsVisible: boolean;
  onToggleVisible: () => void;
  annotationCount: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClearAnnotations: () => void;
}

export function GraphAnnotationToolbar({
  activeTool,
  onToolChange,
  colour,
  onColourChange,
  thickness,
  onThicknessChange,
  opacity,
  onOpacityChange,
  annotationsVisible,
  onToggleVisible,
  annotationCount,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClearAnnotations,
}: GraphAnnotationToolbarProps) {
  const navTools = TOOLS.filter((t) => t.group === 'nav');
  const drawTools = TOOLS.filter((t) => t.group === 'draw');

  const renderBtn = (tool: ToolDef) => {
    const active = activeTool === tool.id;
    return (
      <button
        key={tool.id}
        type="button"
        title={tool.label}
        aria-label={tool.label}
        aria-pressed={active}
        onClick={() => onToolChange(tool.id)}
        className="inline-flex items-center gap-1 px-2 min-h-[30px] text-[11px] font-semibold border control-surface cursor-pointer whitespace-nowrap"
        style={{
          backgroundColor: active ? 'var(--color-primary)' : 'var(--color-surface)',
          borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
          color: active ? 'var(--color-primary-text)' : 'var(--color-text)',
        }}
      >
        {tool.icon}
        <span className="hidden xl:inline">{tool.short}</span>
      </button>
    );
  };

  return (
    <div
      role="toolbar"
      aria-label="Graph navigation and annotation tools"
      className="flex flex-col gap-1.5 px-3 py-2 border-b"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-border)',
      }}
    >
      {/* Row 1: Navigation + Drawing tools */}
      <div className="flex flex-wrap items-center gap-1">
        <div className="flex flex-wrap items-center gap-1 pr-2 mr-1 border-r" style={{ borderColor: 'var(--color-border)' }}>
          {navTools.map(renderBtn)}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {drawTools.map(renderBtn)}
        </div>
      </div>

      {/* Row 2: Style controls (colour, thickness, transparency) + visibility + history + clear */}
      <div className="flex flex-wrap items-center gap-3 text-[11px]">
        {/* Colours */}
        <div className="flex items-center gap-1">
          <span className="font-semibold" style={{ color: 'var(--color-muted-text)' }}>
            Colour
          </span>
          {QUICK_COLOURS.map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={`Annotation colour ${hex}`}
              aria-pressed={colour.toUpperCase() === hex.toUpperCase()}
              onClick={() => onColourChange(hex)}
              className="w-5 h-5 rounded-full border cursor-pointer"
              style={{
                backgroundColor: hex,
                borderColor:
                  colour.toUpperCase() === hex.toUpperCase()
                    ? 'var(--color-text)'
                    : 'var(--color-border)',
                boxShadow:
                  colour.toUpperCase() === hex.toUpperCase()
                    ? '0 0 0 1.5px var(--color-background) inset'
                    : 'none',
              }}
            />
          ))}
          <input
            type="color"
            value={colour}
            aria-label="Custom annotation colour"
            onChange={(e) => onColourChange(e.target.value)}
            className="w-6 h-5 border control-surface cursor-pointer p-0"
            style={{ borderColor: 'var(--color-strong-border)' }}
          />
        </div>

        {/* Thickness */}
        <label className="flex items-center gap-1.5">
          <span className="font-semibold" style={{ color: 'var(--color-muted-text)' }}>
            Thickness
          </span>
          <input
            type="range"
            min={1}
            max={12}
            step={0.5}
            value={thickness}
            onChange={(e) => onThicknessChange(Number(e.target.value))}
            className="w-20"
            aria-label="Annotation thickness"
          />
          <span className="tabular-nums w-6">{thickness}</span>
        </label>

        {/* Transparency / Opacity */}
        <label className="flex items-center gap-1.5">
          <span className="font-semibold" style={{ color: 'var(--color-muted-text)' }}>
            Opacity
          </span>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={Math.round(opacity * 100)}
            onChange={(e) => onOpacityChange(Number(e.target.value) / 100)}
            className="w-20"
            aria-label="Annotation opacity"
          />
          <span className="tabular-nums w-9">{Math.round(opacity * 100)}%</span>
        </label>

        <div className="flex items-center gap-1 ml-auto">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo annotation change"
            aria-label="Undo annotation change"
            className="inline-flex items-center gap-1 px-2 min-h-[28px] border control-surface cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            <Undo2 size={13} />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo annotation change"
            aria-label="Redo annotation change"
            className="inline-flex items-center gap-1 px-2 min-h-[28px] border control-surface cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            <Redo2 size={13} />
          </button>
          <button
            type="button"
            onClick={onToggleVisible}
            aria-pressed={!annotationsVisible}
            className="inline-flex items-center gap-1 px-2 min-h-[28px] font-semibold border control-surface cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            {annotationsVisible ? <Eye size={13} /> : <EyeOff size={13} />}
            <span>{annotationsVisible ? 'Hide' : 'Show'}</span>
          </button>
          <button
            type="button"
            disabled={annotationCount === 0}
            onClick={onClearAnnotations}
            className="inline-flex items-center gap-1 px-2 min-h-[28px] font-semibold border control-surface cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-accent)',
            }}
          >
            <Trash2 size={13} />
            <span>Clear annotations</span>
          </button>
        </div>
      </div>
    </div>
  );
}
