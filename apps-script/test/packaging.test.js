const test = require('node:test');
const assert = require('node:assert');
const { load, seed, ADMIN } = require('./gas');

const MATS = 'الخامات', PKM = 'حركات التغليف', PRODUCTS = 'المنتجات';
const mat = (env, name) => env.g.readMaterials_().find(m => m.name === name);
const alerts = env => env.sent().filter(t => t.indexOf('🔔') === 0);

// كيس (100 × 1 + 20 توصيل = 1.2 للواحد، حد 30) في مجموعة "علبة الخضار" ومربوط بالكوسة P001
function base() {
  const env = seed(load());
  env.g.saveMaterial(ADMIN, { name: 'كيس', type: 'تغليف', unit: 'قطعة', qty: 100, price: 1, delivery: 20, min: 30, group: 'علبة الخضار', link: 'P001' });
  env.g.saveMaterial(ADMIN, { name: 'علبة', type: 'تغليف', unit: 'قطعة', qty: 50, price: 4, delivery: 0, min: 10, group: 'علبة الخضار', link: '' });
  env.tg.length = 0;
  return env;
}
const packCost = (env, code) => env.sheet(PRODUCTS).getRange(env.product(code).row, 12).getValue();

/* ---------------- التنبيه ---------------- */

test('count down to the threshold sends one alert with name and quantity left', () => {
  const env = base();
  env.g.countPackaging(ADMIN, { code: mat(env, 'كيس').code, actual: 30 });
  const a = alerts(env);
  assert.strictEqual(a.length, 1);
  assert.match(a[0], /كيس: فاضل 30 قطعة \(الحد 30\)/);
});

test('alert is sent once until the item is restocked above its threshold', () => {
  const env = base();
  const code = mat(env, 'كيس').code;
  env.g.countPackaging(ADMIN, { code, actual: 28 });
  env.g.countPackaging(ADMIN, { code, actual: 20 });
  assert.strictEqual(alerts(env).length, 1);
  env.g.buyPackaging(ADMIN, { code, qty: 100, price: 1 });
  assert.strictEqual(alerts(env).length, 1);
  env.g.countPackaging(ADMIN, { code, actual: 25 });
  assert.strictEqual(alerts(env).length, 2);
});

test('a buy that stays at or under the threshold does not re-alert', () => {
  const env = base();
  const code = mat(env, 'كيس').code;
  env.g.countPackaging(ADMIN, { code, actual: 10 });
  env.g.buyPackaging(ADMIN, { code, qty: 5, price: 1 });
  assert.strictEqual(alerts(env).length, 1);
});

test('receiving a costed product alerts once when packaging reaches the threshold', () => {
  const env = base();
  const ks = mat(env, 'كيس').code;
  env.g.saveCosting(ADMIN, { code: 'P001', margin: 30, price: 100, lines: [{ type: 'مصروف', name: 'خضار', amount: 20 }, { type: 'تغليف', mat: ks, qty: 1 }] });
  env.tg.length = 0;
  env.g.receiveStock(ADMIN, { code: 'P001', qty: 75, cost: 1 });
  env.g.receiveStock(ADMIN, { code: 'P001', qty: 2, cost: 1 });
  const a = alerts(env);
  assert.strictEqual(a.length, 1);
  assert.match(a[0], /كيس: فاضل 25 قطعة \(الحد 30\)/);
  assert.doesNotMatch(env.sent().join('\n'), /قرب يخلص \(فاضل 23/);
});

test('raising the threshold above the balance alerts, zero threshold never alerts', () => {
  const env = base();
  const b = mat(env, 'علبة');
  env.g.saveMaterial(ADMIN, { code: b.code, name: 'علبة', type: 'تغليف', unit: 'قطعة', min: 60 });
  assert.strictEqual(alerts(env).length, 1);
  assert.match(alerts(env)[0], /علبة: فاضل 50 قطعة \(الحد 60\)/);
  env.g.saveMaterial(ADMIN, { code: b.code, name: 'علبة', type: 'تغليف', unit: 'قطعة', min: 0 });
  env.g.countPackaging(ADMIN, { code: b.code, actual: 0 });
  assert.strictEqual(alerts(env).length, 1);
});

test('telegram failure does not block the count', () => {
  const env = seed(load({ tgDown: true }));
  env.g.saveMaterial(ADMIN, { name: 'كيس', type: 'تغليف', unit: 'قطعة', qty: 100, price: 1, min: 30 });
  env.g.countPackaging(ADMIN, { code: mat(env, 'كيس').code, actual: 5 });
  assert.strictEqual(mat(env, 'كيس').stock, 5);
});

/* ---------------- المجموعة والربط والشيت ---------------- */

test('group and link are stored on the item and returned to the admin page', () => {
  const env = base();
  const k = mat(env, 'كيس');
  assert.strictEqual(k.group, 'علبة الخضار');
  assert.strictEqual(k.link, 'P001');
  assert.strictEqual(mat(env, 'علبة').link, 'عام');
  const row = env.sheet(MATS).rows().find(r => r[1] === 'كيس');
  assert.deepStrictEqual(row.slice(12, 14), ['علبة الخضار', 'P001']);
  const d = env.g.adminData(ADMIN);
  assert.ok(d.materials.some(m => m.name === 'كيس' && m.group === 'علبة الخضار' && m.link === 'P001'));
});

test('link to a product that does not exist is refused', () => {
  const env = base();
  assert.throws(() => env.g.saveMaterial(ADMIN, { name: 'استيكر', type: 'تغليف', unit: 'قطعة', qty: 10, price: 1, link: 'P999' }), /الصنف/);
});

test('editing packaging can change group and link but keeps stock', () => {
  const env = base();
  const k = mat(env, 'كيس');
  env.g.saveMaterial(ADMIN, { code: k.code, name: 'كيس', type: 'تغليف', unit: 'قطعة', min: 30, group: 'كيس المجمد', link: 'عام' });
  const n = mat(env, 'كيس');
  assert.strictEqual(n.group, 'كيس المجمد');
  assert.strictEqual(n.link, 'عام');
  assert.strictEqual(n.stock, 100);
});

test('purchase rows carry total, group and linked product', () => {
  const env = base();
  const mv = env.sheet(PKM).rows();
  assert.deepStrictEqual(mv[0].slice(1, 11), [mat(env, 'كيس').code, 'كيس', 'شروة', 100, 1.2, 100, 'أول شروة', 120, 'علبة الخضار', 'كوسة']);
  assert.deepStrictEqual(mv[1].slice(8, 11), [200, 'علبة الخضار', 'عام']);
  env.g.buyPackaging(ADMIN, { code: mat(env, 'علبة').code, qty: 20, price: 5, delivery: 10 });
  assert.deepStrictEqual(env.sheet(PKM).rows().pop().slice(3, 11), ['شروة', 20, 5.5, 70, '', 110, 'علبة الخضار', 'عام']);
});

test('old sheets get the new headers added', () => {
  const env = base();
  assert.strictEqual(env.sheet(MATS).getRange(1, 13).getValue(), 'المجموعة');
  assert.strictEqual(env.sheet(MATS).getRange(1, 14).getValue(), 'مربوط بـ');
  assert.strictEqual(env.sheet(PKM).getRange(1, 9).getValue(), 'الإجمالي');
  assert.strictEqual(env.sheet(PRODUCTS).getRange(1, 12).getValue(), 'تكلفة التغليف');
});

test('packaging cost per product: costing lines plus linked items, counted once', () => {
  const env = base();
  assert.strictEqual(packCost(env, 'P001'), 1.2);
  assert.strictEqual(packCost(env, 'P002'), '');
  const ks = mat(env, 'كيس').code, ul = mat(env, 'علبة').code;
  env.g.saveCosting(ADMIN, { code: 'P001', margin: 30, price: 100, lines: [{ type: 'مصروف', name: 'خضار', amount: 20 }, { type: 'تغليف', mat: ks, qty: 2 }, { type: 'تغليف', mat: ul, qty: 1 }] });
  assert.strictEqual(packCost(env, 'P001'), 6.4);
  env.g.buyPackaging(ADMIN, { code: ul, qty: 10, price: 6 });
  assert.strictEqual(packCost(env, 'P001'), 8.4);
});

test('deleting a linked item clears its packaging cost and alert state', () => {
  const env = base();
  const k = mat(env, 'كيس');
  env.g.countPackaging(ADMIN, { code: k.code, actual: 5 });
  env.g.deleteMaterial(ADMIN, k.code);
  assert.strictEqual(packCost(env, 'P001'), '');
  assert.ok(!JSON.parse(env.store.PK_ALERTED || '[]').includes(k.code));
});
