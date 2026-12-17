const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF, ADMIN } = require('./gas');

const J = x => JSON.parse(JSON.stringify(x));
const setup = () => {
  const env = seed(load());
  env.g.submitOrder({ pin: STAFF, staff: 'اسراء', phone: '01012345678', area: 'سيجر', items: [{ code: 'P001', qty: 3, price: 100 }] });
  env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P001', qty: 3 }], discount: 10 });
  env.g.submitOrder({ pin: STAFF, staff: 'اسراء', phone: '01099999999', area: 'سيجر', items: [{ code: 'P002', qty: 1, price: 50 }] });
  return env;
};

test('orderHistory lists one order changes oldest first, admin only', () => {
  const env = setup();
  const h = J(env.g.orderHistory(ADMIN, 1001));
  assert.deepStrictEqual(h.map(x => [x.type, x.by, x.before, x.after]), [['أوردر جديد', 'اسراء', '', 300], ['خصم', 'خلود', 300, 270]]);
  assert.ok(h[0].time);
  assert.throws(() => env.g.orderHistory(STAFF, 1001), /BAD_PIN/);
});

test('orderHistory works before the log sheet exists', () => {
  const env = seed(load());
  assert.deepStrictEqual(J(env.g.orderHistory(ADMIN, 1001)), []);
  assert.deepStrictEqual(J(env.g.adminData(ADMIN).history), []);
});

test('adminData has recent history newest first and marks edited orders', () => {
  const env = setup();
  const d = env.g.adminData(ADMIN);
  assert.deepStrictEqual(J(d.history).map(x => [x.no, x.type]), [[1002, 'أوردر جديد'], [1001, 'خصم'], [1001, 'أوردر جديد']]);
  const o1 = d.orders.find(o => o.no === 1001), o2 = d.orders.find(o => o.no === 1002);
  assert.strictEqual(o1.edited, true);
  assert.strictEqual(o2.edited, false);
});

test('admin order view has profit after discount; unknown when a cost is missing', () => {
  const env = setup();
  const d = env.g.adminData(ADMIN);
  assert.strictEqual(d.orders.find(o => o.no === 1001).profit, 60); // 90 - 30
  assert.strictEqual(d.orders.find(o => o.no === 1002).profit, null);
});

test('history older than 7 days is left out of adminData but shows in a range', () => {
  const env = setup();
  const old = new Date(Date.now() - 10 * 86400000);
  env.sheet('سجل التعديلات').appendRow([old, 1000, 'الأدمن', 'دفعة', '10 ج (كاش)', 50, 50]);
  assert.ok(!J(env.g.adminData(ADMIN).history).some(x => x.no === 1000));
  const k = env.g.dayKey_(old);
  const r = env.g.adminRange(ADMIN, k, k);
  assert.deepStrictEqual(J(r.history).map(x => x.no), [1000]);
});

test('staff open orders never carry profit', () => {
  const env = setup();
  const list = env.g.getOpenOrders(STAFF);
  assert.ok(list.length);
  list.forEach(o => assert.ok(!('profit' in o)));
});
