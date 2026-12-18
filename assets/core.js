/* Shared client helpers; no external dependencies. */
function safeHttps(v){try{const u=new URL(String(v||''));return u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}}
function csvSafe(v){const s=String(v??'');return /^\s*[=+\-@\t\r]/.test(s)?"'"+s:s;}
// Category is independent of venue, reservation status and operational readiness.
function isFilmEvent(e){return !e._montaj&&['Proiecție film','Film tematic','Film multicultural','Cult Nights','Închiriază un film'].includes(e.tip);}
// Operational program includes film screenings; managerial event totals do not.
function isHold(e){return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(String(e?.optiunePana||''))&&Number.isFinite(Date.parse(e.optiunePana));}
function holdExpired(e,now=Date.now()){return e.status==='Opțiune'&&isHold(e)&&Date.parse(e.optiunePana)<=now;}
function holdLabel(e){return new Intl.DateTimeFormat('ro-RO',{timeZone:'Europe/Bucharest',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(e.optiunePana));}
function holdEnd(start){const [h,m]=start.split(':').map(Number),n=(h*60+m+120)%1440;return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
function holdDeadline(date,start,hours,now=Date.now()){
 if(![24,48,72].includes(hours)||!actualDate(date)||!actualTime(start))return '';
 const target=Date.parse(date+'T'+start+':00Z'),fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});let instant=target;
 for(let j=0;j<3;j++){const p=Object.fromEntries(fmt.formatToParts(new Date(instant)).map(x=>[x.type,x.value]));instant+=target-Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':00Z');}
 return instant<=now?'':new Date(Math.min(now+hours*3600000,instant)).toISOString();
}
// New contract associations use active non-film events from today onward.
// An already selected contract remains available, regardless of its date/category.
function contractParentOptions(rows,current,today,archived=[]){
 const selected=current.sharedContractId||'';
 const eligible=(rows||[]).filter(x=>x.id&&x.id!==current.id&&(x.id===selected||
   (!x.sharedContractId&&x.status!=='Anulat'&&x.arhivat!=='DA'&&!x._montaj&&!isFilmEvent(x)&&!isHold(x)&&!/^Blocaj/i.test(x.tip||'')&&actualDate(x.data)&&x.data>=today)));
 if(selected&&!eligible.some(x=>x.id===selected)){
   eligible.push((archived||[]).find(x=>x.id===selected)||{id:selected,titlu:'Contract deja asociat',data:'',start:''});
 }
 return eligible.sort((a,b)=>(a.data+a.start).localeCompare(b.data+b.start));
}
function managerialCalendarCounts(rows){
 const events={total:0,confirmed:0,options:0,other:0},screenings={total:0,confirmed:0,options:0,other:0};
 for(const e of rows||[]){
   if(e._montaj||e.arhivat==='DA'||e.status==='Anulat'||isHold(e)||/^Blocaj/i.test(e.tip||''))continue;
   const bucket=e.tip==='Proiecție film'?screenings:events;
   bucket.total++;bucket[e.status==='Confirmat'?'confirmed':e.status==='Opțiune'?'options':'other']++;
 }
 return {events,screenings};
}
// Past preparation is history, not an active obligation. Keep close-out and genuine payment follow-up.
function historicalTaskFinancial(t){
 const code=String(t.sablon||''),title=String(t.sarcina||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 return code==='S17'||code.startsWith('DOC_RESTANT:')||/factura finala|urmare.*incasar|incasar.*termen|rest de incasat|decont final/.test(title);
}
function operationalTaskInScope(t,events,today){
 if(!t.eventId&&!t.productionId)return true;
 const linked=events.filter(e=>e.id===t.eventId||t.productionId&&e.productionId===t.productionId).filter(e=>e.status!=='Anulat'&&e.arhivat!=='DA');
 if(!linked.length)return false;
 const end=e=>e.dataSfarsit||e.data||'';
 if(linked.some(e=>!end(e)||end(e)>=today))return true;
 if(historicalTaskFinancial(t)||t.modul==='dupa'||['S23','S24','S25','CIN05'].includes(t.sablon))return true;
 // Preserve explicit, unscheduled or post-event manual follow-up; old automatic preparation isn't actionable.
 return !t.sablon&&(!t.termen||linked.some(e=>t.termen>end(e)));
}

function isOpenTask(t){return !['Gata','Anulată','Nu se aplică'].includes(t.stare);}
function splitIds(s){return String(s||'').split(',').map(x=>x.trim()).filter(Boolean);}
function blockers(t,all){return splitIds(t.dependsOn).filter(id=>!all.some(x=>x.id===id&&['Gata','Nu se aplică'].includes(x.stare)));}
function taskState(t,all){return isOpenTask(t)&&blockers(t,all).length?'Blocat':t.stare;}
// Task deadlines (not event dates); historical/undated tasks stay accessible in all periods.
function taskMatchesPeriod(t,period,today){
 if(!period||period==='all')return true;
 if(period==='undated')return !t.termen;
 if(!t.termen)return false;
 if(period==='today')return t.termen===today;
 if(period==='7'||period==='30')return t.termen>=today&&t.termen<=addDaysIso(today,Number(period)-1);
 return true;
}
function taskCategory(t,event){return !t.eventId?'general':event?isFilmEvent(event)?'film':'event':'unavailable';}
function taskPriority(t){return t.critica==='DA'?'Critică':t.prioritate||'Normală';}
function taskUrgent(t){return isOpenTask(t)&&['Critică','Ridicată'].includes(taskPriority(t));}
function taskStats(tasks,all,today){
 const active=tasks.filter(isOpenTask),done=tasks.filter(t=>t.stare==='Gata').length;
 return {open:active.length,done,late:active.filter(t=>t.termen&&t.termen<today).length,today:active.filter(t=>t.termen===today).length,urgent:active.filter(taskUrgent).length,blocked:active.filter(t=>taskState(t,all)==='Blocat').length,excluded:tasks.length-active.length-done,total:active.length+done};
}
function taskMatchesState(t,filter,today){
 if(filter==='all')return true;
 if(filter==='late')return isOpenTask(t)&&!!t.termen&&t.termen<today;
 if(filter==='urgent')return taskUrgent(t);
 if(filter==='open')return isOpenTask(t);
 if(filter==='done')return t.stare==='Gata';
 return isOpenTask(t)||t.stare==='Gata';
}

function isPublishable(e){return e.status==='Confirmat'&&e.vizibil==='Public'&&e.aprobatPublicare==='DA'&&!!e.descrierePublic&&safeHttps(e.afis)&&(!splitIds(e.module).includes('bilete')||safeHttps(e.bilLink));}
// Empty is unknown, not zero. Never substitute room capacity or ticket sales.
const TECH_MODES=['fara_tehnic','tehnic_basic','tehnic_republica','tehnic_organizator'];
const TECH_LABELS={fara_tehnic:'Nu necesită tehnic',tehnic_basic:'Kit tehnic basic Republica',tehnic_republica:'Echipamente tehnice solicitate',tehnic_organizator:'Organizatorul vine cu echipamentul propriu'};
function technicalMode(e){return String(e?.module||'').split(',').map(x=>x.trim()).find(x=>TECH_MODES.includes(x))||'';}
function withTechnicalMode(module,mode){return [...String(module||'').split(',').map(x=>x.trim()).filter(x=>x&&!TECH_MODES.includes(x)),...(mode?[mode]:[])].join(',');}
function stageTechTask(t){const title=String(t.sarcina||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();if(/siguranta|securitate|evacuare|acces public|capacitate|incendiu/.test(title))return false;return ['echipament','tehnician'].includes(t.modul)||t.modul==='tehnic'&&/rider|echipament|proba.*sunet|sunet.*proba|soundcheck|tehnicien|tehnician|test.*(?:sunet|lumini)|sonorizare|lumini/.test(title);}
function techApplicable(e,t){const mode=technicalMode(e),code=t.cod||t.sablon;if(code==='TECH_BASIC')return mode==='tehnic_basic';if(code==='TECH_OWN_COORD')return mode==='tehnic_organizator';return !mode||mode==='tehnic_republica'||!stageTechTask(t);}
function customTech(e){const mode=technicalMode(e);return !mode||mode==='tehnic_republica';}
function autoTechExempt(t){return ['Automat: evenimentul nu necesită tehnic.','Automat: necesarul tehnic selectat nu include această sarcină.'].includes(t.motiv);}
function estimatedPeople(e){const v=e?.participanti;if(v===null||v===undefined||String(v).trim()==='')return null;const n=Number(v);return Number.isSafeInteger(n)&&n>=0?n:null;}
function estimateLabel(e){const n=estimatedPeople(e);return n===null?'Estimare necompletată':n+' persoane estimate';}
function estimatedTraffic(events){return events.reduce((a,e)=>{const n=estimatedPeople(e);if(n===null)a.missing++;else{a.known++;a.total+=n;}return a;},{known:0,missing:0,total:0});}
function actualDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return false;const d=new Date(s+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;}
function actualTime(s){return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s||'');}
function eventInterval(e,ignoreRental=false){
 const base=dayN(e.data)*1440,st=minOf(e.start)??0,last=e.dataSfarsit&&e.dataSfarsit>e.data?dayN(e.dataSfarsit)*1440:base;
 const m=minOf(e.montaj),ac=minOf(e.acces),start=m!==null?(e.montajData?dayN(e.montajData)*1440+m:base+Math.min(m,st)):base+Math.min(ac??st,st);
 if(last===base){let f=minOf(e.demontaj)??minOf(e.sfarsit)??st+120;if(f<=st)f+=1440;const r=minOf(e.rentalStart),z=minOf(e.rentalEnd);return !ignoreRental&&r!==null&&z!==null&&r!==z?[Math.min(start,base+r),Math.max(base+f,base+z+(z<r?1440:0))]:[start,base+f];}
 let fin=minOf(e.sfarsit)??st+120;if(last===base&&fin<=st)fin+=1440;let finish=last+fin;
 const teardown=minOf(e.demontaj);if(teardown!==null){let d=last+teardown;while(d<finish)d+=1440;finish=d;}
 const r=minOf(e.rentalStart),z=minOf(e.rentalEnd);return !ignoreRental&&r!==null&&z!==null&&(last>base||r!==z)?[Math.min(start,base+r),Math.max(finish,last+z+(last===base&&z<r?1440:0))]:[start,finish];
}
// Day projections are display-only: all entries keep the original ID and financial record.
function eventCoversDay(e,day){return e.data<=day&&(e.dataSfarsit||e.data)>=day;}
function eventDayCopies(events,from,to){
 return events.flatMap(e=>{
  if(e._montaj||!e.dataSfarsit||e.dataSfarsit<=e.data)return (!from||e.data>=from)&&(!to||e.data<=to)?[e]:[];
  const start=from&&from>e.data?from:e.data,end=to&&to<e.dataSfarsit?to:e.dataSfarsit;
  if(start>end)return [];
  const out=[];for(let day=start;day<=end;day=addDaysIso(day,1)){
    out.push({...e,data:day,_originalData:e.data,_dayRange:day===e.data?e.start+'–24:00':day===e.dataSfarsit?'00:00–'+e.sfarsit:'Toată ziua',start:day===e.data?e.start:'00:00',sfarsit:day===e.dataSfarsit?e.sfarsit:'24:00'});
  }return out;
 }).sort((a,b)=>(a.data+(a.start||'')).localeCompare(b.data+(b.start||'')));
}

function timeLabel(n){n=((n%1440)+1440)%1440;return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
function maxConcurrent(rows,start,end){const marks=[];rows.forEach(r=>{const a=r.start>start?r.start:start,b=r.end<end?r.end:end;if(a<b){marks.push([a,+r.cantitate]);marks.push([b,-r.cantitate]);}});marks.sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]);let current=0,max=0;marks.forEach(m=>{current+=m[1];max=Math.max(current,max);});return max;}

function financeCents(n){if(n===''||n==null)return null;const x=Number(n);return Number.isFinite(x)&&x>=0&&x<=1000000000?Math.round(x*100):null;}
const FIN_DEDUCTIONS=['Costuri eveniment','RADEF','Taxe'];
function financeTotals(evt,rows){
 const valid=rows.filter(r=>r.eventId===evt.id&&!r.anulatLa);
 const sum=type=>valid.filter(r=>r.tip===type).reduce((a,r)=>a+(financeCents(r.suma)||0),0);
 const contract=financeCents(evt.valoare),received=sum('Încasare'),settled=sum('Comision decontat');
 // A deduction is a confirmed final total, including explicit zero. Missing/duplicate entries are not zero.
 const deduction=type=>{const entries=valid.filter(r=>r.tip===type);return entries.length===1?financeCents(entries[0].suma):null;};
 const costs=deduction('Costuri eveniment'),radef=deduction('RADEF'),taxes=deduction('Taxe');
 const afterCosts=contract===null||costs===null?null:contract-costs;
 const afterRadef=afterCosts===null||radef===null?null:afterCosts-radef;
 const netProfit=afterRadef===null||taxes===null?null:afterRadef-taxes;
 const attributed=!evt.sharedContractId&&evt.status==='Confirmat'&&String(evt.adusDe||'').trim().toLowerCase()==='ioana';
 const rate=evt.commissionRate==null||evt.commissionRate===''?20:[20,25,'20','25'].includes(evt.commissionRate)?Number(evt.commissionRate):null;
 const pending=attributed&&contract!==0&&(netProfit===null||rate===null);
 const eligible=attributed&&contract!==null&&contract>0&&received>=contract&&netProfit!==null&&rate!==null?Math.round(Math.max(0,netProfit)*rate/100):0;
 return {rate,contract,received,settled,costs,radef,taxes,afterCosts,afterRadef,netProfit,attributed,pending,eligible,due:Math.max(0,eligible-settled),excess:pending?0:Math.max(0,settled-eligible),balance:contract===null?null:Math.max(0,contract-received)};
}

// Only explicit invoice-transmission terms are automatically calculable. Manual confirmed due date wins.
// Working days are estimated Mon–Fri; holidays/other clauses are reconciled by accounting.
function invoiceDeadline(e){
 if(actualDate(e.invoiceDueOverride))return {date:e.invoiceDueOverride,estimated:false};
 if(!actualDate(e.invoiceSent))return null;
 const t=String(e.paymentTerms||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const matches=[...t.matchAll(/\b(\d{1,3})\s+zile\s+(lucratoare|calendaristice)\b/g)];
 if(matches.length!==1||!/(transmiter|transmis|comunicar|trimiter)[^.;]{0,40}factur/.test(t)||/avans|transa|tranș|sau|alternativ|depozit/.test(t))return null;
 const [_,n,unit]=matches[0]; const count=Number(n);if(count<1||count>365)return null;
 let d=new Date(e.invoiceSent+'T00:00:00Z'),left=count;
 while(left){d.setUTCDate(d.getUTCDate()+1);if(unit==='calendaristice'||![0,6].includes(d.getUTCDay()))left--;}
 return {date:d.toISOString().slice(0,10),estimated:unit==='lucratoare'};
}


// Four independent states. Never infer signature, transmission or receipt from a filename or event status.
const SIGNATURE_LABELS={unverified:'Semnături neverificate',unsigned:'Nesemnat',unilateral:'Semnat unilateral',bilateral:'Semnături bilaterale verificate'};
function signatureState(doc,rows){return rows.find(x=>x.id===doc.id&&x.eventId===doc.eventId)?.state||'unverified';}
function contractDocumentState(docs,rows,ready){
 if(ready===false)return {label:'Registru indisponibil',tone:'amber'};
 if(!docs.length)return {label:'Contract PDF lipsă',tone:'amber'};
 const latest=docs.slice().sort((a,b)=>String(b.modificatLa||'').localeCompare(String(a.modificatLa||''))||String(b.id).localeCompare(String(a.id)))[0];
 const state=signatureState(latest,rows);
 return {label:SIGNATURE_LABELS[state]||SIGNATURE_LABELS.unverified,tone:state==='bilateral'?'green':'amber',latest};
}
function invoiceDocumentState(e,docs,ready){
 if(ready===false)return {label:'Registru indisponibil',tone:'amber'};
 if(e.invoiceSent)return {label:docs.length?'Transmisă (contract)':'Transmisă · PDF lipsă',tone:docs.length?'green':'amber'};
 if(!docs.length)return {label:'Factură PDF lipsă',tone:'amber'};
 if(docs.every(x=>x.numar&&actualDate(x.dataFactura)))return {label:'Emisă · transmitere neînregistrată',tone:'blue'};
 return {label:'PDF încărcat · date de verificat',tone:'amber'};
}
function paymentDocumentState(r,ready){
 if(!ready)return {label:'Registru indisponibil',tone:'amber'};
 if(!r.received)return r.contract===0?{label:'Contract zero · fără încasare',tone:'neutral'}:{label:'Încasare neconfirmată',tone:'amber'};
 if(r.contract===null)return {label:'Încasare fără valoare contractuală',tone:'amber'};
 if(r.received>r.contract)return {label:'Încasat peste contract',tone:'amber'};
 return r.received===r.contract?{label:'Încasat integral',tone:'green'}:{label:'Încasat parțial',tone:'blue'};
}
function programDocumentState(e,events){
 if(e.arhivat==='DA')return {label:'Arhivat',tone:'neutral',conflicts:[]};
 if(e.status==='Anulat')return {label:'Anulat',tone:'neutral',conflicts:[]};
 if(holdExpired(e))return {label:'HOLD expirat',tone:'amber',conflicts:[]};
 const root=x=>x.sharedContractId||x.id;
 const clashes=events.filter(o=>o.id!==e.id&&o.arhivat!=='DA'&&o.status!=='Anulat'&&!holdExpired(o)&&actualDate(o.data)&&actualDate(e.data)&&actualTime(o.start)&&actualTime(e.start)&&(e.spatiu===o.spatiu||[e.spatiu,o.spatiu].includes('Toată locația'))).filter(o=>{
  const shared=root(e)===root(o)&&e.data===o.data&&e.spatiu===o.spatiu;
  const [a,b]=eventInterval(e,shared),[c,d]=eventInterval(o,shared);
  return a<d&&c<b;
 });
 return {label:(e.status||'Stare necompletată')+(clashes.length?' · posibilă suprapunere':''),tone:clashes.length?'red':e.status==='Confirmat'?'green':'amber',conflicts:clashes};
}
