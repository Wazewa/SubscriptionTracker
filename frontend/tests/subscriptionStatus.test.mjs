import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h } from 'react';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { createSubscriptionsApi } from '../src/subscriptions/api.ts';

const dto = { id: 1, name: 'Кино', amount: 100, currency: 'RUB', categoryId: 1, period: 'MONTHLY', nextPaymentDate: '2099-01-01', status: 'ACTIVE', periodDays: null };
test('status PATCH sends only status, validates response identity and accepts an unchanged past date', async () => {
  const api = createSubscriptionsApi('/api', async (url, options) => {
    assert.equal(url, '/api/subscriptions/1/status'); assert.equal(options.method, 'PATCH');
    assert.deepEqual(JSON.parse(options.body), { status: 'PAUSED' });
    assert.equal(options.headers.Authorization, 'Bearer token');
    return Response.json({ ...dto, status: 'PAUSED', nextPaymentDate: '2020-01-01' });
  });
  assert.equal((await api.changeStatus('token', '1', 'PAUSED')).nextPaymentDate, '2020-01-01');
  for (const response of [{ ...dto, id: 2, status: 'PAUSED' }, dto, null]) {
    await assert.rejects(createSubscriptionsApi('/api', async () => Response.json(response)).changeStatus('token', '1', 'PAUSED'), /подтверд/);
  }
});
test('invalid status and ID never send; server rejection does not mention unrelated form fields', async () => {
  let calls = 0;
  const api = createSubscriptionsApi('/api', async () => { calls++; return new Response(null, { status: 400 }); });
  await assert.rejects(api.changeStatus('token', '1', 'CANCELLED'), /статус/);
  await assert.rejects(api.changeStatus('token', '../1', 'PAUSED'), /идентификатор/);
  assert.equal(calls, 0);
  await assert.rejects(api.changeStatus('token', '1', 'PAUSED'), /выбранный статус/);
});

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
const { window } = dom;
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Event: window.Event, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, Outlet, RouterProvider } = await import('react-router-dom');
const compiler = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-status-tests', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, esbuild: { jsx: 'automatic' } });
after(async () => { await compiler.close(); window.close(); });
const { AuthProvider } = await compiler.ssrLoadModule('/src/auth/AuthProvider.tsx');
const { ToastProvider } = await compiler.ssrLoadModule('/src/notifications/ToastProvider.tsx');
const { UnsavedChangesProvider } = await compiler.ssrLoadModule('/src/components/UnsavedChanges.tsx');
const { default: Page } = await compiler.ssrLoadModule('/src/pages/SubscriptionsPage.tsx');
const { default: Editor } = await compiler.ssrLoadModule('/src/components/SubscriptionEditor.tsx');
const { default: Dialog } = await compiler.ssrLoadModule('/src/components/SubscriptionStatusDialog.tsx');
const { parseSubscriptions } = await compiler.ssrLoadModule('/src/subscriptions/model.ts');
const { useDashboard } = await compiler.ssrLoadModule('/src/dashboard/useDashboard.ts');
const { useInbox } = await compiler.ssrLoadModule('/src/notifications/useInbox.ts');

function Probes() {
  const { state } = useDashboard('data'); useInbox(true, false);
  return h('output', { id: 'budget' }, state.kind === 'ready' ? state.stats.monthlyEquivalentMinor : state.kind);
}
async function mount(t, { edit = false, patch, demo = false } = {}) {
  let stored = { ...dto }; const calls = [];
  window.sessionStorage.clear(); window.sessionStorage.setItem('subscription-tracker.token', 'test');
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url, options });
    if (options.method === 'PATCH') {
      const selected = JSON.parse(options.body).status;
      const response = patch ? await patch(selected) : Response.json({ ...stored, status: selected });
      if (response.ok) stored = { ...stored, status: selected };
      return response;
    }
    if (url.endsWith('/auth/me')) return Response.json({ email: 'test@example.com' });
    if (url.includes('/admin/templates?')) return new Response(null, { status: 403 });
    if (url.endsWith('/subscriptions/me')) return Response.json([stored]);
    if (url.endsWith('/categories')) return Response.json([{ categoryId: 1, name: 'Кино' }]);
    if (url.endsWith('/notifications')) return Response.json([]);
    const month = new URL(url, 'http://localhost').searchParams.get('month');
    const amount = stored.status === 'ACTIVE' ? 100 : 0;
    if (url.includes('/dashboard/summary')) return Response.json({ month, currencies: [{ currency: 'RUB', monthlyEquivalent: amount, actualCharges: amount }] });
    if (url.includes('/dashboard/categories')) return Response.json({ month, currencies: [{ currency: 'RUB', totalAmount: amount, categories: amount ? [{ categoryId: 1, categoryName: 'Кино', amount, percentage: 100, other: false }] : [] }] });
    if (url.includes('/dashboard/upcoming')) return Response.json({ payments: [], totalCount: 0, totals: [] });
    throw new Error('Unexpected request: ' + url);
  });
  const router = createMemoryRouter([{ element: h(AuthProvider, null, h(ToastProvider, null, h(UnsavedChangesProvider, null, h(Outlet)))), children: [
    { path: '/test', element: demo ? h(Dialog, { subscription: parseSubscriptions([dto])[0], isDemo: true, onClose() {} }) : h('main', null, edit ? h(Editor, { id: '1' }) : h(Page), h(Probes)) },
    { path: '/login', element: 'Вход' },
  ] }], { initialEntries: ['/test'] });
  const root = createRoot(document.querySelector('#root'));
  t.after(async () => { await act(() => root.unmount()); router.dispose(); });
  await act(() => root.render(h(RouterProvider, { router })));
  return { calls, patches: () => calls.filter(c => c.options.method === 'PATCH') };
}
async function click(text) {
  const button = [...document.querySelectorAll('button')].find(e => e.textContent.trim() === text);
  assert.ok(button, text); await act(() => button.click());
}
async function open(edit = false) { await act(() => document.querySelector(edit ? '.inbox-read-button' : 'button[aria-label^="Изменить статус подписки"]').click()); }
async function choose(status) { await act(() => document.querySelector(`input[value="${status}"]`).click()); }

test('confirmed pause refreshes the real table, dashboard and notifications', async t => {
  const { calls, patches } = await mount(t);
  assert.equal(document.querySelector('#budget').textContent, '10000');
  const notifications = calls.filter(c => c.url.endsWith('/notifications')).length;
  await open(); await choose('PAUSED'); await click('Приостановить');
  assert.equal(patches().length, 1);
  assert.match(document.querySelector('button[aria-label^="Изменить статус подписки"]').textContent, /Неактивна/);
  assert.equal(document.querySelector('#budget').textContent, '0');
  assert.ok(calls.filter(c => c.url.endsWith('/notifications')).length > notifications);
  assert.equal(document.querySelector('dialog'), null);
});
test('same status and cancellation do not send PATCH', async t => {
  const { patches } = await mount(t); await open();
  const save = [...document.querySelectorAll('button')].find(b => b.textContent === 'Сохранить');
  assert.ok(save.disabled); await choose('UNPAID'); await click('Отмена');
  assert.equal(patches().length, 0);
});
test('server error keeps old status and offers a deliberate refresh', async t => {
  const { patches } = await mount(t, { patch: () => new Response(null, { status: 400 }) });
  await open(); await choose('PAUSED'); await click('Приостановить');
  assert.equal(patches().length, 1); assert.ok(document.querySelector('dialog [role="alert"]'));
  assert.match(document.querySelector('button[aria-label^="Изменить статус подписки"]').textContent, /Активна/);
  await click('Обновить список'); assert.equal(document.querySelector('dialog'), null);
});
test('pending save prevents double submission and closing', async t => {
  const deferred = Promise.withResolvers();
  const { patches } = await mount(t, { patch: () => deferred.promise });
  await open(); await choose('PAUSED'); await click('Приостановить');
  await click('Сохраняем…'); await click('Отмена');
  assert.equal(patches().length, 1); assert.ok(document.querySelector('dialog'));
  await act(() => deferred.resolve(Response.json({ ...dto, status: 'PAUSED' })));
  assert.equal(document.querySelector('dialog'), null);
});
test('status save from editor preserves unsaved fields and updates current status', async t => {
  await mount(t, { edit: true });
  const name = document.querySelector('#subscription-name');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(name, 'Мой черновик');
  await act(() => name.dispatchEvent(new window.Event('input', { bubbles: true })));
  await open(true); await choose('UNPAID'); await click('Сохранить');
  assert.equal(document.querySelector('#subscription-name').value, 'Мой черновик');
  assert.match(document.querySelector('.inbox-read-button').textContent, /Не оплачена/);
  assert.equal(!window.dispatchEvent(new window.Event('beforeunload', { cancelable: true })), true);
});
test('demo never sends status changes', async t => {
  const { patches } = await mount(t, { demo: true }); await choose('PAUSED'); await click('Приостановить');
  assert.equal(patches().length, 0); assert.match(document.body.textContent, /Демо: выбранный статус не сохраняется/);
});
