const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**',r=>r.abort());
 await page.route('**/config.js',r=>r.fulfill({contentType:'application/javascript',body:"window.OPERATIONS_CONFIG=Object.freeze({demo:true, CLIENT_ID:'', SERVICE_URL:''});"}));
 await page.goto('http://127.0.0.1:8765');await page.locator('h1').filter({hasText:'Panou de comandă'}).waitFor();
 await page.evaluate(()=>{
  S.data.documentReady=true;S.data.documentCompleteness=[{eventId:'DE4',required:true,missingContract:false,missingInvoice:true,invoiceDue:'2027-04-17',invoiceOverdue:false}];
  S.data.events.find(x=>x.id==='DE4').client='Chiriaș test';
  S.data.documents=[{id:'D1',eventId:'DE4',tip:'Contract',titlu:'Contract 378.pdf',documentKey:'contract',modificatLa:'2026-12-01'},{id:'D2',eventId:'DE4',tip:'Anexă',numar:'2',titlu:'Anexa 2.pdf',documentKey:'Anexă:2',modificatLa:'2026-12-02'},{id:'D3',eventId:'DE4',tip:'Anexă',numar:'2',titlu:'Anexa 2 nouă.pdf',documentKey:'Anexă:2',modificatLa:'2026-12-03'}];
  render();
 });
 await page.getByRole('button',{name:'Lună',exact:true}).click();
 await page.locator('.pill[data-id="DE4"] .doc-calendar-pending').waitFor();
 assert(await page.locator('.legend').getByText('Documente restante',{exact:true}).isVisible());
 await page.evaluate(()=>{S.data.documentCompleteness[0].invoiceOverdue=true;renderMonth();});
 assert.equal(await page.locator('.pill[data-id="DE4"] .doc-calendar-risk:not(.doc-calendar-pending)').count(),1);
 await page.evaluate(()=>{S.data.documentCompleteness[0].invoiceOverdue=false;openDetail('DE4');});
 await page.locator('.section-tabs [data-section="Documente"]').click();
 const panel=page.locator('.multi-document-panel');
 assert.match(await panel.innerText(),/2 PDF/);
 assert.match(await panel.innerText(),/Contract 378.pdf/);
 assert.match(await panel.innerText(),/Anexa 2 nouă.pdf/);
 assert.equal(await panel.locator('.doc-history').count(),1);
 await panel.locator('.doc-history summary').click();assert(await panel.getByText('Anexa 2.pdf',{exact:true}).isVisible());
 await panel.locator('[data-document-version="D3"]').click();assert.equal(await page.locator('#docUploadType').inputValue(),'Anexă');assert.equal(await page.locator('#docUploadNumber').inputValue(),'2');assert(await page.locator('#docUploadNumber').isDisabled());
 await page.locator('#docUploadBack').click();await page.locator('#uploadContract').click();await page.locator('#docUploadType').selectOption('Factură');
 assert(await page.locator('#docIssue').isVisible());assert(await page.locator('#docDue').isVisible());assert(await page.locator('#docAmount').isVisible());
 await page.locator('#docUploadBack').click();await page.locator('#noContractCheck').check();assert(await page.locator('#noContractReason').isVisible());
 await page.evaluate(()=>{S.data.user.readonly=true;openDetail('DE4');});await page.locator('.section-tabs [data-section="Documente"]').click();
 assert.equal(await page.locator('#uploadContract').count(),0);
 assert.equal(await page.locator('[data-document-version]').count(),0);
 assert(await page.locator('[data-document-download="D1"]').isVisible());
 await page.setViewportSize({width:393,height:844});assert(await page.locator('[data-document-download="D1"]').isVisible());
 assert.deepEqual(errors,[]);
 console.log('PASS documents UI desktop/mobile: groups, history, version controls, invoice metadata, exception and read-only');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
