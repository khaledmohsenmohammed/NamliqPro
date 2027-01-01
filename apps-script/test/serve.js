// سيرفر محلي لتجربة الصفحتين على شيت وهمي: node apps-script/test/serve.js ثم افتح http://localhost:8787 و /?page=admin و /?page=team
// الرقم السري: صفحة الأوردر 1111، الأدمن 2222، والإدارة بنفس رقم الأدمن (أو خالد 333333 واسراء 444444). رسايل تليجرام بتتطبع في الكونسول وعلى /tg
const http = require('http');
const fs = require('fs');
const path = require('path');
const { load, seed, STAFF } = require('./gas');

const env = seed(load());
const g = env.g;
env.store.PIN_KHALED = '333333'; env.store.PIN_ESRAA = '444444';
env.sheet('المنتجات').appendRow(['P004', 'سلق', 'العلب', 'علبة', 30, 30, 40, 0, 3, true, new Date()]);
g.submitOrder({ pin: STAFF, staff: 'اسراء', phone: '01012345678', area: 'سيجر', name: 'مدام منى', items: [{ code: 'P001', qty: 3, price: 100 }] });
g.submitOrder({ pin: STAFF, staff: 'خلود', phone: '3285786', area: 'سيجر', items: [{ code: 'P003', qty: 1, price: 200 }, { code: 'P001', qty: 1, price: 100 }], pay: { type: 'full', method: 'InstaPay' }, discount: 10 });
g.submitOrder({ pin: STAFF, staff: 'خلود', phone: '01155555555', area: 'سيجر', items: [{ code: 'P002', qty: 2, price: 50 }] });

const SHIM = `<script>
window.google = { script: { run: (function mk(ok, bad) {
  return new Proxy({}, { get(_, k) {
    if (k === 'withSuccessHandler') return h => mk(h, bad);
    if (k === 'withFailureHandler') return h => mk(ok, h);
    return (...a) => fetch('/rpc/' + k, { method: 'POST', body: JSON.stringify(a) })
      .then(async r => { const j = await r.json(); if (r.ok) ok && ok(j.v); else bad && bad(new Error(j.error)); });
  } });
})() } };
</script>`;

let shown = 0;
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/rpc/')) {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const fn = u.pathname.slice(5);
      try {
        const v = g[fn](...JSON.parse(body || '[]'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ v }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String(e.message || e) }));
      }
      env.tg.slice(shown).forEach(m => console.log('\n[TG ' + m.method + (m.body.reply_to_message_id ? ' reply→' + m.body.reply_to_message_id : '') + (m.body.message_id ? ' msg ' + m.body.message_id : '') + ']\n' + m.body.text));
      shown = env.tg.length;
    });
    return;
  }
  if (u.pathname === '/tg') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(env.tg, null, 1)); return; }
  const file = { admin: 'Admin.html', team: 'Team.html' }[u.searchParams.get('page')] || 'Order.html';
  const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace('<script>', SHIM + '<script>');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}).listen(Number(process.env.PORT) || 8787, () => console.log('http://localhost:' + (Number(process.env.PORT) || 8787)));
