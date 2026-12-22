const path=require('path'),fs=require('fs'),{execSync}=require('child_process');const {chromium}=require(path.join(execSync('npm root -g').toString().trim(),'playwright'));const {make,Spreadsheet,BASE}=require('./gas.js');
const H=['リセール','STS','成約PAX','月','対象年月日','営業所コード','社員番号','社員名','未成約理由(大)','都市コード','種別','出発年月','旅行目的(小)','接客方法','HIS利用歴','詳細','ACT日','ACT内容','備考','記録番号','最終アクション日','対応状況','予約番号','次回ACT・進捗★手入力','相談予約No☆自動反映','名前☆自動反映','連絡先☆自動反映'];
const NOW=Date.UTC(2026,10,16,3);
function backend(user,archivedOld){const ss=new Spreadsheet('main');ss.ownerEmail='o@c.jp';const props={};
 const mkSb=(mode)=>{const sb=make({ss,props,user,now:NOW});sb.loadText(fs.readFileSync(BASE+'InitSheet.gs','utf8'),'InitSheet.gs');sb.loadText(mode?fs.readFileSync(BASE+'Code.gs','utf8').replace("const RETENTION_MODE = 'FISCAL_YEAR_AND_PREVIOUS';","const RETENTION_MODE = 'FISCAL_YEAR';"):fs.readFileSync(BASE+'Code.gs','utf8'),'Code.gs');return sb};
 const old=mkSb(true);old.ev('buildAllSheets_')();ss.sheets['スタッフマスタ'].appendRow(['HQ','9','M','master@c.jp','マスタ管理',true]);ss.sheets['スタッフマスタ'].appendRow(['046','7','水戸太郎','gen@c.jp','一般',true]);
 const sh=ss.sheets['水戸コムボックス310'];[['20250801',1],['20251201',2],['20260601',3],['20261105',5],['20261115',6]].forEach(([d,i])=>{const r=H.map(()=>'');r[3]=d.slice(4,6);r[4]=d;r[5]='046';r[6]='7';r[7]='水戸太郎';r[9]='C'+i;r[11]='202701';r[15]='詳細'+d;sh.appendRow(r)});
 if(archivedOld)old.ev('archiveOldData()');
 const cur=mkSb(false);return cur}
(async()=>{const b=await chromium.launch();const problems=[];const expect=(c,m)=>{if(!c)problems.push(m)};
 for(const [user,label,archived] of [['master@c.jp','マスタ(46期は退避済み)',true],['gen@c.jp','一般(退避なし)',false]]){
  const sb=backend(user,archived);const p=await b.newPage({viewport:{width:1280,height:900}});p.on('pageerror',e=>problems.push('['+label+'] JSエラー '+e.message));p.on('dialog',d=>d.accept().catch(()=>{}));
  await p.route('**/cdn.tailwindcss.com/**',r=>r.fulfill({contentType:'text/javascript',body:''}));await p.route('**/font-awesome/**',r=>r.fulfill({contentType:'text/css',body:''}));await p.route('**/chart.umd.min.js',r=>r.fulfill({contentType:'text/javascript',body:'window.Chart=function(){this.destroy=function(){};this.update=function(){};};'}));
  await p.exposeFunction('__gasCall',(n,a)=>{try{return JSON.stringify({value:sb.call(n,...JSON.parse(a))})}catch(e){return JSON.stringify({__throw:e.message})}});
  const shim=`<script>(function(){function mk(s,f){return new Proxy({},{get:function(_,n){if(n==='withSuccessHandler')return function(fn){return mk(fn,f)};if(n==='withFailureHandler')return function(fn){return mk(s,fn)};return function(){var a=[].slice.call(arguments);window.__gasCall(n,JSON.stringify(a)).then(function(t){var r=JSON.parse(t);setTimeout(function(){if(r.__throw){if(f)f(new Error(r.__throw))}else if(s)s(r.value)},5)})}}})}window.google={script:{run:mk(null,null)}};})();</script>`;
  await p.setContent(fs.readFileSync(BASE+'Index.html','utf8').replace("<?!= include('Javascript'); ?>",shim+fs.readFileSync(BASE+'Javascript.html','utf8')),{waitUntil:'load'});await p.waitForTimeout(1500);
  const info=async()=>({title:await p.textContent('#app-title'),badge:await p.textContent('#app-period-badge'),cls:await p.getAttribute('#app-period-badge','class'),rows:await p.evaluate(()=>allDataCache.length),tabs:await p.$$eval('#emp-period-tabs button',e=>e.map(x=>x.textContent)),sel:await p.$$eval('#fy-select option',e=>e.map(x=>x.textContent+(x.selected?'*':''))),doc:await p.title()});
  let i=await info();console.log('['+label+'] 初期',JSON.stringify(i));expect(/47期/.test(i.title)&&!/前期/.test(i.title),'初期は当期');expect(i.rows===2,'当期の件数 '+i.rows);expect(i.sel.length===2,'切替が出ない');
  if(archived){ // 46期は退避済み：画面に戻す
   await p.click('.tab-btn[data-tab="admin"]');await p.waitForTimeout(600);const opts=await p.$$eval('#restore-period option',e=>e.map(x=>x.textContent+(x.disabled?'(x)':'')));console.log('  戻せる期:',opts.join(' | '));
   await p.selectOption('#restore-period','46');await p.click('#btn-check-restore');await p.waitForTimeout(600);console.log('  確認:',(await p.textContent('#restore-result')).slice(0,80));expect(await p.isVisible('#btn-run-restore'),'戻すボタンが出ない');
   await p.click('#btn-run-restore');await p.waitForTimeout(1800);console.log('  戻した:',(await p.textContent('#restore-result')).slice(0,80));
   await p.click('.tab-btn[data-tab="dashboard"]');await p.waitForTimeout(300);}
  await p.selectOption('#fy-select','46');await p.waitForTimeout(1500);i=await info();console.log('['+label+'] 46期へ切替',JSON.stringify(i));
  expect(/46期/.test(i.title)&&/前期/.test(i.title),'タイトルに前期');expect(/amber/.test(i.cls),'バッジが目立つ色');expect(i.tabs.join()==='46期上期,46期下期','46期のタブ '+i.tabs.join());expect(/46期/.test(i.doc),'ブラウザのタブ名');
  if(!archived)expect(i.rows===2,'前期の件数 '+i.rows);else expect(i.rows===2,'戻したあとの前期の件数 '+i.rows);
  await p.selectOption('#fy-select','47');await p.waitForTimeout(1500);i=await info();expect(i.rows===2&&/47期/.test(i.title)&&!/amber/.test(i.cls),'当期に戻る');console.log('['+label+'] 当期へ戻す',i.rows,i.badge);
  await p.close();}
 await b.close();console.log('問題',problems.length);problems.forEach(x=>console.log('  '+x));process.exit(problems.length?1:0)})();