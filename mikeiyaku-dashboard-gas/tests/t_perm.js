'use strict';
// 権限の再設計の検証：店舗・エリア名はマスタのみ／スタッフ編集とCSV取込はマスタ・登録済みAL・管理者
const assert = require('assert'); const { make, Spreadsheet, registry } = require('./gas.js');
const H = ['リセール','STS','成約PAX','月','対象年月日','営業所コード','社員番号','社員名','未成約理由(大)','都市コード','種別','出発年月','旅行目的(小)','接客方法','HIS利用歴','詳細','ACT日','ACT内容','備考','記録番号','最終アクション日','対応状況','予約番号','次回ACT・進捗★手入力','相談予約No☆自動反映','名前☆自動反映','連絡先☆自動反映'];
let pass = 0, fail = 0; const check = (l, f) => { try { f(); pass++; console.log('  [OK] ' + l); } catch (e) { fail++; console.error('  [FAIL] ' + l + '\n         ' + String(e.message).split('\n').slice(0, 3).join(' / ')); } };
const SHOPS = [['025', '新宿', 'A'], ['013', '八王子', 'A'], ['027', '渋谷', 'B'], ['046', '水戸', 'C']];
const STAFF = [
  ['HQ', '9', 'マスタ太郎', 'master@c.jp', 'マスタ管理', true], ['HQ', '8', '本部AL', 'al@c.jp', 'AL', true], ['HQ', '7', '本部AL2', 'al2@c.jp', 'AL', true],
  ['025', '100', '新宿所長', 'mgrA@c.jp', '管理者', true], ['013', '110', '八王子所長', 'mgrA2@c.jp', '管理者', true], ['027', '200', '渋谷所長', 'mgrB@c.jp', '管理者', true],
  ['025', '101', '新宿一般', 'gen@c.jp', '一般', true], ['013', '111', '八王子一般', '', '一般', true], ['027', '201', '渋谷一般', '', '一般', true], ['046', '401', '水戸一般', '', '一般', true]];
const NOW = Date.UTC(2026, 10, 22, 3);
function env(user) {
  const sb = make({ user, now: NOW }); const ss = sb.__ss; ss.ownerEmail = 'owner@c.jp';
  const sm = ss.insertSheet('店舗マスタ'); sm.getRange(1, 1, 1, 4).setValues([['店番', '店舗名', '有効', 'エリア名']]); SHOPS.forEach((s) => sm.appendRow([s[0], s[1], true, s[2]]));
  const st = ss.insertSheet('スタッフマスタ'); st.getRange(1, 1, 1000, 2).setNumberFormat('@'); sm.getRange(1, 1, 1000, 1).setNumberFormat('@'); st.getRange(1, 1, 1, 6).setValues([['a', 'b', 'c', 'd', 'e', 'f']]); STAFF.forEach((r) => st.appendRow(r));
  sb.load(['InitSheet.gs', 'Code.gs']); sb.ev('createShopSheets_')(ss, SHOPS.map((s) => ({ code: s[0], name: s[1] })), sb.ev('HEADERS_MAIN'));
  SHOPS.forEach((s) => { const sh = ss.sheets[s[1]]; for (let i = 0; i < 2; i++) { const r = H.map(() => ''); r[3] = '11'; r[4] = '2026110' + (i + 1); r[5] = s[0]; r[6] = '1' + s[0]; r[7] = s[1] + '担当'; r[9] = 'C' + i; r[11] = '202701'; sh.appendRow(r); } });
  return sb;
}
const row = (sb, name) => { const st = sb.__ss.sheets['スタッフマスタ']; const v = st.getDataRange().getValues(); const i = v.findIndex((r) => r[2] === name); return i < 0 ? null : { idx: i + 1, v: v[i] }; };
const sid = (sb, name) => { const r = row(sb, name); return r ? { employeeNo: String(r.v[1]), employeeName: r.v[2] } : null; };
const upd = (sb, name, o, d, no, nm, g, role) => { const r = row(sb, name); return sb.call('updateStaffMaster', r.idx, o || r.v[0], no === undefined ? r.v[1] : no, nm || r.v[2], g === undefined ? r.v[3] : g, role || r.v[4], sid(sb, name)); };
const snapStaff = (sb) => JSON.stringify(sb.__ss.sheets['スタッフマスタ'].getDataRange().getValues());
const shopSheets = (sb) => Object.keys(sb.__ss.sheets).filter((n) => n !== '取込履歴' && n !== '取込明細'); // 取込の記録用シートは増えてよい
const snapShops = (sb) => JSON.stringify([sb.__ss.sheets['店舗マスタ'].getDataRange().getValues(), shopSheets(sb)]);

console.log('=== 権限フラグ ===');
[['master@c.jp', true, true, true], ['al@c.jp', false, true, true], ['mgrA@c.jp', false, true, true], ['gen@c.jp', false, false, false], ['nobody@c.jp', false, false, false], ['owner@c.jp', true, true, true]].forEach(([u, master, imp, edit]) => check(u + ' → マスタ' + master + '／CSV取込' + imp + '／スタッフ編集' + edit, () => {
  const c = env(u).ev('getCurrentUserContext()').context; assert.strictEqual(c.canManageMaster, master); assert.strictEqual(c.canImportCsv, imp); assert.strictEqual(c.canEditStaff, edit);
}));
check('導入直後（マスタ管理者がまだ1人もいない）は、これまでどおり誰でもマスタ相当', () => { const sb = make({ user: 'x@c.jp', now: NOW }); const ss = sb.__ss; ss.insertSheet('店舗マスタ'); ss.insertSheet('スタッフマスタ').getRange(1, 1, 1, 6).setValues([['a', 'b', 'c', 'd', 'e', 'f']]); sb.load(['InitSheet.gs', 'Code.gs']); const c = sb.ev('getCurrentUserContext()').context; assert.ok(c.canManageMaster && c.canEditStaff && c.canImportCsv); });

console.log('\n=== 店舗・エリア名はマスタのみ（AL・管理者でも不可） ===');
['al@c.jp', 'mgrA@c.jp', 'gen@c.jp', 'nobody@c.jp'].forEach((u) => check(u + '：店舗の追加・名称/エリア変更・無効化・削除・店舗一覧・修復がすべて拒否され、何も変わらない', () => {
  const sb = env(u); const b = snapShops(sb);
  assert.ok(!sb.call('addShopMaster', '777', '新店', 'X').success); assert.ok(!sb.call('renameShopMaster', '025', '新宿改', 'Z').success); assert.ok(!sb.call('renameShopMaster', '025', '新宿', 'Z').success);
  assert.ok(!sb.call('setShopActive', '025', false).success); assert.ok(!sb.call('deleteShopMaster', '025').success); assert.ok(!sb.call('getShopMasterList').success); assert.ok(!sb.call('repairShopSheetLinks', true).success);
  assert.strictEqual(snapShops(sb), b);
}));

console.log('\n=== スタッフ編集：追加 ===');
const add = (sb, o, no, nm, g, role) => sb.call('addStaffMaster', o, no, nm, g, role);
check('管理者（新宿＝Aエリア）：自エリアの店舗に「一般」「管理者」を追加できる', () => { const sb = env('mgrA@c.jp'); assert.ok(add(sb, '025', '501', '新人1', '', '一般').success); assert.ok(add(sb, '013', '502', '新人2', 'n2@c.jp', '管理者').success); });
check('管理者：AL・マスタ管理は付けられない／他エリア・本部には追加できない', () => { const sb = env('mgrA@c.jp'); const b = snapStaff(sb);
  assert.ok(!add(sb, '025', '503', 'x', 'x@c.jp', 'AL').success); assert.ok(!add(sb, '025', '504', 'x', 'x@c.jp', 'マスタ管理').success); assert.ok(!add(sb, '027', '505', 'x', '', '一般').success); assert.ok(!add(sb, '046', '506', 'x', '', '一般').success); assert.ok(!add(sb, 'HQ', '507', 'x', 'x@c.jp', 'AL').success); assert.strictEqual(snapStaff(sb), b); });
check('AL：全エリアに「一般」「管理者」「AL」を追加できる。マスタ管理と本部は追加できない', () => { const sb = env('al@c.jp'); assert.ok(add(sb, '046', '601', 'a1', '', '一般').success); assert.ok(add(sb, '027', '602', 'a2', 'a2@c.jp', '管理者').success); assert.ok(add(sb, '013', '603', 'a3', 'a3@c.jp', 'AL').success); });
check('（上の補足）ALは店舗所属スタッフにALを付けると「本部以外ではALの画面が空」ではなく、そのまま付けられる', () => { const sb = env('al@c.jp'); const r = add(sb, '013', '603', 'a3', 'a3@c.jp', 'AL'); console.log('       AL→店舗所属のAL追加:', r.success, r.error || ''); });
check('AL：マスタ管理の付与・本部所属の追加は拒否', () => { const sb = env('al@c.jp'); const b = snapStaff(sb); assert.ok(!add(sb, '025', '701', 'x', 'x@c.jp', 'マスタ管理').success); assert.ok(!add(sb, 'HQ', '702', 'x', 'x@c.jp', 'AL').success); assert.strictEqual(snapStaff(sb), b); });
['gen@c.jp', 'nobody@c.jp'].forEach((u) => check(u + '：追加・編集・削除・統合・一覧がすべて拒否され、何も変わらない', () => { const sb = env(u); const b = snapStaff(sb); const r = row(sb, '新宿一般');
  assert.ok(!add(sb, '025', '1', 'x', '', '一般').success); assert.ok(!upd(sb, '新宿一般', null, null, undefined, '改名').success); assert.ok(!sb.call('deleteStaffMaster', r.idx, sid(sb, '新宿一般')).success); assert.ok(!sb.call('mergeUnregisteredStaff', '025', '9', 'x', r.idx, sid(sb, '新宿一般')).success); assert.ok(!sb.call('getStaffMasterList').success); assert.strictEqual(snapStaff(sb), b); }));
check('マスタ管理：どれでも追加できる（本部・マスタ管理も）', () => { const sb = env('master@c.jp'); assert.ok(add(sb, 'HQ', '801', '本部新人', 'h@c.jp', 'AL').success); assert.ok(add(sb, '046', '802', 'x', 'm2@c.jp', 'マスタ管理').success); });

console.log('\n=== スタッフ編集：更新・削除 ===');
check('★自分自身の行は、AL・管理者は編集も削除もできない（行を消すと「未登録＝ALと同じ閲覧範囲」に変わってしまうため）。マスタは従来どおり', () => { ['mgrA@c.jp:新宿所長', 'al@c.jp:本部AL'].forEach((p) => { const [u, n] = p.split(':'); const sb = env(u); const b = snapStaff(sb); const r = row(sb, n); assert.ok(!sb.call('deleteStaffMaster', r.idx, sid(sb, n)).success); assert.ok(!upd(sb, n, null, null, undefined, null, '').success); assert.ok(!upd(sb, n, null, null, undefined, null, 'other@c.jp').success); assert.strictEqual(snapStaff(sb), b); }); });
check('管理者：自エリアの一般スタッフの氏名・権限を編集できる。過去データの氏名も直る', () => { const sb = env('mgrA@c.jp'); const r = upd(sb, '新宿一般', null, null, undefined, '新宿一般改'); assert.ok(r.success, JSON.stringify(r)); assert.strictEqual(row(sb, '新宿一般改').v[2], '新宿一般改'); });
check('管理者：他エリア（渋谷）・本部・AL・マスタ管理のスタッフは編集も削除もできない', () => { const sb = env('mgrA@c.jp'); const b = snapStaff(sb);
  ['渋谷一般', '渋谷所長', '水戸一般', '本部AL', 'マスタ太郎'].forEach((n) => { assert.ok(!upd(sb, n, null, null, undefined, n + '改').success, n + ' が編集できた'); const r = row(sb, n); assert.ok(!sb.call('deleteStaffMaster', r.idx, sid(sb, n)).success, n + ' が削除できた'); }); assert.strictEqual(snapStaff(sb), b); });
check('管理者：自分や他人を上の権限（AL・マスタ管理）へ上げられない／自エリア外の店舗へ異動もさせられない', () => { const sb = env('mgrA@c.jp'); const b = snapStaff(sb);
  assert.ok(!upd(sb, '新宿所長', null, null, undefined, null, undefined, 'AL').success); assert.ok(!upd(sb, '新宿所長', null, null, undefined, null, undefined, 'マスタ管理').success); assert.ok(!upd(sb, '新宿一般', null, null, undefined, null, 'g@c.jp', 'マスタ管理').success); assert.ok(!upd(sb, '新宿一般', '027').success); assert.ok(!upd(sb, '新宿一般', 'HQ').success); assert.strictEqual(snapStaff(sb), b); });
check('管理者：自エリア内の別店舗へ異動はできる。同じ権限の管理者の編集もできる', () => { const sb = env('mgrA@c.jp'); assert.ok(upd(sb, '新宿一般', '013').success); assert.ok(upd(sb, '八王子所長', null, null, undefined, '八王子所長改').success); });
check('AL：全エリアのスタッフを編集できる（一般・管理者・ALまで）が、マスタ管理と本部のスタッフは不可', () => { const sb = env('al@c.jp'); assert.ok(upd(sb, '渋谷一般', null, null, undefined, '渋谷一般改').success); assert.ok(upd(sb, '渋谷所長', null, null, undefined, null, undefined, '一般').success);
  const b = snapStaff(sb); assert.ok(!upd(sb, 'マスタ太郎', null, null, undefined, 'x').success); assert.ok(!upd(sb, '本部AL2', null, null, undefined, 'x').success); assert.ok(!upd(sb, '水戸一般', null, null, undefined, null, 'g@c.jp', 'マスタ管理').success); assert.strictEqual(snapStaff(sb), b); });
check('AL：管理者を削除できる／マスタ管理は削除できない', () => { const sb = env('al@c.jp'); const r = row(sb, '渋谷所長'); assert.ok(sb.call('deleteStaffMaster', r.idx, sid(sb, '渋谷所長')).success); const m = row(sb, 'マスタ太郎'); assert.ok(!sb.call('deleteStaffMaster', m.idx, sid(sb, 'マスタ太郎')).success); });
check('マスタ管理：従来どおりすべて編集・削除できる', () => { const sb = env('master@c.jp'); assert.ok(upd(sb, '本部AL', null, null, undefined, '本部AL改').success); assert.ok(upd(sb, '水戸一般', null, null, 'new@c.jp', 'マスタ管理').success); });
const setEmp = (sb, shop, r, no, nm) => { const sh = sb.__ss.sheets[shop]; sh.getRange(r, 7).setValue(no); sh.getRange(r, 8).setValue(nm); };
const nameAt = (sb, shop, r) => String(sb.__ss.sheets[shop].getRange(r, 8).getValue());
check('★管理者が氏名を直すと、他エリアに残る本人の過去データの氏名もそろい、個人別サマリで2人に分かれない', () => { const sb = env('mgrA@c.jp'); setEmp(sb, '新宿', 2, '101', '新宿一般'); setEmp(sb, '渋谷', 2, '101', '新宿一般');
  assert.ok(upd(sb, '新宿一般', null, null, undefined, '新宿一般改').success); assert.strictEqual(nameAt(sb, '渋谷', 2), '新宿一般改'); assert.strictEqual(nameAt(sb, '新宿', 2), '新宿一般改'); assert.strictEqual(nameAt(sb, '渋谷', 3), '渋谷担当', '別人の行が変わった');
  sb.__user = 'master@c.jp'; const e = Array.from(sb.call('getEmployeeSummary', '47_first_half').employees).filter((x) => /新宿一般/.test(x.employeeName)); assert.strictEqual(e.length, 1); assert.strictEqual(e[0].stats['未成約数'], 2); });
check('管理者が氏名と所属を同時に変えても、他エリアの行は移動しない（氏名だけそろう）', () => { const sb = env('mgrA@c.jp'); setEmp(sb, '新宿', 2, '101', '新宿一般'); setEmp(sb, '渋谷', 2, '101', '新宿一般'); const n = sb.__ss.sheets['渋谷'].lastRow;
  assert.ok(upd(sb, '新宿一般', '013', null, undefined, '新宿一般改').success); assert.strictEqual(sb.__ss.sheets['渋谷'].lastRow, n); assert.strictEqual(nameAt(sb, '渋谷', 2), '新宿一般改'); assert.strictEqual(Number(sb.__ss.sheets['渋谷'].getRange(2, 6).getValue()), 27); assert.strictEqual(sb.__ss.sheets['新宿'].lastRow, 2, '範囲内の行は移動するはず'); });
check('★悪用防止：社員番号を他エリアの人の番号に変えてから氏名を直しても、その人の過去データは変わらない', () => { const sb = env('mgrA@c.jp'); setEmp(sb, '渋谷', 2, '201', '渋谷一般');
  upd(sb, '新宿一般', null, null, '201'); upd(sb, '新宿一般', null, null, undefined, '乗っ取り'); assert.strictEqual(nameAt(sb, '渋谷', 2), '渋谷一般');
  upd(sb, '乗っ取り', null, null, undefined, '渋谷一般'); const st = sb.__ss.sheets['スタッフマスタ'].getDataRange().getValues(); const mine = st.findIndex((r) => r[2] === '渋谷一般' && r[0] === '025') + 1; assert.ok(mine > 0, '前提');
  sb.call('updateStaffMaster', mine, '025', '201', '乗っ取り2', '', '一般', { employeeNo: '201', employeeName: '渋谷一般' }); assert.strictEqual(nameAt(sb, '渋谷', 2), '渋谷一般', '同名にそろえてからの変更で書き換わった'); });
check('★悪用防止：スタッフマスタに未登録の人の番号に変えてから氏名を直しても、他エリアの別人の過去データは変わらない', () => { const sb = env('mgrA@c.jp'); setEmp(sb, '渋谷', 2, '7777', '謎の人'); assert.ok(upd(sb, '新宿一般', null, null, '7777').success); assert.ok(upd(sb, '新宿一般', null, null, undefined, '乗っ取り').success); assert.strictEqual(nameAt(sb, '渋谷', 2), '謎の人'); });
check('管理者の統合では、他エリアの行は変わらない', () => { const sb = env('mgrA@c.jp'); setEmp(sb, '渋谷', 2, '7777', '謎の人'); setEmp(sb, '新宿', 2, '7777', '謎の人'); const t = row(sb, '新宿一般'); assert.ok(sb.call('mergeUnregisteredStaff', '025', '7777', '謎の人', t.idx, sid(sb, '新宿一般')).success); assert.strictEqual(nameAt(sb, '新宿', 2), '新宿一般'); assert.strictEqual(nameAt(sb, '渋谷', 2), '謎の人'); });
check('統合（未登録スタッフ→登録済み）：範囲内のみ。範囲外の統合元・統合先は拒否', () => { const sb = env('mgrA@c.jp'); const t = row(sb, '新宿一般'); const o = row(sb, '渋谷一般'); const b = snapStaff(sb);
  assert.ok(!sb.call('mergeUnregisteredStaff', '027', '9', '渋谷の人', t.idx, sid(sb, '新宿一般')).success, '範囲外の統合元'); assert.ok(!sb.call('mergeUnregisteredStaff', '025', '9', '新宿の人', o.idx, sid(sb, '渋谷一般')).success, '範囲外の統合先'); assert.ok(sb.call('mergeUnregisteredStaff', '025', '9999', '新宿の人', t.idx, sid(sb, '新宿一般')).success); assert.strictEqual(snapStaff(sb), b); });

console.log('\n=== スタッフ一覧の見え方 ===');
check('管理者：自エリアのスタッフだけ見え（本部・他エリアは出ない）、編集できる行にeditableが付く。付けられる権限は一般・管理者', () => { const sb = env('mgrA@c.jp'); const r = sb.call('getStaffMasterList'); assert.ok(r.success);
  const names = r.staff.map((s) => s.employeeName).sort(); assert.deepStrictEqual(Array.from(names), ['八王子一般', '八王子所長', '新宿一般', '新宿所長'].sort()); assert.deepStrictEqual(Array.from(r.staff.filter((s) => !s.editable).map((s) => s.employeeName)), ['新宿所長'], '自分自身の行だけ編集不可'); assert.deepStrictEqual(Array.from(r.assignableRoles), ['一般', '管理者']); assert.deepStrictEqual(Array.from(r.shops.map((s) => s.name)).sort(), ['八王子', '新宿'].sort());
  assert.ok(!JSON.stringify(r).includes('master@c.jp') && !JSON.stringify(r).includes('渋谷') && !JSON.stringify(r).includes('本部')); });
check('AL：本部以外の全員が見える。マスタ管理でない行はeditable。付けられる権限は一般・管理者・AL', () => { const sb = env('al@c.jp'); const r = sb.call('getStaffMasterList'); assert.ok(r.success); assert.ok(!r.staff.some((s) => s.officeCode === 'HQ')); assert.deepStrictEqual(Array.from(r.assignableRoles), ['一般', '管理者', 'AL']); assert.strictEqual(r.shops.length, 4); assert.ok(!JSON.stringify(r).includes('master@c.jp')); });
check('マスタ管理：全員（本部含む）が見え、付けられる権限は4つ', () => { const sb = env('master@c.jp'); const r = sb.call('getStaffMasterList'); assert.strictEqual(r.staff.length, STAFF.length); assert.deepStrictEqual(Array.from(r.assignableRoles), ['一般', '管理者', 'AL', 'マスタ管理']); });
check('未登録スタッフの一覧：管理者は自エリアの店舗の実績だけ', () => { const sb = env('mgrA@c.jp'); const r = sb.call('getStaffMasterList'); const offices = new Set(r.unregistered.map((u) => u.officeName)); offices.forEach((o) => assert.ok(['新宿', '八王子'].indexOf(o) !== -1, o)); });
check('一人のスタッフ（エリア未設定の店舗の管理者）は自店舗のスタッフだけ', () => { const sb = env('mgrN@c.jp'); sb.__ss.sheets['店舗マスタ'].appendRow(['099', '無エリア店', true, '']); sb.__ss.sheets['スタッフマスタ'].appendRow(['099', '300', '無エリア所長', 'mgrN@c.jp', '管理者', true]); sb.__ss.sheets['スタッフマスタ'].appendRow(['099', '301', '無エリア一般', '', '一般', true]);
  const r = sb.call('getStaffMasterList'); assert.deepStrictEqual(Array.from(r.staff.map((s) => s.employeeName)).sort(), ['無エリア一般', '無エリア所長'].sort()); });

console.log('\n=== CSV取込 ===');
const CSV = (rows) => '対象年月日,営業所コード,営業所名,エリア名,社員番号,社員名,都市コード,出発年月\n' + rows.map((r) => r.join(',')).join('\n') + '\n';
const rowsAll = [['20261110', '025', '新宿', 'A', '101', '新宿一般', 'AKJ', '202701'], ['20261111', '013', '八王子', 'A', '111', '八王子一般', 'BKK', '202701'], ['20261112', '027', '渋谷', 'B', '201', '渋谷一般', 'CDG', '202701'], ['20261113', '046', '水戸', 'C', '401', '水戸一般', 'HNL', '202701'], ['20261114', '777', '未登録店', 'Z', '900', '謎の人', 'SIN', '202701']];
const countRows = (sb, n) => { let k = 0; const sh = sb.__ss.sheets[n]; for (let i = 2; i <= sh.lastRow; i++) if (String(sh.getRange(i, 10).getValue()).match(/^(AKJ|BKK|CDG|HNL|SIN)$/)) k++; return k; };
check('管理者：自エリア（新宿・八王子）の行だけ取り込み、他エリア・店舗マスタに無い店番の行はスキップして件数を報告。店舗マスタは一切変わらない', () => { const sb = env('mgrA@c.jp'); const b = snapShops(sb); const r = sb.call('importUncontractedCsv', CSV(rowsAll));
  assert.ok(r.success, JSON.stringify(r)); assert.strictEqual(r.importedCount, 2); assert.strictEqual(r.skippedOutOfScopeCount, 2); assert.strictEqual(r.skippedUnregisteredShopCount, 1); assert.ok(/777/.test(r.unregisteredShopCodes[0]));
  assert.strictEqual(countRows(sb, '新宿'), 1); assert.strictEqual(countRows(sb, '八王子'), 1); assert.strictEqual(countRows(sb, '渋谷'), 0); assert.strictEqual(countRows(sb, '水戸'), 0); assert.strictEqual(snapShops(sb), b, '店舗マスタ・シート構成が変わった'); });
check('管理者：CSVのエリア名が店舗マスタと違っても、エリア名は書き換わらない（マスタが取り込めば書き換わる）', () => { const sb = env('mgrA@c.jp'); sb.call('importUncontractedCsv', CSV([['20261110', '025', '新宿', '全然別のエリア', '101', '新宿一般', 'AKJ', '202701']])); assert.strictEqual(sb.__ss.sheets['店舗マスタ'].getRange(2, 4).getValue(), 'A');
  const m = env('master@c.jp'); m.call('importUncontractedCsv', CSV([['20261110', '025', '新宿', '全然別のエリア', '101', '新宿一般', 'AKJ', '202701']])); assert.strictEqual(m.__ss.sheets['店舗マスタ'].getRange(2, 4).getValue(), '全然別のエリア'); });
check('AL：全エリアの登録済み店舗の行を取り込む。店舗マスタに無い店番はスキップ（店舗を勝手に作らない）', () => { const sb = env('al@c.jp'); const b = snapShops(sb); const r = sb.call('importUncontractedCsv', CSV(rowsAll)); assert.ok(r.success && r.importedCount === 4 && r.skippedUnregisteredShopCount === 1 && r.skippedOutOfScopeCount === 0, JSON.stringify(r)); assert.strictEqual(snapShops(sb), b); });
check('マスタ管理：従来どおり未登録の店番は店舗として自動登録され、全行を取り込む', () => { const sb = env('master@c.jp'); const r = sb.call('importUncontractedCsv', CSV(rowsAll)); assert.ok(r.success && r.importedCount === 5, JSON.stringify(r)); });
check('スタッフの自動登録：管理者が取り込むと範囲内の人だけが登録され、範囲外の人は登録されない', () => { const sb = env('mgrA@c.jp'); sb.call('importUncontractedCsv', CSV([['20261110', '025', '新宿', 'A', '555', '新顔A', 'AKJ', '202701'], ['20261111', '027', '渋谷', 'B', '556', '新顔B', 'BKK', '202701']])); assert.ok(row(sb, '新顔A')); assert.strictEqual(row(sb, '新顔B'), null); assert.strictEqual(row(sb, '新顔A').v[4], '一般'); });
['gen@c.jp', 'nobody@c.jp'].forEach((u) => check(u + '：CSV取込（CSV・Excel）は拒否され、何も変わらない', () => { const sb = env(u); const b = snapShops(sb); const sBefore = snapStaff(sb); assert.ok(!sb.call('importUncontractedCsv', CSV(rowsAll)).success); assert.ok(!sb.call('importUncontractedWorkbook', 'AAAA', 'a.xlsx', 'x').success); assert.strictEqual(snapShops(sb), b); assert.strictEqual(snapStaff(sb), sBefore); }));
check('データシートがまだ無い店舗（店舗マスタに追加しただけ）の行は、AL・管理者の取込ではスキップ（シートを作るのはマスタ）', () => { const sb = env('al@c.jp'); sb.__ss.sheets['店舗マスタ'].appendRow(['555', '新店', true, 'A']); const names = shopSheets(sb).length; const r = sb.call('importUncontractedCsv', CSV([['20261110', '555', '新店', 'A', '1', 'x', 'AKJ', '202701'], ['20261110', '025', '新宿', 'A', '101', '新宿一般', 'BKK', '202701']])); assert.ok(r.success && r.importedCount === 1 && r.skippedUnregisteredShopCount === 1, JSON.stringify(r)); assert.strictEqual(shopSheets(sb).length, names); });
check('メールの一括登録・アーカイブ・全件削除・重複削除・戻す・初期セットアップはAL・管理者でも拒否（マスタのみ）', () => { ['al@c.jp', 'mgrA@c.jp'].forEach((u) => { const sb = env(u); const b = snapStaff(sb) + snapShops(sb);
  assert.ok(!sb.call('importStaffEmails', '担当者NO,メール\n101,x@y.jp\n', false).success); assert.ok(!sb.call('archiveOldData').success); assert.ok(!sb.call('clearAllImportedData', '全件削除').success); assert.ok(!sb.call('removeDuplicateRows', false).success); assert.ok(!sb.call('restoreArchivedPeriod', 46, true).success); assert.ok(!sb.call('runInitialSetup').success); assert.ok(!sb.call('mergePlaceholderShops').success); assert.strictEqual(snapStaff(sb) + snapShops(sb), b); }); });

console.log('\n=== 権限昇格のファジング（AL・管理者が、スタッフ編集系を乱打しても越えられない） ===');
let seed = 4242; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); const pick = (a) => a[Math.floor(rnd() * a.length)];
['mgrA@c.jp', 'mgrB@c.jp', 'al@c.jp'].forEach((u) => check(u + '：600回の乱打でも、マスタ管理の付与・本部の変更・範囲外/上位スタッフの変更が一度も起きない', () => {
  const sb = env(u); const names = STAFF.map((s) => s[2]).concat(['新人X', '新人Y']); const actorRank = { 'mgrA@c.jp': 1, 'mgrB@c.jp': 1, 'al@c.jp': 2 }[u];
  for (let i = 0; i < 600; i++) {
    const k = Math.floor(rnd() * 5); const n = pick(names); const r = row(sb, n); const office = pick(['025', '013', '027', '046', 'HQ', '999', '']); const role = pick(['一般', '管理者', 'AL', 'マスタ管理', '不明']); const mail = pick(['', 'a@c.jp', 'master@c.jp', 'zzz' + i + '@c.jp']);
    try {
      if (k === 0) add(sb, office, String(900 + i), pick(names) + i, mail, role);
      else if (k === 1 && r) sb.call('updateStaffMaster', r.idx, office, r.v[1], pick([n, n + '改']), mail, role, sid(sb, n));
      else if (k === 2 && r) sb.call('deleteStaffMaster', r.idx, sid(sb, n));
      else if (k === 3 && r) sb.call('mergeUnregisteredStaff', office, String(i), 'x', r.idx, sid(sb, n));
      else sb.call('getStaffMasterList');
    } catch (e) { /* 例外で止まっても書き込まれていなければよい */ }
  }
  const final = sb.__ss.sheets['スタッフマスタ'].getDataRange().getValues().slice(1).filter((r) => r[2] !== '');
  const original = STAFF.reduce((m, r) => { m[r[2]] = r; return m; }, {});
  // マスタ管理は元の1人から増えていない／変わっていない
  assert.strictEqual(final.filter((r) => r[4] === 'マスタ管理').length, 1); assert.deepStrictEqual(Array.from(final.find((r) => r[4] === 'マスタ管理')).slice(0, 5), STAFF[0].slice(0, 5));
  // 本部の人は、元のまま（追加も変更もない）
  const hq = (r) => String(r[0]) === 'HQ'; assert.deepStrictEqual(final.filter(hq).map((r) => r.slice(0, 5).join('|')).sort(), STAFF.filter(hq).map((r) => r.slice(0, 5).join('|')).sort());
  // 新しく追加された人・書き換えられた人は、すべて自分の範囲内かつ自分以下の権限
  const area = { 'mgrA@c.jp': ['025', '013'], 'mgrB@c.jp': ['027'], 'al@c.jp': ['025', '013', '027', '046'] }[u];
  final.forEach((r) => { const o = original[r[2]]; const changed = !o || r.slice(0, 5).join('|') !== o.slice(0, 5).join('|'); if (!changed) return; assert.ok(area.indexOf(String(r[0]).padStart(3, '0')) !== -1 || String(r[0]) === '', '範囲外の所属に: ' + r.slice(0, 5)); assert.ok(['一般', '管理者', 'AL'].indexOf(r[4]) !== -1 && ({ '一般': 0, '管理者': 1, 'AL': 2 })[r[4]] <= actorRank, '上位の権限が付いた: ' + r.slice(0, 5)); });
  // 元からいた人のうち、範囲外・上位の人は無傷
  STAFF.forEach((s) => { const inScope = area.indexOf(s[0]) !== -1; const rank = { '一般': 0, '管理者': 1, 'AL': 2, 'マスタ管理': 3 }[s[4]]; if (inScope && rank <= actorRank) return; const now = final.find((r) => r[2] === s[2]); assert.ok(now && now.slice(0, 5).join('|') === s.slice(0, 5).join('|'), '変更/削除された: ' + s[2]); });
}));
console.log('\n合計 成功 ' + pass + ' / 失敗 ' + fail); process.exitCode = fail ? 1 : 0;
