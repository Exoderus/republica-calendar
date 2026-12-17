/** Synthetic fixture. Does not read the user's Google data or send any network request. */
const DEMO_KEY='republica.operations.demo.v2';
function buildDemo(){
  const now='2026-12-02',spaces=[['Sala mare','#24483a'],['Republica Culture Hub','#a65735'],['Republica Café','#bd332a'],['Terasă','#6c8553'],['Toată locația','#958b7e']].map(([name,color])=>({name,color}));
  const types=['Concert','Stand-up','Proiecție film','Republica EDU','Închiriere sală','Eveniment Culture Hub','Rezervare terasă','Intern'];
  const modules=[['contract','Contract și bani'],['tehnic','Rider tehnic'],['comunicare','Comunicare și promovare'],['bilete','Bilete'],['personal','Personal și siguranță'],['bar','Bar deschis'],['concession','Concession'],['montaj','Montaj și demontaj'],['echipament','Echipamente închiriate'],['tehnician','Tehnician de la noi'],['dupa','După eveniment'],['drepturi','Drepturi și acorduri']].map(([cod,nume])=>({cod,nume,tipuri:types.filter(x=>['Concert','Stand-up','Proiecție film'].includes(x))}));
  const templates=[['C1','contract','Contract semnat','Ioana',12,true,'','producție'],['C2','contract','Avans încasat','Mihai',8,true,'C1','producție'],['T1','tehnic','Rider primit de la organizator','Bogdan',7,true,'','producție'],['T2','tehnic','Echipamente confirmate','Bogdan',4,true,'T1','producție'],['P1','comunicare','Afiș și descriere pregătite','Ioana',5,false,'','producție'],['P2','personal','Personal confirmat','Mihai',2,true,'','eveniment'],['B1','bilete','Verificare bilete','Ioana',1,false,'','eveniment'],['M1','montaj','Montaj pregătit','Bogdan',1,true,'T2','producție'],['S1','concession','Pregătire stoc și punct de servire','Echipa bar',1,false,'','eveniment'],['R1','dupa','Raport post-eveniment','Mihai',-2,false,'','eveniment']].map(([cod,modul,sarcina,responsabil,zile,critica,dependsOn,scope])=>({cod,modul,sarcina,responsabil,zile,critica,dependsOn,scope,prioritate:critica?'Critică':'Normală',anchor:'eveniment'}));
  modules.push({cod:'cinema',nume:'Proiecție, bar și concession',tipuri:['Proiecție film']});
  templates.push(...[['CIN01','Material de proiecție primit','Liviu',2,true,''],['CIN02','Imagine și sunet testate','Liviu',0,true,'CIN01'],['CIN03','Concession pregătit','Alina',1,true,''],['CIN04','Bar și concession: personal confirmat','Matei Jr',1,true,''],['CIN05','Proiecție executată','Liviu',0,false,'CIN02']].map(([cod,sarcina,responsabil,zile,critica,dependsOn])=>({cod,modul:'cinema',sarcina,responsabil,zile,critica,dependsOn,scope:'eveniment',prioritate:critica?'Critică':'Normală',anchor:'eveniment'})));
  const e=(id,titlu,data,start,sfarsit,spatiu,tip,status,more={})=>({id,titlu,data,start,sfarsit,spatiu,tip,status,responsabil:'Ioana',module:'contract,tehnic,comunicare,bilete,personal,concession,montaj,dupa',vizibil:'Public',aprobatPublicare:'',creatLa:'2026-11-12 07:00:00',modificatLa:'1',...more});
  const events=[e('DE1','Teo, Vio și Costel – Orizont Electric','2026-12-03','18:30','20:00','Sala mare','Stand-up','Confirmat',{productionId:'DP1',montaj:'15:00',proba:'17:00',probaResponsabil:'Bogdan',acces:'18:00',deschide:'Bogdan',participanti:450}),e('DE2','Teo, Vio și Costel – Orizont Electric, show 2','2026-12-03','21:00','22:30','Sala mare','Stand-up','Confirmat',{productionId:'DP1',acces:'20:30',demontaj:'23:30',inchide:'Bogdan',participanti:450}),e('DE3','Ansamblul Etnofolcloric Plăieșii','2026-12-04','19:00','21:00','Sala mare','Concert','Confirmat',{acces:'18:00',montaj:'15:00',participanti:400}),e('DE4','Casa Tâmplarului','2026-12-06','08:00','12:30','Sala mare','Închiriere sală','Confirmat',{vizibil:'Privat',module:'contract,personal'}),e('DE5','Balul Bobocilor FSEGA','2026-12-07','19:00','23:30','Sala mare','Concert','Confirmat'),e('DE6','Gospel – John Lakin & Friends','2026-12-09','19:00','21:00','Sala mare','Concert','Confirmat'),e('DE7','Seară de film și dialog','2026-12-11','18:00','20:30','Republica Culture Hub','Proiecție film','Opțiune',{optiunePana:'2026-12-05',module:'comunicare,personal,bar'}),e('DE8','Întâlnire de comunitate','2026-12-12','17:00','19:00','Republica Café','Eveniment Culture Hub','Opțiune',{optiunePana:'2026-12-04',module:'bar,comunicare'})];
  events[0].valoare=10000;events[0].avans=3000;events[0].adusDe='Ioana';events[1].valoare=5000;events[1].adusDe='Ioana';
  const d={version:2,aiReady:true,financeReady:true,commissionRates:true,invoiceDocsReady:true,invoices:[],signatureReady:true,contractSignatures:[],contractAiReady:true,financialLedger:[],archivedFinancialEvents:[],now,taskWritableOwners:['Mihai','Ioana'],user:{name:'Mihai',role:'Manager',aiCostAdmin:true,manager:true,finance:true,financeWrite:true,publish:true,readonly:false},lists:{spatii:spaces,tipuri:types,responsabili:['Mihai','Ioana','Bogdan','Echipa bar','Liviu','Alina','Matei Jr'],statusuri:['Opțiune','Confirmat','Anulat'],pragConcession:150,spatiuConcession:'Sala mare',pauza:30},modules,templates,events,tasks:[],rider:[],productions:[{id:'DP1',titlu:'Orizont Electric',responsabil:'Ioana',note:'Două reprezentații în aceeași zi',modificatLa:'1'}],resources:[{id:'DR1',nume:'Mixer digital',tip:'Echipament',cantitate:1,modificatLa:'1'},{id:'DR2',nume:'Microfoane wireless',tip:'Echipament',cantitate:4,modificatLa:'1'},{id:'DR3',nume:'Tehnician',tip:'Personal',cantitate:2,modificatLa:'1'}],reservations:[{id:'DB1',eventId:'DE1',resourceId:'DR1',start:'2026-12-03T15:00',end:'2026-12-03T23:30',cantitate:1,stare:'Rezervat',modificatLa:'1'}],documents:[],history:[]};
  events.forEach(e=>demoSync(d,e));d.tasks.filter(t=>['C1','P1'].includes(t.sablon)&&t.eventId==='DE1').forEach(t=>t.stare='Gata');d.tasks.push({id:'DTgeneral',sarcina:'Pregătirea ziarului-meniu pentru ianuarie',responsabil:'Mihai',stare:'În lucru',termen:'2026-12-05',prioritate:'Ridicată',modificatLa:'1'});return d;
}
function demoSync(d,e){
 const selected=splitIds(e.module);
 d.templates.forEach(tp=>{
   const shared=tp.scope==='producție'&&e.productionId,group=shared?d.events.filter(x=>x.productionId===e.productionId&&x.status!=='Anulat'&&splitIds(x.module).includes(tp.modul)).sort((a,b)=>(a.data+a.start).localeCompare(b.data+b.start)):[e],anchor=group[0]||e,want=shared?!!group.length:e.status!=='Anulat'&&selected.includes(tp.modul);
   let t=d.tasks.find(x=>x.sablon===tp.cod&&(shared?x.productionId===e.productionId:!x.productionId&&x.eventId===e.id));
   if(!want){if(t&&isOpenTask(t))t.stare='Anulată';return;}
   if(!t){t={id:'DT'+crypto.randomUUID().slice(0,8),eventId:anchor.id,productionId:shared?e.productionId:'',modul:tp.modul,sarcina:tp.sarcina,responsabil:tp.responsabil,stare:'De făcut',sablon:tp.cod,critica:tp.critica?'DA':'',prioritate:tp.prioritate,modificatLa:'1'};d.tasks.push(t);}
   if(t.stare==='Anulată')t.stare='De făcut';if(isOpenTask(t)&&t.termManual!=='DA')t.termen=addDaysIso(anchor.data,-tp.zile);
 });
 const group=d.tasks.filter(t=>t.eventId===e.id||(e.productionId&&t.productionId===e.productionId));
 group.forEach(t=>{const tp=d.templates.find(x=>x.cod===t.sablon);if(tp&&tp.dependsOn&&isOpenTask(t))t.dependsOn=splitIds(tp.dependsOn).map(c=>group.find(x=>x.sablon===c)?.id||'missing:'+c).join(',');});
}
let demoData;
const demoContractBytes=new Map(),demoInvoiceBytes=new Map();
function bootDemo(){
 try{demoData=JSON.parse(localStorage.getItem(DEMO_KEY))||buildDemo();}catch{demoData=buildDemo();}
 demoData.signatureReady=true;demoData.contractSignatures=demoData.contractSignatures||[];demoData.commissionRates=true;demoData.invoiceDocsReady=true;demoData.invoices=demoData.invoices||[];
 demoData.bar=demoData.bar||{ready:true,rows:[],available:['Veronica','Matei Jr','Mara','Darius','Mihai'],own:'Mihai'};
 S.data=structuredClone(demoData); S.month=new Date(2026,11,1); document.body.classList.add('demo');
 $('environmentBanner').innerHTML='<span>MEDIU DEMO · date fictive, izolate de Google Drive</span><button id="resetDemo">Resetează datele demo</button>'; $('resetDemo').onclick=()=>{if(confirm('Resetezi numai datele demonstrative?')){localStorage.removeItem(DEMO_KEY);location.reload();}};
 $('btnOut').style.display='none';render();openPending();
}
async function demoApi(action,args){
 const d=demoData,err=error=>({error}),now=new Date().toISOString(),id=p=>p+crypto.randomUUID().slice(0,8);
 const persist=()=>{try{localStorage.setItem(DEMO_KEY,JSON.stringify(d));}catch{}};
 const save=(arr,row,p)=>{const cur=arr.find(x=>x.id===row.id);if(cur&&String(cur.modificatLa||'')!==String(row.expectedModified||''))return err('Modificat între timp. Reîncarcă.');const v={...cur,...row,id:cur?.id||id(p),modificatLa:now};delete v.expectedModified;if(cur)Object.assign(cur,v);else arr.push(v);persist();return {ok:true,row:structuredClone(v)};};
 if(action==='bar_offer'){
  const bar=d.bar,rows=bar?.rows||[],own=bar?.own,r=rows.find(x=>x.id===args.id),mode=args.mode;
  if(d.user.readonly||(!['submit','withdraw'].includes(mode)&&!d.user.manager))return err('Acces refuzat.');
  if(mode==='submit'){
   if(!own||!bar.available.includes(own)||!args.date||args.date<d.now||args.date>'2027-12-31'||!args.start||!args.end||args.start<'08:00'||args.end>'22:00'||args.start>=args.end||barOwner(args.date)===own)return err('Zi sau interval invalid.');
   if(rows.some(x=>x.dateFrom<=args.date&&x.dateTo>=args.date&&x.start<args.end&&args.start<x.end&&!['cancelled','declined','rejected'].includes(x.status)&&(x.cover===own||x.kind==='closed')))return err('Interval suprapus.');
   rows.push({id:id('BAR-'),revision:id('R-'),kind:'availability',status:'offered',cover:own,owner:'',dateFrom:args.date,dateTo:args.date,start:args.start,end:args.end,eventId:'',eventState:'active'});
  }else{
   if(!r||r.kind!=='availability'||r.status!=='offered'||r.revision!==args.revision||!['withdraw','approve','reject'].includes(mode)||mode==='withdraw'&&r.cover!==own)return err('Disponibilitate modificată.');
   if(mode==='approve'){
    if(r.dateFrom<d.now||rows.some(x=>x.id!==r.id&&x.kind!=='availability'&&x.dateFrom<=r.dateFrom&&x.dateTo>=r.dateTo&&x.start<r.end&&r.start<x.end&&!['cancelled','declined'].includes(x.status)&&(x.cover===r.cover||x.kind==='closed')))return err('Conflict de program.');
    r.kind='support';r.status='accepted';
   }else r.status=mode==='withdraw'?'cancelled':'rejected';r.revision=id('R-');
  }
  persist();return {ok:true,bar:structuredClone(bar)};
 }
 if(['bar_save','bar_reply','bar_cancel'].includes(action)){
  d.bar=d.bar||{ready:true,rows:[],available:['Veronica','Matei Jr','Mara','Darius','Mihai'],own:'Mihai'};
  const rows=d.bar.rows,old=rows.find(r=>r.id===(args.row?.id||args.id));
  if(action!=='bar_reply'&&(!d.user.manager||d.user.readonly))return err('Acces manager necesar.');
  if((args.row?.id||args.id)&&(!old||old.revision!==(args.row?.revision||args.revision)))return err('Alocare modificată.');
  if(action==='bar_save'){
   const r=args.row;if(!r.dateFrom||!r.dateTo||r.dateFrom>r.dateTo||r.start>=r.end)return err('Interval invalid.');
   const covers=r.covers||[r.cover];if(!covers.length||r.kind==='support'&&!covers[0])return err('Selectează personal.');
   const created=covers.map(cover=>{const x={...r,cover,id:old?.id||id('BAR-'),revision:id('R-'),status:cover?(r.confirmed?'accepted':'pending'):r.kind==='closed'?'accepted':'unassigned',eventState:r.eventId&&d.events.find(e=>e.id===r.eventId)?.status!=='Confirmat'?'tentative':'active'};delete x.covers;delete x.confirmed;return x;});
   if(old)Object.assign(old,created[0]);else rows.push(...created);
  }else if(action==='bar_cancel'){d.bar.rows=rows.filter(r=>r.id!==old.id);}
  else{if(d.bar.own!==old.cover||d.user.readonly)return err('Acces refuzat.');old.status=args.status;old.revision=id('R-');}
  persist();return {ok:true,bar:structuredClone(d.bar)};
 }
 if(action==='ai_usage'||action==='ai_budget'){if(d.user.aiCostAdmin!==true)return err('Acces rezervat proprietarului.');if(action==='ai_budget'){d.aiBudget=Number(args.amount);persist();}return {ok:true,month:d.now.slice(0,7),budgetMicros:(d.aiBudget??5)*1e6,requests:0,input:0,output:0,micros:0,reserved:0,cacheHits:0,failed:0,uncertain:0,byKind:{},model:'Demo — fără API'};}
 if(action==='ai_assist'){if(args.mode!=='chat'&&!args.consent)return err('Confirmare necesară.');return {ok:true,cached:true,model:'Demo',result:{answer:'Exemplu demonstrativ, fără cerere API. Verifică sarcinile critice și confirmă echipamentele.',window:'Date fictive',tasks:(args.mode==='tasks'||args.mode==='chat'&&/sarcini/i.test(args.question||''))?[{eventId:args.eventId||'DE1',title:'Verifică alimentarea echipamentului',owner:d.user.name,due:d.now,priority:'Normală',reason:'Propunere de test'}]:[]}};}
 if(action==='bootstrap'){d.bar=d.bar||{ready:true,rows:[],available:['Veronica','Matei Jr','Mara','Darius','Mihai'],own:'Mihai'};d.events.forEach(e=>{if(holdExpired(e))e.status='Anulat';});return structuredClone(d);}
 if(action==='contract_signature'){
  if(!d.user.finance||d.user.taskOnly||d.user.readonly||(!d.user.financeWrite&&d.user.accounting))return err('Acces de editare financiară necesar.');
  const doc=d.documents.find(x=>x.id===args.id&&x.eventId===args.eventId&&x.tip==='Contract'&&String(x.titlu).startsWith('Contract PDF — ')),e=d.events.find(x=>x.id===args.eventId&&x.arhivat!=='DA');
  if(!doc||!e)return err('Contract indisponibil.');
  if(!Object.hasOwn(SIGNATURE_LABELS,args.state)||typeof args.note!=='string'||args.note.length>1000||args.state!=='unverified'&&!args.note.trim())return err('Stare sau observații invalide.');
  const old=d.contractSignatures.find(x=>x.id===doc.id);if((old?.modificatLa||'')!==String(args.expectedModified||''))return err('Verificarea a fost modificată între timp.');
  const row={id:doc.id,eventId:e.id,state:args.state,note:args.note.trim(),modificatDe:d.user.name,modificatLa:now};if(old)Object.assign(old,row);else d.contractSignatures.push(row);persist();return {ok:true,row:structuredClone(row)};
 }
 if(['invoice_upload','invoice_get','invoice_save','invoice_analyze'].includes(action)){
  if(!d.user.finance||d.user.taskOnly||action!=='invoice_get'&&!d.user.financeWrite)return err('Acces financiar necesar.');
  const event=d.events.concat(d.archivedFinancialEvents||[]).find(e=>e.id===args.eventId);
  if(!event||event.sharedContractId||action!=='invoice_get'&&event.arhivat==='DA')return err('Contract principal indisponibil.');
  d.invoices=d.invoices||[];
  if(action==='invoice_upload'){
   const existing=d.invoices.find(x=>x.eventId===event.id&&demoInvoiceBytes.get(x.id)===args.base64);if(existing)return {ok:true,row:structuredClone(existing),duplicate:true};
   if(!/\.pdf$/i.test(args.filename)||!String(args.base64||'').startsWith('JVBERi0'))return err('Alege un PDF valid.');
   const row={id:id('DI'),eventId:event.id,filename:args.filename,numar:'',dataFactura:'',moneda:'',net:'',tva:'',total:'',scadenta:'',creatLa:now,modificatLa:now};
   demoInvoiceBytes.set(row.id,args.base64);d.invoices.push(row);persist();return {ok:true,row:structuredClone(row)};
  }
  const row=d.invoices.find(x=>x.id===args.id&&x.eventId===event.id);if(!row)return err('Factura indisponibilă.');
  if(action==='invoice_get')return demoInvoiceBytes.has(row.id)?{ok:true,filename:row.filename,base64:demoInvoiceBytes.get(row.id)}:err('PDF demo indisponibil după reîncărcare.');
  if(action==='invoice_analyze'){
   if(args.consent!==true)return err('Confirmare necesară.');
   return {ok:true,expectedModified:row.modificatLa,result:{facts:Object.fromEntries(Object.entries({numar:'DEMO-123',dataFactura:'2026-12-02',moneda:'RON',net:'10000',tva:'0',total:'10000',scadenta:'2026-12-17'}).map(([k,value])=>[k,{value,evidence:'Exemplu demonstrativ',page:1}])),warnings:[]}};
  }
  if(row.modificatLa!==args.expectedModified)return err('Factura a fost modificată.');
  const f=args.fields||{},allowed=['numar','dataFactura','moneda','net','tva','total','scadenta'];
  if(Object.keys(f).some(k=>!allowed.includes(k))||['net','tva','total'].some(k=>f[k]!==''&&!/^-?\d+(?:[.,]\d{1,2})?$/.test(String(f[k])))||[f.net,f.tva,f.total].some(v=>v!=='')&&!/^[A-Z]{3}$/.test(f.moneda)||[f.net,f.tva,f.total].every(v=>v!=='')&&Math.round(Number(f.net)*100)+Math.round(Number(f.tva)*100)!==Math.round(Number(f.total)*100)||f.dataFactura&&!actualDate(f.dataFactura)||f.scadenta&&(!actualDate(f.scadenta)||f.dataFactura&&f.scadenta<f.dataFactura))return err('Date factură invalide.');
  Object.assign(row,f,{modificatLa:now});persist();return {ok:true,row:structuredClone(row)};
 }
 if(['contract_upload','contract_get','contract_analyze','contract_tasks_create','contract_scope_apply'].includes(action)){
  if(!d.user.finance||d.user.taskOnly)return err('Acces financiar necesar.');
  if(action!=='contract_get'&&(d.user.readonly||d.user.accounting))return err('Acces de editare necesar.');
  const event=d.events.find(e=>e.id===args.eventId);if(!event)return err('Eveniment indisponibil.');
  if(action==='contract_upload'){
   const existing=d.documents.find(x=>x.eventId===event.id&&demoContractBytes.get(x.id)===args.base64);if(existing)return {ok:true,row:structuredClone(existing),duplicate:true};
   if(!/\.pdf$/i.test(args.filename)||!args.base64)return err('Alege un PDF.');
   const row={id:id('DC'),eventId:event.id,productionId:'',tip:'Contract',titlu:'Contract PDF — '+args.filename,url:'https://drive.google.com/file/d/demo/view',modificatLa:now};demoContractBytes.set(row.id,args.base64);d.documents.push(row);return {ok:true,row:structuredClone(row)};
  }
  const doc=d.documents.find(x=>x.id===args.id&&x.eventId===event.id&&demoContractBytes.has(x.id));if(!doc)return err('Contract indisponibil.');
  if(action==='contract_get')return {ok:true,filename:doc.titlu.slice('Contract PDF — '.length),base64:demoContractBytes.get(doc.id)};
  const operationalPlan=[{key:'rider',label:'Rider tehnic',title:'Clarifică și confirmă riderul tehnic cu organizatorul',status:'partial',evidence:'Exemplu: sonorizare fără listă de echipamente',owner:'Bogdan',due:event.data,existing:d.tasks.filter(t=>t.eventId===event.id||event.productionId&&t.productionId===event.productionId).filter(t=>t.sablon==='T1').map(t=>({id:t.id,title:t.sarcina,owner:t.responsabil,state:t.stare}))[0]},{key:'teardown',label:'Demontaj și eliberarea spațiului',title:'Confirmă intervalul de demontaj și eliberarea sălii',status:'missing',evidence:'Exemplu: intervalul de demontaj nu este prevăzut',owner:'Bogdan',due:event.data}].map(p=>{const t=d.tasks.find(t=>t.eventId===event.id&&t.sarcina===p.title&&t.stare!=='Anulată');return t?{...p,existing:{id:t.id,title:t.sarcina,owner:t.responsabil,state:t.stare}}:p;});
  if(action==='contract_scope_apply'){
   const items=args.items||[],ids=new Set(items.map(x=>x.id)),root=d.events.find(x=>x.id===args.principalId),selected=items.map(x=>d.events.find(e=>e.id===x.id&&e.modificatLa===x.expectedModified));
   if(items.length<(args.single===true?1:2)||ids.size!==items.length||!ids.has(event.id)||!ids.has(root?.id)||root.sharedContractId||selected.some(x=>!x||x.status!=='Confirmat'||x.productionId!==event.productionId))return err('Selecție invalidă sau modificată.');
   if(selected.some(x=>x.id!==root.id&&(x.sharedContractId&&x.sharedContractId!==root.id||['valoare','avans','pachetBar'].some(k=>Number(x[k])>0)||x.paymentTerms||x.invoiceSent||x.invoiceDueOverride||d.financialLedger.some(r=>r.eventId===x.id&&!r.anulatLa)||(d.invoices||[]).some(r=>r.eventId===x.id))))return err('Reprezentația are deja sume sau încasări.');
   if(d.events.some(x=>ids.has(x.sharedContractId)&&(!ids.has(x.id)||x.sharedContractId!==root.id)))return err('Păstrează asocierea existentă.');
   const patch=args.financial||{};const oldRoot=event.sharedContractId||event.id,unresolved=d.events.some(x=>x.id!==event.id&&x.status==='Confirmat'&&event.productionId&&x.productionId===event.productionId&&(x.sharedContractId||x.id)!==oldRoot);
   if((selected.some(x=>x.id!==root.id&&x.sharedContractId!==root.id)||unresolved&&Object.keys(patch).some(k=>!['contractRef','contractDate'].includes(k)))&&args.scopeConfirmed!==true)return err('Confirmă explicit reprezentațiile acoperite de contract.');
   if(Object.keys(patch).some(k=>!['valoare','avans','pachetBar','paymentTerms','contractRef','contractDate'].includes(k)||root[k]!=null&&root[k]!==''&&String(root[k])!==String(patch[k])))return err('Valoare diferită existentă.');
   for(const x of selected)Object.assign(x,{sharedContractId:x.id===root.id?'':root.id,modificatLa:now},x.id===root.id?patch:{},x.id===event.id?args.contract||{}:{});
   persist();return {ok:true,events:structuredClone(selected),tasks:[],expectedModified:event.modificatLa,reviewId:'demo-review',principalId:root.id};
  }
  if(action==='contract_tasks_create'){
   if(event.modificatLa!==args.expectedModified)return err('Eveniment modificat.');
   const selected=args.items||[];if(!selected.length||selected.some(x=>!operationalPlan.some(p=>p.key===x.key)))return err('Selecție invalidă.');
   const tasks=[],skipped=[];for(const item of selected){const p=operationalPlan.find(p=>p.key===item.key);if(p.existing){const t=d.tasks.find(t=>t.id===p.existing.id);if(item.enrich&&t&&!String(t.note||'').includes(p.evidence)){t.note=[t.note,p.evidence].filter(Boolean).join('\n');}skipped.push({...p.existing,key:p.key});continue;}const t={id:id('DT'),eventId:event.id,sarcina:p.title,responsabil:d.user.manager?item.owner||p.owner:p.owner,termen:d.user.manager?item.due||p.due:p.due,modul:'montaj',stare:'De făcut',prioritate:'Critică',modificatLa:now};tasks.push(t);}
   d.tasks.push(...tasks);persist();return {ok:true,tasks,skipped};
  }
  if(args.consent!==true)return err('Confirmare necesară.');
  const automatic={createdCount:0,updatedCount:0,existingCount:0,urgentCount:0,warnings:[],created:[],updated:[]},changed=[];
  if(event.status==='Confirmat'&&event.data>=d.now){
   const autoTitles=[{title:'Promovare pe social (postări, story-uri)',owner:'Mara',modul:'comunicare',due:d.now},{title:'Grafică pentru ecrane și afiș',owner:'Matei Jr',modul:'comunicare',due:d.now},{title:'Bar: stoc și personal pregătite',owner:'Matei Jr',modul:'bar',due:d.now},{title:'Confirmă curățenia înainte de eveniment',owner:event.responsabil,modul:'personal',due:event.data}];
   for(const p of autoTitles.filter(x=>x.modul!=='comunicare'||event.vizibil==='Public')){
    if(d.tasks.some(t=>t.eventId===event.id&&t.sarcina===p.title)){automatic.existingCount++;continue;}
    const t={id:id('DT'),eventId:event.id,sarcina:p.title,responsabil:p.owner,termen:p.due,modul:p.modul,stare:'De făcut',prioritate:p.due===d.now?'Critică':'Normală',modificatLa:now};d.tasks.push(t);changed.push(t);automatic.created.push({...p,eventId:event.id,urgent:p.due===d.now});
   }
   for(const p of operationalPlan){if(p.existing){const t=d.tasks.find(x=>x.id===p.existing.id);if(t){if(!String(t.note||'').includes(p.evidence)){t.note=[t.note,p.evidence].filter(Boolean).join('\n');changed.push(t);automatic.updated.push({title:t.sarcina,owner:t.responsabil,eventId:t.eventId});}else automatic.existingCount++;}}else{
     const t={id:id('DT'),eventId:event.id,sarcina:p.title,responsabil:p.owner,termen:p.due,modul:'montaj',stare:'De făcut',prioritate:'Ridicată',modificatLa:now,note:p.evidence};d.tasks.push(t);changed.push(t);automatic.created.push({title:t.sarcina,owner:t.responsabil,due:t.termen,eventId:event.id});
   }}
   automatic.createdCount=automatic.created.length;automatic.updatedCount=automatic.updated.length;automatic.urgentCount=automatic.created.filter(t=>t.urgent).length;persist();
  }else automatic.warnings.push('Automatizarea se aplică numai evenimentelor confirmate, de astăzi înainte.');
  return {ok:true,reviewId:'demo-review',automatic,events:[],tasks:structuredClone(changed),operationalPlan:automatic.warnings.length?operationalPlan:[],expectedModified:event.modificatLa,suggestions:[{field:'valoare',value:'10200',evidence:'Exemplu sintetic: 10.200 lei',page:1},{field:'tehnic',value:'Mixer de test',evidence:'Exemplu sintetic',page:1}],facts:[{field:'contractTotal',value:'10200',evidence:'Exemplu sintetic',page:1},{field:'rentalStart',value:'17:00',evidence:'Interval închiriere',page:1},{field:'rentalEnd',value:'22:00',evidence:'Interval închiriere',page:1},{field:'paymentTerms',value:'15 zile lucrătoare de la factură',evidence:'Exemplu sintetic',page:2}],warnings:[]};
 }

 if(action==='downloads_list')return {configured:true,offers:[{title:'Ofertă demonstrativă',validUntil:'2027-02-28',variants:[{id:'demo-mara',label:'Mara (demo)',size:600,mine:d.user.name==='Mara'},{id:'demo-diana',label:'Diana (demo)',size:600,mine:d.user.name==='Diana'}].sort((a,b)=>Number(b.mine)-Number(a.mine))}]};
 if(action==='downloads_get')return ['demo-mara','demo-diana'].includes(args.id)?{ok:true,filename:'Oferta demonstrativa.pdf',base64:'JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCAzMDAgMTgwXSAvUmVzb3VyY2VzIDw8IC9Gb250IDw8IC9GMSA0IDAgUiA+PiA+PiAvQ29udGVudHMgNSAwIFIgPj4KZW5kb2JqCjQgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iago1IDAgb2JqCjw8IC9MZW5ndGggNjEgPj4Kc3RyZWFtCkJUIC9GMSAxNCBUZiAyMCAxMDAgVGQgKFBERiBkZSB0ZXN0IC0gbnUgZXN0ZSBvIG9mZXJ0YSkgVGogRVQKZW5kc3RyZWFtCmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA1OCAwMDAwMCBuIAowMDAwMDAwMTE1IDAwMDAwIG4gCjAwMDAwMDAyNDEgMDAwMDAgbiAKMDAwMDAwMDMxMSAwMDAwMCBuIAp0cmFpbGVyCjw8IC9TaXplIDYgL1Jvb3QgMSAwIFIgPj4Kc3RhcnR4cmVmCjQyMgolJUVPRgo='}:err('Document indisponibil.');
 if(action==='finance_rate'){
  if(!d.user.manager||!d.user.financeWrite||d.user.readonly)return err('Acces manager necesar.');
  if(![20,25,'20','25'].includes(args.rate))return err('Comision invalid.');
  const e=d.events.find(x=>x.id===args.eventId);if(!e||e.arhivat==='DA'||e.sharedContractId||e.modificatLa!==args.expectedModified)return err('Eveniment indisponibil sau modificat.');
  Object.assign(e,{commissionRate:String(args.rate),modificatLa:now});persist();return {ok:true,event:structuredClone(e)};
 }
 if(action==='finance_invoice'){
  if(!d.user.financeWrite)return err('Fără drept financiar.');
  const e=d.events.find(x=>x.id===args.eventId);if(!e||e.sharedContractId||e.modificatLa!==args.expectedModified)return err('Eveniment indisponibil sau modificat.');
  if(args.sent&&(!actualDate(args.sent)||args.sent>d.now)||args.due&&(!actualDate(args.due)||!args.sent||args.due<args.sent))return err('Date invalide.');
  Object.assign(e,{invoiceSent:args.sent||'',invoiceDueOverride:args.due||'',modificatLa:now});persist();return {ok:true,event:structuredClone(e)};
 }
 if(['finance_add','finance_void'].includes(action)){
  if(!d.user.financeWrite)return err('Fără drept financiar.');
  d.financialLedger=d.financialLedger||[];
  if(action==='finance_void'){const r=d.financialLedger.find(x=>x.id===args.id);if(!r||r.anulatLa||!args.reason?.trim())return err('Corecție invalidă');Object.assign(r,{anulatLa:now,anulatDe:d.user.name,motivAnulare:args.reason});persist();return {ok:true,row:structuredClone(r)};}
  const i=args.row||{},e=d.events.find(x=>x.id===i.eventId),sum=financeCents(i.suma),deduction=FIN_DEDUCTIONS.includes(i.tip);
  if(!e||e.sharedContractId||sum===null||!['number','string'].includes(typeof i.suma)||String(i.suma).trim()===''||Math.abs(Number(i.suma)*100-sum)>1e-5||(!deduction&&sum<=0)||!actualDate(i.data)||i.data>d.now||!i.referinta?.trim()||!['Încasare','Comision decontat',...FIN_DEDUCTIONS].includes(i.tip))return err('Confirmare invalidă');
  if(deduction&&(i.istoric||e.status!=='Confirmat'||String(e.adusDe||'').trim().toLowerCase()!=='ioana'))return err('Deduceri doar pentru Ioana.');
  if(deduction&&d.financialLedger.some(r=>!r.anulatLa&&r.eventId===e.id&&r.tip===i.tip))return err('Total deja confirmat; anulează-l înainte de reconfirmare.');
  if(d.financialLedger.some(r=>!r.anulatLa&&r.eventId===i.eventId&&r.tip===i.tip&&r.referinta.toLowerCase()===i.referinta.toLowerCase()))return err('Referință duplicată');
  if(i.tip==='Comision decontat'&&(!i.istoric&&sum>financeTotals(e,d.financialLedger).due||i.istoric&&!i.note?.trim()))return err('Comision invalid');
  const row={...i,id:id('DF'),suma:sum/100,confirmatDe:d.user.name,confirmatLa:now};d.financialLedger.push(row);persist();return {ok:true,row:structuredClone(row)};
 }
 if(d.user.accounting)return err('Fără drept de modificare eveniment.');
 if(d.user.taskOnly&&action!=='task')return err('Fără drept de modificare.');
 if(action==='save'){
  const i=args.event||{},o=args.opts||{},cur=d.events.find(x=>x.id===i.id),e={...cur,...i};
  if(e.dataSfarsit===e.data)e.dataSfarsit='';
  if(e.dataSfarsit&&(!actualDate(e.dataSfarsit)||e.dataSfarsit<e.data||!e.sfarsit))return err('Data și ora de sfârșit sunt obligatorii pentru evenimentele de mai multe zile.');
  if(cur&&cur.modificatLa!==o.expectedModified)return {staleEdit:true,current:structuredClone(cur)};
  if(o.holdHours!==undefined){const until=holdDeadline(e.data,e.start,o.holdHours);if(!until||cur&&!isHold(cur)||o.repeat)return err('Durată HOLD invalidă.');Object.assign(e,{titlu:e.titlu||'HOLD – ofertă transmisă',tip:'Închiriere sală',status:'Opțiune',optiunePana:until,vizibil:'Privat',aprobatPublicare:'',module:'',productionId:'',sfarsit:e.sfarsit||holdEnd(e.start)});if(e.sfarsit===e.start&&!e.dataSfarsit)return err('Ore identice.');}else if(cur&&isHold(cur)){if(e.status==='Opțiune'){if(cur.status==='Anulat'||holdExpired(cur))return err('HOLD expirat.');e.optiunePana=cur.optiunePana;}else if(e.status==='Anulat')e.optiunePana=cur.optiunePana;}
  if(e.tip==='Proiecție film'){if(e.spatiu!=='Sala mare'||!e.sfarsit||e.sfarsit===e.start&&!e.dataSfarsit)return err('Proiecția necesită Sala mare și interval complet.');e.module=[...new Set(splitIds(e.module).concat('cinema'))].join(',');}
  if(!!e.rentalStart!==!!e.rentalEnd||e.rentalStart&&(!actualTime(e.rentalStart)||!actualTime(e.rentalEnd)||e.rentalStart===e.rentalEnd&&!e.dataSfarsit))return err('Ocupare contractuală invalidă.');
  if(!e.titlu||!actualDate(e.data)||!actualTime(e.start)||!e.spatiu)return err('Titlu, dată, oră și spațiu obligatorii.');
  if(['start','sfarsit','montaj','demontaj','proba','acces'].some(k=>e[k]&&!actualTime(e[k])))return err('Oră nevalidă.');
  if(['afis','bilLink'].some(k=>e[k]&&!safeHttps(e[k])))return err('URL HTTPS obligatoriu.');
  if(e.aprobatPublicare==='DA'&&e.status!=='Anulat'&&!isPublishable(e))return err('Eveniment incomplet sau neconfirmat.');
  if(cur?.aprobatPublicare==='DA'&&['titlu','titluPublic','data','dataSfarsit','start','sfarsit','acces','spatiu','descrierePublic','afis','bilLink','status'].some(k=>String(cur[k]||'')!==String(e[k]||'')))e.aprobatPublicare='';
  if(e.status==='Opțiune'){e.optiunePana=e.optiunePana||[e.data,addDaysIso(d.now,10)].sort()[0];if(!isHold(e)&&e.optiunePana>e.data)e.optiunePana=e.data;}else if(!(e.status==='Anulat'&&isHold(e)))e.optiunePana='';
  const dates=[e.data],count=Math.max(1,Math.min(52,Number(o.repeat?.count)||1));if(!cur&&o.repeat?.mode){for(let j=1;j<count;j++){let date=new Date(e.data+'T12:00:00');if(o.repeat.mode==='saptamanal'||o.repeat.mode==='doua')date.setDate(date.getDate()+j*(o.repeat.mode==='doua'?14:7));else date.setMonth(date.getMonth()+j);dates.push(iso(date));}}
  if(e.sharedContractId){const parent=d.events.find(x=>x.id===e.sharedContractId);if(!parent||parent.id===e.id||parent.sharedContractId||parent.status==='Anulat'||['valoare','avans','pachetBar'].some(k=>Number(e[k])>0)||cur&&cur.sharedContractId!==e.sharedContractId&&(['valoare','avans','pachetBar'].some(k=>Number(cur[k])>0)||d.financialLedger?.some(r=>r.eventId===cur.id&&!r.anulatLa)))return err('Contract comun invalid sau sume existente.');}
  if(dates.length>1&&!e.sharedContractId&&['valoare','avans','pachetBar'].some(k=>Number(e[k])>0)&&!['series','each'].includes(o.repeat?.financeScope))return err('Alege suma pe serie sau reprezentație.');
  const rows=dates.map((dt,j)=>({...e,id:cur?.id||id('DE'),data:dt,dataSfarsit:e.dataSfarsit?addDaysIso(dt,dayN(e.dataSfarsit)-dayN(e.data)):'',montajData:e.montajData?addDaysIso(e.montajData,dayN(dt)-dayN(e.data)):'',modificatLa:now,creatLa:e.creatLa||now}));
  if(o.repeat?.financeScope==='series'&&!e.sharedContractId)rows.slice(1).forEach(r=>Object.assign(r,{sharedContractId:rows[0].id,valoare:'',avans:'',pachetBar:''}));
  const clashes=rows.flatMap((r,i)=>d.events.concat(rows.slice(0,i)).filter(x=>x.id!==r.id&&x.status!=='Anulat'&&!holdExpired(x)&&!(x.status==='Opțiune'&&!isHold(x)&&x.optiunePana&&x.optiunePana<d.now)&&r.status!=='Anulat'&&!(r.status==='Opțiune'&&!isHold(r)&&r.optiunePana&&r.optiunePana<d.now)&&(x.spatiu===r.spatiu||[x.spatiu,r.spatiu].includes('Toată locația'))&&r.spatiu!=='Terasă'&&x.spatiu!=='Terasă'&&(()=>{const common=r.data===x.data&&r.spatiu===x.spatiu&&(r.sharedContractId&&r.sharedContractId===(x.sharedContractId||x.id)||x.sharedContractId&&x.sharedContractId===r.id);let [a,b]=eventInterval(r,common),[c,z]=eventInterval(x,common);const gap=r.tip==='Proiecție film'&&x.tip==='Proiecție film'&&r.spatiu==='Sala mare'&&x.spatiu==='Sala mare'?Math.min(d.lists.pauza,15):d.lists.pauza;return a<z+gap&&c<b+gap;})()));
  if(clashes.length&&(!o.force||!o.reason))return {needsConfirm:true,conflicts:clashes};
  rows.forEach(v=>{const existing=d.events.find(x=>x.id===v.id);if(existing)Object.assign(existing,v);else d.events.push(v);demoSync(d,v);});d.history.push([now,'Mihai','Salvat',rows[0].id,rows[0].titlu,o.reason||'']);persist();return {ok:true,events:structuredClone(rows),tasks:structuredClone(d.tasks)};
 }
 if(action==='archive'){const e=d.events.find(x=>x.id===args.id);if(!e)return err('Eveniment inexistent');if(e.modificatLa!==args.expectedModified)return {staleEdit:true,current:structuredClone(e)};e.status='Anulat';demoSync(d,e);d.events=d.events.filter(x=>x.id!==e.id);persist();return {ok:true,id:e.id,tasks:structuredClone(d.tasks)};}
 if(action==='task'){
  const t=d.tasks.find(x=>x.id===args.id),p=args.patch;if(!t)return err('Sarcina nu există.');if(d.user.taskOnly&&t.responsabil!==d.user.name)return err('Doar responsabilul.');if(t.modificatLa!==p.expectedModified)return err('Sarcina modificată între timp.');
  if(p.dependsOn!==undefined){const map=new Map(d.tasks.map(x=>[x.id,splitIds(x.dependsOn)]));map.set(t.id,splitIds(p.dependsOn));const walk=(k,seen)=>seen.has(k)|| (map.get(k)||[]).some(z=>walk(z,new Set([...seen,k])));if(walk(t.id,new Set())||splitIds(p.dependsOn).some(k=>!map.has(k)))return err('Dependență circulară sau necunoscută.');}
  const candidate={...t,...p};if(['Gata','În lucru'].includes(p.stare)&&blockers(candidate,d.tasks).length)return err('Rezolvă dependențele.');if(['Anulată','Nu se aplică'].includes(p.stare)&&!p.motiv?.trim())return err('Justificare obligatorie.');if(p.stare==='Anulată'&&t.critica==='DA')return err('Sarcina critică poate fi doar exceptată.');Object.assign(t,p,{modificatLa:now});delete t.expectedModified;if(p.termen!==undefined)t.termManual='DA';persist();return {ok:true,task:structuredClone(t)};
 }
 if(action==='task_add'){const t={...args.task,id:id('DT'),stare:'De făcut',modificatLa:now};if(!t.sarcina?.trim())return err('Scrie sarcina.');d.tasks.push(t);persist();return {ok:true,task:structuredClone(t)};}
 if(action==='rider_save')return save(d.rider,args.row,'DRI');
 if(action==='production_save')return save(d.productions,args.row,'DP');
 if(action==='resource_save'){if(!args.row.nume||!(+args.row.cantitate>0))return err('Nume și capacitate obligatorii');return save(d.resources,args.row,'DR');}
 if(action==='reservation_save'){const r=args.row,res=d.resources.find(x=>x.id===r.resourceId);if(!res||!(+r.cantitate>0)||!r.start||!r.end||r.start>=r.end)return err('Interval invalid');if(r.stare==='Rezervat'&&maxConcurrent(d.reservations.filter(x=>x.id!==r.id&&x.resourceId===r.resourceId&&x.stare==='Rezervat'),r.start,r.end)+Number(r.cantitate)>Number(res.cantitate))return err('Capacitate depășită: '+res.nume);return save(d.reservations,r,'DB');}
 if(action==='document_save'){if(!safeHttps(args.row.url)||!args.row.titlu)return err('Document sau URL invalid.');return save(d.documents,args.row,'DD');}
 if(action==='folder_create')return err('În demo nu se creează foldere reale. Funcția este disponibilă în Apps Script după configurare.');
 if(action==='history')return {rows:d.history.filter(r=>r[3]===args.eventId).reverse()};
 if(action==='public_program')return {events:d.events.filter(e=>isPublishable(e)&&e.data.startsWith(args.month))};
 return err('Acțiune necunoscută.');
}
