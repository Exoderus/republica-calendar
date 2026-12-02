const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context=vm.createContext({console,Date,Map,Set,Math,JSON,Number,String,Array,Object,Utilities:{formatDate:(d,tz,pattern)=>pattern==='yyMMdd'?'261202':pattern==='yyyy-MM-dd'?'2026-12-02':'2026-12-02 07:00:00.001'},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})}});
vm.runInContext(fs.readFileSync('server/Code.gs','utf8')+'\n'+fs.readFileSync('server/Operations.gs','utf8'),context);
const ev=x=>vm.runInContext(x,context);
ev('var sheetReadTemplates=readTemplates_');const checks=[];
function test(name,fn){fn();checks.push(name);console.log('PASS',name);}
test('date and time boundary validation',()=>{assert.equal(ev("validDate_('2026-02-29')"),false);assert.equal(ev("validDate_('2028-02-29')"),true);assert.equal(ev("validTime_('29:75')"),false);assert.equal(ev("validTime_('23:59')"),true);});
test('URL scheme and public completeness',()=>{assert.equal(ev("safeUrl_('javascript:alert(1)')"),false);assert.equal(ev("safeUrl_('https://drive.google.com/file/d/test')"),true);assert.equal(ev("publicComplete_({descrierePublic:'Descriere',afis:'https://example.com/a',module:'bilete'})"),false);});
test('dependency cycle and blocker detection',()=>{assert.equal(ev("dependencyCycle_('a',['b'],[{id:'b',dependsOn:'a'}])"),true);assert.equal(ev("dependencyCycle_('a',['b'],[{id:'b',dependsOn:''}])"),false);assert.equal(ev("dependencyBlockers_({dependsOn:'a,b,c'},[{id:'a',stare:'Gata'},{id:'b',stare:'Nu se aplică'}]).join(',')"),'c');});
test('overnight and previous-day setup interval',()=>{assert.equal(ev("interval_({data:'2026-12-03',start:'23:00'}).reduce((a,b)=>b-a)"),120);assert.equal(ev("interval_({data:'2026-12-03',start:'18:30',sfarsit:'20:00',montaj:'18:00',montajData:'2026-12-02'}).reduce((a,b)=>b-a)"),1560);});
test('concurrency uses actual overlap, not sum of sequential reservations',()=>{assert.equal(ev("maxConcurrent_([{start:'2026-12-02T10:00',end:'2026-12-02T11:00',cantitate:2},{start:'2026-12-02T11:00',end:'2026-12-02T12:00',cantitate:3}],'2026-12-02T10:00','2026-12-02T12:00')"),3);assert.equal(ev("maxConcurrent_([{start:'2026-12-02T10:00',end:'2026-12-02T12:00',cantitate:2},{start:'2026-12-02T11:00',end:'2026-12-02T13:00',cantitate:3}],'2026-12-02T10:00','2026-12-02T12:00')"),5);});
test('readiness cannot hide missing or cancelled critical tasks',()=>{assert.equal(ev("readiness_({id:'e',module:'tech'},[{id:'t',eventId:'e',sablon:'x',stare:'Anulată'}],[{cod:'x',modul:'tech',critica:true,sarcina:'Rider'}]).gata"),0);assert.equal(ev("readiness_({id:'e',module:'tech'},[],[{cod:'x',modul:'tech',critica:true,sarcina:'Rider'}]).total"),1);assert.equal(ev("readiness_({id:'e',module:'tech'},[{id:'t',eventId:'e',sablon:'x',stare:'Nu se aplică'}],[{cod:'x',modul:'tech',critica:true,sarcina:'Rider'}]).gata"),1);});
test('production shared task counted for every representation',()=>{assert.equal(ev("readiness_({id:'e2',productionId:'p',module:'tech'},[{id:'t',eventId:'e1',productionId:'p',sablon:'x',stare:'Gata'}],[{cod:'x',modul:'tech',critica:true,sarcina:'Rider'}]).gata"),1);});
test('option expiration cannot exceed event date',()=>assert.equal(ev("optMin_('2027-01-02','2026-12-03')"),'2026-12-03'));
ev(`var fixtureEvents=[{id:'e1',titlu:'Show 1',data:'2026-12-03',start:'18:00',status:'Confirmat',module:'tech',productionId:'p',responsabil:'Mihai'},{id:'e2',titlu:'Show 2',data:'2026-12-03',start:'21:00',status:'Confirmat',module:'tech',productionId:'p',responsabil:'Mihai'}];var fixtureTasks=[];var fixtureTemplates=[{cod:'rider',modul:'tech',sarcina:'Rider',responsabil:'Mihai',zile:4,critica:true,scope:'producție',dependsOn:''},{cod:'confirm',modul:'tech',sarcina:'Confirmare',responsabil:'Mihai',zile:2,critica:true,scope:'producție',dependsOn:'rider'}];readAll_=()=>fixtureEvents;readTemplates_=()=>fixtureTemplates;readTable_=(sheet)=>sheet===SHEET_TASKS?fixtureTasks.map((t,i)=>({...t,_row:i+2})):[];appendTableRows_=(name,cols,num,rows)=>fixtureTasks.push(...rows.map(x=>({...x})));writeTableRow_=(n,c,nu,row,o)=>fixtureTasks[row-2]={...o};log_=()=>{};USER_={name:'Mihai',manager:true,finance:true,publish:true};readLists_=()=>({responsabili:['Mihai','Ioana'],spatii:[{name:'Sala mare'}],statusuri:['Confirmat','Opțiune','Anulat'],pauza:30});`);
test('generated dependencies and no duplicate shared tasks',()=>{ev("syncOperationsTasks_(fixtureEvents.map(e=>({ev:e,prev:null})))");assert.equal(ev("fixtureTasks.length"),2);assert.equal(ev("fixtureTasks[1].dependsOn===fixtureTasks[0].id"),true);ev("syncOperationsTasks_(fixtureEvents.map(e=>({ev:e,prev:null})))");assert.equal(ev("fixtureTasks.length"),2);});
ev("var originalTeam=team_;team_=()=>[{name:'Mihai'},{name:'Ioana'}]");
test('server rejects blocked completion, stale edits, and unprivileged reassignment',()=>{assert.match(ev("updateOperationsTask_(fixtureTasks[1].id,{stare:'Gata',expectedModified:fixtureTasks[1].modificatLa}).error"),/dependențele/);assert.match(ev("updateOperationsTask_(fixtureTasks[0].id,{stare:'Gata',expectedModified:'old'}).error"),/între timp/);ev("USER_={name:'Bogdan',manager:false,finance:false}");assert.match(ev("updateOperationsTask_(fixtureTasks[0].id,{stare:'Gata',expectedModified:fixtureTasks[0].modificatLa}).error"),/responsabilul/);ev("USER_={name:'Mihai',manager:true,finance:true,publish:true}");});
test('unblock dependent task after completion',()=>{assert.equal(ev("updateOperationsTask_(fixtureTasks[0].id,{stare:'Gata',expectedModified:fixtureTasks[0].modificatLa}).ok"),true);assert.equal(ev("updateOperationsTask_(fixtureTasks[1].id,{stare:'Gata',expectedModified:fixtureTasks[1].modificatLa}).ok"),true);});
test('server validation of event payload',()=>{assert.equal(ev("validate_({titlu:'test',data:'2026-02-30',start:'12:00',spatiu:'Sala mare'})"),'Data nu e validă.');assert.equal(ev("validate_({titlu:'test',data:'2026-12-02',start:'30:00',spatiu:'Sala mare'})"),'Oră invalidă.');assert.equal(ev("validate_({titlu:'test',data:'2026-12-02',start:'12:00',status:'Confirmat',spatiu:'Sala mare',afis:'javascript:alert(1)'})"),'Folosește linkuri HTTPS valide.');});
test('read API filters finance and prevents live record leaks',()=>{ev("USER_={name:'Bogdan',finance:false}");assert.equal(ev("'valoare' in redactEvent_({titlu:'a',valoare:200})"),false);assert.equal(ev("'cost' in redactRider_({cost:100})"),false);});
test('public feed excludes option and private records and internal fields',()=>{ev("readAll_=()=>[{id:'a',titlu:'public',descrierePublic:'OK',afis:'https://example.com/a',data:'2026-12-03',status:'Confirmat',vizibil:'Public',aprobatPublicare:'DA',valoare:100,note:'internal'},{id:'b',titlu:'private',descrierePublic:'OK',afis:'https://example.com/a',data:'2026-12-03',status:'Confirmat',vizibil:'Privat',aprobatPublicare:'DA'},{id:'c',titlu:'option',descrierePublic:'OK',afis:'https://example.com/a',data:'2026-12-03',status:'Opțiune',vizibil:'Public',aprobatPublicare:'DA'}]");assert.equal(ev("publicProgram_('2026-12').events.length"),1);assert.equal(ev("'note' in publicProgram_('2026-12').events[0]"),false);});
ev('team_=originalTeam');
test('live team sheet keeps instruction column D, role E and department F',()=>{ev("ss_=()=>({getSheetByName:()=>({getLastRow:()=>2,getMaxColumns:()=>6,getRange:(r,c,n,w)=>({getDisplayValues:()=>[['Mihai','manager@example.test','Activ','Instrucțiuni existente','Manager','Admin'].slice(0,w)]})})})");assert.equal(ev("member_('manager@example.test').manager"),true);assert.equal(ev("member_('manager@example.test').department"),'Admin');assert.equal(ev("team_()[0].role"),'Manager');});
test('shared task updates without transferring ownership or weakening dependency checks',()=>{
  ev("USER_={name:'Alina',manager:false,readonly:false};team_=()=>[{name:'Mihai'},{name:'Ioana'},{name:'Alina'}];fixtureTasks=[{id:'a',responsabil:'Bogdan',stare:'De făcut',modificatLa:'1',dependsOn:''},{id:'b',responsabil:'Omul de tură',stare:'De făcut',modificatLa:'1',dependsOn:'a'},{id:'c',responsabil:'Ioana',stare:'De făcut',modificatLa:'1'}]");
  assert.match(ev("updateOperationsTask_('b',{stare:'Gata',expectedModified:'1'}).error"),/dependențele/);
  assert.match(ev("updateOperationsTask_('c',{stare:'Gata',expectedModified:'1'}).error"),/responsabilul/);
  assert.match(ev("updateOperationsTask_('a',{responsabil:'Alina',expectedModified:'1'}).error"),/manager/);
  assert.equal(ev("updateOperationsTask_('a',{stare:'Gata',expectedModified:'1'}).ok"),true);
  assert.equal(ev("fixtureTasks[0].responsabil"),'Bogdan');
  assert.equal(ev("fixtureTasks[0].modificatDe"),'Alina');
  assert.equal(ev("updateOperationsTask_('b',{stare:'Gata',expectedModified:'1'}).ok"),true);
  assert.equal(ev("canUpdateTask_({responsabil:''},{name:'Alina',readonly:true},[])"),false);
  assert.equal(ev("canUpdateTask_({responsabil:''},{name:'Alina',readonly:false},[])"),true);
});
test('template validation reports exact failure and permits unrelated edits',()=>{
  ev("fixtureTemplates=[{cod:'X',dependsOn:'missing',scope:'eveniment'}]");
  assert.match(ev("templateWarning_()"),/X/);
  assert.equal(ev("workflowChanged_({note:'a',data:'2026-12-03'},{note:'b',data:'2026-12-03'})"),false);
  assert.equal(ev("workflowChanged_({data:'2026-12-03'},{data:'2026-12-04'})"),true);
});
test('archive cancellation independent of broken templates',()=>{
  ev("readAll_=()=>[{id:'e1',status:'Anulat',productionId:'p'},{id:'e2',status:'Confirmat',productionId:'p',module:'tech',data:'2026-12-03'}];fixtureTasks=[{id:'s',eventId:'e1',productionId:'p',modul:'tech',stare:'Gata'},{id:'a',eventId:'e1',stare:'De făcut'},{id:'b',eventId:'e1',stare:'Gata'}]");
  assert.equal(ev("cancelExistingTasks_({id:'e1',productionId:'p'}).length"),2);
  assert.equal(ev("fixtureTasks[0].eventId"),'e2');
  assert.equal(ev("fixtureTasks[0].stare"),'Gata');
  assert.equal(ev("fixtureTasks[1].stare"),'Anulată');
  assert.equal(ev("fixtureTasks[2].stare"),'Gata');
});
test('projection role can read and update own tasks but cannot change events or other tasks',()=>{
 ev("ss_=()=>({getSheetByName:()=>({getLastRow:()=>2,getMaxColumns:()=>6,getRange:()=>({getDisplayValues:()=>[['Liviu','projection@example.test','Activ','','Proiecție','Cinema']]})})})");
 assert.equal(ev("member_('projection@example.test').taskOnly"),true);
 assert.equal(ev("member_('projection@example.test').finance"),false);
 assert.equal(ev("member_('projection@example.test').readonly"),false);
 ev("USER_=member_('projection@example.test')");
 for(const a of ['bootstrap','task'])assert.equal(ev("actionAllowed_(USER_,'"+a+"')"),true);
 for(const a of ['save','archive','task_add','rider_save','reservation_save','document_save','history','folder_create','production_save','resource_save'])assert.equal(ev("actionAllowed_(USER_,'"+a+"')"),false);
 assert.equal(ev("canUpdateTask_({responsabil:'Liviu'},USER_,[])"),true);
 for(const a of ['Ioana','Bogdan','Omul de tură',''])assert.equal(ev("canUpdateTask_({responsabil:'"+a+"'},USER_,[])"),false);
 assert.equal(ev("redactData_({events:[{valoare:200}],rider:[{cost:20}],documents:[{tip:'Contract'}],productions:[{note:'finance'}],tasks:[],lists:{}}).documents.length"),0);
});
test('cinema requires exact auditorium and interval and blocks overlapping events',()=>{
 ev("USER_={name:'Ioana',manager:false,finance:true};readLists_=()=>({spatii:[{name:'Sala mare'},{name:'Republica Culture Hub'}],statusuri:['Confirmat'],responsabili:['Ioana','Liviu'],pauza:30}); PAUZA_=30");
 assert.match(ev("validate_({titlu:'Film',tip:CINEMA_TYPE,data:'2026-12-03',start:'18:00',spatiu:'Sala mare',status:'Confirmat'})"),/final/);
 assert.match(ev("validate_({titlu:'Film',tip:CINEMA_TYPE,data:'2026-12-03',start:'18:00',sfarsit:'20:00',spatiu:'Republica Culture Hub',status:'Confirmat'})"),/Sala mare/);
 ev("var cinemaRows=[['CIN01','cinema','Material','Operator test',2,'DA','','','eveniment','Critică','eveniment'],['CIN02','cinema','Test','Operator test',0,'DA','','CIN01','eveniment','Critică','eveniment'],['CIN03','cinema','Concession','Alina',1,'DA','','','eveniment','Critică','eveniment'],['CIN04','cinema','Bar','Matei Jr',1,'DA','','','eveniment','Critică','eveniment'],['CIN05','cinema','Execuție','Operator test',0,'','','CIN02','eveniment','Normală','eveniment']];ss_=()=>({getSheetByName:()=>({getLastRow:()=>cinemaRows.length+1,getLastColumn:()=>11,getRange:()=>({getDisplayValues:()=>cinemaRows})})});fixtureTemplates=sheetReadTemplates();fixtureTasks=[];");
 ev("var film={id:'film',titlu:'Film',tip:CINEMA_TYPE,data:'2026-12-03',start:'18:00',sfarsit:'20:00',acces:'17:45',spatiu:'Sala mare',status:'Confirmat',responsabil:'Ioana',module:'cinema'}");
 assert.equal(ev("validate_(film)"),'');
 assert.equal(ev("findConflicts_(film,[{id:'show',data:film.data,start:'19:00',sfarsit:'21:00',spatiu:'Sala mare',status:'Confirmat'}],[]).length"),1);
 assert.equal(ev("findConflicts_(film,[{id:'show',data:film.data,start:'19:00',sfarsit:'21:00',spatiu:'Republica Culture Hub',status:'Confirmat'}],[]).length"),0);
 assert.equal(ev("findConflicts_(film,[{id:'show',data:film.data,start:'19:00',sfarsit:'21:00',spatiu:'Toată locația',status:'Confirmat'}],[]).length"),1);
 assert.equal(ev("staffWindows_(film)[0].who"),'Operator test');
 assert.equal(ev("findConflicts_(film,[{id:'show',data:film.data,start:'19:00',sfarsit:'21:00',montaj:'17:00',deschide:'Operator test',spatiu:'Republica Culture Hub',status:'Confirmat'}],[]).some(c=>c.motiv.includes('Operator test'))"),true);
 assert.equal(ev("cinemaTemplateWarning_(fixtureTemplates,film)"),'');
 assert.match(ev("cinemaTemplateWarning_([],film)"),/Șabloane/);
 assert.equal(ev("modsOf_({...film,module:''}).includes('cinema')"),true);
});
test('cinema generates five tasks once, with projection and concession responsibilities and dependencies',()=>{
 ev("fixtureEvents=[film];readAll_=()=>fixtureEvents;fixtureTasks=[];fixtureTemplates=sheetReadTemplates();");
 assert.equal(ev("validateOperationsTemplates().templates"),5);
 ev("syncOperationsTasks_([{ev:film,prev:null}]);syncOperationsTasks_([{ev:film,prev:film}])");
 assert.equal(ev("fixtureTasks.length"),5);
 assert.equal(ev("fixtureTasks.filter(t=>t.responsabil==='Operator test').length"),3);
 assert.equal(ev("fixtureTasks.find(t=>t.sablon==='CIN02').dependsOn===fixtureTasks.find(t=>t.sablon==='CIN01').id"),true);
 assert.equal(ev("fixtureTasks.filter(t=>t.critica==='DA').length"),4);
 ev("cinemaRows[1][3]='Operator nou';cinemaRows[1][4]=1;fixtureTemplates=sheetReadTemplates()");
 assert.equal(ev("cinemaOperator_({...film,id:'new'},fixtureTemplates,fixtureTasks)"),'Operator nou');
 assert.equal(ev("cinemaOperator_(film,fixtureTemplates,fixtureTasks)"),'Operator test');
 assert.equal(ev("taskDeadline_(fixtureTemplates[1],film)"),'2026-12-02');
 assert.equal(ev("validateOperationsTemplates().templates"),5);
});
test('communication and operations-finance roles keep distinct rights and attribution is not financial',()=>{
 ev("ss_=()=>({getSheetByName:()=>({getLastRow:()=>3,getMaxColumns:()=>6,getRange:()=>({getDisplayValues:()=>[['Mara','mara@example.test','Activ','','Comunicare',''],['Diana','diana@example.test','Activ','','Operațional + Financiar','']]})})})");
 assert.equal(ev("member_('mara@example.test').finance"),false);
 assert.equal(ev("member_('mara@example.test').publish"),true);
 assert.equal(ev("actionAllowed_(member_('mara@example.test'),'save')"),true);
 assert.equal(ev("member_('diana@example.test').finance"),true);
 assert.equal(ev("member_('diana@example.test').role"),'Operațional');
 assert.equal(ev("member_('diana@example.test').publish"),false);
 ev("USER_=member_('mara@example.test')");
 assert.equal(ev("redactEvent_({adusDe:'Mara',valoare:100}).adusDe"),'Mara');
 assert.equal(ev("'valoare' in redactEvent_({adusDe:'Mara',valoare:100})"),false);
 assert.equal(ev("FINANCE_FIELDS.includes('adusDe')"),false);
 ev("USER_={taskOnly:true,finance:false}");
 assert.equal(ev("'adusDe' in redactEvent_({adusDe:'Mara'})"),false);
});
test('projection API whitelists event fields and task-only action responses',()=>{
 ev("USER_={name:'Liviu',taskOnly:true,finance:false};var privateEvent={id:'e',titlu:'Film',data:'2026-12-03',start:'18:00',sfarsit:'20:00',spatiu:'Sala mare',client:'client xyz',contact:'phone xyz',contactTehnic:'tech xyz',note:'notes xyz',tehnic:'technical xyz',valoare:10,adusDe:'a'}");
 for(const k of ['client','contact','contactTehnic','note','tehnic','valoare','adusDe'])assert.equal(ev("'"+k+"' in redactEvent_(privateEvent)"),false);
 assert.equal(ev("redactEvent_(privateEvent).start"),'18:00');
 assert.equal(ev("'contact' in redactResponse_({event:privateEvent}).event"),false);
 assert.equal(ev("redactData_({events:[privateEvent],rider:[{note:'phone xyz'}],documents:[],productions:[],tasks:[],lists:{}}).rider.length"),0);
});
test('resource endpoint rejects overlapping capacity and accepts sequential/cancelled bookings',()=>{
 ev("var bookings=[{id:'r1',eventId:'e1',resourceId:'audio',start:'2026-12-03T18:00',end:'2026-12-03T20:00',cantitate:2,stare:'Rezervat'}];readTable_=sheet=>sheet==='Resurse'?[{id:'audio',nume:'Audio',cantitate:2}]:sheet==='RezervariResurse'?bookings:[];readAll_=()=>[{id:'e1',status:'Confirmat'},{id:'e2',status:'Confirmat'}];persistEntity_=(s,c,n,i,a)=>({ok:true,row:i});var book={eventId:'e2',resourceId:'audio',start:'2026-12-03T19:00',end:'2026-12-03T21:00',cantitate:1,stare:'Rezervat'}");
 assert.match(ev("saveReservation_(book).error"),/Capacitate/);
 assert.equal(ev("saveReservation_({...book,start:'2026-12-03T20:00'}).ok"),true);
 assert.equal(ev("saveReservation_({...book,stare:'Anulat'}).ok"),true);
 assert.match(ev("saveReservation_({...book,end:book.start}).error"),/Interval/);
});

test('dedicated accounting confirmation grant preserves read-only and existing commercial access',()=>{
 ev("ss_=()=>({getSheetByName:()=>({getLastRow:()=>6,getMaxColumns:()=>7,getRange:()=>({getDisplayValues:()=>[['Vicky','vicky@example.test','Doar citire','','Comercial','','DA'],['Alina','alina@example.test','Activ','','Comercial','','DA'],['Matei','matei@example.test','Doar citire','','Comercial','',''],['Ioana','ioana@example.test','Activ','','Comercial','',''],['Liviu','liviu@example.test','Activ','','Proiecție','','DA']]})})})");
 assert.equal(ev("member_('vicky@example.test').readonly"),true);
 assert.equal(ev("actionAllowed_(member_('vicky@example.test'),'finance_add')"),true);
 for(const a of ['save','task','archive','document_save'])assert.equal(ev("actionAllowed_(member_('vicky@example.test'),'"+a+"')"),false);
 assert.equal(ev("actionAllowed_(member_('alina@example.test'),'finance_add')"),true);
 assert.equal(ev("actionAllowed_(member_('alina@example.test'),'save')"),true);
 for(const n of ['matei','ioana','liviu'])assert.equal(ev("actionAllowed_(member_('"+n+"@example.test'),'finance_add')"),false);
});
test('API dispatch checks member role before any mutation (mocked OAuth)',()=>{
 ev("json_=x=>x;verify_=token=>token==='expired'?{error:'unauthorized'}:{email:token};member_=email=>({manager:{name:'M',manager:true,finance:true},projection:{name:'P',taskOnly:true},read:{name:'R',readonly:true},communication:{name:'C',finance:false,publish:true},commercial:{name:'S',finance:true},operations:{name:'O',finance:false}}[email]||null);getData=()=>({user:USER_});saveEvent=()=>({ok:true});taskUpdate=()=>({ok:true});var api=(token,action)=>doPost({postData:{contents:JSON.stringify({token,action})}})");
 assert.equal(ev("api('expired','bootstrap').error"),'unauthorized');
 assert.equal(ev("api('inactive','bootstrap').error"),'not_member');
 for(const role of ['manager','projection','read','communication','commercial','operations'])assert.equal(ev("!!api('"+role+"','bootstrap').user"),true);
 for(const role of ['projection','read'])assert.equal(ev("api('"+role+"','save').error"),'forbidden');
 assert.equal(ev("api('projection','task').ok"),true);
 for(const role of ['manager','communication','commercial','operations'])assert.equal(ev("api('"+role+"','save').ok"),true);
});

test('finance totals ignore unverified legacy advance and include only confirmed receipts',()=>{
 ev("var finEvent={id:'f',status:'Confirmat',valoare:10000,avans:3000,adusDe:'Ioana'},finRows=[]");
 assert.equal(ev("financeTotals_(finEvent,finRows).eligible"),0);
 assert.equal(ev("financeTotals_(finEvent,finRows).balance"),1000000);
 ev("finRows=[{eventId:'f',tip:'Încasare',suma:4000},{eventId:'f',tip:'Încasare',suma:9000,anulatLa:'1'}]");
 assert.equal(ev("financeTotals_(finEvent,finRows).eligible"),0);
 assert.equal(ev("financeTotals_(finEvent,finRows).balance"),600000);
 assert.equal(ev("financeTotals_(finEvent,[{eventId:'f',tip:'Încasare',suma:9999.99}]).eligible"),0);
 assert.equal(ev("financeTotals_(finEvent,[{eventId:'f',tip:'Încasare',suma:10000}]).eligible"),200000);
 ev("finRows.push({eventId:'f',tip:'Comision decontat',suma:2000})");
 assert.equal(ev("financeTotals_(finEvent,finRows).due"),0);
 assert.equal(ev("financeTotals_(finEvent,finRows).excess"),200000);
 ev("finRows.push({eventId:'f',tip:'Încasare',suma:7000})");
 assert.equal(ev("financeTotals_(finEvent,finRows).eligible"),200000);
 assert.equal(ev("financeTotals_({...finEvent,adusDe:'Mara'},finRows).eligible"),0);
 assert.equal(ev("financeTotals_({...finEvent,status:'Anulat'},finRows).eligible"),0);
 assert.equal(ev("financeTotals_({...finEvent,valoare:''},finRows).balance"),null);
 assert.equal(ev("financeTotals_({...finEvent,valoare:''},finRows).eligible"),0);
});
test('finance API permissions and absence of ledger from non-finance roles',()=>{
 ev("USER_={name:'Ioana',finance:true};");
 assert.equal(ev("actionAllowed_(USER_,'finance_add')"),false);
 assert.equal(ev("financeAdd_({}).error.includes('contabilitatea')"),true);
 for(const role of ['commercial','communication','operations','projection','read'])assert.equal(ev("api('"+role+"','finance_add').error"),'forbidden');
 assert.equal(ev("actionAllowed_({accounting:true,finance:true,financeWrite:true},'finance_add')"),true);
 assert.equal(ev("actionAllowed_({accounting:true,finance:true},'save')"),false);
 assert.equal(ev("actionAllowed_({accounting:true,readonly:true},'finance_add')"),false);
 ev("USER_={finance:false};var finPrivate=redactData_({events:[],rider:[],documents:[],lists:{},financialLedger:[{suma:10}],archivedFinancialEvents:[{valoare:100}],financeReady:true})");
 assert.equal(ev("'financialLedger' in finPrivate"),false);
 assert.equal(ev("'archivedFinancialEvents' in finPrivate"),false);
});
test('finance write locks, duplicate references, premature commission, historical overpayment and voids',()=>{
 ev("USER_={name:'Accounting',email:'accounting@example.test',finance:true,accounting:true,financeWrite:true};ss_=()=>({getSheetByName:()=>({})});readAll_=()=>[finEvent];finRows=[];readTable_=()=>finRows.map((r,i)=>({...r,_row:i+2}));appendTableRows_=(name,cols,num,rs)=>finRows.push(...rs);writeTableRow_=(name,cols,num,row,o)=>finRows[row-2]=o;var receipt={eventId:'f',tip:'Încasare',data:'2026-12-02',suma:4000,referinta:'Factura 123 / extras 1'}");
 assert.equal(ev("financeAdd_({...receipt,tip:'Comision decontat',suma:100}).error.includes('depășește')"),true);
 assert.equal(ev("financeAdd_(receipt).ok"),true);
 assert.equal(ev("financeAdd_(receipt).error.includes('deja')"),true);
 assert.equal(ev("financeAdd_({...receipt,referinta:'Other',suma:10.123}).error.length>0"),true);
 assert.equal(ev("financeAdd_({...receipt,tip:'Comision decontat',suma:900}).error.includes('depășește')"),true);
 assert.equal(ev("financeAdd_({...receipt,tip:'Comision decontat',suma:2000,istoric:true,note:'Plătit înainte de confirmare'}).ok"),true);
 assert.equal(ev("financeTotals_(finEvent,finRows).excess"),200000);
 assert.equal(ev("financeVoid_(finRows[0].id,'Extras greșit').ok"),true);
 assert.equal(ev("financeTotals_(finEvent,finRows).received"),0);
 assert.equal(ev("financeVoid_(finRows[0].id,'again').error.length>0"),true);
 assert.equal(ev("finRows.length"),2);
});


test('Downloads lists only valid dated offer folders and PDF variants; all members can read, no arbitrary Drive IDs',()=>{
  ev(`var iter=a=>{let i=0;return {hasNext:()=>i<a.length,next:()=>a[i++]}};var file=(id,name,type='application/pdf',size=300,trashed=false)=>({getId:()=>id,getName:()=>name,getSize:()=>size,isTrashed:()=>trashed,getMimeType:()=>type,getParents:()=>iter([{getId:()=> 'active-folder'}]),getBlob:()=>({getBytes:()=>[37,80,68,70]})});var f1=file('d','Diana — Diana Losonti.pdf'),f2=file('m','Mara — Mara Gavra.pdf'),f3=file('j','Matei Jr — Matei Miko Jr.pdf');var folder=(name,files)=>({getName:()=>name,getId:()=> 'active-folder',isTrashed:()=>false,getFilesByType:type=>iter(files.filter(f=>f.getMimeType()===type))});var fixtureRoot={getFolders:()=>iter([folder('Ofertă [2027-02-28]',[f1,f2,f3,file('big','Diana — Big.pdf','application/pdf',20000000),file('trash','Diana — Trash.pdf','application/pdf',300,true),file('sheet','Diana — Doc.pdf','text/plain'),file('other','Contract.pdf')]),folder('Expirată [2026-12-01]',[file('expired','Mara — Old.pdf')]),folder('Invalidă [2027-02-30]',[file('invalid','Mara — Invalid.pdf')]),folder('Contracte',[file('secret','Mara — Private.pdf')])])};downloadsRoot_=()=>fixtureRoot;DriveApp={getFileById:id=>[f1,f2,f3].find(f=>f.getId()===id)};Utilities.base64Encode=()=> 'JVBERg==';USER_={name:'Matei Jr',readonly:true};`);
  assert.equal(ev('downloadsList_().offers.length'),1);
  assert.equal(ev('downloadsList_().offers[0].variants.length'),3);
  assert.equal(ev('downloadsList_().offers[0].variants[0].id'),'j');
  assert.equal(ev("downloadsGet_('j').filename"),'Republica 1963 - Ofertă - Matei Miko Jr.pdf');
  for(const id of ['expired','invalid','secret','big','trash','sheet','other','unrelated'])assert(ev("downloadsGet_('"+id+"').error"));
  ev("USER_={name:'Matei',readonly:true}");assert.equal(ev('downloadsList_().offers[0].variants.some(v=>v.mine)'),false);
  for(const user of [{readonly:true},{taskOnly:true},{accounting:true},{manager:true}]){context.u=user;assert.equal(ev("actionAllowed_(u,'downloads_get')"),true);}
  ev('USER_=null');assert.equal(ev("downloadsGet_('j').error"),'forbidden');assert.equal(ev('downloadsList_().error'),'forbidden');
});

console.log(checks.length+' backend checks passed');
