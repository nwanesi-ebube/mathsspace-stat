import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  detectPwaEnvironment,
  isIOSDevice,
  isStandaloneDisplayMode,
  shouldRegisterServiceWorker,
} from './environment.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PwaSwStatus =
  | 'idle'
  | 'active'
  | 'installing'
  | 'waiting'
  | 'skipped-electron'
  | 'skipped-protocol'
  | 'skipped-insecure'
  | 'skipped-iframe'
  | 'skipped-unsupported'
  | 'unavailable';

export interface PwaContextValue {
  swStatus: PwaSwStatus;
  swReason: string;
  needRefresh: boolean;
  offlineReady: boolean;
  isOnline: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isElectron: boolean;
  checkingUpdate: boolean;
  lastCheckedAt: string | null;
  cacheNames: string[];
  cachedAssetCount: number;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  applyUpdate: () => Promise<void>;
  checkForUpdates: () => Promise<void>;
  refreshCacheInfo: () => Promise<void>;
}

const PwaContext = createContext<PwaContextValue | null>(null);

interface PwaProviderProps {
  children: React.ReactNode;
  /** Optional callback to flush unsaved project work immediately before user-confirmed reload. */
  onBeforeReload?: () => Promise<void>;
}

export function PwaProvider({ children, onBeforeReload }: PwaProviderProps) {
  const [swStatus, setSwStatus] = useState<PwaSwStatus>('idle');
  const [swReason, setSwReason] = useState('Checking offline support…');
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneDisplayMode());
  const [isIOS] = useState(() => isIOSDevice());
  const [isElectron] = useState(() => {
    const env = detectPwaEnvironment();
    return env.hasElectronBridge || /\belectron\//i.test(env.userAgent);
  });
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [cacheNames, setCacheNames] = useState<string[]>([]);
  const [cachedAssetCount, setCachedAssetCount] = useState(0);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const onBeforeReloadRef = useRef(onBeforeReload);
  useEffect(() => {
    onBeforeReloadRef.current = onBeforeReload;
  }, [onBeforeReload]);

  const refreshCacheInfo = useCallback(async () => {
    if (typeof window === 'undefined' || !('caches' in window)) {
      setCacheNames([]);
      setCachedAssetCount(0);
      return;
    }
    try {
      const names = await window.caches.keys();
      let count = 0;
      for (const name of names) {
        const cache = await window.caches.open(name);
        const keys = await cache.keys();
        count += keys.length;
      }
      setCacheNames(names);
      setCachedAssetCount(count);
    } catch {
      // Cache Storage may be blocked in restricted frames.
      setCacheNames([]);
      setCachedAssetCount(0);
    }
  }, []);

  // Online / offline listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Install prompt & installed listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsInstalled(isStandaloneDisplayMode());

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Guarded service worker registration — never runs inside Electron or unsupported preview frames.
  useEffect(() => {
    const decision = shouldRegisterServiceWorker(detectPwaEnvironment());
    if (!decision.allowed) {
      setSwStatus(decision.code);
      setSwReason(decision.reason);
      return;
    }

    let cancelled = false;
    setSwStatus('installing');
    setSwReason('Preparing offline files…');

    void (async () => {
      try {
        const { registerSW } = await import('virtual:pwa-register');
        if (cancelled) return;

        const updateSW = registerSW({
          immediate: true,
          onNeedRefresh() {
            if (cancelled) return;
            // Never auto-reload while the user is working.
            setNeedRefresh(true);
            setSwStatus('waiting');
            setSwReason('A new version is downloaded and waiting for you to update.');
          },
          onOfflineReady() {
            if (cancelled) return;
            setOfflineReady(true);
            setSwStatus('active');
            setSwReason('App files, workers, fonts, and equation editor are cached for offline use.');
            void refreshCacheInfo();
          },
          onRegisteredSW(_swUrl, registration) {
            if (cancelled) return;
            registrationRef.current = registration ?? null;
            if (registration?.waiting) {
              setNeedRefresh(true);
              setSwStatus('waiting');
              setSwReason('A new version is downloaded and waiting for you to update.');
            } else if (registration?.active) {
              setOfflineReady(true);
              setSwStatus('active');
              setSwReason('Ready for offline use via service worker.');
            } else {
              setSwStatus('installing');
              setSwReason('Caching app files for offline use…');
            }
            void refreshCacheInfo();
          },
          onRegisterError() {
            if (cancelled) return;
            setSwStatus('unavailable');
            setSwReason(
              'Offline service worker could not register in this browser context. Your projects still save locally.',
            );
          },
        });

        updateFnRef.current = updateSW;
      } catch {
        if (!cancelled) {
          setSwStatus('unavailable');
          setSwReason(
            'Offline service worker is unavailable in this environment. Your projects still save locally.',
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [refreshCacheInfo]);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return outcome;
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  const applyUpdate = useCallback(async () => {
    // Always flush any unsaved project work before reloading on the user's click.
    if (onBeforeReloadRef.current) {
      await onBeforeReloadRef.current().catch(() => undefined);
    }
    const updateFn = updateFnRef.current;
    if (updateFn) {
      setNeedRefresh(false);
      await updateFn(true);
    } else if (registrationRef.current?.waiting) {
      registrationRef.current.waiting.postMessage({ type: 'SKIP_WAITING' });
      window.location.reload();
    }
  }, []);

  const checkForUpdates = useCallback(async () => {
    const reg = registrationRef.current;
    setCheckingUpdate(true);
    try {
      if (reg) {
        await reg.update();
        if (reg.waiting) {
          setNeedRefresh(true);
          setSwStatus('waiting');
          setSwReason('A new version is downloaded and waiting for you to update.');
        }
      }
      await refreshCacheInfo();
      setLastCheckedAt(new Date().toISOString());
    } catch {
      // Silently ignore when offline — never throw errors in airplane mode.
    } finally {
      setCheckingUpdate(false);
    }
  }, [refreshCacheInfo]);

  return (
    <PwaContext.Provider
      value={{
        swStatus,
        swReason,
        needRefresh,
        offlineReady,
        isOnline,
        isInstallable: Boolean(deferredPrompt),
        isInstalled,
        isIOS,
        isElectron,
        checkingUpdate,
        lastCheckedAt,
        cacheNames,
        cachedAssetCount,
        promptInstall,
        applyUpdate,
        checkForUpdates,
        refreshCacheInfo,
      }}
    >
      {children}
    </PwaContext.Provider>
  );
}

export function usePwa(): PwaContextValue {
  const ctx = useContext(PwaContext);
  if (!ctx) {
    throw new Error('usePwa must be used inside a PwaProvider.');
  }
  return ctx;
}
