const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**',r=>r.abort());
 await page.route('**/config.js',r=>r.fulfill({contentType:'application/javascript',body:"window.OPERATIONS_CONFIG=Object.freeze({demo:true, CLIENT_ID:'', SERVICE_URL:''});"}));
 await page.goto('http://127.0.0.1:8765');await page.locator('#view h1').waitFor();
 assert.equal(await page.locator('[data-view=newbusiness]').isVisible(),false);
 await page.evaluate(()=>{
  S.data.user.email='mihai@example.test';
  S.data.newBusiness={ready:true,members:[{name:'Mihai',email:'mihai@example.test'},{name:'Mara',email:'mara@example.test'}],organizations:[{id:'org1',name:'Producător test',owner:'mihai@example.test',ownerName:'Mihai',revision:'r1',email:'contact@example.test'}],opportunities:[{id:'opp1',orgId:'org1',title:'Spectacol test <script>',stage:'Identificat',priority:'Ridicată',due:'2026-12-05',next:'Sună organizatorul',revision:'r2'}],help:[],history:[]};
  const real=api;
  window.nbRequests=[];
  api=async(action,req)=>{if(action!=='new_business')return real(action,req);window.nbRequests.push(req);const d=structuredClone(S.data.newBusiness);if(req.mode==='help')d.help.push({id:'help1',orgId:req.orgId,oppId:req.oppId,requesterName:'Mihai',targets:req.targets,createdAt:'2026-12-02',message:req.message,responses:[],closed:false,revision:'r3'});return {ok:true,newBusiness:d};};
  render();
 });
 const before=await page.evaluate(()=>JSON.stringify([S.data.events,S.data.tasks,S.data.financialLedger]));
 await page.locator('[data-view=newbusiness]').click();
 assert.equal(await page.locator('.nb-lane').count(),8);
 await page.locator('[data-nb=opp][data-nbid=opp1]').click();
 assert.match(await page.locator('#sheet h2').innerText(),/Spectacol test <script>/);
 await page.locator('#sheet [data-nb=help]').click();
 await page.locator('#nbForm input[name=targets]').check();
 await page.locator('#nbForm textarea[name=message]').fill('Introducere la organizator');
 await page.locator('#nbForm button[type=submit]').click();
 await page.locator('#sheet .nb-response').count();
 await page.locator('#sheet').getByText('Introducere la organizator',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.nbRequests[0].targets[0]),'mara@example.test');
 await page.locator('#nbClose').click();
 await page.getByRole('button',{name:'Performanță',exact:true}).click();
 await page.getByText('Activitate săptămânală și rezultate lunare').waitFor();
 assert.equal(await page.evaluate(()=>JSON.stringify([S.data.events,S.data.tasks,S.data.financialLedger])),before);
 await page.getByRole('button',{name:'Oportunități',exact:true}).click();
 await page.screenshot({path:'/tmp/republica-new-business.png',fullPage:true});
 await page.setViewportSize({width:393,height:844});await page.screenshot({path:'/tmp/republica-new-business-mobile.png',fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 console.log('New Business UI: access gate, pipeline, escaped data, help request, performance, mobile, unchanged Calendar passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
