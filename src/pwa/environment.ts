export type PwaRegistrationDecision =
  | { allowed: true; reason: string }
  | {
      allowed: false;
      code: 'skipped-electron' | 'skipped-protocol' | 'skipped-insecure' | 'skipped-iframe' | 'skipped-unsupported';
      reason: string;
    };

export interface PwaEnvironmentSnapshot {
  hasWindow: boolean;
  hasServiceWorker: boolean;
  isSecureContext: boolean;
  protocol: string;
  hostname: string;
  userAgent: string;
  hasElectronBridge: boolean;
  isInsideIframe: boolean;
  isCrossOriginTop: boolean;
}

/**
 * Pure check deciding whether it is safe and desirable to register the service worker.
 * Always skips inside Electron, unsupported protocols, non-secure contexts, browsers
 * without serviceWorker, and cross-origin/sandboxed preview frames.
 */
export function shouldRegisterServiceWorker(
  env: PwaEnvironmentSnapshot,
): PwaRegistrationDecision {
  if (!env.hasWindow || !env.hasServiceWorker) {
    return {
      allowed: false,
      code: 'skipped-unsupported',
      reason: 'This browser does not support service workers for offline installation.',
    };
  }

  if (env.hasElectronBridge || /\belectron\//i.test(env.userAgent)) {
    return {
      allowed: false,
      code: 'skipped-electron',
      reason: 'Running inside the desktop app — files are already bundled locally.',
    };
  }

  const protocol = env.protocol.toLowerCase();
  if (protocol !== 'https:' && protocol !== 'http:') {
    return {
      allowed: false,
      code: 'skipped-protocol',
      reason: `Service workers are skipped on the "${protocol}" protocol.`,
    };
  }

  const isLocalhost =
    env.hostname === 'localhost' ||
    env.hostname === '127.0.0.1' ||
    env.hostname === '[::1]';
  if (!env.isSecureContext && !isLocalhost) {
    return {
      allowed: false,
      code: 'skipped-insecure',
      reason: 'Offline installation requires an HTTPS address or localhost.',
    };
  }

  // Skip inside embedded preview frames (cross-origin iframes or AI Studio preview hosts).
  if (env.isInsideIframe && env.isCrossOriginTop) {
    return {
      allowed: false,
      code: 'skipped-iframe',
      reason: 'Service worker registration is skipped inside this embedded preview frame.',
    };
  }

  if (env.isInsideIframe && /^ais-(dev|pre)-/i.test(env.hostname)) {
    return {
      allowed: false,
      code: 'skipped-iframe',
      reason: 'Service worker registration is skipped inside the preview frame.',
    };
  }

  return {
    allowed: true,
    reason: 'Ready for offline caching via service worker.',
  };
}

export function detectPwaEnvironment(): PwaEnvironmentSnapshot {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      hasWindow: false,
      hasServiceWorker: false,
      isSecureContext: false,
      protocol: '',
      hostname: '',
      userAgent: '',
      hasElectronBridge: false,
      isInsideIframe: false,
      isCrossOriginTop: false,
    };
  }

  let isInsideIframe = false;
  let isCrossOriginTop = false;
  try {
    isInsideIframe = window.self !== window.top;
  } catch {
    isInsideIframe = true;
    isCrossOriginTop = true;
  }

  if (isInsideIframe && !isCrossOriginTop) {
    try {
      // Reading top.location.href throws SecurityError across origins.
      void window.top?.location.href;
    } catch {
      isCrossOriginTop = true;
    }
  }

  const hasElectronBridge = Boolean(
    (window as unknown as { mathspaceDesktop?: unknown }).mathspaceDesktop,
  );

  return {
    hasWindow: true,
    hasServiceWorker: 'serviceWorker' in navigator,
    isSecureContext: Boolean(window.isSecureContext),
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    userAgent: navigator.userAgent || '',
    hasElectronBridge,
    isInsideIframe,
    isCrossOriginTop,
  };
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return Boolean(mediaMatch || iosStandalone);
}

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
}
