import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h } from 'react';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { readSession, TOKEN_KEY } from '../src/auth/session.ts';
import { SUBSCRIPTIONS_CHANGED } from '../src/subscriptions/events.ts';

const { window } = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement,
  IS_REACT_ACT_ENVIRONMENT: true });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, Outlet, RouterProvider } = await import('react-router-dom');
const compiler = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-session-expiry-tests',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }, esbuild: { jsx: 'automatic' } });
after(async () => { await compiler.close(); window.close(); });
const { ProtectedRoute } = await compiler.ssrLoadModule('/src/App.tsx');
const { AuthProvider } = await compiler.ssrLoadModule('/src/auth/AuthProvider.tsx');
const { UnsavedChangesProvider } = await compiler.ssrLoadModule('/src/components/UnsavedChanges.tsx');
const { ToastProvider } = await compiler.ssrLoadModule('/src/notifications/ToastProvider.tsx');
const { default: AppLayout } = await compiler.ssrLoadModule('/src/components/AppLayout.tsx');
const { default: Editor } = await compiler.ssrLoadModule('/src/components/SubscriptionEditor.tsx');
const subscription = {
  id: 1, name: 'Кино', amount: 100, currency: 'RUB', categoryId: 1, period: 'MONTHLY',
  nextPaymentDate: '2099-01-01', status: 'ACTIVE', periodDays: null,
};
const unauthorized = () => new Response(null, { status: 401 });
const newPath = '/subscriptions/new';
const editPath = '/subscriptions/1/edit';

async function mount(t, path, requests = {}) {
  window.sessionStorage.clear();
  window.sessionStorage.setItem(TOKEN_KEY, 'test-token');
  const removeItem = t.mock.method(window.Storage.prototype, 'removeItem');
  const logoutCount = () => removeItem.mock.calls.filter(call => call.arguments[0] === TOKEN_KEY).length;
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/auth/me')) return Response.json({ email: 'test@example.com' });
    if (url.includes('/admin/templates?')) return new Response(null, { status: 403 });
    if (url.endsWith('/categories')) return Response.json([{ categoryId: 1, name: 'Кино' }, { categoryId: 2, name: 'Музыка' }]);
    if (['POST', 'PUT'].includes(options?.method)) return (requests.save ?? unauthorized)();
    if (url.endsWith('/subscriptions/me')) return requests.list?.() ?? Response.json([subscription]);
    if (url.endsWith('/notifications')) return requests.inbox?.() ?? Response.json([]);
    throw new Error('Unexpected request: ' + url);
  });
  const router = createMemoryRouter([{
    element: h(AuthProvider, null, h(UnsavedChangesProvider, null, h(Outlet))),
    children: [
      { path: '/login', element: 'Вход' },
      { element: h(ProtectedRoute), children: [
        { element: h(ToastProvider, null, h(AppLayout)), children: [
          { path: newPath, element: h(Editor) },
          { path: editPath, element: h(Editor, { id: '1' }) },
          { path: '/subscriptions', element: 'Защищённый список' },
        ] },
      ] },
    ],
  }], { initialEntries: [path] });
  const root = createRoot(document.querySelector('#root'));
  t.after(async () => { await act(() => root.unmount()); router.dispose(); });
  await act(() => root.render(h(RouterProvider, { router })));
  return { router, fetch, logoutCount };
}

function change(selector, value) {
  const field = document.querySelector(selector);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
  return act(() => field.dispatchEvent(new window.Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })));
}

function submit() {
  return act(() => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
}

function clickDialog(label) {
  const button = [...document.querySelectorAll('dialog button')].find(item => item.textContent === label);
  assert.ok(button, label);
  return act(() => button.click());
}

function cancelEdit() {
  const button = [...document.querySelectorAll('form button')].find(item => item.textContent === 'Отменить');
  assert.ok(button);
  return act(() => button.click());
}

function assertExpiredLeaveDialog() {
  const dialog = document.querySelector('dialog[open]');
  assert.ok(dialog);
  assert.equal(document.querySelectorAll('dialog[open]').length, 1);
  assert.equal(dialog.querySelector('h2').textContent, 'Вы уверены, что хотите уйти?');
  assert.equal(dialog.querySelector('p')?.textContent,
    'Сессия истекла. Несохранённые изменения будут потеряны, и вам потребуется войти в аккаунт заново.');
  assert.deepEqual([...dialog.querySelectorAll('button')].map(button => button.textContent), ['Остаться', 'Уйти']);
}

function assertExpiryDialog(storedToken = 'test-token') {
  assert.equal(document.querySelectorAll('dialog[open]').length, 1);
  assert.equal(document.querySelector('dialog h2')?.textContent, 'Сессия истекла');
  assert.match(document.querySelector('dialog').textContent, /При выходе из аккаунта несохранённые изменения будут потеряны/);
  assert.equal(window.sessionStorage.getItem(TOKEN_KEY), storedToken);
  assert.equal(readSession(TOKEN_KEY), null);
}

const refresh = () => act(() => window.dispatchEvent(new window.Event(SUBSCRIPTIONS_CHANGED)));

for (const path of [newPath, editPath]) {
  test(`${path}: a save rejected with 401 preserves the form without a success message`, async t => {
    const { router, fetch, logoutCount } = await mount(t, path);
    const nameInput = document.querySelector('#subscription-name');
    await change('#subscription-name', 'Мой черновик');
    await change('#subscription-price', '240');
    await change('#subscription-date', '2099-02-01');
    await change('#subscription-category', '2');
    await submit();
    assertExpiryDialog();
    assert.equal(logoutCount(), 0);
    assert.equal(router.state.location.pathname, path);
    assert.equal(fetch.mock.calls.filter(call => ['POST', 'PUT'].includes(call.arguments[1]?.method)).length, 1);
    await clickDialog('Остаться');
    assert.equal(logoutCount(), 0);
    assert.equal(window.sessionStorage.getItem(TOKEN_KEY), 'test-token');
    assert.equal(document.querySelector('dialog'), null);
    assert.equal(document.querySelector('#subscription-name'), nameInput);
    assert.equal(nameInput.value, 'Мой черновик');
    assert.equal(document.querySelector('#subscription-price').value, '240');
    assert.equal(document.querySelector('#subscription-date').value, '2099-02-01');
    assert.equal(document.querySelector('#subscription-category').value, '2');
    assert.equal(document.querySelector('#subscription-category option:checked').textContent, 'Музыка');
    assert.equal(document.querySelector('button[type="submit"]').disabled, true);
    assert.equal(document.querySelector('nav'), null);
    assert.equal(document.querySelector('.inbox-bell'), null);
    assert.doesNotMatch(document.body.textContent, /Подписка создана|Подписка обновлена/);
    const count = fetch.mock.callCount();
    await submit();
    await refresh();
    assert.equal(fetch.mock.callCount(), count);
    assert.equal(document.querySelector('dialog'), null);
    await cancelEdit();
    assertExpiredLeaveDialog();
    await clickDialog('Остаться');
    assert.equal(logoutCount(), 0);
    assert.equal(window.sessionStorage.getItem(TOKEN_KEY), 'test-token');
    assert.equal(document.querySelector('dialog'), null);
    assert.equal(router.state.location.pathname, path);
    assert.equal(document.querySelector('#subscription-name'), nameInput);
    assert.equal(nameInput.value, 'Мой черновик');
    assert.equal(document.querySelector('#subscription-price').value, '240');
    assert.equal(document.querySelector('#subscription-date').value, '2099-02-01');
    assert.equal(document.querySelector('#subscription-category').value, '2');
    await cancelEdit();
    assertExpiredLeaveDialog();
    await clickDialog('Уйти');
    assert.equal(router.state.location.pathname, '/login');
    assert.equal(logoutCount(), 1);
    assert.equal(window.sessionStorage.getItem(TOKEN_KEY), null);
    assert.equal(document.querySelector('dialog'), null);
    assert.equal(document.querySelector('form'), null);
    assert.doesNotMatch(document.body.textContent, /Защищённый список/);
  });
}

test('with an active session Cancel keeps the regular leave dialog and its destination', async t => {
  const { router } = await mount(t, editPath);
  await change('#subscription-name', 'Мой черновик');
  await cancelEdit();
  const dialog = document.querySelector('dialog[open]');
  assert.equal(dialog?.querySelector('h2')?.textContent, 'Вы уверены, что хотите уйти?');
  assert.equal(dialog.querySelector('p'), null);
  assert.deepEqual([...dialog.querySelectorAll('button')].map(button => button.textContent), ['Остаться', 'Уйти']);
  await clickDialog('Уйти');
  assert.equal(router.state.location.pathname, '/subscriptions');
  assert.equal(window.sessionStorage.getItem(TOKEN_KEY), 'test-token');
});

test('removing the token before save uses the same expiry dialog and Exit skips the regular warning', async t => {
  const { router, fetch, logoutCount } = await mount(t, editPath);
  await change('#subscription-name', 'Мой черновик');
  window.sessionStorage.removeItem(TOKEN_KEY);
  const count = fetch.mock.callCount();
  await submit();
  assertExpiryDialog(null);
  assert.equal(logoutCount(), 1); // Only the manual removal above.
  assert.equal(fetch.mock.callCount(), count);
  await clickDialog('Выйти');
  assert.equal(logoutCount(), 2);
  assert.equal(router.state.location.pathname, '/login');
  assert.equal(document.querySelector('dialog'), null);
  assert.equal(document.querySelector('form'), null);
});

test('Exit from the session expiry dialog clears the retained token exactly once', async t => {
  const { router, logoutCount } = await mount(t, editPath);
  await change('#subscription-name', 'Мой черновик');
  await submit();
  assertExpiryDialog();
  assert.equal(logoutCount(), 0);
  await clickDialog('Выйти');
  assert.equal(logoutCount(), 1);
  assert.equal(window.sessionStorage.getItem(TOKEN_KEY), null);
  assert.equal(router.state.location.pathname, '/login');
  assert.equal(document.querySelector('dialog'), null);
});

for (const source of ['list', 'inbox', 'both']) {
  test(`background 401 from ${source} warns once and keeps the dirty editor`, async t => {
    const deferred = Promise.withResolvers();
    let refreshStarted = false;
    const requests = {
      list: () => refreshStarted && source !== 'inbox' ? deferred.promise : Response.json([subscription]),
      inbox: () => refreshStarted && source !== 'list' ? deferred.promise : Response.json([]),
    };
    const { router, fetch, logoutCount } = await mount(t, editPath, requests);
    await change('#subscription-name', 'Сохраните этот черновик');
    const field = document.querySelector('#subscription-name');
    refreshStarted = true;
    await refresh();
    assert.equal(document.querySelector('dialog'), null);
    await act(() => deferred.resolve(unauthorized()));
    assertExpiryDialog();
    assert.equal(logoutCount(), 0);
    await clickDialog('Остаться');
    const count = fetch.mock.callCount();
    await refresh();
    assert.equal(fetch.mock.callCount(), count);
    assert.equal(router.state.location.pathname, editPath);
    assert.equal(document.querySelector('#subscription-name'), field);
    assert.equal(field.value, 'Сохраните этот черновик');
    assert.equal(document.querySelector('dialog'), null);
    // Even if the original field value is restored, the other route stays inaccessible.
    await change('#subscription-name', subscription.name);
    await act(() => router.navigate('/subscriptions'));
    assertExpiredLeaveDialog();
    assert.equal(router.state.location.pathname, editPath);
    assert.equal(logoutCount(), 0);
    assert.equal(window.sessionStorage.getItem(TOKEN_KEY), 'test-token');
    await clickDialog('Уйти');
    assert.equal(router.state.location.pathname, '/login');
    assert.equal(logoutCount(), 1);
    assert.equal(window.sessionStorage.getItem(TOKEN_KEY), null);
    assert.doesNotMatch(document.body.textContent, /Защищённый список/);
  });
}

test('a background 401 on a clean editor logs out without a warning', async t => {
  let expired = false;
  const { router, logoutCount } = await mount(t, newPath, { inbox: () => expired ? unauthorized() : Response.json([]) });
  assert.ok(document.querySelector('form'));
  expired = true;
  await refresh();
  assert.equal(window.sessionStorage.getItem(TOKEN_KEY), null);
  assert.equal(logoutCount(), 1);
  assert.equal(router.state.location.pathname, '/login');
  assert.equal(document.querySelector('dialog'), null);
});

test('a late successful save response cannot replace the local draft after a background 401', async t => {
  const pendingSave = Promise.withResolvers();
  let expired = false;
  const { router, fetch } = await mount(t, editPath, {
    save: () => pendingSave.promise,
    inbox: () => expired ? unauthorized() : Response.json([]),
  });
  await change('#subscription-name', 'Мой черновик');
  await submit();
  const request = fetch.mock.calls.find(call => call.arguments[1]?.method === 'PUT').arguments[1];
  expired = true;
  await refresh();
  assertExpiryDialog();
  assert.equal(request.signal.aborted, true);
  await clickDialog('Остаться');
  await act(() => pendingSave.resolve(Response.json(subscription)));
  assert.equal(router.state.location.pathname, editPath);
  assert.equal(document.querySelector('#subscription-name').value, 'Мой черновик');
  assert.doesNotMatch(document.body.textContent, /Подписка обновлена/);
});
