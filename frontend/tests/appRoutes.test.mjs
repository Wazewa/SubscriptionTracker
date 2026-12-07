import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/reset-password' });
const { window } = dom;
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement,
  FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };
const { createRoot } = await import('react-dom/client');
const compiler = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-app-routes-tests',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }, esbuild: { jsx: 'automatic' } });
const { default: App } = await compiler.ssrLoadModule('/src/App.tsx');
const root = createRoot(document.querySelector('#root'));
after(async () => { await act(() => root.unmount()); await compiler.close(); window.close(); });

function click(selector) {
  const element = document.querySelector(selector);
  assert.ok(element, selector);
  return act(() => element.click());
}
function button(text) {
  const element = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === text);
  assert.ok(element, text);
  return act(() => element.click());
}

test('real app router keeps reset, forgot-password and unsaved-change protection together', async () => {
  await act(() => root.render(createElement(App)));
  assert.match(document.body.textContent, /Ссылка для восстановления пароля недействительна/);
  await click('a[href="/login"]');
  assert.equal(window.location.pathname, '/login');
  await click('a[href="/forgot-password"]');
  assert.equal(window.location.pathname, '/forgot-password');
  assert.match(document.body.textContent, /Восстановление пароля/);
  assert.equal(document.querySelector('button[type="submit"]').disabled, false);
  await click('a[href="/login"]');

  const email = document.querySelector('#email');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(email, 'draft@example.com');
  await act(() => email.dispatchEvent(new window.Event('input', { bubbles: true })));
  await click('a[href="/forgot-password"]');
  assert.equal(window.location.pathname, '/login');
  assert.equal(document.querySelector('dialog h2')?.textContent, 'Вы уверены, что хотите уйти?');
  await button('Остаться');
  assert.equal(document.querySelector('#email').value, 'draft@example.com');
  await click('a[href="/forgot-password"]');
  await button('Уйти');
  assert.equal(window.location.pathname, '/forgot-password');
  assert.equal(document.querySelector('dialog'), null);
});
