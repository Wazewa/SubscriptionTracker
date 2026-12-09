import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardModal from './DashboardModal';
import { useApiAction } from '../api/useApiAction';
import { createInboxApi, paymentsToConfirm, type PaymentCandidate } from '../notifications/api';
import { SUBSCRIPTIONS_CHANGED } from '../subscriptions/events';
import { formatSubscriptionMoney } from '../subscriptions/model';

export default function PaymentConfirmations({ state, onReload, onCloseInbox, compact = false, mode = 'problem', isDemo = false, onConfirmed }: {
  state: { kind: 'loading' | 'ready' | 'error'; items: PaymentCandidate[] }; onReload: () => void; onCloseInbox: () => void; compact?: boolean; mode?: 'reminder' | 'problem'; isDemo?: boolean; onConfirmed?: (id: string, message: string) => void;
}) {
  const navigate = useNavigate();
  const [declined, setDeclined] = useState<PaymentCandidate | null>(null);
  const [selected, setSelected] = useState<PaymentCandidate | null>(null);
  const [message, setMessage] = useState('');
  const { run, pending, error } = useApiAction();
  const reminders = new Set(compact && mode === 'reminder' ? state.items.map(item => item.id) : []);
  const candidates = paymentsToConfirm(state.items, undefined, reminders);
  const canConfirm = (item: PaymentCandidate) => paymentsToConfirm([item], undefined, reminders).length > 0;
  const amount = (item: PaymentCandidate) => formatSubscriptionMoney(Math.round(item.amount * 100));
  async function confirm(item: PaymentCandidate) {
    if (isDemo || !canConfirm(item)) return;
    setMessage('');
    const result = await run((token, signal) => createInboxApi(import.meta.env.VITE_API_BASE_URL || '/api').confirm(token, item.id, signal));
    if (result) {
      setSelected(null);
      const success = `Оплата «${item.name}» подтверждена. Следующее списание: ${new Date(`${result.value.date}T12:00:00`).toLocaleDateString('ru-RU')}.`;
      if (onConfirmed) onConfirmed(item.id, success);
      else setMessage(success);
      window.dispatchEvent(new Event(SUBSCRIPTIONS_CHANGED));
    }
    // Уточняем результат чтением с сервера, не повторяя подтверждение автоматически.
    if (!result) onReload();
  }
  function goToSubscription(item: PaymentCandidate, remove: boolean) {
    onCloseInbox();
    navigate(remove ? '/subscriptions' : `/subscriptions/${encodeURIComponent(item.id)}/edit`, remove ? { state: { deleteSubscriptionId: item.id } } : undefined);
  }
  return <section aria-label="Подтверждение списаний" className="inbox-payment-section">
    {selected && <DashboardModal titleId="payment-confirm-title" onClose={() => { if (!pending) setSelected(null); }}><header className="inbox-heading"><div><h2 id="payment-confirm-title" tabIndex={-1}>Подтвердить списание?</h2></div><button type="button" className="inbox-close" disabled={pending} onClick={() => setSelected(null)} aria-label="Закрыть подтверждение">×</button></header><div className="inbox-detail"><p>Оплата {amount(selected)} за «{selected.name}» прошла?</p><p className="inbox-payment-hint">Подтверждение обновит дату следующего платежа. Деньги с карты не списываются.</p>{!canConfirm(selected) && <p className="inbox-payment-hint">Подтверждение сейчас недоступно. Обновите список уведомлений.</p>}{error && <p role="alert" className="inbox-payment-error">{error}</p>}{isDemo && <p className="inbox-payment-hint">Демо-режим: подтверждение оплаты недоступно, реальные данные не меняются.</p>}<div className="inbox-actions"><button type="button" className="inbox-read-button" disabled={pending} onClick={() => setSelected(null)}>Отмена</button><button type="button" className="inbox-primary" disabled={pending || isDemo || !canConfirm(selected)} onClick={() => void confirm(selected)}>{pending ? 'Сохраняем…' : 'Да, оплата прошла'}</button></div></div></DashboardModal>}
    {declined && <DashboardModal titleId="payment-declined-title" onClose={() => setDeclined(null)}><header className="inbox-heading"><div><h2 id="payment-declined-title" tabIndex={-1}>Что делать с подпиской?</h2><p>Списание за «{declined.name}» не подтверждено. Выберите дальнейшее действие.</p></div><button type="button" className="inbox-close" aria-label="Закрыть выбор действия" onClick={() => setDeclined(null)}>×</button></header><div className="inbox-detail"><div className="inbox-actions"><button type="button" className="inbox-danger" onClick={() => goToSubscription(declined, true)}>Удалить подписку</button><button type="button" className="inbox-primary" onClick={() => goToSubscription(declined, false)}>Редактировать подписку</button></div><p className="inbox-payment-hint">Удаление потребуется подтвердить отдельно.</p><button type="button" className="inbox-read-button" onClick={() => setDeclined(null)}>Отмена</button></div></DashboardModal>}
    {message && <p role="status" className="inbox-payment-message">{message}</p>}
    {!selected && error && <p role="alert" className="inbox-payment-error">{error}</p>}
    {state.kind === 'loading' && <p role="status">Проверяем даты списаний…</p>}
    {state.kind === 'error' && <div role="alert"><p>Не удалось загрузить платежи.</p><button type="button" className="inbox-read-button" onClick={onReload}>Обновить платежи</button></div>}
    {state.kind === 'ready' && candidates.length > 0 && <>
      {!compact && <h3 className="inbox-day">Требуют подтверждения</h3>}
      {!compact && <p className="inbox-payment-hint">Подтвердите только платежи, которые уже состоялись.</p>}
      {candidates.map(item => <article key={item.id} className={compact ? 'inbox-payment-compact' : 'inbox-card'}><div className="inbox-card-body">
        {!compact && <h4 className="inbox-card-heading">{item.name} — {amount(item)}</h4>}
        {!compact && <p className="inbox-message">Дата списания: {new Date(`${item.date}T12:00:00`).toLocaleDateString('ru-RU')}</p>}
        <div className="inbox-card-footer"><p>{mode === 'reminder' && compact ? 'Подтвердить списание' : 'Подтвердить оплату?'}</p><div className="inbox-actions"><button type="button" className="inbox-primary" disabled={pending} onClick={() => { setSelected(item); setMessage(''); }}>{mode === 'reminder' && compact ? 'Подтвердить' : 'Да'}</button>{(!compact || mode === 'problem') && <button type="button" className="inbox-read-button" disabled={pending} onClick={() => setDeclined(item)}>Нет</button>}</div></div>
      </div></article>)}
    </>}
  </section>;
}
