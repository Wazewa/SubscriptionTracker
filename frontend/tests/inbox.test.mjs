import test from 'node:test';
import assert from 'node:assert/strict';
import { filterInbox, formatNotificationMessage, legacyPaymentIds, readNotificationIds, showInboxEmpty, inboxReadKey, loadReadNotifications, saveReadNotifications, loadHiddenNotifications, saveHiddenNotifications, notificationDayLabel, notificationPresentation } from '../src/notifications/inboxModel.ts';
import { createInboxDemo } from '../src/notifications/inboxDemo.ts';

test('server notification amounts use the ruble sign without changing their value', () => {
  assert.equal(formatNotificationMessage('Оплата подтверждена: «Кино» на 299.99 RUB'), 'Оплата подтверждена: «Кино» на 299,99\u00a0₽');
  assert.equal(formatNotificationMessage('Цена: с 599 RUB до 699.01 RUB.'), 'Цена: с 599\u00a0₽ до 699,01\u00a0₽.');
  assert.equal(formatNotificationMessage('Списание: 9 999 999 999.99 RUB'), 'Списание: 9 999 999 999,99\u00a0₽');
  for (const text of ['299,99 ₽', 'Подписка продлена', 'Сервис RUBY', 'Название USD']) assert.equal(formatNotificationMessage(text), text);
});

test('historical foreign amounts are unavailable rather than converted or relabelled', () => {
  for (const amount of ['10 USD', '10.99 EUR', '200 CNY', '$10', '€ 10', '10 €', '¥200', 'USD 10']) {
    assert.equal(formatNotificationMessage(`Скоро списание: ${amount}`), 'Сумма архивного уведомления недоступна.');
  }
});

test('filters unread notifications independently of their event type; payments exclude trial and system', () => {
  const items = createInboxDemo(new Date(2026, 10, 25, 16));
  const read = new Set(['demo-reminder']);
  assert.equal(filterInbox(items, 'all', read).length, 5);
  assert.equal(filterInbox(items, 'unread', read).length, 4);
  assert.deepEqual(filterInbox(items, 'payments', read).map(item => item.type), ['PAYMENT_REMINDER', 'PAYMENT_PROBLEM', 'PAYMENT_SUCCESS', 'PRICE_CHANGE']);
  assert.equal(items[0].id, 'demo-reminder');
  assert.deepEqual(filterInbox(items, 'unread', new Set(items.map(item => item.id))), []);
  for (const item of items) assert.ok(notificationPresentation[item.type].title);
});

test('reading persists across reloads and does not cross account or demo boundaries', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.equal(saveReadNotifications('First@Example.com', new Set(['demo-price']), storage), true);
  assert.deepEqual([...loadReadNotifications('first@example.com', storage)], ['demo-price']);
  assert.equal(loadReadNotifications('other@example.com', storage).size, 0);
  assert.equal(loadReadNotifications('demo:first@example.com', storage).size, 0);
});

test('unavailable storage and corrupt saved data do not break the notification center', () => {
  assert.equal(loadReadNotifications('test', null).size, 0);
  assert.equal(saveReadNotifications('test', new Set(['1']), null), false);
  const denied = { getItem() { throw Error('denied'); }, setItem() { throw Error('quota'); } };
  assert.equal(loadReadNotifications('test', denied).size, 0);
  assert.equal(saveReadNotifications('test', new Set(['1']), denied), false);
  assert.equal(loadReadNotifications('test', { getItem: () => '{', setItem() {} }).size, 0);
  assert.deepEqual([...loadReadNotifications('test', { getItem: () => '["1",42,null]', setItem() {} })], ['1']);
  assert.notEqual(inboxReadKey('user'), inboxReadKey('demo:user'));
});

test('date groups respect calendar boundaries including the year transition', () => {
  const now = new Date(2027, 0, 1, 12);
  assert.equal(notificationDayLabel(new Date(2027, 0, 1, 9).toISOString(), now), 'Сегодня');
  assert.equal(notificationDayLabel(new Date(2026, 11, 31, 20).toISOString(), now), 'Вчера');
  assert.match(notificationDayLabel(new Date(2026, 11, 30, 20).toISOString(), now), /2026/);
});

test('hidden notifications are account-specific, persist separately from read state, and tolerate storage failures', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.equal(saveHiddenNotifications('First@Example.com', new Set(['1', '2']), storage), true);
  assert.deepEqual([...loadHiddenNotifications('first@example.com', storage)], ['1', '2']);
  assert.equal(loadHiddenNotifications('other@example.com', storage).size, 0);
  assert.equal(loadHiddenNotifications('demo:first@example.com', storage).size, 0);
  assert.equal(loadReadNotifications('first@example.com', storage).size, 0);
  assert.equal(saveHiddenNotifications('first@example.com', new Set(['2']), storage), true);
  assert.deepEqual([...loadHiddenNotifications('first@example.com', storage)], ['2']);
  assert.equal(loadHiddenNotifications('first@example.com', null).size, 0);
  assert.equal(saveHiddenNotifications('first@example.com', new Set(), null), false);
  assert.equal(loadHiddenNotifications('first@example.com', { getItem: () => '{' }).size, 0);
});

test('read flags and badge counts use server state independently of old local marks or Telegram delivery', () => {
  const items = [{id:'1',type:'SYSTEM',read:true}, {id:'2',type:'PAYMENT_SUCCESS',read:false,sentToTelegram:true}];
  const read = readNotificationIds(items);
  assert.deepEqual([...read], ['1']);
  assert.deepEqual(filterInbox(items, 'unread', read).map(item => item.id), ['2']);
  assert.equal(readNotificationIds(items.map(item => ({...item,read:true}))).size, 2);
});
test('empty labels never contradict visible payments; unread tab excludes the separate payment section', () => {
  for (const filter of ['all','payments']) {
    assert.equal(showInboxEmpty('ready', 0, filter, 'ready', 1), false);
    assert.equal(showInboxEmpty('ready', 0, filter, 'loading', 0), false);
    assert.equal(showInboxEmpty('ready', 0, filter, 'error', 0), false);
    assert.equal(showInboxEmpty('ready', 0, filter, 'ready', 0), true);
    assert.equal(showInboxEmpty('ready', 1, filter, 'ready', 0), false);
  }
  assert.equal(showInboxEmpty('ready', 0, 'unread', 'ready', 1), true);
  assert.equal(showInboxEmpty('loading', 0, 'all', 'ready', 0), false);
  assert.equal(showInboxEmpty('error', 0, 'all', 'ready', 0), false);
});

test('deleted typed cards never reappear as synthetic payment confirmations', () => {
  const typed = [{id:'1',type:'PAYMENT_PROBLEM',subscriptionId:'2',genericTitle:false}];
  assert.deepEqual([...legacyPaymentIds(typed)],[]);
  assert.deepEqual([...legacyPaymentIds([])],[]);
  assert.deepEqual([...legacyPaymentIds([{...typed[0],genericTitle:true}])],['2']);
  assert.deepEqual([...legacyPaymentIds([{id:'3',type:'SYSTEM',genericTitle:true}])],[]);
});
