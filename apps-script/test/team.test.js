const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF, ADMIN } = require('./gas');

const KH = '333333', ES = '444444', LOG = 'سجل التعديلات';
const ITEMS = [{ code: 'P001', qty: 2, price: 100 }];

function shop() {
  const env = seed(load());
  env.store.PIN_KHALED = KH; env.store.PIN_ESRAA = ES;
  env.make = (pin, staff) => env.g.submitOrder({ pin, staff, phone: '01012345678', area: 'سيجر', items: ITEMS }).orderNo;
  env.last = () => env.sheet(LOG).rows().pop();
  return env;
}

test('the personal PIN opens the page with the right name and both screens', () => {
  const env = shop();
  const k = env.g.teamLogin(KH), e = env.g.teamLogin(ES);
  assert.deepStrictEqual([k.name, e.name], ['خالد', 'اسراء']);
  assert.match(k.pages.order, /id="tabOpen"/);
  assert.match(k.pages.admin, /دخول الأدمن/);
});

test('nobody else gets in, and no page content comes back', () => {
  const env = shop();
  [STAFF, '', null, undefined, 'null', 'undefined', '0000'].forEach(p => {
    const one = shop();
    assert.throws(() => one.g.teamLogin(p), /BAD_PIN/, String(p));
  });
  for (let i = 0; i < 5; i++) assert.throws(() => env.g.teamLogin('999999'), /BAD_PIN/);
  assert.throws(() => env.g.teamLogin(KH), /LOCKED/);
});

test('the admin PIN opens the page with no other setup, and is logged as الأدمن', () => {
  const env = seed(load());
  const r = env.g.teamLogin(ADMIN);
  assert.strictEqual(r.name, 'الأدمن');
  assert.match(r.pages.order, /id="tabOpen"/);
  assert.ok(env.g.getOrderData(ADMIN).products.length);
  const no = env.g.submitOrder({ pin: ADMIN, staff: 'خلود', phone: '01012345678', area: 'سيجر', items: ITEMS }).orderNo;
  assert.strictEqual(env.order(no).by, 'الأدمن');
  assert.ok(Array.isArray(env.g.addExtra(ADMIN, { no, desc: 'تقطيع', price: 10, method: '', staff: 'الأدمن', page: 'order' })));
  assert.ok(env.g.addExtra(ADMIN, { no, desc: 'تقطيع', price: 10, method: '' }).stats);
});

test('the order page is no back door for guessing the admin PIN', () => {
  const env = seed(load());
  for (let i = 0; i < 5; i++) assert.throws(() => env.g.getOrderData('9' + i + '99'), /BAD_PIN/);
  env.cache.remove('fail_staff');
  // مقفول: الصح والغلط بيدوا نفس الرد
  assert.throws(() => env.g.getOrderData(ADMIN), /LOCKED/);
  assert.throws(() => env.g.getOrderData('9999'), /LOCKED/);
  assert.throws(() => env.g.teamLogin(ADMIN), /LOCKED/);
  assert.throws(() => env.g.adminData(ADMIN), /LOCKED/);
  // وخلود تفضل شغالة برقمها
  assert.ok(env.g.getOrderData(STAFF).products.length);
});

test('with no PIN set at all nothing opens', () => {
  const env = seed(load());
  env.store.ADMIN_PIN = '';
  ['', null, 'null', 'undefined'].forEach(p => assert.throws(() => env.g.teamLogin(p), /NO_PIN/));
  env.store.ADMIN_PIN = ADMIN;
  assert.throws(() => env.g.adminData(''), /BAD_PIN/);
  assert.throws(() => env.g.adminData('undefined'), /BAD_PIN/);
});

test('one PIN works for the order screen and the admin screen', () => {
  const env = shop();
  assert.ok(env.g.getOrderData(ES).products.length);
  assert.ok(Array.isArray(env.g.getOpenOrders(ES)));
  assert.ok(env.g.adminData(ES).stats);
  assert.ok(env.g.getExpenses(ES, '2027-01').result);
});

test('the staff PIN still cannot open admin', () => {
  const env = shop();
  assert.throws(() => env.g.adminData(STAFF), /BAD_PIN/);
  assert.throws(() => env.g.getExpenses(STAFF, '2027-01'), /BAD_PIN/);
});

test('the name comes from the PIN, not from what the page sends', () => {
  const env = shop();
  const no = env.make(ES, 'خلود');
  assert.strictEqual(env.order(no).by, 'اسراء');
  env.g.staffUpdateOrder(KH, { no, action: 'out', staff: 'خلود' });
  assert.strictEqual(env.last()[2], 'خالد');
  env.g.setOrderStatus(ES, no, 'اتسلم');
  assert.strictEqual(env.last()[2], 'اسراء');
  env.g.addPayment(KH, no, 50, 'كاش');
  assert.strictEqual(env.last()[2], 'خالد');
  assert.strictEqual(env.sheet('المدفوعات').rows().pop()[5], 'خالد');
});

test('the old pages keep their old names, even right after a personal PIN', () => {
  const env = shop();
  env.g.adminData(KH);
  const no = env.make(STAFF, 'خلود');
  assert.strictEqual(env.order(no).by, 'خلود');
  env.g.adminData(KH);
  env.g.setOrderStatus(ADMIN, no, 'بيتجهز');
  assert.strictEqual(env.last()[2], 'الأدمن');
});

test('each screen gets back the kind of data it draws', () => {
  const env = shop();
  const no = env.make(ES, 'اسراء');
  const fromOrder = env.g.addExtra(ES, { no, desc: 'تقطيع', price: 10, method: '', staff: 'اسراء', page: 'order' });
  assert.ok(Array.isArray(fromOrder));
  const fromAdmin = env.g.addExtra(ES, { no, desc: '', price: 20, method: '', ship: true });
  assert.ok(fromAdmin.stats);
  const ship = env.order(no).extras[1].id;
  assert.ok(Array.isArray(env.g.payCourier(ES, { no, id: ship, amount: 20, method: 'كاش', staff: 'اسراء', page: 'order' })));
  assert.ok(env.g.undoCourier(ES, { no, id: ship }).stats);
  assert.ok(Array.isArray(env.g.cancelExtra(ES, { no, id: ship, staff: 'اسراء', page: 'order' })));
  assert.ok(Array.isArray(env.g.editOrder(ES, { no, items: [{ code: 'P001', qty: 1 }], discount: 0, staff: 'اسراء', page: 'order' })));
  assert.ok(env.g.editOrder(ES, { no, items: [{ code: 'P001', qty: 2 }], discount: 0 }).stats);
});

test('saving a personal PIN: long enough, never repeated, and can be closed', () => {
  const env = shop();
  const save = (k, v) => env.g.saveTeamPin_(k, v);
  env.store.STAFF_PIN = '555555'; env.store.ADMIN_PIN = '666666';
  ['12345', 'abcdef', '12 34 56'].forEach(v => assert.throws(() => save('PIN_ESRAA', v), /6 أرقام/));
  ['555555', '666666', KH].forEach(v => assert.throws(() => save('PIN_ESRAA', v), /مختلف/));
  assert.strictEqual(env.store.PIN_ESRAA, ES);
  save('PIN_ESRAA', '');
  assert.strictEqual(env.store.PIN_ESRAA, ES);
  save('PIN_ESRAA', '777777');
  assert.strictEqual(env.g.teamLogin('777777').name, 'اسراء');
  assert.throws(() => env.g.teamLogin(ES), /BAD_PIN/);
  save('PIN_ESRAA', '0');
  assert.throws(() => env.g.teamLogin('777777'), /BAD_PIN/);
  assert.throws(() => env.g.teamLogin(''), /BAD_PIN/);
  assert.strictEqual(env.g.teamLogin(KH).name, 'خالد');
});

test('the old PIN screen refuses a PIN that belongs to a person', () => {
  const env = shop();
  assert.ok(env.g.pinTaken_(KH));
  assert.ok(!env.g.pinTaken_('888888'));
});
