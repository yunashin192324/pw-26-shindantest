'use strict';
// 角度1：時刻を動かした全体動作。年度境界（10/31↔11/1、4/30↔5/1）・閏日・年末などで、
// 「画面に見える行」「アーカイブされる行」「個人別サマリの期別件数」が独立オラクルと一致するか。
const assert = require('assert');
const { make, registry } = require('./gas.js');
const H = ['リセール','STS','成約PAX','月','対象年月日','営業所コード','社員番号','社員名','未成約理由(大)','都市コード','種別','出発年月','旅行目的(小)','接客方法','HIS利用歴','詳細','ACT日','ACT内容','備考','記録番号','最終アクション日','対応状況','予約番号','次回ACT・進捗★手入力','相談予約No☆自動反映','名前☆自動反映','連絡先☆自動反映'];
const pad = (n, l) => String(n).padStart(l || 2, '0');
const ymd = (d) => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate());
// オラクル：今日を含む半期の開始日から3半期さかのぼった日
function oracleCutoff(y, m) { const fy = m >= 11 ? y : y - 1; return (fy - 1) + '1101'; }
function curStart(y, m) { return (m >= 11 ? y : y - 1) + '1101'; }
function oraclePeriod(dstr) { // 期番号と上下：11月始まり。46期=2025-11〜
  const y = +dstr.slice(0, 4), m = +dstr.slice(4, 6); const fy = m >= 11 ? y : y - 1; const p = 46 + (fy - 2025);
  const half = (m >= 11 || m <= 4) ? 'first_half' : 'second_half'; return p + '_' + half;
}
let pass = 0, fail = 0; const errs = [];
const dates = [];
for (const [y, m, d] of [[2026,10,31],[2026,11,1],[2026,11,2],[2027,4,30],[2027,5,1],[2027,5,2],[2027,10,31],[2027,11,1],[2028,2,29],[2028,3,1],[2028,4,30],[2028,5,1],[2028,12,31],[2029,1,1],[2029,10,31],[2029,11,1],[2026,10,7],[2030,6,15],[2031,1,1],[2032,12,31]]) dates.push(new Date(Date.UTC(y, m - 1, d, 3, 0, 0))); // JST正午前後の時刻
// 日本時間の早朝/深夜の境界（UTC日付と日本日付がずれる時刻）も
[[2026,10,31,14,59],[2026,10,31,15,1],[2027,4,30,14,59],[2027,4,30,15,0]].forEach(([y,m,d,h,mi]) => dates.push(new Date(Date.UTC(y, m - 1, d, h, mi, 0))));
for (const now of dates) {
  const jst = new Date(now.getTime() + 9 * 3600e3); const Y = jst.getUTCFullYear(), M = jst.getUTCMonth() + 1;
  const label = now.toISOString();
  try {
    const sb = make({ user: 'al@c.jp', now: now.getTime() }); const ss = sb.__ss;
    const sm = ss.insertSheet('店舗マスタ'); sm.getRange(1, 1, 1, 4).setValues([['店番', '店舗名', '有効', 'エリア名']]); sm.appendRow(['046', '水戸', true, 'A']); sm.appendRow(['051', '高崎', true, 'A']);
    const st = ss.insertSheet('スタッフマスタ'); st.getRange(1, 1, 1, 6).setValues([['a','b','c','d','e','f']]); st.appendRow(['HQ', '9', '本部', 'al@c.jp', 'マスタ管理', true]);
    sb.load(['InitSheet.gs', 'Code.gs']);
    sb.ev('createShopSheets_')(ss, [{ code: '046', name: '水戸' }, { code: '051', name: '高崎' }], sb.ev('HEADERS_MAIN'));
    const cutoff = oracleCutoff(Y, M);
    assert.strictEqual(sb.ev('getRetentionCutoffDate_()'), cutoff, '保存期間の開始日');
    // 今日の3年前〜来月まで、10日おき＋境界の日付を2店舗に入れる
    const rows = []; const start = Date.UTC(Y - 3, M - 1, 1), end = Date.UTC(Y, M, 15);
    const set = new Set(); for (let t = start; t <= end; t += 10 * 86400000) set.add(ymd(new Date(t)));
    ['0430','0501','1031','1101'].forEach((md) => { for (let yy = Y - 3; yy <= Y; yy++) { set.add(yy + md); } });
    set.add(cutoff); const cd = new Date(Date.UTC(+cutoff.slice(0,4), +cutoff.slice(4,6)-1, +cutoff.slice(6,8))); set.add(ymd(new Date(cd.getTime() - 86400000)));
    [...set].sort().forEach((d, i) => { ['水戸', '高崎'].forEach((n, k) => { const r = H.map(() => ''); r[3] = d.slice(4, 6); r[4] = d; r[5] = k ? '051' : '046'; r[6] = '10' + k; r[7] = '社員' + k; r[9] = 'C' + i; r[11] = d.slice(0, 6); r[15] = n + d; r[0] = i % 2 ? '〇' : ''; r[1] = i % 7 === 0 ? '成約' : ''; r[2] = i % 7 === 0 ? 2 : ''; rows.push({ n, d, r }); }); });
    ['水戸', '高崎'].forEach((n) => { const sh = ss.sheets[n]; const mine = rows.filter((x) => x.n === n); mine.forEach((x, i) => { x.r.forEach((v, c) => { if (v !== '') { const cell = { v: (c === 2 ? v : String(v)), fmt: 'general' }; sh.cells.set((i + 2) + ',' + (c + 1), cell); } }); }); sh.lastRow = mine.length + 1; });
    const total = rows.length;
    // 期待：保存期間内の行
    const keepD = rows.filter((x) => x.d >= cutoff).length, oldD = total - keepD;
    // 1) 画面に見える行（分割取得）
    const plan = sb.ev('getDashboardPlan()'); let visible = 0; const visibleDates = [];
    plan.groups.forEach((g) => { const r = sb.call('getDashboardChunk', Array.from(g), false); assert.ok(r.success, JSON.stringify(r)); const ci = r.cols.indexOf('対象年月日'); r.rows.forEach((x) => { visible++; visibleDates.push(x[ci]); }); });
    const cs = curStart(Y, M); const curN = rows.filter((x) => x.d >= cs).length;
    assert.strictEqual(visible, curN, '当期の表示行数'); assert.ok(visibleDates.every((d) => d >= cs));
    const fyPrev = sb.ev('getAvailablePeriods()').fiscal.periodNumber - 1; let vPrev = 0; sb.ev('getDashboardPlan')(fyPrev).groups.forEach((g) => { const r = sb.call('getDashboardChunk', Array.from(g), false, fyPrev); assert.ok(r.success); const ci = r.cols.indexOf('対象年月日'); r.rows.forEach((x) => { vPrev++; assert.ok(x[ci] >= cutoff && x[ci] < cs); }); });
    assert.strictEqual(vPrev, keepD - curN, '前期の表示行数');
    // 2) 個人別サマリ：4期の合計＝画面に見える行（未来日付を除く）
    const periods = sb.ev('getAvailablePeriods()').periods; assert.strictEqual(periods.length, (M >= 11 || M <= 4) ? 1 : 2, '当期の期タブの数');
    const prevP = sb.ev('getAvailablePeriods')(sb.ev('getAvailablePeriods()').fiscal.periodNumber - 1); assert.strictEqual(prevP.periods.length, 2); prevP.periods.forEach((p) => periods.push(p));
    let sumPeriods = 0; periods.forEach((p) => { const r = sb.call('getEmployeeSummary', p.key); assert.ok(r.success); r.employees.forEach((e) => { sumPeriods += e.stats['未成約数']; }); const exp = rows.filter((x) => oraclePeriod(x.d) === p.key && x.d >= cutoff).length; const got = r.employees.reduce((a, e) => a + e.stats['未成約数'], 0); assert.strictEqual(got, exp, p.key + ' の件数 ' + got + ' vs ' + exp); });
    const futureHalf = rows.filter((x) => x.d >= cutoff && !periods.some((p) => p.key === oraclePeriod(x.d))).length; assert.strictEqual(sumPeriods + futureHalf, keepD);
    // 3) アーカイブ：古い行だけが退避され、新しい行は1行も動かない。画面に見える行は変わらない
    const before = Object.keys(registry);
    const ar = sb.ev('archiveOldData()'); assert.ok(ar.success, JSON.stringify(ar)); assert.strictEqual(ar.archivedCount, oldD, '退避件数 ' + ar.archivedCount + ' vs ' + oldD);
    let live = 0; ['水戸', '高崎'].forEach((n) => { const sh = ss.sheets[n]; for (let r = 2; r <= sh.lastRow; r++) { const d = String(sh.getRange(r, 5).getValue()); if (!d) continue; live++; assert.ok(d >= cutoff, '古い行が残った ' + d); } });
    assert.strictEqual(live, keepD);
    let vis2 = 0; sb.ev('getDashboardPlan()').groups.forEach((g) => { vis2 += sb.call('getDashboardChunk', Array.from(g), false).count; }); assert.strictEqual(vis2, curN);
    // 退避先の期ファイル：各行が正しい期のファイル、全件で件数一致
    let archived = 0; const map = JSON.parse(sb.__props['ARCHIVE_SPREADSHEET_IDS_BY_PERIOD'] || '{}');
    Object.keys(map).forEach((pk) => { const a = registry[map[pk].id]; Object.values(a.sheets).forEach((sh) => { for (let r = 2; r <= sh.lastRow; r++) { const d = String(sh.getRange(r, 5).getValue()); if (!d) continue; archived++; assert.ok(d < cutoff); if (pk !== 'unknown') { const info = oraclePeriod(d).split('_')[0]; assert.strictEqual(pk, info, d + ' が ' + pk + ' 期へ'); } } }); });
    assert.strictEqual(archived, oldD);
    assert.strictEqual(sb.ev('archiveOldData()').archivedCount, 0);
    // 4) 翌日になっても（日付が進んでも）データを失わない：さらに古い行だけが追加で退避
    sb.setNow(now.getTime() + 200 * 86400000); const ar2 = sb.ev('archiveOldData()'); assert.ok(ar2.success);
    let live2 = 0; ['水戸', '高崎'].forEach((n) => { const sh = ss.sheets[n]; for (let r = 2; r <= sh.lastRow; r++) if (sh.getRange(r, 5).getValue() !== '') live2++; });
    let arch2 = 0; Object.keys(JSON.parse(sb.__props['ARCHIVE_SPREADSHEET_IDS_BY_PERIOD'] || '{}')).forEach((pk) => { const a = registry[JSON.parse(sb.__props['ARCHIVE_SPREADSHEET_IDS_BY_PERIOD'])[pk].id]; Object.values(a.sheets).forEach((sh) => { for (let r = 2; r <= sh.lastRow; r++) if (sh.getRange(r, 5).getValue() !== '') arch2++; }); });
    assert.strictEqual(live2 + arch2, total, '日付を進めたら総数が変わった');
    pass++;
  } catch (e) { fail++; errs.push(label + ' : ' + e.message.split('\n')[0]); }
}
errs.forEach((e) => console.error('  [FAIL] ' + e)); console.log('日付 ' + dates.length + ' 通り: 成功 ' + pass + ' / 失敗 ' + fail); process.exitCode = fail ? 1 : 0;