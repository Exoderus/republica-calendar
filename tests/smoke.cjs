const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:1000}}); const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR:',e.message);});
 await page.route('https://**',r=>r.abort());
 await page.route('**/config.js',r=>r.fulfill({contentType:'application/javascript',body:"window.OPERATIONS_CONFIG=Object.freeze({demo:true, CLIENT_ID:'', SERVICE_URL:''});"}));
 await page.goto('http://127.0.0.1:8765');await page.locator('h1').filter({hasText:'Panou de comandă'}).waitFor();
 console.log('dashboard',await page.locator('.ops-card').count());await page.screenshot({path:'/tmp/republica-dashboard.png',fullPage:true});
 for(const view of ['agenda','sapt','luna','cinema','sarcini','productii','resurse','publicare','management']){
  await page.locator('button[data-view="'+view+'"]').click(); console.log('view',view,await page.locator('#view').innerText().then(s=>s.slice(0,100)));
 }
 await page.locator('[data-view="financiar"]').click();
 await page.locator('[data-fin-event="DE1"]').click();
 await page.locator('#uploadContract').click();await page.setViewportSize({width:360,height:800});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile upload horizontal overflow');await page.locator('#contractFile').setInputFiles({name:'Contract-test.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n%%EOF')});await page.locator('#contractSave').click();
 await page.locator('[data-contract-download]').waitFor();await page.screenshot({path:'/tmp/republica-contracts.png',fullPage:true});await page.setViewportSize({width:1440,height:1000});assert.equal(await page.locator('[data-contract-download]').count(),1);
 const contractDownload=page.waitForEvent('download');await page.locator('[data-contract-download]').click();assert.equal((await contractDownload).suggestedFilename(),'Contract-test.pdf');
 await page.locator('[data-contract-ai]').click();await page.locator('#contractAnalyze').click();try{await page.locator('#contractApply').waitFor({timeout:5000});}catch(err){console.error('AI review state:',await page.locator('#sheet').innerText(), 'toast:',await page.locator('#toast').innerText());throw err;}
 assert.equal(await page.locator('[data-contract-select]:checked').count(),0);
 await page.locator('[data-contract-select]').first().check();await page.locator('#contractApply').click();assert.equal(await page.locator('#f_valoare').inputValue(),'10200');
 assert.equal(await page.evaluate(()=>S.data.events.find(x=>x.id==='DE1').valoare),10000);
 await page.locator('#fCancel').click();await page.locator('#dClose').click();await page.locator('[data-fin-event="DE1"]').click();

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
