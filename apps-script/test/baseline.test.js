const test = require('node:test');
const assert = require('node:assert');
const { load, seed, STAFF } = require('./gas');

test('submitOrder records an order, takes stock and posts to Telegram (current behaviour)', () => {
  const env = load();
  seed(env);
  const r = env.g.submitOrder({ pin: STAFF, staff: 'اسراء', phone: '01012345678', area: 'سيجر', items: [{ code: 'P001', qty: 2, price: 100 }] });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.orderNo, 1001);
  assert.strictEqual(r.total, 200);
  assert.strictEqual(env.product('P001').qty, 8);
  const sent = env.tg.filter(x => x.method === 'sendMessage').map(x => x.body.text);
  assert.ok(sent.some(t => t.includes('🛒 أوردر جديد #1001')), sent.join('\n---\n'));
});
