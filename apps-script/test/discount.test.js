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
  assert.strictEqual(q.maxPct, 22.1);
});

test('discount that drops profit under 10% of the order is refused with the max allowed', () => {
  const { g } = load();
  const q = g.discountQuote_(L300, 25);
  assert.strictEqual(q.ok, false);
  assert.strictEqual(q.maxPct, 22.1);
  assert.match(q.error, /أقصى خصم مسموح للأوردر ده 22.1%/);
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
  for (const p of [7.555, -1, -0.5, 100.5, 101, '7,5', Infinity, 'x', NaN]) {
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
  assert.strictEqual(r.maxPct, 22.1);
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

test('a percent can have a fraction, and the value stays in whole pounds', () => {
  const { g } = load();
  const at = p => { const q = g.discountQuote_(L300, p); return [q.ok, q.pct, q.discount]; };
  assert.deepStrictEqual(at(7.5), [true, 7.5, 23]); // 22.5
  assert.deepStrictEqual(at('12.25'), [true, 12.25, 37]); // 36.75
  assert.deepStrictEqual(at(0.5), [true, 0.5, 2]); // 1.5
  for (let i = 1; i <= 2210; i++) assert.strictEqual(g.discountQuote_(L300, i / 100).ok, true, String(i / 100));
});

test('the profit floor still holds with fractions', () => {
  const { g } = load();
  assert.strictEqual(g.discountQuote_(L300, 22.1).ok, true);
  assert.strictEqual(g.discountQuote_(L300, 22.5).ok, false);
});

test('an order keeps its fractional discount through saving, messages and editing', () => {
  const env = seed(load());
  const r = env.g.submitOrder({ pin: STAFF, staff: 'خلود', phone: '01012345678', area: 'سيجر', items: [{ code: 'P001', qty: 3, price: 100 }], discount: 7.5 });
  assert.strictEqual(r.total, 277);
  let o = env.order(r.orderNo);
  assert.deepStrictEqual([o.discountPct, o.discount, o.balance], [7.5, 23, 277]);
  assert.ok(env.sent()[0].includes('خصم 7.5%: −23 ج'));
  assert.throws(() => env.g.editOrder(ADMIN, { no: o.no, items: [{ code: 'P001', qty: 3 }], discount: 7.5 }), /مفيش تغيير/);
  env.g.editOrder(ADMIN, { no: o.no, items: [{ code: 'P001', qty: 3 }], discount: 12.25 });
  o = env.order(o.no);
  assert.deepStrictEqual([o.discountPct, o.discount, o.total], [12.25, 37, 263]);
});

test('both pages read the percent the same way, Arabic digits included', () => {
  const fs = require('fs'), path = require('path');
  for (const f of ['Order', 'Admin']) {
    const html = fs.readFileSync(path.join(__dirname, '..', f + '.html'), 'utf8');
    const line = n => html.split('\n').find(l => new RegExp('^(function|const) ' + n + '\\b').test(l));
    const { pctOf, goodPct } = new Function(line('pctOf') + '\n' + line('goodPct') + '\nreturn { pctOf, goodPct };')();
    const read = v => pctOf({ value: v });
    assert.deepStrictEqual(['', '10', '7.5', '7,5', '٧٫٥', '٧،٥', '12.25%', ' 5 ', '.5'].map(read), [0, 10, 7.5, 7.5, 7.5, 7.5, 12.25, 5, 0.5], f);
    for (const bad of ['x', '7.5.5', '-1', '101', '7.555']) assert.ok(!goodPct(read(bad)), f + ' ' + bad);
    assert.ok(goodPct(7.5) && goodPct(0.07) && goodPct(0) && goodPct(100));
  }
});
