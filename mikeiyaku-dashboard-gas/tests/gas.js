'use strict';
// 最小限のGoogle Apps Script模擬環境（新規作成版）
const fs = require('fs'); const vm = require('vm'); const zlib = require('zlib');
const BASE = '/home/user/pw-26-shindantest/mikeiyaku-dashboard-gas/';
let idSeq = 0; const registry = {};
class Range {
  constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr || 1; this.nc = nc || 1;
    if (r < 1 || c < 1 || r + this.nr - 1 > sh.maxRows || c + this.nc - 1 > sh.maxCols) throw new Error('範囲外: ' + sh.name + ' r=' + r + ' c=' + c + ' nr=' + this.nr + ' nc=' + this.nc + ' max=' + sh.maxRows + 'x' + sh.maxCols); }
  cell(i, j) { const k = (this.r + i) + ',' + (this.c + j); let x = this.sh.cells.get(k); if (!x) { x = { v: '', fmt: this.sh.colFmt[this.c + j] || 'general' }; this.sh.cells.set(k, x); } return x; }
  getValue() { return this.cell(0, 0).v; }
  getValues() { const o = []; for (let i = 0; i < this.nr; i++) { const a = []; for (let j = 0; j < this.nc; j++) a.push(this.cell(i, j).v); o.push(a); } return o; }
  getDisplayValues() { return this.getValues().map((r) => r.map(String)); }
  getNumberFormats() { const o = []; for (let i = 0; i < this.nr; i++) { const a = []; for (let j = 0; j < this.nc; j++) a.push(this.cell(i, j).fmt); o.push(a); } return o; }
  _w(i, j, v) { const x = this.cell(i, j); x.f = undefined;
    if (x.fmt === '@') x.v = (v === null || v === undefined) ? '' : String(v);
    else if (typeof v === 'string' && v.charAt(0) === "'") x.v = v.slice(1);
    else if (typeof v === 'string' && /^[=]/.test(v)) { x.f = v; x.v = '#FORMULA'; }
    else if (typeof v === 'string' && /^[+\-@]/.test(v) && !/^[+-]?\d+(\.\d+)?$/.test(v)) { x.f = v; x.v = '#FORMULA'; }
    else if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v)) x.v = Number(v);
    else x.v = (v === undefined || v === null) ? '' : v;
    this.sh.touch(this.r + i); }
  setValue(v) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this._w(i, j, v); return this; }
  setValues(vs) { if (vs.length !== this.nr || vs.some((r) => r.length !== this.nc)) throw new Error('setValues: 範囲(' + this.nr + 'x' + this.nc + ')と値(' + vs.length + 'x' + (vs[0] || []).length + ')の大きさが違います');
    vs.forEach((row, i) => row.forEach((v, j) => this._w(i, j, v))); return this; }
  setFormula(f) { const x = this.cell(0, 0); x.f = f; x.v = '#FORMULA'; this.sh.touch(this.r); return this; }
  getFormula() { return this.cell(0, 0).f || ''; }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) { const x = this.cell(i, j); x.v = ''; x.f = undefined; } return this; }
  clear() { return this.clearContent(); }
  setNumberFormat(f) { if (this.nr >= this.sh.maxRows && this.r === 1) { for (let j = 0; j < this.nc; j++) { this.sh.colFmt[this.c + j] = f; } for (const [k, x] of this.sh.cells) { const col = +k.split(',')[1]; if (col >= this.c && col < this.c + this.nc) x.fmt = f; } return this; }
    for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.cell(i, j).fmt = f; return this; }
  getNumberFormat() { return this.cell(0, 0).fmt; }
  setDataValidation() { return this; }
  setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; } setHorizontalAlignment() { return this; } setVerticalAlignment() { return this; } setWrap() { return this; } merge() { return this; } setBorder() { return this; }
}
class Sheet {
  constructor(name, ss) { this.name = name; this.ss = ss; this.cells = new Map(); this.colFmt = {}; this.lastRow = 0; this.maxRows = 1000; this.maxCols = 26; }
  touch(r) { if (r > this.lastRow) this.lastRow = r; }
  getName() { return this.name; } getSheetId() { return 1; }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
  getLastRow() { return this.lastRow; } getLastColumn() { return this.lastRow ? this.maxCols : 0; } getMaxRows() { return this.maxRows; } getMaxColumns() { return this.maxCols; }
  getDataRange() { return new Range(this, 1, 1, Math.max(1, this.lastRow), this.maxCols); }
  appendRow(vals) { const r = this.lastRow + 1; if (r > this.maxRows) this.insertRowsAfter(this.maxRows, r - this.maxRows); this.getRange(r, 1, 1, vals.length).setValues([vals]); }
  _shift(r, n) { const nm = new Map(); for (const [k, x] of this.cells) { const [rr, cc] = k.split(',').map(Number); if (rr < r) nm.set(k, x); else if (rr >= r + n || n < 0) { nm.set((rr - n) + ',' + cc, x); } } this.cells = nm; }
  deleteRows(start, count) { if (start < 1 || start + count - 1 > this.maxRows) throw new Error('deleteRows 範囲外'); if (count >= this.maxRows) throw new Error('全行は削除できません');
    const nm = new Map(); for (const [k, x] of this.cells) { const [rr, cc] = k.split(',').map(Number); if (rr < start) nm.set(k, x); else if (rr >= start + count) nm.set((rr - count) + ',' + cc, x); } this.cells = nm;
    if (this.lastRow >= start) this.lastRow = Math.max(start - 1, this.lastRow - count); this.maxRows -= count; }
  deleteRow(r) { this.deleteRows(r, 1); }
  insertRowAfter(r) { const nm = new Map(); for (const [k, x] of this.cells) { const [rr, cc] = k.split(',').map(Number); nm.set((rr > r ? rr + 1 : rr) + ',' + cc, x); } this.cells = nm; if (this.lastRow > r) this.lastRow++; this.maxRows++; return this; }
  insertRowsAfter(r, n) { this.maxRows += n; return this; } insertColumnsAfter(c, n) { this.maxCols += n; return this; }
  setName(n) { delete this.ss.sheets[this.name]; this.name = n; this.ss.sheets[n] = this; return this; }
  setFrozenRows() { return this; } setFrozenColumns() { return this; } setColumnWidth() { return this; } setColumnWidths() { return this; } autoResizeColumns() { return this; } setTabColor() { return this; } hideSheet() { return this; } activate() { return this; } clear() { this.cells = new Map(); this.lastRow = 0; return this; }
}
class Spreadsheet {
  constructor(name) { this.id = 'ss-' + (++idSeq); this.nm = name || 'ss'; this.sheets = {}; this.ownerEmail = 'owner@corp.jp'; this.ownerThrows = false; registry[this.id] = this; }
  getSheetByName(n) { return this.sheets[n] || null; } insertSheet(n) { if (this.sheets[n]) throw new Error('同名シートあり: ' + n); const s = new Sheet(n, this); this.sheets[n] = s; return s; }
  getSheets() { return Object.values(this.sheets); } deleteSheet(s) { delete this.sheets[s.name]; }
  getOwner() { if (this.ownerThrows) throw new Error('共有ドライブでは取得できません'); return this.ownerEmail ? { getEmail: () => this.ownerEmail } : null; }
  getId() { return this.id; } getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; } getName() { return this.nm; } rename(n) { this.nm = n; }
  toast() {} setActiveSheet() {}
}
function make(opts) {
  opts = opts || {}; const ss = opts.ss || new Spreadsheet('main'); const props = opts.props || {}; let held = false; const st = { busy: false, acquired: 0, ui: [] };
  let now = opts.now ? new Date(opts.now).getTime() : null; const RealDate = Date;
  const sb = { console: { log() {}, error() {}, warn() {} }, Logger: { log() {} }, Intl, JSON, Math, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map, Promise, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    MimeType: { GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet' },
    Session: { getActiveUser: () => ({ getEmail: () => sb.__user || '' }), getEffectiveUser: () => ({ getEmail: () => ss.ownerEmail }), getScriptTimeZone: () => 'Asia/Tokyo' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: (k) => { delete props[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (st.busy) return false; if (held) throw new Error('二重取得'); held = true; st.acquired++; return true; }, releaseLock: () => { held = false; } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, create: (n) => new Spreadsheet(n), openById: (id) => { if (!registry[id]) throw new Error('開けません: ' + id); return registry[id]; }, flush() {},
      getUi: () => { if (sb.__web) throw new Error('Cannot call SpreadsheetApp.getUi() from this context.'); return ({ createMenu: () => { const m = { addItem: () => m, addSeparator: () => m, addToUi() {} }; return m; }, alert: () => 'OK', prompt: () => ({ getSelectedButton: () => 'OK', getResponseText: () => '' }), ButtonSet: { OK: 1, YES_NO: 2 }, Button: { OK: 'OK', YES: 'YES' } }); },
      newDataValidation: () => { const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) }; return b; } },
    HtmlService: { createTemplateFromFile: (n) => { const o = { evaluate: () => o, setTitle: () => o, addMetaTag: () => o, setXFrameOptionsMode: () => o }; return o; }, createHtmlOutputFromFile: (n) => ({ getContent: () => fs.readFileSync(BASE + n + '.html', 'utf8') }), XFrameOptionsMode: { ALLOWALL: 1 } },
    Utilities: {
      formatDate: (d, tz, f) => { const j = new RealDate(d.getTime() + 9 * 3600e3); const p = (n, l) => String(n).padStart(l || 2, '0'); return f.replace('yyyy', p(j.getUTCFullYear(), 4)).replace('MM', p(j.getUTCMonth() + 1)).replace('dd', p(j.getUTCDate())).replace('HH', p(j.getUTCHours())).replace('mm', p(j.getUTCMinutes())).replace('ss', p(j.getUTCSeconds())); },
      parseCsv: (text, d) => { d = d || ','; const rows = []; let row = [], cur = '', q = false, any = false; for (let i = 0; i < text.length; i++) { const ch = text[i];
          if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
          if (ch === '"' && cur === '') { q = true; any = true; continue; } if (ch === d) { row.push(cur); cur = ''; any = true; continue; }
          if (ch === '\r' || ch === '\n') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; any = false; continue; } cur += ch; any = true; }
        if (cur !== '' || row.length || any) { row.push(cur); rows.push(row); } return rows; },
      base64Decode: (s) => Array.from(Buffer.from(s, 'base64')), base64Encode: (b) => Buffer.from(b).toString('base64'),
      newBlob: (data, mime, name) => ({ getBytes: () => Array.from(Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8')), getName: () => name || '', getDataAsString: () => String(data) }),
      gzip: (blob) => { const gz = zlib.gzipSync(Buffer.from(blob.getBytes())); return { getBytes: () => Array.from(gz) }; } } };
  sb.window = sb; sb.__user = opts.user || ''; sb.__state = st; sb.__ss = ss; sb.__props = props;
  vm.createContext(sb);
  if (now !== null) { // 時刻を固定した Date（new Date() と Date.now() だけを差し替える）
    sb.__RealDate = RealDate; sb.__now = now;
    vm.runInContext('(function(){var R=__RealDate;function F(){var a=[].slice.call(arguments);if(!(this instanceof F))return new R(__now).toString();if(a.length===0)return new R(__now);return new (Function.prototype.bind.apply(R,[null].concat(a)))();}F.prototype=R.prototype;F.now=function(){return __now};F.UTC=R.UTC;F.parse=R.parse;Date=F;})()', sb);
  }
  sb.setNow = (t) => { sb.__now = new RealDate(t).getTime(); };
  sb.loadText = (text, filename) => { vm.runInContext(text, sb, { filename }); return sb; };
  sb.load = (files) => { files.forEach((f) => vm.runInContext(fs.readFileSync(BASE + f, 'utf8'), sb, { filename: f })); return sb; };
  sb.call = (fn, ...args) => vm.runInContext(fn, sb)(...args);
  sb.ev = (code) => vm.runInContext(code, sb);
  return sb;
}
module.exports = { make, Spreadsheet, Sheet, Range, registry, BASE };