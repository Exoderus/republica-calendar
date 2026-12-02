const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const ctx=vm.createContext({console,crypto:webcrypto,Date,structuredClone,URL,localStorage:{getItem(){return null},setItem(){}}});
vm.runInContext(fs.readFileSync('assets/core.js','utf8')+'\n'+fs.readFileSync('assets/demo.js','utf8')+`
const dayN=d=>Math.round(Date.parse(d+'T00:00:00Z')/864e5);
const iso=d=>d.toISOString().slice(0,10);
const addDaysIso=(d,n)=>iso(new Date(Date.parse(d+'T00:00:00Z')+n*864e5));
const minOf=t=>/^\\d{2}:\\d{2}$/.test(t||'')?Number(t.slice(0,2))*60+Number(t.slice(3)):null;
demoData=buildDemo();`,ctx);
const e=s=>vm.runInContext(s,ctx);
(async()=>{
 assert(e("demoData.tasks.filter(t=>t.productionId==='DP1'&&t.sablon==='T1').length===1"));
 assert(e("taskState(demoData.tasks.find(t=>t.productionId==='DP1'&&t.sablon==='T2'),demoData.tasks)==='Blocat'"));
 assert(!e("safeHttps('javascript:alert(1)')"));
 assert(e("csvSafe('=1+1')")==="'=1+1");
 const blocked=await e("demoApi('task',{id:demoData.tasks.find(t=>t.sablon==='T2').id,patch:{stare:'Gata',expectedModified:'1'}})");assert(blocked.error);
 const add=await e("demoApi('task_add',{task:{sarcina:'Test',responsabil:'Mihai',termen:'2026-12-03'}})");assert(add.ok);
 const conflict=await e("demoApi('reservation_save',{row:{resourceId:'DR1',eventId:'DE2',start:'2026-12-03T20:00',end:'2026-12-03T21:00',cantitate:1,stare:'Rezervat'}})");assert.match(conflict.error,/Capacitate/);
 const saved=await e("demoApi('save',{event:{titlu:'Test eveniment',tip:'Concert',data:'2026-12-24',start:'18:00',spatiu:'Sala mare',status:'Opțiune',module:'contract'},opts:{}})");assert(saved.ok);assert(saved.events[0].id);
 const publicFeed=await e("demoApi('public_program',{month:'2026-12'})");assert(publicFeed.events.length===0);
 assert.equal(e("financeTotals(demoData.events[0],[]).due"),0);
 const rec=await e("demoApi('finance_add',{row:{eventId:'DE1',tip:'Încasare',data:'2026-12-02',suma:4000,referinta:'Test'}})");assert(rec.ok);
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).due"),80000);
 const historical=await e("demoApi('finance_add',{row:{eventId:'DE1',tip:'Comision decontat',data:'2026-12-02',suma:2000,referinta:'Comision vechi',istoric:true,note:'Plătit'}})");assert(historical.ok);
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).excess"),120000);
 console.log('14 client/demo checks passed');
})().catch(err=>{console.error(err);process.exit(1)});
