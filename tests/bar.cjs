const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context=vm.createContext({console,Date,Map,Set,Math,JSON,Number,String,Array,Object,Utilities:{formatDate:()=> '2026-12-03',getUuid:()=>Math.random().toString(36)},PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})}});
vm.runInContext(fs.readFileSync('server/Code.gs','utf8')+'\n'+fs.readFileSync('server/Operations.gs','utf8'),context);
const ev=x=>vm.runInContext(x,context);
const test=(name,fn)=>{fn();console.log('PASS',name);};
test('real rotation and complete 394-day period, including year transition',()=>{
 assert.equal(ev("barOwner_('2026-12-03')"),'Veronica');assert.equal(ev("barOwner_('2026-12-04')"),'Veronica');assert.equal(ev("barOwner_('2026-12-05')"),'Raluca');assert.equal(ev("barOwner_('2027-01-01')"),'Veronica');assert.equal(ev("barOwner_('2026-12-09')"),'');assert.equal(ev("barOwner_('2026-12-10')"),'');assert.equal(ev("barOwner_('2026-12-11')"),'Veronica');
 assert.equal(ev("barDays_('2026-12-03','2027-12-31').length"),394);
 assert.equal(ev("barDays_('2027-01-01','2027-12-31').filter(d=>barOwner_(d)==='Veronica').length"),181);
 assert.equal(ev("barDays_('2027-01-01','2027-12-31').filter(d=>barOwner_(d)==='Silviu').length"),182);
 assert.equal(ev("barDays_('2027-01-01','2027-12-31').filter(d=>!barOwner_(d)).length"),2);
});
ev(`var fixtureBar=[],fixtureEvents=[{id:'live',data:'2026-12-03',status:'Confirmat'},{id:'hold',data:'2026-12-04',status:'Opțiune'},{id:'other',data:'2026-12-03',status:'Anulat'}];var modifiedSheets=[];
barReady_=()=>true;barRows_=()=>fixtureBar.map((r,i)=>({...r,_row:i+2}));readAll_=()=>fixtureEvents;team_=()=>[{name:'Mara',email:'mara@example.test'},{name:'Matei Jr.',email:'matei@example.test'}];
appendTableRows_=(name,cols,num,rows)=>{modifiedSheets.push(name);fixtureBar.push(...rows)};writeTableRow_=(name,cols,num,row,r)=>{modifiedSheets.push(name);fixtureBar[row-2]=r};USER_={name:'Mihai',manager:true,email:'m@example.test'};
var absence={kind:'absence',dateFrom:'2026-12-03',dateTo:'2026-12-07',start:'11:00',end:'13:00',owner:'Veronica',cover:'Mara'};
`);
test('manager can create multi-day partial absence only on owner actual rota; no existing sheet modified',()=>{
 assert.equal(ev('barSave_({row:absence}).ok'),true);assert.equal(ev('barApplies_(fixtureBar[0],"2026-12-05")'),false);assert.equal(ev('barApplies_(fixtureBar[0],"2026-12-07")'),true);assert.equal(ev('modifiedSheets.every(s=>s===BAR_SHEET)'),true);assert.equal(ev('fixtureBar[0].status'),'pending');
});
test('conflicts, invalid dates and unavailable event reject without writes',()=>{
 assert.ok(ev('barSave_({row:absence}).error'));assert.ok(ev("barSave_({row:{...absence,dateTo:'2028-01-01'}}).error"));assert.ok(ev("barSave_({row:{kind:'support',dateFrom:'2026-12-03',dateTo:'2026-12-03',start:'11:30',end:'12:00',cover:'Mara',eventId:'live'}}).error"));assert.ok(ev("barSave_({row:{kind:'support',dateFrom:'2026-12-03',dateTo:'2026-12-03',start:'16:00',end:'20:00',cover:'Matei Jr',eventId:'other'}}).error"));assert.equal(ev('fixtureBar.length'),1);
});
test('HOLD remains tentative, changed date/cancelled event flagged for review',()=>{
 assert.equal(ev("barSave_({row:{kind:'support',dateFrom:'2026-12-04',dateTo:'2026-12-04',start:'16:00',end:'20:00',cover:'Matei Jr',eventId:'hold'}}).ok"),true);assert.equal(ev('barSnapshot_().rows[1].eventState'),'tentative');ev("fixtureEvents[1].status='Confirmat'");assert.equal(ev('barSnapshot_().rows[1].eventState'),'active');ev("fixtureEvents[1].start='18:00'");assert.equal(ev('barSnapshot_().rows[1].eventState'),'review');ev("fixtureEvents[1].start='';fixtureEvents[1].data='2026-12-05'");assert.equal(ev('barSnapshot_().rows[1].eventState'),'review');
});
test('only assigned authenticated person can confirm; stale revisions rejected; refusal preserved',()=>{
 ev("USER_={name:'Matei Jr.',email:'matei@example.test',manager:false}");assert.ok(ev("barChange_({id:fixtureBar[0].id,revision:fixtureBar[0].revision,status:'accepted'},false).error"));
 ev("USER_={name:'Mara',email:'mara@example.test',manager:false}");assert.ok(ev("barChange_({id:fixtureBar[0].id,revision:'old',status:'accepted'},false).error"));assert.equal(ev("barChange_({id:fixtureBar[0].id,revision:fixtureBar[0].revision,status:'declined'},false).ok"),true);assert.equal(ev('fixtureBar[0].status'),'declined');assert.ok(ev("barSave_({row:absence}).error"));assert.equal(ev('actionAllowed_(USER_,"bar_save")'),true);
});
test('cancel is soft, and registered rows never expose actor metadata',()=>{ev("USER_={name:'Mihai',manager:true}");assert.equal(ev("barChange_({id:fixtureBar[1].id,revision:fixtureBar[1].revision},true).ok"),true);assert.equal(ev('fixtureBar.length'),2);assert.equal(ev('barSnapshot_().rows.length'),1);assert.equal(ev('"createdBy" in barSnapshot_().rows[0]'),false);});
test('multiple helpers and Alina saved together with separate revisions and confirmation; conflicts reject entire batch',()=>{
 ev("var many={kind:'support',dateFrom:'2026-12-03',dateTo:'2026-12-03',start:'17:00',end:'19:00',covers:['Mara','Matei Jr','Alina'],confirmed:true}");
 assert.equal(ev('barSave_({row:many}).ok'),true);
 assert.equal(ev("fixtureBar.slice(-3).map(r=>r.cover).join(',')"),'Mara,Matei Jr,Alina');
 assert.equal(ev("fixtureBar.slice(-3).every(r=>r.status==='accepted')"),true);
 assert.equal(ev("new Set(fixtureBar.slice(-3).map(r=>r.id)).size"),3);
 const before=ev('fixtureBar.length');
 assert.ok(ev("barSave_({row:{...many,covers:['Raluca','Mara']}}).error"));assert.equal(ev('fixtureBar.length'),before);
 assert.ok(ev("barSave_({row:{...many,covers:['Alina','Alina']}}).error"));assert.equal(ev('fixtureBar.length'),before);
 assert.ok(ev("barSave_({row:{...many,covers:['Veronica','Raluca']}}).error"));assert.equal(ev('fixtureBar.length'),before);
 assert.equal(ev('modifiedSheets.every(s=>s===BAR_SHEET)'),true);
});
test('Darius reserve can cover an open day, confirm own shift, never becomes base rota',()=>{
 ev("team_=()=>[{name:'Darius',email:'darius@example.test',role:'Operațional'}];USER_={name:'Mihai',manager:true}");
 assert.equal(ev("barSave_({row:{kind:'support',dateFrom:'2026-12-10',dateTo:'2026-12-10',start:'08:00',end:'22:00',cover:'Darius'}}).ok"),true);
 ev("USER_={name:'Darius',email:'darius@example.test',manager:false}");
 assert.equal(ev("barSnapshot_().own"),'Darius');assert.equal(ev("barSnapshot_().available.includes('Darius')"),true);
 assert.equal(ev("barChange_({id:fixtureBar.at(-1).id,revision:fixtureBar.at(-1).revision,status:'accepted'},false).ok"),true);
 assert.equal(ev("barDays_('2026-12-03','2027-12-31').some(d=>barOwner_(d)==='Darius')"),false);
 ev("USER_={name:'Mihai',manager:true}");
});
test('new backup list, Mihai allocation and no automatic takeover',()=>{
 ev("team_=()=>[{name:'Mihai',email:'m@example.test',role:'Manager'},{name:'Darius',email:'darius@example.test',role:'Operațional'}];USER_={name:'Mihai',email:'m@example.test',manager:true}");
 assert.equal(ev("barSnapshot_().own"),'Mihai');
 const slot="{kind:'support',dateFrom:'2026-12-09',dateTo:'2026-12-09',start:'08:00',end:'22:00',confirmed:true}";
 for(const p of ['Raluca','Veronica','Alina'])assert.ok(ev("barSave_({row:{..."+slot+",cover:'"+p+"'}}).error"));
 assert.equal(ev("barSave_({row:{..."+slot+",cover:'Mihai'}}).ok"),true);
});
test('self availability is not coverage; approval is manager-only, withdraw is own-only and revision checked',()=>{
 ev("team_=()=>[{name:'Darius',email:'darius@example.test',role:'Operațional'},{name:'Alina',email:'alina@example.test',role:'Comercial'}];USER_={name:'Darius',email:'darius@example.test',manager:false}");
 const offer="{mode:'submit',date:'2026-12-11',start:'16:00',end:'19:00',cover:'Alina'}";
 assert.equal(ev("barOffer_("+offer+").ok"),true);
 assert.equal(ev("fixtureBar.at(-1).cover"),'Darius');assert.equal(ev("fixtureBar.at(-1).status"),'offered');assert.equal(ev("barActive_(fixtureBar.at(-1))"),false);
 assert.ok(ev("barOffer_("+offer+").error"));assert.ok(ev("barOffer_({mode:'approve',id:fixtureBar.at(-1).id,revision:fixtureBar.at(-1).revision}).error"));
 assert.ok(ev("barChange_({id:fixtureBar.at(-1).id,revision:fixtureBar.at(-1).revision,status:'accepted'},false).error"));
 ev("USER_={name:'Alina',email:'alina@example.test',manager:false}");assert.ok(ev("barOffer_({mode:'withdraw',id:fixtureBar.at(-1).id,revision:fixtureBar.at(-1).revision}).error"));
 ev("USER_={name:'Mihai',manager:true}");assert.ok(ev("barOffer_({mode:'approve',id:fixtureBar.at(-1).id,revision:'stale'}).error"));
 assert.equal(ev("barOffer_({mode:'approve',id:fixtureBar.at(-1).id,revision:fixtureBar.at(-1).revision}).ok"),true);
 assert.equal(ev("fixtureBar.at(-1).kind"),'support');assert.equal(ev("fixtureBar.at(-1).status"),'accepted');
 assert.equal(ev("modifiedSheets.every(s=>s===BAR_SHEET)"),true);
});
test('uninstalled registry fails closed without breaking existing API',()=>{ev('barReady_=()=>false');assert.equal(ev('barSnapshot_().ready'),false);assert.equal(ev('barSnapshot_().rows.length'),0);});
const ui=vm.createContext({console,Date,Map,Set,Math,JSON,Number,String,Array,Object,renderHome(){},renderTasks(){},openDetail(){}});
vm.runInContext(fs.readFileSync('assets/bar.js','utf8'),ui);
const ue=x=>vm.runInContext(x,ui);
test('new uncovered dates have zero default personnel, confirmed backup closes the gap',()=>{
 assert.equal(ue("barCoverage('2026-12-09',[]).gap"),840);
 assert.equal(ue("barCoverage('2026-12-09',[]).segments[0].people.length"),0);
 assert.equal(ue("barCoverage('2026-12-11',[]).segments[0].people[0]"),'Veronica');
 assert.equal(ue("barCoverage('2026-12-09',[{kind:'support',dateFrom:'2026-12-09',dateTo:'2026-12-09',start:'08:00',end:'22:00',cover:'Mihai',status:'accepted',eventState:'active'}]).gap"),0);
});
test('coverage: absence with confirmed replacement, pending replacement and declined replacement',()=>{
 const row="{kind:'absence',dateFrom:'2026-12-03',dateTo:'2026-12-03',start:'11:00',end:'13:00',owner:'Veronica',cover:'Mara',eventState:'active'}";
 assert.equal(ue("barCoverage('2026-12-03',[{..."+row+",status:'accepted'}]).gap"),0);
 assert.equal(ue("barCoverage('2026-12-03',[{..."+row+",status:'pending'}]).pending"),120);
 assert.equal(ue("barCoverage('2026-12-03',[{..."+row+",status:'declined'}]).gap"),120);
 assert.equal(ue("barCoverage('2026-12-03',[{..."+row+",status:'unassigned',cover:''}]).gap"),120);
});
test('declared availability never counts as confirmed or pending coverage',()=>{
 assert.equal(ue("barCoverage('2026-12-03',[{kind:'availability',dateFrom:'2026-12-03',dateTo:'2026-12-03',start:'11:00',end:'13:00',cover:'Darius',status:'offered',eventState:'active'}]).segments.length"),1);
});
test('provisional event support never counts as confirmed, closed date does not create false gap',()=>{
 assert.equal(ue("barCoverage('2026-12-03',[{kind:'support',dateFrom:'2026-12-03',dateTo:'2026-12-03',start:'11:00',end:'13:00',cover:'Mara',status:'accepted',eventState:'tentative'}]).segments[1].people.length"),1);
 assert.equal(ue("barCoverage('2026-12-03',[{kind:'closed',dateFrom:'2026-12-03',dateTo:'2026-12-03',start:'08:00',end:'22:00',status:'accepted'}]).closed"),true);
});
test('event summary shows the approved independent Darius shift, actual hours and concurrent staff',()=>{
 ue("var esc=s=>String(s), activeEvents=()=>[],holdExpired=()=>false,isBlock=()=>false,estimatedPeople=e=>e.participanti??null,S={data:{bar:{ready:true,rows:[]}}}; var event={id:'bal',data:'2026-12-07',start:'19:00'}; var support={kind:'support',dateFrom:'2026-12-07',dateTo:'2026-12-07',start:'19:00',end:'22:00',cover:'Darius',status:'accepted',eventId:'',eventState:'active'}");
 const html=ue('barEventPresenceHtml(event,[support])');
 assert.match(html,/08:00–19:00.*Veronica/);
 assert.match(html,/19:00–22:00.*La începutul evenimentului.*Veronica, Darius/);
 assert.match(ue("barEventPresenceHtml({...event,id:'quiz'},[support])"),/Veronica, Darius/);
 assert.doesNotMatch(ue("barEventPresenceHtml(event,[{...support,kind:'availability',status:'offered'}])"),/Darius/);
 assert.doesNotMatch(ue("barEventPresenceHtml(event,[{...support,status:'declined'}])"),/Darius/);
 assert.match(ue("barEventPresenceHtml(event,[{...support,status:'pending'}])"),/În așteptare: Darius/);
 assert.match(ue("barEventPresenceHtml(event,[{...support,kind:'absence',owner:'Veronica'}])"),/19:00–22:00.*Darius/);
 assert.doesNotMatch(ue("barEventPresenceHtml(event,[{...support,dateFrom:'2026-12-08',dateTo:'2026-12-08'}])"),/Darius/);
 assert.match(ue("barEventPresenceHtml(event,[support,{...support,kind:'closed'}])"),/Bar închis/);
});
test('migration requires verified data backup before creating only a new sheet; existing data untouched',()=>{
 ev(`var originalBarReady=barReady_;var writes=[],copied=false,failCopy=true,installed=false;
 var originalSheets=[{getName:()=>'Evenimente',getLastRow:()=>23,getLastColumn:()=>55},{getName:()=>'Sarcini',getLastRow:()=>101,getLastColumn:()=>16}];
 var existingSheet={getLastRow:()=>1,getMaxColumns:()=>26,getRange:()=>({getDisplayValues:()=>[BAR_COLS],setValues:()=>writes.push('headers')}),setFrozenRows:()=>{}};
 var liveSheet={getId:()=>'live',getSheets:()=>originalSheets,getSheetByName:n=>n===BAR_SHEET&&installed?existingSheet:null,insertSheet:n=>{writes.push(n);installed=true;return existingSheet;}};
 ss_=()=>liveSheet;barReady_=()=>installed;operationsProperty_=()=>'live';
 var dir={createFolder:()=>({}),getFoldersByName:()=>({hasNext:()=>false})};
 globalThis.DriveApp={getFileById:()=>({getId:()=>'live',getParents:()=>({hasNext:()=>true,next:()=>dir}),makeCopy:()=>{if(failCopy)throw Error('backup failed');copied=true;return {getId:()=>'backup'};}})};
 globalThis.SpreadsheetApp={openById:id=>({getSheetByName:n=>originalSheets.find(x=>x.getName()===n)})};`);
 assert.throws(()=>ev('migrateBarStaffing()'),/backup failed/);assert.equal(ev('writes.length'),0);
 ev('failCopy=false');assert.equal(ev('migrateBarStaffing().backupId'),'backup');assert.equal(ev('copied'),true);assert.equal(ev("writes.join(',')"),'TureBar,headers');
 assert.equal(ev('migrateBarStaffing().alreadyInstalled'),true);assert.equal(ev('writes.length'),2);
});

test('coordinator may request but not force confirmation or modify existing rows',()=>{ev("barReady_=()=>true;fixtureBar=[];team_=()=>[{name:'Mara',email:'mara@example.test'},{name:'Matei Jr.',email:'matei@example.test'},{name:'Darius',email:'darius@example.test'}];USER_={name:'Mara',email:'mara@example.test'};var request={kind:'support',dateFrom:'2026-12-10',dateTo:'2026-12-10',start:'16:00',end:'20:00',cover:'Darius'}");assert.ok(ev("barSave_({row:{...request,confirmed:true}}).error"));assert.equal(ev("barSave_({row:request}).ok"),true);assert.equal(ev("fixtureBar[0].status"),"pending");assert.equal(ev("barSnapshot_().rows[0].requestedBy"),"Mara");assert.ok(ev("barSave_({row:{...request,id:fixtureBar[0].id,revision:fixtureBar[0].revision}}).error"));ev("USER_={name:'Darius',email:'darius@example.test'}");assert.equal(ev("actionAllowed_(USER_,'bar_save')"),false);assert.equal(ev("barChange_({id:fixtureBar[0].id,revision:fixtureBar[0].revision,status:'accepted'},false).ok"),true);});

test('new permanent Silviu accepts absence and ignores prior imported support',()=>{ev("fixtureBar=[{id:'BAR-261221-GCE2',kind:'support',status:'accepted',dateFrom:'2027-01-04',dateTo:'2027-01-04',start:'10:00',end:'22:00',cover:'Silviu'}];USER_={name:'Mihai',manager:true};team_=()=>[{name:'Silviu',role:'Operațional'},{name:'Mihai',role:'Manager'}]");assert.equal(ev('barSnapshot_().rows.length'),0);assert.equal(ev("barSave_({row:{kind:'absence',dateFrom:'2027-01-04',dateTo:'2027-01-04',start:'10:00',end:'22:00',owner:'Silviu',cover:'Mihai',confirmed:true}}).ok"),true);assert.equal(ev('fixtureBar.length'),2);assert.equal(ev("barSnapshot_().rows[0].owner"),'Silviu');});
