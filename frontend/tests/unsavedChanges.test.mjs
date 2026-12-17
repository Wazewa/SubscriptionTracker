import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h } from 'react';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { SUBSCRIPTIONS_CHANGED } from '../src/subscriptions/events.ts';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
const { window } = dom;
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement,
  FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, Outlet, RouterProvider } = await import('react-router-dom');
const compiler = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-unsaved-tests',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }, esbuild: { jsx: 'automatic' } });
after(async () => { await compiler.close(); window.close(); });
const { UnsavedChangesProvider } = await compiler.ssrLoadModule('/src/components/UnsavedChanges.tsx');
const { AuthProvider } = await compiler.ssrLoadModule('/src/auth/AuthProvider.tsx');
const { ToastProvider } = await compiler.ssrLoadModule('/src/notifications/ToastProvider.tsx');
const { default: Editor } = await compiler.ssrLoadModule('/src/components/SubscriptionEditor.tsx');
const { default: Login } = await compiler.ssrLoadModule('/src/pages/Login.tsx');
const { default: Register } = await compiler.ssrLoadModule('/src/pages/Register.tsx');
const { default: Settings } = await compiler.ssrLoadModule('/src/pages/Settings.tsx');
const { default: LogoutButton } = await compiler.ssrLoadModule('/src/components/LogoutButton.tsx');
const dto = { id: 1, name: 'Кино', amount: 100, currency: 'RUB', categoryId: 1, period: 'MONTHLY',
  nextPaymentDate: '2099-01-01', status: 'ACTIVE', periodDays: null };

async function mount(t, path, save = () => Response.json(dto), list = () => Response.json([dto])) {
  window.sessionStorage.setItem('subscription-tracker.token', 'test');
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options?.method === 'PUT') return save();
    if (url.endsWith('/auth/me')) return Response.json({ email: 'test@example.com' });
    if (url.includes('/admin/templates?')) return new Response(null, { status: 403 });
    if (url.endsWith('/categories')) return Response.json([{ categoryId: 1, name: 'Кино' }]);
    if (url.endsWith('/subscriptions/me')) return list();
    throw new Error('Unexpected request: ' + url);
  });
  const router = createMemoryRouter([{ element: h(AuthProvider, null, h(ToastProvider, null,
    h(UnsavedChangesProvider, null, h(Outlet)))), children: [
    { path: '/new', element: h(Editor) }, { path: '/edit', element: h(Editor, { id: '1' }) },
    { path: '/register', element: h(Register) }, { path: '/login', element: h(Login) },
    { path: '/settings', element: h('main', null, h(LogoutButton), h(Settings)) },
    { path: '/subscriptions', element: 'Список' },
  ] }], { initialEntries: ['/subscriptions', path] });
  const root = createRoot(document.querySelector('#root'));
  t.after(async () => { await act(() => root.unmount()); router.dispose(); });
  await act(() => root.render(h(RouterProvider, { router })));
  return router;
}

function change(selector, value) {
  const field = document.querySelector(selector);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
  return act(() => field.dispatchEvent(new window.Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })));
}
function click(label) {
  const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === label);
  assert.ok(button, label);
  return act(() => button.click());
}
function unloadBlocked() {
  return !window.dispatchEvent(new window.Event('beforeunload', { cancelable: true }));
}

test('empty and restored creation forms leave freely, including after changing the period', async t => {
  const router = await mount(t, '/new');
  assert.equal(unloadBlocked(), false);
  await change('#subscription-name', 'Черновик');
  assert.equal(unloadBlocked(), true);
  await change('#subscription-name', '');
  await change('#subscription-period', 'daily');
  assert.equal(unloadBlocked(), true);
  await change('#subscription-period', 'monthly');
  assert.equal(unloadBlocked(), false);
  await click('Отменить');
  assert.equal(router.state.location.pathname, '/subscriptions');
});

test('back opens the dialog, staying keeps input and leaving resumes back navigation', async t => {
  const router = await mount(t, '/edit');
  assert.equal(unloadBlocked(), false);
  await change('#subscription-name', 'Другое');
  await act(() => router.navigate(-1));
  assert.equal(document.querySelector('dialog h2').textContent, 'Вы уверены, что хотите уйти?');
  await click('Остаться');
  assert.equal(document.querySelector('#subscription-name').value, 'Другое');
  await change('#subscription-name', dto.name);
  assert.equal(unloadBlocked(), false);
  await change('#subscription-price', '200');
  await act(() => router.navigate(-1));
  await click('Уйти');
  assert.equal(router.state.location.pathname, '/subscriptions');
  assert.equal(unloadBlocked(), false);
});

test('failed save keeps protection and successful retry returns to the list without a prompt', async t => {
  let attempts = 0;
  const router = await mount(t, '/edit', () => ++attempts === 1
    ? new Response(null, { status: 409 }) : Response.json({ ...dto, name: 'Другое' }));
  await change('#subscription-name', 'Другое');
  await click('Сохранить изменения');
  assert.equal(unloadBlocked(), true);
  await click('Отменить');
  await click('Остаться');
  await click('Сохранить изменения');
  assert.equal(attempts, 2);
  assert.equal(router.state.location.pathname, '/subscriptions');
  assert.equal(unloadBlocked(), false);
  assert.equal(document.querySelector('dialog'), null);
});

for (const path of ['/new', '/edit']) {
  test(`${path} keeps its draft and leave guard during and after a background refresh`, async t => {
    let refresh;
    const list = t.mock.fn(() => refresh ? refresh.promise : Response.json([dto]));
    await mount(t, path, undefined, list);
    const field = document.querySelector('#subscription-name');
    const initial = field.value;
    await change('#subscription-name', 'Черновик');
    field.focus();

    refresh = Promise.withResolvers();
    const previousRequests = list.mock.callCount();
    await act(() => window.dispatchEvent(new window.Event(SUBSCRIPTIONS_CHANGED)));
    assert.equal(list.mock.callCount(), previousRequests + 1);
    assert.ok(field.isConnected);
    assert.equal(document.activeElement, field);
    assert.equal(unloadBlocked(), true);
    await change('#subscription-name', 'Продолжение черновика');
    await act(() => refresh.resolve(Response.json([{ ...dto, name: 'Новое имя на сервере' }])));
    assert.equal(document.querySelector('#subscription-name'), field);
    assert.equal(field.value, 'Продолжение черновика');
    await click('Отменить');
    await click('Остаться');
    assert.equal(field.value, 'Продолжение черновика');
    await change('#subscription-name', initial);
    assert.equal(unloadBlocked(), false);
  });
}

test('a failed background refresh leaves the edit form available for saving', async t => {
  let failRefresh = false;
  const router = await mount(t, '/edit', undefined, () => failRefresh
    ? new Response(null, { status: 503 }) : Response.json([dto]));
  await change('#subscription-name', 'Черновик');
  failRefresh = true;
  await act(() => window.dispatchEvent(new window.Event(SUBSCRIPTIONS_CHANGED)));
  assert.equal(document.querySelector('#subscription-name').value, 'Черновик');
  assert.equal(unloadBlocked(), true);
  await click('Сохранить изменения');
  assert.equal(router.state.location.pathname, '/subscriptions');
  assert.equal(unloadBlocked(), false);
});

test('registration link respects typed, cleared and checkbox-only drafts', async t => {
  const router = await mount(t, '/register');
  await change('#email', 'test@example.com');
  assert.equal(unloadBlocked(), true);
  await change('#email', '');
  assert.equal(unloadBlocked(), false);
  await act(() => document.querySelector('#personal-data-consent').click());
  await act(() => document.querySelector('a[href="/login"]').click());
  await click('Уйти');
  assert.equal(router.state.location.pathname, '/login');
});

for (const [path, labels] of [
  ['/login', { password: 'пароль' }],
  ['/register', { password: 'пароль', repeatPassword: 'подтверждение пароля' }],
  ['/settings', {
    currentPassword: 'текущий пароль',
    newPassword: 'новый пароль',
    confirmNewPassword: 'подтверждение нового пароля',
  }],
]) {
  test(`${path} has distinct visibility labels and toggles each password without changing the form data`, async t => {
    await mount(t, path);
    const form = document.querySelector('form');
    const submitted = t.mock.fn(event => event.preventDefault());
    form.addEventListener('submit', submitted);
    const buttons = [...form.querySelectorAll('button[aria-controls]')];
    const ids = Object.keys(labels);
    const buttonNames = () => buttons.map(button => button.getAttribute('aria-label'));
    const hiddenNames = ids.map(id => `Показать ${labels[id]}`);
    assert.deepEqual(buttons.map(button => button.getAttribute('aria-controls')), ids);
    assert.deepEqual(buttonNames(), hiddenNames);

    await act(() => buttons[0].click());
    assert.equal(unloadBlocked(), false);
    await act(() => buttons[0].click());

    for (const id of ids) await change(`#${id}`, `example-${id}`);
    const initialData = [...new FormData(form)];
    for (const [index, id] of ids.entries()) {
      const field = document.getElementById(id);
      const button = buttons[index];
      assert.equal(field.type, 'password');
      assert.equal(button.getAttribute('aria-pressed'), 'false');
      assert.equal(button.querySelectorAll('svg path').length, 1);
      await act(() => button.click());
      assert.equal(document.getElementById(id), field);
      assert.equal(field.type, 'text');
      assert.equal(field.value, `example-${id}`);
      assert.deepEqual(buttonNames(), ids.map(other => `${other === id ? 'Скрыть' : 'Показать'} ${labels[other]}`));
      assert.equal(button.getAttribute('aria-pressed'), 'true');
      assert.equal(button.querySelectorAll('svg path').length, 2);
      assert.deepEqual(ids.filter(other => document.getElementById(other).type === 'text'), [id]);
      await act(() => button.click());
      assert.deepEqual(buttonNames(), hiddenNames);
      assert.equal(field.type, 'password');
      assert.equal(field.value, `example-${id}`);
    }

    assert.deepEqual([...new FormData(form)], initialData);
    assert.equal(submitted.mock.callCount(), 0);
    assert.equal(unloadBlocked(), true);
    for (const id of ids) await change(`#${id}`, '');
    assert.equal(unloadBlocked(), false);
  });
}

test('logout waits for confirmation before ending a session with an unfinished password change', async t => {
  const router = await mount(t, '/settings');
  await change('#currentPassword', 'example');
  await click('Выйти');
  await click('Остаться');
  assert.equal(window.sessionStorage.getItem('subscription-tracker.token'), 'test');
  assert.equal(document.querySelector('#currentPassword').value, 'example');
  await click('Выйти');
  await click('Уйти');
  assert.equal(window.sessionStorage.getItem('subscription-tracker.token'), null);
  assert.equal(router.state.location.pathname, '/login');
  assert.equal(unloadBlocked(), false);
});
