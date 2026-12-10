import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { parseSubscriptions } from '../src/subscriptions/model.ts';
import { parseInbox, parsePaymentCandidates } from '../src/notifications/api.ts';

const compiler = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-rub-tests',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  esbuild: { jsx: 'automatic' },
});
after(() => compiler.close());

const { AuthProvider } = await compiler.ssrLoadModule('/src/auth/AuthProvider.tsx');
const { default: Dashboard } = await compiler.ssrLoadModule('/src/pages/Dashboard.tsx');
const { default: SubscriptionForm } = await compiler.ssrLoadModule('/src/components/SubscriptionForm.tsx');
const { default: SubscriptionsTable } = await compiler.ssrLoadModule('/src/components/SubscriptionsTable.tsx');
const { default: NotificationCenter } = await compiler.ssrLoadModule('/src/components/NotificationCenter.tsx');
const { default: PaymentConfirmations } = await compiler.ssrLoadModule('/src/components/PaymentConfirmations.tsx');
const render = (Component, props = {}) => renderToStaticMarkup(createElement(MemoryRouter, null,
  createElement(AuthProvider, null, createElement(Component, props))));
const noForeignMoney = html => assert.doesNotMatch(html, /\b(?:RUB|USD|EUR|CNY)\b|[$€¥]|[Вв]алют|[Кк]онвертац|[Кк]урс обмена/);
const dto = { id: 1, name: 'Кино', amount: 299.99, currency: 'RUB', categoryId: 1, period: 'MONTHLY',
  periodDays: null, nextPaymentDate: '2099-01-01', status: 'ACTIVE' };

test('Dashboard retains its month control and add action without any currency selector', () => {
  const html = render(Dashboard);
  assert.match(html, /aria-label="Месяц сводки"/);
  assert.equal((html.match(/type="month"/g) || []).length, 1);
  assert.doesNotMatch(html, /title="Сводка за месяц"|>месяц<\/span>/);
  assert.match(html, /Добавить подписку/);
  assert.doesNotMatch(html, /<select/);
  noForeignMoney(html);
});

test('create and edit forms label prices in rubles and offer only period and category choices', () => {
  for (const mode of ['create', 'edit']) {
    const html = render(SubscriptionForm, { mode, onCancel() {}, onSubmit() {}, categories: [{ id: '1', name: 'Кино' }],
      initialSubscription: mode === 'edit' ? parseSubscriptions([dto])[0] : undefined });
    assert.match(html, /Стоимость за период, ₽/);
    assert.equal((html.match(/<select/g) || []).length, 2);
    assert.match(html, /id="subscription-period"/);
    assert.match(html, /id="subscription-category"/);
    if (mode === 'edit') assert.match(html, /id="subscription-price"[^>]*value="299.99"/);
    noForeignMoney(html);
  }
});

test('subscription table preserves monthly and full annual charges with the ruble sign', () => {
  const rows = parseSubscriptions([dto, { ...dto, id: 2, amount: 120.35, period: 'YEARLY' }]);
  const html = render(SubscriptionsTable, { rows, onDelete() {} });
  assert.match(html, /299,99\s₽/);
  assert.match(html, /120,35\s₽ за период/);
  noForeignMoney(html);
});

test('notification list renders server rubles as a sign and retains the original API message', () => {
  const items = parseInbox([{ id: 1, type: 'PAYMENT_SUCCESS', read: false, message: 'Оплата подтверждена: «Кино» на 299.99 RUB', createdAt: '2026-11-25T10:00:00Z' }]);
  const html = render(NotificationCenter, { state: { kind: 'ready', items }, read: new Set(), subscriptions: [],
    subscriptionsReady: true, paymentKind: 'ready', paymentCount: 0, onRead() {}, onHide() {}, onClose() {} });
  assert.match(html, /299,99\s₽/);
  assert.match(items[0].message, /299.99 RUB/);
  noForeignMoney(html);
});

test('payment confirmation list shows the exact ruble charge', () => {
  const items = parsePaymentCandidates([{ ...dto, nextPaymentDate: '2000-01-01', amount: 123.45 }]);
  const html = render(PaymentConfirmations, { state: { kind: 'ready', items }, onReload() {}, onCloseInbox() {} });
  assert.match(html, /123,45\s₽/);
  assert.match(html, /Подтвердить оплату/);
  noForeignMoney(html);
});
