const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF, ADMIN } = require('./gas');

const EXTRAS = 'إضافات الأوردرات', PAYS = 'المدفوعات', LOG = 'سجل التعديلات';
const plain = x => JSON.parse(JSON.stringify(x));
const MONTH = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);

// أوردر 2 كوسة = 200 ج (مكسبهم 60)
function shop(opts) {
  const env = seed(load(opts));
  env.make = () => env.g.submitOrder({ pin: STAFF, staff: 'خلود', phone: '01012345678', area: 'سيجر', items: [{ code: 'P001', qty: 2, price: 100 }] }).orderNo;
  env.no = env.make();
  env.tg.length = 0;
  env.ship = (d, pin) => env.g.addExtra(pin || STAFF, Object.assign({ no: env.no, desc: '', price: 50, method: 'InstaPay', ship: true, staff: 'خلود' }, d));
  env.o = () => env.order(env.no);
  env.x = () => env.o().extras[0];
  env.pay = (d, pin) => env.g.payCourier(pin || STAFF, Object.assign({ no: env.no, id: env.x().id, amount: 50, method: 'كاش', staff: 'خلود' }, d));
  env.admin = () => env.g.adminData(ADMIN);
  env.month = () => env.g.getExpenses(ADMIN, MONTH).result;
  return env;
}

test('a courier delivery is charged to the customer and named on its own', () => {
  const env = shop();
  env.ship();
  assert.deepStrictEqual([env.o().total, env.o().paid, env.o().balance], [250, 50, 200]);
  assert.deepStrictEqual([env.x().desc, env.x().ship, env.x().out], ['توصيل', true, null]);
});

test('sales leave the delivery out, and the courier totals show it', () => {
  const env = shop();
  env.ship();
  let d = env.admin();
  assert.strictEqual(d.stats.todaySales, 200);
  let s = d.summary.today;
  assert.deepStrictEqual([s.value, s.openValue, s.collected, s.due], [200, 200, 50, 200]);
  assert.deepStrictEqual([s.ship, s.shipPaid, s.shipDue, plain(s.shipMethods)], [50, 0, 50, {}]);
  env.pay();
  s = env.admin().summary.today;
  assert.deepStrictEqual([s.ship, s.shipPaid, s.shipDue, plain(s.shipMethods)], [50, 50, 0, { 'كاش': 50 }]);
  assert.deepStrictEqual(plain(s.methods), { InstaPay: 50 });
});

test('a normal add-on still counts as sales', () => {
  const env = shop();
  env.g.addExtra(STAFF, { no: env.no, desc: 'تقطيع', price: 30, method: '', staff: 'خلود' });
  const d = env.admin();
  assert.deepStrictEqual([d.stats.todaySales, d.summary.today.value, d.summary.today.ship], [230, 230, 0]);
});

test('paying the courier never touches the customer account', () => {
  const env = shop();
  env.ship();
  const r = env.pay({ amount: 60 });
  const o = r.find(x => x.no === env.no);
  assert.deepStrictEqual([o.total, o.paid, o.balance], [250, 50, 200]);
  assert.deepStrictEqual([o.extras[0].out, o.extras[0].outMethod], [60, 'كاش']);
  assert.strictEqual(env.sheet(PAYS).rows().length, 1);
  const l = env.sheet(LOG).rows().pop();
  assert.deepStrictEqual([l[2], l[3], l[5], l[6]], ['خلود', 'دفع مندوب', 250, 250]);
  assert.match(env.sent().pop(), /🛵[\s\S]*60 ج[\s\S]*كاش/);
});

test('the month only feels the difference', () => {
  const env = shop();
  env.ship();
  env.g.setOrderStatus(ADMIN, env.no, 'اتسلم');
  let r = env.month();
  assert.deepStrictEqual([r.sales, r.extras, r.shipDiff, r.shipDue, r.net], [200, 0, 0, 50, 60]);
  env.pay({}, ADMIN);
  r = env.month();
  assert.deepStrictEqual([r.shipDiff, r.shipDue, r.net], [0, 0, 60]);
  env.g.undoCourier(ADMIN, { no: env.no, id: env.x().id });
  env.pay({ amount: 65 }, ADMIN);
  assert.deepStrictEqual([env.month().shipDiff, env.month().net], [-15, 45]);
  env.g.undoCourier(ADMIN, { no: env.no, id: env.x().id });
  env.pay({ amount: 40 }, ADMIN);
  assert.deepStrictEqual([env.month().shipDiff, env.month().net], [10, 70]);
});

test('free delivery: the customer pays nothing and the courier cost is ours', () => {
  const env = shop();
  env.ship({ price: 0, method: '' });
  env.pay();
  env.g.setOrderStatus(ADMIN, env.no, 'اتسلم');
  assert.deepStrictEqual([env.o().total, env.month().shipDiff, env.month().net], [200, -50, 10]);
});

test('a cancelled order whose courier was paid is a loss', () => {
  const env = shop();
  env.ship({ method: '' });
  env.g.setOrderStatus(ADMIN, env.no, 'اتلغى', 'أوردر مكرر');
  assert.strictEqual(env.month().net, 0);
  assert.throws(() => env.pay(), /اتلغى/);
  env.pay({}, ADMIN);
  assert.deepStrictEqual([env.month().shipDiff, env.month().net], [-50, -50]);
  const s = env.admin().summary.today;
  assert.deepStrictEqual([s.cancelledValue, s.ship, s.shipPaid, s.shipDue], [200, 0, 50, 0]);
});

test('paid once; undo opens it again; a paid delivery cannot be cancelled', () => {
  const env = shop();
  env.ship();
  env.pay();
  const id = env.x().id;
  assert.throws(() => env.pay(), /متسجل/);
  assert.throws(() => env.g.cancelExtra(STAFF, { no: env.no, id }), /المندوب/);
  env.g.undoCourier(STAFF, { no: env.no, id, staff: 'اسراء' });
  assert.deepStrictEqual([env.x().out, env.x().outMethod], [null, '']);
  assert.throws(() => env.g.undoCourier(STAFF, { no: env.no, id }), /مش متسجل/);
  env.g.cancelExtra(STAFF, { no: env.no, id, staff: 'خلود' });
  assert.strictEqual(env.o().total, 200);
});

test('bad courier payments are refused', () => {
  const env = shop();
  env.ship();
  ['', null, 0, -5, 'abc', Infinity, 1e9].forEach(a => assert.throws(() => env.pay({ amount: a }), /المبلغ/));
  ['', 'شيك'].forEach(m => assert.throws(() => env.pay({ method: m }), /طريقة/));
  assert.throws(() => env.pay({}, '0000'), /BAD_PIN/);
  assert.throws(() => env.pay({ id: 'A9999' }), /مش موجودة/);
  env.g.addExtra(STAFF, { no: env.no, desc: 'تقطيع', price: 30, method: '', staff: 'خلود' });
  const normal = env.o().extras[1];
  assert.strictEqual(normal.ship, false);
  assert.throws(() => env.pay({ id: normal.id }), /توصيل/);
  assert.strictEqual(env.x().out, null);
});

test('delivered: staff cannot pay, and the admin keeps seeing it until it is paid', () => {
  const env = shop();
  env.ship();
  env.g.staffUpdateOrder(STAFF, { no: env.no, action: 'delivered', collected: 200, method: 'كاش', staff: 'خلود' });
  const old = new Date(Date.now() - 3 * 86400000);
  // أوردر قديم كله: التاريخ والتسليم ووقت التسجيل الفعلي للاتنين
  const row = env.sheet('الأوردرات').data.find(r => r && r[0] === env.no);
  [1, 14, 26, 27].forEach(c => { row[c] = old; });
  assert.ok(env.admin().orders.find(x => x.no === env.no));
  assert.throws(() => env.pay(), /اتسلم/);
  const d = env.pay({}, ADMIN);
  assert.ok(!d.orders.find(x => x.no === env.no));
});

test('a sheet made by version 15 gets the new columns and old rows stay normal', () => {
  const env = shop({ maxCols: { [EXTRAS]: 8 } });
  const s = env.ss.insertSheet(EXTRAS);
  s.appendRow(['رقم الإضافة', 'التاريخ', 'رقم الأوردر', 'الوصف', 'السعر', 'الطريقة', 'بواسطة', 'الحالة']);
  s.appendRow(['A0001', new Date(), env.no, 'توصيل', 30, '', 'خلود', '']);
  env.store.EXTRA_NO = '1';
  assert.deepStrictEqual([env.x().ship, env.x().out], [false, null]);
  env.ship({ desc: 'توصيل ساعات' });
  const x = env.o().extras[1];
  assert.deepStrictEqual([x.id, x.ship], ['A0002', true]);
  env.pay({ id: x.id });
  assert.strictEqual(env.o().extras[1].out, 50);
  assert.strictEqual(s.data[0].length, 12);
});

test('editing the items keeps the delivery in the total and the group message', () => {
  const env = shop();
  env.ship();
  env.g.editOrder(STAFF, { no: env.no, items: [{ code: 'P001', qty: 3 }], discount: 0, staff: 'خلود' });
  assert.strictEqual(env.o().total, 350);
  assert.match(env.tg.filter(x => x.method === 'editMessageText').pop().body.text, /🛵 توصيل: 50 ج/);
});
