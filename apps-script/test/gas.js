// محاكي لخدمات جوجل اللي Code.gs بيستخدمها، علشان نجرب الكود في Node على شيت وهمي.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const STAFF = '1111', ADMIN = '2222';

function a1Cols(a1) {
  const m = /^([A-Z]+)(?::([A-Z]+))?$/.exec(a1);
  const n = s => s.split('').reduce((t, c) => t * 26 + c.charCodeAt(0) - 64, 0);
  return [n(m[1]), n(m[2] || m[1])];
}

class Range {
  constructor(sheet, row, col, nr, nc) {
    if (col + nc - 1 > sheet.maxCols || row + nr - 1 > sheet.maxRows) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    Object.assign(this, { sheet, row, col, nr, nc });
  }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nr; r++) {
      const src = this.sheet.data[this.row - 1 + r] || [];
      const line = [];
      for (let c = 0; c < this.nc; c++) { const v = src[this.col - 1 + c]; line.push(v === undefined || v === null ? '' : v); }
      out.push(line);
    }
    return out;
  }
  getValue() { return this.getValues()[0][0]; }
  setValues(v) {
    if (v.length !== this.nr || v.some(r => r.length !== this.nc)) throw new Error('setValues size mismatch: ' + v.length + 'x' + (v[0] || []).length + ' vs ' + this.nr + 'x' + this.nc);
    v.forEach((line, r) => line.forEach((x, c) => this.sheet.put(this.row + r, this.col + c, x)));
    return this;
  }
  setValue(x) { for (let r = 0; r < this.nr; r++) for (let c = 0; c < this.nc; c++) this.sheet.put(this.row + r, this.col + c, x); return this; }
  clearContent() { return this.setValue(''); }
  insertCheckboxes() { return this; }
  getRow() { return this.row; }
  getColumn() { return this.col; }
  getNumRows() { return this.nr; }
  getNumColumns() { return this.nc; }
  getSheet() { return this.sheet; }
}
['setNumberFormat', 'setNote', 'setFontWeight', 'setBackground', 'setFontColor', 'setDataValidation', 'clearDataValidations', 'setWrap']
  .forEach(m => { Range.prototype[m] = function () { return this; }; });

class Sheet {
  constructor(name, maxCols, maxRows) { this.name = name; this.data = []; this.maxCols = maxCols || 26; this.maxRows = maxRows || 1000; }
  put(r, c, v) {
    if (typeof v === 'string' && v[0] === "'") v = v.slice(1);
    while (this.data.length < r) this.data.push([]);
    this.data[r - 1][c - 1] = v;
  }
  getName() { return this.name; }
  getRange(r, c, nr, nc) {
    if (typeof r === 'string') { const [a, b] = a1Cols(r); return { setNumberFormat() { return this; }, a, b }; }
    return new Range(this, r, c, nr || 1, nc || 1);
  }
  getLastRow() {
    for (let i = this.data.length - 1; i >= 0; i--) if ((this.data[i] || []).some(v => v !== '' && v != null)) return i + 1;
    return 0;
  }
  getLastColumn() { return this.data.reduce((m, r) => Math.max(m, r.reduce((k, v, i) => (v !== '' && v != null ? i + 1 : k), 0)), 0); }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(after, n) { this.maxRows += n; this.data.splice(after, 0, ...Array.from({ length: n }, () => [])); return this; }
  getMaxColumns() { return this.maxCols; }
  insertColumnsAfter(after, n) { this.maxCols += n; return this; }
  appendRow(row) {
    if (row.length > this.maxCols) this.maxCols = row.length;
    const r = this.getLastRow() + 1;
    if (r > this.maxRows) this.maxRows = r;
    row.forEach((v, c) => this.put(r, c + 1, v));
    return this;
  }
  deleteRow(r) { this.data.splice(r - 1, 1); this.maxRows--; return this; }
  deleteRows(r, n) { this.data.splice(r - 1, n); this.maxRows -= n; return this; }
  setFrozenRows() { return this; }
  setRightToLeft() { return this; }
  rows() { return this.data.slice(1).filter(r => r.some(v => v !== '' && v != null)); }
}

function cairoParts(d) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' });
  const p = {};
  f.formatToParts(d).forEach(x => { p[x.type] = x.value; });
  p.u = String(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) + 1);
  return p;
}

function formatDate(d, tz, fmt) {
  const p = cairoParts(d);
  return fmt.replace(/yyyy|MM|dd|HH|H|mm|u/g, t => ({ yyyy: p.year, MM: p.month, dd: p.day, HH: p.hour, H: String(Number(p.hour)), mm: p.minute, u: p.u }[t]));
}

function load(opts) {
  opts = opts || {};
  const sheets = {};
  const tg = [];
  let msgId = 500;
  const store = { STAFF_PIN: STAFF, ADMIN_PIN: ADMIN, TG_TOKEN: '1:test', TG_CHAT: '-100123' };
  const props = { getProperty: k => (k in store ? store[k] : null), setProperty: (k, v) => { store[k] = String(v); }, setProperties: o => Object.keys(o).forEach(k => { store[k] = String(o[k]); }) };
  const cache = {};
  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = new Sheet(n, (opts.maxCols || {})[n], (opts.maxRows || {})[n])),
    deleteSheet: s => { delete sheets[s.name]; },
    getSheets: () => Object.values(sheets),
    setSpreadsheetTimeZone() {}, setActiveSheet() {}, toast() {}
  };
  const chain = () => new Proxy({}, { get: () => () => chain() });
  const ctx = {
    Date, console,
    SpreadsheetApp: { getActive: () => ss, getUi: () => ({ alert() {}, prompt() {}, ButtonSet: {}, Button: {} }), flush() {}, newDataValidation: () => chain() },
    PropertiesService: { getScriptProperties: () => props },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { formatDate },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => chain(), deleteTrigger() {}, getService: () => ({ getUrl: () => 'https://example.test/exec' }) },
    HtmlService: { createHtmlOutputFromFile: f => ({ getContent: () => fs.readFileSync(path.join(__dirname, '..', f + '.html'), 'utf8'), setTitle() { return this; }, addMetaTag() { return this; } }) },
    UrlFetchApp: {
      fetch(url, o) {
        const method = /\/(\w+)(\?|$)/.exec(url)[1];
        const body = o && o.payload ? JSON.parse(o.payload) : {};
        tg.push({ method, body });
        if (opts.tgDown) return { getResponseCode: () => 500, getContentText: () => '{}' };
        const result = method === 'sendMessage' ? { message_id: ++msgId } : method === 'getUpdates' ? [] : true;
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, result }) };
      }
    }
  };
  vm.createContext(ctx);
  const code = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');
  vm.runInContext(code + '\n;globalThis.__k = { OC, SH, STATUS, PC };', ctx, { filename: 'Code.gs' });
  const env = { g: ctx, k: ctx.__k, ss, tg, store, sheet: n => sheets[n] };
  env.product = code => ctx.readProducts_().find(p => p.code === code);
  env.cache = { remove: k => { delete cache[k]; } };
  env.order = no => ctx.readOrders_().find(o => o.no === no);
  env.sent = () => tg.filter(x => x.method === 'sendMessage').map(x => x.body.text);
  return env;
}

// الشيتات + 3 أصناف + منطقة سيجر رسومها صفر
function seed(env, opts) {
  opts = opts || {};
  const g = env.g;
  g.setup();
  g.clearData_();
  const now = new Date();
  const rows = (opts.products || [
    ['P001', 'كوسة', 'أكياس الخضار', 'كيس', 70, 30, 100, 10, 3, true, now],
    ['P002', 'ملوخية', 'أكياس الخضار', 'كيس', '', 30, 50, 10, 3, true, now],
    ['P003', 'بامية', 'أكياس الخضار', 'كيس', 150, 30, 200, 5, 3, true, now]
  ]);
  env.sheet(env.k.SH.PRODUCTS).getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  env.tg.length = 0;
  return env;
}

module.exports = { load, seed, STAFF, ADMIN };
