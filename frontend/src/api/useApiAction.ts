import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { ApiError } from '../auth/api';
import { useSessionExpiry } from '../auth/useSessionExpiry';
import { useLeaveGuard } from '../components/UnsavedChanges';
import { readSession, TOKEN_KEY } from '../auth/session';
import { HttpError } from './client';
export function useApiAction(onError?: (message: string) => void) {
  const { user } = useAuth();
  const expireSession = useSessionExpiry();
  const { sessionExpired, isSessionExpired } = useLeaveGuard();
  const [pending, setPending] = useState(false); const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null); const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort(); }; }, []);
  useLayoutEffect(() => {
    if (sessionExpired) controller.current?.abort();
  }, [sessionExpired]);
  async function run<T>(operation: (token: string, signal: AbortSignal) => Promise<T>): Promise<{ value: T } | null> {
    if (controller.current || isSessionExpired()) return null;
    if (user?.isDemo) { const message = 'Демо-режим: изменения не отправляются на сервер.'; setError(message); onError?.(message); return null; }
    const current = new AbortController(); controller.current = current; setPending(true); setError('');
    try { const value = await operation(readSession(TOKEN_KEY) || '', current.signal); return !current.signal.aborted && mounted.current && !isSessionExpired() ? { value } : null; }
    catch (error) {
      if (!current.signal.aborted && mounted.current) {
        if ((error instanceof HttpError || error instanceof ApiError) && error.status === 401) expireSession();
        else {
          const message = error instanceof Error ? error.message : 'Не удалось выполнить действие.';
          setError(message); onError?.(message);
        }
      }
      return null;
    } finally { if (mounted.current) setPending(false); if (controller.current === current) controller.current = null; }
  }
  return { pending, error, run };
}
