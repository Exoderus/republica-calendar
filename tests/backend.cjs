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
context.Utilities.parseDate=(s,tz,pattern)=>new Date(s.replace(' ','T')+':00+02:00');
test('HOLD has exact 24/48/72-hour expiry capped by event start and overnight fallback',()=>{
 const now=Date.parse('2026-12-03T08:00:00Z');
 for(const hours of [24,48,72])assert.equal(ev(`holdDeadline_('2026-12-10','18:00',${hours},${now})`),new Date(now+hours*3600000).toISOString());
 assert.equal(ev(`holdDeadline_('2026-12-04','09:00',72,${now})`),'2026-12-04T07:00:00.000Z');
 assert.equal(ev(`holdDeadline_('2026-12-03','09:00',24,${now})`),'');
 assert.equal(ev(`holdDeadline_('2026-12-04','09:00',10,${now})`),'');
 assert.equal(ev("holdEnd_('23:30')"),'01:30');
 assert.equal(ev(`holdExpired_({status:'Opțiune',optiunePana:'2026-12-03T08:00:00.000Z'},${now})`),true);
 assert.equal(ev(`holdExpired_({status:'Opțiune',optiunePana:'2026-12-03'},${now})`),false);
 assert.equal(ev("clean_({status:'Opțiune',data:'2026-12-04',optiunePana:'2026-12-04T07:00:00.000Z'}).optiunePana"),'2026-12-04T07:00:00.000Z');
});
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
 ev("var nextFilm={...film,id:'nextFilm',acces:'',start:'20:15',sfarsit:'22:00'}");
 assert.equal(ev("findConflicts_(film,[nextFilm],[]).length"),0);
 assert.equal(ev("findConflicts_(nextFilm,[film],[]).length"),0);
 assert.match(ev("findConflicts_(film,[{...nextFilm,start:'20:14'}],[])[0].pauza"),/15 minute/);
 assert.equal(ev("findConflicts_(film,[{...nextFilm,start:'19:59'}],[]).length>0"),true);
 assert.match(ev("findConflicts_(film,[{...nextFilm,tip:'Concert'}],[])[0].pauza"),/30 minute/);
 assert.match(ev("findConflicts_({...nextFilm,tip:'Concert'},[film],[])[0].pauza"),/30 minute/);
 assert.equal(ev("findConflicts_(film,[{...nextFilm,tip:'Concert',start:'20:30'}],[]).length"),0);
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
 assert.equal(ev("financeTotals_(finEvent,[{eventId:'f',tip:'Încasare',suma:10000}]).eligible"),0);
 assert.equal(ev("financeTotals_(finEvent,[{eventId:'f',tip:'Încasare',suma:10000}]).pending"),true);
 ev("finRows.push({eventId:'f',tip:'Comision decontat',suma:2000})");
 assert.equal(ev("financeTotals_(finEvent,finRows).due"),0);
 assert.equal(ev("financeTotals_(finEvent,finRows).excess"),0); // historical settlement preserved, overpayment not yet known
 ev("finRows.push({eventId:'f',tip:'Încasare',suma:7000},{eventId:'f',tip:'Costuri eveniment',suma:2500},{eventId:'f',tip:'RADEF',suma:1000},{eventId:'f',tip:'Taxe',suma:500})");
 assert.equal(ev("financeTotals_(finEvent,finRows).afterCosts"),750000);
 assert.equal(ev("financeTotals_(finEvent,finRows).afterRadef"),650000);
 assert.equal(ev("financeTotals_(finEvent,finRows).netProfit"),600000);
 assert.equal(ev("financeTotals_(finEvent,finRows).eligible"),120000);
 assert.equal(ev("financeTotals_(finEvent,finRows).excess"),80000);
 assert.equal(ev("financeTotals_({...finEvent,adusDe:'Mara'},finRows).eligible"),0);
 assert.equal(ev("financeTotals_({...finEvent,status:'Anulat'},finRows).eligible"),0);
 assert.equal(ev("financeTotals_({...finEvent,valoare:''},finRows).balance"),null);
 assert.equal(ev("financeTotals_({...finEvent,valoare:''},finRows).eligible"),0);
});
test('commission on net profit requires three explicit valid deductions, full receipt and exact attribution',()=>{
 ev("var netRows=[{eventId:'f',tip:'Încasare',suma:10000},{eventId:'f',tip:'Costuri eveniment',suma:2000},{eventId:'f',tip:'RADEF',suma:1000},{eventId:'f',tip:'Taxe',suma:0}]");
 assert.equal(ev("financeTotals_(finEvent,netRows).netProfit"),700000);
 assert.equal(ev("financeTotals_(finEvent,netRows).eligible"),140000);
 assert.equal(ev("financeTotals_({...finEvent,commissionRate:'25'},netRows).eligible"),175000);
 assert.equal(ev("financeTotals_({...finEvent,commissionRate:'20'},netRows).eligible"),140000);
 assert.equal(ev("financeTotals_({...finEvent,commissionRate:'30'},netRows).pending"),true);
 assert.equal(ev("financeTotals_({...finEvent,commissionRate:'30'},netRows).eligible"),0);
 assert.equal(ev("financeTotals_({...finEvent,commissionRate:'25'},netRows.concat({eventId:'f',tip:'Comision decontat',suma:1400})).due"),35000);
 assert.equal(ev("financeTotals_({...finEvent,commissionRate:'25',sharedContractId:'parent'},netRows).eligible"),0);
 assert.equal(ev("actionAllowed_({manager:true,finance:true,financeWrite:true},'finance_rate')"),true);
 assert.equal(ev("actionAllowed_({accounting:true,finance:true,financeWrite:true},'finance_rate')"),false);
 assert.equal(ev("clean_({commissionRate:'25'}).commissionRate"),undefined);

 assert.equal(ev("financeTotals_({...finEvent,adusDe:' IOANA '},netRows).eligible"),140000);
 assert.equal(ev("financeTotals_({...finEvent,adusDe:'Ioana / Mara'},netRows).eligible"),0);
 assert.equal(ev("financeTotals_({...finEvent,sharedContractId:'parent'},netRows).eligible"),0);
 assert.equal(ev("financeTotals_(finEvent,netRows.slice(0,3)).pending"),true);
 assert.equal(ev("financeTotals_(finEvent,netRows.map(r=>r.tip==='Taxe'?{...r,suma:''}:r)).eligible"),0);
 assert.equal(ev("financeTotals_(finEvent,netRows.map(r=>r.tip==='Taxe'?{...r,anulatLa:'1'}:r)).pending"),true);
 assert.equal(ev("financeTotals_(finEvent,netRows.concat(netRows[3])).pending"),true);
 assert.equal(ev("financeTotals_(finEvent,netRows.map(r=>r.tip==='Încasare'?{...r,suma:9999.99}:r)).eligible"),0);
 assert.equal(ev("financeTotals_(finEvent,netRows.map(r=>r.tip==='Taxe'?{...r,suma:8000}:r)).netProfit"),-100000);
 assert.equal(ev("financeTotals_(finEvent,netRows.map(r=>r.tip==='Taxe'?{...r,suma:8000}:r)).eligible"),0);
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
 assert.equal(ev("financeAdd_({...receipt,tip:'Comision decontat',suma:100}).error.includes('deducerile')"),true);
 assert.equal(ev("financeAdd_(receipt).ok"),true);
 assert.equal(ev("financeAdd_(receipt).error.includes('deja')"),true);
 assert.equal(ev("financeAdd_({...receipt,referinta:'Other',suma:10.123}).error.length>0"),true);
 assert.equal(ev("financeAdd_({...receipt,tip:'Comision decontat',suma:900}).error.includes('deducerile')"),true);
 assert.equal(ev("financeAdd_({...receipt,tip:'Comision decontat',suma:2000,istoric:true,note:'Plătit înainte de confirmare'}).ok"),true);
 assert.equal(ev("financeTotals_(finEvent,finRows).excess"),0);
 assert.equal(ev("financeTotals_(finEvent,finRows).settled"),200000);
 assert.equal(ev("financeVoid_(finRows[0].id,'Extras greșit').ok"),true);
 assert.equal(ev("financeTotals_(finEvent,finRows).received"),0);
 assert.equal(ev("financeVoid_(finRows[0].id,'again').error.length>0"),true);
 assert.equal(ev("finRows.length"),2);
});
test('deductions use audited final totals, explicit zero, server eligibility and no premature additional payment',()=>{
 ev("finRows=[];var deduction={eventId:'f',data:'2026-12-02',referinta:'Calcul contabil',tip:'Costuri eveniment',suma:2500}");
 assert.equal(ev("financeAdd_({...receipt,suma:10000}).ok"),true);
 assert.equal(ev("financeAdd_(deduction).ok"),true);
 assert.match(ev("financeAdd_({...deduction,referinta:'Another'}).error"),/deja/);
 for(const invalid of ["''","' '","null","false","-1","12.345"])assert(ev("financeAdd_({...deduction,tip:'RADEF',suma:"+invalid+"}).error"));
 assert.equal(ev("financeAdd_({...deduction,tip:'RADEF',suma:1000}).ok"),true);
 assert.equal(ev("financeAdd_({...deduction,tip:'Taxe',suma:0}).ok"),true);
 assert.equal(ev("financeTotals_(finEvent,finRows).eligible"),130000);
 assert.match(ev("financeAdd_({...receipt,tip:'Comision decontat',suma:1300.01}).error"),/depășește/);
 assert.equal(ev("financeAdd_({...receipt,tip:'Comision decontat',suma:1300}).ok"),true);
 assert.equal(ev("financeTotals_(finEvent,finRows).due"),0);
 assert.equal(ev("financeVoid_(finRows.find(r=>r.tip==='Costuri eveniment').id,'Corecție total').ok"),true);
 assert.equal(ev("financeTotals_(finEvent,finRows).pending"),true);
 assert.equal(ev("financeTotals_(finEvent,finRows).settled"),130000);
 assert.equal(ev("financeAdd_({...deduction,suma:3500}).ok"),true);
 assert.equal(ev("financeTotals_(finEvent,finRows).excess"),20000);
 ev("readAll_=()=>[{...finEvent,adusDe:'Mara'}]");
 assert.match(ev("financeAdd_({...deduction,tip:'RADEF'}).error"),/Ioana/);
 ev("readAll_=()=>[finEvent]");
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


test('contract permissions separate PDF reading, upload and AI from accounting and operational rights',()=>{
 for(const [u,read,write] of [[{finance:true,manager:true},true,true],[{finance:true,role:'Comercial'},true,true],[{finance:true,readonly:true},true,false],[{finance:true,accounting:true},true,false],[{finance:false,role:'Comunicare'},false,false],[{finance:false,taskOnly:true},false,false]]){
  context.u=u;assert.equal(ev("actionAllowed_(u,'contract_get')"),read);assert.equal(ev("actionAllowed_(u,'contract_upload')"),write);assert.equal(ev("actionAllowed_(u,'contract_analyze')"),write);
 }
 ev("USER_={finance:false};var contractPrivate=redactData_({events:[],rider:[],documents:[{tip:'Contract',titlu:'Contract PDF — x.pdf'}],lists:{},contractAiReady:true})");
 assert.equal(ev('contractPrivate.documents.length'),0);assert.equal(ev("'contractAiReady' in contractPrivate"),false);
 assert(ev("contractUpload_('e','x.pdf','abc').error"));assert(ev("contractGet_('e','x').error"));
});

test('contract PDF upload is validated, event scoped, version preserving and duplicate safe',()=>{
 ev(`var ctrRows=[],ctrFiles=[],ctrEvents=[{id:'e1',titlu:'Eveniment 1',arhivat:'',modificatLa:'1'},{id:'e2',titlu:'Eveniment 2',arhivat:'DA'}];var ctrFolder={getId:()=> 'eventfolder',getFilesByType:()=>iter(ctrFiles),createFile:blob=>{const f={getName:()=>blob.name,getId:()=> 'file'+ctrFiles.length,isTrashed:()=>false,getMimeType:()=> 'application/pdf',getSize:()=>blob.bytes.length,getBlob:()=>({getBytes:()=>blob.bytes}),getParents:()=>iter([{getId:()=> 'eventfolder'}])};ctrFiles.push(f);return {...f,getId:()=> 'file'+(ctrFiles.length-1)};}};contractEventFolder_=(id,create)=>id==='e1'?ctrFolder:null;readAll_=()=>ctrEvents;readTable_=()=>ctrRows.map((x,i)=>({...x,_row:i+2}));appendTableRows_=(name,cols,num,rows)=>ctrRows.push(...rows);persistEntity_=(name,cols,num,row)=>{const r={...row,id:'doc'+ctrRows.length,modificatLa:'1'};ctrRows.push(r);return {ok:true,row:r}};USER_={finance:true,name:'Ioana'};Utilities.base64Decode=s=>s==='JVBERi0='?[37,80,68,70,45]:s==='JVBERi0x'?[37,80,68,70,45,49]:[1,2,3];Utilities.computeDigest=(a,b)=>Array(32).fill(b.length);Utilities.DigestAlgorithm={SHA_256:'sha256'};Utilities.newBlob=(bytes,mime,name)=>({bytes,mime,name});DriveApp.getFileById=id=>ctrFiles[Number(id.slice(4))];`);
 // Make created Drive IDs stable, independent of later uploads.
 ev(`ctrFolder.createFile=blob=>{const id='file'+ctrFiles.length,f={getName:()=>blob.name,getId:()=>id,isTrashed:()=>false,getMimeType:()=> 'application/pdf',getSize:()=>blob.bytes.length,getBlob:()=>({getBytes:()=>blob.bytes}),getParents:()=>iter([{getId:()=> 'eventfolder'}])};ctrFiles.push(f);return f};`);
 assert(ev("contractUpload_('e1','x.docx','JVBERi0=').error"));
 assert(ev("contractUpload_('e1','x.pdf','AAAA').error"));
 assert(ev("contractUpload_('e2','x.pdf','JVBERi0=').error"));
 assert.equal(ev("contractUpload_('e1','Contract.pdf','JVBERi0=').ok"),true);
 assert.equal(ev("contractUpload_('e1','Copy.pdf','JVBERi0=').duplicate"),true);
 assert.equal(ev("contractUpload_('e1','Act aditional.pdf','JVBERi0x').ok"),true);
 assert.equal(ev("ctrRows.length"),2);assert.equal(ev("ctrFiles.length"),2);
 assert.equal(ev("contractGet_('e1','doc0').ok"),true);
 assert(ev("contractGet_('e2','doc0').error"));assert(ev("contractGet_('e1','file0').error"));
 ev("ctrFiles[0].getParents=()=>iter([{getId:()=> 'other-folder'}])");assert(ev("contractGet_('e1','doc0').error"));
 ev("USER_={finance:true,readonly:true};");assert(ev("contractUpload_('e1','Contract.pdf','JVBERi0=').error"));
});

test('AI extraction is opt-in and returns only valid review proposals, never payment or commission fields',()=>{
 ev(`USER_={finance:true,name:'Ioana'};contractAiReady_=()=>false;`);
 assert(ev("contractAnalyze_('e1','doc1',false).error"));assert(ev("contractAnalyze_('e1','doc1',true).error"));
 ev(`var proposed=contractSuggestions_({suggestions:[{field:'valoare',value:'10000.25',evidence:'10.000,25 lei',page:2},{field:'valoare',value:'20000',evidence:'duplicate'},{field:'data',value:'2027-02-30',evidence:'bad date'},{field:'start',value:'99:00',evidence:'bad hour'},{field:'avans',value:'100 EUR',evidence:'currency'},{field:'status',value:'Confirmat',evidence:'unsafe'},{field:'adusDe',value:'Ioana',evidence:'unsafe'},{field:'incasat',value:'10000',evidence:'unsafe'},{field:'tehnic',value:'mixer',evidence:'Rider',page:1}],warnings:['Verifică anexele']})`);
 assert.equal(ev("proposed.suggestions.map(x=>x.field).join(',')"),'valoare,tehnic');assert.equal(ev("proposed.suggestions[0].value"),'10000.25');
 assert.equal(ev("ctrRows.length"),2);assert.equal(ev("ctrEvents[0].modificatLa"),'1');
});

test('contract facts cannot overwrite performance hours or duplicate production totals',()=>{
 ev(`var checkedContract=contractSuggestions_({suggestions:[{field:'start',value:'17:00',evidence:'Interval contractual de folosință',page:1},{field:'sfarsit',value:'22:00',evidence:'Eliberarea spațiului',page:1},{field:'valoare',value:'10000',evidence:'Preț contract',page:2},{field:'paymentTerms',value:'15 zile lucrătoare de la transmiterea facturii',evidence:'Art. 3.4',page:2}]},true)`);
 assert.equal(ev("checkedContract.suggestions.length"),0);
 assert.equal(ev("checkedContract.facts.map(x=>x.field).join(',')"),'rentalStart,rentalEnd,rentAmount,paymentTerms');
 assert.match(ev("checkedContract.warnings[0]"),/o singură dată/);
 assert.equal(ev("contractSuggestions_({suggestions:[{field:'start',value:'18:30',evidence:'Spectacolul începe la 18:30'},{field:'valoare',value:'10000',evidence:'Prețul chiriei 10000 RON'}]}).suggestions.length"),2);
});

test('mixed contract preserves stated VAT and distinct services without mapping full amount to rent',()=>{
 ev(`var mixedContract=contractSuggestions_({suggestions:[{field:'rentAmount',value:'10000',evidence:'Chirie explicită'},{field:'servicesBreakdown',value:'Servicii tehnice 1000 lei + TVA',evidence:'Art. 4'},{field:'vatTreatment',value:'Serviciile + TVA, chiria fără TVA',evidence:'Art. 4'},{field:'contractTotal',value:'11000',evidence:'Total fără TVA'},{field:'valoare',value:'11000',evidence:'Total, greșit mapat'},{field:'vatTotal',value:'190',evidence:'TVA înscris explicit'},{field:'grossTotal',value:'11190',evidence:'Total de plată'}]})`);
 assert.equal(ev("mixedContract.suggestions.length"),0);
 assert.equal(ev("mixedContract.facts.find(x=>x.field==='rentAmount').value"),'10000');
 assert.equal(ev("mixedContract.facts.find(x=>x.field==='grossTotal').value"),'11190');
 assert.match(ev("mixedContract.warnings[0]"),/Contract cu servicii/);
});
test('required facts preserve full shared rent and occupation without applying show times',()=>{
 ev(`var sharedFacts=contractSuggestions_({contractFacts:{contractTotal:{value:'10000',evidence:'Preț total 10.000 lei',page:2},rentAmount:{value:'10000',evidence:'Chirie 10.000 lei',page:2},rentalStart:{value:'17:00',evidence:'Folosință de la 17:00',page:1},rentalEnd:{value:'22:00',evidence:'Folosință până la 22:00',page:1}},suggestions:[],warnings:[]},true)`);
 assert.equal(ev("sharedFacts.facts.find(x=>x.field==='contractTotal').value"),'10000');
 assert.equal(ev("sharedFacts.facts.find(x=>x.field==='rentalEnd').value"),'22:00');
 assert.equal(ev("sharedFacts.suggestions.length"),0);
 assert.match(ev("contractSuggestions_({contractFacts:{contractTotal:null},suggestions:[]},true).warnings.join(' ')"),/Analiza financiară este incompletă/);
});
test('Romanian RON values normalize without accepting foreign currency or ranges',()=>{
 for(const v of ['10000','10 000 RON','10.000 lei','10,000.00 RON','10\u00a0000,00 lei'])assert.equal(ev('contractRon_('+JSON.stringify(v)+')'),'10000');
 assert.equal(ev("contractRon_('10.000,25 RON')"),'10000.25');
 for(const v of ['100 EUR','10-20 lei','10.000 lei + TVA','1000/zi','10.00.00'])assert.equal(ev('contractRon_('+JSON.stringify(v)+')'),null);
});
test('recover exact quoted contract price from previous cached extraction without guessing VAT or multiplying',()=>{
 ev(`var incomplete={facts:[{field:'priceBasis',value:'Preț contractual pentru închirierea spațiului pe durata a 5 ore, la data de 03.12.26.',evidence:'„Prețul Contractului este de 10 000 RON, pentru inchirierea spatiului pe durata a 5h, in data de 03.12.26.”',page:2},{field:'vatTreatment',value:'TVA neprecizat în contract pentru chiria de 10.000 RON.',evidence:'Art. 3.1',page:2}],suggestions:[],warnings:['Prețul contractual nu a fost identificat. Analiza financiară este incompletă: verifică articolul de preț din PDF.','Mai multe reprezentații']};var recovered=recoverContractPrice_(incomplete);`);
 assert.equal(ev("recovered.facts.find(x=>x.field==='contractTotal').value"),'10000');
 assert.equal(ev("recovered.facts.find(x=>x.field==='rentAmount').value"),'10000');
 assert.equal(ev("recovered.facts.find(x=>x.field==='rentAmount').page"),2);
 assert.equal(ev("recovered.warnings.length"),1);
 assert.equal(ev("recoverContractPrice_(recovered).facts.length"),4);
 assert.equal(ev("recovered.suggestions.length"),0);
});
test('quoted unit rate, ambiguous or mixed price is not proposed as rental total',()=>{
 ev(`var unitOnly=recoverContractPrice_({facts:[{field:'priceBasis',value:'Tarif per reprezentație',evidence:'Prețul contractului este de 10 000 RON per reprezentație',page:2}],suggestions:[],warnings:[]});var mixedRecovered=recoverContractPrice_({facts:[{field:'priceBasis',value:'Chirie și servicii',evidence:'Prețul contractului este de 12 000 RON pentru inchiriere și servicii',page:2}],suggestions:[],warnings:[]});`);
 assert.equal(ev("unitOnly.facts.some(x=>x.field==='rentAmount'||x.field==='contractTotal')"),false);
 assert.equal(ev("mixedRecovered.facts.some(x=>x.field==='rentAmount')"),false);
 assert.equal(ev("mixedRecovered.facts.find(x=>x.field==='contractTotal').value"),'12000');
});
test('contract scope rejects cycles and protects existing amounts and receipts',()=>{
 ev(`var group=[{id:'a',status:'Confirmat',valoare:10000},{id:'b',status:'Confirmat',sharedContractId:'a'},{id:'c',status:'Confirmat',valoare:1000}]`);
 assert.equal(ev("contractScopeError_({...group[1]},group[1],group,[])"),'');
 assert.match(ev("contractScopeError_({...group[1],valoare:10000},group[1],group,[])"),/exclusiv/);
 assert.match(ev("contractScopeError_({...group[0],status:'Anulat'},group[0],group,[])"),/active/);
 assert.match(ev("contractScopeError_({id:'c',sharedContractId:'b'},group[2],group,[])"),/valid/);
 assert.match(ev("contractScopeError_({id:'c',sharedContractId:'a'},group[2],group,[])"),/deja sume/);
 assert.match(ev("contractScopeError_({id:'d',sharedContractId:'a'},{id:'d'},group,[{eventId:'d',suma:5}])"),/încasări/);
});
test('recurring contract total is booked once, per-show tariff remains separate',()=>{
 ev(`var first={id:'a',valoare:10000,avans:2000,pachetBar:500};var recurring=Array.from({length:5},(_,i)=>applySeriesContract_({...first,id:'r'+i},[first],'series'))`);
 assert.equal(ev("recurring.reduce((s,e)=>s+Number(e.valoare||0),10000)"),10000);
 assert.equal(ev("recurring.every(e=>e.sharedContractId==='a'&&!e.avans&&!e.pachetBar)"),true);
 assert.equal(ev("applySeriesContract_({...first},[first],'each').valoare"),10000);
});
test('contract operational assessment separates missing, partial and unverified, with no hallucinated owners',()=>{
 ev(`var opEvent={id:'op1',data:'2026-12-03',tip:'Stand-up',status:'Confirmat',responsabil:'Ioana',modificatLa:'v1',productionId:'p1'};var opTemplates=[{cod:'R1',modul:'tehnic',sarcina:'Rider primit de la Organizator',responsabil:'Bogdan',zile:7,critica:true,scope:'producție'},{cod:'M1',modul:'montaj',sarcina:'Montaj pregătit',responsabil:'Bogdan',zile:1,scope:'eveniment'}];var opChecks=contractOpChecks_({operationalChecks:[{key:'rider',status:'partial',evidence:'Sonorizare generală, fără listă'},{key:'setup',status:'missing',evidence:'Doar interval de folosință'},{key:'projection',status:'not_applicable'}]});var opPlan=contractOpPlan_(opEvent,opChecks,opTemplates,[{id:'old',eventId:'other',productionId:'p1',sablon:'R1',sarcina:'Rider primit de la Organizator',stare:'Gata',responsabil:'Bogdan'}],['Bogdan','Ioana']);`);
 assert.equal(ev("opPlan.find(p=>p.key==='rider').existing.id"),'old');
 assert.equal(ev("opPlan.find(p=>p.key==='rider').status"),'partial');
 assert.equal(ev("opPlan.find(p=>p.key==='setup').status"),'missing');
 assert.equal(ev("opPlan.find(p=>p.key==='setup').owner"),'Bogdan');
 assert.equal(ev("opPlan.find(p=>p.key==='setup').due"),'2026-12-02');
 assert.equal(ev("opPlan.find(p=>p.key==='teardown').status"),'unclear');
 assert.equal(ev("opPlan.some(p=>p.key==='projection')"),false);
});
test('contract bulk tasks validate permissions, version, selected topics, owner, and do not duplicate or rewrite',()=>{
 ev(`var opOldFile=contractFile_,opOldTemplates=readTemplates_,opOldLists=readLists_,opOldTasks=fixtureTasks,opOldUser=USER_,opOldRead=readTable_,opOldAppend=appendTableRows_;readTable_=()=>fixtureTasks.map((t,i)=>({...t,_row:i+2}));appendTableRows_=(n,c,nu,rs)=>fixtureTasks.push(...rs);contractFile_=()=>({event:opEvent});readTemplates_=()=>opTemplates;readLists_=()=>({responsabili:['Ioana','Bogdan','Mihai']});fixtureTasks=[];USER_={name:'Ioana',finance:true};`);
 assert(ev("contractTasksCreate_('op1','doc','old',[{key:'setup'}]).error"));
 assert(ev("contractTasksCreate_('op1','doc','v1',[{key:'setup'},{key:'fake'}]).error"));
 assert.equal(ev("fixtureTasks.length"),0);
 assert(ev("contractTasksCreate_('op1','doc','v1',[{key:'setup',owner:'Mihai'},{key:'teardown'}]).ok"));
 assert.equal(ev("fixtureTasks.length"),2);
 assert.equal(ev("fixtureTasks[0].responsabil"),'Bogdan');
 assert.equal(ev("fixtureTasks[1].responsabil"),'Ioana');
 assert.equal(ev("contractTasksCreate_('op1','doc','v1',[{key:'setup'},{key:'teardown'}]).skipped.length"),2);
 assert.equal(ev("fixtureTasks.length"),2);
 ev("USER_={name:'Liviu',taskOnly:true}");assert(ev("contractTasksCreate_('op1','doc','v1',[{key:'rider'}]).error"));
 ev("USER_={name:'Mihai',finance:true,manager:true}");assert(ev("contractTasksCreate_('op1','doc','v1',[{key:'rider',owner:'Unknown'}]).error"));
 assert(ev("contractTasksCreate_('op1','doc','v1',[{key:'rider',owner:'Bogdan',due:'2026-12-02'}]).ok"));
 assert.equal(ev("fixtureTasks.length"),3);
 ev("contractFile_=opOldFile;readTemplates_=opOldTemplates;readLists_=opOldLists;fixtureTasks=opOldTasks;USER_=opOldUser;readTable_=opOldRead;appendTableRows_=opOldAppend");
});
test('new contract proposals clamp past deadlines and generate specific reserved-seat obligation',()=>{
 ev(`var seatChecks={operationalChecks:[{key:'tickets',status:'partial',evidence:'10 locuri pentru locator',page:4}],obligations:[]};var seatOb=contractObligations_(seatChecks);var seatPlan=contractOpPlan_(opEvent,contractOpChecks_(seatChecks),opTemplates,[],['Ioana','Bogdan'],seatOb,'2026-12-02');`);
 assert.equal(ev("seatPlan.find(p=>p.key==='rider').due"),'2026-12-02');
 assert.equal(ev("seatPlan.find(p=>p.key==='rider').urgent"),true);
 assert.match(ev("seatPlan.find(p=>p.topic==='tickets').title"),/10 locuri/);
 assert.equal(ev("contractOperationalText_('10000 RON',350)"),'');
 assert.equal(ev("contractOperationalText_('contact@example.com',350)"),'');
});
test('contractual occupancy preserves show hours and blocks unrelated booking, not the shared window itself',()=>{
 ev("PAUZA_=0;var r1={id:'p1',data:'2026-12-03',spatiu:'Sala mare',start:'18:30',sfarsit:'20:00',rentalStart:'17:00',rentalEnd:'22:00',status:'Confirmat'};var r2={id:'p2',data:r1.data,spatiu:r1.spatiu,start:'20:30',sfarsit:'22:00',status:'Confirmat',sharedContractId:'p1'};var stranger={...r2,id:'p3',sharedContractId:'',start:'17:15',sfarsit:'18:00'}");
 assert.equal(ev("interval_(r1)[1]-interval_(r1)[0]"),300);
 assert.equal(ev("findConflicts_(r1,[r2],[]).length"),0);
 assert.equal(ev("findConflicts_(r1,[stranger],[]).length"),1);
 assert.match(ev("validate_({...r1,titlu:'test',rentalEnd:''})"),/ambele ore/);
});
test('contract review note enrichment preserves state and existing note and is idempotent',()=>{
 ev(`var saveFile=contractFile_,saveRead=readTable_,saveWrite=writeTableRow_,saveReview=contractReviewRead_,saveList=readLists_,saveUser=USER_;var taskRows=[{id:'old',eventId:'op1',sarcina:'Rider primit de la Organizator',responsabil:'Bogdan',stare:'Gata',note:'Notă coleg',modificatLa:'v0',_row:2}];contractFile_=()=>({event:opEvent});readTable_=()=>taskRows.map(t=>({...t}));writeTableRow_=(n,c,nu,row,t)=>taskRows[row-2]={...t};readLists_=()=>({responsabili:['Ioana','Bogdan']});contractReviewRead_=()=>({plan:contractOpPlan_(opEvent,contractOpChecks_({operationalChecks:[{key:'rider',status:'partial',evidence:'Lista echipamentelor lipsește',page:3}]}),opTemplates,taskRows,['Ioana','Bogdan'])});USER_={name:'Ioana',finance:true};`);
 assert.equal(ev("contractTasksCreate_('op1','doc','v1',[{key:'rider',enrich:true}],'review').updatedCount"),1);
 assert.equal(ev("taskRows[0].stare"),'Gata');assert.match(ev("taskRows[0].note"),/Notă coleg/);
 assert.match(ev("taskRows[0].note"),/Lista echipamentelor/);
 assert.equal(ev("contractTasksCreate_('op1','doc','v1',[{key:'rider',enrich:true}],'review').updatedCount"),0);
 ev("contractFile_=saveFile;readTable_=saveRead;writeTableRow_=saveWrite;contractReviewRead_=saveReview;readLists_=saveList;USER_=saveUser");
});
test('new event columns preserve existing headers and refuse occupied cells before mutation',()=>{
 ev(`var h=COLS.slice(0,EVENT_EXTENSION_START+1),writes=[],occupied=false;var shNew={getMaxColumns:()=>COLS.length,getLastRow:()=>2,getRange:(r,c,n,w)=>({getDisplayValue:()=>h[c-1]||'',getValues:()=>[[occupied&&c===COLS.indexOf('rentalEnd')+1?'old data':'']],setValue:v=>{writes.push(v);h[c-1]=v;}})};`);
 assert.equal(ev("eventWidth_(shNew)"),ev("EVENT_EXTENSION_START+1"));
 ev("occupied=true");assert.throws(()=>ev("ensureContractScopeColumn_(shNew)"),/date fără antet/);assert.equal(ev("writes.length"),0);
 ev("occupied=false;ensureContractScopeColumn_(shNew)");
 assert.equal(ev("eventWidth_(shNew)"),ev("COLS.length"));assert.equal(ev("writes.length"),ev("COLS.length-EVENT_EXTENSION_START-1"));
});
test('recover explicitly described rental window without overriding show times',()=>{
 ev(`var windowResult=recoverContractSchedule_({facts:[],operationalChecks:[{evidence:'Intervalul contractual este 17:00–22:00, inclusiv montaj',page:1}]});`);
 assert.equal(ev("windowResult.facts[0].value"),'17:00');assert.equal(ev("windowResult.facts[1].value"),'22:00');
 assert.equal(ev("recoverContractSchedule_({facts:[],operationalChecks:[{evidence:'Spectacolul este 17:00–22:00'}]}).facts.length"),0);
});
test('contract automation uses configured owners, prepares public shows and scopes shared tasks, never changes event finance or hours',()=>{
 ev(`var a1={id:'a1',_row:2,titlu:'Show 1',data:'2026-12-03',start:'18:30',sfarsit:'20:00',tip:'Stand-up',spatiu:'Sala mare',vizibil:'Public',status:'Confirmat',responsabil:'Ioana',module:'contract',productionId:'P',valoare:10000,modificatLa:'v1'},a2={...a1,id:'a2',_row:3,titlu:'Show 2',start:'21:00',sfarsit:'22:30',sharedContractId:'a1'},a3={...a1,id:'a3',_row:4,titlu:'Private',vizibil:'Privat',productionId:'',module:''};var autoTemplates=[['S01','comunicare','Eveniment publicat pe site','Mihai',21,false,'','eveniment'],['S02','comunicare','Promovare pe social','Mara',14,false,'','eveniment'],['S03','comunicare','Grafică pentru ecrane și afiș','Matei Jr',14,false,'','eveniment'],['S04','bar','Bar: interval și personal stabilite','Matei Jr',2,false,'','eveniment'],['S05','concession','Concession: personal','Matei Jr',2,false,'','eveniment'],['S06','concession','Concession: stoc verificat','Alina',3,false,'','eveniment'],['S11','tehnic','Rider primit de la Organizator','@responsabil',10,true,'','producție'],['S12','tehnic','Echipamente confirmate','Bogdan',7,true,'S11','producție'],['S17','contract','Factură finală emisă','Alina',-2,false,'','eveniment'],['S20','personal','Tura stabilită','Matei Jr',2,true,'','eveniment'],['S21','personal','Pază și curățenie după eveniment','@responsabil',3,false,'','eveniment'],['S24','dupa','Poze sau clip pentru social','Mara',-1,false,'','eveniment']].map(([cod,modul,sarcina,responsabil,zile,critica,dependsOn,scope])=>({cod,modul,sarcina,responsabil,zile,critica,dependsOn,scope}));var autoLists={responsabili:['Ioana','Mihai','Mara','Matei Jr','Alina','Bogdan'],spatiuConcession:'Sala mare',pragConcession:150};var autoData={facts:[{field:'paymentTerms',value:'15 zile'}],operationalChecks:[{key:'rider',status:'partial',evidence:'Listă echipamente neprecizată',page:3},{key:'tickets',status:'partial',evidence:'10 locuri pentru locator',page:4}],obligations:[{topic:'tickets',title:'Rezervă 10 locuri pentru Republica, conform contractului',evidence:'10 locuri pentru locator',page:4}]};var autoR=contractAutoTaskPlan_(a1,[a1,a2,a3],autoTemplates,[],autoLists,[],autoData,'2026-12-02');`);
 assert.equal(ev("autoR.created.filter(t=>t.sablon==='S02'&&t.responsabil==='Mara').length"),2);
 assert.equal(ev("autoR.created.filter(t=>t.sablon==='S03'&&t.responsabil==='Matei Jr').length"),2);
 assert.equal(ev("autoR.created.filter(t=>t.sablon==='S05').length"),2);
 assert.equal(ev("autoR.created.filter(t=>t.sablon==='S06').length"),2);
 assert.equal(ev("autoR.created.filter(t=>t.sablon==='S11').length"),1);
 assert.equal(ev("autoR.created.find(t=>t.sablon==='S12').dependsOn===autoR.created.find(t=>t.sablon==='S11').id"),true);
 assert.equal(ev("autoR.created.find(t=>t.sablon==='S02').termen"),'2026-12-02');
 assert.equal(ev("autoR.created.find(t=>t.sablon==='S02').prioritate"),'Critică');
 assert.equal(ev("autoR.created.filter(t=>t.sarcina.includes('10 locuri')).length"),1);
 assert.equal(ev("autoR.created.filter(t=>t.sarcina.includes('Urmărește încasarea')).length"),1);
 assert.equal(ev("autoR.events.find(e=>e.id==='a1').valoare"),10000);
 assert.equal(ev("autoR.events.find(e=>e.id==='a1').start"),'18:30');
 assert.equal(ev("autoR.events.some(e=>e.id==='a3')"),false);
});
test('contract automation is idempotent and preserves exceptions, finished tasks and existing notes',()=>{
 ev(`var oldR=autoR.created.find(t=>t.sablon==='S11');oldR.stare='Gata';oldR.note='Notă manuală';var cancelled=autoR.created.find(t=>t.sablon==='S02');cancelled.stare='Anulată';var again=contractAutoTaskPlan_(a1,[a1,a2,a3],autoTemplates,[],autoLists,autoR.created,autoData,'2026-12-02');`);
 assert.equal(ev("again.created.length"),0);
 assert.equal(ev("again.updated.find(t=>t.id===oldR.id).stare"),'Gata');
 assert.match(ev("again.updated.find(t=>t.id===oldR.id).note"),/Notă manuală/);
 assert.equal(ev("again.updated.some(t=>t.id===cancelled.id)"),false);
 ev("var mergedAuto=autoR.created.map(t=>again.updated.find(x=>x.id===t.id)||t);var third=contractAutoTaskPlan_(a1,[a1,a2],autoTemplates,[],autoLists,mergedAuto,autoData,'2026-12-02')");
 assert.equal(ev("third.created.length"),0);assert.equal(ev("third.updated.length"),0);
});
test('private, past and tentative events do not trigger promotion or public concession',()=>{
 ev("var privateAuto=contractAutoTaskPlan_(a3,[a3],autoTemplates,[],autoLists,[],autoData,'2026-12-02')");
 assert.equal(ev("privateAuto.created.some(t=>t.modul==='comunicare'||t.modul==='concession'||t.sablon==='S24')"),false);
 assert.equal(ev("contractAutoTaskPlan_({...a1,status:'Opțiune'},[{...a1,status:'Opțiune'}],autoTemplates,[],autoLists,[],autoData,'2026-12-02').created.length"),0);
 assert.equal(ev("contractAutoTaskPlan_(a1,[a1],autoTemplates,[],autoLists,[],autoData,'2026-12-04').created.length"),0);
});
test('cinema uses Cinema templates rather than overlapping bar and concession templates; uncertain or unsafe AI actions remain manual',()=>{
 ev(`var filmAuto={...a1,id:'filmA',tip:CINEMA_TYPE,productionId:'',module:'bar,concession'};var cinemaAuto=contractAutoTaskPlan_(filmAuto,[filmAuto],autoTemplates.concat([{cod:'CIN03',modul:'cinema',sarcina:'Concession pregătit',responsabil:'Alina',zile:1,scope:'eveniment'},{cod:'CIN04',modul:'cinema',sarcina:'Bar și concession pregătite',responsabil:'Matei Jr',zile:1,scope:'eveniment'}]),[],autoLists,[],{},'2026-12-02');`);
 assert.equal(ev("cinemaAuto.created.some(t=>t.sablon==='CIN03')"),true);
 assert.equal(ev("cinemaAuto.created.some(t=>t.modul==='bar'||t.modul==='concession')"),false);
 ev(`var unsafe={...autoData,obligations:[{topic:'tickets',title:'Achită avansul',evidence:'Obligație',page:1},{topic:'tickets',title:'Confirmă telefonul clientului',evidence:'Telefon client 0740123456',page:1}]};var unsafeAuto=contractAutoTaskPlan_(a1,[a1],autoTemplates,[],autoLists,[],unsafe,'2026-12-02');`);
 assert.equal(ev("unsafeAuto.created.some(t=>/Achită|telefonul/.test(t.sarcina))"),false);
 assert.equal(ev("unsafeAuto.pending.filter(p=>p.topic).length"),2);
});
// Isolated AI accounting fixture: no live service or user data.
ev(`var aiProps={},aiFetches=0,aiResponseStatus=200,aiResponse={status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"answer":"ok","tasks":[]}'}]}],usage:{input_tokens:1000,output_tokens:500}};PropertiesService={getScriptProperties:()=>({getProperty:k=>aiProps[k]??null,setProperty:(k,v)=>aiProps[k]=v,deleteProperty:k=>delete aiProps[k],getProperties:()=>({...aiProps})})};aiMonth_=()=>'2026-12';aiHash_=x=>JSON.stringify(x);aiCacheWrite_=(p,k,result,model)=>p.setProperty(k,JSON.stringify({until:Date.now()+10000,model,result}));aiCacheUnpack_=e=>e.result;UrlFetchApp={fetch:()=>{aiFetches++;return {getResponseCode:()=>aiResponseStatus,getContentText:()=>JSON.stringify(aiResponse)}}};USER_={name:'Mihai',email:'owner@example.test',manager:true,finance:true};team_=()=>[{name:'Mihai',email:'owner@example.test',role:'Manager'},{name:'Alt manager',email:'other@example.test',role:'Manager'}];var aiPayload={model:'gpt-6-luna',max_output_tokens:2000,input:[{content:[{type:'input_text',text:'test'}]}]};var aiValidate=x=>x;`);
test('AI permissions separate manager budget, projection and accounting',()=>{assert.equal(ev("actionAllowed_(USER_,'ai_budget')"),true);assert.equal(ev("actionAllowed_({name:'Alt manager',email:'other@example.test',manager:true},'ai_budget')"),false);assert.equal(ev("actionAllowed_({finance:true},'ai_usage')"),false);assert.equal(ev("aiModes_({taskOnly:true}).join(',')"),'brief,risk,question');assert.equal(ev("aiModes_({accounting:true}).length"),0);assert.equal(ev("aiModes_({publish:true}).includes('communication')"),true);});
test('AI usage and budget deny other managers directly and fail closed for ambiguous owner',()=>{ev("var savedAiOwner=USER_;USER_={name:'Alt manager',email:'other@example.test',manager:true}");assert(ev("aiUsage_().error"));assert(ev("aiBudget_(12).error"));assert.equal(ev("aiProps.OPERATIONS_AI_MONTHLY_BUDGET_USD"),undefined);ev("USER_=savedAiOwner;var savedAiTeam=team_;team_=()=>[...savedAiTeam(),{name:'Mihai',email:'duplicate@example.test',role:'Manager'}]");assert.equal(ev("aiCostOwner_(USER_)"),false);ev("aiProps.OPERATIONS_AI_OWNER_EMAIL='owner@example.test'");assert.equal(ev("aiCostOwner_(USER_)"),true);ev("delete aiProps.OPERATIONS_AI_OWNER_EMAIL;team_=savedAiTeam");});
test('AI cost uses usage and correct long context rates',()=>{assert.equal(ev("aiCost_([0.1,0.5,0.2,0.75],1000,500)"),350);assert.equal(ev("aiCost_([0.1,0.5,0.2,0.75],300000,500)"),60375);assert.equal(ev("aiCost_([0.1,0.5,0.2,0.75],1000,500,{cached_tokens:500})"),305);});
test('same AI request is free after cache hit; counters aggregate contract and other modes',()=>{assert.equal(ev("aiExecute_('brief',aiPayload,{id:'one'},aiValidate).ok"),true);assert.equal(ev("aiExecute_('brief',aiPayload,{id:'one'},aiValidate).cached"),true);assert.equal(ev("aiExecute_('contract',aiPayload,{id:'one'},aiValidate).ok"),true);assert.equal(ev("aiFetches"),2);assert.equal(ev("aiUsage_().micros"),700);assert.equal(ev("aiUsage_().cacheHits"),1);assert.equal(ev("aiUsage_().reserved"),0);});
test('budget zero prevents new calls and still permits free cache',()=>{ev("aiBudget_(0)");assert.match(ev("aiExecute_('risk',aiPayload,{id:'two'},aiValidate).error"),/Buget/);assert.equal(ev("aiExecute_('brief',aiPayload,{id:'one'},aiValidate).cached"),true);assert.equal(ev("aiFetches"),2);ev("aiBudget_(5)");});
test('unknown model does not make paid call and failed HTTP charge is accounted',()=>{assert.match(ev("aiExecute_('risk',{...aiPayload,model:'unknown'},{id:'u'},aiValidate).error"),/tarif/);ev("aiResponseStatus=429;aiResponse={error:{code:'rate_limit'}}");assert(ev("aiExecute_('risk',aiPayload,{id:'fail'},aiValidate).error"));assert.equal(ev("aiUsage_().micros"),700);assert.equal(ev("aiUsage_().failed"),1);assert.equal(ev("aiUsage_().reserved"),0);});
test('AI context strips money, contact and notes, restricts projection tasks',()=>{ev(`var aiFixture={now:'2026-12-02',events:[{id:'a',data:'2026-12-03',titlu:'Event',status:'Confirmat',valoare:10000,client:'SECRET',contact:'SECRET',note:'SECRET',tehnic:'SECRET'}],tasks:[{id:'t',eventId:'a',sarcina:'Own',responsabil:'Liviu',stare:'De făcut',note:'SECRET'},{id:'x',eventId:'a',sarcina:'Other',responsabil:'Ioana',stare:'De făcut'}],rider:[],financialLedger:[]};`);assert.equal(ev("JSON.stringify(aiContext_(aiFixture,'risk','a',{name:'Liviu',taskOnly:true})).includes('SECRET')"),false);assert.equal(ev("aiContext_(aiFixture,'risk','a',{name:'Liviu',taskOnly:true}).tasks.length"),1);assert.equal(ev("'finance' in aiContext_(aiFixture,'weekly','',{name:'Mara',finance:false})"),false);});
test('cache gzip and ungzip explicitly set Apps Script blob content types',()=>{const src=fs.readFileSync('server/Operations.gs','utf8');assert(src.includes("Utilities.newBlob(JSON.stringify(result),'application/json','result.json')"));assert(src.includes("Utilities.newBlob(Utilities.base64Decode(entry.packed),'application/x-gzip','result.json.gz')"));});
test('managerial calendar counts exclude ordinary screenings, archived/cancelled events and occupancy blocks',()=>{
 ev("var countD={now:'2026-12-02',events:[{id:'janConcert',tip:'Concert',data:'2027-01-16',status:'Confirmat'},{id:'janTheme',tip:'Film tematic',data:'2027-01-17',status:'Confirmat'},{id:'janOption',tip:'Închiriere sală',data:'2027-01-24',status:'Opțiune'},{id:'janScreen',tip:CINEMA_TYPE,data:'2027-01-05',status:'Confirmat'},{id:'janBlock',tip:'Blocaj',data:'2027-01-10',status:'Confirmat'},{id:'janCancel',tip:'Concert',data:'2027-01-20',status:'Anulat'},{id:'janArchive',tip:'Concert',data:'2027-01-20',status:'Confirmat',arhivat:'DA'},{id:'decEvent',tip:'Concert',data:'2026-12-31',status:'Confirmat'},{id:'febEvent',tip:'Concert',data:'2027-02-01',status:'Confirmat'}],tasks:[],rider:[],financialLedger:[]}");
 assert.equal(ev("aiCalendarCounts_(countD.events,'2027-01').events.total"),3);
 assert.equal(ev("aiCalendarCounts_(countD.events,'2027-01').events.confirmed"),2);
 assert.equal(ev("aiCalendarCounts_(countD.events,'2027-01').events.options"),1);
 assert.equal(ev("aiCalendarCounts_(countD.events,'2027-01').screenings.total"),1);
 assert.equal(ev("aiCalendarCounts_(countD.events,'2027-03').events.total"),0);
});
test('AI explicitly scopes a month to the correct year and uses untruncated totals',()=>{
 assert.equal(ev("aiCalendarMonth_('Câte evenimente am în ianuarie?','2026-12-02')"),'2027-01');
 assert.equal(ev("aiCalendarMonth_('Câte evenimente am în ianuarie 2026?','2026-12-02')"),'2026-01');
 assert.equal(ev("aiCalendarMonth_('Câte evenimente am avut în ianuarie?','2026-12-02')"),'2026-01');
 assert.equal(ev("aiCalendarMonth_('Câte evenimente am în ianuarie și februarie?','2026-12-02')"),'');
 assert.equal(ev("aiCalendarMonth_('Câte evenimente mai avem în ianuarie?','2026-12-02')"),'2027-01');
 assert.equal(ev("aiChatContext_(countD,{question:'Ce evenimente am în ianuarie?'},{name:'Mihai'},[]).events.every(e=>e.data.startsWith('2027-01'))"),true);
 assert.equal(ev("aiChatContext_(countD,{question:'Ce evenimente am în ianuarie?'},{name:'Mihai'},[]).calendarMonthly[0].events.total"),3);
 assert.match(ev("aiMonthlyCountAnswer_('Câte evenimente am în ianuarie?',countD).result.answer"),/3 evenimente înregistrate \(2 confirmate, 1 în opțiune\).*1 proiecție/);
 assert.equal(ev("aiMonthlyCountAnswer_('Câte evenimente am în ianuarie și februarie?',countD)"),null);
 ev("var bigCount={...countD,events:[...countD.events,...Array.from({length:105},(_,i)=>({id:'extra'+i,tip:'Concert',data:'2027-01-25',status:'Confirmat'}))]}");
 assert.equal(ev("aiChatContext_(bigCount,{question:'Ce evenimente am în ianuarie?'},{name:'Mihai'},[]).events.length"),100);
 assert.equal(ev("aiChatContext_(bigCount,{question:'Ce evenimente am în ianuarie?'},{name:'Mihai'},[]).calendarCounts.events.total"),108);
 assert.match(ev("aiMonthlyCountAnswer_('Câte evenimente am în ianuarie?',bigCount).result.answer"),/108 evenimente/);
});
test('AI monthly count is computed directly without a model call and retains existing access gate',()=>{
 ev("var countGet=getData,countReady=contractAiReady_,countUser=USER_,countExecute=aiExecute_;getData=()=>countD;contractAiReady_=()=>true;USER_={name:'Liviu',taskOnly:true};aiExecute_=()=>{throw Error('not needed')}");
 assert.match(ev("aiAssist_({mode:'chat',question:'Câte evenimente am în ianuarie?'}).result.answer"),/3 evenimente/);
 assert.match(ev("aiAssist_({mode:'question',consent:true,question:'Câte evenimente am în ianuarie?'}).result.answer"),/3 evenimente/);
 ev("USER_={name:'Alina',accounting:true}");
 assert(ev("aiAssist_({mode:'chat',question:'Câte evenimente am în ianuarie?'}).error"));
 ev("getData=countGet;contractAiReady_=countReady;USER_=countUser;aiExecute_=countExecute;");
});
test('AI reads staffing register for exact evening question; distinguishes planned, pending and provisional',()=>{
 ev(`var barAiD={now:'2026-12-03',events:[],tasks:[],rider:[],bar:{ready:true,rows:[{kind:'support',dateFrom:'2026-12-03',dateTo:'2026-12-03',start:'18:00',end:'22:00',cover:'Mara',status:'accepted',eventState:'active',revision:'SECRET'},{kind:'support',dateFrom:'2026-12-03',dateTo:'2026-12-03',start:'18:00',end:'22:00',cover:'Matei Jr',status:'accepted',eventState:'active'},{kind:'support',dateFrom:'2026-12-03',dateTo:'2026-12-03',start:'10:00',end:'12:00',cover:'Alina',status:'pending',eventState:'active'},{kind:'support',dateFrom:'2026-12-04',dateTo:'2026-12-04',start:'18:00',end:'22:00',cover:'Mara',status:'accepted',eventState:'tentative'}]}}`);
 assert.match(ev("aiBarDirectAnswer_('vine cineva la bar ca si ajutor in seara asta?',barAiD).result.answer"),/Mara · 18:00–22:00 \(confirmat în program\)[\s\S]*Matei Jr · 18:00–22:00 \(confirmat în program\)/);
 assert.match(ev("aiBarDirectAnswer_('avem ajutor la bar azi?',barAiD).result.answer"),/Alina.*așteaptă confirmare/);
 assert.match(ev("aiBarDirectAnswer_('avem ajutor la bar mâine?',barAiD).result.answer"),/provizoriu/);
 assert.equal(ev("aiBarDirectAnswer_('avem ajutor la bar azi și mâine?',barAiD)"),null);
 assert.match(ev("aiBarDirectAnswer_('avem ajutor la bar azi?',{...barAiD,bar:{ready:false}}).result.answer"),/nu este disponibil/);
 assert.equal(ev("aiChatContext_(barAiD,{question:'Cine ajută la bar?'},{name:'Mihai'},[]).barStaffing.days[0].base"),'Veronica');
 assert.equal(ev("JSON.stringify(aiChatContext_(barAiD,{question:'Cine ajută la bar?'},{name:'Mihai'},[])).includes('SECRET')"),false);
 assert.equal(ev("aiBarContext_(barAiD,['2026-12-03'],'2026-12').allocations.length"),4);
 ev("var oldGetBarAi=getData,oldReadyBarAi=contractAiReady_,oldExecBarAi=aiExecute_,oldUserBarAi=USER_;getData=()=>barAiD;contractAiReady_=()=>true;USER_={name:'Mihai',manager:true};aiExecute_=()=>{throw Error('direct lookup must not call model')}");
 assert.match(ev("aiAssist_({mode:'chat',question:'vine cineva la bar ca si ajutor in seara asta?'}).result.answer"),/Matei Jr/);
 ev("getData=oldGetBarAi;contractAiReady_=oldReadyBarAi;aiExecute_=oldExecBarAi;USER_=oldUserBarAi");
});
test('chat context resolves event name, history and role without finance or contacts leaking',()=>{ev("aiFixture.events.push({id:'b',data:'2027-08-03',titlu:'Festival Aurora',status:'Confirmat',tehnic:'Mixer',valoare:1000});aiFixture.rider=[{eventId:'b',echipament:'Mixer',cost:50}]");assert.equal(ev("aiChatContext_(aiFixture,{question:'Riscuri pentru Festival Aurora'},{name:'Mara',publish:true},[]).events[0].id"),'b');assert.equal(ev("aiChatContext_(aiFixture,{question:'și riderul?'},{name:'Mara',publish:true},[{role:'user',text:'Festival Aurora'}]).rider[0].echipament"),'Mixer');assert.equal(ev("JSON.stringify(aiChatContext_(aiFixture,{question:'Event'},{name:'Liviu',taskOnly:true},[])).includes('SECRET')"),false);assert.equal(ev("'finance' in aiChatContext_(aiFixture,{question:'financiar'},{name:'Mara',finance:false},[])"),false);});
test('chat does not need confirmation, rejects finance PDF for nonfinance and validates task proposal IDs',()=>{ev(`contractAiReady_=()=>true;getData=()=>({...aiFixture,lists:{responsabili:['Ioana','Mihai']}});aiProps.OPERATIONS_OPENAI_MODEL='gpt-6-luna';aiExecute_=(kind,payload,identity,validate)=>kind==='chat_plan'?({ok:true,result:validate({domains:['calendar','tasks'],month:'',search:'Festival Aurora'})}):({ok:true,kind,result:validate({answer:'Răspuns',tasks:[{eventId:'b',title:'Nou',owner:'Ioana',due:'2027-08-02',priority:'Normală',reason:'test'},{eventId:'unknown',title:'Invalid'}]})});USER_={name:'Mara',role:'Comunicare',publish:true};`);assert.equal(ev("aiAssist_({mode:'chat',question:'Festival Aurora'}).result.tasks[0].owner"),'Mara');assert.equal(ev("aiAssist_({mode:'chat',question:'Festival Aurora'}).result.tasks.length"),1);assert(ev("aiAssist_({mode:'chat',question:'PDF',eventId:'b',docId:'x'}).error"));ev("USER_={name:'Liviu',taskOnly:true}");assert.equal(ev("aiAssist_({mode:'chat',question:'Festival Aurora'}).result.tasks.length"),0);ev("USER_={name:'Alina',accounting:true}");assert(ev("aiAssist_({mode:'chat',question:'test'}).error"));});
test('contract scope selection protects separate and recurring representations and receipt ledger',()=>{
 ev("var originalInvoiceSnapshot=invoiceSnapshot_;invoiceSnapshot_=()=>({invoiceDocsReady:true,invoices:[]})");

 ev(`var sc=[{id:'one',status:'Confirmat',productionId:'p',modificatLa:'1',valoare:10000},{id:'two',status:'Confirmat',productionId:'p',modificatLa:'2'},{id:'three',status:'Confirmat',productionId:'p',modificatLa:'3'},{id:'other',status:'Confirmat',productionId:'q',modificatLa:'4'}];var sr={principalId:'one',items:[{id:'one',expectedModified:'1'},{id:'two',expectedModified:'2'}],financial:{valoare:'10000',paymentTerms:'15 zile'}};var sp=contractScopePlan_(sc[0],sr,sc,[])`);
 assert.equal(ev("sp.changes.length"),2);assert.equal(ev("sp.changes[1].sharedContractId"),'one');assert.equal(ev("sp.changes[0].valoare"),10000);assert.equal(ev("sc[2].sharedContractId"),undefined);
 assert.match(ev("contractScopePlan_(sc[0],sr,[sc[0],{...sc[1],valoare:5000},...sc.slice(2)],[]).error"),/exclusiv|sume/);
 assert.match(ev("contractScopePlan_(sc[0],sr,sc,[{eventId:'two',suma:5}]).error"),/încasări/);
 assert.match(ev("contractScopePlan_(sc[0],{...sr,items:[sr.items[0],{id:'other',expectedModified:'4'}]},sc,[]).error"),/neeligibilă/);
 assert.match(ev("contractScopePlan_(sc[0],{...sr,financial:{valoare:5000}},sc,[]).error"),/diferită/);
 assert.match(ev("contractScopePlan_(sc[0],sr,[...sc,{id:'four',status:'Confirmat',sharedContractId:'one'}],[]).error"),/toate/);
 assert.match(ev("contractScopePlan_(sc[0],{...sr,items:[sr.items[0],{id:'two',expectedModified:'stale'}]},sc,[]).error"),/modificată/);
 ev("invoiceSnapshot_=()=>({invoiceDocsReady:true,invoices:[{eventId:'two'}]})");
 assert.match(ev("contractScopePlan_(sc[0],sr,sc,[]).error"),/facturi/);
 ev("invoiceSnapshot_=()=>({invoiceDocsReady:true,invoices:[]})");

});
test('contract clauses distinguish party, merge obvious duties and retain conditional exceptions',()=>{
 assert.equal(ev("contractDuty_({title:'Asigurarea sonorizării și luminilor', evidence:'pune la dispoziția chiriașului instalația de sonorizare',party:'locator'}).target"),'equipment');
 assert.equal(ev("contractDuty_({title:'Utilizarea instalațiilor conform instrucțiunilor locatorului',evidence:'Instalațiile vor fi utilizate conform instrucțiunilor',party:'locatar'}).target"),'equipment');
 assert.equal(ev("contractDuty_({title:'Restituirea spațiului curat și readucerea lui la starea inițială',evidence:'va restitui locatorului bunul',party:'locatar'}).party"),'locatar');
 assert.equal(ev("contractDuty_({title:'Respectarea regulilor la amplasarea materialelor promoționale',evidence:'obligația locatarului de a respecta prevederile legale pentru amplasare',party:'locatar'}).target"),'communication');
 assert.equal(ev("contractDuty_({title:'Obținerea avizelor',evidence:'doar dacă se impune',party:'locatar',conditional:true}).manual"),true);
 assert.equal(ev("contractDuty_({title:'Asigurarea sonorizării',evidence:'sonorizare',party:'unclear'}).manual"),true);
});
test('warning text recovers explicit contractual occupancy but not show schedule',()=>{
 assert.equal(ev("recoverContractSchedule_({facts:[],warnings:['Intervalul de folosință este 17:00–22:00 și include pregătirea și eliberarea spațiului']}).facts[0].value"),'17:00');
 assert.equal(ev("recoverContractSchedule_({facts:[{field:'rentalStart',value:'17:00'}],warnings:['Interval contractual: 17:00–22:00']}).facts[1].value"),'22:00');
 assert.equal(ev("recoverContractSchedule_({facts:[],warnings:['Spectacol 18:30–20:00']}).facts.length"),0);
});
test('contract note deduplication retains distinct numeric obligations and treats seat request as already actionable',()=>{
 assert.equal(ev("contractEvidenceDuplicate_('Contract PDF · p. 3: Sonorizare și lumini: instalația se pune la dispoziție cu tehnician','Contract PDF · p. 3: Instalația de sonorizare și lumini se pune la dispoziție cu tehnician')"),true);
 assert.equal(ev("contractEvidenceDuplicate_('Contract PDF · p. 4: Rezervă 10 locuri pentru organizator','Contract PDF · p. 4: Rezervă 12 locuri pentru organizator')"),false);
 assert.equal(ev("contractDuty_({title:'Rezervă 10 locuri pentru Republica, conform contractului',party:'locatar',conditional:true,evidence:'la cerere'}).manual"),false);
});
test('review saves metadata at financial principal and occupancy at source without permitting unrelated fields',()=>{
 ev(`var rv=contractScopePlan_(sc[0],{...sr,financial:{contractRef:'384',contractDate:'2026-11-19'},contract:{rentalStart:'17:00',rentalEnd:'22:00'}},sc,[])`);
 assert.equal(ev("rv.changes[0].contractRef"),'384');assert.equal(ev("rv.changes[0].contractDate"),'2026-11-19');assert.equal(ev("rv.changes[0].rentalStart"),'17:00');assert.equal(ev("rv.changes[1].rentalStart"),undefined);
 assert.match(ev("contractScopePlan_(sc[0],{...sr,contract:{status:'Anulat'}},sc,[]).error"),/nepermis/);
 assert.match(ev("contractScopePlan_(sc[0],{...sr,contract:{rentalStart:'17:00'}},sc,[]).error"),/ambele/);
 assert.equal(ev("contractScopePlan_(sc[0],{single:true,principalId:'one',items:[sr.items[0]],financial:{contractRef:'384'}},sc,[]).changes.length"),1);
});
test('general and incident-triggered clauses are reference only; permits remain actionable',()=>{
 ev(`var incident={topic:'communication',title:'Înștiințează imediat locatorul despre tulburări care afectează folosința spațiului',evidence:'îl va înștiința imediat pe LOCATOR despre orice tulburare a unei terțe persoane',party:'locatar',page:4};var permit={topic:'safety',title:'Obține avizele',evidence:'Avize și aprobări doar dacă se impune',party:'locatar',conditional:true,page:3};var infoPlan=contractOpPlan_(a1,[],autoTemplates,[],autoLists.responsabili,[incident,permit],'2026-12-02');`);
 assert.equal(ev("contractDuty_(incident).informational"),true);
 assert.equal(ev("infoPlan.find(p=>p.topic==='communication').informational"),true);
 assert.equal(ev("contractDuty_({title:'Soluționarea litigiilor',evidence:'Instanțele competente',party:'both'}).informational"),true);
 assert.equal(ev("contractDuty_(permit).informational"),undefined);
 assert.equal(ev("contractDuty_(permit).manual"),true);
 ev("var infoAuto=contractAutoTaskPlan_(a1,[a1],autoTemplates,[],autoLists,[],{...autoData,obligations:[incident]},'2026-12-02','doc-incident')");
 assert.equal(ev("infoAuto.created.some(t=>/tulburări/.test(t.sarcina))"),false);
 assert.equal(ev("infoAuto.pending.some(p=>p.informational)"),true);
});
test('same document and canonical evidence keys prevent updates despite paraphrasing; a different document can add evidence',()=>{
 ev(`var d1={...a1,productionId:'',sharedContractId:''};var docA={facts:[],operationalChecks:[{key:'rider',status:'partial',evidence:'Rider fără listă de echipamente',page:3}],obligations:[]};
 var oneRun=contractAutoTaskPlan_(d1,[d1],autoTemplates,[],autoLists,[],docA,'2026-12-02','pdf-384');
 var paraphrase={...docA,operationalChecks:[{key:'rider',status:'partial',evidence:'Nu s-a identificat anexa tehnică detaliată',page:3}]};
 var repeatRun=contractAutoTaskPlan_(d1,[d1],autoTemplates,[],autoLists,oneRun.created,paraphrase,'2026-12-02','pdf-384');
 var differentRun=contractAutoTaskPlan_(d1,[d1],autoTemplates,[],autoLists,oneRun.created,paraphrase,'2026-12-02','pdf-385');`);
 assert.equal(ev("repeatRun.created.length"),0);
 assert.equal(ev("repeatRun.updated.length"),0);
 assert.equal(ev("differentRun.updated.some(t=>t.sablon==='S11')"),true);
});
test('single show, common multi-show, and Sunday series retain explicit financial scope',()=>{
 ev(`var sundays=[{id:'sun1',status:'Confirmat',productionId:'SUNDAY',data:'2026-12-06',modificatLa:'1'},{id:'sun2',status:'Confirmat',productionId:'SUNDAY',data:'2026-12-13',modificatLa:'2'},{id:'sun3',status:'Confirmat',productionId:'SUNDAY',data:'2026-12-20',modificatLa:'3'}];var solo=contractScopePlan_(sundays[0],{single:true,principalId:'sun1',items:[{id:'sun1',expectedModified:'1'}],financial:{valoare:1000}},sundays,[]);
 var multi=contractScopePlan_(sundays[0],{principalId:'sun1',items:sundays.slice(0,2).map(x=>({id:x.id,expectedModified:x.modificatLa})),financial:{valoare:2000}},sundays,[]);`);
 assert.equal(ev("solo.changes.length"),1);assert.equal(ev("solo.changes[0].valoare"),1000);
 assert.equal(ev("multi.changes.length"),2);assert.equal(ev("multi.changes[1].sharedContractId"),'sun1');assert.equal(ev("multi.changes[1].valoare"),undefined);assert.equal(ev("sundays[2].sharedContractId"),undefined);
});
test('Eventbook queue accepts only future films with documented duration and canonical HTTPS links',()=>{
 ev(`var eb={title:'Film nou',date:'2026-12-05',start:'23:30',durationMinutes:105,ticketUrl:'https://eventbook.ro/film/bilete-film-nou?hall=cinema-florin-piersic-cluj-napoca',format:'2D',priceLei:28};var ebBatch={schema:1,complete:true,windowStart:'2026-12-04',windowEnd:'2026-12-10',screenings:[eb]};var ebEvent=eventbookNormalize_(eb,'2026-12-02');`);
 assert.equal(ev("ebEvent.sfarsit"),'01:15');
 assert.equal(ev("ebEvent.responsabil"),'Ioana');
 assert.equal(ev("ebEvent.module"),'cinema');
 assert.equal(ev("ebEvent.valoare"),undefined);
 assert.equal(ev("ebEvent.aprobatPublicare"),undefined);
 assert.equal(ev("eventbookFilmKey_('https://eventbook.ro.evil.test/film/bilete-film-nou')"),'');
 assert.throws(()=>ev("eventbookNormalize_({...eb,durationMinutes:'105'},'2026-12-02')"));
 assert.throws(()=>ev("eventbookNormalize_({...eb,date:'2026-12-01'},'2026-12-02')"));
 assert.throws(()=>ev("eventbookPlan_({...ebBatch,screenings:[]},[],'2026-12-02')"));
});
test('Eventbook duplicate/repeat import is idempotent and only reports a disappeared show',()=>{
 ev("var ebr=eventbookPlan_(ebBatch,[{...ebEvent,id:'eb1'}],'2026-12-02')");
 assert.equal(ev("ebr.creates.length"),0);
 assert.equal(ev("ebr.existing[0]"),'eb1');
 assert.equal(ev("ebr.issues.length"),0);
 assert.equal(ev("eventbookPlan_({...ebBatch,screenings:[eb,eb]},[],'2026-12-02').creates.length"),1);
 assert.equal(ev("eventbookPlan_({...ebBatch,screenings:[eb,eb]},[],'2026-12-02').issues.length"),1);
 assert.equal(ev("eventbookPlan_(ebBatch,[{...ebEvent,id:'eb2',status:'Anulat'}],'2026-12-02').creates.length"),0);
 assert.equal(ev("eventbookPlan_(ebBatch,[{...ebEvent,id:'eb2',sfarsit:'01:30'}],'2026-12-02').issues.length"),1);
 assert.equal(ev("eventbookPlan_(ebBatch,[{...ebEvent,id:'eb3',data:'2026-12-06'}],'2026-12-02').issues.length"),1);
 assert.equal(ev("eventbookPlan_({...ebBatch,complete:false},[{...ebEvent,id:'eb3',data:'2026-12-06'}],'2026-12-02').issues.length"),0);
});
test('Eventbook detects an ambiguous changed showtime, but accepts explicit second shows',()=>{
 ev("var ebShift={...eb,start:'20:00'};var oldEb={...ebEvent,id:'eb1'};");
 assert.equal(ev("eventbookPlan_({...ebBatch,screenings:[ebShift]},[oldEb],'2026-12-02').creates.length"),0);
 assert.match(ev("eventbookPlan_({...ebBatch,screenings:[ebShift]},[oldEb],'2026-12-02').issues[0]"),/schimbare de oră/);
 assert.equal(ev("eventbookPlan_({...ebBatch,screenings:[eb,ebShift]},[oldEb],'2026-12-02').creates[0].start"),'20:00');
 assert.equal(ev("eventbookPlan_(ebBatch,[{...oldEb,bilLink:'',titlu:'Film nou'}],'2026-12-02').existing.length"),1);
 assert.equal(ev("eventbookPlan_(ebBatch,[{...oldEb,bilLink:'https://eventbook.ro/film/bilete-film-diferit'}],'2026-12-02').creates.length"),1);
});
test('active HOLD blocks occupancy, expired HOLD does not, and neither is a managerial event',()=>{
 ev("var holdNow={id:'hold',data:'2027-01-03',start:'18:00',sfarsit:'20:00',spatiu:'Sala mare',status:'Opțiune',tip:'Închiriere sală',optiunePana:new Date(Date.now()+3600000).toISOString()};var claimRoom={...holdNow,id:'event',status:'Confirmat',optiunePana:''};");
 assert.equal(ev("findConflicts_(claimRoom,[holdNow],[]).length"),1);
 assert.equal(ev("findConflicts_(claimRoom,[{...holdNow,optiunePana:new Date(Date.now()-1).toISOString()}],[]).length"),0);
 assert.equal(ev("aiCalendarCounts_([holdNow,claimRoom]).events.total"),1);
});
test('expired legacy date-only options no longer block a room; current and confirmed options still do',()=>{
 const count=d=>ev("findConflicts_(claimRoom,[{...holdNow,optiunePana:'"+d+"'}],[]).length");
 assert.equal(count('2026-12-01'),0);
 assert.equal(count('2026-12-02'),1);
 assert.equal(count('2026-12-03'),1);
 assert.equal(ev("findConflicts_(claimRoom,[{...holdNow,status:'Confirmat',optiunePana:'2026-12-01'}],[]).length"),1);
 assert.equal(ev("findConflicts_(claimRoom,[{...holdNow,status:'Anulat',optiunePana:'2026-12-01'}],[]).length"),0);
});
test('multi-day event holds the room continuously, including conflicts more than 8 days after start',()=>{
 ev("var previousBuffer=PAUZA_;PAUZA_=30;var festival={id:'festival',titlu:'Festival',tip:'Închiriere sală',spatiu:'Sala mare',data:'2027-06-10',dataSfarsit:'2027-06-21',start:'10:00',sfarsit:'22:00',status:'Confirmat'};var booking={...festival,id:'booking',data:'2027-06-20',dataSfarsit:'',start:'03:00',sfarsit:'04:00'}");
 assert.equal(ev("interval_(festival)[1]-interval_(festival)[0]"),11*1440+12*60);
 assert.equal(ev("findConflicts_(booking,[festival],[]).length"),1);
 assert.equal(ev("findConflicts_(festival,[booking],[]).length"),1);
 assert.equal(ev("findConflicts_({...booking,data:'2027-06-21',start:'22:15',sfarsit:'23:00'},[festival],[]).length"),1);
 assert.equal(ev("findConflicts_({...booking,data:'2027-06-21',start:'22:30',sfarsit:'23:30'},[festival],[]).length"),0);
 assert.equal(ev("findConflicts_(booking,[{...festival,status:'Anulat'}],[]).length"),0);
 assert.equal(ev("findConflicts_(booking,[{...festival,status:'Opțiune',optiunePana:'2026-12-01'}],[]).length"),0);
 assert.match(ev("validate_({...festival,dataSfarsit:'2027-06-09'})"),/Data de sfârșit/);
 assert.match(ev("validate_({...festival,sfarsit:''})"),/ora de sfârșit/);
 assert.equal(ev("rowToEv_(toRow_(festival)).dataSfarsit"),'2027-06-21');
 assert.equal(ev("workflowChanged_(festival,{...festival,dataSfarsit:'2027-06-20'})"),true);
 ev("PAUZA_=previousBuffer")
});
test('invoice metadata, permissions, document scope and no receipt mutations',()=>{
 ev("invoiceSnapshot_=originalInvoiceSnapshot");
 assert.equal(ev("actionAllowed_({finance:true,financeWrite:true,accounting:true},'invoice_upload')"),true);
 assert.equal(ev("actionAllowed_({finance:true},'invoice_get')"),true);
 assert.equal(ev("actionAllowed_({finance:true},'invoice_save')"),false);
 assert.equal(ev("actionAllowed_({finance:true,taskOnly:true,financeWrite:true},'invoice_get')"),false);
 assert.equal(ev("actionAllowed_({finance:false,financeWrite:true},'invoice_analyze')"),false);
 assert.equal(ev("invoicePatch_({moneda:'RON',net:'100',tva:'19',total:'119'}).row.total"),'119');
 assert.equal(ev("invoicePatch_({moneda:'RON',net:'-100',tva:'-19',total:'-119'}).row.net"),'-100');
 assert.equal(ev("invoicePatch_({moneda:'RON',net:'0',tva:'0',total:'0'}).row.net"),'0');
 assert.equal(ev("invoicePatch_({}).row.net"),'');
 assert(ev("invoicePatch_({moneda:'RON',net:'100',tva:'19',total:'120'}).error"));
 assert(ev("invoicePatch_({moneda:'RON',net:'1.234'}).error"));
 assert(ev("invoicePatch_({moneda:'RON',dataFactura:'2026-12-03',scadenta:'2026-12-02'}).error"));
 assert(ev("invoicePatch_({total:'100'}).error"));
 assert(ev("invoicePatch_({received:100}).error"));
 assert.equal(ev("invoiceFacts_({facts:{total:{value:'12.34',evidence:'Total 12.34',page:1},net:{value:'12.345',evidence:'x'},scadenta:{value:'2026-02-31',evidence:'x'}}}).facts.total.value"),'12.34');
 assert.equal(ev("invoiceFacts_({facts:{net:{value:'12.345',evidence:'x'}}}).facts.net"),undefined);
 assert.equal(ev("invoicePublic_({id:'i',fileId:'secret',digest:'secret',_row:2}).fileId"),undefined);
 ev("USER_={name:'Alina',finance:true,financeWrite:true};readAll_=()=>[{id:'parent',status:'Confirmat'},{id:'child',sharedContractId:'parent'},{id:'old',arhivat:'DA'}];var invRows=[{id:'i',eventId:'parent',filename:'f.pdf',modificatLa:'1',fileId:'secret',digest:'secret',_row:2}];invoiceRead_=()=>invRows;var invoiceWrites=[];writeTableRow_=(name,cols,num,row,o)=>invoiceWrites.push({name,row,o});log_=()=>{}");
 assert.equal(ev("invoiceEvent_('child',true)"),null);
 assert.equal(ev("invoiceEvent_('old',true)"),null);
 assert(ev("invoiceEvent_('old',false)"));
 assert(ev("invoiceSave_('parent','i','old',{moneda:'RON',total:'100'}).error"));
 assert.equal(ev("invoiceWrites.length"),0);
 assert(ev("invoiceSave_('parent','i','1',{moneda:'RON',net:'100',tva:'0',total:'100'}).ok"));
 assert.equal(ev("invoiceWrites.length"),1);
 assert.equal(ev("invoiceWrites[0].name"),'Facturi');
 assert.equal(ev("invoiceWrites[0].o.fileId"),'secret');
 assert.equal(ev("invoiceSave_('child','i','1',{moneda:'RON',total:'100'}).ok"),undefined);
 assert.equal(ev("invoiceWrites.length"),1);
 assert(ev("invoiceAnalyze_('parent','i',false).error"));
});
test('invoice PDF archive is scoped, duplicate-safe and writes only the invoice register',()=>{
 ev(`var invFiles=[],invStored=[],invAppends=[],invSheetCreates=0,invFolder={getId:()=> 'invoicefolder',getFilesByType:()=>iter(invFiles),createFile:blob=>{const fid='invfile'+invFiles.length;const f={getName:()=>blob.name,getId:()=>fid,isTrashed:()=>false,getMimeType:()=> 'application/pdf',getSize:()=>blob.bytes.length,getBlob:()=>({getBytes:()=>blob.bytes}),getParents:()=>iter([{getId:()=> 'invoicefolder'}])};invFiles.push(f);return f;}};
 USER_={name:'Alina',finance:true,financeWrite:true};readAll_=()=>[{id:'parent',titlu:'Parent',status:'Confirmat'},{id:'child',sharedContractId:'parent'}];
 invoiceRead_=()=>invStored;invoiceSheet_=create=>{if(create)invSheetCreates++;return {}};
 contractEventFolder_=(id,create,title,dir)=>id==='parent'&&dir===INVOICE_DIR?invFolder:null;
 Utilities.base64Decode=s=>s==='JVBERi0='?[37,80,68,70,45]:s==='JVBERi0x'?[37,80,68,70,45,49]:[1,2,3];
 Utilities.computeDigest=(a,b)=>Array(32).fill(b.length);Utilities.DigestAlgorithm={SHA_256:'sha'};
 Utilities.newBlob=(bytes,mime,name)=>({bytes,mime,name});Utilities.base64Encode=()=> 'pdf-bytes';
 DriveApp={getFileById:id=>invFiles.find(x=>x.getId()===id)};
 appendTableRows_=(name,cols,num,rows)=>{invAppends.push(name);invStored.push(...rows)};log_=()=>{};`);
 assert(ev("invoiceUpload_('child','x.pdf','JVBERi0=').error"));
 assert(ev("invoiceUpload_('parent','x.pdf','abc').error"));
 assert.equal(ev("invSheetCreates"),0);
 assert(ev("invoiceUpload_('parent','x.pdf','JVBERi0=').ok"));
 assert.equal(ev("invStored.length"),1);
 assert.equal(ev("invoiceUpload_('parent','renamed.pdf','JVBERi0=').duplicate"),true);
 assert.equal(ev("invFiles.length"),1);
 assert(ev("invoiceUpload_('parent','second.pdf','JVBERi0x').ok"));
 assert.equal(ev("invAppends.join(',')"),'Facturi,Facturi');
 assert.equal(ev("invoiceGet_('parent',invStored[0].id).base64"),'pdf-bytes');
 assert(ev("invoiceGet_('child',invStored[0].id).error"));
 assert.equal(ev("invoiceSnapshot_().invoices.length"),2);
 assert.equal(ev("invoiceSnapshot_().invoices[0].fileId"),undefined);
 ev("USER_={finance:false};");
 assert(ev("invoiceGet_('parent',invStored[0].id).error"));
 assert(ev("invoiceUpload_('parent','x.pdf','JVBERi0=').error"));
 assert.equal(ev("invStored.length"),2);
});
test('contract signature review binds to a specific PDF, locks stale updates and changes no event or ledger',()=>{
 ev(`var sigRows=[],sigWrites=[],sigDoc={id:'doc',eventId:'parent'},sigEvent={id:'parent',titlu:'Parent',status:'Confirmat'};
 contractFile_=(event,id)=>event==='parent'&&id==='doc'?{event:sigEvent,row:sigDoc}:null;
 signatureRead_=()=>sigRows;signatureSheet_=()=>({});
 appendTableRows_=(name,cols,num,rows)=>{sigWrites.push(name);sigRows.push(...rows.map((x,i)=>({...x,_row:i+2})));};
 writeTableRow_=(name,cols,num,row,o)=>{sigWrites.push(name);sigRows[row-2]={...o,_row:row};};
 USER_={name:'Alina',finance:true,financeWrite:true,accounting:true};`);
 assert(ev("signatureSave_({eventId:'other',id:'doc',state:'bilateral',note:'p.5'}).error"));
 assert(ev("signatureSave_({eventId:'parent',id:'doc',state:'bilateral',note:''}).error"));
 assert(ev("signatureSave_({eventId:'parent',id:'doc',state:'bilateral',note:'p.5'}).ok"));
 assert.equal(ev("sigRows[0].state"),'bilateral');
 assert(ev("signatureSave_({eventId:'parent',id:'doc',state:'unsigned',note:'p.5',expectedModified:'stale'}).error"));
 assert.equal(ev("sigWrites.join(',')"),'SemnaturiContracte');
 assert.equal(ev("sigEvent.status"),'Confirmat');
 ev("USER_={name:'Projection',finance:false,taskOnly:true}");
 assert(!ev("actionAllowed_(USER_,'contract_signature')"));
 assert(ev("signatureSave_({eventId:'parent',id:'doc',state:'bilateral',note:'p.5'}).error"));
 ev("USER_={name:'Read only',finance:true,financeWrite:true,readonly:true}");
 assert(!ev("actionAllowed_(USER_,'contract_signature')"));
});
test('V3 finance uses complete dashboard cohort, shared contracts and actual non-void receipts only',()=>{
 ev(`var v3User={name:'Mihai',manager:true,finance:true};var v3D={now:'2026-12-06',financeReady:true,events:[
 {id:'stand',titlu:'Teo, Vio și Costel – Stand-up',data:'2026-12-03',status:'Confirmat',tip:'Stand-up',valoare:6000,adusDe:'Ioana'},
 {id:'stand2',titlu:'Teo, Vio și Costel – Stand-up',data:'2026-12-03',status:'Confirmat',tip:'Stand-up',sharedContractId:'stand'},
 {id:'pl',titlu:'Plăieșii',data:'2026-12-04',status:'Confirmat',tip:'Concert',valoare:4000},
 {id:'pending',titlu:'Avans nesemnat',data:'2026-12-08',status:'Confirmat',tip:'Concert',valoare:12000,avans:4000},
 {id:'jan',titlu:'Stand-up ianuarie',data:'2027-01-17',status:'Confirmat',tip:'Stand-up',valoare:8000}],
 tasks:[{eventId:'pending',sarcina:'Avans încasat',stare:'Gata'}],rider:[],invoices:[],documents:[],
 financialLedger:[{eventId:'stand',tip:'Încasare',suma:6000,data:'2026-11-25'},{eventId:'pl',tip:'Încasare',suma:4000,data:'2026-12-04'},{eventId:'pending',tip:'Încasare',suma:4000,data:'2026-12-01',anulatLa:'2026-12-02'}]};var v3History=[{role:'user',text:'Ce evenimente avem încasate în decembrie'}];`);
 assert.equal(ev("aiFinanceContext_(v3D,v3User,'2026-12').totals.receivedCents"),1000000);
 assert.equal(ev("aiFinanceContext_(v3D,v3User,'2026-12').totals.balanceCents"),1200000);
 assert.equal(ev("aiFinanceContext_(v3D,v3User,'2026-12').totals.contracts"),3);
 assert.equal(ev("aiFinanceContext_(v3D,v3User,'2026-12').cashFlowCents"),400000);
 assert.equal(ev("aiFinanceContext_(v3D,v3User,'2026-12',['stand2']).rows[0].id"),'stand');
 assert.match(ev("aiFinanceDirectAnswer_(v3History[0].text,v3D,v3User,[]).result.answer"),/Plăieșii.*4000,00 RON/);
 assert.equal(ev("aiFinanceDirectAnswer_(v3History[0].text,v3D,v3User,[]).result.sources.length"),2);
 assert.match(ev("aiFinanceDirectAnswer_('Plăieșii, stand-up?',v3D,v3User,v3History).result.answer"),/2 reprezentații/);
 assert.doesNotMatch(ev("aiFinanceDirectAnswer_('Plăieșii, stand-up?',v3D,v3User,v3History).result.answer"),/ianuarie/);
 assert.match(ev("aiFinanceDirectAnswer_('Cât mai avem de încasat?',v3D,v3User,v3History).result.answer"),/12000,00 RON/);
 assert.equal(ev("aiFinanceDirectAnswer_('Ce evenimente avem încasate în decembrie',v3D,{finance:false},[])"),null);
 assert.equal(ev("aiFinanceDirectAnswer_('Nu este avans. S-a plătit integral',v3D,v3User,v3History)"),null);
 assert.equal(ev("aiChatMonth_('Și restul?',v3D.now,[],'2026-12')"),'2026-12');
 assert.equal(ev("aiChatMonth_('toate lunile',v3D.now,v3History,'2026-12')"),'');
 assert.equal(ev("aiChatMonth_('în ianuarie',v3D.now,v3History,'2026-12')"),'2027-01');
});
test('V3 query plan finance selection is authorized, independent of exact spelling and skips unrelated modules',()=>{
 assert.equal(ev("aiChatContext_(v3D,{question:'Ce a intrat în cont?',plan:{domains:['finance'],month:'2026-12',search:''}},v3User,[]).finance.totals.receivedCents"),1000000);
 assert.equal(ev("'barStaffing' in aiChatContext_(v3D,{question:'Ce a intrat în cont?',plan:{domains:['finance'],month:'2026-12'}},v3User,[])"),false);
 assert.equal(ev("'finance' in aiChatContext_(v3D,{question:'Ce a intrat în cont?',plan:{domains:['finance'],month:'2026-12'}},{name:'Liviu',taskOnly:true,finance:true,manager:true},[])"),false);
 assert.equal(ev("aiChatContext_(v3D,{question:'Ce avem programat?',plan:{domains:['calendar'],month:'2026-12'}},v3User,v3History).tasks.length"),0);
});
test('V3 direct payment query does not invoke model even for more than 100 rows',()=>{
 ev(`var v3Big={...v3D,events:[...Array.from({length:105},(_,i)=>({id:'extra'+i,titlu:'Event '+i,data:'2026-12-01',status:'Confirmat',valoare:1})),...v3D.events]};var v3OldGet=getData,v3OldReady=contractAiReady_,v3OldExec=aiExecute_,v3OldUser=USER_;getData=()=>v3Big;contractAiReady_=()=>true;USER_=v3User;aiExecute_=()=>{throw Error('must not invoke model')};`);
 assert.match(ev("aiChat_({question:'Ce evenimente avem încasate în decembrie'}).result.answer"),/Plăieșii/);
 assert.match(ev("aiChat_({question:'Ce evenimente avem încasate în decembrie'}).result.answer"),/10000,00 RON/);
 ev("getData=v3OldGet;contractAiReady_=v3OldReady;aiExecute_=v3OldExec;USER_=v3OldUser");
});
test('V3 contract value question bypasses AI, counts the shared principal once and distinguishes missing from zero',()=>{
 ev(`var amountD={...v3D,events:[...v3D.events,{id:'cinema',titlu:'Film',data:'2026-12-10',status:'Confirmat',tip:CINEMA_TYPE},{id:'missing',titlu:'Eveniment fără sumă',data:'2026-12-14',status:'Confirmat',tip:'Concert'},{id:'option',titlu:'Opțiune',data:'2026-12-14',status:'Opțiune',valoare:8000}],archivedFinancialEvents:[{id:'arch',titlu:'Arhivat',data:'2026-12-01',status:'Confirmat',valoare:1000,arhivat:'DA'}]};var savedGet=getData,savedReady=contractAiReady_,savedExec=aiExecute_,savedUser=USER_;getData=()=>amountD;contractAiReady_=()=>true;USER_=v3User;aiExecute_=()=>{throw Error('must not invoke model')};`);
 const answer=ev("aiChat_({question:'Ce valoare au contractele din decembrie 2026?'}).result.answer");
 assert.match(answer,/23000,00 RON/);assert.match(answer,/4 înregistrări cu valoare/);assert.match(answer,/1 evenimente confirmate fără valoare/);
 assert.equal(ev("aiFinanceDirectAnswer_('Ce valoare au contractele din decembrie 2026?',amountD,{finance:false},[])"),null);
 assert.equal(ev("aiFinanceDirectAnswer_('Ce valoare au contractele semnate din decembrie 2026?',amountD,v3User,[])"),null);
 assert.match(ev("aiFinanceDirectAnswer_('Care este valoarea totală a contractelor din decembrie 2026?',amountD,v3User,[]).result.answer"),/23000,00 RON/);
 ev("getData=savedGet;contractAiReady_=savedReady;aiExecute_=savedExec;USER_=savedUser");
});
test('V3 HOLD proposal is a validated draft, never a reservation',()=>{
 ev("var v3Hold={space:'Sala mare',date:'2026-12-11',start:'18:00',end:'20:00',hours:72,title:'Ofertă'};v3D.lists={spatii:[{name:'Sala mare'}]}");
 assert.equal(ev("aiHoldDraft_(v3Hold,'Rezervă sala mare vineri la 18 pentru 72h',v3D,v3User).holdHours"),72);
 assert.equal(ev("aiHoldDraft_({...v3Hold,hours:12},'Rezervă sala',v3D,v3User)"),null);
 assert.equal(ev("aiHoldDraft_({...v3Hold,space:'Inventat'},'Rezervă sala',v3D,v3User)"),null);
 assert.equal(ev("aiHoldDraft_(v3Hold,'Rezervă sala',v3D,{readonly:true})"),null);
 assert.equal(ev("aiHoldDraft_(v3Hold,'Ce evenimente avem?',v3D,v3User)"),null);
 assert.equal(ev("aiFinanceDirectAnswer_('Ce evenimente avem de încasat în decembrie?',v3D,v3User,[])"),null);
});
test('no technical requirements omit only relevant automatic tasks, preserve safety and dependencies, restore when needed',()=>{
 ev(`var oldTasksTech=fixtureTasks,oldEventsTech=fixtureEvents,oldTplTech=fixtureTemplates,oldReadTech=readAll_,oldTableTech=readTable_,oldTemplatesTech=readTemplates_,oldWriteTech=writeTableRow_,oldAppendTech=appendTableRows_;
 fixtureTasks=[];fixtureEvents=[{id:'without',status:'Confirmat',data:'2027-01-03',module:'tehnic,personal,fara_tehnic',responsabil:'Ioana'}];fixtureTemplates=[{cod:'R',modul:'tehnic',sarcina:'Rider primit de la Organizator și introdus',responsabil:'Ioana',zile:7,critica:true},{cod:'E',modul:'tehnic',sarcina:'Echipamente confirmate',responsabil:'Bogdan',zile:4,critica:true,dependsOn:'R'},{cod:'S',modul:'tehnic',sarcina:'Verificare de siguranță',responsabil:'Bogdan',zile:1,critica:true,dependsOn:'E'}];
 readAll_=()=>fixtureEvents;readTemplates_=()=>fixtureTemplates;readTable_=(sheet)=>sheet===SHEET_TASKS?fixtureTasks.map((t,i)=>({...t,_row:i+2})):[];appendTableRows_=(name,cols,num,rows)=>fixtureTasks.push(...rows.map(x=>({...x})));writeTableRow_=(n,c,nu,row,o)=>fixtureTasks[row-2]={...o};
 syncOperationsTasks_([{ev:fixtureEvents[0],prev:null}]);`);
 assert.equal(ev("fixtureTasks.map(t=>t.sablon).join(',')"),'S');
 assert.equal(ev("dependencyBlockers_(fixtureTasks[0],fixtureTasks).length"),0);
 assert.equal(ev("requiredTasks_(fixtureEvents[0],fixtureTasks,fixtureTemplates).length"),1);
 ev("var oldNoTech=fixtureEvents[0];fixtureEvents=[{...oldNoTech,module:'tehnic,personal,tehnic_republica'}];syncOperationsTasks_([{ev:fixtureEvents[0],prev:oldNoTech}])");
 assert.equal(ev("fixtureTasks.length"),3);
 assert.equal(ev("dependencyBlockers_(fixtureTasks.find(t=>t.sablon==='S'),fixtureTasks).length"),1);
 ev("var prevTech=fixtureEvents[0];fixtureEvents=[oldNoTech];syncOperationsTasks_([{ev:oldNoTech,prev:prevTech}])");
 assert.equal(ev("fixtureTasks.filter(t=>t.stare==='Nu se aplică').length"),2);
 assert.equal(ev("dependencyBlockers_(fixtureTasks.find(t=>t.sablon==='S'),fixtureTasks).length"),0);
 assert.equal(ev("techApplicable_(oldNoTech,{modul:'cinema',sarcina:'Test proiecție film'})"),true);
 ev("fixtureEvents=[prevTech];syncOperationsTasks_([{ev:prevTech,prev:oldNoTech}])");
 assert.equal(ev("fixtureTasks.filter(t=>t.stare==='De făcut').length"),3);
 // The basic kit is per event, only the shift person is assigned; no rider is opened.
 ev("var basic={...prevTech,module:'tehnic,personal,tehnic_basic'};fixtureEvents=[basic];syncOperationsTasks_([{ev:basic,prev:prevTech}]);syncOperationsTasks_([{ev:basic,prev:basic}])");
 assert.equal(ev("fixtureTasks.filter(t=>t.stare==='De făcut').map(t=>t.sablon).sort().join(',')"),'S,TECH_BASIC');
 assert.equal(ev("fixtureTasks.find(t=>t.sablon==='TECH_BASIC').responsabil"),'Omul de tură');
 assert.equal(ev("fixtureTasks.filter(t=>t.sablon==='TECH_BASIC').length"),1);
 assert.equal(ev("requiredTasks_(basic,fixtureTasks,fixtureTemplates).length"),2);
 ev("var own={...basic,module:'tehnic,personal,tehnic_organizator'};fixtureEvents=[own];syncOperationsTasks_([{ev:own,prev:basic}])");
 assert.equal(ev("fixtureTasks.filter(t=>t.stare==='De făcut').map(t=>t.sablon).sort().join(',')"),'S,TECH_OWN_COORD');
 assert.equal(ev("fixtureTasks.find(t=>t.sablon==='TECH_OWN_COORD').responsabil"),'Ioana');
 ev("fixtureEvents=[basic];syncOperationsTasks_([{ev:basic,prev:own}])");
 assert.equal(ev("fixtureTasks.find(t=>t.sablon==='TECH_BASIC').stare"),'De făcut');
 assert.equal(ev("fixtureTasks.find(t=>t.sablon==='TECH_OWN_COORD').stare"),'Nu se aplică');
 ev("fixtureEvents=[oldNoTech];syncOperationsTasks_([{ev:oldNoTech,prev:basic}])");
 assert.equal(ev("fixtureTasks.filter(t=>t.stare==='De făcut').map(t=>t.sablon).join(',')"),'S');
 ev("fixtureTasks=oldTasksTech;fixtureEvents=oldEventsTech;fixtureTemplates=oldTplTech;readAll_=oldReadTech;readTable_=oldTableTech;readTemplates_=oldTemplatesTech;writeTableRow_=oldWriteTech;appendTableRows_=oldAppendTech");
});
test('historical preparation is removed from active scope without losing post-event or shared work',()=>{ev("var histEvents=[{id:'old',data:'2026-12-03',status:'Confirmat'},{id:'today',data:'2026-12-18',status:'Confirmat'},{id:'fest',data:'2026-12-10',dataSfarsit:'2026-12-21',status:'Confirmat'},{id:'cancel',data:'2026-12-20',status:'Anulat'},{id:'p1',productionId:'p',data:'2026-12-03',status:'Confirmat'},{id:'p2',productionId:'p',data:'2026-12-20',status:'Confirmat'}];");
 assert.equal(ev("operationalTaskInScope_({eventId:'old',sablon:'S11',termen:'2026-11-23'},histEvents,'2026-12-18')"),false);
 assert.equal(ev("operationalTaskInScope_({eventId:'old',sablon:'S16',termen:'2026-11-23'},histEvents,'2026-12-18')"),false);
 assert.equal(ev("operationalTaskInScope_({eventId:'old',sablon:'S17',termen:'2026-12-05'},histEvents,'2026-12-18')"),true);
 assert.equal(ev("operationalTaskInScope_({eventId:'old',sablon:'DOC_RESTANT:invoice'},histEvents,'2026-12-18')"),true);
 assert.equal(ev("operationalTaskInScope_({eventId:'old',modul:'dupa',sablon:'S23'},histEvents,'2026-12-18')"),true);
 assert.equal(ev("operationalTaskInScope_({eventId:'old',sablon:'CIN05'},histEvents,'2026-12-18')"),true);
 assert.equal(ev("operationalTaskInScope_({eventId:'old',termen:'2026-12-20'},histEvents,'2026-12-18')"),true);
 assert.equal(ev("operationalTaskInScope_({eventId:'old',termen:'2026-12-02'},histEvents,'2026-12-18')"),false);
 assert.equal(ev("operationalTaskInScope_({eventId:'today',sablon:'S11'},histEvents,'2026-12-18')"),true);
 assert.equal(ev("operationalTaskInScope_({eventId:'fest',sablon:'S11'},histEvents,'2026-12-18')"),true);
 assert.equal(ev("operationalTaskInScope_({eventId:'cancel',sablon:'S11'},histEvents,'2026-12-18')"),false);
 assert.equal(ev("operationalTaskInScope_({eventId:'p1',productionId:'p',sablon:'S11'},histEvents,'2026-12-18')"),true);
 assert.equal(ev("operationalTaskInScope_({termen:'2026-12-01'},histEvents,'2026-12-18')"),true);
});
test('daily email omits past preparation and preserves separate financial follow-up',()=>{
 const emails=[],sandbox=vm.createContext({console,Date,Map,Set,Math,JSON,Number,String,Array,Object,Utilities:{formatDate:()=> '2026-12-18'},MailApp:{sendEmail:x=>emails.push(x)}});
 vm.runInContext(fs.readFileSync('server/Code.gs','utf8')+'\n'+fs.readFileSync('server/Operations.gs','utf8'),sandbox);
 vm.runInContext(`
 readAll_=()=>[{id:'old',data:'2026-12-03',titlu:'Old show',start:'18:30',status:'Confirmat'},{id:'future',data:'2026-12-19',titlu:'Future show',status:'Confirmat'},{id:'oldopt',data:'2026-12-02',titlu:'Old option',status:'Opțiune',optiunePana:'2026-12-01'}];
 readTable_=()=>[{eventId:'old',sablon:'S11',sarcina:'Old rider',responsabil:'Ioana',termen:'2026-11-23',stare:'De făcut',critica:'DA'},{eventId:'old',sablon:'S17',sarcina:'Final invoice',responsabil:'Ioana',termen:'2026-12-05',stare:'De făcut'},{eventId:'future',sablon:'S11',sarcina:'Future rider',responsabil:'Ioana',termen:'2026-12-15',stare:'De făcut',critica:'DA'}];
 readTemplates_=()=>[];team_=()=>[{name:'Mihai',role:'Manager',email:'manager@example.com'},{name:'Ioana',role:'Comercial',email:'event@example.com'}];barDigestRows_=()=>[];barDigestLines_=()=>[];
 sendDigests_('2026-12-18',[],'','');
 `,sandbox);
 assert.equal(emails.length,2);
 for(const mail of emails){assert(!mail.htmlBody.includes('Old rider'));assert(!mail.htmlBody.includes('Old option'));assert(mail.htmlBody.includes('Future rider'));assert(mail.htmlBody.includes('Financiar · după eveniment'));assert(mail.htmlBody.includes('Final invoice'));}
});
test('January permanent bar rotation preserves history and absorbs imported rows',()=>{
 assert.equal(ev("barOwner_('2026-12-03')"),'Veronica');
 assert.equal(ev("barOwner_('2026-12-05')"),'Raluca');
 assert.equal(ev("barOwner_('2027-01-02')"),'');
 assert.equal(ev("barOwner_('2027-01-04')"),'Silviu');
 assert.equal(ev("barOwner_('2027-01-05')"),'Silviu');
 assert.equal(ev("barOwner_('2027-01-06')"),'Veronica');
 assert.equal(ev("barOwner_('2027-01-07')"),'Veronica');
 assert.equal(ev("barOwner_('2027-01-08')"),'Silviu');
 assert.equal(ev("barOwner_('2027-02-01')"),'Silviu');
 assert.equal(ev("barBaseStart_('2027-01-03')"),'08:00');
 assert.equal(ev("barBaseStart_('2027-01-04')"),'10:00');
 assert.equal(ev("barPerson_('Silviu')"),'Silviu');
 assert.equal(ev("barImportedBase_({id:'BAR-261221-GCE2',kind:'support',status:'accepted',dateFrom:'2027-01-04',dateTo:'2027-01-04',start:'10:00',end:'22:00',cover:'Silviu'})"),true);
 assert.equal(ev("barImportedBase_({id:'BAR-261221-FF58',kind:'support',status:'accepted',dateFrom:'2027-01-04',dateTo:'2027-01-04',start:'08:00',end:'10:00',cover:'Mihai'})"),false);
});
console.log(checks.length+' backend checks passed');
