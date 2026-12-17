import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h } from 'react';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { resolveAdmin } from '../src/auth/role.ts';
import { TOKEN_KEY } from '../src/auth/session.ts';

const { window } = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, Outlet, RouterProvider } = await import('react-router-dom');
const compiler = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-admin-routing-tests',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, esbuild: { jsx: 'automatic' } });
after(async () => { await compiler.close(); window.close(); });
const { AuthProvider } = await compiler.ssrLoadModule('/src/auth/AuthProvider.tsx');
const { ProtectedRoute } = await compiler.ssrLoadModule('/src/App.tsx');
const { default: AppLayout } = await compiler.ssrLoadModule('/src/components/AppLayout.tsx');

test('only an explicit 403 identifies an ordinary user; server and network errors do not', async () => {
  assert.equal(await resolveAdmin('token', '/api', undefined, async () => new Response(null, { status: 403 })), false);
  assert.equal(await resolveAdmin('token', '/api', undefined, async () => Response.json({ content: [] })), true);
  for (const status of [401, 429, 500]) await assert.rejects(resolveAdmin('token', '/api', undefined, async () => new Response(null, { status })));
  await assert.rejects(resolveAdmin('token', '/api', undefined, async () => { throw new TypeError('offline'); }));
});

for (const path of ['/dashboard', '/subscriptions', '/subscriptions/new', '/subscriptions/1/edit', '/settings', '/admin/templates']) {
  test(`admin opening ${path} sees only template management`, async t => {
    window.sessionStorage.clear(); window.sessionStorage.setItem(TOKEN_KEY, 'admin-token');
    const calls = [];
    t.mock.method(globalThis, 'fetch', async url => {
      calls.push(url);
      if (url.endsWith('/auth/me')) return Response.json({ email: 'admin@example.test' });
      if (url.includes('/admin/templates?')) return Response.json({ content: [] });
      throw new Error('Unexpected request: ' + url);
    });
    let personalMounts = 0;
    function Personal() { personalMounts++; return 'Личный раздел'; }
    const router = createMemoryRouter([{ element: h(AuthProvider, null, h(Outlet)), children: [
      { path: '/login', element: 'Вход' },
      { element: h(ProtectedRoute), children: [{ element: h(AppLayout), children: [
        { path: '/admin/templates', element: 'Управление шаблонами' },
        ...['/dashboard', '/subscriptions', '/subscriptions/new', '/subscriptions/1/edit', '/settings'].map(path => ({ path, element: h(Personal) })),
      ] }] },
    ] }], { initialEntries: [path] });
    const root = createRoot(document.querySelector('#root'));
    try {
      await act(async () => { root.render(h(RouterProvider, { router })); });
      assert.equal(router.state.location.pathname, '/admin/templates');
      assert.equal(personalMounts, 0);
      assert.match(document.body.textContent, /Управление шаблонами/);
      assert.doesNotMatch(document.body.textContent, /Дашборд|Настройки|Личный раздел/);
      assert.equal(document.querySelector('[aria-label="Аккаунт — настройки"]'), null);
      assert.ok(calls.every(url => /auth\/me|admin\/templates/.test(url)));
    } finally { await act(async () => root.unmount()); router.dispose(); }
  });
}
