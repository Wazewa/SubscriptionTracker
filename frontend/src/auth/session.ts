export const TOKEN_KEY = 'subscription-tracker.token';
export const DEMO_KEY = 'subscription-tracker.demo';
const EXPIRED_SESSION_KEY = 'subscription-tracker.session-expired';
type SessionStorage = Pick<Storage, 'getItem' | 'removeItem'>;

function browserStorage(): Storage | null {
  try { return window.sessionStorage; } catch { return null; }
}

export function readSession(key: string, storage: Pick<Storage, 'getItem'> | null = browserStorage()): string | null {
  try {
    if (key === TOKEN_KEY && storage?.getItem(EXPIRED_SESSION_KEY) === 'true') return null;
    return storage?.getItem(key) ?? null;
  } catch { return null; }
}

export function markSessionExpired(storage: Pick<Storage, 'setItem'> | null = browserStorage()): void {
  try { storage?.setItem(EXPIRED_SESSION_KEY, 'true'); } catch { /* The leave guard also blocks requests in memory. */ }
}

export function storeAuthSession(token: string, storage: Pick<Storage, 'setItem' | 'removeItem'> = sessionStorage): void {
  storage.removeItem(DEMO_KEY);
  storage.setItem(TOKEN_KEY, token);
  storage.removeItem(EXPIRED_SESSION_KEY);
}

export function clearAuthSession(storage: SessionStorage | null = browserStorage()): void {
  try {
    storage?.removeItem(TOKEN_KEY);
    storage?.removeItem(EXPIRED_SESSION_KEY);
  } catch { /* Keep the expiry marker if the old token could not be removed. */ }
  // Remove keys independently: failure for one must not skip the other.
  // Never clear unrelated application/browser data.
  for (const key of [DEMO_KEY, 'subscription-tracker.vk-login']) {
    try { storage?.removeItem(key); } catch { /* In-memory logout still works when storage is unavailable. */ }
  }
}
