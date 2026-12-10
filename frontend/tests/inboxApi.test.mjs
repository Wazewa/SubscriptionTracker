import test from 'node:test';
import assert from 'node:assert/strict';
import { createInboxApi, parseInbox, parsePaymentCandidates, paymentsToConfirm } from '../src/notifications/api.ts';
import { loadReadNotifications } from '../src/notifications/inboxModel.ts';
const notification = { id: 7, subscriptionId: 2, message: 'Скоро списание', status: 'SENT', sentToTelegram: true, read: false, createdAt: '2026-11-25T10:00:00+03:00', sentAt: null };
const payment = { id: 2, name: 'Музыка', amount: 299, currency: 'RUB', nextPaymentDate: '2026-11-22', status: 'ACTIVE' };

test('Swagger notification without type stays generic; Telegram delivery never implies read status', () => {
  const [item] = parseInbox([notification]);
  assert.equal(item.id, '7'); assert.equal(item.subscriptionId, '2'); assert.equal(item.type, 'SYSTEM'); assert.equal(item.genericTitle, true);
  assert.equal(loadReadNotifications('user', null).has(item.id), false);
  assert.equal(parseInbox([{ ...notification, type: 'PRICE_CHANGE' }])[0].type, 'PRICE_CHANGE');
  assert.equal(parseInbox([{ ...notification, type: 'FUTURE_TYPE' }])[0].genericTitle, true);
});
test('malformed lists, duplicate IDs, missing messages, unsafe IDs and timestamps fail closed', () => {
  for (const value of [null, {}, [notification, notification], [{ ...notification, id: -1 }], [{ ...notification, id: 2 ** 54 }], [{ ...notification, message: '' }], [{ ...notification, createdAt: 'bad' }], [{ ...notification, subscriptionId: 'wrong' }]]) assert.throws(() => parseInbox(value));
  assert.deepEqual(parseInbox([]), []);
});
test('only active due subscriptions or UNPAID may be confirmed, not future, paused or cancelled', () => {
  const rows = parsePaymentCandidates([payment, { ...payment, id: 3, status: 'UNPAID', nextPaymentDate: '2026-12-01' }, { ...payment, id: 4, nextPaymentDate: '2026-12-02' }, { ...payment, id: 5, status: 'PAUSED' }, { ...payment, id: 6, status: 'CANCELLED' }]);
  assert.deepEqual(paymentsToConfirm(rows, '2026-11-25').map(item => item.id), ['2', '3']);
  assert.throws(() => parsePaymentCandidates([{ ...payment, amount: -1 }]));
  assert.throws(() => parsePaymentCandidates([{ ...payment, nextPaymentDate: '2026-02-30' }]));
});

test('foreign payment candidates cannot be presented or confirmed as ruble amounts', () => {
  for (const currency of ['USD', 'EUR', 'CNY', undefined]) {
    assert.throws(() => parsePaymentCandidates([{ ...payment, currency }]), /некорректные данные уведомлений/);
  }
});
test('GET uses same-origin documented endpoints and bearer authentication', async () => {
  const calls = [];
  const api = createInboxApi('/api', async (url, options) => { calls.push({ url, options }); return Response.json(url.endsWith('/notifications') ? [notification] : [payment]); });
  assert.equal((await api.list('token'))[0].id, '7'); assert.equal((await api.payments('token'))[0].id, '2');
  assert.deepEqual(calls.map(call => call.url), ['/api/notifications', '/api/subscriptions/me']);
  for (const call of calls) assert.equal(call.options.headers.Authorization, 'Bearer token');
});
test('confirm sends one POST without a body, validates the ID and returned future active date', async () => {
  let count = 0;
  const api = createInboxApi('/api', async (url, options) => {
    count++; assert.equal(url, '/api/subscriptions/2/confirm-payment'); assert.equal(options.method, 'POST'); assert.equal(options.body, undefined);
    return Response.json({ ...payment, nextPaymentDate: '2099-01-01' });
  });
  assert.equal((await api.confirm('token', '2')).date, '2099-01-01'); assert.equal(count, 1);
  await assert.rejects(() => api.confirm('token', '../2')); assert.equal(count, 1);
  for (const response of [{ ...payment, id: 3, nextPaymentDate: '2099-01-01' }, payment, { ...payment, status: 'PAUSED', nextPaymentDate: '2099-01-01' }]) {
    await assert.rejects(() => createInboxApi('/api', async () => Response.json(response)).confirm('token', '2'));
  }
});
test('network uncertainty never automatically repeats POST or claims success', async () => {
  let count = 0;
  await assert.rejects(() => createInboxApi('/api', async () => { count++; throw new TypeError('offline'); }).confirm('token', '2'), /изменение могло сохраниться/);
  assert.equal(count, 1);
  await assert.rejects(() => createInboxApi('/api', async () => new Response(null, { status: 204 })).confirm('token', '2'));
});
test('authentication, permission and validation errors remain explicit; cancelled reads are not sent', async () => {
  for (const status of [401, 403]) await assert.rejects(() => createInboxApi('/api', async () => new Response(null, { status })).list('token'), error => error.status === status);
  await assert.rejects(() => createInboxApi('/api', async () => new Response(null, { status: 400 })).confirm('token', '2'), /Платёж уже подтверждён или недоступен/);
  let count = 0; const api = createInboxApi('/api', async () => { count++; return Response.json([]); });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(() => api.list('token', controller.signal), error => error.name === 'AbortError');
  await assert.rejects(() => api.list(''), error => error.status === 401); assert.equal(count, 0);
});

test('server read flag controls initial read status and malformed flags are rejected', () => {
  assert.equal(parseInbox([{ ...notification, read: true }])[0].read, true);
  assert.equal(parseInbox([notification])[0].read, false);
  for (const read of [undefined, null, 'false', 0]) assert.throws(() => parseInbox([{ ...notification, read }]));
});
test('read uses PATCH with read true, bearer auth and cancellation; it never confirms payment', async () => {
  const calls = [];
  const api = createInboxApi('/api', async (url, options) => {
    calls.push({url, options}); return Response.json({read:true});
  });
  await api.markRead('token', '7');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/notifications/7/read');
  assert.equal(calls[0].options.method, 'PATCH');
  assert.deepEqual(JSON.parse(calls[0].options.body), {read:true});
  assert.equal(calls[0].options.headers.Authorization, 'Bearer token');
  assert.equal(calls[0].options.headers['Content-Type'], 'application/json');
  for (const id of ['../7', '0', '-1', '9007199254740992']) await assert.rejects(() => api.markRead('token', id));
  const controller = new AbortController(); controller.abort();
  await assert.rejects(() => api.markRead('token', '7', controller.signal), error => error.name === 'AbortError');
  assert.equal(calls.length, 1);
});
test('failed or uncertain read does not claim success or retry the mutation', async () => {
  for (const response of [{read:false}, {}, null]) await assert.rejects(() => createInboxApi('/api', async () => Response.json(response)).markRead('token','7'));
  for (const status of [400, 401, 403, 404, 500]) await assert.rejects(() => createInboxApi('/api', async () => new Response(null,{status})).markRead('token','7'), error => error.status === status);
  let count = 0;
  await assert.rejects(() => createInboxApi('/api', async () => { count++; throw new TypeError('offline'); }).markRead('token','7'), /изменение могло сохраниться/);
  assert.equal(count, 1);
});

test('all three event types preserve subscription links and read flags', () => {
  const rows = ['PAYMENT_REMINDER','PAYMENT_PROBLEM','PAYMENT_SUCCESS'].map((type,index)=>({...notification,id:index+1,type,read:index===2}));
  const parsed = parseInbox(rows);
  assert.deepEqual(parsed.map(item=>item.type), rows.map(item=>item.type));
  assert.ok(parsed.every(item=>item.subscriptionId==='2' && !item.genericTitle));
  assert.deepEqual(parsed.map(item=>item.read),[false,false,true]);
});
test('future ACTIVE payment is available only through an explicit reminder; paused stays unavailable', () => {
  const rows = parsePaymentCandidates([{...payment,nextPaymentDate:'2099-01-01'}, {...payment,id:3,status:'PAUSED',nextPaymentDate:'2099-01-01'}]);
  assert.deepEqual(paymentsToConfirm(rows,'2026-12-01').map(item=>item.id),[]);
  assert.deepEqual(paymentsToConfirm(rows,'2026-12-01',new Set(['2','3'])).map(item=>item.id),['2']);
});
test('notification DELETE uses its own ID, bearer token, no body and accepts empty 204', async () => {
  const calls=[];
  const api=createInboxApi('/api',async (url,options)=>{calls.push({url,options});return new Response(null,{status:204});});
  await api.remove('token','7');
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'/api/notifications/7');
  assert.equal(calls[0].options.method,'DELETE');
  assert.equal(calls[0].options.body,undefined);
  assert.equal(calls[0].options.headers.Authorization,'Bearer token');
  for(const id of ['../7','0','-1','9007199254740992']) await assert.rejects(()=>api.remove('token',id));
  const controller=new AbortController();controller.abort();
  await assert.rejects(()=>api.remove('token','7',controller.signal),error=>error.name==='AbortError');
  assert.equal(calls.length,1);
});
test('failed or uncertain deletion does not retry and errors stay explicit',async ()=>{
  for(const status of [401,403,404,500]) await assert.rejects(()=>createInboxApi('/api',async()=>new Response(null,{status})).remove('token','7'),error=>error.status===status);
  let count=0;
  await assert.rejects(()=>createInboxApi('/api',async()=>{count++;throw new TypeError('offline');}).remove('token','7'),/изменение могло сохраниться/);
  assert.equal(count,1);
  await assert.rejects(()=>createInboxApi('/api',async()=>Response.json({})).remove('token','7'));
});
test('server archive and success replacement are reflected by a fresh GET without local hiding', async()=>{
  let rows=[{...notification,type:'PAYMENT_REMINDER'}];
  const api=createInboxApi('/api',async(url,options)=>{
    if(options.method==='POST') {rows=[{...notification,id:8,type:'PAYMENT_SUCCESS'}];return Response.json({...payment,nextPaymentDate:'2099-01-01'});}
    if(options.method==='DELETE'){rows=[];return new Response(null,{status:204});}
    return Response.json(rows);
  });
  assert.equal((await api.list('token'))[0].type,'PAYMENT_REMINDER');
  await api.confirm('token','2');
  const refreshed=await api.list('token');
  assert.deepEqual(refreshed.map(item=>item.type),['PAYMENT_SUCCESS']);
  await api.remove('token','8');
  assert.deepEqual(await api.list('token'),[]);
});
