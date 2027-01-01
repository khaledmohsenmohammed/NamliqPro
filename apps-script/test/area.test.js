// المنطقة بتتكتب عادي في تسجيل الأوردر
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { load, seed, STAFF } = require('./gas');

const shop = () => {
  const env = seed(load());
  env.make = area => env.g.submitOrder({ pin: STAFF, staff: 'خلود', phone: '01012345678', area, items: [{ code: 'P001', qty: 1, price: 100 }] });
  env.setArea = (name, fee, on) => {
    const s = env.sheet('المناطق'), i = s.rows().findIndex(r => r[0] === name), at = i < 0 ? s.rows().length + 2 : i + 2;
    s.getRange(at, 1).setValue(name); s.getRange(at, 2).setValue(fee); s.getRange(at, 3).setValue(on);
  };
  return env;
};

test('a new area is accepted as typed, with no fee', () => {
  const env = shop(), r = env.make('  شارع   النحاس ');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.total, 100);
  assert.strictEqual(env.order(r.orderNo).area, 'شارع النحاس');
  assert.ok(env.sent().some(t => t.includes('📍 شارع النحاس')));
});

test('a listed area keeps its own name and fee however it is spelled', () => {
  const env = shop();
  env.setArea('قحافة', 25, true); env.setArea('الاستاد', 10, true);
  for (const [typed, name, total] of [['قحافه', 'قحافة', 125], [' قحافة ', 'قحافة', 125], ['الإستاد', 'الاستاد', 110]]) {
    const r = env.make(typed);
    assert.deepStrictEqual([env.order(r.orderNo).area, r.total], [name, total], typed);
  }
});

test('an empty area, or only digits, is refused and nothing is sold', () => {
  const env = shop(), qty = env.product('P001').qty;
  for (const bad of ['', '   ', null, undefined, '12', '-']) assert.throws(() => env.make(bad), /اكتب المنطقة/, String(bad));
  assert.strictEqual(env.product('P001').qty, qty);
  assert.strictEqual(env.g.readOrders_().length, 0);
});

test('an area switched off in the sheet is still refused', () => {
  const env = shop();
  env.setArea('قحافة', 0, false);
  assert.throws(() => env.make('قحافه'), /مقفولة/);
});

test('typed text cannot become a formula in the sheet', () => {
  const env = shop();
  const sheet = env.sheet('الأوردرات'), real = sheet.appendRow, sent = [];
  sheet.appendRow = function (row) { sent.push(row); return real.call(this, row); };
  env.make('=HYPERLINK("x")');
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0][4], "'=HYPERLINK(\"x\")"); // العلامة بتخليه نص عادي
});

test('the page matches areas the same way the server does', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'Order.html'), 'utf8');
  const areaKey = new Function(html.split('\n').find(l => l.startsWith('function areaKey(')) + '\nreturn areaKey;')();
  const { g } = load();
  for (const v of ['قحافة', ' الإستاد ', 'مُرسى', 'Tanta', 'شارع   النحاس', '']) assert.strictEqual(areaKey(v), g.areaKey_(v), v);
  assert.ok(/<input id="area"/.test(html) && !/<select id="area"/.test(html) && !/fillAreas/.test(html));
});
