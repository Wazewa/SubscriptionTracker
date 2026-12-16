import { HttpError, createApiClient } from '../api/client.ts';
import { parseCategories, parseSubscriptions, validId } from './model.ts';
import type { Category, Subscription } from './model.ts';
import type { SubscriptionPayload } from './formModel.ts';
export { HttpError as SubscriptionsApiError } from '../api/client.ts';
export function createSubscriptionsApi(base = '/api', request: typeof fetch = fetch) {
  const send = createApiClient(base, request);
  const pathFor = (id: string) => {
    if (!/^\d+$/.test(id) || !validId(Number(id))) throw new Error('Некорректный идентификатор подписки.');
    return `/subscriptions/${encodeURIComponent(id)}`;
  };
  return {
    async categories(token: string, signal?: AbortSignal) { return parseCategories(await send('/categories', token, {}, signal)); },
    async list(token: string, signal?: AbortSignal, categories: Category[] = []) { return parseSubscriptions(await send('/subscriptions/me', token, {}, signal), categories); },
    async create(token: string, payload: SubscriptionPayload, categories: Category[], signal?: AbortSignal) {
      try { return parseSubscriptions([await send('/subscriptions', token, { method: 'POST', body: JSON.stringify(payload) }, signal)], categories)[0]; }
      catch (error) {
        if (payload.templateId && error instanceof HttpError && error.status === 409) throw new HttpError('Шаблон больше недоступен. Отвяжите его от формы и сохраните подписку вручную.', 409);
        throw error;
      }
    },
    async update(token: string, id: string, payload: SubscriptionPayload, categories: Category[], signal?: AbortSignal) {
      return parseSubscriptions([await send(pathFor(id), token, { method: 'PUT', body: JSON.stringify(payload) }, signal)], categories)[0];
    },
    async changeStatus(token: string, id: string, status: Subscription['status'], signal?: AbortSignal) {
      const path = `${pathFor(id)}/status`;
      if (!['ACTIVE', 'PAUSED', 'UNPAID'].includes(status)) throw new Error('Недоступный статус подписки.');
      let response: unknown;
      try { response = await send(path, token, { method: 'PATCH', body: JSON.stringify({ status }) }, signal); }
      catch (error) {
        if (error instanceof HttpError && error.status === 400) throw new HttpError('Сервер отклонил выбранный статус. Обновите список подписок.', 400);
        throw error;
      }
      let updated: Subscription;
      try { updated = parseSubscriptions([response])[0]; }
      catch { throw new Error('Не удалось подтвердить новый статус. Обновите список: изменение могло сохраниться.'); }
      if (updated.id !== id || updated.status !== status) throw new Error('Сервер не подтвердил выбранный статус. Обновите список перед повторной отправкой.');
      return updated;
    },
    async remove(token: string, id: string, signal?: AbortSignal) { await send(pathFor(id), token, { method: 'DELETE' }, signal); },
  };
}
