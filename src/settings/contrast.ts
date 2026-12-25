import type { ColourRole, ContrastCheckResult, ThemePalette } from '../types/index.ts';

const HEX_COLOUR_PATTERN = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

export function normaliseHexColour(value: string): string | null {
  const trimmed = value.trim();
  if (!HEX_COLOUR_PATTERN.test(trimmed)) {
    return null;
  }
  if (trimmed.length === 4) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const normalised = normaliseHexColour(hex);
  if (!normalised) {
    return null;
  }
  const num = Number.parseInt(normalised.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function channelLuminance(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) {
    return 0;
  }
  return (
    0.2126 * channelLuminance(rgb.r) +
    0.7152 * channelLuminance(rgb.g) +
    0.0722 * channelLuminance(rgb.b)
  );
}

/**
 * WCAG 2.2 contrast ratio between two hex colours (1.0 to 21.0).
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Selects dark ink or white ink depending on which offers higher WCAG contrast
 * against the given background colour.
 */
export function pickReadableTextColour(
  backgroundHex: string,
  darkInk = '#111B24',
  lightInk = '#FFFFFF',
): string {
  const darkRatio = getContrastRatio(backgroundHex, darkInk);
  const lightRatio = getContrastRatio(backgroundHex, lightInk);
  return darkRatio >= lightRatio ? darkInk : lightInk;
}

export function evaluateColourContrast(
  role: ColourRole,
  palette: ThemePalette,
): ContrastCheckResult {
  switch (role) {
    case 'primary': {
      const ratio = getContrastRatio(palette.primary, palette.surface);
      const buttonRatio = getContrastRatio(palette.primary, palette.primaryText);
      const minRatio = 4.5;
      const effectiveRatio = Math.min(ratio, buttonRatio);
      return {
        role,
        ratio: effectiveRatio,
        minRatio,
        comparedAgainstLabel:
          ratio <= buttonRatio ? 'surface & button text' : 'button text',
        comparedAgainstHex: ratio <= buttonRatio ? palette.surface : palette.primaryText,
        isLowContrast: effectiveRatio < minRatio,
        note: `Checked against both page surface (${ratio.toFixed(2)}:1) and button label (${buttonRatio.toFixed(2)}:1).`,
      };
    }
    case 'secondary': {
      const ratio = getContrastRatio(palette.secondary, palette.surface);
      const minRatio = 4.5;
      return {
        role,
        ratio,
        minRatio,
        comparedAgainstLabel: 'surface',
        comparedAgainstHex: palette.surface,
        isLowContrast: ratio < minRatio,
        note: 'Used for secondary controls and supporting highlights.',
      };
    }
    case 'accent': {
      const ratio = getContrastRatio(palette.accent, palette.surface);
      const minRatio = 4.5;
      return {
        role,
        ratio,
        minRatio,
        comparedAgainstLabel: 'surface',
        comparedAgainstHex: palette.surface,
        isLowContrast: ratio < minRatio,
        note: 'Used for warnings, destructive actions, and key markers.',
      };
    }
    case 'background': {
      const ratio = getContrastRatio(palette.background, palette.text);
      const minRatio = 4.5;
      return {
        role,
        ratio,
        minRatio,
        comparedAgainstLabel: 'body text',
        comparedAgainstHex: palette.text,
        isLowContrast: ratio < minRatio,
        note: 'Main workspace canvas behind panels.',
      };
    }
    case 'sidebar': {
      const ratio = getContrastRatio(palette.sidebar, palette.text);
      const minRatio = 4.5;
      return {
        role,
        ratio,
        minRatio,
        comparedAgainstLabel: 'sidebar text',
        comparedAgainstHex: palette.text,
        isLowContrast: ratio < minRatio,
        note: 'Navigation sidebar background.',
      };
    }
    case 'toolbar': {
      const ratio = getContrastRatio(palette.toolbar, palette.text);
      const minRatio = 4.5;
      return {
        role,
        ratio,
        minRatio,
        comparedAgainstLabel: 'toolbar text',
        comparedAgainstHex: palette.text,
        isLowContrast: ratio < minRatio,
        note: 'Top menu bar and status bar surface.',
      };
    }
    case 'graphBackground': {
      const ratio = getContrastRatio(palette.graphBackground, palette.text);
      const minRatio = 4.5;
      return {
        role,
        ratio,
        minRatio,
        comparedAgainstLabel: 'axis & label text',
        comparedAgainstHex: palette.text,
        isLowContrast: ratio < minRatio,
        note: 'Coordinate plane and chart canvas background.',
      };
    }
    case 'grid': {
      const ratio = getContrastRatio(palette.grid, palette.graphBackground);
      const minRatio = 1.3;
      return {
        role,
        ratio,
        minRatio,
        comparedAgainstLabel: 'graph background',
        comparedAgainstHex: palette.graphBackground,
        isLowContrast: ratio < minRatio,
        note: 'Subtle drafting grid lines; kept softer than data and ink.',
      };
    }
    case 'page': {
      const ratio = getContrastRatio(palette.page, palette.text);
      const minRatio = 4.5;
      return {
        role,
        ratio,
        minRatio,
        comparedAgainstLabel: 'page text',
        comparedAgainstHex: palette.text,
        isLowContrast: ratio < minRatio,
        note: 'Document and writing sheet surface.',
      };
    }
    case 'highlight': {
      const ratio = getContrastRatio(palette.highlight, palette.highlightText);
      const minRatio = 4.5;
      return {
        role,
        ratio,
        minRatio,
        comparedAgainstLabel: 'highlight text',
        comparedAgainstHex: palette.highlightText,
        isLowContrast: ratio < minRatio,
        note: 'Selection, callout marker, and key value emphasis.',
      };
    }
  }
}
