import { useEffect, useId, useRef, useState } from 'react';
import { Delete, Eraser } from 'lucide-react';
import type { MathfieldElement } from 'mathlive';
import { Modal } from '../Modal.tsx';
import { ensureMathLiveOfflineConfigured } from './mathliveConfig.ts';

interface PaletteItem {
  label: string;
  latex: string;
  title: string;
}

type PaletteTabId = 'common' | 'matrices' | 'greek' | 'geometry' | 'calculus';

const PALETTE_TABS: { id: PaletteTabId; label: string; items: PaletteItem[] }[] = [
  {
    id: 'common',
    label: 'Common',
    items: [
      { label: 'a/b', latex: '\\frac{#0}{#1}', title: 'Fraction' },
      { label: '√x', latex: '\\sqrt{#0}', title: 'Square root' },
      { label: 'ⁿ√x', latex: '\\sqrt[#0]{#1}', title: 'Nth root' },
      { label: 'xⁿ', latex: '#0^{#1}', title: 'Power / exponent' },
      { label: 'xₙ', latex: '#0_{#1}', title: 'Subscript / index' },
      { label: 'xₙᵐ', latex: '#0_{#1}^{#2}', title: 'Subscript and power' },
      { label: '(x)', latex: '\\left(#0\\right)', title: 'Round brackets' },
      { label: '[x]', latex: '\\left[#0\\right]', title: 'Square brackets' },
      { label: '|x|', latex: '\\left|#0\\right|', title: 'Absolute value' },
      { label: '±', latex: '\\pm', title: 'Plus or minus' },
      { label: '∓', latex: '\\mp', title: 'Minus or plus' },
      { label: 'x²', latex: '#0^2', title: 'Squared' },
      { label: 'x³', latex: '#0^3', title: 'Cubed' },
      { label: 'log', latex: '\\log_{#0}\\left(#1\\right)', title: 'Logarithm' },
      { label: 'ln', latex: '\\ln\\left(#0\\right)', title: 'Natural logarithm' },
      { label: 'sin', latex: '\\sin\\left(#0\\right)', title: 'Sine' },
      { label: 'cos', latex: '\\cos\\left(#0\\right)', title: 'Cosine' },
      { label: 'tan', latex: '\\tan\\left(#0\\right)', title: 'Tangent' },
    ],
  },
  {
    id: 'matrices',
    label: 'Matrices',
    items: [
      {
        label: '2×2 ( )',
        latex: '\\begin{pmatrix}#0&#1\\\\#2&#3\\end{pmatrix}',
        title: '2 by 2 matrix',
      },
      {
        label: '3×3 ( )',
        latex: '\\begin{pmatrix}#0&#1&#2\\\\#3&#4&#5\\\\#6&#7&#8\\end{pmatrix}',
        title: '3 by 3 matrix',
      },
      {
        label: '2×1 ( )',
        latex: '\\begin{pmatrix}#0\\\\#1\\end{pmatrix}',
        title: '2 by 1 column vector',
      },
      {
        label: '3×1 ( )',
        latex: '\\begin{pmatrix}#0\\\\#1\\\\#2\\end{pmatrix}',
        title: '3 by 1 column vector',
      },
      {
        label: '2×2 [ ]',
        latex: '\\begin{bmatrix}#0&#1\\\\#2&#3\\end{bmatrix}',
        title: '2 by 2 square-bracket matrix',
      },
      {
        label: '2×2 | |',
        latex: '\\begin{vmatrix}#0&#1\\\\#2&#3\\end{vmatrix}',
        title: '2 by 2 determinant',
      },
      {
        label: '1×2 ( )',
        latex: '\\begin{pmatrix}#0&#1\\end{pmatrix}',
        title: '1 by 2 row vector',
      },
      {
        label: 'Cases',
        latex: '\\begin{cases}#0&#1\\\\#2&#3\\end{cases}',
        title: 'Piecewise cases',
      },
    ],
  },
  {
    id: 'greek',
    label: 'Greek',
    items: [
      { label: 'α', latex: '\\alpha', title: 'Alpha' },
      { label: 'β', latex: '\\beta', title: 'Beta' },
      { label: 'γ', latex: '\\gamma', title: 'Gamma' },
      { label: 'δ', latex: '\\delta', title: 'Delta' },
      { label: 'ε', latex: '\\varepsilon', title: 'Epsilon' },
      { label: 'θ', latex: '\\theta', title: 'Theta' },
      { label: 'λ', latex: '\\lambda', title: 'Lambda' },
      { label: 'μ', latex: '\\mu', title: 'Mu' },
      { label: 'π', latex: '\\pi', title: 'Pi' },
      { label: 'ρ', latex: '\\rho', title: 'Rho' },
      { label: 'σ', latex: '\\sigma', title: 'Sigma' },
      { label: 'τ', latex: '\\tau', title: 'Tau' },
      { label: 'φ', latex: '\\phi', title: 'Phi' },
      { label: 'ω', latex: '\\omega', title: 'Omega' },
      { label: 'Δ', latex: '\\Delta', title: 'Capital Delta' },
      { label: 'Θ', latex: '\\Theta', title: 'Capital Theta' },
      { label: 'Π', latex: '\\Pi', title: 'Capital Pi' },
      { label: 'Σ', latex: '\\Sigma', title: 'Capital Sigma' },
      { label: 'Ω', latex: '\\Omega', title: 'Capital Omega' },
    ],
  },
  {
    id: 'geometry',
    label: 'Geometry & Logic',
    items: [
      { label: '∠', latex: '\\angle', title: 'Angle' },
      { label: '△', latex: '\\triangle', title: 'Triangle' },
      { label: '⊥', latex: '\\perp', title: 'Perpendicular' },
      { label: '∥', latex: '\\parallel', title: 'Parallel' },
      { label: '°', latex: '^\\circ', title: 'Degrees' },
      { label: '≅', latex: '\\cong', title: 'Congruent' },
      { label: '∼', latex: '\\sim', title: 'Similar' },
      { label: '≤', latex: '\\le', title: 'Less than or equal' },
      { label: '≥', latex: '\\ge', title: 'Greater than or equal' },
      { label: '≠', latex: '\\ne', title: 'Not equal' },
      { label: '≈', latex: '\\approx', title: 'Approximately equal' },
      { label: '≡', latex: '\\equiv', title: 'Identical / congruent mod' },
      { label: '×', latex: '\\times', title: 'Multiply' },
      { label: '÷', latex: '\\div', title: 'Divide' },
      { label: '·', latex: '\\cdot', title: 'Dot product / multiply' },
      { label: '∈', latex: '\\in', title: 'Element of' },
      { label: '∉', latex: '\\notin', title: 'Not an element of' },
      { label: '⊂', latex: '\\subset', title: 'Subset of' },
      { label: '∪', latex: '\\cup', title: 'Union' },
      { label: '∩', latex: '\\cap', title: 'Intersection' },
      { label: '∀', latex: '\\forall', title: 'For all' },
      { label: '∃', latex: '\\exists', title: 'There exists' },
      { label: '⇒', latex: '\\Rightarrow', title: 'Implies' },
      { label: '⇔', latex: '\\Leftrightarrow', title: 'If and only if' },
      { label: '∴', latex: '\\therefore', title: 'Therefore' },
      { label: '∵', latex: '\\because', title: 'Because' },
    ],
  },
  {
    id: 'calculus',
    label: 'Sums & Calculus',
    items: [
      { label: '∑', latex: '\\sum_{#0}^{#1}', title: 'Summation' },
      { label: '∏', latex: '\\prod_{#0}^{#1}', title: 'Product' },
      { label: '∫', latex: '\\int #0\\,dx', title: 'Indefinite integral' },
      { label: '∫ₐᵇ', latex: '\\int_{#0}^{#1} #2\\,dx', title: 'Definite integral' },
      { label: '∬', latex: '\\iint_{#0}', title: 'Double integral' },
      { label: 'lim', latex: '\\lim_{#0 \\to #1}', title: 'Limit' },
      { label: 'd/dx', latex: '\\frac{d}{dx}\\left(#0\\right)', title: 'Derivative' },
      { label: 'dy/dx', latex: '\\frac{dy}{dx}', title: 'dy over dx' },
      { label: '∂/∂x', latex: '\\frac{\\partial #0}{\\partial x}', title: 'Partial derivative' },
      { label: '∞', latex: '\\infty', title: 'Infinity' },
      { label: '→', latex: '\\to', title: 'Tends to' },
      { label: 'f′(x)', latex: "f'(#0)", title: 'Prime derivative notation' },
      { label: 'x̄', latex: '\\bar{#0}', title: 'Mean / bar' },
      { label: 'v⃗', latex: '\\vec{#0}', title: 'Vector arrow' },
      { label: 'ⁿCᵣ', latex: '\\binom{#0}{#1}', title: 'Binomial coefficient' },
      { label: '!', latex: '!', title: 'Factorial' },
    ],
  },
];

const QUICK_SWATCHES_LIGHT = ['#1B2430', '#1F4E8C', '#B93A30', '#2E6F40', '#7C3AED'];
const QUICK_SWATCHES_DARK = ['#ECF1EA', '#8FC1FF', '#FF8F80', '#9BC4B2', '#D4A8FF'];
const FONT_SIZE_OPTIONS = [18, 22, 26, 32, 40, 48];

export interface EquationEditorModalProps {
  open: boolean;
  initialLatex?: string;
  initialColour?: string;
  initialFontSize?: number;
  isDarkTheme: boolean;
  onClose: () => void;
  onSave: (result: { latex: string; colour: string; fontSize: number }) => void;
}

export function EquationEditorModal({
  open,
  initialLatex = '',
  initialColour,
  initialFontSize = 26,
  isDarkTheme,
  onClose,
  onSave,
}: EquationEditorModalProps) {
  const defaultColour = initialColour ?? (isDarkTheme ? '#ECF1EA' : '#1B2430');
  const [activeTab, setActiveTab] = useState<PaletteTabId>('common');
  const [latex, setLatex] = useState(initialLatex);
  const [colour, setColour] = useState(defaultColour);
  const [fontSize, setFontSize] = useState(initialFontSize);
  const [error, setError] = useState<string | null>(null);

  const hostRef = useRef<HTMLDivElement>(null);
  const mfRef = useRef<MathfieldElement | null>(null);
  const sizeSelectId = useId();

  useEffect(() => {
    if (!open) return;
    setLatex(initialLatex);
    setColour(initialColour ?? (isDarkTheme ? '#ECF1EA' : '#1B2430'));
    setFontSize(initialFontSize);
    setError(null);
  }, [open, initialLatex, initialColour, initialFontSize, isDarkTheme]);

  useEffect(() => {
    if (!open || !hostRef.current) return;
    const MFE = ensureMathLiveOfflineConfigured();
    const mf = new MFE();
    mf.value = initialLatex;
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.setAttribute('aria-label', 'Visual equation editor input');
    mf.style.display = 'block';
    mf.style.width = '100%';
    mf.style.minHeight = '76px';
    mf.style.padding = '12px 16px';
    mf.style.fontSize = `${Math.min(34, Math.max(20, initialFontSize))}px`;
    mf.style.borderRadius = 'var(--radius-control)';
    mf.style.border = '1px solid var(--color-strong-border)';
    mf.style.backgroundColor = 'var(--color-page)';
    mf.style.color = initialColour ?? (isDarkTheme ? '#ECF1EA' : '#1B2430');

    const handleInput = () => {
      setLatex(mf.getValue('latex'));
      setError(null);
    };

    mf.addEventListener('input', handleInput);
    hostRef.current.innerHTML = '';
    hostRef.current.appendChild(mf);
    mfRef.current = mf;

    window.setTimeout(() => {
      mf.focus();
    }, 30);

    return () => {
      mf.removeEventListener('input', handleInput);
      mf.remove();
      mfRef.current = null;
    };
    // Intentionally recreate only when modal opens/closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!mfRef.current) return;
    mfRef.current.style.color = colour;
    mfRef.current.style.fontSize = `${Math.min(34, Math.max(20, fontSize))}px`;
  }, [colour, fontSize]);

  if (!open) return null;

  const insertSnippet = (snippet: string) => {
    const mf = mfRef.current;
    if (!mf) return;
    mf.executeCommand(['insert', snippet]);
    setLatex(mf.getValue('latex'));
    setError(null);
    mf.focus();
  };

  const handleBackspace = () => {
    const mf = mfRef.current;
    if (!mf) return;
    mf.executeCommand('deleteBackward');
    setLatex(mf.getValue('latex'));
    mf.focus();
  };

  const handleClear = () => {
    const mf = mfRef.current;
    if (!mf) return;
    mf.value = '';
    setLatex('');
    setError(null);
    mf.focus();
  };

  const handleSave = () => {
    const value = (mfRef.current?.getValue('latex') ?? latex).trim();
    if (!value) {
      setError('Build or type an equation before inserting.');
      mfRef.current?.focus();
      return;
    }
    onSave({ latex: value, colour, fontSize });
  };

  const currentTab = PALETTE_TABS.find((t) => t.id === activeTab) ?? PALETTE_TABS[0];
  const swatches = isDarkTheme ? QUICK_SWATCHES_DARK : QUICK_SWATCHES_LIGHT;

  return (
    <Modal
      open
      title={initialLatex ? 'Edit equation' : 'Insert equation'}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface cursor-pointer"
            style={{
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            {initialLatex ? 'Save changes' : 'Insert equation'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
          Click any structure or symbol below, then fill in each placeholder box. Use the arrow keys or Tab to move between boxes.
        </p>

        {/* Live MathLive visual editor box */}
        <div ref={hostRef} className="w-full" />

        {error ? (
          <p className="text-xs font-semibold" style={{ color: 'var(--color-accent)' }}>
            {error}
          </p>
        ) : null}

        {/* Edit utility & appearance row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleBackspace}
              aria-label="Delete last symbol"
              className="inline-flex items-center gap-1 px-2.5 min-h-[34px] text-xs font-semibold border control-surface cursor-pointer"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-text)',
              }}
            >
              <Delete size={14} aria-hidden="true" />
              <span>Backspace</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear equation"
              className="inline-flex items-center gap-1 px-2.5 min-h-[34px] text-xs font-semibold border control-surface cursor-pointer"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-text)',
              }}
            >
              <Eraser size={14} aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1" aria-label="Equation colour">
              {swatches.map((hex) => {
                const selected = colour.toUpperCase() === hex.toUpperCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Set equation colour ${hex}`}
                    onClick={() => setColour(hex)}
                    className="w-6 h-6 border cursor-pointer shrink-0"
                    style={{
                      backgroundColor: hex,
                      borderColor: selected ? 'var(--color-primary)' : 'var(--color-strong-border)',
                      boxShadow: selected ? '0 0 0 2px var(--color-primary)' : 'none',
                      borderRadius: '3px',
                    }}
                  />
                );
              })}
              <input
                type="color"
                aria-label="Custom equation colour"
                value={colour}
                onChange={(e) => setColour(e.target.value)}
                className="w-6 h-6 cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor={sizeSelectId} className="text-xs font-semibold">
                Size
              </label>
              <select
                id={sizeSelectId}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="min-h-[34px] px-2 text-xs border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                {FONT_SIZE_OPTIONS.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz} px
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Category tabs */}
        <div
          role="tablist"
          aria-label="Equation symbol categories"
          className="flex flex-wrap items-center gap-1 border-b pb-2"
          style={{ borderColor: 'var(--color-border)' }}
        >
          {PALETTE_TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className="px-2.5 min-h-[34px] text-xs font-semibold border control-surface cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--color-primary)' : 'var(--color-surface)',
                  color: active ? 'var(--color-primary-text)' : 'var(--color-text)',
                  borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Visual symbol buttons */}
        <div
          className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 max-h-[210px] overflow-y-auto p-0.5"
          aria-label={`${currentTab.label} symbols`}
        >
          {currentTab.items.map((item) => (
            <button
              key={`${currentTab.id}-${item.label}`}
              type="button"
              title={item.title}
              aria-label={item.title}
              onClick={() => insertSnippet(item.latex)}
              className="flex items-center justify-center min-h-[40px] px-1.5 text-sm font-semibold border control-surface cursor-pointer hover:bg-[var(--color-hover-surface)]"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text)',
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
