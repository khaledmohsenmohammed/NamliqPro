const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF, ADMIN } = require('./gas');

const H = 3600000, DAY = 24 * H, LOG = 'سجل التعديلات', ORD = 'الأوردرات';
const near = (d, ms, tol) => assert.ok(Math.abs(d.getTime() - ms) <= (tol || 5000), d + ' مش قريب من ' + new Date(ms));
const min = ms => Math.floor(ms / 60000) * 60000;

function shop() {
  const env = seed(load());
  env.store.PIN_KHALED = '333333'; env.store.PIN_ESRAA = '444444';
  env.make = x => env.g.submitOrder(Object.assign({ pin: STAFF, staff: 'خلود', phone: '01012345678', area: 'سيجر', items: [{ code: 'P001', qty: 2, price: 100 }] }, x)).orderNo;
  env.last = () => env.sheet(LOG).rows().pop();
  env.cell = (no, c) => env.sheet(ORD).rows().find(r => r[0] === no)[c - 1];
  env.view = no => env.g.adminData(ADMIN).orders.find(o => o.no === no);
  env.deliver = (no, x) => env.g.staffUpdateOrder(STAFF, Object.assign({ no, action: 'delivered', collected: 0, staff: 'خلود' }, x));
  return env;
}

test('a normal order is dated now and is not flagged', () => {
  const env = shop(), no = env.make();
  near(env.order(no).date, Date.now());
  near(env.order(no).reg, Date.now());
  assert.strictEqual(env.view(no).lateReg, false);
  assert.ok(!env.tg.some(x => JSON.stringify(x).includes('اتسجل متأخر')));
});

test('an order from another day keeps its own date, its real time, and is flagged', () => {
  const env = shop(), when = min(Date.now() - 2 * DAY), no = env.make({ orderDate: when });
  assert.strictEqual(env.order(no).date.getTime(), when);
  near(env.order(no).reg, Date.now());
  assert.strictEqual(env.sheet('بنود الأوردرات').rows().pop()[1].getTime(), when);
  const v = env.view(no);
  assert.ok(v && v.lateReg && v.regText);
  assert.ok(env.tg.some(x => JSON.stringify(x).includes('اتسجل متأخر')));
  assert.strictEqual(env.g.adminData(ADMIN).stats.todayCount, 0);
  assert.match(env.last()[4], /تاريخه/);
});

test('a wrong order date is refused and nothing is sold', () => {
  const env = shop(), q = () => env.sheet('المنتجات').rows().find(r => r[0] === 'P001')[7], before = q();
  [Date.now() + H, Date.now() - 61 * DAY, 'x', -5].forEach(orderDate => assert.throws(() => env.make({ orderDate }), /تاريخ الأوردر/));
  assert.strictEqual(q(), before);
  assert.strictEqual(env.sheet(ORD).rows().length, 0);
});

test('staff fix an open order date: logged by name, real time untouched', () => {
  const env = shop(), no = env.make(), reg = env.order(no).reg.getTime(), when = min(Date.now() - DAY);
  const back = env.g.editDates(STAFF, { no, date: when, staff: 'خلود' });
  assert.ok(Array.isArray(back) && back[0].lateReg);
  assert.strictEqual(env.order(no).date.getTime(), when);
  assert.strictEqual(env.order(no).reg.getTime(), reg);
  assert.strictEqual(env.sheet('بنود الأوردرات').rows().pop()[1].getTime(), when);
  assert.deepStrictEqual([env.last()[2], env.last()[3]], ['خلود', 'تعديل تاريخ']);
  env.g.editDates('444444', { no, date: when - H, staff: 'خلود' });
  assert.strictEqual(env.last()[2], 'اسراء');
  assert.ok(env.g.editDates(ADMIN, { no, date: when }).stats);
  assert.strictEqual(env.last()[2], 'الأدمن');
});

test('the page cannot send its own registration time', () => {
  const env = shop(), no = env.make({ reg: 1, dreg: 1, orderDate: min(Date.now() - DAY) });
  env.g.editDates(STAFF, { no, date: min(Date.now() - 2 * DAY), reg: 1, dreg: 1, staff: 'خلود' });
  near(env.order(no).reg, Date.now());
});

test('an old order with no real time keeps its first date as the real one', () => {
  const env = shop(), no = env.make(), first = env.order(no).date.getTime();
  const row = env.sheet(ORD).rows().findIndex(r => r[0] === no) + 2;
  env.sheet(ORD).getRange(row, 27).setValue('');
  assert.strictEqual(env.view(no).lateReg, false);
  env.g.editDates(ADMIN, { no, date: min(first - DAY) });
  assert.strictEqual(env.order(no).reg.getTime(), first);
  env.g.editDates(ADMIN, { no, date: min(first - 2 * DAY) });
  assert.strictEqual(env.order(no).reg.getTime(), first);
  assert.ok(env.view(no).lateReg);
});

test('delivery can be dated when it really happened', () => {
  const env = shop(), no = env.make({ orderDate: min(Date.now() - 3 * DAY) }), when = min(Date.now() - 2 * DAY);
  env.tg.length = 0;
  env.deliver(no, { deliveredAt: when, collected: 50, method: 'كاش' });
  const o = env.order(no);
  assert.strictEqual(o.delivered.getTime(), when);
  near(o.dreg, Date.now());
  assert.strictEqual(o.paid, 50);
  assert.ok(env.view(no).lateDreg);
  assert.ok(env.tg.some(x => JSON.stringify(x).includes('التسليم اتسجل متأخر')));
});

test('a wrong delivery date is refused before any money is recorded', () => {
  const env = shop(), no = env.make({ orderDate: min(Date.now() - DAY) });
  [Date.now() + H, Date.now() - 2 * DAY, 'x'].forEach(deliveredAt => assert.throws(() => env.deliver(no, { deliveredAt, collected: 50, method: 'كاش' }), /التسليم/));
  assert.strictEqual(env.sheet('المدفوعات').rows().length, 0);
  assert.strictEqual(env.order(no).status, 'جديد');
});

test('after delivery only admin or the team page can fix the dates', () => {
  const env = shop(), no = env.make();
  env.deliver(no);
  near(env.order(no).delivered, Date.now());
  assert.strictEqual(env.view(no).lateDreg, false);
  const date = min(Date.now() - 2 * DAY), delivered = min(Date.now() - DAY);
  assert.throws(() => env.g.editDates(STAFF, { no, date, staff: 'خلود' }), /الأدمن/);
  env.g.editDates('333333', { no, date, delivered });
  const o = env.order(no);
  assert.deepStrictEqual([o.date.getTime(), o.delivered.getTime()], [date, delivered]);
  near(o.dreg, Date.now());
  assert.strictEqual(env.last()[2], 'خالد');
  assert.throws(() => env.g.editDates(ADMIN, { no, delivered: date - H }), /التسليم/);
  assert.throws(() => env.g.editDates(ADMIN, { no, date: delivered + H }), /التسليم/);
});

test('admin marking delivered stamps the real time too', () => {
  const env = shop(), no = env.make();
  env.g.setOrderStatus(ADMIN, no, 'اتسلم');
  near(env.order(no).dreg, Date.now());
});

test('nothing to change, not delivered yet, cancelled, missing: clear errors', () => {
  const env = shop(), no = env.make();
  assert.throws(() => env.g.editDates(ADMIN, { no }), /مفيش تغيير/);
  assert.throws(() => env.g.editDates(ADMIN, { no, date: min(env.order(no).date.getTime()) }), /مفيش تغيير/);
  assert.throws(() => env.g.editDates(ADMIN, { no, delivered: Date.now() - 1000 }), /لسه ما اتسلمش/);
  assert.throws(() => env.g.editDates(ADMIN, { no, date: Date.now() + DAY }), /تاريخ الأوردر/);
  assert.throws(() => env.g.editDates(ADMIN, { no: 999, date: Date.now() }), /مش موجود/);
  assert.throws(() => env.g.editDates('0000', { no, date: Date.now() }), /BAD_PIN/);
  env.g.setOrderStatus(ADMIN, no, 'اتلغى', 'أوردر مكرر', '');
  assert.throws(() => env.g.editDates(ADMIN, { no, date: min(Date.now() - DAY) }), /اتلغى/);
});

test('moving the date moves the sale to its own day', () => {
  const env = shop(), no = env.make();
  assert.strictEqual(env.g.adminData(ADMIN).summary.today.value, 200);
  env.g.editDates(ADMIN, { no, date: min(Date.now() - DAY) });
  const s = env.g.adminData(ADMIN).summary;
  assert.deepStrictEqual([s.today.value, s.yesterday.value], [0, 200]);
});

// خانة التاريخ في الأوردر الجديد، بصفحة وساعة وهميتين
function dateField() {
  const fs = require('fs'), path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'Order.html'), 'utf8');
  const a = html.indexOf('let oDateSet = false;'), b = html.indexOf('setInterval(() => tickDate()');
  const helper = html.split('\n').find(l => l.startsWith('function dtLocal('));
  assert.ok(a > 0 && b > a && helper);
  const el = () => ({ value: '', innerHTML: '', on: {}, classList: { remove() {} }, addEventListener(k, f) { this.on[k] = f; } });
  const els = { odate: el(), odmsg: el() }, clock = { now: new Date(2027, 0, 1, 19, 30).getTime() };
  const D = class extends Date { constructor(...x) { super(...(x.length ? x : [clock.now])); } static now() { return clock.now; } };
  const doc = { activeElement: null, hidden: false, addEventListener() {} };
  const api = new Function('$', 'document', 'Date', 'setTimeout', helper + '\n' + html.slice(a, b) + '\nreturn { tickDate, set: () => oDateSet };')(id => els[id], doc, D, f => f());
  api.tickDate();
  return Object.assign(api, { f: els.odate, msg: els.odmsg, clock, doc, type(v) { els.odate.value = v; els.odate.on.input(); } });
}

test('the new order form fills today by itself and follows the clock until someone changes it', () => {
  const p = dateField();
  assert.strictEqual(p.f.value, '2027-01-01T19:30');
  p.clock.now += 5 * 60000; p.tickDate();
  assert.strictEqual(p.f.value, '2027-01-01T19:35');
  assert.strictEqual(p.set(), false);
  p.type('2026-12-30T14:00');
  p.clock.now += 60000; p.tickDate();
  assert.strictEqual(p.f.value, '2026-12-30T14:00');
  assert.strictEqual(p.set(), true);
  assert.match(p.msg.innerHTML, /اتسجل متأخر/);
  p.type('2027-01-01T10:00');
  assert.ok(p.set() && !/اتسجل متأخر/.test(p.msg.innerHTML));
});

test('opening the date field without a change, or clearing it, keeps today', () => {
  const p = dateField();
  p.doc.activeElement = p.f; p.clock.now += 3 * 60000; p.tickDate();
  assert.strictEqual(p.f.value, '2027-01-01T19:30'); // مفتوحة: ما تتغيرش تحت إيده
  p.doc.activeElement = null; p.f.on.blur();
  assert.strictEqual(p.set(), false);
  assert.strictEqual(p.f.value, '2027-01-01T19:33');
  p.type(''); p.f.on.blur();
  assert.strictEqual(p.f.value, '2027-01-01T19:33');
  p.type('2026-12-30T14:00');
  p.doc.activeElement = p.f; // لسه واقف في الخانة
  p.msg.on.click({ target: { id: 'onow' }, preventDefault() {} });
  assert.ok(!p.set() && p.f.value === '2027-01-01T19:33');
});
