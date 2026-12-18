import test from 'node:test';
import assert from 'node:assert/strict';
import { createTemplatesApi } from '../src/templates/api.ts';
import { HttpError } from '../src/api/client.ts';
import { parseTemplate, validateTemplateIcon } from '../src/templates/model.ts';

const template = { id: 7, name: 'Кино', description: 'Фильмы', categoryId: 2, period: 'MONTHLY',
  amount: 299, currency: 'RUB', status: 'DRAFT', iconUrl: '/api/templates/7/icon', updatedAt: '2026-12-17T00:00:00Z', duplicateName: false };

test('catalog, admin status and icon upload use the template API with authorization', async () => {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, options });
    if (url.includes('/templates?')) return new Response(JSON.stringify([{ ...template, status: 'PUBLISHED' }]));
    return new Response(JSON.stringify(template));
  };
  const api = createTemplatesApi('/api', request);
  assert.equal((await api.catalog('token', 'Ки'))[0].name, 'Кино');
  await api.status('token', 7, 'PUBLISHED');
  await api.uploadIcon('token', 7, new File(['image'], 'icon.png', { type: 'image/png' }));
  assert.equal(calls[0].url, '/api/templates?name=%D0%9A%D0%B8');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer token');
  assert.equal(calls[1].url, '/api/admin/templates/7/status');
  assert.deepEqual(JSON.parse(calls[1].options.body), { status: 'PUBLISHED' });
  assert.equal(calls[2].url, '/api/admin/templates/7/icon');
  assert.equal(calls[2].options.body.get('file').name, 'icon.png');
  assert.equal(calls[2].options.headers.Authorization, 'Bearer token');
  assert.equal(calls[2].options.headers['Content-Type'], undefined, 'browser sets the multipart boundary');
});

test('malformed template fields cannot reach catalog controls', async () => {
  for (const patch of [{ period: 'UNKNOWN' }, { amount: '299' }, { amount: -1 }, { amount: Infinity },
    { currency: 'USD' }, { categoryId: -1 }, { description: {} }, { updatedAt: 'invalid' }]) {
    assert.throws(() => parseTemplate({ ...template, ...patch }), /некорректный шаблон/);
  }
  assert.equal(parseTemplate({ ...template, iconUrl: 'https://untrusted.test/icon' }).iconUrl, null);
  assert.equal(parseTemplate({ ...template, description: null }).description, '');
  assert.equal(validateTemplateIcon(new File(['x'], 'image.svg', { type: 'image/svg+xml' })), 'Выберите PNG или WebP размером до 1 МБ.');
});

test('icon upload preserves HTTP errors and aborts without sending a pre-cancelled request', async () => {
  const file = new File(['x'], 'icon.png', { type: 'image/png' });
  let sends = 0;
  const denied = createTemplatesApi('/api', async () => { sends++; return new Response(null, { status: 401 }); });
  await assert.rejects(denied.uploadIcon('token', 7, file), error => error instanceof HttpError && error.status === 401);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(denied.uploadIcon('token', 7, file, controller.signal), { name: 'AbortError' });
  assert.equal(sends, 1);
  const tooLarge = createTemplatesApi('/api', async () => new Response(null, { status: 413 }));
  await assert.rejects(tooLarge.uploadIcon('token', 7, file), /Иконка слишком большая/);
});
