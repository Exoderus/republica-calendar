/* Bar coverage — derived rotation, isolated exceptions; never mutates event or task records. */
const BAR_CHANGE_DATE='2026-12-09';
const BAR_NEW_ROTATION='2027-01-04';
const BAR_NAMES=['Matei Jr','Mara','Darius','Mihai'];
const BAR_HISTORICAL_NAMES=['Veronica','Raluca','Mara','Matei Jr','Alina','Darius','Mihai'];
const barCoverNames=d=>d<BAR_CHANGE_DATE?BAR_HISTORICAL_NAMES:BAR_NAMES;
const barUi={month:'',day:''};
const barCycle=(d,anchor)=>((Math.round((Date.parse(d+'T00:00:00Z')-Date.parse(anchor+'T00:00:00Z'))/86400000)%4)+4)%4;
const barOwner=d=>d>=BAR_NEW_ROTATION?(barCycle(d,BAR_NEW_ROTATION)<2?'Silviu':'Veronica'):(barCycle(d,'2026-12-03')<2?'Veronica':d<BAR_CHANGE_DATE?'Raluca':'');
const barBaseStart=d=>d>=BAR_NEW_ROTATION?'10:00':'08:00';
const barOwnerNames=d=>d>=BAR_NEW_ROTATION?['Veronica','Silviu']:d<BAR_CHANGE_DATE?['Veronica','Raluca']:['Veronica'];
// Earlier imported rotation records remain in the sheet for audit, but must not be counted as extra support.
const barImportedBase=r=>String(r.id||'').startsWith('BAR-261221-')&&r.kind==='support'&&r.status==='accepted'&&!r.eventId&&r.dateFrom>=BAR_NEW_ROTATION&&r.dateFrom===r.dateTo&&r.start==='10:00'&&r.end==='22:00'&&r.cover===barOwner(r.dateFrom);
const barApplicable=(r,d)=>r.dateFrom<=d&&d<=r.dateTo&&(r.kind!=='absence'||barOwner(d)===r.owner);
const barRows=d=>(S.data.bar?.rows||[]).filter(r=>!barImportedBase(r)&&barApplicable(r,d)&&r.status!=='cancelled');
const barIsClosed=(d,rows=barRows(d))=>rows.some(r=>r.kind==='closed'&&r.status==='accepted'&&barApplicable(r,d));
function barMonthStats(days){const out={Veronica:0,Silviu:0,Raluca:0,closed:0,uncovered:0};for(const d of days){if(barIsClosed(d))out.closed++;else{const owner=barOwner(d);out[owner||'uncovered']++;}}return out;}
const barHours=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
const barTime=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const barIsLive=r=>r.kind!=='availability'&&!['declined','cancelled'].includes(r.status)&&r.eventState!=='review';
function barCoverage(d,rows){
 const applicable=rows.filter(r=>!barImportedBase(r)&&barApplicable(r,d)&&(r.kind==='absence'&&r.status!=='cancelled'||barIsLive(r)));
 if(barIsClosed(d,applicable))return {closed:true,segments:[],gap:0,pending:0};
 const points=[...new Set(['08:00',barBaseStart(d),'22:00',...applicable.flatMap(r=>[r.start,r.end])])].sort();
 const segments=points.slice(0,-1).map((start,i)=>{
  const end=points[i+1],here=applicable.filter(r=>r.start<=start&&r.end>=end),absent=here.some(r=>r.kind==='absence');
  const confirmed=here.filter(r=>barIsLive(r)&&r.cover&&r.status==='accepted'&&r.eventState!=='tentative'),pending=here.filter(r=>barIsLive(r)&&r.cover&&(r.status==='pending'||r.eventState==='tentative'));
  const people=[...new Set([...(absent||!barOwner(d)||start<barBaseStart(d)?[]:[barOwner(d)]),...confirmed.map(r=>r.cover)])];
  return {start,end,people,pending:[...new Set(pending.map(r=>r.cover))].filter(p=>!people.includes(p))};
 });
 return {closed:false,segments,gap:segments.filter(x=>!x.people.length&&!x.pending.length).reduce((n,x)=>n+barHours(x.end)-barHours(x.start),0),pending:segments.filter(x=>!x.people.length&&x.pending.length).reduce((n,x)=>n+barHours(x.end)-barHours(x.start),0)};
}
// One shared source of daily physical coverage; event links describe why support was scheduled, not who is physically at the bar.
function barPresenceHtml(coverage,eventStart=''){
 if(coverage.closed)return '<p>Bar închis</p>';
 return coverage.segments.map(s=>'<div class="bar-row"><div><b>'+esc(s.start+'–'+s.end)+'</b>'+(eventStart&&s.start<=eventStart&&eventStart<s.end?'<small>La începutul evenimentului</small>':'')+'</div><span>'+esc(s.people.join(', ')||'Nicio persoană confirmată')+'</span>'+(s.pending.length?'<small>'+esc('În așteptare: '+s.pending.join(', '))+'</small>':'')+'</div>').join('');
}
function barEventPresenceHtml(e,rows){
 const coverage=barCoverage(e.data,rows);
 const traffic=barTrafficIntervals(e.data,coverage).filter(x=>x.eventIds.includes(e.id));
 return '<h4>Personal bar</h4><p>Prezență în ziua evenimentului · program bar 08:00–22:00</p>'+barPresenceHtml(coverage,e.start||'')+(traffic.length?'<h4>Necesar în intervalele aglomerate</h4>'+traffic.map(barTrafficDetail).join(''):barEventTrafficHtml(e));
}
function barEvents(d){return activeEvents().filter(e=>e.data===d&&!holdExpired(e));}
function barDisplayEvents(d){return activeEvents().filter(e=>!isBlock(e)&&eventCoversDay(e,d)&&optState(e)!=='expired');}
function barDailyTraffic(d){return estimatedTraffic(barDisplayEvents(d).filter(e=>!e.dataSfarsit||e.dataSfarsit===e.data));}
// Attendance is a shared physical load across overlapping public-facing events.
const barMinimum=n=>n>200?3:n>=80?2:1;
const barRecommended=n=>n>400?4:barMinimum(n);
function barTrafficIntervals(d,coverage,events=barEvents(d)){
 if(coverage.closed)return [];
 const windows=events.filter(e=>e.data===d&&!e._montaj&&e.status!=='Anulat'&&!holdExpired(e)&&optState(e)!=='expired'&&!isBlock(e)&&!/^Liber(?:\s|$)/i.test(e.tip||'')&&(!e.dataSfarsit||e.dataSfarsit===e.data)&&e.start&&e.start<'22:00').map(e=>{
  const start=Math.max(480,barHours(e.acces||e.start)-60),rawEnd=barHours(e.sfarsit||e.start),end=Math.min(1320,(rawEnd<barHours(e.start)?1440:rawEnd)+30);
  return {e,start,end,n:estimatedPeople(e)};
 }).filter(x=>x.end>x.start);
 const points=[...new Set([...windows.flatMap(w=>[w.start,w.end]),...coverage.segments.flatMap(s=>[barHours(s.start),barHours(s.end)])])].sort((a,b)=>a-b);
 return points.slice(0,-1).flatMap((start,i)=>{
  const end=points[i+1],over=windows.filter(w=>w.start<end&&w.end>start);if(!over.length||over.every(w=>w.n===null))return [];
  const n=over.reduce((sum,w)=>sum+(w.n??0),0),need=barMinimum(n),recommended=barRecommended(n),seg=coverage.segments.find(s=>barHours(s.start)<=start&&barHours(s.end)>=end),confirmed=seg?.people.length||0,pending=seg?.pending.length||0;
  return [{start:barTime(start),end:barTime(end),n,need,recommended,confirmed,pending,planned:confirmed+pending,deficit:Math.max(0,need-confirmed),advisory:confirmed<recommended&&recommended>need,missing:over.some(w=>w.n===null),tentative:over.some(w=>w.e.status!=='Confirmat'),eventIds:over.map(w=>w.e.id)}];
 });
}
function barDemand(d,coverage){return barTrafficIntervals(d,coverage).filter(x=>x.deficit||x.advisory);}
function barTrafficSummary(intervals){
 if(!intervals.length)return null;
 const score=x=>x.deficit?2:x.advisory?1:0;
 const worst=intervals.slice().sort((a,b)=>score(b)-score(a)||b.deficit-a.deficit||b.recommended-a.recommended||b.n-a.n||a.confirmed-b.confirmed)[0];
 return {...worst,advisory:intervals.some(x=>x.advisory),missing:intervals.some(x=>x.missing),tentative:intervals.some(x=>x.tentative),level:worst.deficit?'red':worst.advisory?'amber':'green'};
}
function barTrafficLabel(x){return x.deficit?'Personal insuficient':x.advisory?'Suport recomandat':'Personal suficient';}
function barTrafficDescription(x){return x.start+'–'+x.end+' · '+x.n+' participanți estimați simultan · '+x.confirmed+'/'+x.need+' confirmați'+(x.pending?' · '+x.pending+' în așteptare':'')+(x.deficit?' · încă '+x.deficit+' necesari':'')+(x.advisory?' · suport suplimentar recomandat (4 persoane)':'')+(x.missing?' · estimări incomplete':'')+(x.tentative?' · include opțiuni':'');}
function barTrafficBadge(x,compact=false){if(!x)return '';return '<span class="bar-traffic '+x.level+(compact?' compact':'')+'" title="'+esc(barTrafficLabel(x)+' · '+barTrafficDescription(x))+'" aria-label="'+esc(barTrafficLabel(x)+' · '+barTrafficDescription(x))+'">'+esc((x.level==='green'?'':'⚠ ')+(compact?'Bar '+x.confirmed+'/'+x.need+' · '+x.n+' p'+(x.advisory?' + rec.':''):barTrafficLabel(x)+' · '+x.confirmed+'/'+x.need+' confirmați'))+'</span>';}
function barTrafficDetail(x){return '<div class="bar-traffic-detail '+(x.deficit?'red':x.advisory?'amber':'green')+'"><b>'+esc(x.start+'–'+x.end+' · '+x.n+' participanți estimați simultan')+'</b><p>'+esc(barTrafficLabel(x)+' · '+x.confirmed+'/'+x.need+' confirmați'+(x.deficit?' · încă '+x.deficit+' necesari':''))+'</p>'+(x.pending?'<small>'+esc(x.pending+' în așteptare (nu sunt confirmați)')+'</small>':'')+(x.advisory?'<small>Suport suplimentar recomandat: 4 persoane în total.</small>':'')+(x.missing||x.tentative?'<small>'+esc([x.missing?'Estimări incomplete':'',x.tentative?'Include rezervări provizorii':''].filter(Boolean).join(' · '))+'</small>':'')+'</div>';}
function barEventTraffic(e,intervals){
 if(!e||!S.data.bar?.ready||e._montaj||e.status==='Anulat'||isBlock(e)||holdExpired(e)||e.data<'2026-12-03'||e.data>'2027-12-31'||e._originalData||e.dataSfarsit&&e.dataSfarsit>e.data)return null;
 const list=intervals||barTrafficIntervals(e.data,barCoverage(e.data,barRows(e.data)));
 return barTrafficSummary(list.filter(x=>x.eventIds.includes(e.id)));
}
function barEventTrafficHtml(e,compact=false,intervals){
 if(!e||!S.data.bar?.ready||e._montaj||e.status==='Anulat'||isBlock(e)||holdExpired(e)||/^Liber(?:\s|$)/i.test(e.tip||'')||e.data<'2026-12-03'||e.data>'2027-12-31')return '';
 const x=barEventTraffic(e,intervals),n=estimatedPeople(e);
 if(compact)return barTrafficBadge(x,true);
 if(e._originalData||e.dataSfarsit&&e.dataSfarsit>e.data)return '<div class="bar-event-traffic"><small>Bar · estimarea evenimentului multizile nu reprezintă traficul zilnic.</small></div>';
 return '<div class="bar-event-traffic"><small>'+esc(n===null?'Bar · estimare participanți lipsă':'Bar · '+n+' participanți estimați')+'</small>'+barTrafficBadge(x)+(x&&x.advisory?'<small>Suport suplimentar recomandat</small>':'')+(x&&x.missing?'<small>Estimări suprapuse incomplete</small>':'')+'</div>';
}
function barOtherDuty(date,person,start,end){
 return barEvents(date).filter(e=>[e.responsabil,e.deschide,e.inchide,e.probaResponsabil].some(p=>String(p||'').toLowerCase().replace(/\./g,'')===person.toLowerCase().replace(/\./g,''))&&e.start<end&&(e.sfarsit||'22:00')>start);
}
function barStatus(r){return r.eventState==='review'?'De revizuit':r.eventState==='tentative'?'Provizoriu · '+({accepted:'acceptat',pending:'așteaptă răspuns',declined:'refuzat',unassigned:'neatribuit'}[r.status]||r.status):({accepted:'Confirmat',pending:'Așteaptă confirmare',declined:'Refuzat',unassigned:'Neacoperit'}[r.status]||r.status);}
function barLabel(r){return r.kind==='closed'?'Bar închis':r.kind==='absence'?'Absență / înlocuire':'Suport suplimentar';}
function barCanRequest(){return !S.data.user.readonly&&(isManager()||S.data.bar?.canRequest===true);}
function barCanOffer(){return BAR_NAMES.includes(S.data.bar?.own)&&!S.data.user.readonly;}
function barOfferButton(date){return barCanOffer()?'<button class="btn pri" data-bar-offer-date="'+esc(date)+'">+ Anunță disponibilitatea</button>':'';}
function barOfferRow(r,actions){
 const mine=S.data.bar?.own===r.cover&&!S.data.user.readonly,offered=r.status==='offered';
 const btn=(mode,label,style)=>'<button class="btn '+style+'" data-bar-offer-mode="'+mode+'" data-bar-offer-id="'+esc(r.id)+'">'+label+'</button>';
 return '<div class="bar-row"><div><strong>Disponibilitate · '+esc(r.cover)+'</strong> '+cap(offered?'Așteaptă aprobarea':'Neaprobată',offered?'amber':'red')+'<small>'+esc(r.dateFrom+' · '+r.start+'–'+r.end)+'</small></div><div class="bar-actions">'+(actions&&offered?(isManager()?btn('approve','Aprobă','pri')+btn('reject','Nu aprob','sec'):'')+(mine?btn('withdraw','Retrage','sec'):''):'')+'</div></div>';
}
function barOfferPanel(){
 const rows=(S.data.bar.rows||[]).filter(r=>r.kind==='availability'&&r.status==='offered'&&r.dateFrom>=S.data.now&&(isManager()||r.cover===S.data.bar.own)).sort((a,b)=>(a.dateFrom+a.start).localeCompare(b.dateFrom+b.start));
 if(!isManager()&&!barCanOffer())return '';
 return '<section class="ops-panel"><div class="panel-top"><div><h2>Disponibilități'+(isManager()?' de aprobat':' anunțate de mine')+'</h2><p>Nu sunt ture confirmate până la aprobarea managerului.</p></div>'+barOfferButton(S.data.now)+'</div>'+(rows.map(r=>barOfferRow(r,true)).join('')||blank('Nicio disponibilitate în așteptare.'))+'</section>';
}
function openBarOffer(date,returnDay=false){
 if(!barCanOffer())return;
 const min=S.data.now>'2026-12-03'?S.data.now:'2026-12-03';
 openSheet('<div class="sheet-heading"><h3>Anunță disponibilitatea la bar</h3></div><p>Managerul aprobă înainte să apari în prezența confirmată.</p><label>Ziua</label><input id="barOfferDate" type="date" min="'+esc(min)+'" max="2027-12-31" value="'+esc(date<min?min:date)+'"><div class="row2"><div><label>De la ora</label><input type="time" id="barOfferStart" value="16:00"></div><div><label>Până la ora</label><input type="time" id="barOfferEnd" value="22:00"></div></div><div class="actions">'+action('barOfferSubmit','Anunță disponibilitatea','pri')+action('barOfferBack','Renunță')+'</div>');
 $('barOfferBack').onclick=()=>returnDay?openBarDay(date):closeSheet();
 $('barOfferSubmit').onclick=()=>{const day=$('barOfferDate').value,start=$('barOfferStart').value,end=$('barOfferEnd').value;if(!day||day<min||day>'2027-12-31'||!start||!end||start<'08:00'||end>'22:00'||start>=end){toast('Verifică ziua și intervalul.');return;}perform('bar_offer',{mode:'submit',date:day,start,end},x=>{S.data.bar=x.bar;closeSheet();barUi.day=day;barUi.month=day.slice(0,7);setView('ture');openBarDay(day);toast('Disponibilitate trimisă spre aprobare');});};
}
function barRowHtml(r,actions=true){
 if(r.kind==='availability')return barOfferRow(r,actions);
 const event=S.data.events.find(e=>e.id===r.eventId),mine=S.data.bar?.own===r.cover&&!S.data.user.readonly;
 return '<div class="bar-row"><div><strong>'+esc(barLabel(r))+'</strong> '+cap(barStatus(r),r.eventState==='review'||r.status==='declined'||r.status==='unassigned'?'red':r.status==='accepted'&&r.eventState!=='tentative'?'green':'amber')+'<small>'+esc(r.dateFrom+(r.dateTo!==r.dateFrom?' – '+r.dateTo:'')+' · '+r.start+'–'+r.end+(r.owner?' · '+r.owner:'')+(r.cover?' → '+r.cover:'')+(event?' · '+shown(event.titlu):'')+(r.requestedBy?' · Solicitat de '+r.requestedBy:''))+'</small>'+(r.cover&&isManager()&&barOtherDuty(barUi.day||r.dateFrom,r.cover,r.start,r.end).length?'<small>⚠ Posibil conflict cu responsabilități la eveniment; verifică.</small>':'')+'</div><div class="bar-actions">'+(actions&&mine&&r.eventState!=='review'&&r.status!=='accepted'?'<button class="btn pri" data-bar-reply="accepted" data-bar-id="'+esc(r.id)+'">Confirm</button>':'')+(actions&&mine&&r.eventState!=='review'&&r.status!=='declined'?'<button class="btn sec" data-bar-reply="declined" data-bar-id="'+esc(r.id)+'">Indisponibil</button>':'')+(actions&&isManager()?'<button class="btn sec" data-bar-edit="'+esc(r.id)+'">Modifică</button><button class="btn sec" data-bar-cancel="'+esc(r.id)+'">Anulează</button>':'')+'</div></div>';
}
function barBind(root,daySheet=false){
 root.querySelectorAll('[data-bar-offer-date]').forEach(b=>b.onclick=()=>openBarOffer(b.dataset.barOfferDate,daySheet));
 root.querySelectorAll('[data-bar-offer-mode]').forEach(b=>b.onclick=()=>{const r=S.data.bar.rows.find(x=>x.id===b.dataset.barOfferId);if(!r)return;perform('bar_offer',{mode:b.dataset.barOfferMode,id:r.id,revision:r.revision},x=>{S.data.bar=x.bar;render();if(daySheet)openBarDay(barUi.day);toast('Disponibilitate actualizată');});});
 root.querySelectorAll('[data-bar-edit]').forEach(b=>b.onclick=()=>openBarForm(barUi.day,S.data.bar.rows.find(r=>r.id===b.dataset.barEdit),null,daySheet));
 root.querySelectorAll('[data-bar-reply],[data-bar-cancel]').forEach(b=>b.onclick=()=>{
  const id=b.dataset.barId||b.dataset.barCancel,r=S.data.bar.rows.find(x=>x.id===id);if(!r)return;
  if(b.dataset.barCancel&&!confirm('Anulezi alocarea? Istoricul rămâne în registru.'))return;
  perform(b.dataset.barCancel?'bar_cancel':'bar_reply',{id,revision:r.revision,status:b.dataset.barReply},x=>{S.data.bar=x.bar;render();if(daySheet)openBarDay(barUi.day);toast('Program actualizat');});
 });
 root.querySelectorAll('[data-bar-go]').forEach(b=>b.onclick=()=>{barUi.day=b.dataset.barGo;barUi.month=barUi.day.slice(0,7);setView('ture');openBarDay(barUi.day);});
}
function renderBar(){
 const d=S.data,root=$('view');
 if(!d.bar?.ready){root.innerHTML=panelHeader('Echipă & Ture','Registru separat de evenimente')+blank(d.bar?.error||'Modulul așteaptă instalarea securizată a registrului TureBar pe server. Calendarul existent nu a fost modificat.');return;}
 const min='2026-12',max='2027-12';
 if(!barUi.month)barUi.month=[min,d.now.slice(0,7),max].sort()[1];
 if(!barUi.day||!barUi.day.startsWith(barUi.month))barUi.day=d.now.startsWith(barUi.month)&&d.now>='2026-12-03'?d.now:barUi.month+(barUi.month===min?'-03':'-01');
 const [y,m]=barUi.month.split('-').map(Number),count=new Date(Date.UTC(y,m,0)).getUTCDate(),offset=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7;
 const days=Array.from({length:count},(_,i)=>barUi.month+'-'+String(i+1).padStart(2,'0')).filter(x=>x>='2026-12-03');
 const selected=barUi.day,stats=barMonthStats(days);
 const monthOpts=Array.from({length:13},(_,i)=>{const date=new Date(Date.UTC(2026,11+i,1));const value=date.toISOString().slice(0,7);return '<option value="'+value+'" '+(value===barUi.month?'selected':'')+'>'+esc(date.toLocaleDateString('ro-RO',{month:'long',year:'numeric',timeZone:'UTC'}))+'</option>';}).join('');
 const cells=Array.from({length:offset+count},(_,i)=>{const n=i-offset+1;if(n<1)return '<span></span>';const date=barUi.month+'-'+String(n).padStart(2,'0');if(date<'2026-12-03')return '<span class="bar-cell disabled">'+n+'</span>';const r=barRows(date),c=barCoverage(date,r),risk=barTrafficSummary(barTrafficIntervals(date,c)),ev=barDisplayEvents(date),traffic=barDailyTraffic(date);return '<button class="bar-cell '+(c.closed?'closed':barOwner(date)==='Veronica'?'veronica':barOwner(date)==='Silviu'?'silviu':barOwner(date)?'raluca':'no-owner')+(date===selected?' selected':'')+'" data-bar-day="'+date+'"><b>'+n+'</b><span>'+esc(c.closed?'Închis':barOwner(date)||'Fără barman permanent')+'</span>'+ (!c.closed&&r.some(x=>x.cover&&barIsLive(x))?'<small class="bar-cell-help">+'+esc([...new Set(r.filter(x=>x.cover&&barIsLive(x)).map(x=>x.cover))].join(', '))+'</small>':'')+'<small>'+esc(c.closed?'':c.gap?'⚠ Neacoperit':c.pending?'◷ Așteaptă':risk&&risk.level!=='green'?'':r.filter(x=>x.kind!=='availability').length?r.filter(x=>x.kind!=='availability').length+' alocări':r.some(x=>x.kind==='availability'&&x.status==='offered')?'◷ Disponibilitate':ev.length?ev.length+' ev.':'')+'</small>'+(!c.closed&&risk?barTrafficBadge(risk)+(risk.advisory&&risk.deficit?'<small class="bar-recommend">+ suplimentare recomandată</small>':''):'')+(!c.closed&&ev.length?'<small>'+esc((traffic.known?traffic.total+' pers. estimate':'')+(traffic.missing?(traffic.known?' · ':'')+traffic.missing+' fără estimare':'')+(ev.some(e=>e.dataSfarsit&&e.dataSfarsit>e.data)?' · multizile':'')||'')+'</small>':'')+'</button>';}).join('');
 root.innerHTML=panelHeader('Echipă & Ture',barUi.month<'2027-01'?'Veronica · rotație 2/2 · rezervă în celelalte zile · 08:00–22:00':'Din 4 ianuarie: Silviu / Veronica · 2/2 · 10:00–22:00; deschidere 08:00–10:00 conform alocărilor',isManager()?action('barNew','+ Alocare / excepție','pri'):'')+
 '<section class="ops-panel"><div class="panel-top"><div><h2>Calendar bar</h2><p>'+stats.Veronica+' zile Veronica · '+(barUi.month>='2027-01'?stats.Silviu+' zile Silviu · ':stats.Raluca+' zile Raluca (istoric) · ')+stats.closed+' zile închis · '+stats.uncovered+' zile fără barman permanent</p></div><select id="barMonth" aria-label="Lună">'+monthOpts+'</select></div><div class="bar-grid">'+['Lu','Ma','Mi','Jo','Vi','Sâ','Du'].map(x=>'<span class="bar-weekday">'+x+'</span>').join('')+cells+'</div></section>'+barOfferPanel();
 $('barMonth').onchange=e=>{barUi.month=e.target.value;barUi.day='';renderBar();};
 root.querySelectorAll('[data-bar-day]').forEach(b=>b.onclick=()=>{barUi.day=b.dataset.barDay;renderBar();openBarDay(barUi.day);});
 if($('barNew'))$('barNew').onclick=()=>openBarForm(selected);
 bindNav(root);barBind(root);
}
function openBarDay(selected){
 barUi.day=selected;
 const rows=barRows(selected),coverage=barCoverage(selected,rows),demand=barTrafficIntervals(selected,coverage),events=barDisplayEvents(selected),traffic=barDailyTraffic(selected);
 const html=
 '<section class="ops-panel bar-day-panel"><div class="panel-top"><div><h3>'+esc(longDate(selected))+'</h3><p>'+esc(coverage.closed?'Zi liberă · bar închis':'Tură permanentă: '+(barOwner(selected)||'Fără barman permanent'))+'</p></div>'+cap(coverage.closed?'Închis':coverage.gap?'Neacoperit · '+coverage.gap+' min':coverage.pending?'Confirmare în așteptare · '+coverage.pending+' min':'Acoperire de bază confirmată',coverage.gap?'red':coverage.pending?'amber':'green')+'</div>'+(barCanRequest()&&!coverage.closed?'<div class="bar-day-actions"><button class="btn pri" id="barDaySupport">+ Solicită suport</button>'+(isManager()&&barOwner(selected)?'<button class="btn sec" id="barDayException">Absență / zi liberă</button>':'')+'</div>':'')+(coverage.closed?'':barOfferButton(selected))+'<h4>Prezență pe intervale</h4>'+
 barPresenceHtml(coverage)+
 '<h3>Excepții și alocări</h3>'+(rows.map(r=>barRowHtml(r)).join('')||blank('Nicio excepție.'))+
 '<h3>Evenimente și trafic</h3>'+ (events.length?'<div class="suggested"><b>'+esc(traffic.known?traffic.total+' persoane estimate cumulat':'Nicio estimare zilnică disponibilă')+'</b>'+ (events.some(e=>e.status==='Opțiune')?'<p>Include rezervări provizorii.</p>':'')+ (traffic.missing?'<p>'+esc(traffic.missing+' evenimente fără estimare; totalul este incomplet.')+'</p>':'')+'</div>':'')+ (events.map(e=>'<div class="bar-row"><button class="text-btn" data-event="'+esc(e.id)+'">'+esc(shown(e.titlu))+'</button><small>'+esc((e.data===selected?e.start:'În desfășurare')+' · '+estimateLabel(e)+(e.dataSfarsit&&e.dataSfarsit>e.data?' (total eveniment, nu pe zi)':'')+' · '+e.status)+'</small>'+(barCanRequest()&&!coverage.closed&&e.data===selected?'<button class="btn sec" data-bar-event="'+esc(e.id)+'">+ Suport</button>':'')+'</div>').join('')||blank('Niciun eveniment.'))+
 demand.map(barTrafficDetail).join('')+'</section><div class="actions"><button class="btn sec" id="barDayClose">Închide ziua</button></div>';
 openSheet(html,true);
 const root=$('sheet');
 if($('barDaySupport'))$('barDaySupport').onclick=()=>openBarForm(selected,{kind:'support',dateFrom:selected,dateTo:selected,start:'08:00',end:'22:00',owner:'',cover:'',eventId:''},null,true);
 if($('barDayException'))$('barDayException').onclick=()=>openBarForm(selected,null,null,true);
 $('barDayClose').onclick=closeSheet;
 root.querySelectorAll('[data-bar-event]').forEach(b=>b.onclick=()=>openBarForm(selected,null,S.data.events.find(e=>e.id===b.dataset.barEvent),true));
 bindNav(root);barBind(root,true);
}
function openBarRequest(date,event=null){
 const people=barCoverNames(date).filter(n=>(S.data.bar.available||[]).includes(n));
 const start=event?barTime(Math.max(480,Math.min(1260,barHours(event.start)-60))):'08:00';
 const end=event?barTime(Math.min(1320,Math.max(barHours(start)+30,barHours(event.sfarsit||event.start)+30))):'22:00';
 openSheet('<div class="sheet-heading"><h3>Solicită suport bar</h3></div><p>'+esc(longDate(date)+(event?' · '+shown(event.titlu):''))+'</p><label>Persoane solicitate</label><div id="barRequestPeople">'+people.map(n=>'<label class="bar-person-choice"><input type="checkbox" value="'+esc(n)+'"> '+esc(n)+'</label>').join('')+'</div><div class="row2"><div><label>De la ora</label><input id="barRequestStart" type="time" value="'+start+'"></div><div><label>Până la ora</label><input id="barRequestEnd" type="time" value="'+end+'"></div></div><p class="hint">Prezența se confirmă numai după acceptarea solicitării.</p><div class="actions">'+action('barRequestSend','Trimite solicitarea','pri')+action('barRequestBack','Renunță')+'</div>');
 $('barRequestBack').onclick=()=>openBarDay(date);
 $('barRequestSend').onclick=()=>{const covers=[...$('barRequestPeople').querySelectorAll('input:checked')].map(e=>e.value),start=$('barRequestStart').value,end=$('barRequestEnd').value;if(!covers.length||!start||!end||start<'08:00'||end>'22:00'||start>=end){toast('Selectează persoane și un interval valid.');return;}perform('bar_save',{row:{kind:'support',dateFrom:date,dateTo:date,start,end,covers,eventId:event?.id||'',confirmed:false}},x=>{S.data.bar=x.bar;barUi.day=date;barUi.month=date.slice(0,7);closeSheet();setView('ture');openBarDay(date);toast('Solicitare trimisă · așteaptă răspuns');});};
}
function openBarForm(date,r=null,event=null,returnDay=false){
 if(!barCanRequest()||!S.data.bar?.ready)return;
 if(!isManager()){if(!r?.id)openBarRequest(date,event);return;}
 r=r||{kind:event||!barOwner(date)?'support':'absence',dateFrom:date,dateTo:date,start:event?barTime(Math.max(480,Math.min(1260,barHours(event.start)-60))):'08:00',end:event?barTime(Math.min(1320,Math.max(540,barHours(event.sfarsit||event.start)+(event.sfarsit&&event.sfarsit<event.start?1440:0)+30))):'22:00',owner:barOwner(date),cover:'',eventId:event?.id||''};
 const p=r;
 openSheet('<div class="sheet-heading"><h3>'+esc(p.id?'Modifică alocarea':'Alocare / excepție bar')+'</h3></div><label>Tip</label><select id="barKind">'+[['absence','Absență / înlocuire'],['support','Suport suplimentar'],['closed','Bar închis']].map(([v,n])=>'<option value="'+v+'" '+(v===p.kind?'selected':'')+'>'+n+'</option>').join('')+'</select><div class="row2"><div><label>De la data</label><input id="barFrom" type="date" min="2026-12-03" max="2027-12-31" value="'+esc(p.dateFrom)+'"></div><div><label>Până la data (inclusiv)</label><input id="barTo" type="date" min="2026-12-03" max="2027-12-31" value="'+esc(p.dateTo)+'"></div></div><div class="row2" id="barTimes"><div><label>De la ora</label><input type="time" id="barStart" value="'+esc(p.start)+'"></div><div><label>Până la ora</label><input type="time" id="barEnd" value="'+esc(p.end)+'"></div></div><div id="barOwnerBox"><label>Barman absent (doar zilele sale de tură)</label><select id="barOwner">'+dropdown(barOwnerNames(p.dateFrom),p.owner)+'</select></div><div id="barCoverBox"><label>Persoana alocată</label><select id="barCover"><option value="">Decidem ulterior</option>'+dropdown([...new Set([...barCoverNames(p.dateFrom),...(p.cover?[p.cover]:[])])],p.cover)+'</select><div id="barMulti" hidden><div class="bar-multi">'+barCoverNames(p.dateFrom).map(n=>'<label class="bar-person-choice"><input type="checkbox" data-bar-cover value="'+esc(n)+'"> '+esc(n)+'</label>').join('')+'</div><p class="hint">Bifează una sau mai multe persoane. Pentru ore diferite, adaugă sau modifică alocările individual.</p></div><div id="barConfirmBox"><label>Starea prezenței</label><select id="barConfirmed"><option value="no">Planificat · așteaptă confirmare</option><option value="yes" '+(p.status==='accepted'?'selected':'')+'>Prezență confirmată de manager</option></select></div><p class="hint">Confirmarea în cont este disponibilă pentru membrii activi: '+esc((S.data.bar.available||[]).join(', ')||'niciun cont asociat')+'.</p></div><div id="barEventBox"><label>Eveniment (opțional)</label><select id="barEvent"><option value="">Independent</option>'+activeEvents().filter(e=>e.data===p.dateFrom||e.id===p.eventId).map(e=>'<option value="'+esc(e.id)+'" '+(e.id===p.eventId?'selected':'')+'>'+esc(shown(e.titlu)+' · '+e.data)+'</option>').join('')+'</select></div><div class="actions">'+action('barSave','Salvează','pri')+action('barBack','Renunță')+'</div>');
 const sync=()=>{const k=$('barKind').value;$('barOwnerBox').hidden=k!=='absence';$('barCoverBox').hidden=k==='closed';$('barTimes').hidden=k==='closed';$('barEventBox').hidden=k!=='support';const multi=k==='support'&&!p.id;$('barMulti').hidden=!multi;$('barCover').hidden=multi;$('barConfirmBox').hidden=k==='closed';};
 $('barKind').onchange=sync;sync();$('barFrom').onchange=()=>{if($('barTo').value<$('barFrom').value)$('barTo').value=$('barFrom').value;const cover=$('barCover').value,owner=$('barOwner').value,choices=barCoverNames($('barFrom').value);$('barCover').innerHTML='<option value="">Decidem ulterior</option>'+dropdown(choices,cover);$('barOwner').innerHTML=dropdown(barOwnerNames($('barFrom').value),owner);$('barMulti').querySelector('.bar-multi').innerHTML=choices.map(n=>'<label class="bar-person-choice"><input type="checkbox" data-bar-cover value="'+esc(n)+'"> '+esc(n)+'</label>').join('');const value=$('barEvent').value;$('barEvent').innerHTML='<option value="">Independent</option>'+activeEvents().filter(e=>e.data===$('barFrom').value).map(e=>'<option value="'+esc(e.id)+'">'+esc(shown(e.titlu))+'</option>').join('');$('barEvent').value=value;};
 $('barBack').onclick=()=>returnDay?openBarDay(date):closeSheet();$('barSave').onclick=()=>{const kind=$('barKind').value,row={id:p.id,revision:p.revision,kind,dateFrom:$('barFrom').value,dateTo:$('barTo').value,start:kind==='closed'?'08:00':$('barStart').value,end:kind==='closed'?'22:00':$('barEnd').value,owner:kind==='absence'?$('barOwner').value:'',cover:kind==='closed'?'':$('barCover').value,eventId:kind==='support'?$('barEvent').value:'',confirmed:$('barConfirmed').value==='yes'};if(kind==='support'&&!p.id){row.cover='';row.covers=[...$('barMulti').querySelectorAll('input:checked')].map(e=>e.value);if(!row.covers.length){toast('Bifează cel puțin o persoană.');return;}}perform('bar_save',{row},x=>{S.data.bar=x.bar;barUi.day=row.dateFrom;barUi.month=row.dateFrom.slice(0,7);closeSheet();setView('ture');openBarDay(row.dateFrom);toast('Alocare salvată');});};
}
function barPersonalPanel(root,home){
 if(!S.data.bar?.ready)return;
 const d=S.data.now,own=S.data.bar.own,rows=S.data.bar.rows.filter(r=>!barImportedBase(r)&&r.cover===own&&own&&r.dateTo>=d&&r.status!=='cancelled').sort((a,b)=>a.dateFrom.localeCompare(b.dateFrom));
 const upcoming=Array.from({length:7},(_,i)=>addDaysIso(d,i)).filter(x=>x>='2026-12-03'&&x<='2027-12-31');
 const panel=document.createElement('section');panel.className='ops-panel';
 if(home&&upcoming.length){const c=barCoverage(d,barRows(d)),risks=upcoming.filter(x=>{const c=barCoverage(x,barRows(x));return !c.closed&&(c.gap||c.pending||barDemand(x,c).length||barDailyTraffic(x).missing);});
  panel.innerHTML='<div class="panel-top"><div><h2>Bar · Astăzi</h2><p>'+esc(c.closed?'Închis':barOwner(d)?barOwner(d)+' · rotație de bază':'Fără barman permanent')+' · '+esc(c.gap?'Interval neacoperit':c.pending?'Confirmare în așteptare':'Program de bază acoperit')+'</p></div><button class="text-btn" data-bar-go="'+esc(d)+'">Calendar →</button></div>'+risks.map(x=>'<button class="btn sec" data-bar-go="'+x+'">⚠ '+esc(shortDay(x))+' · '+esc(barDailyTraffic(x).missing?'Estimări persoane lipsă / verifică traficul':'verifică acoperirea / trafic')+'</button>').join('');
 }else if(!rows.length&&!barCanOffer()&&!['Veronica','Silviu'].includes(own))return;
 panel.innerHTML+='<h3>Programul meu · Bar</h3>'+barOfferButton(d)+(['Veronica','Silviu'].includes(own)?'<p>'+esc(upcoming.filter(x=>!barIsClosed(x)&&barOwner(x)===own).map(shortDay).join(', ')||'Nicio tură de bază în următoarele 7 zile')+'</p>':'')+(rows.slice(0,10).map(r=>barRowHtml(r)).join('')||blank('Nicio alocare suplimentară.'));
 if(home&&isManager())panel.innerHTML+=barOfferPanel();root.prepend(panel);barBind(panel);
}
const barPreviousHome=renderHome,barPreviousTasks=renderTasks,barPreviousDetail=openDetail;
renderHome=function(){barPreviousHome();barPersonalPanel($('view'),true);};
renderTasks=function(){barPreviousTasks();if(v2.scope==='mine')barPersonalPanel($('view'),false);};
openDetail=function(id){
 barPreviousDetail(id);
 const e=S.data.events.find(x=>x.id===id);
 if(!e||!S.data.bar?.ready||e.status==='Anulat'||isBlock(e)||e.data<'2026-12-03'||e.data>'2027-12-31')return;
 const root=$('sheet'),el=document.createElement('div');el.className='bar-event-detail';
 const linked=S.data.bar.rows.filter(r=>r.eventId===e.id&&r.status!=='cancelled');
 el.innerHTML=barEventPresenceHtml(e,barRows(e.data))+(linked.length?'<h4>Alocări legate explicit de eveniment</h4>'+linked.map(r=>barRowHtml(r,false)).join(''):'')+(barCanRequest()?action('barDetailAdd','+ Alocă suport bar','sec'):'');
 const summary=root.querySelector('.form-section[data-section="Rezumat"]');
 if(summary)summary.prepend(el);else root.insertBefore(el,root.querySelector(':scope > .actions'));
 if($('barDetailAdd'))$('barDetailAdd').onclick=()=>openBarForm(e.data,null,e);
};

// All calendar representations consume the same interval calculation as Echipă & Ture.
function barDecorateCalendar(root){
 if(!root||!S.data.bar?.ready)return;
 const cache=new Map(),eventById=new Map(S.data.events.map(e=>[e.id,e]));
 const intervals=d=>{if(!cache.has(d))cache.set(d,d>='2026-12-03'&&d<='2027-12-31'?barTrafficIntervals(d,barCoverage(d,barRows(d))):[]);return cache.get(d);};
 root.querySelectorAll('.pill[data-id],.wb[data-id],.timeline-bar[data-event]').forEach(node=>{
  const e=eventById.get(node.dataset.id||node.dataset.event),day=node.closest('[data-day]')?.dataset.day||e?.data;
  if(!e||day!==e.data||node.classList.contains('mont')||node.querySelector('.bar-traffic'))return;
  const html=barEventTrafficHtml(e,true,intervals(day));if(html)node.insertAdjacentHTML('beforeend',html);
 });
 root.querySelectorAll('.cell[data-day]').forEach(node=>{
  const x=barTrafficSummary(intervals(node.dataset.day));if(!x||x.level==='green')return;
  const html=barTrafficBadge(x,true);node.querySelector('.n')?.insertAdjacentHTML('afterend','<div class="bar-day-traffic">'+html+'</div>');
 });
}
if(typeof cardHtml==='function'){
 const barCalendarCard=cardHtml;
 cardHtml=function(e){const html=barCalendarCard(e),extra=barEventTrafficHtml(e);return extra?html.replace('</div><div class="event-progress">',extra+'</div><div class="event-progress">'):html;};
}
if(typeof renderMonth==='function'){
 const barCalendarMonth=renderMonth;renderMonth=function(){barCalendarMonth();barDecorateCalendar($('view'));};
}
if(typeof renderWeek==='function'){
 const barCalendarWeek=renderWeek;renderWeek=function(){barCalendarWeek();barDecorateCalendar($('view'));};
}
