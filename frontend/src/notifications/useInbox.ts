import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { readSession, TOKEN_KEY } from '../auth/session';
import { HttpError } from '../api/client';
import { createInboxApi, type PaymentCandidate } from './api';
import { SUBSCRIPTIONS_CHANGED } from '../subscriptions/events';
import type { InboxNotification } from './inboxModel';
import { SUBSCRIPTIONS_CHANGED } from '../subscriptions/events';

type InboxResult = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: InboxNotification[] };
export function useInbox(enabled: boolean, open: boolean) {
  const { logout } = useAuth();
  const [state, setState] = useState<InboxResult>({ kind: 'loading' });
  const [paymentState, setPaymentState] = useState<{ kind: 'loading' | 'error' | 'ready'; items: PaymentCandidate[] }>({ kind: 'loading', items: [] });
  const [revision, setRevision] = useState(0);
  const [pendingRead, setPendingRead] = useState<ReadonlySet<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<ReadonlySet<string>>(new Set());
  const [deleteError, setDeleteError] = useState('');
  const [deleteMessage, setDeleteMessage] = useState('');
  const [readError, setReadError] = useState('');
  const mutations = useRef(new Map<string, AbortController>());
  const generation = useRef(0);
  const mounted = useRef(true);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; for (const controller of mutations.current.values()) controller.abort(); mutations.current.clear(); };
  }, []);
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener(SUBSCRIPTIONS_CHANGED, reload);
    return () => window.removeEventListener(SUBSCRIPTIONS_CHANGED, reload);
  }, [enabled, reload]);
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener(SUBSCRIPTIONS_CHANGED, reload);
    return () => window.removeEventListener(SUBSCRIPTIONS_CHANGED, reload);
  }, [enabled, reload]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const api = createInboxApi(import.meta.env.VITE_API_BASE_URL || '/api');
    const started = generation.current;
    const unauthorized = (error: unknown) => { if (error instanceof HttpError && error.status === 401) logout(); };
    // Keep an open card/modal mounted during refresh and in-flight read requests.
    api.list(readSession(TOKEN_KEY) ?? '', controller.signal).then(items => {
      if (controller.signal.aborted) return;
      if (started !== generation.current) { reload(); return; }
      setState({ kind: 'ready', items });
    }).catch(error => { if (!controller.signal.aborted) { unauthorized(error); setState({ kind: 'error' }); } });
    if (open) {
      api.payments(readSession(TOKEN_KEY) ?? '', controller.signal).then(items => { if (!controller.signal.aborted) setPaymentState({ kind: 'ready', items }); })
        .catch(error => { if (!controller.signal.aborted) { unauthorized(error); setPaymentState({ kind: 'error', items: [] }); } });
    }
    return () => controller.abort();
  }, [enabled, open, revision, logout, reload]);
  async function markRead(id: string) {
    if (!enabled || mutations.current.has(id) || state.kind !== 'ready' || !state.items.some(item => item.id === id && !item.read)) return;
    const controller = new AbortController();
    mutations.current.set(id, controller);
    setPendingRead(current => new Set(current).add(id)); setReadError('');
    try {
      await createInboxApi(import.meta.env.VITE_API_BASE_URL || '/api').markRead(readSession(TOKEN_KEY) ?? '', id, controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      generation.current += 1;
      setState(current => current.kind === 'ready' ? { ...current, items: current.items.map(item => item.id === id ? { ...item, read: true } : item) } : current);
    } catch (error) {
      if (!mounted.current || controller.signal.aborted) return;
      if (error instanceof HttpError && error.status === 401) logout();
      else setReadError(error instanceof Error ? error.message : 'Не удалось сохранить прочтение. Попробуйте ещё раз.');
    } finally {
      mutations.current.delete(id);
      if (mounted.current) setPendingRead(current => { const next = new Set(current); next.delete(id); return next; });
    }
  }
  async function remove(id: string) {
    if (!enabled || mutations.current.has(id)) return;
    const controller = new AbortController();
    mutations.current.set(id, controller);
    setPendingDelete(current => new Set(current).add(id)); setDeleteError(''); setDeleteMessage('');
    try {
      await createInboxApi(import.meta.env.VITE_API_BASE_URL || '/api').remove(readSession(TOKEN_KEY) ?? '', id, controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      generation.current += 1;
      setState(current => current.kind === 'ready' ? { ...current, items: current.items.filter(item => item.id !== id) } : current);
      setDeleteMessage('Уведомление удалено.');
    } catch (error) {
      if (!mounted.current || controller.signal.aborted) return;
      if (error instanceof HttpError && error.status === 401) logout();
      else { setDeleteError(error instanceof Error ? error.message : 'Не удалось удалить уведомление.'); reload(); }
    } finally {
      mutations.current.delete(id);
      if (mounted.current) setPendingDelete(current => { const next = new Set(current); next.delete(id); return next; });
    }
  }
  function paymentConfirmed(id: string) {
    generation.current += 1;
    setState(current => current.kind === 'ready' ? { ...current, items: current.items.filter(item => item.subscriptionId !== id || !['PAYMENT_REMINDER', 'PAYMENT_PROBLEM'].includes(item.type)) } : current);
    reload();
  }
  return { state, paymentState, reload, markRead, pendingRead, readError, remove, pendingDelete, deleteError, deleteMessage, paymentConfirmed };
}
