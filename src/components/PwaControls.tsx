import {
  CheckCircle2,
  Download,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { useProjects } from '../app/ProjectContext.tsx';
import { usePwa } from '../pwa/PwaContext.tsx';
import { useSettings } from '../settings/SettingsContext.tsx';
import { formatBytes } from '../storage/index.ts';
import { Modal } from './Modal.tsx';

function formatCheckTime(iso: string | null): string {
  if (!iso) return 'Not checked yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not checked yet';
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function getSwBadgeLabel(status: ReturnType<typeof usePwa>['swStatus']): string {
  switch (status) {
    case 'active':
      return 'Ready offline';
    case 'waiting':
      return 'Update waiting';
    case 'installing':
      return 'Caching files…';
    case 'skipped-electron':
      return 'Desktop bundle';
    case 'skipped-iframe':
      return 'Preview frame';
    case 'skipped-protocol':
    case 'skipped-insecure':
      return 'Requires HTTPS';
    case 'skipped-unsupported':
      return 'Unsupported';
    case 'unavailable':
      return 'Unavailable';
    case 'idle':
    default:
      return 'Checking…';
  }
}

/**
 * Compact header controls rendered only when relevant:
 * - "New version available" button (user-triggered reload, never auto-reloads)
 * - "Install app" button where supported (or iOS guide)
 */
export function PwaHeaderActions() {
  const { settings, pushToast } = useSettings();
  const {
    needRefresh,
    isInstallable,
    isInstalled,
    isIOS,
    isElectron,
    promptInstall,
    applyUpdate,
  } = usePwa();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  const showInstall = !isInstalled && !isElectron && (isInstallable || isIOS);
  if (!needRefresh && !showInstall) return null;

  const handleInstallClick = async () => {
    if (isInstallable) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        pushToast(`${settings.appName} installed for offline use.`);
      }
    } else if (isIOS) {
      setIosGuideOpen(true);
    }
  };

  return (
    <>
      {needRefresh ? (
        <button
          type="button"
          onClick={() => void applyUpdate()}
          title="Save your work and reload to apply the new version"
          className="inline-flex items-center gap-1.5 px-2.5 min-h-[34px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
          style={{
            backgroundColor: 'var(--color-primary)',
            borderColor: 'var(--color-primary)',
            color: 'var(--color-primary-text)',
          }}
        >
          <RefreshCw size={13} aria-hidden="true" />
          <span className="hidden sm:inline">New version available</span>
          <span className="sm:hidden">Update</span>
        </button>
      ) : null}

      {showInstall ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          title={isIOS ? 'How to install on iPhone or iPad' : `Install ${settings.appName}`}
          className="inline-flex items-center gap-1.5 px-2.5 min-h-[34px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          <Download size={13} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
          <span className="hidden md:inline">Install app</span>
        </button>
      ) : null}

      <Modal
        open={iosGuideOpen}
        title={`Install ${settings.appName} on iPhone or iPad`}
        onClose={() => setIosGuideOpen(false)}
        maxWidthClass="max-w-sm"
        footer={
          <button
            type="button"
            onClick={() => setIosGuideOpen(false)}
            className="px-4 min-h-[40px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            Close
          </button>
        }
      >
        <ol className="list-decimal pl-5 space-y-2 text-sm leading-relaxed">
          <li>
            Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
          </li>
          <li>
            Scroll down and choose <strong>Add to Home Screen</strong>.
          </li>
          <li>
            Tap <strong>Add</strong>. The app will launch in its own window and work offline.
          </li>
        </ol>
      </Modal>
    </>
  );
}

const PRECACHED_ITEMS = [
  'App shell and all four studios (Graph, Data, Writing, Reference)',
  'Bundled PDF viewer worker, cmaps, and standard fonts',
  'Bundled spreadsheet import Web Worker (CSV, XLS, XLSX)',
  'Bundled Atkinson Hyperlegible and DejaVu Sans PDF fonts',
  'MathLive visual equation editor and KaTeX symbol fonts',
];

/**
 * Full Offline & Install information section mounted under Settings → Offline.
 */
export function OfflineSettingsSection() {
  const { settings, pushToast } = useSettings();
  const { storageUsage, requestPersistentStorage } = useProjects();
  const {
    swStatus,
    swReason,
    needRefresh,
    isOnline,
    isInstallable,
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
  } = usePwa();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  const canCheckUpdates = swStatus === 'active' || swStatus === 'waiting';

  return (
    <section
      aria-label="Offline and install settings"
      className="flex flex-col gap-5 border panel-surface p-5 sm:p-6"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-border)',
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            {isOnline ? (
              <Wifi size={20} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            ) : (
              <WifiOff size={20} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
            )}
            <span>Offline &amp; Install</span>
          </h2>
          <p className="mt-1 text-sm max-w-prose" style={{ color: 'var(--color-muted-text)' }}>
            {settings.appName} is built to work entirely offline on your device. Updates never
            reload the page automatically while you are working.
          </p>
        </div>

        <span
          className="inline-flex items-center gap-1.5 px-3 min-h-[32px] text-xs font-semibold border control-surface"
          style={{
            backgroundColor:
              swStatus === 'active' || swStatus === 'skipped-electron'
                ? 'var(--color-highlight)'
                : 'var(--color-background)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          <CheckCircle2
            size={14}
            aria-hidden="true"
            style={{
              color:
                swStatus === 'waiting' ? 'var(--color-accent)' : 'var(--color-primary)',
            }}
          />
          <span>{getSwBadgeLabel(swStatus)}</span>
        </span>
      </div>

      {/* Live update banner if a new version is waiting */}
      {needRefresh ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 p-4 border control-surface"
          style={{
            backgroundColor: 'var(--color-highlight)',
            borderColor: 'var(--color-primary)',
          }}
        >
          <div className="text-sm">
            <strong>New version available.</strong> Save your active work and update whenever you
            are ready.
          </div>
          <button
            type="button"
            onClick={() => void applyUpdate()}
            className="inline-flex items-center gap-1.5 px-4 min-h-[40px] text-sm font-semibold control-surface cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Update now</span>
          </button>
        </div>
      ) : null}

      {/* Status details */}
      <dl
        className="divide-y border-t border-b text-sm"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 py-3">
          <dt style={{ color: 'var(--color-muted-text)' }}>Connection</dt>
          <dd className="font-semibold">{isOnline ? 'Online' : 'Offline (using local cache)'}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 py-3">
          <dt style={{ color: 'var(--color-muted-text)' }}>Service worker</dt>
          <dd className="font-semibold text-right max-w-md">{swReason}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 py-3">
          <dt style={{ color: 'var(--color-muted-text)' }}>Cached offline files</dt>
          <dd className="font-semibold tabular-nums flex items-center gap-2">
            <span>
              {cachedAssetCount > 0
                ? `${cachedAssetCount} files (${cacheNames.length} cache${cacheNames.length === 1 ? '' : 's'})`
                : 'None cached in this context'}
            </span>
            {canCheckUpdates ? (
              <button
                type="button"
                onClick={() => void refreshCacheInfo()}
                className="px-2.5 min-h-[30px] text-xs font-semibold border control-surface cursor-pointer"
                style={{
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                Refresh
              </button>
            ) : null}
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 py-3">
          <dt style={{ color: 'var(--color-muted-text)' }}>Local storage used</dt>
          <dd className="font-semibold tabular-nums flex items-center gap-3">
            <span>
              {formatBytes(storageUsage.usageBytes)}
              {storageUsage.quotaBytes !== null
                ? ` of ${formatBytes(storageUsage.quotaBytes)}`
                : ''}
            </span>
            {storageUsage.supported && storageUsage.persisted === false ? (
              <button
                type="button"
                onClick={() => void requestPersistentStorage()}
                className="inline-flex items-center gap-1 px-2.5 min-h-[32px] text-xs font-semibold border control-surface cursor-pointer"
                style={{
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-primary)',
                }}
              >
                <HardDrive size={12} aria-hidden="true" />
                <span>Protect storage</span>
              </button>
            ) : null}
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 py-3">
          <dt style={{ color: 'var(--color-muted-text)' }}>External network requests</dt>
          <dd className="font-semibold inline-flex items-center gap-1.5">
            <ShieldCheck size={15} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <span>None — no third-party sites used</span>
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 py-3">
          <dt style={{ color: 'var(--color-muted-text)' }}>Last update check</dt>
          <dd className="font-semibold tabular-nums">{formatCheckTime(lastCheckedAt)}</dd>
        </div>
      </dl>

      {/* Install & Update actions */}
      <div className="flex flex-wrap items-center gap-3">
        {isInstalled || isElectron ? (
          <span
            className="inline-flex items-center gap-2 px-3.5 min-h-[40px] text-sm font-semibold border control-surface"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-border)',
            }}
          >
            <Smartphone size={16} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <span>
              {isElectron
                ? 'Running as the desktop app'
                : `${settings.appName} is already installed`}
            </span>
          </span>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={async () => {
              const outcome = await promptInstall();
              if (outcome === 'accepted') {
                pushToast(`${settings.appName} installed for offline use.`);
              }
            }}
            className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <Download size={16} aria-hidden="true" />
            <span>Install {settings.appName}</span>
          </button>
        ) : isIOS ? (
          <button
            type="button"
            onClick={() => setIosGuideOpen(true)}
            className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-semibold border control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <Smartphone size={16} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <span>How to install on iPhone / iPad</span>
          </button>
        ) : (
          <span className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
            Install becomes available when opened directly on a supported HTTPS browser (Chrome,
            Edge, or Safari).
          </span>
        )}

        {canCheckUpdates ? (
          <button
            type="button"
            disabled={checkingUpdate || !isOnline}
            onClick={() => void checkForUpdates()}
            className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-semibold border control-surface cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <RefreshCw
              size={15}
              aria-hidden="true"
              className={checkingUpdate ? 'animate-spin' : ''}
            />
            <span>{checkingUpdate ? 'Checking…' : 'Check for updates'}</span>
          </button>
        ) : null}
      </div>

      {/* Checklist of precached offline components */}
      <div
        className="p-4 border control-surface"
        style={{
          backgroundColor: 'var(--color-background)',
          borderColor: 'var(--color-border)',
        }}
      >
        <h3 className="text-sm font-bold mb-2">Included for airplane-mode use</h3>
        <ul className="space-y-1.5 text-sm">
          {PRECACHED_ITEMS.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <CheckCircle2
                size={15}
                aria-hidden="true"
                className="shrink-0 mt-0.5"
                style={{ color: 'var(--color-primary)' }}
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <Modal
        open={iosGuideOpen}
        title={`Install ${settings.appName} on iPhone or iPad`}
        onClose={() => setIosGuideOpen(false)}
        maxWidthClass="max-w-sm"
        footer={
          <button
            type="button"
            onClick={() => setIosGuideOpen(false)}
            className="px-4 min-h-[40px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            Close
          </button>
        }
      >
        <ol className="list-decimal pl-5 space-y-2 text-sm leading-relaxed">
          <li>
            Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
          </li>
          <li>
            Scroll down and choose <strong>Add to Home Screen</strong>.
          </li>
          <li>
            Tap <strong>Add</strong>. The app will launch in its own window and work offline.
          </li>
        </ol>
      </Modal>
    </section>
  );
}
