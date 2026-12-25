import { generateId } from './projectModel.ts';

export const LOCK_PREFIX = 'mathspace.tablock.v1.';
export const LOCK_HEARTBEAT_MS = 4000;
export const LOCK_STALE_MS = 12000;
const CHANNEL_NAME = 'mathspace-project-locks-v1';

export interface ProjectTabLockEntry {
  tabId: string;
  projectId: string;
  heartbeatAt: number;
}

export interface LockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function isLockConflict(
  existing: ProjectTabLockEntry | null,
  currentTabId: string,
  nowMs: number,
  staleAfterMs = LOCK_STALE_MS,
): boolean {
  if (!existing) {
    return false;
  }
  if (existing.tabId === currentTabId) {
    return false;
  }
  return nowMs - existing.heartbeatAt <= staleAfterMs;
}

export function parseLockEntry(raw: string | null): ProjectTabLockEntry | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ProjectTabLockEntry>;
    if (
      typeof parsed.tabId === 'string' &&
      typeof parsed.projectId === 'string' &&
      typeof parsed.heartbeatAt === 'number'
    ) {
      return {
        tabId: parsed.tabId,
        projectId: parsed.projectId,
        heartbeatAt: parsed.heartbeatAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function createProjectTabLockManager(
  onConflictChange: (hasConflict: boolean, projectId: string | null) => void,
  customStorage?: LockStorage,
) {
  const tabId = generateId('tab');
  let activeProjectId: string | null = null;
  let heartbeatTimer: number | null = null;
  let channel: BroadcastChannel | null = null;
  const storage: LockStorage | null =
    customStorage ??
    (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);

  function lockKey(projectId: string): string {
    return `${LOCK_PREFIX}${projectId}`;
  }

  function safeReadLock(projectId: string): ProjectTabLockEntry | null {
    if (!storage) return null;
    try {
      return parseLockEntry(storage.getItem(lockKey(projectId)));
    } catch {
      return null;
    }
  }

  function safeWriteLock(entry: ProjectTabLockEntry): void {
    if (!storage) return;
    try {
      storage.setItem(lockKey(entry.projectId), JSON.stringify(entry));
    } catch {
      // Ignore storage quota/privacy issues.
    }
  }

  function safeRemoveLock(projectId: string): void {
    if (!storage) return;
    try {
      const existing = safeReadLock(projectId);
      if (existing && existing.tabId === tabId) {
        storage.removeItem(lockKey(projectId));
      }
    } catch {
      // Ignore storage errors.
    }
  }

  function broadcast(payload: { type: 'claim' | 'release'; projectId: string; tabId: string; at: number }): void {
    try {
      channel?.postMessage(payload);
    } catch {
      // BroadcastChannel closed or unsupported.
    }
  }

  function checkAndClaim(projectId: string): boolean {
    const now = Date.now();
    const existing = safeReadLock(projectId);
    const conflict = isLockConflict(existing, tabId, now);
    onConflictChange(conflict, projectId);

    // Always advertise our presence so the first tab also warns the user.
    if (!conflict) {
      safeWriteLock({ tabId, projectId, heartbeatAt: now });
    }
    broadcast({ type: 'claim', projectId, tabId, at: now });
    return conflict;
  }

  function release(): void {
    if (heartbeatTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (activeProjectId) {
      const prevId = activeProjectId;
      activeProjectId = null;
      safeRemoveLock(prevId);
      broadcast({ type: 'release', projectId: prevId, tabId, at: Date.now() });
    }
    onConflictChange(false, null);
  }

  function handleStorageEvent(event: StorageEvent): void {
    if (!activeProjectId || event.key !== lockKey(activeProjectId)) {
      return;
    }
    const entry = parseLockEntry(event.newValue);
    if (isLockConflict(entry, tabId, Date.now())) {
      onConflictChange(true, activeProjectId);
    }
  }

  function handleChannelMessage(event: MessageEvent): void {
    const data = event.data as {
      type?: 'claim' | 'release';
      projectId?: string;
      tabId?: string;
    } | null;
    if (!data || !activeProjectId || data.projectId !== activeProjectId || data.tabId === tabId) {
      return;
    }
    if (data.type === 'claim') {
      onConflictChange(true, activeProjectId);
      // Echo back so the newly opened tab definitely sees us too.
      broadcast({ type: 'claim', projectId: activeProjectId, tabId, at: Date.now() });
    } else if (data.type === 'release') {
      const remaining = safeReadLock(activeProjectId);
      onConflictChange(isLockConflict(remaining, tabId, Date.now()), activeProjectId);
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorageEvent);
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(CHANNEL_NAME);
        channel.addEventListener('message', handleChannelMessage);
      } catch {
        channel = null;
      }
    }
  }

  return {
    tabId,
    claim(projectId: string | null): void {
      if (activeProjectId === projectId) {
        return;
      }
      release();
      if (!projectId) {
        return;
      }
      activeProjectId = projectId;
      checkAndClaim(projectId);

      if (typeof window !== 'undefined') {
        heartbeatTimer = window.setInterval(() => {
          if (!activeProjectId) return;
          const now = Date.now();
          const current = safeReadLock(activeProjectId);
          if (isLockConflict(current, tabId, now)) {
            onConflictChange(true, activeProjectId);
          } else {
            safeWriteLock({ tabId, projectId: activeProjectId, heartbeatAt: now });
          }
        }, LOCK_HEARTBEAT_MS);
      }
    },
    release,
    destroy(): void {
      release();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorageEvent);
      }
      if (channel) {
        channel.removeEventListener('message', handleChannelMessage);
        channel.close();
        channel = null;
      }
    },
  };
}
