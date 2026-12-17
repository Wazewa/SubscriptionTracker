import { useState } from 'react';
import DashboardModal from './DashboardModal';
import SubscriptionIcon from './SubscriptionIcon';
import { useApiAction } from '../api/useApiAction';
import { useToast } from '../notifications/ToastProvider';
import { createSubscriptionsApi } from '../subscriptions/api';
import { SUBSCRIPTIONS_CHANGED } from '../subscriptions/events';
import { formatSubscriptionMoney, periodLabels, subscriptionStatusLabels, type Subscription } from '../subscriptions/model';

export default function SubscriptionStatusDialog({ subscription, onClose, onSaved, isDemo = false }: {
  subscription: Subscription; onClose: () => void; onSaved?: (subscription: Subscription) => void; isDemo?: boolean;
}) {
  const [selected, setSelected] = useState(subscription.status);
  const { pending, error, run } = useApiAction();
  const { notify } = useToast();
  const changed = selected !== subscription.status;
  const close = () => { if (!pending) onClose(); };
  async function save() {
    if (!changed || pending || isDemo) return;
    const result = await run((token, signal) => createSubscriptionsApi(import.meta.env.VITE_API_BASE_URL || '/api').changeStatus(token, subscription.id, selected, signal));
    if (!result) return;
    onSaved?.(result.value);
    onClose();
    window.dispatchEvent(new Event(SUBSCRIPTIONS_CHANGED));
    notify(`Статус «${subscription.name}»: ${subscriptionStatusLabels[result.value.status]}`);
  }
  return <DashboardModal titleId="subscription-status-title" onClose={close}>
    <header className="inbox-heading subscription-status-heading"><h2 id="subscription-status-title" tabIndex={-1} className="font-unbounded">Изменить статус подписки?</h2><button type="button" className="inbox-close" aria-label="Закрыть окно статуса" disabled={pending} onClick={close}>×</button></header>
    <div className="inbox-detail subscription-status-content" aria-busy={pending}>
      <div className="rounded-2xl border border-[#e3e7df] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3"><SubscriptionIcon name={subscription.name} iconUrl={subscription.iconUrl} /><strong className="break-words">{subscription.name}</strong></div>
          <span>{formatSubscriptionMoney(subscription.amountMinor)} · {periodLabels[subscription.period]}{subscription.period === 'custom' ? ` (${subscription.periodDays} дн.)` : ''}</span>
        </div>
        <p className="mt-3 flex flex-wrap justify-between gap-2">Текущий статус <strong className={`subscription-current-status subscription-current-status--${subscription.status.toLowerCase()}`}><span aria-hidden="true" />{subscriptionStatusLabels[subscription.status]}</strong></p>
      </div>
      <fieldset className="status-options" disabled={pending}><legend>Новый статус</legend><div className="status-options-group">
        {(['ACTIVE', 'PAUSED', 'UNPAID'] as const).map(status => <label key={status} className={status === 'UNPAID' ? 'text-[#962465]' : status === 'PAUSED' ? 'text-[#606960]' : 'text-[#285d25]'}><input type="radio" name="subscription-status" value={status} checked={selected === status} onChange={() => setSelected(status)} />{subscriptionStatusLabels[status]}</label>)}
      </div></fieldset>
      <p className="inbox-payment-hint" id="status-effect">{selected === 'PAUSED' ? 'Подписка будет на паузе: новые напоминания отключатся, подписка не будет учитываться в будущих расходах. Её данные сохранятся.' : selected === 'UNPAID' ? 'Подписка останется в списке как неоплаченная и не будет учитываться в будущих расходах.' : subscription.status === 'UNPAID' ? 'Подписка станет активной. Следующая дата списания будет рассчитана от сегодняшнего дня на один период вперёд, прежние напоминания будут архивированы.' : subscription.status === 'PAUSED' ? 'Подписка станет активной. Сервер актуализирует дату следующего списания и возобновит напоминания.' : 'Подписка учитывается в будущих расходах. Для подтверждения оплаты используйте действие в уведомлении.'}</p>
      {isDemo && <p className="inbox-payment-hint" id="status-demo">Демо: выбранный статус не сохраняется, реальные данные не меняются.</p>}
      {error && <div role="alert" className="inbox-payment-error"><p>{error}</p><button type="button" className="inbox-read-button mt-2" disabled={pending} onClick={() => { window.dispatchEvent(new Event(SUBSCRIPTIONS_CHANGED)); onClose(); }}>Обновить список</button></div>}
      {pending && <p role="status" className="inbox-payment-hint">Сохраняем статус…</p>}
      <div className="inbox-actions"><button type="button" className="subscription-status-cancel" disabled={pending} onClick={close}>Отмена</button><button type="button" className="inbox-primary" disabled={pending || !changed || isDemo} aria-describedby={isDemo ? 'status-demo' : 'status-effect'} onClick={() => void save()}>{pending ? 'Сохраняем…' : selected === 'PAUSED' ? 'Приостановить' : 'Сохранить'}</button></div>
    </div>
  </DashboardModal>;
}
