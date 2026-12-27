'use strict';
// 条件がすべて同じ2人のお客様の行を、実際の画面から保存しても取り違えないか
const path=require('path'),fs=require('fs'),{execSync}=require('child_process');const {chromium}=require(path.join(execSync('npm root -g').toString().trim(),'playwright'));const {make,BASE}=require('./gas.js');
const sb=make({user:'master@c.jp',now:Date.UTC(2026,11,23,3)});const ss=sb.__ss;sb.load(['InitSheet.gs','Code.gs']);sb.ev('buildAllSheets_')();ss.sheets['スタッフマスタ'].appendRow(['HQ','9','M','master@c.jp','マスタ管理',true]);
const L=(c)=>`20261201,046,1,甲,${c},202703,IT`;const r=sb.call('importUncontractedCsv','対象年月日,営業所コード,社員番号,社員名,都市コード,出発年月,種別\n'+[L('AKJ'),L('BKK'),L('BKK')].join('\n')+'\n','a.csv');if(r.importedCount!==3)throw new Error(JSON.stringify(r));
const N='水戸コムボックス310',sh=ss.sheets[N];
(async()=>{const b=await chromium.launch();const problems=[];const expect=(c,m)=>{if(!c)problems.push(m)};const p=await b.newPage();p.on('pageerror',e=>problems.push('JSエラー '+e.message));p.on('dialog',d=>d.accept().catch(()=>{}));
 for(const u of ['**/cdn.tailwindcss.com/**','**/font-awesome/**'])await p.route(u,x=>x.fulfill({contentType:/tailwind/.test(u)?'text/javascript':'text/css',body:''}));await p.route('**/chart.umd.min.js',x=>x.fulfill({contentType:'text/javascript',body:'window.Chart=function(){this.destroy=function(){};this.update=function(){};};'}));
 await p.exposeFunction('__gasCall',(n,a)=>{try{return JSON.stringify({value:sb.call(n,...JSON.parse(a))})}catch(e){return JSON.stringify({__throw:e.message})}});
 const shim=`<script>(function(){function mk(s,f){return new Proxy({},{get:function(_,n){if(n==='withSuccessHandler')return function(fn){return mk(fn,f)};if(n==='withFailureHandler')return function(fn){return mk(s,fn)};return function(){var a=[].slice.call(arguments);window.__gasCall(n,JSON.stringify(a)).then(function(t){var r=JSON.parse(t);setTimeout(function(){if(r.__throw){if(f)f(new Error(r.__throw))}else if(s)s(r.value)},5)})}}})}window.google={script:{run:mk(null,null)}};})();</script>`;
 await p.setContent(fs.readFileSync(BASE+'Index.html','utf8').replace("<?!= include('Javascript'); ?>",shim+fs.readFileSync(BASE+'Javascript.html','utf8')),{waitUntil:'load'});await p.waitForTimeout(1500);
 const save=async(row,v)=>{await p.evaluate(([n,row,v])=>{pendingChanges={};stageChange(n,row,'ACT内容',v);onSavePendingChanges()},[N,row,v]);await p.waitForTimeout(500)};const at=(r)=>sh.getRange(r,18).getValue();
 await save(3,'1人目');await save(4,'2人目');expect(at(3)==='1人目'&&at(4)==='2人目','通常の保存ができない');
 sh.deleteRows(2,1); // 別の操作で上の行が消え、2人とも1行ずつ上へずれた（画面は古いまま）
 await save(3,'1人目の追記');expect(at(2)==='1人目'&&at(3)==='2人目','★隣のお客様の行に書き込まれた: '+at(2)+'/'+at(3));
 await p.evaluate(()=>loadAllData());await p.waitForTimeout(900);await save(2,'1人目の追記');expect(at(2)==='1人目の追記'&&at(3)==='2人目','再読み込み後に保存できない');
 await b.close();console.log('問題',problems.length);problems.forEach(x=>console.log('  '+x));process.exit(problems.length?1:0)})();
