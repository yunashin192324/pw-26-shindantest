'use strict';
// 管理者・ALが、実際の画面操作（ファイルを選んで取込／フォームでスタッフ追加・編集・削除）を最後まで行えるか
const path=require('path'),fs=require('fs'),{execSync}=require('child_process');const {chromium}=require(path.join(execSync('npm root -g').toString().trim(),'playwright'));const {make,BASE}=require('./gas.js');
const H=['リセール','STS','成約PAX','月','対象年月日','営業所コード','社員番号','社員名','未成約理由(大)','都市コード','種別','出発年月','旅行目的(小)','接客方法','HIS利用歴','詳細','ACT日','ACT内容','備考','記録番号','最終アクション日','対応状況','予約番号','次回ACT・進捗★手入力','相談予約No☆自動反映','名前☆自動反映','連絡先☆自動反映'];
const SHOPS=[['025','新宿','A'],['013','八王子','A'],['027','渋谷','B']];
const STAFF=[['HQ','9','マスタ太郎','master@c.jp','マスタ管理',true],['HQ','8','本部AL','al@c.jp','AL',true],['025','100','新宿所長','mgrA@c.jp','管理者',true],['025','101','新宿一般','gen@c.jp','一般',true],['027','201','渋谷一般','','一般',true]];
function backend(user){const sb=make({user,now:Date.UTC(2026,11,22,3)});const ss=sb.__ss;const sm=ss.insertSheet('店舗マスタ');sm.getRange(1,1,1000,1).setNumberFormat('@');sm.getRange(1,1,1,4).setValues([['店番','店舗名','有効','エリア名']]);SHOPS.forEach(s=>sm.appendRow([s[0],s[1],true,s[2]]));const st=ss.insertSheet('スタッフマスタ');st.getRange(1,1,1000,2).setNumberFormat('@');st.getRange(1,1,1,6).setValues([['a','b','c','d','e','f']]);STAFF.forEach(r=>st.appendRow(r));sb.load(['InitSheet.gs','Code.gs']);sb.ev('createShopSheets_')(ss,SHOPS.map(s=>({code:s[0],name:s[1]})),sb.ev('HEADERS_MAIN'));SHOPS.forEach(s=>{const sh=ss.sheets[s[1]];const r=H.map(()=>'');r[3]='11';r[4]='20261101';r[5]=s[0];r[6]='1'+s[0];r[7]=s[1]+'担当';r[9]='C';r[11]='202701';sh.appendRow(r)});return sb}
(async()=>{const b=await chromium.launch();const problems=[];const expect=(c,m)=>{if(!c)problems.push(m)};
for(const [user,label,expImport,shopIn] of [['mgrA@c.jp','管理者',1,'新宿'],['al@c.jp','AL',2,'渋谷']]){
 const sb=backend(user);const p=await b.newPage({viewport:{width:1280,height:900}});p.on('pageerror',e=>problems.push('['+label+'] JSエラー '+e.message));const dialogs=[];p.on('dialog',d=>{dialogs.push(d.message());d.accept().catch(()=>{})});
 await p.route('**/cdn.tailwindcss.com/**',r=>r.fulfill({contentType:'text/javascript',body:''}));await p.route('**/font-awesome/**',r=>r.fulfill({contentType:'text/css',body:''}));await p.route('**/chart.umd.min.js',r=>r.fulfill({contentType:'text/javascript',body:'window.Chart=function(){this.destroy=function(){};this.update=function(){};};'}));
 const denied=[];await p.exposeFunction('__gasCall',(n,a)=>{try{const v=sb.call(n,...JSON.parse(a));if(v&&v.success===false)denied.push(n+': '+v.error.split('\n')[0]);return JSON.stringify({value:v})}catch(e){return JSON.stringify({__throw:e.message})}});
 const shim=`<script>(function(){function mk(s,f){return new Proxy({},{get:function(_,n){if(n==='withSuccessHandler')return function(fn){return mk(fn,f)};if(n==='withFailureHandler')return function(fn){return mk(s,fn)};return function(){var a=[].slice.call(arguments);window.__gasCall(n,JSON.stringify(a)).then(function(t){var r=JSON.parse(t);setTimeout(function(){if(r.__throw){if(f)f(new Error(r.__throw))}else if(s)s(r.value)},5)})}}})}window.google={script:{run:mk(null,null)}};})();</script>`;
 await p.setContent(fs.readFileSync(BASE+'Index.html','utf8').replace("<?!= include('Javascript'); ?>",shim+fs.readFileSync(BASE+'Javascript.html','utf8')),{waitUntil:'load'});await p.waitForTimeout(1500);
 // CSV取込：ファイルを選んで実行
 const csv='対象年月日,営業所コード,営業所名,エリア名,社員番号,社員名,都市コード,出発年月\n20261210,025,新宿,A,101,新宿一般,AKJ,202701\n20261211,027,渋谷,B,201,渋谷一般,BKK,202701\n20261212,777,未登録店,Z,900,謎,SIN,202701\n';
 const before=await p.evaluate(()=>allDataCache.length);
 await p.evaluate(()=>document.getElementById('btn-open-csv-modal').click());await p.waitForTimeout(300);
 await p.setInputFiles('#csv-file-input',{name:'a.csv',mimeType:'text/csv',buffer:Buffer.from(csv,'utf8')});await p.waitForTimeout(600);
 await p.evaluate(()=>document.getElementById('btn-submit-csv').click());await p.waitForTimeout(1800);
 const res=(await p.textContent('#csv-import-result')).replace(/\s+/g,' ');const after=await p.evaluate(()=>allDataCache.length);console.log('['+label+'] 取込結果:',res.slice(0,260));console.log('  表示件数',before,'→',after);expect(after-before===expImport,label+': 取込件数 '+(after-before));
 // 取込履歴の表示と取り消し（同じ画面操作で）
 await p.evaluate(()=>document.querySelector('.tab-btn[data-tab="admin"]').click());await p.waitForTimeout(900);
 const histText=()=>p.$$eval('#import-history-tbody tr',e=>e.map(x=>x.textContent.replace(/\s+/g,' ')));console.log('  履歴:',(await histText()).join(' / '));
 expect((await histText()).length===1&&/a\.csv/.test((await histText())[0]),label+': 履歴が出ない');
 await p.click('[data-undo-import="0"]');await p.waitForTimeout(1800);console.log('  確認文:',dialogs[dialogs.length-1].replace(/\n/g,' '));console.log('  取消後:',(await histText()).join(' / '),'表示件数',await p.evaluate(()=>allDataCache.length));
 expect(await p.evaluate(()=>allDataCache.length)===before,label+': 取り消しても画面の件数が戻らない');expect(await p.$('[data-undo-import]')===null,label+': 取消後もボタンが残る');
 // スタッフ追加・編集・削除を画面から
 await p.evaluate(()=>document.querySelector('.tab-btn[data-tab="admin"]').click());await p.waitForTimeout(900);
 const submit=async()=>{await p.evaluate(()=>document.getElementById('staff-form').requestSubmit());await p.waitForTimeout(1200)};
 await p.evaluate(()=>document.getElementById('btn-open-staff-modal').click());await p.waitForTimeout(400);
 await p.selectOption('#staff-form-shop',{label:shopIn});await p.fill('#staff-form-empno','555');await p.fill('#staff-form-empname','画面追加さん');await submit();
 const has=async(n)=>p.evaluate((n)=>staffMasterCache.some(s=>s.employeeName===n),n);expect(await has('画面追加さん'),label+': 追加できない');
 const rowOf=async(n)=>p.evaluate((n)=>staffMasterCache.find(s=>s.employeeName===n).rowIndex,n);
 await p.click('[data-staff-edit="'+(await rowOf('画面追加さん'))+'"]');await p.waitForTimeout(400);await p.fill('#staff-form-empname','画面編集さん');await submit();expect(await has('画面編集さん'),label+': 編集できない');
 await p.click('[data-staff-delete="'+(await rowOf('画面編集さん'))+'"]');await p.waitForTimeout(1200);expect(!(await has('画面編集さん')),label+': 削除できない');
 console.log('  スタッフの追加・編集・削除: OK / サーバーに断られた呼び出し:',denied.length?denied.join(' | '):'なし');expect(denied.length===0,label+': 画面操作中に権限エラー '+denied.join(' | '));
 await p.close()}
await b.close();console.log('問題',problems.length);problems.forEach(x=>console.log('  '+x));process.exit(problems.length?1:0)})();
