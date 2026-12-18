import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h } from 'react';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { TOKEN_KEY } from '../src/auth/session.ts';

const { window } = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, Outlet, RouterProvider } = await import('react-router-dom');
const compiler = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-admin-template-tests',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, esbuild: { jsx: 'automatic' } });
after(async () => { await compiler.close(); window.close(); });
const { AuthProvider } = await compiler.ssrLoadModule('/src/auth/AuthProvider.tsx');
const { UnsavedChangesProvider } = await compiler.ssrLoadModule('/src/components/UnsavedChanges.tsx');
const { default: AdminTemplates } = await compiler.ssrLoadModule('/src/pages/AdminTemplates.tsx');
const template = { id: 1, name: 'Шаблон', description: '', categoryId: 1, period: 'MONTHLY', amount: 100,
  currency: 'RUB', status: 'DRAFT', iconUrl: null, updatedAt: '2026-12-17T00:00:00Z' };
const page = rows => Response.json({ content: rows, totalPages: rows.length ? 1 : 0, totalElements: rows.length, number: 0 });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

async function mount(t, request, path = '/admin/templates') {
  window.sessionStorage.clear(); window.sessionStorage.setItem(TOKEN_KEY, 'admin-token');
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/auth/me')) return Response.json({ email: 'admin@example.test' });
    if (url.endsWith('/categories')) return Response.json([{ categoryId: 1, name: 'Кино' }]);
    return request(url, options);
  });
  const router = createMemoryRouter([{ element: h(AuthProvider, null, h(UnsavedChangesProvider, null, h(Outlet))), children: [
    { path: '/admin/templates', element: h(AdminTemplates) }, { path: '/login', element: 'Вход' },
  ] }], { initialEntries: [path] });
  const root = createRoot(document.querySelector('#root'));
  t.after(async () => { await act(async () => root.unmount()); router.dispose(); });
  await act(async () => root.render(h(RouterProvider, { router })));
  return router;
}
async function change(selector, value) {
  await act(async () => {
    const field = document.querySelector(selector);
    assert.ok(field, document.body.innerHTML);
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(field, value);
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

test('a late search response cannot replace newer template results', async t => {
  const old = deferred();
  await mount(t, async url => {
    if (url.includes('name=old')) return old.promise;
    if (url.includes('name=new')) return page([{ ...template, name: 'Новый результат' }]);
    return page([]);
  });
  await change('[aria-label="Поиск по названию"]', 'old');
  await change('[aria-label="Поиск по названию"]', 'new');
  assert.match(document.body.textContent, /Новый результат/);
  await act(async () => old.resolve(page([{ ...template, name: 'Устаревший результат' }])));
  assert.match(document.body.textContent, /Новый результат/);
  assert.doesNotMatch(document.body.textContent, /Устаревший результат/);
});

test('navigating away from an unfinished preview does not overwrite the new editor', async t => {
  const old = deferred();
  const router = await mount(t, async url => url.endsWith('/admin/templates/1') ? old.promise : page([]), '/admin/templates?edit=1');
  await act(async () => router.navigate('/admin/templates?edit=new'));
  await change('input[maxlength="100"]', 'Мой новый шаблон');
  await act(async () => old.resolve(Response.json(template)));
  assert.equal(document.querySelector('input[maxlength="100"]').value, 'Мой новый шаблон');
});

test('double submit creates a draft once and retains the duplicate-name warning after return to the list', async t => {
  const saved = deferred(); let creates = 0;
  await mount(t, async (_url, options) => {
    if (options?.method === 'POST') { creates++; return saved.promise; }
    return page([]);
  }, '/admin/templates?edit=new');
  await change('input[maxlength="100"]', 'Новый шаблон');
  await act(async () => {
    document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  assert.equal(creates, 1);
  await act(async () => saved.resolve(Response.json({ ...template, duplicateName: true })));
  assert.match(document.body.textContent, /Название совпадает с другим шаблоном/);
});

test('retry after an icon upload failure updates the saved draft instead of creating a duplicate', async t => {
  let creates = 0; let updates = 0; let uploads = 0;
  await mount(t, async (url, options) => {
    if (options?.method === 'POST') { creates++; return Response.json(template); }
    if (options?.method === 'PUT' && url.endsWith('/icon')) {
      uploads++;
      return uploads === 1 ? new Response(null, { status: 500 }) : Response.json(template);
    }
    if (options?.method === 'PUT') { updates++; return Response.json(template); }
    return page([]);
  }, '/admin/templates?edit=new');
  await change('input[maxlength="100"]', 'Шаблон с иконкой');
  await act(async () => {
    const input = document.querySelector('input[type="file"]');
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['image'], 'icon.png', { type: 'image/png' })] });
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  const submit = () => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await act(async () => submit());
  assert.match(document.body.textContent, /Ошибка сервера/);
  assert.equal(creates, 1);
  assert.ok(document.querySelector('form'));
  await act(async () => submit());
  assert.equal(creates, 1);
  assert.equal(updates, 1);
  assert.equal(uploads, 2);
  assert.equal(document.querySelector('form'), null);
});
