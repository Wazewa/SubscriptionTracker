import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const compiler = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-login-tests',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  esbuild: { jsx: 'automatic' },
});
after(() => compiler.close());

const { AuthProvider } = await compiler.ssrLoadModule('/src/auth/AuthProvider.tsx');
const { default: Login } = await compiler.ssrLoadModule('/src/pages/Login.tsx');

test('login renders one password input and a separate accessible visibility button', () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ['/login'] },
    createElement(AuthProvider, null, createElement(Login))));
  assert.equal((html.match(/<input\b/g) || []).length, 2);
  assert.match(html, /Войдите по email и паролю приложения или через ВК — в зависимости от способа регистрации/);
  assert.equal((html.match(/name="password"/g) || []).length, 1);
  assert.match(html, /<input[^>]*id="password"[^>]*autoComplete="current-password"[^>]*type="password"/);
  assert.match(html, /<button type="button" aria-label="Показать пароль" aria-controls="password" aria-pressed="false"[^>]*>\s*<svg/);
});
