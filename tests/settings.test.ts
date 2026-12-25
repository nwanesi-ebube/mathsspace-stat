import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluateColourContrast,
  getContrastRatio,
  normaliseHexColour,
  pickReadableTextColour,
} from '../src/settings/contrast.ts';
import {
  DEFAULT_APP_NAME,
  PROPERTIES_PANEL_MAX_WIDTH,
  PROPERTIES_PANEL_MIN_WIDTH,
  clampPropertiesWidth,
  sanitiseAppName,
  sanitiseSettings,
} from '../src/settings/defaults.ts';
import { BASE_PALETTES, COLOUR_ROLE_LIST, resolvePalette } from '../src/settings/themes.ts';
import { createMemoryStorageAdapter } from '../src/storage/localStorageAdapter.ts';

describe('Hex normalisation and WCAG 2.2 contrast utilities', () => {
  it('normalises valid 3-digit and 6-digit hex colours', () => {
    assert.equal(normaliseHexColour('#abc'), '#AABBCC');
    assert.equal(normaliseHexColour(' #1f4e8c '), '#1F4E8C');
    assert.equal(normaliseHexColour('1F4E8C'), null);
    assert.equal(normaliseHexColour('#12345'), null);
    assert.equal(normaliseHexColour('not-a-colour'), null);
  });

  it('computes accurate contrast ratios for black/white extremes', () => {
    const ratio = getContrastRatio('#000000', '#FFFFFF');
    assert.ok(ratio > 20.99 && ratio <= 21.01, `expected ~21, got ${ratio}`);
    assert.equal(getContrastRatio('#1F4E8C', '#1F4E8C'), 1);
  });

  it('uses dark ink on Chalkboard primary button colour (#8FC1FF)', () => {
    const ink = pickReadableTextColour('#8FC1FF', '#111B24', '#FFFFFF');
    assert.equal(ink, '#111B24');
    assert.ok(getContrastRatio('#8FC1FF', ink) >= 4.5);
  });

  it('uses white ink on Exercise Book primary button colour (#1F4E8C)', () => {
    const ink = pickReadableTextColour('#1F4E8C', '#111B24', '#FFFFFF');
    assert.equal(ink, '#FFFFFF');
    assert.ok(getContrastRatio('#1F4E8C', ink) >= 4.5);
  });
});

describe('Default themes and contrast checks', () => {
  it('matches required Exercise Book palette values', () => {
    const p = BASE_PALETTES['exercise-book'];
    assert.equal(p.background, '#F7F9FB');
    assert.equal(p.surface, '#FFFFFF');
    assert.equal(p.text, '#1B2430');
    assert.equal(p.primary, '#1F4E8C');
    assert.equal(p.grid, '#9CC5BF');
    assert.equal(p.accent, '#B93A30');
    assert.equal(p.highlight, '#F2C14E');
  });

  it('matches required Chalkboard palette values and dark button text', () => {
    const p = BASE_PALETTES.chalkboard;
    assert.equal(p.background, '#18231F');
    assert.equal(p.surface, '#22312B');
    assert.equal(p.text, '#ECF1EA');
    assert.equal(p.primary, '#8FC1FF');
    assert.equal(p.grid, '#3F5B52');
    assert.equal(p.accent, '#FF8F80');
    assert.equal(p.highlight, '#E8C468');
    assert.ok(getContrastRatio(p.primary, p.primaryText) >= 7.0);
  });

  it('passes contrast checks for all 10 roles on both default themes', () => {
    for (const theme of ['exercise-book', 'chalkboard'] as const) {
      const palette = resolvePalette(theme, {});
      for (const { role } of COLOUR_ROLE_LIST) {
        const result = evaluateColourContrast(role, palette);
        assert.equal(
          result.isLowContrast,
          false,
          `${theme} role "${role}" failed contrast: ${result.ratio.toFixed(2)} < ${result.minRatio}`,
        );
      }
    }
  });

  it('flags low contrast when a user chooses an unreadable colour', () => {
    const badPrimary = resolvePalette('exercise-book', { primary: '#E8ECF0' });
    const primaryCheck = evaluateColourContrast('primary', badPrimary);
    assert.equal(primaryCheck.isLowContrast, true);

    const badGrid = resolvePalette('exercise-book', { grid: '#FCFCFC' });
    const gridCheck = evaluateColourContrast('grid', badGrid);
    assert.equal(gridCheck.isLowContrast, true);
  });
});

describe('Settings sanitisation and persistence adapter', () => {
  it('sanitises blank or oversized app names safely', () => {
    assert.equal(sanitiseAppName('   '), DEFAULT_APP_NAME);
    assert.equal(sanitiseAppName('  Year 10 Maths  '), 'Year 10 Maths');
    assert.equal(sanitiseAppName('A'.repeat(80)).length, 60);
  });

  it('clamps properties panel width within allowed bounds', () => {
    assert.equal(clampPropertiesWidth(50), PROPERTIES_PANEL_MIN_WIDTH);
    assert.equal(clampPropertiesWidth(999), PROPERTIES_PANEL_MAX_WIDTH);
    assert.equal(clampPropertiesWidth(312.4), 312);
  });

  it('recovers gracefully from malformed persisted settings objects', () => {
    const clean = sanitiseSettings({
      appName: '  Algebra Notebook ',
      themeMode: 'invalid-theme',
      density: 'spacious',
      interfaceScale: 999,
      panels: {
        menuBarVisible: false,
        sidebarMode: 'icons',
        propertiesPanelOpen: true,
        propertiesPanelWidth: 5000,
      },
      customColours: {
        'exercise-book': { primary: '#123', badRole: '#000000', accent: 'nope' },
      },
      activeRoute: 'graph',
    });

    assert.equal(clean.appName, 'Algebra Notebook');
    assert.equal(clean.themeMode, 'exercise-book');
    assert.equal(clean.density, 'spacious');
    assert.equal(clean.interfaceScale, 100);
    assert.equal(clean.panels.menuBarVisible, false);
    assert.equal(clean.panels.sidebarMode, 'icons');
    assert.equal(clean.panels.propertiesPanelOpen, true);
    assert.equal(clean.panels.propertiesPanelWidth, PROPERTIES_PANEL_MAX_WIDTH);
    assert.equal(clean.customColours['exercise-book'].primary, '#112233');
    assert.equal(clean.customColours['exercise-book'].accent, undefined);
    assert.equal(clean.activeRoute, 'graph');
  });

  it('stores, retrieves, and removes values through StorageAdapter', async () => {
    const adapter = createMemoryStorageAdapter();
    await adapter.setItem('k1', 'value-1');
    assert.equal(await adapter.getItem('k1'), 'value-1');
    assert.equal(adapter.getItemSync?.('k1'), 'value-1');
    await adapter.removeItem('k1');
    assert.equal(await adapter.getItem('k1'), null);
  });
});
