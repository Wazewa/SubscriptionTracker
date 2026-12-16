import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApiAction } from '../api/useApiAction';
import { createSubscriptionsApi } from '../subscriptions/api';
import { subscriptionPayload, type FormValues } from '../subscriptions/formModel';
import { useSubscriptions } from '../subscriptions/useSubscriptions';
import { useLeaveGuard } from './UnsavedChanges';
import SubscriptionForm from './SubscriptionForm';
import { useToast } from '../notifications/ToastProvider';

export default function SubscriptionEditor({ id }: { id?: string }) {
  const { setDirty, sessionExpired } = useLeaveGuard();
  const navigate = useNavigate();
  const { state, isDemo, reload } = useSubscriptions();
  const [lastReady, setLastReady] = useState<Extract<typeof state, { kind: 'ready' }>>();
  useEffect(() => {
    if (sessionExpired) setLastReady(undefined);
    else if (state.kind === 'ready' && (!id || state.rows.some(row => row.id === id))) setLastReady(state);
  }, [state, id, sessionExpired]);
  const { notify } = useToast();
  const { pending, error, run } = useApiAction((message) => notify(`Не удалось сохранить подписку. ${message}`, { kind: 'error' }));
  const mode = id ? 'edit' : 'create';
  if (sessionExpired) {
    // Keep the existing form instance, without passing cached subscriptions or categories.
    return <SubscriptionForm key={id || 'create'} mode={mode} categories={[]} draftOnly
      notice="Сессия истекла. Войдите снова, чтобы сохранить изменения."
      onCancel={() => navigate('/login')} />;
  }
  const data = state.kind === 'ready' ? state : lastReady;
  if (!data) {
    if (state.kind === 'error') return <section role="alert" className="rounded-3xl bg-white p-6"><p>{state.message}</p><button type="button" onClick={reload} className="mt-4 underline">Повторить загрузку</button></section>;
    return <p role="status" className="skeleton max-w-[680px] rounded-3xl p-8">Загружаем форму и категории…</p>;
  }
  const subscription = id ? data.rows.find(row => row.id === id) ?? lastReady?.rows.find(row => row.id === id) : undefined;
  if (id && !subscription) return <section className="rounded-3xl bg-white p-6"><h2>Подписка не найдена</h2><p className="mt-3">Запись отсутствует или недоступна этому аккаунту.</p><Link to="/subscriptions" className="mt-4 inline-block underline">К списку подписок</Link></section>;
  const { categories } = data;
  async function save(values: FormValues, templateId?: number) {
    const result = await run(async (token, signal) => {
      const api = createSubscriptionsApi(import.meta.env.VITE_API_BASE_URL || '/api');
      const payload = subscriptionPayload(values, categories, subscription?.nextPaymentDate);
      if (templateId && !id) payload.templateId = templateId;
      return id ? api.update(token, id, payload, categories, signal) : api.create(token, payload, categories, signal);
    });
    if (result) {
      setDirty(false);
      notify(id ? 'Подписка обновлена' : 'Подписка создана');
      navigate('/subscriptions', { replace: true });
    }
  }
  return <SubscriptionForm key={id || 'create'} mode={mode} initialSubscription={subscription}
    categories={categories} pending={pending} isDemo={isDemo} notice={error || (state.kind === 'error' ? state.message : undefined)} onSubmit={save} onCancel={() => navigate('/subscriptions')} />;
}
