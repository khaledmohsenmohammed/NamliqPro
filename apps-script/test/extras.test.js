const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF, ADMIN } = require('./gas');

const EXTRAS = 'إضافات الأوردرات', PAYS = 'المدفوعات', LOG = 'سجل التعديلات';
const plain = x => JSON.parse(JSON.stringify(x));

// أوردر 2 كوسة = 200 ج
function shop(o) {
  const env = seed(load());
  env.no = env.g.submitOrder(Object.assign({ pin: STAFF, staff: 'خلود', phone: '01012345678', area: 'سيجر', items: [{ code: 'P001', qty: 2, price: 100 }] }, o || {})).orderNo;
  env.tg.length = 0;
  env.add = (d, pin) => env.g.addExtra(pin || STAFF, Object.assign({ no: env.no, desc: 'تقطيع', price: 30, method: '', staff: 'خلود' }, d));
  env.o = () => env.order(env.no);
  env.view = () => env.g.getOpenOrders(STAFF).find(x => x.no === env.no);
  return env;
}

test('an order with no add-on is unchanged and the sheet is not created', () => {
  const env = shop();
  assert.deepStrictEqual([env.view().total, env.view().extra, plain(env.view().extras)], [200, 0, []]);
  assert.strictEqual(env.sheet(EXTRAS), undefined);
});

test('an add-on paid with the order raises what is collected', () => {
  const env = shop();
  const r = env.add();
  const o = r.find(x => x.no === env.no);
  assert.deepStrictEqual([o.total, o.balance, o.paid, o.payStatus, o.sub], [230, 230, 0, 'لسه', 200]);
  assert.deepStrictEqual(plain(o.extras.map(x => [x.desc, x.price, x.method])), [['تقطيع', 30, '']]);
  assert.strictEqual(env.sheet(PAYS).rows().length, 0);
});

test('an add-on already paid is recorded as a payment', () => {
  const env = shop();
  env.add({ method: 'InstaPay' });
  const o = env.o();
  assert.deepStrictEqual([o.total, o.paid, o.balance, o.payStatus, o.payMethod], [230, 30, 200, 'عربون', 'InstaPay']);
  const p = env.sheet(PAYS).rows()[0];
  assert.deepStrictEqual([p[1], p[2], p[3], p[5]], [env.no, 30, 'InstaPay', 'خلود']);
});

test('a fully paid order gets a balance when the add-on is not paid yet', () => {
  const env = shop({ pay: { type: 'full', method: 'InstaPay' } });
  env.add();
  assert.deepStrictEqual([env.o().paid, env.o().balance, env.o().payStatus], [200, 30, 'عربون']);
});

test('cancelling brings the total back and keeps the row', () => {
  const env = shop();
  env.add();
  env.add({ desc: 'توصيل مستعجل', price: 20 });
  env.g.cancelExtra(STAFF, { no: env.no, id: env.view().extras[0].id, staff: 'اسراء' });
  assert.deepStrictEqual([env.o().total, env.o().balance], [220, 220]);
  assert.deepStrictEqual(plain(env.view().extras.map(x => x.desc)), ['توصيل مستعجل']);
  assert.strictEqual(env.sheet(EXTRAS).rows().length, 2);
  assert.match(env.sheet(EXTRAS).rows()[0][7], /اتلغت/);
});

test('cancelling a paid add-on says the money goes back to the customer', () => {
  const env = shop({ pay: { type: 'full', method: 'InstaPay' } });
  env.add({ method: 'كاش' });
  assert.strictEqual(env.o().balance, 0);
  env.g.cancelExtra(STAFF, { no: env.no, id: env.view().extras[0].id, staff: 'خلود' });
  assert.deepStrictEqual([env.o().total, env.o().paid, env.o().balance], [200, 230, -30]);
  assert.match(env.sent().pop(), /يترجع للعميلة 30/);
});

test('the same add-on cannot be cancelled twice or from another order', () => {
  const env = shop();
  env.add();
  const id = env.view().extras[0].id;
  const other = env.g.submitOrder({ pin: STAFF, staff: 'خلود', phone: '01012345678', area: 'سيجر', items: [{ code: 'P001', qty: 1, price: 100 }] }).orderNo;
  assert.throws(() => env.g.cancelExtra(STAFF, { no: other, id }), /مش موجودة/);
  env.g.cancelExtra(STAFF, { no: env.no, id });
  assert.throws(() => env.g.cancelExtra(STAFF, { no: env.no, id }), /مش موجودة/);
  assert.strictEqual(env.o().total, 200);
});

test('editing the items or the discount keeps the add-on', () => {
  const env = shop();
  env.add();
  env.g.editOrder(STAFF, { no: env.no, items: [{ code: 'P001', qty: 3 }], discount: 10, staff: 'خلود' });
  assert.deepStrictEqual([env.o().sub, env.o().discount, env.o().total, env.o().balance], [300, 30, 300, 300]);
  const full = env.tg.filter(x => x.method === 'editMessageText').pop().body.text;
  assert.match(full, /➕ تقطيع: 30 ج/);
  assert.match(full, /الإجمالي: 300 ج/);
  assert.strictEqual(env.g.getOrderForEdit(STAFF, env.no).extra, 30);
});

test('bad add-ons are refused and change nothing; zero is a gift', () => {
  const env = shop();
  assert.throws(() => env.add({ desc: '  ' }), /وصف/);
  ['', null, -1, 'abc', Infinity, 1e9].forEach(p => assert.throws(() => env.add({ price: p }), /سعر/));
  assert.throws(() => env.add({ method: 'شيك' }), /طريقة/);
  assert.throws(() => env.add({ no: 9999 }), /مش موجود/);
  assert.throws(() => env.add({}, '0000'), /BAD_PIN/);
  assert.strictEqual(env.o().total, 200);
  env.add({ desc: 'هدية', price: 0, method: 'كاش' });
  assert.deepStrictEqual([env.o().total, env.view().extras.length, env.sheet(PAYS).rows().length], [200, 1, 0]);
});

test('delivered: admin can add, staff cannot; cancelled: nobody', () => {
  const env = shop();
  env.g.setOrderStatus(ADMIN, env.no, 'اتسلم');
  assert.throws(() => env.add(), /اتسلم/);
  const d = env.add({}, ADMIN);
  assert.strictEqual(d.orders.find(x => x.no === env.no).extra, 30);
  const no2 = env.g.submitOrder({ pin: STAFF, staff: 'خلود', phone: '01012345678', area: 'سيجر', items: [{ code: 'P001', qty: 1, price: 100 }] }).orderNo;
  env.g.setOrderStatus(ADMIN, no2, 'اتلغى', 'أوردر مكرر');
  assert.throws(() => env.add({ no: no2 }, ADMIN), /اتلغى/);
});

test('each add-on is logged and sent to the group as a reply', () => {
  const env = shop();
  env.add();
  const l = env.sheet(LOG).rows().pop();
  assert.deepStrictEqual([l[1], l[2], l[3], l[5], l[6]], [env.no, 'خلود', 'إضافة', 200, 230]);
  const m = env.tg.filter(x => x.method === 'sendMessage').pop().body;
  assert.match(m.text, /➕[\s\S]*تقطيع: 30 ج[\s\S]*200 ج[\s\S]*230 ج/);
  assert.ok(m.reply_to_message_id || m.reply_parameters);
});

test('a description that looks like a formula stays text', () => {
  const env = shop();
  env.add({ desc: '=1+1' });
  assert.strictEqual(env.view().extras[0].desc, '=1+1');
});

test('the month shows add-ons on their own line, outside the profit', () => {
  const env = shop();
  env.add();
  env.g.setOrderStatus(ADMIN, env.no, 'اتسلم');
  const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
  const r = env.g.getExpenses(ADMIN, month).result;
  assert.deepStrictEqual([r.sales, r.itemsProfit, r.extras, r.net], [200, 60, 30, 60]);
});
