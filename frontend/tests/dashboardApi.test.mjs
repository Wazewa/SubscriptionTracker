import test from 'node:test';
import assert from 'node:assert/strict';
import { createDashboardApi, dashboardMoney, parseDashboard, parseDashboardCategories } from '../src/dashboard/api.ts';
const fixture = () => [
  {month:'2026-11',currencies:[{currency:'RUB',monthlyEquivalent:120,actualCharges:240}]},
  {month:'2026-11',currencies:[{currency:'RUB',totalAmount:240,categories:[{categoryId:1,categoryName:'Кино',amount:240,percentage:100,other:false}]}]},
  {totalCount:1,payments:[{subscriptionId:1,subscriptionName:'Ruble',categoryName:'Кино',amount:120,currency:'RUB',paymentDate:'2026-11-20'}],totals:[{currency:'RUB',amount:120}]},
];
test('backend ruble aggregates stay independent and full-period amounts are preserved',()=>{
  const rub=parseDashboard(...fixture(),'2026-11');
  assert.equal(rub.stats.monthlyEquivalentMinor,12000); assert.equal(rub.stats.scheduledChargesMinor,24000);
  assert.equal(rub.data.totalMinor,24000); assert.equal(rub.data.upcoming.length,1);
  assert.equal(rub.stats.currency,'RUB'); assert.equal(rub.data.currency,'RUB');
  assert.equal(rub.data.upcoming[0].amountMinor,12000);
  assert.equal(rub.data.subscriptionCount,undefined);
});
test('empty replies are actual zeros, not malformed-data fallback',()=>{
  const result=parseDashboard({month:'2026-11',currencies:[]},{month:'2026-11',currencies:[]},{payments:[],totalCount:0,totals:[]},'2026-11');
  assert.equal(result.stats.scheduledChargesMinor,0); assert.deepEqual(result.data.upcoming,[]);
  assert.throws(()=>parseDashboard({}, {}, {}, '2026-11'));
});
test('decimal server amounts become integer minor units without fractional precision loss',()=>{
  assert.equal(dashboardMoney(0.29),29); assert.equal(dashboardMoney('12.05'),1205);
  for(const v of [-1,0.001,NaN,Infinity,null,{},'1e3','999999999999999999']) assert.throws(()=>dashboardMoney(v));
});
test('mismatched months, totals, duplicated IDs, unsupported currencies and impossible dates fail closed',()=>{
  for(const change of [f=>f[0].month='2026-10',f=>f[1].currencies[0].categories[0].amount=239,f=>f[2].totalCount=3,f=>f[2].payments[0].paymentDate='2026-02-30',f=>f[2].payments.push({...f[2].payments[0]}),f=>f[0].currencies[0].currency='GBP',f=>f[2].totals[0].amount=121,f=>f[0].currencies.push({...f[0].currencies[0]})]){
    const f=fixture();change(f);assert.throws(()=>parseDashboard(...f,'2026-11'));
  }
});

test('foreign values in every Dashboard response fail instead of being relabelled as rubles', () => {
  for (const currency of ['USD', 'EUR', 'CNY']) {
    for (const change of [f => f[0].currencies[0].currency = currency, f => f[1].currencies[0].currency = currency,
      f => f[2].payments[0].currency = currency, f => f[2].totals[0].currency = currency,
      f => f[0].currencies.push({ currency, monthlyEquivalent: 10, actualCharges: 10 })]) {
      const source = fixture(); change(source);
      assert.throws(() => parseDashboard(...source, '2026-11'), /некорректные данные Dashboard/);
    }
    const source = fixture()[1]; source.currencies[0].currency = currency;
    assert.throws(() => parseDashboardCategories(source, '2026-11'));
  }
});
test('API loads subscriptions with the same authentication and cancellation and preserves server aggregates',async()=>{
  const calls=[];const signal=new AbortController().signal;const f=fixture();
  const subscriptions = [{id:1,name:'Ruble',amount:120,currency:'RUB'}].map(row=>({...row,categoryId:1,period:'MONTHLY',periodDays:null,status:'ACTIVE',nextPaymentDate:'2026-11-20'}));
  const request=async(url,options)=>{calls.push({url,options}); return new Response(JSON.stringify(url.includes('/subscriptions/me') ? subscriptions : f[url.includes('/summary')?0:url.includes('/categories')?1:2]));};
  const result=await createDashboardApi('/api',request).load('test-token','2026-11',signal);
  assert.equal(result.stats.scheduledChargesMinor,24000);
  assert.equal(result.breakdown.groups[0].amountMinor,12000);
  assert.equal(result.data.subscriptionCount,1);
  assert.deepEqual(calls.map(c=>c.url),['/api/dashboard/summary?month=2026-11','/api/dashboard/categories?month=2026-11','/api/dashboard/upcoming','/api/subscriptions/me']);
  assert.ok(calls.every(c=>c.options.headers.Authorization==='Bearer test-token' && c.options.signal));
  assert.ok(calls.every(c=>c.options.body === undefined && !new URL(c.url, 'http://localhost').searchParams.has('currency')));
});

test('category history sends only month and uses the same cancellation signal', async () => {
  const signal = new AbortController().signal;
  const api = createDashboardApi('/api', async (url, options) => {
    assert.equal(url, '/api/dashboard/categories?month=2026-11');
    assert.equal(options.headers.Authorization, 'Bearer token');
    assert.ok(options.signal); assert.equal(options.body, undefined);
    return Response.json(fixture()[1]);
  });
  assert.equal((await api.categories('token', '2026-11', signal))[0].amountMinor, 24000);
  const cancelled = new AbortController(); cancelled.abort();
  await assert.rejects(api.categories('token', '2026-11', cancelled.signal), { name: 'AbortError' });
});
test('401, 403, server errors and cancellation never return demo data',async()=>{
  for(const status of [401,403,500]) await assert.rejects(createDashboardApi('/api',async()=>new Response('private details',{status})).load('test-token','2026-11'),e=>e.status===status && !e.message.includes('private details'));
  const c=new AbortController();c.abort();let calls=0;
  await assert.rejects(createDashboardApi('/api',async()=>{calls++;return new Response('{}');}).load('test-token','2026-11',c.signal),{name:'AbortError'}); assert.equal(calls,0);
});

test('subscription endpoint failures and inconsistent snapshots cannot produce a fake ready breakdown', async () => {
  const f = fixture();
  for (const response of [
    () => new Response('denied', { status: 403 }),
    () => new Response(JSON.stringify([])),
    () => new Response(JSON.stringify([{id:1,name:'Ruble',amount:121,currency:'RUB',categoryId:1,period:'MONTHLY',periodDays:null,status:'ACTIVE',nextPaymentDate:'2026-11-20'}])),
  ]) {
    const request = async url => url.includes('/subscriptions/me') ? response() : new Response(JSON.stringify(f[url.includes('/summary')?0:url.includes('/categories')?1:2]));
    await assert.rejects(createDashboardApi('/api', request).load('test-token', '2026-11'));
  }
});

test('empty subscription and Dashboard replies produce a genuine empty breakdown', async () => {
  const request = async url => new Response(JSON.stringify(url.includes('/subscriptions/me') ? [] : url.includes('/upcoming')
    ? {payments:[],totalCount:0,totals:[]} : {month:'2026-11',currencies:[]}));
  const result = await createDashboardApi('/api', request).load('test-token', '2026-11');
  assert.equal(result.stats.monthlyEquivalentMinor, 0);
  assert.equal(result.data.subscriptionCount, 0);
  assert.ok(result.breakdown.groups.every(group => group.amountMinor === 0 && group.count === 0 && group.percentage === 0));
});


test('upcoming icons come from the matching subscription ID, never from a matching name', async () => {
  for (const subscriptionId of [1, 2]) {
    const f = fixture();
    const subscriptions = [{ id: subscriptionId, name: 'Ruble', amount: 120, currency: 'RUB', categoryId: 1,
      period: 'MONTHLY', periodDays: null, status: 'ACTIVE', nextPaymentDate: '2026-11-20',
      templateId: 7, iconUrl: '/api/templates/7/icon' }];
    const request = async url => Response.json(url.includes('/subscriptions/me') ? subscriptions
      : f[url.includes('/summary') ? 0 : url.includes('/categories') ? 1 : 2]);
    const result = await createDashboardApi('/api', request).load('token', '2026-11');
    assert.equal(result.data.upcoming[0].iconUrl, subscriptionId === 1 ? '/api/templates/7/icon' : undefined);
    assert.equal(result.data.upcoming[0].amountMinor, 12000);
  }
});
