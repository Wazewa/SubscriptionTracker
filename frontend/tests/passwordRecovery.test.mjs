import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { hasRecoveryToken, validateRecoveryEmail, validateResetPassword, RECOVERY_SENT_MESSAGE, RECOVERY_INVALID_MESSAGE } from '../src/auth/recovery.ts';

test('email validation trims surrounding whitespace and rejects empty or malformed values', () => {
  for (const email of ['', '   ', 'alice', 'alice@', '@example.com', 'alice @example.com', 'a@@b']) assert.ok(validateRecoveryEmail(email), email);
  for (const email of ['alice@example.com', '  alice+tag@example.com  ']) assert.equal(validateRecoveryEmail(email), undefined);
});

test('reset password follows existing character and UTF-8 byte policy and requires matching confirmation', () => {
  const valid = { newPassword: 'new-password', confirmNewPassword: 'new-password' };
  assert.deepEqual(validateResetPassword(valid), {});
  for (const password of ['', '        ', 'short', 'x'.repeat(73), 'я'.repeat(37)]) {
    assert.ok(validateResetPassword({ newPassword: password, confirmNewPassword: password }).newPassword);
  }
  for (const password of ['x'.repeat(8), 'x'.repeat(72), 'я'.repeat(36)]) {
    assert.deepEqual(validateResetPassword({ newPassword: password, confirmNewPassword: password }), {});
  }
  assert.ok(validateResetPassword({ ...valid, confirmNewPassword: '' }).confirmNewPassword);
  assert.ok(validateResetPassword({ ...valid, confirmNewPassword: 'other-password' }).confirmNewPassword);
});

test('token presence cannot establish validity and ambiguous or empty tokens are rejected', () => {
  for (const search of ['', '?token=', '?token=%20', '?token=first&token=second', '?other=value']) assert.equal(hasRecoveryToken(search), false);
  assert.equal(hasRecoveryToken('?token=unverified-example'), true);
});

const compiler = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-recovery-tests',
  server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] }, esbuild: { jsx: 'automatic' } });
after(() => compiler.close());
const { default: Screen } = await compiler.ssrLoadModule('/src/components/PasswordRecoveryScreen.tsx');
const { default: Page } = await compiler.ssrLoadModule('/src/pages/PasswordRecovery.tsx');
const { AuthProvider } = await compiler.ssrLoadModule('/src/auth/AuthProvider.tsx');
const render = (component, props, route = '/forgot-password') => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [route] }, createElement(AuthProvider, null, createElement(component, props))));

test('real pages enable API forms without reporting success or exposing the token', () => {
  const forgot = render(Page, { kind: 'forgot' });
  const reset = render(Page, { kind: 'reset' }, '/reset-password?token=unverified-example');
  assert.match(reset, /Проверяем ссылку/);
  assert.doesNotMatch(reset, /<input/);
  for (const html of [forgot, reset]) {
    assert.doesNotMatch(html, /Восстановление пароля пока недоступно/);
    assert.doesNotMatch(html, /type="submit"[^>]*disabled=""/);
    assert.doesNotMatch(html, /Проверьте почту|Пароль изменён|unverified-example/);
  }
});
test('missing link has no editable password fields or save action', () => {
  const html = render(Page, { kind: 'reset' }, '/reset-password');
  assert.ok(html.includes(RECOVERY_INVALID_MESSAGE));
  assert.doesNotMatch(html, /<input|type="submit"/);
  assert.match(html, /href="\/login"/);
});

test('reset form masks both passwords and offers separately labelled visibility controls', () => {
  const html = render(Screen, { kind: 'reset', status: 'idle', onSubmit() {} });
  assert.equal((html.match(/type="password"/g) || []).length, 2);
  assert.equal((html.match(/autoComplete="new-password"/g) || []).length, 2);
  assert.match(html, /aria-label="Показать новый пароль"/);
  assert.match(html, /aria-label="Показать подтверждение пароля"/);
  assert.match(html, /Сохранить новый пароль/);
});

test('preview screens cover neutral success, pending, failures and invalid-link states', () => {
  assert.ok(render(Screen, { kind: 'forgot', status: 'success', onSubmit() {} }).includes(RECOVERY_SENT_MESSAGE));
  for (const kind of ['forgot', 'reset']) {
    const loading = render(Screen, { kind, status: 'pending', onSubmit() {} });
    assert.match(loading, /aria-busy="true"/);
    assert.match(loading, /type="submit"[^>]*disabled=""/);
    assert.match(render(Screen, { kind, status: 'error', onSubmit() {} }), /role="alert"/);
  }
  for (const status of ['invalid', 'expired', 'used']) {
    const html = render(Screen, { kind: 'reset', status });
    assert.ok(html.includes(RECOVERY_INVALID_MESSAGE));
    assert.doesNotMatch(html, /type="submit"|<input/);
  }
});
