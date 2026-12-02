const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:1000}}); const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR:',e.message);});
 await page.route('https://**',r=>r.abort());
 await page.route('**/config.js',r=>r.fulfill({contentType:'application/javascript',body:"window.OPERATIONS_CONFIG=Object.freeze({demo:true, CLIENT_ID:'', SERVICE_URL:''});"}));
 await page.goto('http://127.0.0.1:8765');await page.locator('h1').filter({hasText:'Panou de comandă'}).waitFor();
 console.log('dashboard',await page.locator('.ops-card').count());await page.screenshot({path:'/tmp/republica-dashboard.png',fullPage:true});

 // The same space and status must display different backgrounds for films and concerts.
 await page.evaluate(()=>{S.data.events.push({...S.data.events.find(e=>e.id==='DE3'),id:'VIS_FILM',titlu:'Film vizual',tip:'Proiecție film',start:'11:00',sfarsit:'12:30',montaj:'',acces:'',module:'cinema'});render();});
 const filmColor='rgb(222, 237, 242)';
 const bg=locator=>locator.evaluate(el=>getComputedStyle(el).backgroundColor);
 const verifyPair=async(selector)=>{
   const film=page.locator(selector+'[data-id="VIS_FILM"]'),concert=page.locator(selector+'[data-id="DE3"]');
   assert.equal(await bg(film),filmColor);assert.notEqual(await bg(concert),filmColor);
   assert((await film.getAttribute('class')).includes('film-event'));
   assert(!(await concert.getAttribute('class')).includes('film-event'));
 };
 await verifyPair('.ops-card');
 await page.locator('[data-view="agenda"]').click();await verifyPair('.ops-card');
 await page.locator('[data-view="sapt"]').click();await verifyPair('.wb');
 await page.getByText('Planificare orară',{exact:true}).click();
 await page.locator('[data-tlday="2026-12-04"]').click();
 assert.equal(await bg(page.locator('.timeline-bar[data-event="VIS_FILM"]')),filmColor);
 assert.notEqual(await bg(page.locator('.timeline-bar[data-event="DE3"]')),filmColor);
 await page.locator('#wGrid').click();
 await page.setViewportSize({width:393,height:844});await page.evaluate(()=>render());await verifyPair('.ops-card');
 await page.screenshot({path:'/tmp/republica-film-week-mobile.png',fullPage:true});
 await page.locator('[data-view="luna"]').click();
 assert.equal(await page.locator('.cell[data-day="2026-12-04"] .dots i.film-event').count(),1);
 assert.equal(await page.locator('.cell[data-day="2026-12-04"] .dots i:not(.film-event)').count(),1);
 await page.locator('.cell[data-day="2026-12-04"]').click();await verifyPair('.ops-card');
 await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>render());await verifyPair('.pill');
 await page.locator('[data-view="cinema"]').click();
 assert.equal(await bg(page.locator('.cinema-row').filter({hasText:'Film vizual'})),filmColor);
 await page.evaluate(()=>{S.data.events=S.data.events.filter(e=>e.id!=='VIS_FILM');S.selDay=null;render();});
 for(const view of ['agenda','sapt','luna','cinema','sarcini','productii','resurse','publicare','management']){
  await page.locator('button[data-view="'+view+'"]').click(); console.log('view',view,await page.locator('#view').innerText().then(s=>s.slice(0,100)));
 }
 await page.locator('[data-view="ai"]').click();
 await page.setViewportSize({width:393,height:620});await page.evaluate(()=>window.scrollTo(0,0));
 assert(await page.locator('#aiQuestion').isVisible());assert(await page.locator('#aiRun').isVisible());assert(await page.evaluate(()=>{const r=document.querySelector('#aiQuestion').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'AI composer must be visible without scrolling or starting a conversation');
 assert(await page.locator('#fab').isHidden());assert.equal(await page.locator('#aiNew').count(),0);
 assert(!(await page.locator('[data-ai-prompt]').first().isVisible()));await page.locator('.ai-suggestions summary').click();await page.locator('[data-ai-prompt]').first().click();assert.match(await page.locator('#aiQuestion').inputValue(),/astăzi/);assert.equal(await page.locator('.ai-message.user').count(),0);
 await page.setViewportSize({width:1440,height:1000});assert(await page.locator('#btnNew').isHidden());
 await page.locator('#aiUsage').click();await page.locator('#aiBudget').waitFor();
 await page.locator('#aiBudget').fill('7');await page.locator('#aiBudgetSave').click();await page.waitForFunction(()=>document.querySelector('#aiBudget')?.value==='7');
 assert(!/OpenAI/i.test(await page.locator('#view').innerText()));assert.equal(await page.locator('#aiConsent').count(),0);assert.equal(await page.locator('#aiMode').count(),0);assert.equal(await page.locator('.tabs .tab').last().getAttribute('data-view'),'ai');
 await page.locator('#aiQuestion').fill('Ce am de rezolvat astăzi?');await page.locator('#aiRun').click();await page.locator('.ai-answer').first().waitFor();assert.match(await page.locator('.ai-answer').first().innerText(),/fără cerere API/);
 await page.locator('#aiQuestion').fill('Propune sarcini pentru acest eveniment');await page.locator('#aiQuestion').press('Enter');await page.locator('[data-ai-proposal]').click();assert.equal(await page.locator('#ntTitle').inputValue(),'Verifică alimentarea echipamentului');await page.locator('#ntCancel').click();assert.equal(await page.locator('.ai-message.user').count(),2);
 await page.setViewportSize({width:360,height:800});assert(await page.locator('#aiNew').isVisible());assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile AI horizontal overflow');await page.screenshot({path:'/tmp/republica-ai-mobile.png',fullPage:true});
 await page.locator('[data-view="acasa"]').click();await page.locator('#aiQuick').waitFor({state:'visible'});assert(await page.locator('#fab').isVisible());await page.locator('#aiQuick').click();assert.equal(await page.locator('.ai-message.user').count(),2);
 await page.setViewportSize({width:820,height:1100});await page.locator('[data-view="acasa"]').click();await page.locator('#aiQuick').waitFor({state:'visible'});await page.locator('#aiQuick').click();await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:'/tmp/republica-ai.png',fullPage:true});
 await page.locator('#aiNew').click();assert.equal(await page.locator('.ai-message.user').count(),0);assert.equal(await page.locator('#aiNew').count(),0);assert(await page.locator('#aiQuestion').isVisible());
 await page.evaluate(()=>{S.data.user={name:'Alt manager',role:'Manager',manager:true,finance:true};render();});assert.equal(await page.locator('#aiUsage').count(),0);assert.equal(await page.locator('.ai-usage').count(),0);assert.equal(await page.locator('#aiQuestion').count(),1);
 await page.evaluate(()=>{S.data.user={name:'Liviu',role:'Proiecție',taskOnly:true,finance:false};render();});assert.equal(await page.locator('#aiBudget').count(),0);assert.equal(await page.locator('.ai-message.user').count(),0);assert.equal(await page.locator('[data-ai-prompt]').filter({hasText:'Propune sarcini'}).count(),0);
 await page.evaluate(()=>{S.data.user=demoData.user;render();});
 await page.locator('[data-view="financiar"]').click();
 await page.locator('[data-fin-event="DE1"]').click();
 await page.locator('#uploadContract').click();await page.setViewportSize({width:360,height:800});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile upload horizontal overflow');await page.locator('#contractFile').setInputFiles({name:'Contract-test.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n%%EOF')});await page.locator('#contractSave').click();
 await page.locator('[data-contract-download]').waitFor();await page.screenshot({path:'/tmp/republica-contracts.png',fullPage:true});await page.setViewportSize({width:1440,height:1000});assert.equal(await page.locator('[data-contract-download]').count(),1);
 const contractDownload=page.waitForEvent('download');await page.locator('[data-contract-download]').click();assert.equal((await contractDownload).suggestedFilename(),'Contract-test.pdf');
 assert.match(await page.locator('[data-contract-ai]').getAttribute('class'),/\bpri\b/);await page.locator('[data-contract-ai]').click();assert(!/OpenAI|costuri API/i.test(await page.locator('#sheet').innerText()));await page.locator('#contractAnalyze').click();try{await page.locator('#contractApply').waitFor({timeout:5000});}catch(err){console.error('AI review state:',await page.locator('#sheet').innerText(), 'toast:',await page.locator('#toast').innerText());throw err;}
 assert.match(await page.locator('.contract-automatic summary').first().innerText(),/Automatizare operațională/);assert(await page.evaluate(()=>S.data.tasks.some(t=>t.eventId==='DE1'&&t.responsabil==='Mara'&&t.sarcina.includes('Promovare'))));assert.equal(await page.locator('[data-contract-select]:checked').count(),2);await page.locator('.section-tabs button[data-section="Financiar"]').click();assert.match(await page.locator('#sheet').innerText(),/Termen de plată/);assert.equal(await page.locator('[data-contract-select]').count(),5);
 await page.locator('#reviewFin [data-contract-select]').last().check();if(await page.locator('#contractSeparate').count())await page.locator('#contractSeparate').check();await page.locator('#contractApply').click();await page.locator('[data-contract-download]').waitFor();assert.equal(await page.evaluate(()=>S.data.events.find(e=>e.id==='DE1').paymentTerms),'15 zile lucrătoare de la factură');assert.equal(await page.evaluate(()=>S.data.events.find(e=>e.id==='DE1').rentalStart),'17:00');
 assert.equal(await page.evaluate(()=>S.data.events.find(x=>x.id==='DE1').valoare),10000);
 await page.locator('#dClose').click();await page.locator('[data-fin-event="DE1"]').click();

 await page.locator('#newReceipt').click();await page.locator('#finEntryAmount').fill('4000');await page.locator('#finEntryRef').fill('Factura test / extras');await page.locator('#finEntrySave').click();await page.locator('#newReceipt').waitFor();
 assert(await page.evaluate(()=>financeTotals(S.data.events.find(e=>e.id==='DE1'),S.data.financialLedger).due===0));
 await page.locator('#finClose').click();
 await page.evaluate(()=>{S.data.user={name:'Vicky',role:'Comercial',finance:true,financeWrite:true,readonly:true};demoData.user=S.data.user;render();});
 assert(await page.locator('#btnNew').isHidden());await page.locator('[data-fin-event="DE1"]').click();await page.locator('#newReceipt').click();await page.locator('#finEntryAmount').fill('6000');await page.locator('#finEntryRef').fill('Încasare sold');await page.locator('#finEntrySave').click();await page.locator('#newReceipt').waitFor();
 assert(await page.evaluate(()=>financeTotals(S.data.events.find(e=>e.id==='DE1'),S.data.financialLedger).due===200000));
 await page.locator('#finClose').click();await page.evaluate(()=>{S.data.user={name:'Mihai',role:'Manager',finance:true,financeWrite:true,manager:true,publish:true,readonly:false};demoData.user=S.data.user;render();});await page.screenshot({path:'/tmp/republica-finance.png',fullPage:true});
 await page.setViewportSize({width:360,height:800});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile finance horizontal overflow');await page.setViewportSize({width:1440,height:1000});
 await page.evaluate(()=>{S.data.user={name:'Ioana',role:'Comercial',finance:true,manager:false,readonly:false};render();});await page.locator('[data-fin-event="DE1"]').click();assert.equal(await page.locator('#newReceipt').count(),0);await page.locator('#finClose').click();
 await page.evaluate(()=>{S.data.user={name:'Mihai',role:'Manager',finance:true,manager:true,financeWrite:true,publish:true,readonly:false};render();});
 // Dependency editor: no completion checkboxes, preserve a parent draft across a real dependency update.
 await page.evaluate(()=>{
  const base={eventId:'DE3',responsabil:'Mihai',modul:'comunicare',termen:'2026-12-03',prioritate:'Ridicată',modificatLa:'1'};
  const rows=[
   {...base,id:'DEP10',sarcina:'Rezervă 10 locuri conform contractului',stare:'De făcut'},
   {...base,id:'DEPDONE',sarcina:'Confirmare oră',stare:'Gata'},
   {...base,id:'DEPPARENT',sarcina:'Eveniment publicat pe site',stare:'De făcut',dependsOn:'DEP10,DEPDONE'},
   {...base,id:'DEPOLD',sarcina:'Sarcină finalizată anterior',stare:'Gata',dependsOn:'DEP10'},
   {...base,id:'DEPREMOTE',responsabil:'Ioana',sarcina:'Acces public confirmat de Ioana',stare:'De făcut'},
   {...base,id:'DEPSYNC',sarcina:'Sarcină dependentă de un coleg',stare:'De făcut',dependsOn:'DEPREMOTE'},
   {...base,id:'DEPMISSING',sarcina:'Sarcină cu referință lipsă',stare:'De făcut',dependsOn:'missing:B1'}
  ];
  demoData.user=structuredClone(S.data.user);S.data.tasks.push(...structuredClone(rows));demoData.tasks.push(...structuredClone(rows));openTask('DEPOLD',()=>{});
 });
 assert.equal(await page.locator('#tkDependencyCount').innerText(),'0 din 1 rezolvate');
 assert.match(await page.locator('#tkDependencyWarning').innerText(),/Starea înregistrată este «Gata»/);
 await page.locator('#tkNote').fill('Notă fără schimbarea stării');await page.locator('#tkSave').click();await page.locator('#ov').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>demoData.tasks.find(t=>t.id==='DEPOLD').stare),'Gata');
 assert.equal(await page.evaluate(()=>demoData.tasks.find(t=>t.id==='DEPOLD').note),'Notă fără schimbarea stării');
 await page.evaluate(()=>openTask('DEPPARENT',()=>{}));
 assert.equal(await page.locator('#tkDependencyCount').innerText(),'1 din 2 rezolvate');
 assert.equal(await page.locator('#tkDependencyRows input').count(),0);
 assert(await page.locator('#tkDependencySettings input').first().isHidden());
 assert.match(await page.locator('.task-dependency-row.resolved').innerText(),/Gata/);
 assert.match(await page.locator('.task-dependency-row.pending').innerText(),/De făcut/);
 await page.locator('#tkState').selectOption('Gata');assert(await page.locator('#tkSave').isDisabled());
 await page.locator('#tkNote').fill('Păstrează această notă');
 await page.setViewportSize({width:360,height:800});
 assert(await page.locator('#sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'dependency editor must fit mobile');
 await page.screenshot({path:'/tmp/republica-task-dependencies.png',fullPage:true});
 await page.locator('[data-dependency-open="DEP10"]').click();
 await page.locator('#tkState').selectOption('Gata');await page.locator('#tkSave').click();
 await page.locator('#tkDependencyCount').filter({hasText:'2 din 2 rezolvate'}).waitFor();
 assert.equal(await page.locator('#tkNote').inputValue(),'Păstrează această notă');
 assert.equal(await page.locator('#tkState').inputValue(),'Gata');
 assert(await page.locator('#tkSave').isEnabled());
 await page.locator('#tkSave').click();await page.locator('#ov').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>demoData.tasks.find(t=>t.id==='DEPPARENT').stare),'Gata');
 assert.equal(await page.evaluate(()=>demoData.tasks.find(t=>t.id==='DEPPARENT').dependsOn),'DEP10,DEPDONE');
 await page.evaluate(()=>openTask('DEPSYNC',()=>{}));
 await page.locator('#tkState').selectOption('Gata');assert(await page.locator('#tkSave').isDisabled());
 await page.locator('#tkNote').fill('Notă pe care o scriu eu');
 // Simulate the colleague completing her own to-do in a separate session.
 await page.evaluate(async()=>{const before=demoData.user;demoData.user={name:'Ioana',readonly:false};const r=await demoApi('task',{id:'DEPREMOTE',patch:{stare:'Gata',expectedModified:'1'}});demoData.user=before;if(!r.ok)throw Error(r.error);});
 await page.locator('#tkRefreshDeps').click();await page.locator('#tkDependencyCount').filter({hasText:'1 din 1 rezolvate'}).waitFor();
 assert(await page.locator('#tkSave').isEnabled());assert.equal(await page.locator('#tkNote').inputValue(),'Notă pe care o scriu eu');
 await page.locator('#tkClose').click();
 await page.evaluate(()=>openTask('DEPMISSING',()=>{}));
 assert.match(await page.locator('#tkDependencyRows').innerText(),/Șablon lipsă: B1/);
 await page.locator('#tkState').selectOption('Gata');assert(await page.locator('#tkSave').isDisabled());
 await page.locator('#tkState').selectOption('De făcut');assert(await page.locator('#tkSave').isEnabled());
 await page.locator('#tkClose').click();
 await page.evaluate(()=>{const original=S.data.user;S.data.user={name:'Ioana',readonly:false};openTask('DEPPARENT',()=>{S.data.user=original;});});
 assert.equal(await page.locator('#tkDependencySettings').count(),0);
 assert.equal(await page.locator('#tkSave').count(),0);
 await page.locator('[data-dependency-open="DEP10"]').click();assert.equal(await page.locator('#tkSave').count(),0);
 await page.locator('#tkClose').click();await page.locator('#tkClose').click();
 await page.setViewportSize({width:1440,height:1000});
 await page.evaluate(()=>{S.data.tasks=S.data.tasks.filter(t=>!t.id.startsWith('DEP'));demoData.tasks=demoData.tasks.filter(t=>!t.id.startsWith('DEP'));});
 // Task workspace: same scope across compact list, group and Kanban; real deadline and state filters.
 await page.evaluate(()=>{const add=(id,eventId,stare,termen,priority='Normală')=>({id:'TV'+id,eventId,stare,termen,prioritate:priority,modul:'bar',sarcina:'Verificare vizuală '+id,responsabil:'Responsabil test',modificatLa:'1'});S.data.tasks.push(add(1,'DE3','De făcut','2026-12-01','Critică'),add(2,'DE7','De făcut','2026-12-02','Ridicată'),add(3,'','De făcut','2026-12-08'),add(4,'','De făcut','2026-12-09'),add(5,'DE3','Gata','2026-12-02'),add(6,'DE3','Anulată','2026-12-02'),add(7,'UNAVAILABLE','Anulată','2026-12-02'),add(8,'','De făcut',''));});
 await page.locator('[data-view="sarcini"]').click();assert.equal(await page.locator('#taskList').getAttribute('aria-pressed'),'true');
 await page.locator('#scopeTeam').click();await page.locator('[data-task-member="Responsabil test"]').click();
 assert.equal(await page.locator('#taskOwner').inputValue(),'Responsabil test');assert.equal(await page.locator('.task-compact').count(),6);
 assert.deepEqual(await page.locator('.task-kpi strong').allTextContents(),['5','1','1','2','0','1']);
 await page.locator('#taskPeriod').selectOption('7');assert.equal(await page.locator('.task-compact').count(),3);
 await page.locator('#taskPeriod').selectOption('30');assert.equal(await page.locator('.task-compact').count(),4);
 await page.locator('#taskPeriod').selectOption('today');assert.equal(await page.locator('.task-compact').count(),2);
 await page.locator('#taskPeriod').selectOption('undated');assert.equal(await page.locator('.task-compact').count(),1);
 await page.locator('#taskPeriod').selectOption('all');await page.locator('#taskKind').selectOption('film');
 assert.equal(await page.locator('.task-compact').count(),1);assert.equal(await bg(page.locator('.task-compact')),filmColor);
 await page.locator('#taskKind').selectOption('general');assert.equal(await page.locator('.task-compact').count(),3);
 await page.locator('#taskKind').selectOption('event');assert.equal(await page.locator('.task-compact').count(),2);
 await page.locator('#taskKind').selectOption('all');await page.locator('#taskFilter').selectOption('urgent');assert.equal(await page.locator('.task-compact').count(),2);
 await page.locator('#taskFilter').selectOption('late');assert.equal(await page.locator('.task-compact').count(),1);
 await page.locator('#taskFilter').selectOption('done');assert.equal(await page.locator('.task-compact').count(),1);
 await page.locator('#taskFilter').selectOption('all');assert.equal(await page.locator('.task-compact').count(),8);
 await page.locator('#taskKind').selectOption('unavailable');assert.equal(await page.locator('.task-compact').count(),1);
 await page.locator('#taskFilter').selectOption('active');assert.equal(await page.locator('#taskKind').inputValue(),'all');
 await page.locator('#taskGroup').selectOption('module');assert.equal(await page.locator('.task-group').count(),1);
 await page.locator('#taskCollapse').click();assert.equal(await page.locator('.task-group[open]').count(),0);
 await page.locator('#taskExpand').click();assert.equal(await page.locator('.task-group[open]').count(),1);
 await page.locator('#taskGroup').selectOption('owner');assert.equal(await page.locator('.task-group').count(),1);
 await page.locator('#taskGroup').selectOption('none');assert.equal(await page.locator('.task-group').count(),0);
 await page.locator('#taskQuery').fill('Verificare vizuală 2');await page.locator('#taskQuery').press('Enter');assert.equal(await page.locator('.task-compact').count(),1);
 await page.locator('#taskBoard').click();assert.equal(await page.locator('.kanban .ops-task').count(),1);
 await page.locator('#taskList').click();await page.locator('#taskQuery').fill('');await page.locator('#taskQuery').press('Enter');
 await page.screenshot({path:'/tmp/republica-task-workspace-desktop.png',fullPage:true});
 await page.setViewportSize({width:360,height:800});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile tasks horizontal overflow');
 await page.screenshot({path:'/tmp/republica-task-workspace-mobile.png',fullPage:true});
 await page.locator('[data-task-edit="TV2"]').click();await page.locator('#tkClose').click();assert.equal(await page.locator('#taskOwner').inputValue(),'Responsabil test');
 await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>{S.data.tasks=S.data.tasks.filter(t=>!/^TV[1-8]$/.test(t.id));render();});await page.locator('#taskReset').click();
 await page.locator('[data-view="sarcini"]').click();await page.locator('#scopeTeam').click();await page.locator('.ops-task').first().click();await page.locator('#tkClose').click();
 await page.locator('#newTask').click();await page.locator('#ntTitle').fill('Test task independent');await page.locator('#ntSave').click();await page.locator('#ov').waitFor({state:'hidden'});assert(await page.evaluate(()=>S.data.tasks.some(t=>t.sarcina==='Test task independent')));
 await page.locator('[data-view="acasa"]').click();await page.locator('.ops-card').first().click();await page.locator('#sheet .section-tabs').waitFor();
 console.log('tabs',await page.locator('#sheet .section-tabs').innerText());
 for(const t of ['Sarcini','Tehnic','Documente','Resurse','Comunicare','Activitate'])await page.locator('#sheet .section-tabs button').filter({hasText:t}).click();
 await page.locator('#dEdit').click();await page.locator('#sheet .section-tabs').waitFor();console.log('edit tabs',await page.locator('#sheet .section-tabs').innerText());await page.locator('#sheet .section-tabs button').filter({hasText:'Tehnic'}).click();assert(await page.locator('#configurareBox').isHidden());await page.locator('#sheet .section-tabs button').filter({hasText:'Rezervare'}).click();await page.locator('#f_spatiu').selectOption('Republica Culture Hub');await page.locator('#sheet .section-tabs button').filter({hasText:'Tehnic'}).click();assert(await page.locator('#configurareBox').isVisible());await page.locator('#fCancel').click();await page.locator('#dClose').click();
 await page.locator('#btnNew').click();await page.locator('#qTitle').fill('Test concert');await page.locator('#qType').selectOption('Concert');await page.locator('#qDate').fill('2026-12-24');await page.locator('#qSpace').selectOption('Sala mare');await page.locator('#qCreate').click();await page.locator('#dClose').waitFor();assert(await page.evaluate(()=>S.data.events.some(e=>e.titlu==='Test concert')));await page.locator('#dClose').click();
 await page.locator('[data-view="cinema"]').click(); await page.evaluate(()=>{S.data.templates.find(t=>t.cod==='CIN02').responsabil='Operator test';});await page.locator('#newFilm').click();assert.match(await page.locator('.suggested').innerText(),/Operator test/);await page.locator('#filmTitle').fill('Test film');await page.locator('#filmDate').fill('2026-12-24');await page.locator('#filmStart').fill('21:00');await page.locator('#filmEnd').fill('23:00');await page.locator('#filmSave').click();await page.locator('.cinema-title').filter({hasText:'Test film'}).waitFor();assert(await page.evaluate(()=>S.data.tasks.filter(t=>t.eventId===S.data.events.find(e=>e.titlu==='Test film').id).length===5));
 await page.screenshot({path:'/tmp/republica-cinema.png',fullPage:true});
 await page.setViewportSize({width:360,height:800});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile Cinema horizontal overflow');await page.setViewportSize({width:1440,height:1000});
 await page.locator('[data-view="sapt"]').click();await page.getByText('Planificare orară',{exact:true}).click();await page.locator('[data-tlday="2026-12-03"]').click();assert(await page.locator('.timeline-bar').count()>0);
 await page.setViewportSize({width:390,height:844});await page.locator('[data-view="acasa"]').click();await page.screenshot({path:'/tmp/republica-mobile.png',fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile horizontal overflow');
 await page.evaluate(()=>{S.data.user={name:'Liviu',role:'Proiecție',taskOnly:true,finance:false,publish:false,manager:false,readonly:false};S.view='cinema';render();});
 assert(await page.locator('#btnNew').isHidden());assert(await page.locator('[data-view="financiar"]').isHidden());assert(await page.locator('[data-view="management"]').isHidden());assert(await page.locator('#newFilm').count()===0);
 await page.locator('.cinema-title').filter({hasText:'Test film'}).click();assert(await page.locator('#dEdit').isHidden());assert(await page.locator('#dDup').isHidden());await page.locator('#dClose').click();
 await page.locator('[data-view="sarcini"]').click();assert(await page.locator('#newTask').count()===0);await page.locator('#scopeMine').click();await page.locator('.ops-task').first().click();assert(await page.locator('#tkSave').isVisible());await page.locator('#tkClose').click();
 await page.setViewportSize({width:1440,height:1000});
 await page.evaluate(()=>{S.data.user={name:'Mara',role:'Comunicare',taskOnly:false,finance:false,publish:true,manager:false,readonly:false};demoData.user=S.data.user;S.view='acasa';render();});
 await page.locator('[data-view="downloads"]').click();await page.locator('.download-row.mine').waitFor();assert.match(await page.locator('.download-row.mine').innerText(),/Mara/);
 await page.setViewportSize({width:360,height:800});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile Downloads horizontal overflow');
 const downloadPromise=page.waitForEvent('download');await page.locator('.download-row.mine button').click();const downloaded=await downloadPromise;assert.equal(downloaded.suggestedFilename(),'Oferta demonstrativa.pdf');await page.screenshot({path:'/tmp/republica-downloads.png',fullPage:true});
 await page.setViewportSize({width:1440,height:1000});await page.locator('[data-view="acasa"]').click();
 await page.locator('#btnNew').click();assert(await page.locator('#qAttribution').isVisible());await page.locator('#qFull').click();assert(await page.locator('#f_adusDe').count()===1);assert(await page.locator('.section-tabs button').filter({hasText:'Financiar'}).count()===0);await page.locator('#fCancel').click();await page.locator('.ops-card').first().click();assert.equal(await page.locator('#quickContract').count(),0);await page.locator('#dClose').click();
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS');
})().catch(e=>{console.error(e);process.exit(1)});
