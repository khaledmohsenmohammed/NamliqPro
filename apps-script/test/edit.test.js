const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF, ADMIN } = require('./gas');

const LOG = 'سجل التعديلات';
const newOrder = (env, items, extra) => env.g.submitOrder(Object.assign({ pin: STAFF, staff: 'اسراء', phone: '01012345678', area: 'سيجر', items }, extra || {}));
const cell = (env, no, col) => { const o = env.order(no); return env.sheet('الأوردرات').getRange(o.row, col).getValue(); };
const moves = (env, type) => env.sheet('الحركات').rows().filter(r => r[3] === type);
const items = (env, no) => env.sheet('بنود الأوردرات').rows().filter(r => r[0] === no).map(r => [r[2], r[4], r[5]]);

test('new order with an allowed discount: totals, columns and Telegram lines', () => {
  const env = seed(load());
  const r = newOrder(env, [{ code: 'P001', qty: 3, price: 100 }], { discount: 10 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.total, 270);
  const o = env.order(1001);
  assert.strictEqual(o.sub, 300);
  assert.strictEqual(o.total, 270);
  assert.strictEqual(o.discountPct, 10);
  assert.strictEqual(o.discount, 30);
  assert.strictEqual(o.balance, 270);
  assert.strictEqual(o.tgMsg, 501);
  const t = env.sent()[0];
  assert.match(t, /🧾 قيمة الأصناف: 300 ج\n🏷️ خصم 10%: −30 ج\n💰 الإجمالي: 270 ج/);
});

test('new order without discount keeps the old message shape', () => {
  const env = seed(load());
  newOrder(env, [{ code: 'P001', qty: 2, price: 100 }]);
  const t = env.sent()[0];
  assert.ok(!t.includes('خصم'));
  assert.match(t, /• كوسة × 2\n\n💰 الإجمالي: 200 ج/);
});

test('new order with a discount over the profit floor is refused and nothing is recorded', () => {
  const env = seed(load());
  assert.throws(() => newOrder(env, [{ code: 'P001', qty: 3, price: 100 }], { discount: 25 }), /أقصى خصم مسموح للأوردر ده 22.1%/);
  assert.strictEqual(env.product('P001').qty, 10);
  assert.strictEqual(env.g.readOrders_().length, 0);
});

test('deposit is checked against the total after discount', () => {
  const env = seed(load());
  assert.throws(() => newOrder(env, [{ code: 'P001', qty: 3, price: 100 }], { discount: 10, pay: { type: 'deposit', method: 'InstaPay', amount: 280 } }), /270/);
});

test('edit: change qty, add item, keep discount; stock, moves, items, columns, log and Telegram', () => {
  const env = seed(load());
  newOrder(env, [{ code: 'P001', qty: 3, price: 100 }], { discount: 10 });
  env.g.updatePrices(ADMIN, [{ code: 'P001', price: 120 }]); // القديم يفضل 100
  env.tg.length = 0;
  env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P001', qty: 2 }, { code: 'P003', qty: 1 }], discount: 10 });
  assert.strictEqual(env.product('P001').qty, 8);
  assert.strictEqual(env.product('P003').qty, 4);
  const mv = moves(env, 'تعديل أوردر').map(r => [r[1], r[4]]);
  assert.deepStrictEqual(mv, [['P001', 1], ['P003', -1]]);
  assert.deepStrictEqual(items(env, 1001), [['P001', 2, 100], ['P003', 1, 200]]);
  const o = env.order(1001);
  assert.strictEqual(o.sub, 400);
  assert.strictEqual(o.discount, 40);
  assert.strictEqual(o.total, 360);
  assert.strictEqual(o.balance, 360);
  assert.strictEqual(o.items, 'كوسة × 2، بامية × 1');
  const lg = env.sheet(LOG).rows().pop();
  assert.deepStrictEqual([lg[1], lg[2], lg[3], lg[5], lg[6]], [1001, 'خلود', 'تعديل أصناف', 270, 360]);
  const t = env.sent().pop();
  assert.strictEqual(t, ['✏️ أوردر #1001 اتعدّل · سيجر', '✍️ عدّلته: خلود', '• كوسة: 3 ← 2', '• ➕ بامية × 1',
    '💰 الإجمالي كان: 270 ج', '🏷️ خصم 10%: −40 ج', '💰 الإجمالي بقى: 360 ج', '💵 يتحصّل 360 ج'].join('\n'));
});

test('edit: Telegram updates the original message and replies to it', () => {
  const env = seed(load());
  newOrder(env, [{ code: 'P001', qty: 3, price: 100 }]);
  env.tg.length = 0;
  env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P001', qty: 3 }], discount: 10 });
  const ed = env.tg.find(x => x.method === 'editMessageText');
  assert.ok(ed, 'editMessageText sent');
  assert.strictEqual(ed.body.message_id, 501);
  assert.match(ed.body.text, /🏷️ خصم 10%: −30 ج\n💰 الإجمالي: 270 ج/);
  assert.match(ed.body.text, /✏️ اتعدّل .* · خلود/);
  const rep = env.tg.find(x => x.method === 'sendMessage');
  assert.strictEqual(rep.body.reply_to_message_id, 501);
  assert.match(rep.body.text, /💰 الإجمالي كان: 300 ج\n🏷️ خصم 10%: −30 ج\n💰 الإجمالي بقى: 270 ج/);
  assert.strictEqual(env.sheet(LOG).rows().pop()[3], 'خصم');
});

test('edit: discount change and removal wording', () => {
  const env = seed(load());
  newOrder(env, [{ code: 'P001', qty: 3, price: 100 }], { discount: 5 });
  env.g.editOrder(ADMIN, { no: 1001, items: [{ code: 'P001', qty: 3 }], discount: 10 });
  assert.match(env.sent().pop(), /🏷️ الخصم اتغير من 5% لـ 10%: −30 ج/);
  env.g.editOrder(ADMIN, { no: 1001, items: [{ code: 'P001', qty: 3 }], discount: 0 });
  const t = env.sent().pop();
  assert.match(t, /🏷️ الخصم اتشال \(كان 10%\)/);
  assert.match(t, /✍️ عدّلته: الأدمن/);
  assert.strictEqual(env.order(1001).total, 300);
});

test('edit: removing an item returns it to stock and shows ➖', () => {
  const env = seed(load());
  newOrder(env, [{ code: 'P001', qty: 1, price: 100 }, { code: 'P003', qty: 2, price: 200 }]);
  env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P001', qty: 1 }] });
  assert.strictEqual(env.product('P003').qty, 5);
  assert.match(env.sent().pop(), /• ➖ بامية/);
  assert.deepStrictEqual(items(env, 1001), [['P001', 1, 100]]);
});

test('edit refused: delivered or cancelled order, no change, empty order', () => {
  const env = seed(load());
  newOrder(env, [{ code: 'P001', qty: 1, price: 100 }]);
  newOrder(env, [{ code: 'P001', qty: 1, price: 100 }]);
  env.g.setOrderStatus(ADMIN, 1001, 'اتسلم');
  env.g.setOrderStatus(ADMIN, 1002, 'اتلغى', 'العميلة لغت', '');
  assert.throws(() => env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P001', qty: 2 }] }), /اتسلم/);
  assert.throws(() => env.g.editOrder(STAFF, { no: 1002, staff: 'خلود', items: [{ code: 'P001', qty: 2 }] }), /اتلغى/);
  newOrder(env, [{ code: 'P001', qty: 1, price: 100 }]);
  assert.throws(() => env.g.editOrder(STAFF, { no: 1003, staff: 'خلود', items: [{ code: 'P001', qty: 1 }] }), /مفيش تغيير/);
  assert.throws(() => env.g.editOrder(STAFF, { no: 1003, staff: 'خلود', items: [] }), /صنف واحد على الأقل/);
});

test('edit refused: more than stock (stock + what the order already holds)', () => {
  const env = seed(load());
  newOrder(env, [{ code: 'P003', qty: 2, price: 200 }]); // رصيد 3
  assert.throws(() => env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P003', qty: 6 }] }), /بامية.*المتاح 5/);
  env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P003', qty: 5 }] });
  assert.strictEqual(env.product('P003').qty, 0);
});

test('edit refused: kept discount breaks the floor after items change', () => {
  const env = seed(load([]));
  newOrder(env, [{ code: 'P003', qty: 1, price: 200 }, { code: 'P001', qty: 3, price: 100 }], { discount: 10 });
  // بامية ربحها 25%، كوسة 30%. لو فضلت كوسة بس والخصم 10% يبقى تمام؛ نزود بامية × 4 بخصم 20% يترفض
  assert.throws(() => env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P003', qty: 4 }], discount: 20 }), /أقصى خصم مسموح/);
  assert.strictEqual(env.product('P003').qty, 4);
});

test('edit: paid order that gets cheaper shows money to give back, delivery collects nothing', () => {
  const env = seed(load());
  newOrder(env, [{ code: 'P001', qty: 3, price: 100 }], { pay: { type: 'full', method: 'InstaPay' } });
  env.g.editOrder(STAFF, { no: 1001, staff: 'خلود', items: [{ code: 'P001', qty: 2 }] });
  const o = env.order(1001);
  assert.strictEqual(o.balance, -100);
  assert.strictEqual(o.payStatus, 'مدفوع');
  assert.match(env.sent().pop(), /💸 لازم يترجع للعميلة 100 ج/);
  env.g.staffUpdateOrder(STAFF, { no: 1001, action: 'delivered', staff: 'خلود', collected: 0 });
  assert.strictEqual(env.order(1001).status, 'اتسلم');
});

test('edit: order from before this version (no extra columns, no message id) still works', () => {
  const env = seed(load({ maxCols: { 'الأوردرات': 21 } }));
  const s = env.sheet('الأوردرات');
  s.appendRow([999, new Date(), '', '0101', 'سيجر', '', 'كوسة × 1', 100, 0, 100, 'جديد', '', 'اسراء', '', '', '', '', 'كاش عند الاستلام', 0, 100, 'لسه']);
  env.sheet('بنود الأوردرات').appendRow([999, new Date(), 'P001', 'كوسة', 1, 100, 100]);
  env.g.editOrder(STAFF, { no: 999, staff: 'خلود', items: [{ code: 'P001', qty: 2 }] });
  assert.strictEqual(env.order(999).total, 200);
  assert.ok(!env.tg.some(x => x.method === 'editMessageText'));
  const m = env.tg.filter(x => x.method === 'sendMessage').pop();
  assert.ok(!m.body.reply_to_message_id);
});

test('getOrderForEdit gives items with original prices and products without cost', () => {
  const env = seed(load());
  newOrder(env, [{ code: 'P001', qty: 3, price: 100 }], { discount: 10 });
  env.g.updatePrices(ADMIN, [{ code: 'P001', price: 120 }]);
  const d = env.g.getOrderForEdit(STAFF, 1001);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(d.items)), [{ code: 'P001', name: 'كوسة', unit: 'كيس', qty: 3, price: 100 }]);
  assert.strictEqual(d.discountPct, 10);
  assert.strictEqual(d.total, 270);
  assert.ok(d.products.every(p => !('cost' in p)));
});
