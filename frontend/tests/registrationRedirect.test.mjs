import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h } from 'react';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
const { window } = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, Outlet, RouterProvider } = await import('react-router-dom');
const compiler = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-registration-redirect-tests',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, esbuild: { jsx: 'automatic' } });
after(async () => { await compiler.close(); window.close(); });
const { default: Register } = await compiler.ssrLoadModule('/src/pages/Register.tsx');
const { UnsavedChangesProvider } = await compiler.ssrLoadModule('/src/components/UnsavedChanges.tsx');
test('successful registration returns to login with a notice instead of an email-confirmation screen', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/auth/register');
    assert.equal(JSON.parse(options.body).personalDataConsent, true);
    return Response.json({ userId: 1, email: 'audit@example.test', baseCurrency: 'RUB', status: 'ACTIVE' });
  });
  const router = createMemoryRouter([{ element: h(UnsavedChangesProvider, null, h(Outlet)), children: [
    { path: '/register', element: h(Register) }, { path: '/login', element: 'Вход' },
  ] }], { initialEntries: ['/register'] });
  const root = createRoot(document.querySelector('#root'));
  try {
    await act(async () => root.render(h(RouterProvider, { router })));
    for (const [selector, value] of [['#email', 'audit@example.test'], ['#password', 'Password2026!'], ['#repeatPassword', 'Password2026!']]) {
      const field = document.querySelector(selector);
      await act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(field, value);
        field.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    }
    await act(async () => document.querySelector('#personal-data-consent').click());
    await act(async () => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
    assert.equal(router.state.location.pathname, '/login');
    assert.match(router.state.location.state.notice, /Аккаунт создан/);
    assert.equal(document.querySelector('dialog'), null);
  } finally { await act(async () => root.unmount()); router.dispose(); }
});
