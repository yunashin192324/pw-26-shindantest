'use strict';
// 角度2：権限の総当たり。全公開関数（google.script.runから呼べる＝末尾が_でない関数）×全ロールに、敵対的な引数を渡し、
// スプレッドシート全体（全シート・全セル・スクリプトプロパティ・作成されたファイル）の差分で「許されない書き込み」を検出する。
const assert = require('assert'); const fs = require('fs');
const { make, registry } = require('./gas.js');
const H = ['リセール','STS','成約PAX','月','対象年月日','営業所コード','社員番号','社員名','未成約理由(大)','都市コード','種別','出発年月','旅行目的(小)','接客方法','HIS利用歴','詳細','ACT日','ACT内容','備考','記録番号','最終アクション日','対応状況','予約番号','次回ACT・進捗★手入力','相談予約No☆自動反映','名前☆自動反映','連絡先☆自動反映'];
const y = 2026;
const SHOPS = [['025', '新宿', 'A'], ['013', '八王子', 'A'], ['027', '渋谷', 'B'], ['046', '水戸', 'C']];
const STAFF = [['HQ', '9', 'マスタ', 'master@c.jp', 'マスタ管理', true], ['HQ', '8', 'AL', 'al@c.jp', 'AL', true], ['025', '100', 'A所長', 'mgr@c.jp', '管理者', true], ['025', '101', 'A一般', 'gen@c.jp', '一般', true], ['013', '102', '八王子一般', '', '一般', true], ['027', '201', '渋谷一般', '', '一般', true], ['046', '401', '水戸一般', 'mito@c.jp', '一般', false]];
function env(user, web) {
  const sb = make({ user, now: Date.UTC(2026, 11, 22, 3) }); sb.__web = !!web; const ss = sb.__ss; ss.ownerEmail = 'owner@c.jp';
  const sm = ss.insertSheet('店舗マスタ'); sm.getRange(1, 1, 1, 4).setValues([['店番', '店舗名', '有効', 'エリア名']]); SHOPS.forEach((s) => sm.appendRow([s[0], s[1], true, s[2]]));
  const st = ss.insertSheet('スタッフマスタ'); st.getRange(1, 1, 1, 6).setValues([['a', 'b', 'c', 'd', 'e', 'f']]); STAFF.forEach((r) => st.appendRow(r));
  sb.load(['InitSheet.gs', 'Code.gs']); sb.ev('createShopSheets_')(ss, SHOPS.map((s) => ({ code: s[0], name: s[1] })), sb.ev('HEADERS_MAIN'));
  SHOPS.forEach((s) => { const sh = ss.sheets[s[1]]; for (let i = 0; i < 4; i++) { const r = H.map(() => ''); r[3] = '06'; r[4] = i === 3 ? '20180101' : y + '060' + (1 + i); r[5] = s[0]; r[6] = '1' + s[0]; r[7] = s[1] + '担当'; r[9] = 'C' + i; r[11] = y + '12'; sh.appendRow(r); } });
  ss.insertSheet('AI分析レポート').appendRow(['保存日時', '作成者', '対象範囲', '本文']); ss.sheets['AI分析レポート'].appendRow(['t', 'a', '全店舗 / 全期間', '機密レポート']);
  return sb;
}
const snap = (sb) => { const o = {}; for (const id of Object.keys(registry)) { const ssx = registry[id]; for (const n of Object.keys(ssx.sheets)) { const sh = ssx.sheets[n]; o[id + '/' + n] = JSON.stringify([...sh.cells.entries()].filter(([, x]) => x.v !== '' || x.f).sort()); } } o.__props = JSON.stringify(sb.__props); o.__files = Object.keys(registry).length; return o; };
const diff = (a, b) => Object.keys(Object.assign({}, a, b)).filter((k) => a[k] !== b[k]);
// 公開関数の分類
const src = fs.readFileSync('/home/user/pw-26-shindantest/mikeiyaku-dashboard-gas/Code.gs', 'utf8') + fs.readFileSync('/home/user/pw-26-shindantest/mikeiyaku-dashboard-gas/InitSheet.gs', 'utf8');
const publicFns = [...src.matchAll(/^function ([A-Za-z0-9]+)\(/gm)].map((m) => m[1]);
const READ = ['doGet', 'include', 'getCurrentUserContext', 'getMetaMasters', 'getAvailablePeriods', 'getDashboardData', 'getDashboardPlan', 'getDashboardChunk', 'getEmployeeSummary', 'getActiveStaffForSelection', 'getServerVersion', 'getSetupStatus', 'getAiReports'];
const MASTER_ONLY = ['getRestorableArchives', 'restoreArchivedPeriod', 'repairShopSheetLinks', 'removeDuplicateRows', 'archiveOldData', 'getArchivePreview', 'mergePlaceholderShops', 'clearAllImportedData', 'runInitialSetup', 'getShopMasterList', 'addShopMaster', 'renameShopMaster', 'setShopActive', 'deleteShopMaster', 'importStaffEmails', 'saveAiReport', 'clearAiReports'];
const STAFF_EDIT_FNS = ['getImportHistory', 'undoImport', 'importUncontractedCsv', 'importUncontractedWorkbook', 'getStaffMasterList', 'addStaffMaster', 'updateStaffMaster', 'mergeUnregisteredStaff', 'deleteStaffMaster']; // マスタ・登録済みAL・管理者のみ
const SCOPED_WRITE = ['updateCellValue', 'saveRowChanges', 'addUncontractedData'];
const MENU_ONLY = ['showAccessDiagnosis', 'registerMyselfAsMaster', 'buildAiAnalysisSheetFromMenu', 'setupAllSheets', 'onOpen'];
let pass = 0, fail = 0; const check = (l, f) => { try { f(); pass++; } catch (e) { fail++; console.error('  [FAIL] ' + l + '\n         ' + e.message.split('\n').slice(0, 3).join(' / ')); } };
check('分類が全公開関数を網羅している（新しい公開関数が追加されたら、このテストが気づく）', () => { const known = READ.concat(MASTER_ONLY, STAFF_EDIT_FNS, SCOPED_WRITE, MENU_ONLY); const unknown = publicFns.filter((f) => known.indexOf(f) === -1 && !/_$/.test(f)); assert.deepStrictEqual(unknown.filter((f) => !['getAccessDiagnosis_'].includes(f)), [], '未分類の公開関数'); const missing = known.filter((f) => publicFns.indexOf(f) === -1); assert.deepStrictEqual(missing, [], '存在しない関数を分類している'); });
const HOSTILE = [[], ['新宿'], ['水戸', 2, '詳細', 'x'], [{ sheetName: '渋谷' }], ['全店舗', '本文'], [2, 'HQ', '1', 'h', 'h@c.jp', 'マスタ管理'], ['999', '悪店', 'Z'], [9999], ['x@c.jp', 'y'], ['担当者NO,メール\n100,evil@c.jp\n', false], ['対象年月日,営業所コード,営業所名\n20260801,777,悪店\n'], [true], [null, null]];
// A: マスタ以外のロール（ウェブ）：マスタ専用関数・メニュー専用関数は何も変えず、読み取りは範囲外を返さない
['al@c.jp', 'mgr@c.jp', 'gen@c.jp', 'stranger@c.jp', ''].forEach((user) => check('[' + (user || '匿名') + '] マスタ専用・メニュー専用の全関数×敵対的引数 → 全シート・プロパティ・ファイルが1セルも変わらない', () => {
  const sb = env(user, true); const before = snap(sb);
  MASTER_ONLY.concat(MENU_ONLY).forEach((fn) => HOSTILE.forEach((args) => { let r; try { r = sb.call(fn, ...JSON.parse(JSON.stringify(args))); } catch (e) { r = { thrown: e.message }; }
    if (['onOpen', 'showAccessDiagnosis', 'registerMyselfAsMaster', 'buildAiAnalysisSheetFromMenu', 'setupAllSheets'].includes(fn)) assert.ok(r && r.thrown, fn + ' がウェブから実行できてしまう'); else assert.ok(!r || r.success === false || r.ok === false, fn + ' が通った: ' + JSON.stringify(r).slice(0, 120)); }));
  const ch = diff(before, snap(sb)); assert.deepStrictEqual(ch, [], '変更された: ' + ch.join(', '));
}));

['gen@c.jp', 'stranger@c.jp', ''].forEach((user) => check('[' + (user || '匿名') + '] スタッフ編集・CSV取込系の全関数×敵対的引数 → 全シート・プロパティ・ファイルが1セルも変わらない', () => {
  const sb = env(user, true); const before = snap(sb);
  STAFF_EDIT_FNS.forEach((fn) => HOSTILE.forEach((args) => { let r; try { r = sb.call(fn, ...JSON.parse(JSON.stringify(args))); } catch (e) { r = { thrown: e.message }; } assert.ok(!r || r.success === false || r.thrown, fn + ' が通った: ' + JSON.stringify(r).slice(0, 120)); }));
  const ch = diff(before, snap(sb)); assert.deepStrictEqual(ch, [], '変更された: ' + ch.join(', '));
}));
// B: マスタは実行できるが、メニュー専用関数はウェブから実行できない
check('[マスタ] メニュー専用関数は、マスタ管理者でもウェブからは実行できず何も変えない', () => { const sb = env('master@c.jp', true); const b = snap(sb); MENU_ONLY.forEach((fn) => { let t; try { sb.call(fn); } catch (e) { t = e; } assert.ok(t, fn); }); assert.deepStrictEqual(diff(b, snap(sb)), []); });
// C: 範囲付き書き込みは範囲外に一切届かない。範囲内の行だけが変わりうる。
const IN_SCOPE = { 'gen@c.jp': ['新宿'], 'mgr@c.jp': ['新宿', '八王子'], 'stranger@c.jp': ['新宿', '八王子', '渋谷', '水戸'], 'al@c.jp': ['新宿', '八王子', '渋谷', '水戸'] };
Object.keys(IN_SCOPE).forEach((user) => check('[' + user + '] 書き込み系 ×全シート×全行を狙う → 範囲外シート・マスタ・レポートは不変', () => {
  const sb = env(user, true); const ss = sb.__ss; const prot = Object.keys(registry).length; const before = snap(sb);
  ['新宿', '八王子', '渋谷', '水戸', '店舗マスタ', 'スタッフマスタ', 'AI分析レポート', '存在しない'].forEach((n) => { for (let r = 1; r <= 6; r++) { const sh = ss.sheets[n]; const id = (sh && r <= sh.lastRow && n.length <= 3) ? [4, 5, 6, 7, 12].reduce((o, c, i) => (o[['対象年月日', '営業所コード', '社員番号', '都市コード', '出発年月'][i]] = sh.getRange(r, c === 12 ? 12 : c).getValue(), o), {}) : null;
      const idn = id ? { '対象年月日': sh.getRange(r, 5).getValue(), '営業所コード': sh.getRange(r, 6).getValue(), '社員番号': sh.getRange(r, 7).getValue(), '都市コード': sh.getRange(r, 10).getValue(), '出発年月': sh.getRange(r, 12).getValue() } : null;
      sb.call('updateCellValue', n, r, '詳細', 'HACK', idn); sb.call('saveRowChanges', [{ sheetName: n, rowIndex: r, __identity: idn, '詳細': 'HACK', 'ACT内容': 'HACK' }]); } });
  for (let k = 2; k < 12; k++) sb.call('addUncontractedData', { '対象年月日': '20260901', '詳細': 'HACK' }, k, null);
  const after = snap(sb); const changed = diff(before, after).map((k) => k.split('/').slice(1).join('/'));
  const allowed = IN_SCOPE[user]; changed.forEach((n) => assert.ok(allowed.indexOf(n) !== -1, '範囲外/保護対象が書き換わった: ' + n));
  assert.strictEqual(Object.keys(registry).length, prot, 'ファイルが増えた');
}));
// D: 読み取りのカナリア：範囲外の文字列が戻り値に出ない（getAiReports/ctx/meta/dashboard/employee/staff）
check('[gen] 読み取り系の戻り値に、範囲外の店舗名・メール・レポート本文が出ない', () => {
  const sb = env('gen@c.jp', true); const out = JSON.stringify([sb.call('getCurrentUserContext'), sb.call('getMetaMasters'), sb.call('getDashboardData'), sb.call('getDashboardPlan'), sb.call('getActiveStaffForSelection'), sb.call('getAiReports', 50), sb.call('getEmployeeSummary', '46_first_half'), sb.call('getAvailablePeriods')]);
  ['八王子', '渋谷', '水戸', 'al@c.jp', 'master@c.jp', 'mgr@c.jp', '機密レポート', '水戸担当', '渋谷担当'].forEach((w) => assert.ok(out.indexOf(w) === -1, '漏洩: ' + w));
});
console.log('合計 成功 ' + pass + ' / 失敗 ' + fail); process.exitCode = fail ? 1 : 0;