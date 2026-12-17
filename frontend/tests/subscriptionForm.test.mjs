import test from 'node:test';
import assert from 'node:assert/strict';
import { initialFormValues, validateSubscriptionForm, subscriptionPayload } from '../src/subscriptions/formModel.ts';
import { filterSubscriptions, parseSubscriptions, periodLabels } from '../src/subscriptions/model.ts';
const categories = [{ id: '1', name: 'Кино', description: '' }];
const values = { name: 'Кино', price: '299,99', period: 'monthly', periodDays: '', nextPaymentDate: '2099-10-20', category: '1' };
test('daily period filter selects only custom subscriptions with one day', () => {
  const rows = [{ id: 'daily', name: 'Кино', categoryId: '1', period: 'custom', periodDays: 1 },
    { id: 'custom', name: 'Музыка', categoryId: '1', period: 'custom', periodDays: 10 }];
  assert.deepEqual(filterSubscriptions(rows, { search: '', category: '', period: 'daily' }), [rows[0]]);
});
test('form accepts decimal prices with comma or dot', () => {
  assert.deepEqual(validateSubscriptionForm(values, categories), {});
  assert.deepEqual(validateSubscriptionForm({ ...values, price: ' 299.99 ' }), {});
});
test('form rejects fractional cents, non-decimal notation and unsafe monetary values', () => {
  for (const price of ['0.001', '299.999', '1e3', '0xFF', 'Infinity', '-10', '0', '', '1,2,3', '999999999999999999999']) assert.ok(validateSubscriptionForm({ ...values, price }).price, price);
});
test('required fields, dictionary ID, name length and custom period are validated', () => {
  const errors = validateSubscriptionForm({ ...values, name: ' ', price: '', category: ' ', period: 'daily', nextPaymentDate: '' });
  for (const field of ['name', 'price', 'category', 'period', 'nextPaymentDate']) assert.ok(errors[field], field);
  assert.ok(validateSubscriptionForm({ ...values, name: 'x'.repeat(101) }).name);
  assert.ok(validateSubscriptionForm({ ...values, category: '99' }, categories).category);
  for (const periodDays of ['', '0', '-1', '1.5', '3651', '2147483647']) assert.ok(validateSubscriptionForm({ ...values, period: 'custom', periodDays }).periodDays);
  assert.ok(!validateSubscriptionForm({ ...values, period: 'custom', periodDays: '3650' }).periodDays);
  assert.equal(validateSubscriptionForm({ ...values, period: 'custom', periodDays: '3651' }).periodDays, 'Укажите целое количество дней от 1 до 3650.');
});
test('dates must exist and not precede the local date', () => {
  for (const date of ['2026-02-30', '2026-02-29', '2026-10-19']) assert.ok(validateSubscriptionForm({ ...values, nextPaymentDate: date }, categories, '2026-10-20').nextPaymentDate);
  assert.deepEqual(validateSubscriptionForm({ ...values, nextPaymentDate: '2026-10-20' }, categories, '2026-10-20'), {});
  assert.deepEqual(validateSubscriptionForm({ ...values, nextPaymentDate: '2028-02-29' }, categories, '2026-10-20'), {});
});
test('editing keeps an unchanged past date valid, but a changed past date is rejected', () => {
  const original = '2026-10-19';
  assert.deepEqual(validateSubscriptionForm({ ...values, nextPaymentDate: original }, categories, '2026-10-20', original), {});
  assert.ok(validateSubscriptionForm({ ...values, nextPaymentDate: '2026-10-18' }, categories, '2026-10-20', original).nextPaymentDate);
  assert.ok(validateSubscriptionForm({ ...values, nextPaymentDate: original }, categories, '2026-10-20').nextPaymentDate);
});
test('edit retains full annual charge, not monthly equivalent; request has numeric ID and null non-custom days', () => {
  const subscription = { id: '1', name: 'Сервис', amountMinor: 12345, monthlyPriceMinor: null, currency: 'RUB', categoryId: '1', period: 'yearly', periodDays: null, nextPaymentDate: '2099-10-20' };
  const initial = initialFormValues(subscription); assert.equal(initial.price, '123.45'); assert.equal(initial.category, '1');
  assert.deepEqual(subscriptionPayload({ ...initial, periodDays: '30' }, categories), { name: 'Сервис', amount: 123.45, currency: 'RUB', categoryId: 1, period: 'YEARLY', periodDays: null, nextPaymentDate: '2099-10-20' });
  assert.equal(subscriptionPayload({ ...values, period: 'custom', periodDays: '17' }, categories).periodDays, 17);
  assert.throws(() => subscriptionPayload({ ...values, category: '99' }, categories));
  const overdue = initialFormValues({ ...subscription, nextPaymentDate: '2020-01-01' });
  assert.equal(subscriptionPayload({ ...overdue, name: 'Новое имя' }, categories, '2020-01-01').nextPaymentDate, '2020-01-01');
  assert.throws(() => subscriptionPayload({ ...overdue, name: 'Новое имя' }, categories));
  assert.equal(initialFormValues().name, '');
});

test('currency is absent from form state and fixed to RUB in the compatibility payload', () => {
  assert.equal(Object.hasOwn(initialFormValues(), 'currency'), false);
  assert.equal(subscriptionPayload(values, categories).currency, 'RUB');
  assert.equal(subscriptionPayload({ ...values, currency: 'USD' }, categories).currency, 'RUB');
});

test('calendar periods follow monthly and precede yearly in period selectors', () => {
  const periods = Object.keys(periodLabels);
  assert.deepEqual(periods.slice(periods.indexOf('monthly'), periods.indexOf('yearly') + 1),
    ['monthly', 'quarterly', 'semi_annually', 'yearly']);
});

for (const [period, apiPeriod] of [['quarterly', 'QUARTERLY'], ['semi_annually', 'SEMI_ANNUALLY']]) {
  test(`${apiPeriod} survives form save, API parsing, filtering and edit initialization`, () => {
    const form = { ...values, period, periodDays: '31', nextPaymentDate: '2099-01-31' };
    const payload = subscriptionPayload(form, categories);
    assert.equal(payload.period, apiPeriod);
    assert.equal(payload.periodDays, null);
    const apiRow = { ...payload, id: 1, status: 'ACTIVE' };
    const subscriptions = parseSubscriptions([apiRow], categories);
    assert.deepEqual(filterSubscriptions(subscriptions, { search: '', category: '', period }), subscriptions);
    assert.deepEqual(filterSubscriptions(subscriptions, { search: '', category: '', period: 'monthly' }), []);
    assert.deepEqual(initialFormValues(subscriptions[0]), { ...form, price: '299.99', periodDays: '' });
    assert.throws(() => parseSubscriptions([{ ...apiRow, periodDays: 31 }], categories));
  });
}
