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
 e("var histEvents=[{id:'old',data:'2026-12-03',status:'Confirmat'},{id:'today',data:'2026-12-18',status:'Confirmat'},{id:'fest',data:'2026-12-10',dataSfarsit:'2026-12-21',status:'Confirmat'},{id:'cancel',data:'2026-12-20',status:'Anulat'},{id:'p1',productionId:'p',data:'2026-12-03',status:'Confirmat'},{id:'p2',productionId:'p',data:'2026-12-20',status:'Confirmat'}];");
 assert.equal(e("operationalTaskInScope({eventId:'old',sablon:'S11',termen:'2026-11-23'},histEvents,'2026-12-18')"),false);
 assert.equal(e("operationalTaskInScope({eventId:'old',sablon:'S16',termen:'2026-11-23'},histEvents,'2026-12-18')"),false);
 assert.equal(e("operationalTaskInScope({eventId:'old',sablon:'S17',termen:'2026-12-05'},histEvents,'2026-12-18')"),true);
 assert.equal(e("operationalTaskInScope({eventId:'old',sablon:'DOC_RESTANT:invoice'},histEvents,'2026-12-18')"),true);
 assert.equal(e("operationalTaskInScope({eventId:'old',modul:'dupa',sablon:'S23'},histEvents,'2026-12-18')"),true);
 assert.equal(e("operationalTaskInScope({eventId:'old',sablon:'CIN05'},histEvents,'2026-12-18')"),true);
 assert.equal(e("operationalTaskInScope({eventId:'old',termen:'2026-12-20'},histEvents,'2026-12-18')"),true);
 assert.equal(e("operationalTaskInScope({eventId:'old',termen:'2026-12-02'},histEvents,'2026-12-18')"),false);
 assert.equal(e("operationalTaskInScope({eventId:'today',sablon:'S11'},histEvents,'2026-12-18')"),true);
 assert.equal(e("operationalTaskInScope({eventId:'fest',sablon:'S11'},histEvents,'2026-12-18')"),true);
 assert.equal(e("operationalTaskInScope({eventId:'cancel',sablon:'S11'},histEvents,'2026-12-18')"),false);
 assert.equal(e("operationalTaskInScope({eventId:'p1',productionId:'p',sablon:'S11'},histEvents,'2026-12-18')"),true);
 assert.equal(e("operationalTaskInScope({termen:'2026-12-01'},histEvents,'2026-12-18')"),true);
 for(const tip of ['Proiecție film','Film tematic','Film multicultural','Cult Nights','Închiriază un film'])assert(e(`isFilmEvent({tip:${JSON.stringify(tip)},spatiu:'Republica Culture Hub'})`));
 assert(!e("isFilmEvent({tip:'Concert',spatiu:'Sala mare'})"));
 assert(!e("isFilmEvent({tip:'Proiecție film',_montaj:'2026-12-03'})"));

 const fest={id:'fest',data:'2027-06-10',dataSfarsit:'2027-06-21',start:'10:00',sfarsit:'22:00',spatiu:'Sala mare',status:'Confirmat'};
 e('var festival='+JSON.stringify(fest));assert.equal(e("eventInterval(festival)[1]-eventInterval(festival)[0]"),11*1440+12*60);
 assert.equal(e("eventDayCopies([festival],'2027-06-01','2027-06-30').length"),12);
 assert.equal(e("eventDayCopies([festival],'2027-06-20','2027-06-22').map(x=>x.id+':'+x._dayRange).join(',')"),'fest:Toată ziua,fest:00:00–22:00');
 assert.equal(e("eventDayCopies([festival],'2027-06-22','2027-06-24').length"),0);
 assert.equal(e("programDocumentState({id:'other',data:'2027-06-20',start:'03:00',sfarsit:'04:00',spatiu:'Sala mare',status:'Confirmat'},[festival]).conflicts.length"),1);
 assert.equal(e("technicalMode({module:'tehnic,fara_tehnic'})"),'fara_tehnic');
 assert.equal(e("withTechnicalMode('tehnic,fara_tehnic','tehnic_republica')"),'tehnic,tehnic_republica');
 assert(!e("techApplicable({module:'fara_tehnic'},{modul:'tehnic',sarcina:'Rider primit de Organizator'})"));
 assert(e("techApplicable({module:'fara_tehnic'},{modul:'tehnic',sarcina:'Verificare de siguranță'})"));
 assert(e("techApplicable({module:'fara_tehnic'},{modul:'cinema',sarcina:'Test proiecție'})"));
 assert(e("techApplicable({module:'tehnic_basic'},{cod:'TECH_BASIC'})"));
 assert(!e("techApplicable({module:'tehnic_basic'},{modul:'tehnic',sarcina:'Echipamente confirmate'})"));
 assert(!e("techApplicable({module:'tehnic_organizator'},{cod:'TECH_BASIC'})"));
 assert(e("techApplicable({module:'tehnic_organizator'},{cod:'TECH_OWN_COORD'})"));
 assert(!e("techApplicable({module:'tehnic_republica'},{cod:'TECH_OWN_COORD'})"));
 // Attendance estimates are optional and distinct from capacity or actual ticket sales.
 assert.equal(e("estimatedPeople({participanti:'',capacitate:700,bilVandute:42})"),null);
 assert.equal(e("estimatedPeople({participanti:0})"),0);
 assert.equal(e("estimatedPeople({participanti:'125'})"),125);
 assert.equal(e("estimatedPeople({participanti:'12.5'})"),null);
 assert.equal(e("estimatedPeople({participanti:-1})"),null);
 assert.equal(e("JSON.stringify(estimatedTraffic([{participanti:'100'},{participanti:0},{participanti:''}]))"),'{"known":2,"missing":1,"total":100}');
 // Contract parent selection excludes films and historical/invalid candidates,
 // but never clears the already associated contract on edit.
 e(`var parentRows=[
 {id:'past',tip:'Concert',data:'2026-12-01',start:'19:00',status:'Confirmat'},
 {id:'film',tip:'Proiecție film',data:'2026-12-03',start:'18:00',status:'Confirmat'},
 {id:'today',tip:'Concert',data:'2026-12-02',start:'18:00',status:'Confirmat'},
 {id:'future',tip:'Concert',data:'2026-12-04',start:'18:00',status:'Opțiune'},
 {id:'cancel',tip:'Concert',data:'2026-12-04',start:'18:00',status:'Anulat'},
 {id:'archive',tip:'Concert',data:'2026-12-04',start:'18:00',arhivat:'DA'},
 {id:'child',tip:'Concert',data:'2026-12-04',start:'18:00',sharedContractId:'future'},
 {id:'hold',tip:'Închiriere sală',data:'2026-12-04',start:'18:00',optiunePana:'2026-12-03T18:00:00.000Z'},
 {id:'block',tip:'Blocaj',data:'2026-12-04',start:'18:00'},
 {id:'setup',tip:'Concert',data:'2026-12-04',start:'18:00',_montaj:true}
 ];`);
 assert.equal(e("contractParentOptions(parentRows,{},'2026-12-02').map(x=>x.id).join(',')"),'today,future');
 assert.equal(e("contractParentOptions(parentRows,{id:'today',sharedContractId:'past'},'2026-12-02').map(x=>x.id).join(',')"),'past,future');
 assert(e("contractParentOptions(parentRows,{sharedContractId:'film'},'2026-12-02').some(x=>x.id==='film')"));
 assert(e("contractParentOptions(parentRows,{sharedContractId:'missing'},'2026-12-02').some(x=>x.id==='missing')"));
 // Managerial counts distinguish a routine cinema showing from a curated film event.
 e("var countRows=[{tip:'Proiecție film',status:'Confirmat'},{tip:'Film tematic',status:'Confirmat'},{tip:'Concert',status:'Opțiune'},{tip:'Concert',status:'Anulat'},{tip:'Concert',status:'Confirmat',arhivat:'DA'},{tip:'Blocaj',status:'Confirmat'},{tip:'Concert',_montaj:'2026-12-03',status:'Confirmat'}]");
 assert.equal(e("managerialCalendarCounts(countRows).events.total"),2);
 assert.equal(e("managerialCalendarCounts(countRows).events.confirmed"),1);
 assert.equal(e("managerialCalendarCounts(countRows).events.options"),1);
 assert.equal(e("managerialCalendarCounts(countRows).screenings.total"),1);

 // Calendar-day deadline boundaries, not event dates; cancelled/exempt work is not progress.
 assert(e("taskMatchesPeriod({termen:'2026-12-02'},'7','2026-12-02')"));
 assert(e("taskMatchesPeriod({termen:'2026-12-08'},'7','2026-12-02')"));
 assert(!e("taskMatchesPeriod({termen:'2026-12-09'},'7','2026-12-02')"));
 assert(!e("taskMatchesPeriod({termen:'2026-12-01'},'7','2026-12-02')"));
 assert(e("taskMatchesPeriod({},'undated','2026-12-02')"));
 assert(e("taskCategory({eventId:'A'},{tip:'Proiecție film'})==='film'"));
 assert(e("taskCategory({eventId:'A'},undefined)==='unavailable'"));
 assert(e("taskCategory({},undefined)==='general'"));
 assert(e("taskUrgent({stare:'De făcut',critica:'DA'})"));
 assert(e("taskUrgent({stare:'În lucru',prioritate:'Ridicată'})"));
 assert(!e("taskUrgent({stare:'Gata',prioritate:'Critică'})"));
 assert.equal(e("taskStats([{stare:'De făcut',termen:'2026-12-01'},{stare:'Gata'},{stare:'Anulată'},{stare:'Nu se aplică'}],[],'2026-12-02').total"),2);
 assert.equal(e("taskStats([{stare:'De făcut',termen:'2026-12-01'},{stare:'Gata'}],[],'2026-12-02').late"),1);
 assert(e("taskMatchesState({stare:'Anulată'},'all','2026-12-02')"));
 assert(!e("taskMatchesState({stare:'Anulată'},'active','2026-12-02')"));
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
 const invBefore=e("JSON.stringify(demoData.financialLedger)");
 const inv=await e("demoApi('invoice_upload',{eventId:'DE1',filename:'Factura.pdf',base64:'JVBERi0='})");assert(inv.ok);
 assert((await e("demoApi('invoice_upload',{eventId:'DE1',filename:'Dublu.pdf',base64:'JVBERi0='})")).duplicate);
 assert.equal((await e(`demoApi('invoice_get',{eventId:'DE1',id:'${inv.row.id}'})`)).filename,'Factura.pdf');
 assert((await e(`demoApi('invoice_get',{eventId:'DE2',id:'${inv.row.id}'})`)).error);
 assert((await e(`demoApi('invoice_analyze',{eventId:'DE1',id:'${inv.row.id}',consent:false})`)).error);
 const invAI=await e(`demoApi('invoice_analyze',{eventId:'DE1',id:'${inv.row.id}',consent:true})`);assert.equal(invAI.result.facts.total.value,'10000');
 assert.equal(e("demoData.invoices[0].total"),'');
 const invFields=Object.fromEntries(Object.entries(invAI.result.facts).map(([k,v])=>[k,v.value]));
 const invSaved=await e(`demoApi('invoice_save',{eventId:'DE1',id:'${inv.row.id}',expectedModified:'${inv.row.modificatLa}',fields:${JSON.stringify(invFields)}})`);assert(invSaved.ok);
 assert.equal(e("JSON.stringify(demoData.financialLedger)"),invBefore);
 assert.equal(e("demoData.events[0].valoare"),10000);
 const rec=await e("demoApi('finance_add',{row:{eventId:'DE1',tip:'Încasare',data:'2026-12-02',suma:4000,referinta:'Test'}})");assert(rec.ok);
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).due"),0);
 const historical=await e("demoApi('finance_add',{row:{eventId:'DE1',tip:'Comision decontat',data:'2026-12-02',suma:2000,referinta:'Comision vechi',istoric:true,note:'Plătit'}})");assert(historical.ok);
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).excess"),0);
 const balance=await e("demoApi('finance_add',{row:{eventId:'DE1',tip:'Încasare',data:'2026-12-02',suma:6000,referinta:'Sold'}})");assert(balance.ok);
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).eligible"),0);
 assert(e("financeTotals(demoData.events[0],demoData.financialLedger).pending"));
 for(const [tip,suma] of [['Costuri eveniment',2500],['RADEF',1000],['Taxe',500]]){
  const res=await e("demoApi('finance_add',{row:"+JSON.stringify({eventId:'DE1',tip,data:'2026-12-02',suma,referinta:'Calcul contabil'})+"})");assert(res.ok);
 }
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).netProfit"),600000);
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).eligible"),120000);
 const rateChange=await e("demoApi('finance_rate',{eventId:'DE1',expectedModified:demoData.events[0].modificatLa,rate:'25'})");assert(rateChange.ok);
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).eligible"),150000);
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).excess"),50000);
 assert((await e("demoApi('finance_rate',{eventId:'DE1',expectedModified:demoData.events[0].modificatLa,rate:'30'})")).error);
 assert((await e("demoApi('finance_rate',{eventId:'DE1',expectedModified:'stale',rate:'20'})")).error);
 assert((await e("demoApi('finance_rate',{eventId:'DE1',expectedModified:demoData.events[0].modificatLa,rate:'20'})")).ok);

 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).due"),0);
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).excess"),80000);
 const duplicate=await e("demoApi('finance_add',{row:{eventId:'DE1',tip:'Taxe',data:'2026-12-02',suma:0,referinta:'Duplicat'}})");assert(duplicate.error);
 const voidTax=await e("demoApi('finance_void',{id:demoData.financialLedger.find(r=>r.tip==='Taxe').id,reason:'Corecție'})");assert(voidTax.ok);
 assert(e("financeTotals(demoData.events[0],demoData.financialLedger).pending"));
 const zeroTax=await e("demoApi('finance_add',{row:{eventId:'DE1',tip:'Taxe',data:'2026-12-02',suma:0,referinta:'Zero confirmat'}})");assert(zeroTax.ok);
 assert.equal(e("financeTotals(demoData.events[0],demoData.financialLedger).eligible"),130000);
 assert.equal(e("financeTotals({...demoData.events[0],adusDe:'Alt agent'},demoData.financialLedger).eligible"),0);
 const series=await e("demoApi('save',{event:{titlu:'Serie duminicală',tip:'Concert',data:'2027-01-03',start:'10:00',spatiu:'Sala mare',status:'Confirmat',valoare:10000,adusDe:'Ioana'},opts:{repeat:{mode:'saptamanal',count:4,financeScope:'series'},force:true,reason:'fixture'}})");
 assert(series.ok);assert.equal(series.events.length,4);assert.equal(series.events.reduce((sum,x)=>sum+Number(x.valoare||0),0),10000);
 assert(series.events.slice(1).every(x=>x.sharedContractId===series.events[0].id));
 const wrongReceipt=await e(`demoApi('finance_add',{row:{eventId:'${series.events[1].id}',tip:'Încasare',data:'2026-12-02',suma:10000,referinta:'wrong'}})`);assert(wrongReceipt.error);
 const each=await e("demoApi('save',{event:{titlu:'Serie tarif individual',tip:'Concert',data:'2027-03-07',start:'10:00',spatiu:'Sala mare',status:'Confirmat',valoare:2500},opts:{repeat:{mode:'saptamanal',count:4,financeScope:'each'},force:true,reason:'fixture'}})");
 assert(each.ok);assert.equal(each.events.reduce((sum,x)=>sum+Number(x.valoare||0),0),10000);assert(each.events.every(x=>!x.sharedContractId));
 assert.equal(e("invoiceDeadline({invoiceSent:'2026-12-02',paymentTerms:'15 zile lucrătoare de la data transmiterii facturii'}).date"),'2026-12-23');
 assert.equal(e("invoiceDeadline({invoiceSent:'2026-12-02',paymentTerms:'15 zile lucrătoare de la data transmiterii facturii'}).estimated"),true);
 assert.equal(e("invoiceDeadline({invoiceSent:'2026-12-02',paymentTerms:'15 zile de la eveniment'})"),null);
 assert.equal(e("invoiceDeadline({invoiceSent:'2026-12-02',invoiceDueOverride:'2026-12-28'}).date"),'2026-12-28');
 assert.equal(e("eventInterval({data:'2026-12-03',start:'18:30',sfarsit:'20:00',rentalStart:'17:00',rentalEnd:'22:00'}).reduce((a,b)=>b-a)"),300);
 // Separate evidence and program states.
 assert.equal(e("contractDocumentState([],[],true).label"),'Contract PDF lipsă');
 assert.equal(e("contractDocumentState([{id:'a',eventId:'e',modificatLa:'1'},{id:'b',eventId:'e',modificatLa:'2'}],[{id:'a',eventId:'e',state:'bilateral'}],true).label"),'Semnături neverificate');
 assert.equal(e("invoiceDocumentState({invoiceSent:''},[{numar:'123',dataFactura:'2026-12-03'}],true).label"),'Emisă · transmitere neînregistrată');
 assert.equal(e("paymentDocumentState({contract:10000,received:0},true).label"),'Încasare neconfirmată');
 assert.equal(e("paymentDocumentState({contract:10000,received:10000},true).label"),'Încasat integral');
 assert.equal(e("programDocumentState({id:'a',data:'2026-12-13',start:'18:00',sfarsit:'20:00',rentalStart:'10:00',rentalEnd:'22:00',status:'Confirmat',spatiu:'Sala mare'},[{id:'b',data:'2026-12-13',start:'08:00',sfarsit:'12:30',status:'Confirmat',spatiu:'Sala mare'}]).conflicts.length"),1);
 const doc=await e("demoApi('contract_upload',{eventId:'DE1',filename:'Contract.pdf',base64:'JVBERg=='})");assert(doc.ok);
 const auto=await e(`demoApi('contract_analyze',{eventId:'DE1',id:'${doc.row.id}',consent:true})`);assert(auto.automatic.createdCount>0);assert.equal(auto.operationalPlan.length,0);
 const count=e("demoData.tasks.length");const repeat=await e(`demoApi('contract_analyze',{eventId:'DE1',id:'${doc.row.id}',consent:true})`);assert.equal(repeat.automatic.createdCount,0);assert.equal(e("demoData.tasks.length"),count);
 const reviewHelpers=fs.readFileSync('assets/operations.js','utf8').split('function contractPreselect(')[1].split('function openContractReview(')[0];
 vm.runInContext('function contractPreselect('+reviewHelpers,ctx);
 assert(e("contractPreselect({field:'contractRef',value:'384',evidence:'Nr. 384'},{},false)"));
 assert(e("contractPreselect({field:'contractDate',value:'2026-11-19',evidence:'19.11.2026'},{},false)"));
 assert(!e("contractPreselect({field:'contractDate',value:'2026-11-19',evidence:'19.11.2026'},{contractDate:'2026-11-20'},false)"));
 assert(!e("contractPreselect({field:'valoare',value:'10000',evidence:'10 000 lei'},{},true)"));
 assert(e("contractPreselect({field:'valoare',value:'10000',evidence:'Prețul Contractului este de 10 000 RON'},{},true)"));
 assert(!e("contractPreselect({field:'valoare',value:'10000',evidence:'Prețul Contractului este de 100 000 RON'},{},true)"));
 assert(!e("contractPreselect({field:'valoare',value:'10000',evidence:'Prețul Contractului este de 10 000 RON plus TVA'},{},true)"));
 assert(!e("contractPreselect({field:'valoare',value:'10000',evidence:'Prețul Contractului este de 10 000 RON'},{valoare:8000},true)"));
 const finHelpers=fs.readFileSync('assets/operations.js','utf8').split('function financeSum(')[1].split('function financeStatus(')[0];
 vm.runInContext('function financeSum('+finHelpers,ctx);
 assert.equal(e("financeSum([{e:{},contract:null,balance:null,received:1000000}]).contract"),null);
 assert.equal(e("financeSum([{e:{},contract:null,balance:null,received:1000000}]).balance"),null);
 assert.equal(e("financeSum([{e:{},contract:null,balance:null,received:1000000}]).unknownReceived"),1);
 assert.equal(e("financeSum([{e:{},contract:0,balance:0,received:0}]).contract"),0);
 assert.equal(e("financeSum([{e:{},contract:1000000,balance:0,received:1000000},{e:{},contract:null,balance:null,received:0}]).missing"),1);

 assert(!e("contractPreselect({field:'start',value:'18:30',evidence:'18:30'},{},true)"));
 assert(e("contractPreselect({field:'rentalStart',value:'17:00',evidence:'Închiriere'},{},true)"));
 assert(!e("contractPreselect({field:'rentalStart',value:'17:00',evidence:'Închiriere'},{},false)"));
 assert.equal(e("contractCriticalWarnings(['Rider lipsă','TVA neprecizat'],[],{vatUnknown:true,groupUnresolved:true,mismatches:['Orar diferit']}).length"),3);
 assert.equal(repeat.automatic.updatedCount,0);
 const scope=await e(`demoApi('contract_scope_apply',{eventId:'DE1',id:'${doc.row.id}',principalId:'DE1',single:true,items:[{id:'DE1',expectedModified:demoData.events.find(x=>x.id==='DE1').modificatLa}],financial:{paymentTerms:'15 zile'}})`);
 assert.match(scope.error,/Confirmă explicit/);
 const hNow=Date.parse('2026-12-03T08:00:00Z');
 assert.equal(e(`holdDeadline('2026-12-10','18:00',48,${hNow})`),'2026-12-05T08:00:00.000Z');
 assert.equal(e(`holdDeadline('2026-12-04','09:00',72,${hNow})`),'2026-12-04T07:00:00.000Z');
 assert.equal(e("holdEnd('23:30')"),'01:30');
 e("demoData=buildDemo();var holdDay=new Date(Date.now()+10*86400000).toISOString().slice(0,10);");
 const held=await e("demoApi('save',{event:{data:holdDay,start:'18:00',spatiu:'Sala mare'},opts:{holdHours:24}})");assert(held.ok);assert.equal(held.events[0].sfarsit,'20:00');assert.equal(held.events[0].status,'Opțiune');assert.equal(held.events[0].module,'');assert.equal(held.events[0].vizibil,'Privat');assert.equal(e("managerialCalendarCounts(demoData.events.filter(x=>x.data===holdDay)).events.total"),0);
 const collision=await e("demoApi('save',{event:{data:holdDay,start:'18:30',spatiu:'Sala mare',titlu:'Test',tip:'Concert',status:'Confirmat'},opts:{}})");assert(collision.needsConfirm);
 e(`demoData.events.find(x=>x.id==='${held.events[0].id}').optiunePana=new Date(Date.now()-1).toISOString()`);
 const freed=await e("demoApi('save',{event:{data:holdDay,start:'18:30',spatiu:'Sala mare',titlu:'Test',tip:'Concert',status:'Confirmat'},opts:{}})");assert(freed.ok);
 console.log('client/demo checks passed (including HOLD)');
})().catch(err=>{console.error(err);process.exit(1)});

// Isolated tests of the production calendar's actual coverage calculations.
{
 const barCtx=vm.createContext({console,Date,Map,Set,Math,renderHome(){},renderTasks(){},openDetail(){}});
 vm.runInContext(fs.readFileSync('assets/bar.js','utf8'),barCtx);
 const bar=s=>vm.runInContext(s,barCtx);
 assert.equal(bar("barOwner('2027-01-04')"),'Silviu');
 assert.equal(bar("barOwner('2027-01-05')"),'Silviu');
 assert.equal(bar("barOwner('2027-01-06')"),'Veronica');
 assert.equal(bar("barOwner('2027-01-08')"),'Silviu');
 assert.equal(bar("barOwner('2027-02-01')"),'Silviu');
 assert.equal(bar("barOwner('2027-01-02')"),'');
 bar("var morning={id:'morning',kind:'support',status:'accepted',dateFrom:'2027-01-04',dateTo:'2027-01-04',start:'08:00',end:'10:00',cover:'Mihai'};var imported={id:'BAR-261221-GCE2',kind:'support',status:'accepted',dateFrom:'2027-01-04',dateTo:'2027-01-04',start:'10:00',end:'22:00',cover:'Silviu'}");
 assert.equal(bar("barCoverage('2027-01-04',[morning,imported]).gap"),0);
 assert.equal(bar("barCoverage('2027-01-04',[morning,imported]).segments[0].people.join(',')"),'Mihai');
 assert.equal(bar("barCoverage('2027-01-04',[morning,imported]).segments[1].people.join(',')"),'Silviu');
 assert.equal(bar("barCoverage('2027-01-04',[imported]).gap"),120);
 assert.equal(bar("barCoverage('2027-01-04',[morning,imported,{kind:'absence',status:'unassigned',dateFrom:'2027-01-04',dateTo:'2027-01-04',start:'10:00',end:'22:00',owner:'Silviu'}]).gap"),720);
 assert.equal(bar("Array.from({length:31},(_,i)=>'2027-01-'+String(i+1).padStart(2,'0')).filter(d=>barOwner(d)==='Silviu').length"),14);
 bar("var closure={kind:'closed',status:'accepted',dateFrom:'2027-01-01',dateTo:'2027-01-03',start:'08:00',end:'22:00'};var S={data:{bar:{rows:[closure]}}};var jan=Array.from({length:31},(_,i)=>'2027-01-'+String(i+1).padStart(2,'0'))");
 assert.equal(bar("JSON.stringify(barMonthStats(jan))"),JSON.stringify({Veronica:14,Silviu:14,Raluca:0,closed:3,uncovered:0}));
 assert.equal(bar("barCoverage('2027-01-01',[closure]).closed"),true);
 assert.equal(bar("barCoverage('2027-01-03',[closure]).gap"),0);
 assert.equal(bar("barCoverage('2027-01-04',[closure,morning]).closed"),false);
 // Thresholds, staffing segments, overlapping load, pending vs confirmed and optional recommendation.
 bar("var holdExpired=()=>false,optState=()=>'',isBlock=e=>e.tip==='Blocaj',estimatedPeople=e=>e.participanti??null; var date='2027-01-08', evt=(id,n,start='19:00',sfarsit='20:00',extra={})=>({id,data:date,start,sfarsit,status:'Confirmat',participanti:n,...extra}); var cov=(n,p=0)=>({closed:false,segments:[{start:'08:00',end:'22:00',people:Array.from({length:n},(_,i)=>'p'+i),pending:Array.from({length:p},(_,i)=>'q'+i)}]}); var calc=(n,staff,pending=0)=>barTrafficSummary(barTrafficIntervals(date,cov(staff,pending),[evt('a',n)]));");
 for(const [n,min] of [[0,1],[79,1],[80,2],[200,2],[201,3],[400,3],[401,3],[700,3]])assert.equal(bar(`barMinimum(${n})`),min);
 assert.equal(bar("calc(200,2).level"),'green');assert.equal(bar("calc(201,2).level"),'red');
 assert.equal(bar("calc(700,1,2).deficit"),2);assert.equal(bar("calc(700,1,2).planned"),3);
 assert.equal(bar("calc(700,3).level"),'amber');assert.equal(bar("calc(700,4).level"),'green');
 assert.equal(bar("calc(400,3).level"),'green');assert.equal(bar("calc(401,3).level"),'amber');
 assert.equal(bar("barTrafficSummary(barTrafficIntervals(date,cov(2),[evt('a',150),evt('b',100,'20:00','21:00')])).n"),250);
 assert.equal(bar("barTrafficSummary(barTrafficIntervals(date,cov(2),[evt('a',150),evt('b',100,'20:00','21:00')])).deficit"),1);
 assert.equal(bar("barTrafficSummary(barTrafficIntervals(date,cov(2),[evt('a',150,'09:00','10:00'),evt('b',100,'19:00','20:00')])).level"),'green');
 assert.equal(bar("barTrafficSummary(barTrafficIntervals(date,{closed:true,segments:[]},[evt('a',700)]))"),null);
 assert.equal(bar("barTrafficIntervals(date,cov(1),[evt('a',null)]).length"),0);
 assert.equal(bar("barTrafficIntervals(date,cov(1),[evt('a',700,'19:00','20:00',{dataSfarsit:'2027-01-09'})]).length"),0);
 assert.equal(bar("barTrafficSummary(barTrafficIntervals(date,cov(2),[evt('a',100),evt('b',null)])).missing"),true);
 assert.equal(bar("barTrafficSummary(barTrafficIntervals(date,{closed:false,segments:[{start:'08:00',end:'18:00',people:['a','b','c'],pending:[]},{start:'18:00',end:'22:00',people:['a'],pending:[]}]},[evt('a',700)])).confirmed"),1);
 console.log('January rotation, holidays, overlap and traffic thresholds passed');
}
