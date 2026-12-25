import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createDesktopAdapter,
  type DesktopPickedFile,
  type DesktopSavePayload,
  type MathspaceDesktopBridge,
} from '../src/storage/desktopAdapter.ts';
import { createMemoryStorageAdapter } from '../src/storage/localStorageAdapter.ts';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(process.cwd());
const fileStore = require(path.join(ROOT, 'desktop', 'fileStore.cjs')) as {
  resolveBundledAssetPath: (distDir: string, pathname: string) => string | null;
  writeFileAtomically: (targetPath: string, data: Uint8Array) => Promise<{ path: string; size: number }>;
  sanitiseFilename: (raw: string, fallback?: string) => string;
  sanitiseFilters: (filters: unknown) => { name: string; extensions: string[] }[];
  upsertRecentEntry: (entries: unknown[], filePath: string) => { id: string; path: string; name: string; updatedAt: string }[];
  toPublicRecentFiles: (entries: unknown[]) => { id: string; name: string; updatedAt: string }[];
  getMimeType: (filePath: string) => string;
};

describe('Day 17: Desktop app structure & security hardening', () => {
  it('keeps Electron isolated in desktop/package.json with all platform targets and icon', () => {
    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(rootPkg.dependencies?.electron).toBeUndefined();
    expect(rootPkg.devDependencies?.electron).toBeUndefined();
    expect(rootPkg.devDependencies?.['electron-builder']).toBeUndefined();

    const desktopPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
    expect(desktopPkg.devDependencies?.electron).toBeTruthy();
    expect(desktopPkg.devDependencies?.['electron-builder']).toBeTruthy();
    expect(desktopPkg.build?.productName).toBe('MathSpace Studio');
    expect(desktopPkg.build?.win?.target?.map((t: { target: string }) => t.target)).toEqual(
      expect.arrayContaining(['nsis', 'portable']),
    );
    expect(desktopPkg.build?.mac?.target?.map((t: { target: string }) => t.target)).toContain('dmg');
    expect(desktopPkg.build?.linux?.target?.map((t: { target: string }) => t.target)).toContain('AppImage');

    const iconPath = path.join(ROOT, 'desktop', desktopPkg.build.win.icon);
    expect(fs.existsSync(iconPath)).toBe(true);
    const header = fs.readFileSync(iconPath).subarray(0, 8);
    expect(header.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
  });

  it('enforces sandbox, contextIsolation, app:// protocol, navigation lock, and menu accelerators', () => {
    const mainSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.cjs'), 'utf8');
    const preloadSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.cjs'), 'utf8');

    expect(mainSrc).toContain('contextIsolation: true');
    expect(mainSrc).toContain('nodeIntegration: false');
    expect(mainSrc).toContain('sandbox: true');
    expect(mainSrc).toContain("const APP_SCHEME = 'app'");
    expect(mainSrc).toContain('will-navigate');
    expect(mainSrc).toContain("setWindowOpenHandler(() => ({ action: 'deny' }))");
    expect(mainSrc).toContain('assertTrustedSender');
    expect(mainSrc).toContain('CmdOrCtrl+N');
    expect(mainSrc).toContain('CmdOrCtrl+S');
    expect(mainSrc).not.toMatch(/https?:\/\//i);

    expect(preloadSrc).toContain("contextBridge.exposeInMainWorld('mathspaceDesktop'");
    expect(preloadSrc).not.toContain("require('fs')");
    expect(preloadSrc).not.toContain("require('node:fs')");
  });

  it('blocks path traversal on app:// assets and sanitises filenames', () => {
    const fakeDist = path.resolve('/app/mathspace/dist');
    expect(fileStore.resolveBundledAssetPath(fakeDist, '/')).toBe(path.join(fakeDist, 'index.html'));
    expect(fileStore.resolveBundledAssetPath(fakeDist, '/fonts/pdf/DejaVuSans.ttf')).toBe(
      path.join(fakeDist, 'fonts', 'pdf', 'DejaVuSans.ttf'),
    );
    expect(fileStore.resolveBundledAssetPath(fakeDist, '/../../etc/passwd')).toBeNull();
    expect(fileStore.resolveBundledAssetPath(fakeDist, '/%2e%2e/secret.txt')).toBeNull();
    expect(fileStore.resolveBundledAssetPath(fakeDist, '/a\\b.js')).toBeNull();
    expect(fileStore.resolveBundledAssetPath(fakeDist, '/bad\0.html')).toBeNull();

    expect(fileStore.sanitiseFilename('../../evil.exe')).toBe('evil.exe.mathspace');
    expect(fileStore.sanitiseFilename('My Lesson.mathspace')).toBe('My Lesson.mathspace');
    expect(fileStore.getMimeType('/assets/font.woff2')).toBe('font/woff2');
    expect(fileStore.getMimeType('/assets/app.mjs')).toBe('text/javascript; charset=utf-8');
  });

  it('saves files atomically via temp file + rename and strips OS paths from recent files', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mathspace-day17-'));
    try {
      const target = path.join(tmpDir, 'lesson.mathspace');
      const v1 = new TextEncoder().encode('version-1-data');
      const v2 = new TextEncoder().encode('version-2-updated-data');

      const r1 = await fileStore.writeFileAtomically(target, v1);
      expect(r1.size).toBe(v1.byteLength);
      expect(fs.readFileSync(target, 'utf8')).toBe('version-1-data');

      const r2 = await fileStore.writeFileAtomically(target, v2);
      expect(r2.size).toBe(v2.byteLength);
      expect(fs.readFileSync(target, 'utf8')).toBe('version-2-updated-data');
      expect(fs.readdirSync(tmpDir)).toEqual(['lesson.mathspace']);

      // Disallowed extension must fail without leaving temp files or touching target.
      await expect(
        fileStore.writeFileAtomically(path.join(tmpDir, 'script.bat'), v1),
      ).rejects.toThrow();
      expect(fs.readdirSync(tmpDir)).toEqual(['lesson.mathspace']);

      const recent = fileStore.upsertRecentEntry([], target);
      const pub = fileStore.toPublicRecentFiles(recent);
      expect(pub).toHaveLength(1);
      expect(pub[0].name).toBe('lesson.mathspace');
      expect('path' in pub[0]).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Day 17: DesktopStorageAdapter IPC contract', () => {
  it('delegates open, save, save as, and recent files strictly through the IPC bridge', async () => {
    const calls: string[] = [];
    const captured: { payload: DesktopSavePayload | null } = { payload: null };
    const sampleBytes = new TextEncoder().encode('archive-bytes');
    const picked: DesktopPickedFile = {
      token: 'tok-123',
      name: 'algebra.mathspace',
      mimeType: 'application/vnd.mathspace+zip',
      size: sampleBytes.byteLength,
      data: sampleBytes.buffer.slice(0),
    };

    const bridge: MathspaceDesktopBridge = {
      isDesktop: true,
      platform: 'win32',
      openFile: async () => {
        calls.push('openFile');
        return picked;
      },
      openRecentFile: async (id) => {
        calls.push(`openRecent:${id}`);
        return picked;
      },
      saveFile: async (payload) => {
        calls.push(`saveFile:${payload.token ?? 'none'}`);
        captured.payload = payload;
        return { saved: true, cancelled: false, name: payload.filename, token: payload.token ?? 'tok-new' };
      },
      saveAsFile: async (payload) => {
        calls.push(`saveAs:${payload.filename}`);
        captured.payload = payload;
        return { saved: true, cancelled: false, name: payload.filename, token: 'tok-as' };
      },
      getRecentFiles: async () => {
        calls.push('getRecent');
        return [{ id: 'r1', name: 'algebra.mathspace', updatedAt: '2026-12-25T00:00:00.000Z' }];
      },
      clearRecentFiles: async () => {
        calls.push('clearRecent');
        return [];
      },
      onMenuAction: () => () => undefined,
    };

    const adapter = createDesktopAdapter(bridge, createMemoryStorageAdapter());
    expect(adapter.kind).toBe('desktop');

    const opened = await adapter.pickFile?.([{ name: 'MathSpace', extensions: ['mathspace'] }]);
    expect(opened?.name).toBe('algebra.mathspace');

    const saved = await adapter.saveFile?.('algebra.mathspace', sampleBytes, 'application/vnd.mathspace+zip');
    expect(saved).toBe(true);
    expect(calls).toContain('saveFile:tok-123');
    expect(captured.payload?.token).toBe('tok-123');

    const savedAs = await adapter.saveDesktopFileAs({
      filename: 'copy.mathspace',
      bytes: sampleBytes,
      mimeType: 'application/vnd.mathspace+zip',
    });
    expect(savedAs.token).toBe('tok-as');

    const recents = await adapter.getRecentDesktopFiles();
    expect(recents[0].id).toBe('r1');
    await adapter.openRecentDesktopFile('r1');
    expect(calls).toContain('openRecent:r1');
    await adapter.clearRecentDesktopFiles();
    expect(calls).toContain('clearRecent');
  });
});

describe('Day 17: GitHub Release workflow & README verification', () => {
  it('validates .github/workflows/release.yml structure, permissions, jobs, and existing paths', () => {
    const workflowPath = path.join(ROOT, '.github', 'workflows', 'release.yml');
    expect(fs.existsSync(workflowPath)).toBe(true);
    const yaml = fs.readFileSync(workflowPath, 'utf8');

    // Basic YAML hygiene: no tabs used for indentation
    expect(yaml.split('\n').some((line) => /^\t+/.test(line))).toBe(false);

    // Trigger, permissions, and jobs
    expect(yaml).toContain("tags:");
    expect(yaml).toContain("- 'v*'");
    expect(yaml).toContain('contents: write');
    expect(yaml).toContain('windows:');
    expect(yaml).toContain('runs-on: windows-latest');
    expect(yaml).toContain('macos:');
    expect(yaml).toContain('runs-on: macos-latest');
    expect(yaml).toContain('linux:');
    expect(yaml).toContain('runs-on: ubuntu-latest');
    expect(yaml).toContain('generate_release_notes: true');

    // Windows primary job must not depend on macOS or Linux and must not swallow failures
    const windowsBlock = yaml.slice(yaml.indexOf('  windows:'), yaml.indexOf('  macos:'));
    expect(windowsBlock).not.toContain('needs:');
    expect(windowsBlock).not.toContain('continue-on-error: true');

    // macOS and Linux must be marked optional so their failure cannot block Windows
    const macBlock = yaml.slice(yaml.indexOf('  macos:'), yaml.indexOf('  linux:'));
    const linuxBlock = yaml.slice(yaml.indexOf('  linux:'), yaml.indexOf('  attach-optional-platforms:'));
    expect(macBlock).toContain('continue-on-error: true');
    expect(linuxBlock).toContain('continue-on-error: true');

    // Zero hardcoded secrets or external secret references
    expect(yaml).not.toMatch(/secrets\./i);
    expect(yaml).not.toMatch(/ghp_|sk-|AIza/);

    // Every local file/directory/script path referenced by the workflow must exist
    expect(fs.existsSync(path.join(ROOT, 'package-lock.json'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'desktop'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'desktop', 'package.json'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'desktop', 'main.cjs'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'desktop', 'preload.cjs'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'desktop', 'fileStore.cjs'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'desktop', 'assets', 'icon.png'))).toBe(true);

    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const desktopPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
    expect(rootPkg.scripts.typecheck).toBeTruthy();
    expect(rootPkg.scripts.test).toBeTruthy();
    expect(rootPkg.scripts.build).toBeTruthy();
    expect(desktopPkg.scripts.check).toBeTruthy();
    expect(desktopPkg.scripts['dist:win']).toBeTruthy();
    expect(desktopPkg.scripts['dist:mac']).toBeTruthy();
    expect(desktopPkg.scripts['dist:linux']).toBeTruthy();
  });

  it('includes a README covering dev, GitHub Desktop, tags, releases, and unsigned warnings', () => {
    const readmePath = path.join(ROOT, 'README.md');
    expect(fs.existsSync(readmePath)).toBe(true);
    const md = fs.readFileSync(readmePath, 'utf8');
    expect(md).toContain('Development');
    expect(md).toContain('GitHub Desktop');
    expect(md).toContain('v1.0.0');
    expect(md).toContain('GitHub Releases');
    expect(md).toContain('SmartScreen');
    expect(md).toContain('Gatekeeper');
    expect(md).toContain('AppImage');
  });
});
