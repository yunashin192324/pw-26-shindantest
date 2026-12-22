const assert=require('assert');const {make,registry,Spreadsheet}=require('./gas.js');
function env(drive){const sb=make({user:'master@c.jp',now:Date.UTC(2026,9,7,3)});const ss=sb.__ss;sb.load(['InitSheet.gs','Code.gs']);sb.ev('buildAllSheets_')();ss.sheets['スタッフマスタ'].appendRow(['HQ','9','M','master@c.jp','マスタ管理',true]);
 const trashed=[];sb.DriveApp={getFileById:(id)=>({setTrashed:(b)=>trashed.push(id)})};sb.__trashed=trashed;
 if(drive==='v3')sb.Drive={Files:{create:(meta,blob)=>{const t=new Spreadsheet(meta.name);const sh=t.insertSheet('Sheet1');sb.__fill(sh);return {id:t.id};}}};
 if(drive==='v2')sb.Drive={Files:{insert:(meta,blob,o)=>{assert.strictEqual(o.convert,true);const t=new Spreadsheet(meta.title);const sh=t.insertSheet('Sheet1');sb.__fill(sh);return {id:t.id};}}};
 if(drive==='weird')sb.Drive={Files:{}};
 sb.__fill=(sh)=>{const rows=[['理由別サマリ'],[],['対象年月日','営業所コード','営業所名','エリア名','社員番号','社員名','都市コード','出発年月','詳細'],[20261001,46,'水戸コムボックス310営業所','郊外エリア',1234,'山田　太郎','AKJ',202612,'メモ'],[new Date(Date.UTC(2026,9,2,3)),'051','高崎','関東',1235,'鈴木','BKK',202701,'=1+1']];
   rows.forEach((r,i)=>{r.forEach((v,j)=>{sh.cells.set((i+1)+','+(j+1),{v:v,fmt:'general'});});});sh.lastRow=rows.length;sh.maxCols=26;
   sh.getDataRange=()=>({getValues:()=>{const o=[];for(let i=1;i<=rows.length;i++){const a=[];for(let j=1;j<=9;j++){const c=sh.cells.get(i+','+j);a.push(c?c.v:'');}o.push(a);}return o;}});};
 return sb;}
let sb=env('v3');let r=sb.call('importUncontractedWorkbook',Buffer.from('dummy').toString('base64'),'日報.xlsx','application/x');console.log('v3',JSON.stringify(r).slice(0,160));assert.ok(r.success&&r.importedCount===2,JSON.stringify(r));assert.strictEqual(sb.__trashed.length,1);
const mito=sb.__ss.sheets['水戸コムボックス310'];assert.strictEqual(mito.getRange(2,7).getValue(),'01234');assert.strictEqual(mito.getRange(2,5).getValue(),'20261001');
const tak=sb.__ss.sheets['高崎オーパ'];assert.strictEqual(tak.getRange(2,5).getValue(),'20261002');assert.ok(!tak.getRange(2,16).getFormula(),'数式化');
sb=env('v2');r=sb.call('importUncontractedWorkbook',Buffer.from('d').toString('base64'),'a.xls','x');assert.ok(r.success&&r.importedCount===2,JSON.stringify(r));console.log('v2 OK');
sb=env('weird');r=sb.call('importUncontractedWorkbook',Buffer.from('d').toString('base64'),'a.xls','x');assert.ok(!r.success&&/Drive API/.test(r.error));assert.strictEqual(sb.__ss.sheets['水戸コムボックス310'].getLastRow(),1);console.log('weird OK:',r.error.slice(0,40));
sb=env('none');r=sb.call('importUncontractedWorkbook',Buffer.from('d').toString('base64'),'a.xls','x');assert.ok(!r.success&&/Drive API/.test(r.error));console.log('none OK');
sb=env('v3');sb.__user='gen@c.jp';r=sb.call('importUncontractedWorkbook','AAAA','a.xlsx','x');assert.ok(!r.success);r=sb.call('importUncontractedWorkbook','','a.xlsx','x');console.log('権限/空 OK');
// 一時ファイルは取り込み失敗でも消す
sb=env('v3');sb.__fill=(sh)=>{sh.getDataRange=()=>({getValues:()=>[]});};r=sb.call('importUncontractedWorkbook',Buffer.from('d').toString('base64'),'a.xlsx','x');assert.ok(!r.success);assert.strictEqual(sb.__trashed.length,1,'空ブックでも一時ファイルを消す');console.log('空ブック OK');