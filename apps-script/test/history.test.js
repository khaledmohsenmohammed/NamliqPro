const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF, ADMIN } = require('./gas');

const LOG = 'سجل التعديلات';
const order = (env, items) => env.g.submitOrder({ pin: STAFF, staff: 'اسراء', phone: '01012345678', area: 'سيجر', items: items || [{ code: 'P001', qty: 2, price: 100 }] });
const logRows = env => (env.sheet(LOG) ? env.sheet(LOG).rows() : []);

test('orders sheet with only 21 columns gets columns 22-26 with their headers on first order', () => {
  const env = seed(load({ maxCols: { 'الأوردرات': 21 } }));
  order(env);
  const s = env.sheet('الأوردرات');
  assert.ok(s.getMaxColumns() >= 26);
  assert.deepStrictEqual(s.getRange(1, 22, 1, 5).getValues()[0], ['سبب الإلغاء', 'الفلوس اترجعت', 'الخصم %', 'قيمة الخصم', 'رسالة تليجرام']);
});

test('log sheet is created with its headers and gets one row per change, in order', () => {
  const env = seed(load());
  order(env);
  env.g.setOrderStatus(ADMIN, 1001, 'بيتجهز');
  env.g.addPayment(ADMIN, 1001, 50, 'كاش');
  const s = env.sheet(LOG);
  assert.deepStrictEqual(s.getRange(1, 1, 1, 7).getValues()[0], ['التاريخ', 'رقم الأوردر', 'بواسطة', 'النوع', 'التفاصيل', 'الإجمالي قبل', 'الإجمالي بعد']);
  const rows = logRows(env);
  assert.deepStrictEqual(rows.map(r => [r[1], r[2], r[3]]), [[1001, 'اسراء', 'أوردر جديد'], [1001, 'الأدمن', 'تغيير حالة'], [1001, 'الأدمن', 'دفعة']]);
  assert.ok(rows[0][0] instanceof Date);
  assert.match(rows[1][4], /جديد ← بيتجهز/);
  assert.match(rows[2][4], /50 ج \(كاش\)/);
  assert.strictEqual(rows[0][6], 200);
});

test('staff out, postpone, delivered and admin cancel, refund are all logged', () => {
  const env = seed(load());
  order(env);
  order(env, [{ code: 'P003', qty: 1, price: 200 }]);
  env.g.staffUpdateOrder(STAFF, { no: 1001, action: 'out', staff: 'خلود' });
  env.g.staffUpdateOrder(STAFF, { no: 1001, action: 'postpone', staff: 'خلود', due: Date.now() + 3600000, reason: 'العميلة طلبت تأجيل' });
  env.g.staffUpdateOrder(STAFF, { no: 1001, action: 'delivered', staff: 'خلود', collected: 200, method: 'كاش' });
  env.g.addPayment(ADMIN, 1002, 200, 'InstaPay');
  env.g.setOrderStatus(ADMIN, 1002, 'اتلغى', 'العميلة لغت', '');
  env.g.markRefunded(ADMIN, 1002, 'InstaPay');
  const types = logRows(env).map(r => r[1] + ' ' + r[3]);
  assert.deepStrictEqual(types, ['1001 أوردر جديد', '1002 أوردر جديد', '1001 تغيير حالة', '1001 تأجيل', '1001 اتسلم', '1002 دفعة', '1002 إلغاء', '1002 الفلوس اترجعت']);
  const by = logRows(env).map(r => r[2]);
  assert.strictEqual(by[2], 'خلود');
  assert.match(logRows(env)[4][4], /اتحصّل 200 ج \(كاش\)/);
  assert.match(logRows(env)[6][4], /العميلة لغت/);
});

test('status changed or cancelled straight in the sheet is logged as from the sheet', () => {
  const env = seed(load());
  order(env);
  const s = env.sheet('الأوردرات');
  const cell = s.getRange(2, 11);
  cell.setValue('اتلغى');
  env.g.handleEdit({ range: cell, oldValue: 'جديد', value: 'اتلغى' });
  const last = logRows(env).pop();
  assert.strictEqual(last[2], 'من الشيت');
  assert.strictEqual(last[3], 'إلغاء');
});

test('old orders without discount columns read as no discount', () => {
  const env = seed(load({ maxCols: { 'الأوردرات': 21 } }));
  const s = env.sheet('الأوردرات');
  s.appendRow([999, new Date(), 'x', '0101', 'سيجر', '', 'كوسة × 1', 100, 0, 100, 'جديد', '', 'اسراء', '', '', '', '', 'كاش عند الاستلام', 0, 100, 'لسه']);
  const o = env.order(999);
  assert.strictEqual(o.sub, 100);
  assert.strictEqual(o.discountPct, 0);
  assert.strictEqual(o.discount, 0);
  assert.strictEqual(o.tgMsg, 0);
  const v = env.g.orderView_(o);
  assert.strictEqual(v.discount, 0);
  assert.strictEqual(v.sub, 100);
});
