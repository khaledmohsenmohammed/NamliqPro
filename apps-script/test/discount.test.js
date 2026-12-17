const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF, ADMIN } = require('./gas');

const L300 = [{ code: 'P001', name: 'كوسة', qty: 3, price: 100, cost: 70 }]; // 300 ج، تكلفة 210، ربح 90 (30%)

test('discount within the 10% profit floor is accepted', () => {
  const { g } = load();
  const q = g.discountQuote_(L300, 15);
  assert.strictEqual(q.ok, true);
  assert.strictEqual(q.sub, 300);
  assert.strictEqual(q.discount, 45);
  assert.strictEqual(q.profit, 45);
  assert.strictEqual(q.maxPct, 22);
});

test('discount that drops profit under 10% of the order is refused with the max allowed', () => {
  const { g } = load();
  const q = g.discountQuote_(L300, 25);
  assert.strictEqual(q.ok, false);
  assert.strictEqual(q.maxPct, 22);
  assert.match(q.error, /أقصى خصم مسموح للأوردر ده 22%/);
});

test('exactly at the floor is accepted (22% leaves 10.3%), 23% is not', () => {
  const { g } = load();
  assert.strictEqual(g.discountQuote_(L300, 22).ok, true);
  assert.strictEqual(g.discountQuote_(L300, 23).ok, false);
});

test('item without purchase price: any discount refused and named, zero discount fine', () => {
  const { g } = load();
  const lines = L300.concat([{ code: 'P002', name: 'ملوخية', qty: 1, price: 50, cost: 0 }]);
  const q = g.discountQuote_(lines, 5);
  assert.strictEqual(q.ok, false);
  assert.strictEqual(q.maxPct, 0);
  assert.match(q.error, /سجّل سعر الشرا للأصناف دي الأول: ملوخية/);
  const z = g.discountQuote_(lines, 0);
  assert.strictEqual(z.ok, true);
  assert.strictEqual(z.discount, 0);
});

test('discount value is rounded to the nearest pound', () => {
  const { g } = load();
  const q = g.discountQuote_([{ code: 'P009', name: 'x', qty: 1, price: 135, cost: 50 }], 5); // 6.75
  assert.strictEqual(q.discount, 7);
});

test('bad percentages are refused', () => {
  const { g } = load();
  for (const p of [10.5, -1, 101, 'x', NaN]) {
    const q = g.discountQuote_(L300, p);
    assert.strictEqual(q.ok, false, 'pct ' + p);
    assert.match(q.error, /نسبة الخصم/);
  }
  assert.strictEqual(g.discountQuote_(L300, '').ok, true); // فاضي = صفر
});

test('checkDiscount for staff never returns cost or profit', () => {
  const env = seed(load());
  const r = env.g.checkDiscount(STAFF, [{ code: 'P001', qty: 3 }], 15);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.maxPct, 22);
  assert.strictEqual(r.discount, 45);
  for (const k of ['profit', 'cost', 'marginPct']) assert.ok(!(k in r), k);
});

test('checkDiscount accepts the admin pin too and refuses a wrong one', () => {
  const env = seed(load());
  assert.strictEqual(env.g.checkDiscount(ADMIN, [{ code: 'P001', qty: 3 }], 25).ok, false);
  assert.throws(() => env.g.checkDiscount('9999', [{ code: 'P001', qty: 3 }], 5), /BAD_PIN/);
});

test('checkDiscount on an existing order keeps the original item price', () => {
  const env = seed(load());
  env.g.submitOrder({ pin: STAFF, staff: 'اسراء', phone: '01012345678', area: 'سيجر', items: [{ code: 'P001', qty: 3, price: 100 }] });
  env.g.updatePrices(ADMIN, [{ code: 'P001', price: 80 }]); // السعر الحالي بقى 80
  const r = env.g.checkDiscount(STAFF, [{ code: 'P001', qty: 3 }], 15, 1001);
  assert.strictEqual(r.sub, 300);
  assert.strictEqual(r.ok, true);
});
