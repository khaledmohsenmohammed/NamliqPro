const test = require('node:test');
const assert = require('node:assert');
const { load, seed, ADMIN } = require('./gas');

const MATS = 'الخامات', COSTING = 'التكاليف', PKM = 'حركات التغليف';
const mat = (env, name) => env.g.readMaterials_().find(m => m.name === name);

// جزر (10 كيلو × 20 + توصيل 30 = 23 للكيلو) + برطمان (100 × 5 + 100 توصيل = 6 للواحد، حد 30)
function base() {
  const env = seed(load());
  env.g.saveMaterial(ADMIN, { name: 'جزر', type: 'خامة', unit: 'كيلو', qty: 10, price: 20, delivery: 30, waste: 0 });
  env.g.saveMaterial(ADMIN, { name: 'برطمان', type: 'تغليف', unit: 'قطعة', qty: 100, price: 5, delivery: 100, min: 30 });
  env.tg.length = 0;
  return env;
}
// مخلل جزر على الصنف P001 (كوسة في الشيت الوهمي): 0.25 جزر + مصروف 6 + برطمان = 17.75
function pickle(env, extra) {
  const jz = mat(env, 'جزر').code, br = mat(env, 'برطمان').code;
  return env.g.saveCosting(ADMIN, Object.assign({
    code: 'P001', margin: 100, price: 40,
    lines: [{ type: 'خامة', mat: jz, qty: 0.25 }, { type: 'مصروف', name: 'توابل وخل', amount: 3 }, { type: 'مصروف', name: 'عمالة وكهربا', amount: 3 }, { type: 'تغليف', mat: br, qty: 1 }]
  }, extra || {}));
}

/* ---------------- الخامات ---------------- */

test('unit cost includes delivery and waste', () => {
  const { g } = load();
  assert.strictEqual(g.matUnitCost_(10, 20, 30, 0), 23);
  assert.strictEqual(g.matUnitCost_(10, 20, 30, 15), 27.06);
});

test('new raw material is stored in the materials sheet', () => {
  const env = base();
  const m = mat(env, 'جزر');
  assert.match(m.code, /^M\d{3}$/);
  assert.strictEqual(m.type, 'خامة');
  assert.strictEqual(m.ucost, 23);
  const row = env.sheet(MATS).rows().find(r => r[1] === 'جزر');
  assert.deepStrictEqual(row.slice(0, 9), [m.code, 'جزر', 'خامة', 'كيلو', 10, 20, 30, 0, 23]);
  const d = env.g.adminData(ADMIN);
  assert.ok(d.materials.some(x => x.name === 'جزر' && x.ucost === 23));
});

test('zero quantity, bad numbers or 100% waste are refused', () => {
  const env = base();
  assert.throws(() => env.g.saveMaterial(ADMIN, { name: 'بصل', type: 'خامة', unit: 'كيلو', qty: 0, price: 10 }), /الكمية/);
  assert.throws(() => env.g.saveMaterial(ADMIN, { name: 'بصل', type: 'خامة', unit: 'كيلو', qty: 5, price: -1 }), /السعر/);
  assert.throws(() => env.g.saveMaterial(ADMIN, { name: 'بصل', type: 'خامة', unit: 'كيلو', qty: 5, price: 10, waste: 100 }), /التلف/);
  assert.throws(() => env.g.saveMaterial(ADMIN, { name: 'بصل', type: 'حاجة', unit: 'كيلو', qty: 5, price: 10 }), /النوع/);
  assert.strictEqual(env.g.readMaterials_().length, 2);
});

test('duplicate material name is refused', () => {
  const env = base();
  assert.throws(() => env.g.saveMaterial(ADMIN, { name: 'جزر', type: 'خامة', unit: 'كيلو', qty: 1, price: 1 }), /نفس الاسم/);
});

test('new packaging starts with its first purchase as stock and a move', () => {
  const env = base();
  const b = mat(env, 'برطمان');
  assert.strictEqual(b.stock, 100);
  assert.strictEqual(b.min, 30);
  assert.strictEqual(b.ucost, 6);
  const mv = env.sheet(PKM).rows();
  assert.strictEqual(mv.length, 1);
  assert.deepStrictEqual(mv[0].slice(1, 7), [b.code, 'برطمان', 'شروة', 100, 6, 100]);
});

test('raw material ignores stock columns', () => {
  const env = base();
  assert.strictEqual(mat(env, 'جزر').stock, 0);
  assert.strictEqual(env.sheet(PKM).rows().filter(r => r[2] === 'جزر').length, 0);
});

/* ---------------- الحسبة ---------------- */

test('costing saves lines, cost, margin and price for an existing product', () => {
  const env = base();
  const d = pickle(env);
  const p = env.product('P001');
  assert.strictEqual(p.cost, 17.75);
  assert.strictEqual(p.margin, 100);
  assert.strictEqual(p.price, 40);
  const rows = env.sheet(COSTING).rows();
  assert.strictEqual(rows.length, 4);
  assert.deepStrictEqual(rows[0].slice(0, 8), ['P001', 'كوسة', 'خامة', mat(env, 'جزر').code, 'جزر', 0.25, 'كيلو', 5.75]);
  assert.deepStrictEqual(rows[1].slice(2, 8), ['مصروف', '', 'توابل وخل', '', '', 3]);
  assert.strictEqual(d.costing.P001.length, 4);
  assert.ok(env.sheet('سجل الأسعار').rows().some(r => r[1] === 'P001' && r[3] === 100 && r[4] === 40));
  assert.match(env.sent().join('\n'), /🧮 حسبة كوسة: تكلفة 17.75 ج · ربح 100% · بيع 40 ج \(كان 100\)/);
});

test('saving the costing again replaces the old lines', () => {
  const env = base();
  pickle(env);
  pickle(env, { lines: [{ type: 'خامة', mat: mat(env, 'جزر').code, qty: 0.5 }] });
  assert.strictEqual(env.sheet(COSTING).rows().length, 1);
  assert.strictEqual(env.product('P001').cost, 11.5);
});

test('new product is created from the costing with qty 0', () => {
  const env = base();
  env.g.saveCosting(ADMIN, { new: { name: 'مخلل جزر', cat: 'منوعات', unit: 'برطمان', min: 4 }, margin: 100, price: 40,
    lines: [{ type: 'خامة', mat: mat(env, 'جزر').code, qty: 0.25 }] });
  const p = env.g.readProducts_().find(x => x.name === 'مخلل جزر');
  assert.ok(p);
  assert.strictEqual(p.qty, 0);
  assert.strictEqual(p.cost, 5.75);
  assert.strictEqual(p.price, 40);
  assert.strictEqual(p.min, 4);
  assert.strictEqual(p.on, true);
  assert.strictEqual(env.sheet(COSTING).rows()[0][0], p.code);
});

test('new product with an existing name or no category is refused', () => {
  const env = base();
  const l = [{ type: 'خامة', mat: mat(env, 'جزر').code, qty: 1 }];
  assert.throws(() => env.g.saveCosting(ADMIN, { new: { name: 'كوسة', cat: 'منوعات', unit: 'كيس' }, margin: 10, price: 30, lines: l }), /نفس الاسم/);
  assert.throws(() => env.g.saveCosting(ADMIN, { new: { name: 'جديد', cat: 'مش فئة', unit: 'كيس' }, margin: 10, price: 30, lines: l }), /الفئة/);
});

test('same material twice adds up', () => {
  const env = base();
  const jz = mat(env, 'جزر').code;
  pickle(env, { lines: [{ type: 'خامة', mat: jz, qty: 0.25 }, { type: 'خامة', mat: jz, qty: 0.25 }] });
  assert.strictEqual(env.product('P001').cost, 11.5);
});

test('unknown material or bad numbers are refused and nothing is written', () => {
  const env = base();
  const jz = mat(env, 'جزر').code, br = mat(env, 'برطمان').code;
  assert.throws(() => pickle(env, { lines: [{ type: 'خامة', mat: 'M999', qty: 1 }] }), /الخامة مش موجودة/);
  assert.throws(() => pickle(env, { lines: [{ type: 'خامة', mat: jz, qty: 0 }] }), /الكمية/);
  assert.throws(() => pickle(env, { lines: [{ type: 'مصروف', name: 'غاز', amount: -2 }] }), /المصروف/);
  assert.throws(() => pickle(env, { lines: [{ type: 'خامة', mat: br, qty: 1 }] }), /مش خامة/);
  assert.throws(() => pickle(env, { lines: [{ type: 'تغليف', mat: jz, qty: 1 }] }), /مش تغليف/);
  assert.throws(() => pickle(env, { price: 0 }), /سعر البيع/);
  assert.strictEqual(Object.keys(env.g.readCosting_()).length, 0);
  assert.strictEqual(env.product('P001').cost, 70);
  assert.strictEqual(env.product('P001').price, 100);
});

test('removing all lines deletes the costing and keeps the last cost', () => {
  const env = base();
  pickle(env);
  env.g.saveCosting(ADMIN, { code: 'P001', margin: 100, price: 40, lines: [] });
  assert.strictEqual(env.sheet(COSTING).rows().length, 0);
  assert.strictEqual(env.product('P001').cost, 17.75);
  assert.strictEqual(env.g.adminData(ADMIN).costing.P001, undefined);
});

test('a new product with no lines takes the typed purchase price', () => {
  const env = base();
  env.g.saveCosting(ADMIN, { new: { name: 'عيش', cat: 'منوعات', unit: 'كيلو', min: 2 }, margin: 30, price: 70, lines: [], cost: 50 });
  const p = env.g.readProducts_().find(x => x.name === 'عيش');
  assert.strictEqual(p.cost, 50);
  assert.throws(() => env.g.saveCosting(ADMIN, { new: { name: 'عيش 2', cat: 'منوعات', unit: 'كيلو' }, margin: 30, price: 70, lines: [] }), /سعر الشرا/);
});

test('material price change updates product cost but not sale price and sends Telegram', () => {
  const env = base();
  pickle(env);
  env.tg.length = 0;
  const jz = mat(env, 'جزر');
  env.g.saveMaterial(ADMIN, { code: jz.code, name: 'جزر', type: 'خامة', unit: 'كيلو', qty: 10, price: 40, delivery: 30, waste: 0 });
  assert.strictEqual(mat(env, 'جزر').ucost, 43);
  const p = env.product('P001');
  assert.strictEqual(p.cost, 22.75);
  assert.strictEqual(p.price, 40);
  const t = env.sent().join('\n');
  assert.match(t, /🥕 جزر: الكيلو بقى 43 ج \(كان 23\)/);
  assert.match(t, /• كوسة: تكلفة 22.75 ج \(كانت 17.75\) · بيع 40 ج ⚠️ أقل من المقترح 50 ج/);
});

test('material used in a costing cannot change unit/type or be deleted', () => {
  const env = base();
  pickle(env);
  const jz = mat(env, 'جزر');
  assert.throws(() => env.g.saveMaterial(ADMIN, { code: jz.code, name: 'جزر', type: 'خامة', unit: 'جرام', qty: 10, price: 20, delivery: 30 }), /كوسة/);
  assert.throws(() => env.g.saveMaterial(ADMIN, { code: jz.code, name: 'جزر', type: 'تغليف', unit: 'كيلو', qty: 10, price: 20, delivery: 30 }), /كوسة/);
  assert.throws(() => env.g.deleteMaterial(ADMIN, jz.code), /كوسة/);
  assert.strictEqual(mat(env, 'جزر').unit, 'كيلو');
});

test('unused material can be deleted', () => {
  const env = base();
  env.g.deleteMaterial(ADMIN, mat(env, 'جزر').code);
  assert.strictEqual(mat(env, 'جزر'), undefined);
  assert.ok(mat(env, 'برطمان'));
});

test('products without costing keep their cost', () => {
  const env = base();
  pickle(env);
  env.g.saveMaterial(ADMIN, { code: mat(env, 'جزر').code, name: 'جزر', type: 'خامة', unit: 'كيلو', qty: 10, price: 40, delivery: 30 });
  assert.strictEqual(env.product('P003').cost, 150);
  assert.strictEqual(env.product('P002').cost, 0);
});

test('admin PIN is required', () => {
  const env = base();
  assert.throws(() => env.g.saveMaterial('0000', { name: 'x', type: 'خامة', unit: 'كيلو', qty: 1, price: 1 }), /BAD_PIN/);
  assert.throws(() => env.g.saveCosting('0000', { code: 'P001', lines: [], margin: 0, price: 1 }), /BAD_PIN/);
});

/* ---------------- مخزون التغليف ---------------- */

test('buying packaging adds stock, updates unit cost and recosts products', () => {
  const env = base();
  pickle(env);
  const br = mat(env, 'برطمان');
  env.g.buyPackaging(ADMIN, { code: br.code, qty: 50, price: 7, delivery: 50 });
  const b = mat(env, 'برطمان');
  assert.strictEqual(b.stock, 150);
  assert.strictEqual(b.ucost, 8);
  assert.strictEqual(env.product('P001').cost, 19.75);
  assert.deepStrictEqual(env.sheet(PKM).rows().pop().slice(3, 7), ['شروة', 50, 8, 150]);
});

test('editing packaging keeps its stock', () => {
  const env = base();
  const br = mat(env, 'برطمان');
  env.g.saveMaterial(ADMIN, { code: br.code, name: 'برطمان نص كيلو', type: 'تغليف', unit: 'قطعة', min: 40 });
  const b = mat(env, 'برطمان نص كيلو');
  assert.strictEqual(b.stock, 100);
  assert.strictEqual(b.min, 40);
  assert.strictEqual(b.ucost, 6);
});

test('count records the difference', () => {
  const env = base();
  const br = mat(env, 'برطمان');
  env.g.countPackaging(ADMIN, { code: br.code, actual: 90 });
  assert.strictEqual(mat(env, 'برطمان').stock, 90);
  assert.deepStrictEqual(env.sheet(PKM).rows().pop().slice(3, 7), ['جرد', -10, 6, 90]);
});

test('receiving a costed product deducts packaging and logs consumption', () => {
  const env = base();
  pickle(env);
  env.tg.length = 0;
  env.g.receiveStock(ADMIN, { code: 'P001', qty: 10, cost: 999 });
  assert.strictEqual(mat(env, 'برطمان').stock, 90);
  assert.strictEqual(env.product('P001').qty, 20);
  assert.deepStrictEqual(env.sheet(PKM).rows().pop().slice(3, 8), ['استهلاك', -10, 6, 90, 'كوسة']);
  assert.match(env.sent().join('\n'), /🫙 اتخصم 10 قطعة برطمان \(فاضل 90\)/);
});

test('receiving a costed product uses the costing cost', () => {
  const env = base();
  pickle(env);
  env.g.receiveStock(ADMIN, { code: 'P001', qty: 2, cost: 999 });
  assert.strictEqual(env.product('P001').cost, 17.75);
  const mv = env.sheet('الحركات').rows().filter(r => r[3] === 'استلام').pop();
  assert.strictEqual(mv[5], 17.75);
});

test('short packaging goes negative with a warning but receiving is recorded', () => {
  const env = base();
  pickle(env);
  env.tg.length = 0;
  env.g.receiveStock(ADMIN, { code: 'P001', qty: 120, cost: 1 });
  assert.strictEqual(env.product('P001').qty, 130);
  assert.strictEqual(mat(env, 'برطمان').stock, -20);
  assert.match(env.sent().join('\n'), /⚠️ برطمان بالسالب \(-20\)، سجّل شروة/);
});

test('packaging under its minimum after receiving sends a warning', () => {
  const env = base();
  pickle(env);
  env.tg.length = 0;
  env.g.receiveStock(ADMIN, { code: 'P001', qty: 75, cost: 1 });
  assert.match(env.sent().join('\n'), /🔔 تغليف قرب يخلص\n• برطمان: فاضل 25 قطعة \(الحد 30\)/);
});

test('receiving a product without costing works as before', () => {
  const env = base();
  env.g.receiveStock(ADMIN, { code: 'P003', qty: 2, cost: 160 });
  assert.strictEqual(env.product('P003').cost, 160);
  assert.strictEqual(mat(env, 'برطمان').stock, 100);
});

test('editing a costed product ignores a typed purchase price', () => {
  const env = base();
  pickle(env);
  env.g.updateProduct(ADMIN, { code: 'P001', name: 'كوسة', cat: 'أكياس الخضار', unit: 'كيس', margin: 100, min: 3, cost: 5 });
  assert.strictEqual(env.product('P001').cost, 17.75);
});
