import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h } from 'react';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { createRecoveryApi, RecoveryApiError } from '../src/auth/recoveryApi.ts';

test('public recovery uses exact DTO and 202/204 without credentials or confirmation field', async () => {
  const calls = [];
  const api = createRecoveryApi('/api/', async (url, options) => {
    calls.push({ url, options });
    return new Response(null, { status: url.endsWith('forgot-password') ? 202 : 204 });
  });
  await api.requestReset('  nobody@example.com  ');
  await api.resetPassword(' opaque-token ', 'ExamplePassword123');
  assert.equal(calls[0].url, '/api/auth/forgot-password');
  assert.deepEqual(JSON.parse(calls[0].options.body), { email: 'nobody@example.com' });
  assert.equal(calls[1].url, '/api/auth/reset-password');
  assert.deepEqual(JSON.parse(calls[1].options.body), { token: 'opaque-token', newPassword: 'ExamplePassword123' });
  for (const { options } of calls) { assert.equal(options.method, 'POST'); assert.equal(options.headers.Authorization, undefined); }
});
test('only agreed success codes count; invalid token is distinguished from field validation and rate limit', async () => {
  for (const status of [200, 201]) await assert.rejects(createRecoveryApi('/api', async () => new Response(null, { status })).requestReset('a@example.com'));
  for (const [message, invalidToken] of [['Reset token is invalid or expired', true], ['Password must contain at least 8 characters', false]]) {
    await assert.rejects(createRecoveryApi('/api', async () => Response.json({ message }, { status: 400 })).resetPassword('token', 'ExamplePassword123'),
      e => e instanceof RecoveryApiError && e.invalidToken === invalidToken);
  }
  await assert.rejects(createRecoveryApi('/api', async () => new Response(null, { status: 429 })).requestReset('a@example.com'), /Слишком много/);
});
test('bad input sends nothing and network failure cannot claim successful reset', async () => {
  let calls = 0;
  const api = createRecoveryApi('/api', async () => { calls++; throw new Error('private data'); });
  await assert.rejects(api.requestReset('bad'));
  await assert.rejects(api.resetPassword('', 'ExamplePassword123'));
  await assert.rejects(api.resetPassword('token', 'short'));
  assert.equal(calls, 0);
  await assert.rejects(api.resetPassword('token', 'ExamplePassword123'), /Попробуйте войти/);
  assert.equal(calls, 1);
});

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
const { window } = dom;
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, Outlet, RouterProvider, useLocation } = await import('react-router-dom');
const compiler = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-recovery-api-tests',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, esbuild: { jsx: 'automatic' } });
after(async () => { await compiler.close(); window.close(); });
const { default: Page } = await compiler.ssrLoadModule('/src/pages/PasswordRecovery.tsx');
const { AuthProvider } = await compiler.ssrLoadModule('/src/auth/AuthProvider.tsx');
const { UnsavedChangesProvider } = await compiler.ssrLoadModule('/src/components/UnsavedChanges.tsx');
function Login() { return h('p', null, useLocation().state?.notice || 'Вход'); }
async function mount(t, route, respond, validate = () => new Response(null, { status: 204 })) {
  const calls = []; window.sessionStorage.clear();
  t.mock.method(globalThis, 'fetch', async (url, options) => { calls.push({ url, options }); return url.endsWith('/reset-password/validate') ? validate(url, options) : respond(url, options); });
  const router = createMemoryRouter([{ element: h(AuthProvider, null, h(UnsavedChangesProvider, null, h(Outlet))), children: [
    { path: '/forgot-password', element: h(Page, { kind: 'forgot' }) },
    { path: '/reset-password', element: h(Page, { kind: 'reset' }) },
    { path: '/login', element: h(Login) },
  ] }], { initialEntries: ['/login', route] });
  const root = createRoot(document.querySelector('#root'));
  t.after(async () => { await act(() => root.unmount()); router.dispose(); });
  await act(() => root.render(h(RouterProvider, { router })));
  return { calls, router };
}
async function fill(id, value) {
  const input = document.getElementById(id);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  await act(() => input.dispatchEvent(new window.Event('input', { bubbles: true })));
}
async function submit() { await act(() => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))); }
async function passwords() { await fill('newPassword', 'ExamplePassword123'); await fill('confirmNewPassword', 'ExamplePassword123'); }

function unloadBlocked() {
  return !window.dispatchEvent(new window.Event('beforeunload', { cancelable: true }));
}

function click(selector) {
  const element = document.querySelector(selector);
  assert.ok(element, selector);
  return act(() => element.click());
}

test('email draft warns on links, Back, and tab unload and is kept when staying', async t => {
  const { router, calls } = await mount(t, '/forgot-password', () => { throw new Error('Unexpected request'); });
  assert.equal(unloadBlocked(), false);
  await click('a[href="/login"]');
  assert.equal(router.state.location.pathname, '/login');
  assert.equal(document.querySelector('dialog'), null);
  await act(() => router.navigate(-1));

  await fill('recovery-email', 'draft@example.com');
  assert.equal(unloadBlocked(), true);
  await click('a[href="/login"]');
  assert.equal(router.state.location.pathname, '/forgot-password');
  assert.equal(document.querySelector('dialog h2')?.textContent, 'Вы уверены, что хотите уйти?');
  await click('dialog button:first-child');
  assert.equal(document.querySelector('dialog'), null);
  assert.equal(document.getElementById('recovery-email').value, 'draft@example.com');

  await act(() => router.navigate(-1));
  assert.equal(router.state.location.pathname, '/forgot-password');
  assert.ok(document.querySelector('dialog[open]'));
  await click('dialog button:last-child');
  assert.equal(router.state.location.pathname, '/login');
  assert.equal(unloadBlocked(), false);
  assert.equal(calls.length, 0);
});

test('clearing the email draft restores navigation without warnings', async t => {
  const { router } = await mount(t, '/forgot-password', () => { throw new Error('Unexpected request'); });
  await fill('recovery-email', 'draft@example.com');
  assert.equal(unloadBlocked(), true);
  await fill('recovery-email', '');
  assert.equal(unloadBlocked(), false);
  await click('a[href="/login"]');
  assert.equal(router.state.location.pathname, '/login');
  assert.equal(document.querySelector('dialog'), null);
});

test('email form waits for server and shows neutral success only after 202; double submit is blocked', async t => {
  const deferred = Promise.withResolvers();
  const { calls, router } = await mount(t, '/forgot-password', () => deferred.promise);
  await fill('recovery-email', 'unknown@example.com');
  await submit(); await submit();
  assert.equal(calls.length, 1); assert.ok(document.querySelector('button[type="submit"]').disabled);
  assert.equal(unloadBlocked(), true);
  assert.doesNotMatch(document.body.textContent, /Проверьте почту/);
  await act(() => deferred.resolve(new Response(null, { status: 202 })));
  assert.match(document.body.textContent, /Если аккаунт с таким Email существует/);
  assert.equal(unloadBlocked(), false);
  await click('a[href="/login"]');
  assert.equal(router.state.location.pathname, '/login');
  assert.equal(document.querySelector('dialog'), null);
});
test('recovery server error keeps email and permits deliberate retry', async t => {
  let attempt = 0;
  await mount(t, '/forgot-password', () => new Response(null, { status: ++attempt === 1 ? 429 : 202 }));
  await fill('recovery-email', 'unknown@example.com'); await submit();
  assert.match(document.querySelector('[role="alert"]').textContent, /Слишком много/);
  assert.equal(document.getElementById('recovery-email').value, 'unknown@example.com');
  assert.equal(unloadBlocked(), true);
  await click('a[href="/login"]');
  assert.ok(document.querySelector('dialog[open]'));
  await click('dialog button:first-child');
  assert.equal(document.getElementById('recovery-email').value, 'unknown@example.com');
  await submit(); assert.match(document.body.textContent, /Проверьте почту/);
});
test('reset token is checked on submit; invalid link becomes terminal without showing secrets', async t => {
  const { calls } = await mount(t, '/reset-password?token=unverified-token', () => Response.json({ message: 'Reset token is invalid or expired' }, { status: 400 }));
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/reset-password/validate'));
  await passwords(); await submit();
  assert.equal(calls.length, 2); assert.equal(document.querySelector('form'), null);
  assert.match(document.body.textContent, /Ссылка для восстановления пароля недействительна/);
  assert.doesNotMatch(document.body.innerHTML, /unverified-token|ExamplePassword123/);
});
test('password validation error does not mislabel token as expired', async t => {
  await mount(t, '/reset-password?token=token', () => Response.json({ message: 'Password must contain at least 8 characters' }, { status: 400 }));
  await passwords(); await submit();
  assert.ok(document.querySelector('form')); assert.ok(document.querySelector('[role="alert"]'));
  assert.doesNotMatch(document.body.textContent, /Ссылка для восстановления пароля недействительна/);
});
test('confirmed 204 redirects to login without token or password and clears only auth storage', async t => {
  const { calls, router } = await mount(t, '/reset-password?token=token', () => new Response(null, { status: 204 }));
  window.sessionStorage.setItem('subscription-tracker.token', 'old-session');
  window.sessionStorage.setItem('unrelated', 'keep');
  await passwords(); await submit();
  assert.equal(router.state.location.pathname, '/login');
  assert.equal(router.state.location.search, '');
  assert.deepEqual(router.state.location.state, { notice: 'Пароль изменён. Войдите с новым паролем.' });
  assert.equal(window.sessionStorage.getItem('subscription-tracker.token'), null);
  assert.equal(window.sessionStorage.getItem('unrelated'), 'keep');
  assert.equal('confirmNewPassword' in JSON.parse(calls.find(call => call.url.endsWith('/reset-password')).options.body), false);
});
test('missing or duplicate token sends nothing; leaving in-flight recovery aborts without redirect', async t => {
  const { calls, router } = await mount(t, '/reset-password?token=a&token=b', () => new Response(null, { status: 204 }));
  assert.equal(calls.length, 0); assert.equal(document.querySelector('form'), null);
  const deferred = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async (url, options) => { calls.push({ url, options }); return deferred.promise; });
  await act(() => router.navigate('/forgot-password'));
  await fill('recovery-email', 'a@example.com'); await submit();
  await act(() => router.navigate('/login'));
  await click('dialog button:last-child');
  assert.ok(calls[0].options.signal.aborted);
  await act(() => deferred.resolve(new Response(null, { status: 202 })));
  assert.equal(router.state.location.pathname, '/login');
  assert.doesNotMatch(document.body.textContent, /Проверьте почту/);
});

test('preflight sends token only and hides password fields until 204', async t => {
  const deferred = Promise.withResolvers();
  const { calls } = await mount(t, '/reset-password?token=verified-later', () => { throw new Error('No reset request'); }, () => deferred.promise);
  assert.equal(document.querySelector('input[type="password"]'), null);
  assert.match(document.body.textContent, /Проверяем ссылку/);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0].options.body), { token: 'verified-later' });
  assert.equal(calls[0].options.headers.Authorization, undefined);
  await act(() => deferred.resolve(new Response(null, { status: 204 })));
  assert.equal(document.querySelectorAll('input[type="password"]').length, 2);
  assert.equal(calls.length, 1);
});
test('invalid preflight stops before password entry', async t => {
  const { calls } = await mount(t, '/reset-password?token=bad', () => { throw new Error('No reset request'); }, () => new Response(null, { status: 400 }));
  assert.equal(document.querySelector('form'), null);
  assert.match(document.body.textContent, /Ссылка для восстановления пароля недействительна/);
  assert.equal(calls.length, 1);
});
for (const code of [429, 503]) {
  test('preflight ' + code + ' stays closed and retries only after user action', async t => {
    let count = 0;
    const { calls } = await mount(t, '/reset-password?token=retry', () => { throw new Error('No reset request'); },
      () => new Response(null, { status: ++count === 1 ? code : 204 }));
    assert.equal(document.querySelector('form'), null);
    assert.ok(document.querySelector('[role="alert"]'));
    assert.doesNotMatch(document.body.textContent, /Ссылка для восстановления пароля недействительна/);
    const button = [...document.querySelectorAll('button')].find(item => item.textContent === 'Повторить проверку');
    await act(() => button.click());
    assert.equal(document.querySelectorAll('input[type="password"]').length, 2);
    assert.equal(calls.length, 2);
  });
}
test('stale validation cannot unlock another token and unmounted validation is aborted', async t => {
  const first = Promise.withResolvers(), second = Promise.withResolvers();
  let count = 0;
  const { calls, router } = await mount(t, '/reset-password?token=first', () => { throw new Error('No reset request'); }, () => ++count === 1 ? first.promise : second.promise);
  await act(() => router.navigate('/reset-password?token=second'));
  assert.ok(calls[0].options.signal.aborted);
  await act(() => first.resolve(new Response(null, { status: 204 })));
  assert.equal(document.querySelector('form'), null);
  await act(() => router.navigate('/login'));
  assert.ok(calls[1].options.signal.aborted);
  await act(() => second.resolve(new Response(null, { status: 204 })));
  assert.equal(router.state.location.pathname, '/login');
});
test('preflight adapter rejects non-contract success and server errors without leaking token', async () => {
  for (const status of [200, 202, 500]) {
    await assert.rejects(createRecoveryApi('/api', async () => new Response(null, { status })).validateToken('private-token'),
      e => !e.message.includes('private-token'));
  }
  await assert.rejects(createRecoveryApi('/api', async () => { throw new Error('secret'); }).validateToken('private-token'), /Не удалось проверить ссылку/);
});
