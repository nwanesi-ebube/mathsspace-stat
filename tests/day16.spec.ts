import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  shouldRegisterServiceWorker,
  type PwaEnvironmentSnapshot,
} from '../src/pwa/environment.ts';

const ROOT = path.resolve(process.cwd());

function readPngSize(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  // PNG signature check (8 bytes) + IHDR chunk length/type
  expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
  expect(buf.toString('ascii', 12, 16)).toBe('IHDR');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function makeEnv(overrides: Partial<PwaEnvironmentSnapshot> = {}): PwaEnvironmentSnapshot {
  return {
    hasWindow: true,
    hasServiceWorker: true,
    isSecureContext: true,
    protocol: 'https:',
    hostname: 'mathspace.example.org',
    userAgent: 'Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36',
    hasElectronBridge: false,
    isInsideIframe: false,
    isCrossOriginTop: false,
    ...overrides,
  };
}

describe('Day 16: Service worker registration guards', () => {
  it('allows registration on a published HTTPS origin and on localhost', () => {
    expect(shouldRegisterServiceWorker(makeEnv()).allowed).toBe(true);
    expect(
      shouldRegisterServiceWorker(
        makeEnv({ protocol: 'http:', hostname: 'localhost', isSecureContext: false }),
      ).allowed,
    ).toBe(true);
  });

  it('skips registration inside Electron (bridge or user agent)', () => {
    const byBridge = shouldRegisterServiceWorker(makeEnv({ hasElectronBridge: true }));
    expect(byBridge.allowed).toBe(false);
    if (!byBridge.allowed) expect(byBridge.code).toBe('skipped-electron');

    const byUa = shouldRegisterServiceWorker(
      makeEnv({ userAgent: 'Mozilla/5.0 Electron/45.8.2 Chrome/134.0' }),
    );
    expect(byUa.allowed).toBe(false);
    if (!byUa.allowed) expect(byUa.code).toBe('skipped-electron');
  });

  it('skips registration on custom/file protocols and insecure remote hosts', () => {
    const appProto = shouldRegisterServiceWorker(makeEnv({ protocol: 'app:' }));
    expect(appProto.allowed).toBe(false);
    if (!appProto.allowed) expect(appProto.code).toBe('skipped-protocol');

    const fileProto = shouldRegisterServiceWorker(makeEnv({ protocol: 'file:' }));
    expect(fileProto.allowed).toBe(false);
    if (!fileProto.allowed) expect(fileProto.code).toBe('skipped-protocol');

    const insecure = shouldRegisterServiceWorker(
      makeEnv({ protocol: 'http:', hostname: 'example.com', isSecureContext: false }),
    );
    expect(insecure.allowed).toBe(false);
    if (!insecure.allowed) expect(insecure.code).toBe('skipped-insecure');
  });

  it('skips registration inside cross-origin or AI Studio preview iframes', () => {
    const crossOriginFrame = shouldRegisterServiceWorker(
      makeEnv({ isInsideIframe: true, isCrossOriginTop: true }),
    );
    expect(crossOriginFrame.allowed).toBe(false);
    if (!crossOriginFrame.allowed) expect(crossOriginFrame.code).toBe('skipped-iframe');

    const previewFrame = shouldRegisterServiceWorker(
      makeEnv({
        isInsideIframe: true,
        isCrossOriginTop: false,
        hostname: 'ais-dev-abc123.europe-west2.run.app',
      }),
    );
    expect(previewFrame.allowed).toBe(false);
    if (!previewFrame.allowed) expect(previewFrame.code).toBe('skipped-iframe');
  });

  it('skips registration when browser lacks serviceWorker API', () => {
    const noSw = shouldRegisterServiceWorker(makeEnv({ hasServiceWorker: false }));
    expect(noSw.allowed).toBe(false);
    if (!noSw.allowed) expect(noSw.code).toBe('skipped-unsupported');
  });
});

describe('Day 16: PWA icons, manifest config, HTML metadata, and offline purity', () => {
  it('provides valid original brand icons at required resolutions (192, 512, maskable 512, iOS 180)', () => {
    expect(fs.existsSync(path.join(ROOT, 'public/icon.svg'))).toBe(true);
    expect(readPngSize(path.join(ROOT, 'public/pwa-192x192.png'))).toEqual({
      width: 192,
      height: 192,
    });
    expect(readPngSize(path.join(ROOT, 'public/pwa-512x512.png'))).toEqual({
      width: 512,
      height: 512,
    });
    expect(readPngSize(path.join(ROOT, 'public/pwa-maskable-512x512.png'))).toEqual({
      width: 512,
      height: 512,
    });
    expect(readPngSize(path.join(ROOT, 'public/apple-touch-icon.png'))).toEqual({
      width: 180,
      height: 180,
    });
  });

  it('configures vite-plugin-pwa for prompt-only updates, guarded registration, separate maskable purpose, and zero external runtime caches', () => {
    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain("registerType: 'prompt'");
    expect(viteCfg).toContain('injectRegister: false');
    expect(viteCfg).toContain("purpose: 'any'");
    expect(viteCfg).toContain("purpose: 'maskable'");
    expect(viteCfg).not.toContain("'any maskable'");
    expect(viteCfg).toContain("display: 'standalone'");
    expect(viteCfg).toContain("short_name: 'MathSpace'");
    expect('MathSpace'.length).toBeLessThanOrEqual(12);
    expect(viteCfg).toContain('runtimeCaching: []');
    expect(viteCfg).not.toMatch(/https?:\/\//);
  });

  it('includes iOS Safari and theme metadata in index.html with zero external links', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('name="theme-color"');
    expect(html).toContain('name="mobile-web-app-capable"');
    expect(html).toContain('name="apple-mobile-web-app-capable"');
    expect(html).toContain('name="apple-mobile-web-app-title"');
    expect(html).toContain('rel="apple-touch-icon" href="/apple-touch-icon.png"');
    expect(html).toContain('rel="icon" type="image/svg+xml" href="/icon.svg"');
    expect(html).not.toMatch(/https?:\/\//);
  });

  it('keeps PWA source modules free of forbidden browser dialogues and external requests', () => {
    for (const rel of ['src/pwa/environment.ts', 'src/pwa/PwaContext.tsx', 'src/components/PwaControls.tsx']) {
      const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(code).not.toMatch(/window\.(alert|confirm|prompt|open)\b/);
      expect(code).not.toContain('dangerouslySetInnerHTML');
      expect(code).not.toMatch(/https?:\/\//);
      expect(code).not.toMatch(/\bfetch\s*\(/);
    }
  });
});
