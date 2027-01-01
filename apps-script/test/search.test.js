// البحث في الأوردرات برقم التليفون أو رقم الأوردر أو اسم العميلة
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { load, seed, STAFF, ADMIN } = require('./gas');

const shop = () => {
  const env = seed(load());
  const add = (name, phone) => env.g.submitOrder({ pin: STAFF, staff: 'خلود', phone, name, area: 'سيجر', items: [{ code: 'P001', qty: 1, price: 100 }] }).orderNo;
  add('مدام منى أحمد', '01012345678');   // 1001
  add('هدى عبد الرحمن', '01155551001');  // 1002: التليفون فيه 1001
  add('منى السيد', '3285786');           // 1003
  add('', '01012345678');                // 1004
  env.find = q => Array.from(env.g.searchOrders(ADMIN, q).orders, o => o.no);
  return env;
};

test('search by phone: full, part, spaces, country code and Arabic digits', () => {
  const env = shop();
  for (const q of ['01012345678', '5678', '0101 234 5678', '+20 101 234 5678', '00201012345678', '٠١٠١٢٣٤٥٦٧٨', '010-1234-5678']) assert.deepStrictEqual(env.find(q), [1004, 1001], q);
  assert.deepStrictEqual(env.find('3285786'), [1003]);
});

test('a phone saved as a number, without its first zero, is still found', () => {
  const env = shop();
  env.sheet(env.k.SH.ORDERS).getRange(2, env.k.OC.PHONE).setValue(1012345678);
  assert.deepStrictEqual(env.find('01012345678'), [1004, 1001]);
});

test('search by order number: that order comes first, and # means the number only', () => {
  const env = shop();
  assert.deepStrictEqual(env.find('1001'), [1001, 1002]);
  assert.deepStrictEqual(env.find('#1001'), [1001]);
  assert.deepStrictEqual(env.find('١٠٠٣'), [1003]);
  assert.deepStrictEqual(env.find('100'), []); // رقم قصير: رقم أوردر بالظبط بس
});

test('search by name ignores hamza, taa marbuta, spaces and word order', () => {
  const env = shop();
  assert.deepStrictEqual(env.find('منى'), [1003, 1001]);
  assert.deepStrictEqual(env.find('مني'), [1003, 1001]);
  assert.deepStrictEqual(env.find('احمد منى'), [1001]);
  assert.deepStrictEqual(env.find('عبدالرحمن'), [1002]);
  assert.deepStrictEqual(env.find('سعاد'), []);
});

test('old, delivered and cancelled orders are found too', () => {
  const env = shop(), s = env.sheet(env.k.SH.ORDERS);
  env.g.setOrderStatus(ADMIN, 1001, 'اتسلم');
  env.g.setOrderStatus(ADMIN, 1004, 'اتلغى', env.g.adminData(ADMIN).cancelReasons[0], '');
  s.getRange(2, env.k.OC.DATE).setValue(new Date(Date.now() - 90 * 86400000));
  const r = env.g.searchOrders(ADMIN, '01012345678');
  assert.deepStrictEqual(Array.from(r.orders, o => [o.no, o.status]), [[1004, 'اتلغى'], [1001, 'اتسلم']]);
  assert.strictEqual(r.total, 2);
});

test('an empty or one letter search is refused, and it needs the admin PIN', () => {
  const env = shop();
  for (const q of ['', '  ', null, '#', 'م', '-']) assert.throws(() => env.g.searchOrders(ADMIN, q), /اكتب/, String(q));
  assert.throws(() => env.g.searchOrders(STAFF, 'منى'), /BAD_PIN/);
});

test('a big result is cut to the newest 100 and says how many there are', () => {
  const env = shop(), s = env.sheet(env.k.SH.ORDERS), row = s.getRange(2, 1, 1, env.k.OC.DREG).getValues()[0];
  for (let i = 0; i < 120; i++) { const r = row.slice(); r[env.k.OC.NO - 1] = 2000 + i; s.appendRow(r); }
  const r = env.g.searchOrders(ADMIN, '01012345678');
  assert.deepStrictEqual([r.orders.length, r.total, r.orders[0].no], [100, 122, 2119]);
});

test('the open list on the order page matches the same way as the server', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'Order.html'), 'utf8');
  const areaLine = html.split('\n').find(l => l.startsWith('function areaKey('));
  const hit = new Function(areaLine + '\n' + /function orderHit\([\s\S]*?\n}/.exec(html)[0] + '\nreturn orderHit;')();
  const env = shop(), all = env.g.readOrders_();
  for (const q of ['01012345678', '+20 101 234 5678', '٠١٠١', '1001', '#1001', '100', 'مني', 'احمد منى', 'عبدالرحمن', 'سعاد', 'م', '']) all.forEach(o => assert.strictEqual(hit(o, q), env.g.orderHit_(o, q), q + ' / ' + o.no));
});

test('searching does not make the other team tab reload', () => {
  const team = fs.readFileSync(path.join(__dirname, '..', 'Team.html'), 'utf8');
  assert.match(team, /const READS = \[[^\]]*'searchOrders'/);
});
