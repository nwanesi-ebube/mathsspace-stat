import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createDesktopAdapter,
  type DesktopBridge,
} from '../src/storage/desktopAdapter.ts';
import { createMemoryStorageAdapter } from '../src/storage/localStorageAdapter.ts';

const ROOT = path.resolve(process.cwd());

describe('Desktop shell structure & security hardening', () => {
  it('keeps Electron isolated in desktop/package.json with Windows NSIS and portable targets', () => {
    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(rootPkg.dependencies?.electron).toBeUndefined();
    expect(rootPkg.devDependencies?.electron).toBeUndefined();
    expect(rootPkg.devDependencies?.['electron-builder']).toBeUndefined();

    const desktopPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
    expect(desktopPkg.productName).toBe('MathSpace Studio');
    expect(desktopPkg.main).toBe('main.cjs');
    expect(desktopPkg.devDependencies?.['@resvg/resvg-js']).toBeTruthy();
    expect(desktopPkg.devDependencies?.electron).toBeTruthy();
    expect(desktopPkg.devDependencies?.['electron-builder']).toBeTruthy();
    expect(desktopPkg.build?.productName).toBe('MathSpace Studio');
    expect(desktopPkg.build?.win?.target).toEqual(['nsis', 'portable']);
    expect(desktopPkg.build?.directories?.output).toBe('release');
    expect(desktopPkg.build?.directories?.buildResources).toBe('build');
    expect(desktopPkg.scripts?.['prepare-app']).toBe('node scripts/prepare.cjs');
    expect(desktopPkg.scripts?.['dist:win']).toContain('electron-builder --win --x64 --publish never');

    // Icon SVG must exist, be square, and contain no <text> element.
    const iconSvgPath = path.join(ROOT, 'desktop', 'assets', 'icon.svg');
    expect(fs.existsSync(iconSvgPath)).toBe(true);
    const svg = fs.readFileSync(iconSvgPath, 'utf8');
    expect(svg).toContain('viewBox="0 0 512 512"');
    expect(svg).not.toMatch(/<text\b/i);
  });

  it('enforces sandbox, contextIsolation, app://bundle/, path guard, and atomic save in main.cjs & preload.cjs', () => {
    const mainSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.cjs'), 'utf8');
    const preloadSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.cjs'), 'utf8');

    expect(mainSrc).toContain('contextIsolation: true');
    expect(mainSrc).toContain('nodeIntegration: false');
    expect(mainSrc).toContain('sandbox: true');
    expect(mainSrc).toContain("const HOME = 'app://bundle/'");
    expect(mainSrc).toContain("if (!file.startsWith(WEB_DIR + path.sep)) return new Response('Forbidden', { status: 403 })");
    expect(mainSrc).toContain('will-navigate');
    expect(mainSrc).toContain('setWindowOpenHandler');
    expect(mainSrc).toContain('fromApp(event)');
    expect(mainSrc).toContain('Menu.setApplicationMenu(null)');
    expect(mainSrc).toContain('app:flush');
    expect(mainSrc).toContain('app:flushed');

    expect(preloadSrc).toContain("contextBridge.exposeInMainWorld('desktop'");
    expect(preloadSrc).toContain('saveFile:');
    expect(preloadSrc).toContain('openFile:');
    expect(preloadSrc).toContain('onBeforeClose:');
    expect(preloadSrc).not.toContain('fs');
  });

  it('verifies desktop/scripts/prepare.cjs copies dist/ and generates build/icon.png', () => {
    const prepareSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'scripts', 'prepare.cjs'), 'utf8');
    expect(prepareSrc).toContain("path.join(desktop, '..', 'dist')");
    expect(prepareSrc).toContain("path.join(desktop, 'web')");
    expect(prepareSrc).toContain("path.join(desktop, 'assets', 'icon.svg')");
    expect(prepareSrc).toContain("path.join(desktop, 'build', 'icon.png')");
  });
});

describe('window.desktop adapter contract', () => {
  it('delegates openFile and saveFile strictly through window.desktop', async () => {
    const sampleBytes = new TextEncoder().encode('archive-bytes');
    const captured: { args: { name: string; bytes: Uint8Array } | null } = { args: null };

    const bridge: DesktopBridge = {
      saveFile: async (suggestedName, data) => {
        captured.args = { name: suggestedName, bytes: data };
        return suggestedName;
      },
      openFile: async () => ({
        name: 'algebra.mathspace',
        data: sampleBytes,
      }),
      onBeforeClose: () => undefined,
    };

    const adapter = createDesktopAdapter(bridge, createMemoryStorageAdapter());
    expect(adapter.kind).toBe('desktop');

    const opened = await adapter.pickFile?.();
    expect(opened?.name).toBe('algebra.mathspace');
    expect(opened?.size).toBe(sampleBytes.byteLength);

    const saved = await adapter.saveFile?.('algebra.mathspace', sampleBytes, 'application/octet-stream');
    expect(saved).toBe(true);
    expect(captured.args?.name).toBe('algebra.mathspace');
    expect(captured.args?.bytes).toEqual(sampleBytes);
  });
});

describe('GitHub Release workflow & README verification', () => {
  it('validates .github/workflows/release.yml structure, permissions, jobs, and existing paths', () => {
    const workflowPath = path.join(ROOT, '.github', 'workflows', 'release.yml');
    expect(fs.existsSync(workflowPath)).toBe(true);
    const yaml = fs.readFileSync(workflowPath, 'utf8');

    expect(yaml.split('\n').some((line) => /^\t+/.test(line))).toBe(false);
    expect(yaml).toContain("- 'v*.*.*'");
    expect(yaml).toContain('workflow_dispatch:');
    expect(yaml).toContain('contents: write');
    expect(yaml).toContain('build-windows:');
    expect(yaml).toContain('runs-on: windows-latest');
    expect(yaml).toContain('release:');
    expect(yaml).toContain('runs-on: ubuntu-latest');
    expect(yaml).toContain('npm run dist:win');
    expect(yaml).toContain('desktop/release/*.exe');
    expect(yaml).toContain('--title "MathSpace Studio $GITHUB_REF_NAME"');
    expect(yaml).not.toMatch(/secrets\./i);

    // Every local path referenced by the workflow and desktop/package.json must exist.
    for (const rel of [
      'package.json',
      'desktop/package.json',
      'desktop/main.cjs',
      'desktop/preload.cjs',
      'desktop/scripts/prepare.cjs',
      'desktop/assets/icon.svg',
      'vendor/xlsx-0.20.3.tgz',
    ]) {
      expect(fs.existsSync(path.join(ROOT, rel)), `${rel} must exist`).toBe(true);
    }

    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const desktopPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
    expect(rootPkg.scripts.typecheck).toBeTruthy();
    expect(rootPkg.scripts.test).toBeTruthy();
    expect(rootPkg.scripts.build).toBeTruthy();
    expect(desktopPkg.scripts['prepare-app']).toBeTruthy();
    expect(desktopPkg.scripts['dist:win']).toBeTruthy();
  });

  it('includes a Desktop app section in README.md covering releases, unsigned warning, and separate data', () => {
    const md = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    expect(md).toContain('## Desktop app');
    expect(md).toContain('GitHub Desktop');
    expect(md).toContain('v1.0.0');
    expect(md).toContain('unsigned');
    expect(md).toContain('SmartScreen');
    expect(md).toContain('separate from browser data');
  });

  it('includes all required entries in .gitignore', () => {
    const ignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    for (const line of [
      'node_modules/',
      'dist/',
      'desktop/node_modules/',
      'desktop/web/',
      'desktop/build/',
      'desktop/release/',
    ]) {
      expect(ignore).toContain(line);
    }
  });
});
