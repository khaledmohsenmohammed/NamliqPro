const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF, ADMIN } = require('./gas');

const EXPS = 'المصروفات الثابتة', MOVES = 'دفعات المصروفات', ITEMS = 'بنود الأوردرات';
const now = new Date();
const monthOf = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).format(d).slice(0, 7);
const shift = (m, k) => { const [y, n] = m.split('-').map(Number); const t = y * 12 + n - 1 + k; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); };
const M = monthOf(now), PREV = shift(M, -1), NEXT = shift(M, 1);
const plain = x => JSON.parse(JSON.stringify(x));
const find = (x, name) => x.items.find(i => i.name === name);
const typeRow = (x, t) => x.result.types.find(r => r.type === t);

// صنف بـ 100 ج وتكلفته 60 (منهم 5 مرتبات و2 كهربا)، وكمية كبيرة
function shop(lines) {
  const env = seed(load(), { products: [
    ['P001', 'كوسة', 'أكياس الخضار', 'كيس', '', 30, 100, 900, 3, true, now],
    ['P002', 'ملوخية', 'أكياس الخضار', 'كيس', '', 30, 50, 900, 3, true, now]
  ] });
  env.g.saveCosting(ADMIN, { code: 'P001', margin: 30, price: 100, lines: lines || [
    { type: 'مصروف', name: 'خضار', amount: 53 }, { type: 'مصروف', name: 'عمالة', amount: 5, fixed: 'مرتبات' }, { type: 'مصروف', name: 'نور', amount: 2, fixed: 'كهربا' }] });
  env.tg.length = 0;
  return env;
}
function sell(env, qty, o) {
  o = o || {};
  const no = env.g.submitOrder({ pin: STAFF, staff: 'خلود', phone: '01012345678', area: 'سيجر', items: [{ code: o.code || 'P001', qty, price: o.price || 100 }], discount: o.discount }).orderNo;
  if (!o.open) env.g.setOrderStatus(ADMIN, no, 'اتسلم');
  return no;
}
function bills(env) {
  env.g.saveExpense(ADMIN, M, { name: 'إيجار المحل', type: 'إيجار', amount: 5000 });
  env.g.saveExpense(ADMIN, M, { name: 'موظف 1', type: 'مرتبات', amount: 4000 });
  env.g.saveExpense(ADMIN, M, { name: 'موظف 2', type: 'مرتبات', amount: 4000 });
  return env.g.saveExpense(ADMIN, M, { name: 'الكهربا', type: 'كهربا', varies: true });
}

/* ---------------- البنود والدفعات ---------------- */

test('a fixed item repeats every month from its first month on', () => {
  const env = shop();
  bills(env);
  const a = env.g.getExpenses(ADMIN, M), b = env.g.getExpenses(ADMIN, NEXT), c = env.g.getExpenses(ADMIN, PREV);
  assert.strictEqual(a.items.length, 4);
  assert.strictEqual(find(b, 'موظف 1').due, 4000);
  assert.strictEqual(c.items.length, 0);
  assert.deepStrictEqual(plain(a.totals), { due: 13000, paid: 0, left: 13000 });
});

test('several payments (advances) reduce what is left, per month', () => {
  const env = shop();
  const code = find(bills(env), 'موظف 1').code;
  env.g.payExpense(ADMIN, M, { code, amount: 500, method: 'كاش', note: 'سلفة' });
  const x = env.g.payExpense(ADMIN, M, { code, amount: 1500, method: 'InstaPay' });
  const it = find(x, 'موظف 1');
  assert.deepStrictEqual([it.due, it.paid, it.left], [4000, 2000, 2000]);
  assert.strictEqual(it.pays.length, 2);
  assert.strictEqual(it.pays[0].note, 'سلفة');
  assert.strictEqual(find(env.g.getExpenses(ADMIN, NEXT), 'موظف 1').left, 4000);
});

test('overpaying, bad amounts, bad months and unknown methods are refused', () => {
  const env = shop();
  const code = find(bills(env), 'موظف 1').code;
  const pay = d => () => env.g.payExpense(ADMIN, M, Object.assign({ code, amount: 10, method: 'كاش' }, d));
  assert.throws(pay({ amount: 4001 }), /الباقي/);
  ['', 0, -5, 'abc', Infinity].forEach(a => assert.throws(pay({ amount: a }), /المبلغ/));
  assert.throws(pay({ method: 'شيك' }), /طريقة/);
  assert.throws(pay({ code: 'X99' }), /مش موجود/);
  assert.throws(pay({ date: '2027-02-31' }), /التاريخ/);
  ['2027-13', '', 'x', null].forEach(m => assert.throws(() => env.g.getExpenses(ADMIN, m), /الشهر/));
  assert.strictEqual(find(env.g.getExpenses(ADMIN, M), 'موظف 1').paid, 0);
});

test('a cancelled payment stops counting but stays in the sheet', () => {
  const env = shop();
  const code = find(bills(env), 'موظف 1').code;
  const id = find(env.g.payExpense(ADMIN, M, { code, amount: 500, method: 'كاش' }), 'موظف 1').pays[0].id;
  const x = env.g.cancelExpenseMove(ADMIN, M, id);
  assert.strictEqual(find(x, 'موظف 1').paid, 0);
  assert.strictEqual(env.sheet(MOVES).rows().length, 1);
  assert.match(env.sheet(MOVES).rows()[0][10], /اتلغت/);
  assert.throws(() => env.g.cancelExpenseMove(ADMIN, M, id), /مش موجودة/);
});

test('electricity waits for its bill, and a corrected bill replaces the old one', () => {
  const env = shop();
  let x = bills(env);
  const code = find(x, 'الكهربا').code;
  assert.strictEqual(find(x, 'الكهربا').missing, true);
  assert.throws(() => env.g.payExpense(ADMIN, M, { code, amount: 10, method: 'كاش' }), /الفاتورة/);
  env.g.setExpenseBill(ADMIN, M, { code, amount: 900 });
  x = env.g.setExpenseBill(ADMIN, M, { code, amount: 870, method: 'كاش', paid: true });
  assert.deepStrictEqual([find(x, 'الكهربا').due, find(x, 'الكهربا').paid, find(x, 'الكهربا').missing], [870, 870, false]);
  assert.throws(() => env.g.setExpenseBill(ADMIN, M, { code, amount: 500 }), /اتدفع/);
  assert.strictEqual(find(env.g.getExpenses(ADMIN, NEXT), 'الكهربا').missing, true);
  assert.throws(() => env.g.setExpenseBill(ADMIN, M, { code: find(x, 'موظف 1').code, amount: 5 }), /مبلغه ثابت/);
});

test('a raise starts this month and leaves older months alone', () => {
  const env = shop();
  const code = find(env.g.saveExpense(ADMIN, PREV, { name: 'موظف 1', type: 'مرتبات', amount: 4000 }), 'موظف 1').code;
  env.g.saveExpense(ADMIN, M, { code, name: 'موظف واحد', amount: 4500 });
  env.g.saveExpense(ADMIN, M, { code, name: 'موظف واحد', amount: 4600 });
  assert.strictEqual(env.g.getExpenses(ADMIN, PREV).items[0].due, 4000);
  assert.strictEqual(env.g.getExpenses(ADMIN, M).items[0].due, 4600);
  assert.strictEqual(env.g.getExpenses(ADMIN, NEXT).items.length, 1);
  assert.strictEqual(env.g.getExpenses(ADMIN, PREV).items[0].last, '');
  assert.strictEqual(env.sheet(EXPS).rows().length, 2);
});

test('an amount cannot drop below what was already paid this month', () => {
  const env = shop();
  const code = find(bills(env), 'موظف 1').code;
  env.g.payExpense(ADMIN, M, { code, amount: 3000, method: 'كاش' });
  assert.throws(() => env.g.saveExpense(ADMIN, M, { code, name: 'موظف 1', amount: 2000 }), /اتدفع/);
  assert.strictEqual(find(env.g.getExpenses(ADMIN, M), 'موظف 1').due, 4000);
});

test('stopping an employee keeps the history', () => {
  const env = shop();
  const code = find(env.g.saveExpense(ADMIN, PREV, { name: 'موظف 1', type: 'مرتبات', amount: 4000 }), 'موظف 1').code;
  env.g.payExpense(ADMIN, M, { code, amount: 100, method: 'كاش' });
  assert.throws(() => env.g.stopExpense(ADMIN, M, code, PREV), /دفعات/);
  env.g.stopExpense(ADMIN, M, code, M);
  assert.strictEqual(env.g.getExpenses(ADMIN, M).items[0].last, M);
  assert.strictEqual(env.g.getExpenses(ADMIN, NEXT).items.length, 0);
  assert.throws(() => env.g.stopExpense(ADMIN, M, code, '2020-01'), /الشهر/);
  // نفس الاسم يرجع تاني بعد الإيقاف
  env.g.saveExpense(ADMIN, NEXT, { name: 'موظف 1', type: 'مرتبات', amount: 5000 });
  assert.strictEqual(env.g.getExpenses(ADMIN, NEXT).items[0].due, 5000);
});

test('an item added by mistake this month can be removed', () => {
  const env = shop();
  const code = find(bills(env), 'موظف 2').code;
  const x = env.g.stopExpense(ADMIN, M, code, PREV);
  assert.strictEqual(find(x, 'موظف 2'), undefined);
  assert.strictEqual(find(env.g.getExpenses(ADMIN, NEXT), 'موظف 2'), undefined);
});

test('bad items are refused', () => {
  const env = shop();
  bills(env);
  const add = d => () => env.g.saveExpense(ADMIN, M, Object.assign({ name: 'نت', type: 'أخرى', amount: 300 }, d));
  assert.throws(add({ name: ' ' }), /الاسم/);
  assert.throws(add({ type: 'حاجة' }), /النوع/);
  ['', 0, -1, 'x'].forEach(a => assert.throws(add({ amount: a }), /المبلغ/));
  assert.throws(add({ name: 'موظف 1', type: 'مرتبات' }), /نفس الاسم/);
});

test('months that Sheets turned into dates still read correctly', () => {
  const env = shop();
  bills(env);
  const s = env.sheet(EXPS), [y, m] = M.split('-').map(Number);
  s.rows().forEach((r, i) => s.put(i + 2, 5, new Date(y, m - 1, 1, 12)));
  assert.strictEqual(env.g.getExpenses(ADMIN, M).items.length, 4);
  assert.strictEqual(env.g.getExpenses(ADMIN, PREV).items.length, 0);
});

/* ---------------- الخصوصية ---------------- */

test('salaries are admin only and never reach Telegram or other pages', () => {
  const env = shop();
  const x = bills(env), code = find(x, 'موظف 1').code;
  env.g.payExpense(ADMIN, M, { code, amount: 500, method: 'كاش' });
  env.g.setExpenseBill(ADMIN, M, { code: find(x, 'الكهربا').code, amount: 870 });
  env.g.saveExpense(ADMIN, M, { code, name: 'موظف 1', amount: 4100 });
  env.g.stopExpense(ADMIN, M, code, M);
  assert.strictEqual(env.tg.length, 0);
  assert.ok(!JSON.stringify(env.g.getOrderData(STAFF)).includes('موظف'));
  ['getExpenses', 'saveExpense', 'stopExpense', 'payExpense', 'setExpenseBill', 'cancelExpenseMove'].forEach(f => assert.throws(() => shop().g[f](STAFF, M, {}), /BAD_PIN/));
});

/* ---------------- الجدول ونتيجة الشهر ---------------- */

test('the agreed example: 400 sold, collected 2,800 of 13,870, profit 4,430', () => {
  const env = shop();
  const x = bills(env);
  env.g.setExpenseBill(ADMIN, M, { code: find(x, 'الكهربا').code, amount: 870 });
  sell(env, 400);
  let r = env.g.getExpenses(ADMIN, M).result;
  assert.strictEqual(r.net, 16000 - 11070);
  env.sheet('الحركات').appendRow([now, 'P001', 'كوسة', 'هالك', -10, 57, 0, '', '', '', '']); // 10 × (57 − 7) = 500
  const e = env.g.getExpenses(ADMIN, M);
  r = e.result;
  assert.deepStrictEqual(plain(typeRow(e, 'مرتبات')), { type: 'مرتبات', collected: 2000, actual: 8000, left: 6000, missing: false });
  assert.deepStrictEqual(plain(typeRow(e, 'كهربا')), { type: 'كهربا', collected: 800, actual: 870, left: 70, missing: false });
  assert.deepStrictEqual(plain(typeRow(e, 'إيجار')), { type: 'إيجار', collected: 0, actual: 5000, left: 5000, missing: false });
  assert.deepStrictEqual([r.sales, r.units, r.itemsProfit, r.waste, r.uncovered, r.net, r.complete], [40000, 400, 16000, 500, 11070, 4430, true]);
});

test('only delivered orders count; open and cancelled ones do not', () => {
  const env = shop();
  sell(env, 2);
  sell(env, 3, { open: true });
  const no = sell(env, 4, { open: true });
  env.g.setOrderStatus(ADMIN, no, 'اتلغى', 'أوردر مكرر');
  const r = env.g.getExpenses(ADMIN, M).result;
  assert.deepStrictEqual([r.orders, r.units, r.sales, r.openOrders], [1, 2, 200, 1]);
  assert.strictEqual(env.g.getExpenses(ADMIN, PREV).result.orders, 0);
});

test('items without a cost stay out of the profit, then join when the cost is added', () => {
  const env = shop();
  sell(env, 10);
  sell(env, 4, { code: 'P002', price: 50 });
  let r = env.g.getExpenses(ADMIN, M).result;
  assert.deepStrictEqual([r.itemsProfit, r.uncosted, r.complete], [400, 200, false]);
  assert.deepStrictEqual(plain(r.uncostedNames), ['ملوخية']);
  env.g.saveCosting(ADMIN, { code: 'P002', margin: 30, price: 50, lines: [{ type: 'مصروف', name: 'خضار', amount: 30 }, { type: 'مصروف', name: 'عمالة', amount: 5, fixed: 'مرتبات' }] });
  const x = env.g.getExpenses(ADMIN, M);
  assert.deepStrictEqual([x.result.itemsProfit, x.result.uncosted, x.result.complete], [460, 0, true]);
  assert.strictEqual(typeRow(x, 'مرتبات').collected, 70);
});

test('a later cost change does not rewrite what was already sold', () => {
  const env = shop();
  sell(env, 10);
  env.g.saveCosting(ADMIN, { code: 'P001', margin: 30, price: 100, lines: [{ type: 'مصروف', name: 'خضار', amount: 80 }, { type: 'مصروف', name: 'عمالة', amount: 9, fixed: 'مرتبات' }] });
  const x = env.g.getExpenses(ADMIN, M);
  assert.strictEqual(x.result.itemsProfit, 400);
  assert.strictEqual(typeRow(x, 'مرتبات').collected, 50);
});

test('editing an order keeps the old cost for its items and stores it for new ones', () => {
  const env = shop();
  const no = sell(env, 10, { open: true });
  env.g.saveCosting(ADMIN, { code: 'P001', margin: 30, price: 100, lines: [{ type: 'مصروف', name: 'خضار', amount: 80 }] });
  env.g.saveCosting(ADMIN, { code: 'P002', margin: 30, price: 50, lines: [{ type: 'مصروف', name: 'خضار', amount: 20 }, { type: 'مصروف', name: 'نور', amount: 1.5, fixed: 'كهربا' }] });
  env.g.editOrder(ADMIN, { no, items: [{ code: 'P001', qty: 12 }, { code: 'P002', qty: 2 }] });
  const rows = env.sheet(ITEMS).rows();
  assert.deepStrictEqual(rows.map(r => [r[2], r[4], r[7], r[8]]), [['P001', 12, 60, 'مرتبات:5، كهربا:2'], ['P002', 2, 21.5, 'كهربا:1.5']]);
});

test('old orders with no saved cost use the current one', () => {
  const env = shop();
  sell(env, 10);
  env.sheet(ITEMS).getRange(2, 8, 1, 2).setValues([['', '']]);
  const x = env.g.getExpenses(ADMIN, M);
  assert.strictEqual(x.result.itemsProfit, 400);
  assert.strictEqual(typeRow(x, 'مرتبات').collected, 50);
});

test('discounts lower sales and profit, delivery fees do not count', () => {
  const env = shop();
  env.sheet('المناطق').getRange(2, 2).setValue(25);
  sell(env, 10, { discount: 10 });
  const r = env.g.getExpenses(ADMIN, M).result;
  assert.deepStrictEqual([r.sales, r.itemsProfit], [900, 300]);
});

test('money collected for an expense that is not recorded is not shown as extra profit', () => {
  const env = shop();
  sell(env, 10);
  let r = env.g.getExpenses(ADMIN, M).result;
  assert.deepStrictEqual([r.uncovered, r.net], [0, 400]);
  // فاتورة ناقصة: برضه من غير زيادة، والنتيجة مش كاملة
  const x = env.g.saveExpense(ADMIN, M, { name: 'الكهربا', type: 'كهربا', varies: true });
  assert.deepStrictEqual([x.result.net, x.result.complete], [400, false]);
  // الفاتورة جت أقل من اللي اتجمع (20): الزيادة بترجع للمكسب
  const y = env.g.setExpenseBill(ADMIN, M, { code: find(x, 'الكهربا').code, amount: 15 });
  assert.deepStrictEqual([typeRow(y, 'كهربا').left, y.result.net, y.result.complete], [-5, 405, true]);
});

test('an empty shop shows the month as a loss of its expenses', () => {
  const env = shop();
  const x = env.g.saveExpense(ADMIN, M, { name: 'إيجار المحل', type: 'إيجار', amount: 5000 });
  assert.deepStrictEqual([x.result.net, x.result.units], [-5000, 0]);
});

/* ---------------- نوع المصروف في حسبة الصنف ---------------- */

test('costing keeps the expense type, and a wrong one is refused', () => {
  const env = shop();
  assert.deepStrictEqual(plain(env.g.readCosting_().P001.map(l => l.fixed)), ['', 'مرتبات', 'كهربا']);
  assert.throws(() => env.g.saveCosting(ADMIN, { code: 'P001', margin: 30, price: 100, lines: [{ type: 'مصروف', name: 'عمالة', amount: 5, fixed: 'غلط' }] }), /نوع المصروف/);
});

test('the expense type survives a material price change', () => {
  const env = shop();
  env.g.saveMaterial(ADMIN, { name: 'جزر', type: 'خامة', unit: 'كيلو', qty: 10, price: 20 });
  const m = env.g.readMaterials_()[0];
  env.g.saveCosting(ADMIN, { code: 'P001', margin: 30, price: 100, lines: [{ type: 'خامة', mat: m.code, qty: 1 }, { type: 'مصروف', name: 'عمالة', amount: 5, fixed: 'مرتبات' }] });
  env.g.saveMaterial(ADMIN, { code: m.code, name: 'جزر', type: 'خامة', unit: 'كيلو', qty: 10, price: 30 });
  assert.strictEqual(env.g.readCosting_().P001[1].fixed, 'مرتبات');
  assert.strictEqual(env.product('P001').cost, 35);
});

test('live sheets with only the old columns keep working', () => {
  const env = seed(load({ maxCols: { [ITEMS]: 7, 'التكاليف': 8 } }));
  env.ss.insertSheet('التكاليف').appendRow(['كود الصنف', 'الصنف', 'النوع', 'كود الخامة', 'الاسم', 'الكمية', 'الوحدة', 'التكلفة']);
  env.g.saveCosting(ADMIN, { code: 'P001', margin: 30, price: 100, lines: [{ type: 'مصروف', name: 'عمالة', amount: 5, fixed: 'مرتبات' }] });
  sell(env, 2);
  const x = env.g.getExpenses(ADMIN, M);
  assert.strictEqual(typeRow(x, 'مرتبات').collected, 10);
  // شيت قديم اتقرا قبل أي حفظ
  const old = seed(load({ maxCols: { [ITEMS]: 7 } }));
  assert.strictEqual(old.g.getExpenses(ADMIN, M).result.orders, 0);
});
