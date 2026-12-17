const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF, ADMIN } = require('./gas');

const newOrder = (env, items, extra) => env.g.submitOrder(Object.assign({ pin: STAFF, staff: 'اسراء', phone: '01012345678', area: 'سيجر', items }, extra || {}));

// I-1
test('wrong PINs through the shared check also lock the admin PIN', () => {
  const env = seed(load());
  for (let i = 0; i < 6; i++) assert.throws(() => env.g.checkDiscount('99' + i + '9', [{ code: 'P001', qty: 1 }], 0));
  assert.throws(() => env.g.adminData(ADMIN), /LOCKED/);
  assert.throws(() => env.g.checkDiscount(ADMIN, [{ code: 'P001', qty: 1 }], 0), /LOCKED/);
});

// I-2
test('editing an order when the items sheet has no spare rows still works and keeps items right', () => {
  const env = seed(load({ maxRows: { 'بنود الأوردرات': 3 } }));
  newOrder(env, [{ code: 'P001', qty: 1, price: 100 }, { code: 'P003', qty: 1, price: 200 }]); // الصفوف 2 و3 = الشيت مليان
  env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P001', qty: 1 }, { code: 'P003', qty: 1 }, { code: 'P002', qty: 1 }] });
  const rows = env.sheet('بنود الأوردرات').rows().filter(r => r[0] === 1001).map(r => r[2]);
  assert.deepStrictEqual(rows, ['P001', 'P003', 'P002']);
  env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P002', qty: 1 }] });
  env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P002', qty: 1 }, { code: 'P001', qty: 2 }] });
  const r2 = env.sheet('بنود الأوردرات').rows().filter(r => r[0] === 1001).map(r => [r[2], r[4]]);
  assert.deepStrictEqual(r2, [['P002', 1], ['P001', 2]]);
});

test('new order when the items sheet has no spare rows still works', () => {
  const env = seed(load({ maxRows: { 'بنود الأوردرات': 1 } }));
  assert.strictEqual(newOrder(env, [{ code: 'P001', qty: 1, price: 100 }, { code: 'P003', qty: 1, price: 200 }]).ok, true);
  assert.strictEqual(env.sheet('بنود الأوردرات').rows().length, 2);
});

// I-3
const overpaid = () => {
  const env = seed(load());
  newOrder(env, [{ code: 'P001', qty: 3, price: 100 }], { pay: { type: 'full', method: 'InstaPay' } });
  env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P001', qty: 1 }] }); // لازم يترجع 200
  env.tg.length = 0;
  return env;
};

test('delivering an overpaid order without giving money back says so and keeps it in admin', () => {
  const env = overpaid();
  env.g.staffUpdateOrder(STAFF, { no: 1001, action: 'delivered', staff: 'خلود', collected: 0 });
  const t = env.sent().pop();
  assert.match(t, /💸 لسه لازم يترجع للعميلة 200 ج/);
  assert.ok(!t.includes('الحساب خالص'));
  const o = env.g.adminData(ADMIN).orders.find(x => x.no === 1001);
  assert.ok(o, 'still listed in admin');
  assert.strictEqual(o.balance, -200);
});

test('delivering an overpaid order and giving the money back records it', () => {
  const env = overpaid();
  env.g.staffUpdateOrder(STAFF, { no: 1001, action: 'delivered', staff: 'خلود', collected: 0, giveBack: true, method: 'كاش' });
  const o = env.order(1001);
  assert.strictEqual(o.paid, 100);
  assert.strictEqual(o.balance, 0);
  assert.match(env.sent().pop(), /💸 اترجع للعميلة 200 ج \(كاش\)/);
  const pay = env.sheet('المدفوعات').rows().pop();
  assert.deepStrictEqual([pay[1], pay[2], pay[3]], [1001, -200, 'كاش']);
  assert.match(env.sheet('سجل التعديلات').rows().pop()[4], /اترجع للعميلة 200 ج/);
});

test('admin records money given back on an overpaid order', () => {
  const env = overpaid();
  env.g.staffUpdateOrder(STAFF, { no: 1001, action: 'delivered', staff: 'خلود', collected: 0 });
  env.g.giveBackExtra(ADMIN, 1001, 'InstaPay');
  const o = env.order(1001);
  assert.strictEqual(o.balance, 0);
  assert.strictEqual(o.paid, 100);
  assert.match(env.sent().pop(), /💸 اترجع للعميلة 200 ج \(InstaPay\)/);
  assert.throws(() => env.g.giveBackExtra(ADMIN, 1001, 'InstaPay'), /مفيش فلوس زيادة/);
  const s = env.g.adminData(ADMIN).summary.today;
  assert.strictEqual(s.collected, 100);
  assert.strictEqual(s.methods.InstaPay, 100);
});
