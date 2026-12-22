'use strict';
const assert=require('assert');const fs=require('fs');const {make,registry,Spreadsheet,BASE}=require('./gas.js');
const H=['リセール','STS','成約PAX','月','対象年月日','営業所コード','社員番号','社員名','未成約理由(大)','都市コード','種別','出発年月','旅行目的(小)','接客方法','HIS利用歴','詳細','ACT日','ACT内容','備考','記録番号','最終アクション日','対応状況','予約番号','次回ACT・進捗★手入力','相談予約No☆自動反映','名前☆自動反映','連絡先☆自動反映'];
let pass=0,fail=0;const check=(l,f)=>{try{f();pass++;console.log('  [OK] '+l)}catch(e){fail++;console.error('  [FAIL] '+l+'\n         '+e.message.split('\n')[0])}};
const NOW=Date.UTC(2026,10,16,3);
function build(){ // 前の版（当期のみ）で46期をアーカイブ済みにした状態を作る
  const ss=new Spreadsheet('main');ss.ownerEmail='owner@c.jp';const props={};
  const old=make({ss,props,user:'master@c.jp',now:NOW});old.loadText(fs.readFileSync(BASE+'InitSheet.gs','utf8'),'InitSheet.gs');old.loadText(fs.readFileSync(BASE+'Code.gs','utf8').replace("const RETENTION_MODE = 'FISCAL_YEAR_AND_PREVIOUS';","const RETENTION_MODE = 'FISCAL_YEAR';"),'Code.gs');
  old.ev('buildAllSheets_')();ss.sheets['スタッフマスタ'].appendRow(['HQ','9','M','master@c.jp','マスタ管理',true]);
  const mk=(sheet,d,i,code)=>{const r=H.map(()=>'');r[3]=d.slice(4,6);r[4]=d;r[5]=code;r[6]='1';r[7]='甲';r[9]='C'+i;r[11]='202701';r[15]=sheet+d;return r};
  [['水戸コムボックス310','046'],['高崎オーパ','051']].forEach(([n,code])=>{const sh=ss.sheets[n];[['20250801',1],['20251201',2],['20260601',3],['20261031',4],['20261105',5],['20261115',6]].forEach(([d,i])=>sh.appendRow(mk(n,d,i,code)))});
  const ar=old.ev('archiveOldData()');assert.ok(ar.success);
  return {ss,props,old,archived:ar.archivedCount};
}
const newSb=(ss,props,user)=>{const sb=make({ss,props,user:user||'master@c.jp',now:NOW});sb.load(['InitSheet.gs','Code.gs']);return sb};
const vis=(sb,fy)=>{let n=0;sb.ev('getDashboardPlan')(fy).groups.forEach(g=>{n+=sb.call('getDashboardChunk',Array.from(g),false,fy).count});return n};
check('前提：旧版で退避済み（45期下期1件・46期3件が各店舗ぶん）で、画面は47期の2件×2店舗だけ',()=>{const {old,archived}=build();assert.strictEqual(archived,8);assert.strictEqual(vis(old),4)});
check('新版：退避済みの46期は「戻せる」、45期は「戻せない」と一覧に出る',()=>{const {ss,props}=build();const sb=newSb(ss,props);const r=sb.call('getRestorableArchives');assert.ok(r.success);const m={};r.archives.forEach(a=>m[a.periodNumber]=a.restorable);assert.deepStrictEqual(m,{46:true,45:false});assert.ok(r.archives[0].url)});
check('★確認（apply=false）は何も変えず件数だけ返す。実行すると46期が店舗のシートに戻り、アーカイブ側からは取り除かれる',()=>{
  const {ss,props}=build();const sb=newSb(ss,props);const shop=ss.sheets['水戸コムボックス310'];const before=shop.getLastRow();
  const p=sb.call('restoreArchivedPeriod',46,false);assert.ok(p.success&&p.found&&p.restoredCount===6&&!p.applied,JSON.stringify(p));assert.strictEqual(shop.getLastRow(),before);
  assert.strictEqual(vis(sb,46),0);
  const r=sb.call('restoreArchivedPeriod',46,true);assert.ok(r.success&&r.restoredCount===6,JSON.stringify(r));
  assert.strictEqual(vis(sb),4);assert.strictEqual(vis(sb,46),6,'前期の表示に6件');assert.strictEqual(shop.getLastRow()-1,2+3);
  const arch=registry[JSON.parse(props['ARCHIVE_SPREADSHEET_IDS_BY_PERIOD'])['46'].id];Object.values(arch.sheets).forEach(s=>assert.strictEqual(s.getLastRow(),1,'アーカイブ側に残っている: '+s.getName()));
  // 戻した行は元と同じ内容（先頭0・日付が崩れない）
  const row=[];for(let r2=2;r2<=shop.getLastRow();r2++)if(String(shop.getRange(r2,5).getValue())==='20251201')row.push(shop.getRange(r2,1,1,27).getValues()[0]);assert.strictEqual(row.length,1);assert.strictEqual(row[0][5],'046');assert.strictEqual(String(row[0][15]),'水戸コムボックス31020251201');
  // 以後のアーカイブ実行でも、46期は退避されない（表示範囲内）
  const a2=sb.call('archiveOldData');assert.ok(a2.success);assert.strictEqual(a2.archivedCount,0);assert.strictEqual(vis(sb,46),6);
  // 2回目は何も戻さない
  const r2=sb.call('restoreArchivedPeriod',46,true);assert.strictEqual(r2.restoredCount,0);assert.strictEqual(vis(sb,46),6);
});
check('45期（表示範囲の外）は戻せず、理由を返す。データは動かない',()=>{const {ss,props}=build();const sb=newSb(ss,props);const r=sb.call('restoreArchivedPeriod',45,true);assert.ok(!r.success&&/外/.test(r.error),JSON.stringify(r));assert.strictEqual(vis(sb,46),0)});
check('すでに店舗のシートに同じ相談（キーが同じ）があるときは、上書きも重複もせず、内容が違うものはアーカイブに残す',()=>{
  const {ss,props}=build();const sb=newSb(ss,props);const shop=ss.sheets['水戸コムボックス310'];
  const r0=H.map(()=>'');r0[3]='12';r0[4]='20251201';r0[5]='046';r0[6]='1';r0[7]='甲';r0[9]='C2';r0[11]='202701';r0[15]='手で入れ直した別の内容';shop.appendRow(r0);
  const r=sb.call('restoreArchivedPeriod',46,true);assert.ok(r.success);assert.strictEqual(r.keptDifferent,1);let n=0;for(let i=2;i<=shop.getLastRow();i++)if(String(shop.getRange(i,5).getValue())==='20251201')n++;assert.strictEqual(n,1,'重複した');
  const arch=registry[JSON.parse(props['ARCHIVE_SPREADSHEET_IDS_BY_PERIOD'])['46'].id];assert.strictEqual(arch.sheets['水戸コムボックス310'].getLastRow()-1,1,'内容が違う行はアーカイブに残す');
});
check('マスタ管理者以外は一覧も実行も拒否',()=>{const {ss,props}=build();ss.sheets['スタッフマスタ'].appendRow(['046','5','一般','gen@c.jp','一般',true]);const sb=newSb(ss,props,'gen@c.jp');assert.ok(!sb.call('getRestorableArchives').success);assert.ok(!sb.call('restoreArchivedPeriod',46,true).success);assert.ok(!sb.call('restoreArchivedPeriod',46,false).success);assert.strictEqual(vis(newSb(ss,props),46),0)});
check('不正な期の指定・アーカイブが無い期は安全に処理される',()=>{const {ss,props}=build();const sb=newSb(ss,props);[null,'abc',-1,0,'46; DROP'].forEach(v=>assert.ok(!sb.call('restoreArchivedPeriod',v,true).success));const r=sb.call('restoreArchivedPeriod',47,true);assert.ok(r.success&&r.found===false)});
check('店舗名が変わっていて戻し先のシートが無いものは、戻さず「戻せなかったシート」として報告（データは消さない）',()=>{const {ss,props}=build();const sb=newSb(ss,props);ss.sheets['高崎オーパ'].setName('高崎新名称');const r=sb.call('restoreArchivedPeriod',46,true);assert.ok(r.success&&r.skipped.length===1&&r.skipped[0].name==='高崎オーパ',JSON.stringify(r.skipped));const arch=registry[JSON.parse(props['ARCHIVE_SPREADSHEET_IDS_BY_PERIOD'])['46'].id];assert.strictEqual(arch.sheets['高崎オーパ'].getLastRow()-1,3)});
console.log('合計 成功 '+pass+' / 失敗 '+fail);process.exitCode=fail?1:0;