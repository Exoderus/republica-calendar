/* Republica Operations V2 — views and interactions.
   Legacy calendar, brief and event model retained; V2 controls are additive. */
const OLD = {render,openForm,openDetail,renderWeek,bindDossier,renderHome,renderTasks,renderAgenda,readiness,cardHtml};
const STATES=['De făcut','În lucru','Așteaptă','Blocat','Gata','Nu se aplică','Anulată'];
const PRIORITIES=['Critică','Ridicată','Normală','Scăzută'];
const v2={scope:'mine',taskView:'list',taskSearch:'',taskOwner:'',taskModule:'',taskFilter:'active',taskPeriod:'all',taskKind:'all',taskGroup:'event',resourceDay:null,detailTab:'Rezumat',formTab:'Rezervare',timeline:false};
const activeEvents=()=>S.data.events.filter(e=>e.status!=='Anulat'&&!isBlock(e));
const liveTasks=()=>S.data.tasks.filter(t=>operationalTaskInScope(t,S.data.events,S.data.now));
const cap=(s,cl='')=>`<span class="v2badge ${cl}">${esc(s)}</span>`;
const isManager=()=>!!S.data.user.manager&&!S.data.user.readonly;
const canWrite=()=>!S.data.user.readonly&&!S.data.user.taskOnly&&!S.data.user.accounting;
const canTask=()=>!S.data.user.readonly&&!S.data.user.accounting;
const isCinema=e=>e.spatiu==='Sala mare'&&isFilmEvent(e);
const sharedTask=t=>{const owner=String(t.responsabil||'').trim();return !owner||owner==='Omul de tură'||(Array.isArray(S.data.taskWritableOwners)&&!S.data.taskWritableOwners.includes(owner));};
const ownerOptions=(v)=>opts(S.data.lists.responsabili,v,'—');
const canSeeProductions=()=>!S.data.user.taskOnly&&!S.data.user.accounting;
function productionShows(id){return id?activeEvents().filter(e=>e.productionId===id).sort((a,b)=>(a.data+a.start).localeCompare(b.data+b.start)):[];}
function productionCountLabel(e){const n=productionShows(e.productionId).length;return n>1?n+' reprezentații':n===1?'Producție comună':'';}
renderAgenda=function(){
 OLD.renderAgenda();
 if(!canSeeProductions())return;
 const root=$('view').querySelector('.narrow');
 if(!root)return;
 const count=(S.data.productions||[]).length;
 root.insertAdjacentHTML('afterbegin','<div class="agenda-secondary"><button class="btn sec" id="agendaProductions">Reprezentații grupate'+(count?' · '+count:'')+'</button></div>');
 $('agendaProductions').onclick=()=>setView('productii');
};
const dropdown=(list,val)=>opts(list,val);
const action=(id,label,style='sec')=>`<button class="btn ${style}" id="${id}">${label}</button>`;
function panelHeader(title,desc,buttons=''){return `<div class="page-head"><div><div class="eyebrow">REPUBLICA / OPERATIONS</div><h1>${title}</h1><p>${desc}</p></div><div class="page-actions">${buttons}</div></div>`;}
function blank(msg){return `<div class="v2empty">${esc(msg)}</div>`;}
function meter(done,total){return `<div class="meter" role="progressbar" aria-valuenow="${done}" aria-valuemax="${total||1}" aria-valuemin="0"><i style="width:${total?Math.round(done/total*100):0}%"></i></div>`;}
function due(t){return !t.termen?'Fără termen':t.termen===S.data.now?'Astăzi':shortDay(t.termen);}
function stateClass(s){return s==='Gata'?'green':s==='Blocat'?'red':s==='În lucru'?'blue':s==='Așteaptă'?'amber':'neutral';}
function progress(e){const ts=tasksOf(e.id).filter(t=>t.stare!=='Anulată'&&t.stare!=='Nu se aplică');return {total:ts.length,done:ts.filter(t=>t.stare==='Gata').length,late:ts.filter(taskLate).length,blocked:ts.filter(t=>taskState(t,S.data.tasks)==='Blocat').length};}
readiness=function(e){
 const relevant=tasksOf(e.id),tpl=(S.data.templates||[]).filter(t=>t.critica&&modsOf(e).includes(t.modul)&&techApplicable(e,t));
 const ts=tpl.map(t=>relevant.find(x=>x.sablon===t.cod&&x.stare!=='Anulată'&&(!['TECH_BASIC','TECH_OWN_COORD'].includes(t.cod)||x.eventId===e.id))||{sarcina:t.sarcina,stare:'De făcut',sablon:t.cod,termen:'',missing:true}).concat(relevant.filter(t=>t.critica==='DA'&&!t.sablon&&!autoTechExempt(t)));
 return {total:ts.length,gata:ts.filter(t=>['Gata','Nu se aplică'].includes(t.stare)).length,late:ts.filter(taskLate).length,list:ts};
};
readyBadge=function(e){if(e._montaj||e.status==='Anulat'||isHold(e)||isBlock(e))return '';const r=readiness(e);if(!r.total)return cap('Neverificat','neutral');const bad=r.late||e.data<=addDaysIso(S.data.now,1);return cap(r.gata===r.total?'Pregătit':bad?'Risc · '+r.gata+'/'+r.total:'Pregătire · '+r.gata+'/'+r.total,r.gata===r.total?'green':bad?'red':'amber');};
const readyBadgeBeforeDocuments=readyBadge;
readyBadge=function(e){return readyBadgeBeforeDocuments(e)+documentRiskBadge(e);};
cardHtml=function(e){
 if(e._montaj)return OLD.cardHtml(e);
 const p=progress(e),r=readiness(e),open=r.list.filter(isOpenTask);
 const next=open.find(t=>!t.dependsOn||!blockers(t,S.data.tasks).length)||open[0];
 return `<article tabindex="0" role="button" class="card ops-card ${isFilmEvent(e)?'film-event':''} ${e.status==='Anulat'?'cancel':''}" data-id="${esc(e.id)}"><div class="bar" style="background:${esc(colorOf(e.spatiu))}"></div><div class="ops-time"><b>${esc(e.start||'—')}</b><span>${esc(e.sfarsit||'')}</span></div><div class="body"><div class="event-top"><span class="event-space">${esc(e.spatiu)}</span>${statusBadge(e)}</div><div class="title">${esc(shown(e.titlu))}</div><div class="meta">${esc([e.tip,e.responsabil||'Fără responsabil',productionCountLabel(e)].filter(Boolean).join(' · '))}</div>${next?'<div class="next-action"><b>Următorul pas:</b> '+esc(shown(next.sarcina))+'</div>':''}</div><div class="event-progress">${readyBadge(e)}${p.total?'<div class="progress-label">'+p.done+'/'+p.total+' sarcini'+(p.late?' · '+p.late+' întârziate':'')+'</div>'+meter(p.done,p.total):'<span class="hint">Fără sarcini</span>'}</div></article>`;
};
bindCards=function(root){root.querySelectorAll('.card[data-id]').forEach(c=>{c.onclick=()=>openDetail(c.dataset.id);c.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openDetail(c.dataset.id);}};});};
render=function(){
 if(!S.data||S.data.error)return;
 S.data.events.forEach(e=>{if(holdExpired(e))e.status='Anulat';});
 document.body.classList.toggle('ro',!canWrite());
 document.body.classList.toggle('task-only',!!S.data.user.taskOnly);
 if(S.data.user.taskOnly&&v2.scope==='shared')v2.scope='mine';
 if(S.data.user.taskOnly&&['management','publicare','productii','resurse'].includes(S.view))S.view='acasa';
 document.body.classList.toggle('no-finance',!S.data.user.finance);
 document.body.classList.toggle('accounting-only',!!S.data.user.accounting);
 if(S.data.user.accounting&&S.view!=='downloads')S.view='financiar';
 const nbTab=document.querySelector('[data-view=newbusiness]');if(nbTab){nbTab.hidden=!S.data.newBusiness?.ready;const pending=S.data.newBusiness?.help?.filter(h=>!h.closed&&h.targets.includes(String(S.data.user.email||'').toLowerCase())&&!h.responses.some(r=>r.author===String(S.data.user.email||'').toLowerCase())).length||0;nbTab.textContent='New Business'+(pending?' ('+pending+')':'');}
 if(S.view==='newbusiness'&&!S.data.newBusiness?.ready)S.view='acasa';
 if(!S.data.user.finance&&S.view==='financiar')S.view='acasa';
 document.body.classList.toggle('no-publish',!S.data.user.publish);
 document.body.classList.toggle('manager',!!S.data.user.manager);
 document.body.classList.toggle('view-ai',S.view==='ai');
 $('aiQuick').hidden=S.view==='ai'||!!S.data.user.accounting;$('aiQuick').onclick=()=>setView('ai');
 const navView=S.view==='productii'?'agenda':S.view;
 document.querySelectorAll('.tab').forEach(t=>{t.classList.toggle('on',t.dataset.view===navView);t.setAttribute('aria-current',t.dataset.view===navView?'page':'false');});
 $('who').textContent=S.data.user.name+' · '+(S.data.user.readonly?'Doar citire':S.data.user.role||'Echipă');
 const standard=['agenda','sapt','luna'].includes(S.view);
 $('filters').style.display=standard?'':'none';$('q').style.display=S.view==='agenda'?'':'none';
 if(!CONFIG.demo)$('environmentBanner').textContent='OPERATIONS V2 · '+(S.data.templateWarning|| (S.data.version===2?'serviciu configurat':'backend incompatibil'));
 if(standard)renderFilters();
 const views={acasa:renderHome,agenda:renderAgenda,sapt:renderWeek,luna:renderMonth,sarcini:renderTasks,cinema:renderCinema,productii:renderProductions,resurse:renderResources,publicare:renderPublishing,management:renderManagement,financiar:renderFinance,downloads:renderDownloads,ai:renderAi,ture:renderBar,newbusiness:renderNewBusiness};
 (views[S.view]||renderHome)();
};
renderHome=function(){
 const d=S.data,today=d.now,end=addDaysIso(today,7),ev=activeEvents(),up=ev.filter(e=>(e.dataSfarsit||e.data)>=today&&e.data<=end).sort((a,b)=>(a.data+a.start).localeCompare(b.data+b.start));
 const counts=managerialCalendarCounts(up);
 const tasks=liveTasks().filter(isOpenTask),mine=tasks.filter(t=>t.responsabil===d.user.name),late=tasks.filter(taskLate),blocked=tasks.filter(t=>taskState(t,tasks.concat(d.tasks))==='Blocat');
 const risky=up.filter(e=>{const r=readiness(e);return r.total&&r.gata<r.total&&(r.late||e.data<=addDaysIso(today,1));});
 const expired=ev.filter(e=>(e.dataSfarsit||e.data)>=today&&e.status==='Opțiune'&&e.optiunePana&&(isHold(e)||e.optiunePana<=addDaysIso(today,3)));
 const metric=(label,num,sub,cls='',view='')=>`<button class="metric ${cls}" data-go="${view}"><span>${label}</span><b>${num}</b><small>${sub}</small></button>`;
 let h=panelHeader('Panou de comandă',esc(longDate(today))+' · Bună, '+esc(d.user.name),action('hBrief','Brief-ul zilei')+action('hAi','Brief AI')+action('hNew','+ Eveniment','pri'));
 h+=`<div class="metrics">${metric('Evenimente · 7 zile',counts.events.total,counts.screenings.total+' proiecții separat', '', 'agenda')}${metric('Risc operațional',risky.length,'Programări de verificat','risk','agenda')}${metric('Sarcini întârziate',late.length,'Toată echipa','risk','sarcini')}${metric('Ale mele · deschise',mine.length,mine.filter(taskLate).length+' întârziate','','sarcini')}${metric('Opțiuni de rezolvat',expired.length,'Expirate / următoarele 3 zile','warn','agenda')}</div>`;
 h+=`<div class="dashboard-grid"><section class="ops-panel main-panel"><div class="panel-top"><div><h2>Următoarele 7 zile</h2><p>Program și pregătire operațională</p></div><button class="text-btn" data-go="agenda">Agendă →</button></div>${up.length?groupHtml(up):blank('Nicio programare în următoarele 7 zile.')}</section><aside><section class="ops-panel"><div class="panel-top"><div><h2>Blocaje și riscuri</h2><p>${risky.length} programări · ${blocked.length} sarcini blocate</p></div></div>${risky.length?risky.map(e=>{const r=readiness(e),root=r.list.filter(t=>!['Gata','Nu se aplică'].includes(t.stare)&&!blockers(t,d.tasks).length)[0]||r.list.find(t=>!['Gata','Nu se aplică'].includes(t.stare));return `<button class="risk-row" data-event="${esc(e.id)}"><span class="risk-dot"></span><span><b>${esc(e.titlu)}</b><small>${esc(root?.sarcina||'Verificări lipsă')} · ${esc(root?.responsabil||'De desemnat')}</small></span><strong>${r.gata}/${r.total}</strong></button>`;}).join(''):blank('Niciun risc critic în următoarele 7 zile.')}${expired.map(e=>`<button class="risk-row" data-event="${esc(e.id)}"><span class="risk-dot amber"></span><span><b>${esc(e.titlu)}</b><small>${isHold(e)?'HOLD · '+esc(holdLabel(e)):'Opțiune · '+esc(shortDay(e.optiunePana))}</small></span></button>`).join('')}</section><section class="ops-panel"><div class="panel-top"><div><h2>Sarcinile mele</h2><p>Prioritățile tale</p></div><button class="text-btn" data-go="sarcini">Toate →</button></div>${mine.length?mine.sort(taskSort).slice(0,5).map(t=>taskHtml(t,true)).join(''):blank('Nicio sarcină deschisă.')}</section></aside></div>`;
 if(d.user.finance){const rows=financeRows().filter(x=>x.e.status==='Confirmat'&&x.e.data.slice(0,7)===today.slice(0,7)),sum=financeSum(rows);h+=`<section class="ops-panel financial-summary"><div class="panel-top"><div><h2>Situație financiară · ${esc(RO_LUNI[Number(today.slice(5,7))-1])}</h2><p>Încasări confirmate exclusiv de contabilitate · după luna evenimentului${d.financeReady?'':' · registru neconfigurat'}</p></div><button class="text-btn" data-go="financiar">Financiar →</button></div><div class="financial-grid"><div><span>Contractat (cunoscut)</span><b>${financeMoney(sum.contract)}</b></div><div><span>Încasat confirmat</span><b>${financeMoney(sum.received)}</b></div><div><span>Rest contractat de încasat (cunoscut)</span><b>${financeMoney(sum.balance)}</b></div></div>${sum.missing?'<p class="hint">Totaluri parțiale · '+sum.missing+' contracte fără valoare.</p>':''}</section>`;}

 $('view').innerHTML=h;bindCards($('view'));bindTaskChecks($('view'),renderHome);bindNav($('view'));$('hBrief').onclick=()=>openBrief(today);$('hAi').onclick=()=>openAi('brief');$('hNew').onclick=()=>openForm(null);$('hNew').hidden=!canWrite();
};
function bindNav(root){root.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{if(b.dataset.go)setView(b.dataset.go);});root.querySelectorAll('[data-event]').forEach(b=>b.onclick=()=>openDetail(b.dataset.event));}
function taskSort(a,b){return (a.termen||'9999').localeCompare(b.termen||'9999')||PRIORITIES.indexOf(a.prioritate||'Normală')-PRIORITIES.indexOf(b.prioritate||'Normală');}
taskHtml=function(t,withEvent){
 const state=taskState(t,S.data.tasks),e=withEvent&&S.data.events.find(x=>x.id===t.eventId);
 const deps=blockers(t,S.data.tasks).map(id=>S.data.tasks.find(x=>x.id===id)?.sarcina||id.replace('missing:','Șablon lipsă: '));
 return `<div class="task ops-task ${taskLate(t)?'late':''} ${e&&isFilmEvent(e)?'film-event':''}" data-task-edit="${esc(t.id)}" role="button" tabindex="0"><div class="task-top">${cap(state,stateClass(state))}${taskPriority(t)==='Critică'?cap('Critică','red'):taskPriority(t)==='Ridicată'?cap('Ridicată','amber'):''}${sharedTask(t)?cap('Echipă','amber'):''}</div><b>${esc(shown(t.sarcina))}</b><div class="tm">${esc(t.responsabil||'Neatribuit')} · ${esc(due(t))}${taskLate(t)?' · Întârziată':''}</div>${e?'<div class="task-event">'+(isFilmEvent(e)?'Film · ':'')+esc(e.titlu)+'</div>':withEvent?'<div class="task-event">Sarcină generală</div>':''}${deps.length&&isOpenTask(t)?'<div class="dependency">↳ Așteaptă: '+esc(deps.join(', '))+'</div>':''}</div>`;
};
bindTaskChecks=function(root,after){root.querySelectorAll('[data-task-edit]').forEach(el=>{el.onclick=()=>openTask(el.dataset.taskEdit,after);el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openTask(el.dataset.taskEdit,after);}}});root.querySelectorAll('[data-open]').forEach(a=>a.onclick=e=>{e.preventDefault();openDetail(a.dataset.open);});};
async function perform(action,args,onSuccess){loading(true);try{const r=await api(action,args);if(!r||r.error){toast(r?.message||r?.error||'Eroare',6000);return false;}await onSuccess(r);return true;}catch(e){toast(e.message||'Eroare',4000);return false;}finally{loading(false);}}
function openTask(id,after){
 const t=S.data.tasks.find(x=>x.id===id);if(!t)return;
 const writable=canTask()&&(isManager()||((t.responsabil===S.data.user.name||(!S.data.user.taskOnly&&sharedTask(t)))&&!['Anulată','Nu se aplică'].includes(t.stare)));
 const all=S.data.tasks.filter(x=>x.id!==t.id),deps=splitIds(t.dependsOn);
 openSheet(`<div class="sheet-heading"><div class="eyebrow">SARCINĂ / ${esc(t.modul||'GENERAL')}</div><h3>${esc(shown(t.sarcina))}</h3>${cap(taskState(t,S.data.tasks),stateClass(taskState(t,S.data.tasks)))}</div><div class="kv"><div>Eveniment</div><div>${esc(S.data.events.find(e=>e.id===t.eventId)?.titlu||'General')}</div></div>${sharedTask(t)?'<div class="hint">Poate fi actualizată de un coleg cu acces activ; responsabilul rămâne neschimbat.</div>':''}<label>Stare</label><select id="tkState" ${writable?'':'disabled'}>${dropdown(STATES.filter(x=>x!=='Blocat'&&(isManager()||!['Nu se aplică','Anulată'].includes(x))),t.stare)}</select><div class="row2"><div><label>Responsabil</label><select id="tkOwner" ${isManager()?'':'disabled'}>${ownerOptions(t.responsabil)}</select></div><div><label>Termen</label><input id="tkDue" type="date" value="${esc(t.termen||'')}" ${isManager()?'':'disabled'}></div></div><label>Prioritate</label><select id="tkPriority" ${isManager()?'':'disabled'}>${dropdown(PRIORITIES,t.prioritate||'Normală')}</select><label>Dependențe</label><div class="dependency-list">${all.filter(x=>x.eventId===t.eventId||t.productionId&&x.productionId===t.productionId||deps.includes(x.id)).map(x=>`<label class="dep-choice"><input type="checkbox" value="${esc(x.id)}" ${deps.includes(x.id)?'checked':''} ${isManager()?'':'disabled'}>${esc(x.sarcina)} ${cap(x.stare,stateClass(x.stare))}</label>`).join('')||'Nicio sarcină asociată.'}${deps.filter(x=>!all.some(y=>y.id===x)).map(x=>'<div class="dependency">'+esc(x)+'</div>').join('')}</div><label>Notă / actualizare</label><textarea id="tkNote" ${writable?'':'disabled'}>${esc(shown(t.note||''))}</textarea><label>Motiv (obligatoriu pentru exceptare/anulare)</label><textarea id="tkReason" ${isManager()?'':'disabled'}>${esc(t.motiv||'')}</textarea><div class="actions">${writable?action('tkSave','Salvează','pri'):''}${action('tkClose','Înapoi')}</div>`);
 $('tkClose').onclick=()=>{closeSheet();after?.();};
 if(writable)$('tkSave').onclick=()=>{
  const patch={expectedModified:t.modificatLa,stare:$('tkState').value,note:$('tkNote').value,motiv:$('tkReason').value};
  if(isManager())Object.assign(patch,{responsabil:$('tkOwner').value,prioritate:$('tkPriority').value,dependsOn:[...$('sheet').querySelectorAll('.dep-choice input:checked')].map(x=>x.value).concat(deps.filter(x=>!all.some(y=>y.id===x))).join(','),...($('tkDue').value!==String(t.termen||'')?{termen:$('tkDue').value}:{})});
  perform('task',{id,patch},r=>{mergeById(S.data.tasks,[r.task]);if(r.event)replaceEvent(r.event);closeSheet();after?.();toast('Sarcină actualizată');});
 };
}
function newTask(eventId='',draft=null){
 const e=S.data.events.find(x=>x.id===eventId);
 openSheet(`<div class="sheet-heading"><div class="eyebrow">WORKFLOW</div><h3>Sarcină nouă</h3></div><label>Ce trebuie făcut *</label><input id="ntTitle"><label>Eveniment (opțional)</label><select id="ntEvent"><option value="">Sarcină independentă</option>${activeEvents().map(x=>`<option value="${esc(x.id)}" ${x.id===eventId?'selected':''}>${esc(x.titlu)}</option>`).join('')}</select><div class="row2"><div><label>Responsabil</label><select id="ntWho" ${isManager()?'':'disabled'}>${ownerOptions(isManager()?e?.responsabil||S.data.user.name:S.data.user.name)}</select></div><div><label>Termen</label><input type="date" id="ntDue" value="${esc(e?.data||S.data.now)}"></div></div><label>Prioritate</label><select id="ntPriority">${dropdown(PRIORITIES,'Normală')}</select><label>Notă</label><textarea id="ntNote"></textarea><div class="actions">${action('ntSave','Adaugă','pri')}${action('ntCancel','Renunță')}</div>`);
 if(draft){$('ntTitle').value=draft.title;$('ntDue').value=draft.due||'';$('ntPriority').value=draft.priority;$('ntNote').value=draft.reason;if(isManager())$('ntWho').value=draft.owner;}
 $('ntCancel').onclick=()=>draft?closeSheet():eventId?openDetail(eventId):closeSheet();
 $('ntSave').onclick=()=>perform('task_add',{task:{sarcina:$('ntTitle').value,eventId:$('ntEvent').value,responsabil:$('ntWho').value,termen:$('ntDue').value,prioritate:$('ntPriority').value,note:$('ntNote').value,critica:$('ntPriority').value==='Critică'?'DA':'',aiDraft:!!draft}},r=>{mergeById(S.data.tasks,[r.task]);if(draft)aiUi.messages.forEach(m=>{if(m.tasks)m.tasks=m.tasks.filter(t=>t!==draft);});closeSheet();render();if(eventId&&!draft)openDetail(eventId);toast('Sarcină adăugată');});
}
// A compact, filterable overview and a full task list share exactly the same scope.
function taskOverviewHtml(stats,label){
 const k=(name,value,detail,cls='')=>`<div class="task-kpi ${cls}"><span>${name}</span><strong>${value}</strong><small>${detail}</small></div>`;
 const pct=stats.total?Math.round(stats.done/stats.total*100):0;
 return `<section class="task-overview" aria-label="Sinteză sarcini"><div class="task-overview-head"><div><h2>${esc(label)}</h2><p>Indicatori pentru filtrele de responsabil, modul, tip și termen. Istoricul apare la «Toate, inclusiv istoricul».</p></div><div class="task-overview-progress"><b>${stats.total?pct+'% finalizate':'Fără sarcini active'}</b>${meter(stats.done,stats.total)}<small>${stats.done} din ${stats.total} · fără anulate și exceptate</small></div></div><div class="task-kpis">${k('De rezolvat',stats.open,'Toate stările deschise')}${k('Întârziate',stats.late,'Termen depășit','risk')}${k('Astăzi',stats.today,'Scadente azi','warn')}${k('Prioritare',stats.urgent,'Critice sau ridicate','warn')}${k('Blocate',stats.blocked,'Dependențe / stare','risk')}${k('Finalizate',stats.done,'Starea Gata','done')}</div></section>`;
}
function taskTeamHtml(records,owners,all,today){
 const byOwner=new Map();for(const t of records){const key=t.responsabil||'';if(!byOwner.has(key))byOwner.set(key,[]);byOwner.get(key).push(t);}
 const names=[...new Set(owners.concat([...byOwner.keys()]))].filter(n=>n||byOwner.has(''));
 if(!names.length)return '';
 const list=names.map(n=>({name:n,stats:taskStats(byOwner.get(n)||[],all,today)})).sort((a,b)=>b.stats.late-a.stats.late||b.stats.open-a.stats.open||a.name.localeCompare(b.name,'ro'));
 return `<section class="task-team ops-panel"><div class="panel-top"><div><h2>Progresul echipei</h2><p>Selectează un coleg pentru sarcinile sale. Raportat la filtrele de mai sus.</p></div></div><div class="task-team-grid"><div class="task-team-heading"><span>Responsabil</span><span>Deschise</span><span>Întârz.</span><span>Prioritare</span><span>Gata</span><span>Progres</span></div>${list.map(({name,stats:s})=>`<button class="task-member" data-task-member="${esc(name||'__unassigned__')}" aria-label="Vezi sarcinile: ${esc(name||'Neatribuite')}"><b>${esc(name||'Neatribuite')}</b><span><small>Deschise</small>${s.open}</span><span class="${s.late?'task-danger':''}"><small>Întârz.</small>${s.late}</span><span><small>Prioritare</small>${s.urgent}</span><span><small>Gata</small>${s.done}</span><span class="task-member-progress">${meter(s.done,s.total)}<strong>${s.total?Math.round(s.done/s.total*100)+'%':'—'}</strong></span></button>`).join('')}</div></section>`;
}
function taskCompactHtml(t,e){
 const status=taskState(t,S.data.tasks),priority=taskPriority(t),kind=taskCategory(t,e),late=taskLate(t),today=t.termen===S.data.now&&isOpenTask(t);
 const dep=blockers(t,S.data.tasks),depNames=dep.map(id=>S.data.tasks.find(x=>x.id===id)?.sarcina||id.replace('missing:','Șablon lipsă: '));
 const kindLabel=kind==='film'?'Film':kind==='event'?'Eveniment':kind==='general'?'Generală':'Eveniment indisponibil';
 return `<button type="button" class="ops-task task-compact ${late?'late':''} ${kind==='film'?'film-event':''}" data-task-edit="${esc(t.id)}"><span class="task-compact-info"><strong>${esc(shown(t.sarcina))}</strong><span class="task-compact-context">${cap(kindLabel,kind==='film'?'blue':'neutral')} ${esc(e?shown(e.titlu):kind==='general'?'Sarcină independentă':'Eveniment indisponibil')}${e?.status==='Anulat'?' · Anulat':''}${t.productionId?' · Producție comună':''}</span>${dep.length&&isOpenTask(t)?`<span class="dependency">↳ Așteaptă: ${esc(depNames.join(', '))}</span>`:''}</span><span class="task-compact-owner"><small>Responsabil</small><span>${esc(t.responsabil||'Neatribuit')}</span><span class="task-compact-module">${esc(modName(t.modul||'General'))}</span></span><span class="task-compact-due ${late?'task-danger':today?'task-today':''}"><small>Termen</small><span>${esc(t.termen?(due(t)+(t.termen.slice(0,4)!==S.data.now.slice(0,4)?' '+t.termen.slice(0,4):'')):'Fără termen')}</span>${late?'<small>Întârziată</small>':''}</span><span class="task-compact-state"><small>Stare</small>${cap(status,stateClass(status))}</span><span class="task-compact-priority"><small>Prioritate</small>${cap(priority,priority==='Critică'?'red':priority==='Ridicată'?'amber':'neutral')}</span></button>`;
}
function taskGroupList(list,events,previous){
 const mode=v2.taskGroup,groups=new Map(),context=JSON.stringify([v2.scope,v2.taskOwner,mode,v2.taskFilter,v2.taskModule,v2.taskKind,v2.taskPeriod,v2.taskSearch]);
 for(const t of list){
  const e=events.get(t.eventId);let key,title,sub='',film=false;
  if(mode==='event'){key=t.eventId||'general';title=e?shown(e.titlu):t.eventId?'Eveniment indisponibil':'Sarcini generale';sub=e?[shortDay(e.data),e.start,e.spatiu,e.status==='Anulat'?'Anulat':''].filter(Boolean).join(' · '):'';film=!!e&&isFilmEvent(e);}
  else if(mode==='module'){key=t.modul||'General';title=modName(key);}
  else if(mode==='owner'){key=t.responsabil||'';title=key||'Neatribuite';}
  else {key='all';title='Toate sarcinile';}
  if(!groups.has(key))groups.set(key,{title,sub,film,tasks:[]});groups.get(key).tasks.push(t);
 }
 const rows=ts=>`<div class="task-compact-head"><span>Sarcină / eveniment</span><span>Responsabil / modul</span><span>Termen</span><span>Stare</span><span>Prioritate</span></div>${ts.map(t=>taskCompactHtml(t,events.get(t.eventId))).join('')}`;
 if(mode==='none')return `<section class="task-compact-list">${rows(list)}</section>`;
 return [...groups.entries()].map(([key,{title,sub,film,tasks:ts}],i)=>{
  const stat=taskStats(ts,S.data.tasks,S.data.now),id=JSON.stringify([context,key]),expanded=previous.has(id)?previous.get(id):list.length<=30||i===0;
  return `<details class="task-group ${film?'film-event':''}" data-task-group="${esc(id)}" ${expanded?'open':''}><summary><span class="task-group-name"><strong>${film?'Film · ':''}${esc(title)}</strong>${sub?'<small>'+esc(sub)+'</small>':''}</span><span class="task-group-count">${ts.length} sarcini · ${stat.done} gata${stat.late?'<span class="task-danger"> · '+stat.late+' întârziate</span>':''}</span></summary><div class="task-compact-list">${rows(ts)}</div></details>`;
 }).join('');
}
let taskSearchTimer;
renderTasks=function(){
 clearTimeout(taskSearchTimer);
 const previous=new Map([...$('view').querySelectorAll('[data-task-group]')].map(g=>[g.dataset.taskGroup,g.open]));
 const all=S.data.tasks,events=new Map(S.data.events.map(e=>[e.id,e])),today=S.data.now;
 // Explicit "Toate" includes historical preparation, cancelled and unavailable events.
 const source=all.filter(t=>v2.taskFilter==='all'||operationalTaskInScope(t,S.data.events,today));
 const owners=[...new Set(S.data.lists.responsabili.concat(source.map(t=>t.responsabil).filter(Boolean)))].sort((a,b)=>a.localeCompare(b,'ro')),mods=[...new Set(source.map(t=>t.modul||'General'))].sort((a,b)=>modName(a).localeCompare(modName(b),'ro'));
 const base=source.filter(t=>(v2.scope==='team'||(v2.scope==='shared'?sharedTask(t):t.responsabil===S.data.user.name))&&(!v2.taskModule||(t.modul||'General')===v2.taskModule)&&(v2.taskKind==='all'||taskCategory(t,events.get(t.eventId))===v2.taskKind)&&taskMatchesPeriod(t,v2.taskPeriod,today)&&(!v2.taskSearch||[shown(t.sarcina),shown(t.note),shown(events.get(t.eventId)?.titlu),t.responsabil,modName(t.modul||'General')].join(' ').toLocaleLowerCase('ro').includes(v2.taskSearch.trim().toLocaleLowerCase('ro'))));
 const selected=base.filter(t=>!v2.taskOwner||(v2.taskOwner==='__unassigned__'?!t.responsabil:t.responsabil===v2.taskOwner));
 const list=selected.filter(t=>taskMatchesState(t,v2.taskFilter,today)).sort(taskSort),stats=taskStats(selected,all,today);
 const select=(id,label,pairs,value)=>`<label class="task-filter"><span>${label}</span><select id="${id}" aria-label="${label}">${pairs.map(([v,n])=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(n)}</option>`).join('')}</select></label>`;
 const button=(id,label,active)=>`<button id="${id}" class="${active?'active':''}" aria-pressed="${active}">${label}</button>`;
 let h=panelHeader('Sarcini','Responsabilități, termene și dependențe',canWrite()?action('newTask','+ Sarcină','pri'):'');
 h+=`<section class="task-controls"><div class="task-control-top"><div class="seg">${button('scopeMine','Ale mele',v2.scope==='mine')}${button('scopeTeam','Echipa',v2.scope==='team')}${button('scopeShared','De preluat',v2.scope==='shared')}</div><div class="seg">${button('taskList','Listă',v2.taskView==='list')}${button('taskBoard','Kanban',v2.taskView==='board')}</div><button class="text-btn" id="taskReset">Resetează filtrele</button></div><div class="task-filters">${select('taskOwner','Responsabil',[['','Toți responsabilii'],...owners.map(x=>[x,x]),['__unassigned__','Neatribuite']],v2.taskOwner)}${select('taskMod','Modul',[['','Toate modulele'],...mods.map(x=>[x,modName(x)])],v2.taskModule)}${select('taskKind','Tip',[['all','Toate tipurile'],['event','Evenimente'],['film','Filme'],['general','Sarcini generale'],...(v2.taskFilter==='all'?[['unavailable','Eveniment indisponibil']]:[])],v2.taskKind)}${select('taskPeriod','Termen',[['all','Toate termenele'],['today','Astăzi'],['7','Următoarele 7 zile'],['30','Următoarele 30 de zile'],['undated','Fără termen']],v2.taskPeriod)}${select('taskFilter','Stare',[['active','Active + finalizate'],['open','Deschise'],['late','Întârziate'],['urgent','Prioritare'],['done','Finalizate'],['all','Toate, inclusiv istoricul']],v2.taskFilter)}${v2.taskView==='list'?select('taskGroup','Grupează după',[['event','Eveniment'],['module','Modul / responsabilitate'],['owner','Responsabil'],['none','Fără grupare']],v2.taskGroup):''}<label class="task-filter task-search"><span>Caută</span><input id="taskQuery" placeholder="Sarcină, eveniment, coleg…" value="${esc(v2.taskSearch)}"></label></div></section>`;
 const label=v2.taskOwner?(v2.taskOwner==='__unassigned__'?'Sarcini neatribuite':v2.taskOwner):v2.scope==='mine'?'Sarcinile mele':v2.scope==='shared'?'Sarcini de preluat':'Sinteza echipei';
 h+=taskOverviewHtml(stats,label);
 if(isManager()&&v2.scope==='team'&&!v2.taskOwner)h+=taskTeamHtml(base,owners,all,today);
 h+=`<div class="task-results-head"><span><strong>${list.length}</strong> sarcini afișate din ${selected.length} în selecție</span>${v2.taskView==='list'&&v2.taskGroup!=='none'&&list.length?'<div><button class="text-btn" id="taskExpand">Deschide toate</button><button class="text-btn" id="taskCollapse">Închide toate</button></div>':''}</div>`;
 if(v2.taskView==='board'){
  const groups=['De făcut','În lucru','Așteaptă','Blocat','Gata'].concat(v2.taskFilter==='all'?['Nu se aplică','Anulată']:[]);
  h+=`<div class="kanban">${groups.map(g=>{const ts=list.filter(t=>taskState(t,S.data.tasks)===g);return `<section class="kanban-col"><div class="kanban-head">${cap(g,stateClass(g))}<b>${ts.length}</b></div>${ts.length?ts.map(t=>taskHtml(t,true)).join(''):blank('Nicio sarcină')}</section>`;}).join('')}</div>`;
 }else h+=list.length?taskGroupList(list,events,previous):blank('Nicio sarcină pentru filtrele selectate.');
 $('view').innerHTML=h;bindTaskChecks($('view'),renderTasks);if($('newTask'))$('newTask').onclick=()=>newTask();
 const bind=(id,k,val)=>{$(id).onclick=()=>{v2[k]=val;if(k==='scope')v2.taskOwner='';renderTasks();};};
 bind('scopeMine','scope','mine');bind('scopeTeam','scope','team');bind('scopeShared','scope','shared');bind('taskBoard','taskView','board');bind('taskList','taskView','list');
 Object.entries({taskOwner:'taskOwner',taskMod:'taskModule',taskKind:'taskKind',taskPeriod:'taskPeriod',taskFilter:'taskFilter',taskGroup:'taskGroup'}).forEach(([id,k])=>{if($(id))$(id).onchange=e=>{v2[k]=e.target.value;if(k==='taskOwner'&&v2.taskOwner&&v2.scope==='mine'&&v2.taskOwner!==S.data.user.name)v2.scope='team';if(k==='taskFilter'&&v2.taskFilter!=='all'&&v2.taskKind==='unavailable')v2.taskKind='all';renderTasks();};});
 $('taskReset').onclick=()=>{Object.assign(v2,{taskSearch:'',taskOwner:'',taskModule:'',taskFilter:'active',taskPeriod:'all',taskKind:'all',taskGroup:'event'});renderTasks();};
 const query=$('taskQuery');const applySearch=()=>{if(S.view!=='sarcini')return;const focus=document.activeElement===query,caret=query.selectionStart;renderTasks();if(focus){$('taskQuery').focus();$('taskQuery').setSelectionRange(caret,caret);}};
 query.oninput=()=>{v2.taskSearch=query.value;clearTimeout(taskSearchTimer);taskSearchTimer=setTimeout(applySearch,250);};query.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();v2.taskSearch=query.value;clearTimeout(taskSearchTimer);applySearch();}};
 $('view').querySelectorAll('[data-task-member]').forEach(b=>b.onclick=()=>{v2.taskOwner=b.dataset.taskMember;v2.scope='team';renderTasks();});
 if($('taskExpand'))$('taskExpand').onclick=()=>$('view').querySelectorAll('.task-group').forEach(g=>g.open=true);
 if($('taskCollapse'))$('taskCollapse').onclick=()=>$('view').querySelectorAll('.task-group').forEach(g=>g.open=false);
};
function formTabs(root,steps,selected){
 const nav=document.createElement('div');nav.className='section-tabs';nav.setAttribute('role','tablist');
 steps.forEach(([name,nodes])=>{if(!nodes.length)return;const wrap=document.createElement('section');wrap.className='form-section';wrap.dataset.section=name;nodes.forEach(n=>wrap.appendChild(n));root.appendChild(wrap);const b=document.createElement('button');b.type='button';b.textContent=name;b.dataset.section=name;nav.appendChild(b);});
 const title=root.querySelector('h3');if(title)title.after(nav);else root.prepend(nav);
 const show=n=>{root.querySelectorAll('.form-section').forEach(el=>el.hidden=el.dataset.section!==n);nav.querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.section===n);b.setAttribute('aria-selected',b.dataset.section===n);});};
 nav.querySelectorAll('button').forEach(b=>b.onclick=()=>show(b.dataset.section));show([...nav.querySelectorAll('button')].some(b=>b.dataset.section===selected)?selected:nav.firstChild?.dataset.section);
}
function modularForm(e,prefill){
 OLD.openForm(e,prefill);
 const root=$('sheet'),nodes=[...root.children],title=nodes[0],actions=root.querySelector('.actions'),tech=root.querySelector('.box'),opt=$('optBox'),mods=$('modsBox'),pub=$('pubDet');
 const groups={Rezervare:[],Tehnic:[],Logistică:[],Publicare:[],Financiar:[],Repetare:[]};let group='Rezervare';
 for(const n of nodes){if(n===title||n===actions||n.id==='fOtherBox')continue;if(n===tech){groups.Tehnic.push(n);continue;}if(n===opt){groups.Rezervare.push(n);continue;}if(n===pub){groups.Publicare.push(n);continue;}if(n.tagName==='DETAILS'){const label=n.querySelector('summary')?.textContent||'';if(label.includes('repetă'))groups.Repetare.push(n);else if(!S.data.user.finance){groups.Logistică.push(n);if(label.includes('Bani'))n.querySelector('summary').textContent='Logistică';}else groups.Financiar.push(n);n.open=true;continue;}if(n===mods||n.nextElementSibling===mods)group='Logistică';groups[group].push(n);}
 formTabs(root,Object.entries(groups),'Rezervare');root.appendChild(actions);actions.classList.add('sticky-actions');
 const currentForm=e||prefill||{};
 root.querySelector('[data-section="Rezervare"].form-section')?.insertAdjacentHTML('beforeend','<div class="suggested"><b>Ocupare contractuală a spațiului</b><p class="hint">Separat de spectacol și montaj. Ambele ore blochează spațiul în calendar; dacă finalul este anterior începutului, ocuparea trece de miezul nopții.</p><div class="row2"><div><label>De la</label><input id="f_rentalStart" type="time" value="'+esc(currentForm.rentalStart||'')+'"></div><div><label>Până la</label><input id="f_rentalEnd" type="time" value="'+esc(currentForm.rentalEnd||'')+'"></div></div></div>');
 const other=$('fOtherBox');if(other)root.querySelector('[data-section="Rezervare"].form-section').appendChild(other);
 if(!S.data.user.finance){['f_valoare','f_avans','f_pachetBar','f_consumBar','f_feedback'].forEach(id=>{const el=$(id);if(el){el.disabled=true;el.value='';el.style.display='none';if(el.previousElementSibling?.tagName==='LABEL')el.previousElementSibling.style.display='none';if(el.parentElement?.parentElement?.classList.contains('row2'))el.parentElement.hidden=true;}});}
 if(S.data.user.finance&&$('f_valoare')){
  const current=e||prefill||{},mainId=current.sharedContractId||'',finance=root.querySelector('.finance-section');
  const possible=contractParentOptions(S.data.events,current,S.data.now,S.data.archivedFinancialEvents);
  const options=possible.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===mainId?'selected':'')+'>'+esc([x.data,x.start,x.titlu].filter(Boolean).join(' · '))+'</option>').join('');
  finance.insertAdjacentHTML('afterbegin','<div class="suggested"><label for="f_sharedContractId">Evidență contractuală</label><select id="f_sharedContractId"><option value="">Contract propriu / eveniment financiar principal</option>'+options+'</select><p class="hint">Dacă același contract acoperă mai multe reprezentații, introdu suma o singură dată la evenimentul principal. La celelalte selectează acel eveniment; lasă valorile lor necompletate. Contractele distincte rămân separate.</p></div>');
  finance.insertAdjacentHTML('beforeend','<div class="row2"><div><label>Număr contract</label><input id="f_contractRef" value="'+esc(current.contractRef||'')+'"></div><div><label>Data contractului</label><input id="f_contractDate" type="date" value="'+esc(current.contractDate||'')+'"></div></div><label>Termen de plată conform contractului</label><textarea rows="3" id="f_paymentTerms">'+esc(current.paymentTerms||'')+'</textarea><p class="hint">Contabilitatea înregistrează transmiterea facturii în registrul financiar.</p>');
  const syncScope=()=>{const linked=!!$('f_sharedContractId').value;['valoare','avans','pachetBar','paymentTerms','contractRef','contractDate'].forEach(k=>{const el=$('f_'+k);el.readOnly=linked&&!el.value;});};
  $('f_sharedContractId').onchange=syncScope;syncScope();
  if($('r_mode'))$('r_count').closest('details').insertAdjacentHTML('beforeend','<label for="r_financeScope">Sumele contractuale pentru serie</label><select id="r_financeScope"><option value="">Alege dacă ai introdus sume</option><option value="series">Total pentru întreaga serie (o singură dată)</option><option value="each">Tarif pentru fiecare reprezentație</option></select><p class="hint">În cazul unui total comun, prima dată devine evenimentul financiar principal. Nu se multiplică suma.</p>');
 }
 if(!S.data.user.publish)$('f_aprobatPublicare').disabled=true;
 if($('f_data'))$('f_data').lang='ro';
 // Validate all sections before saving; prevent hidden invalid fields.
 const orig=$('fSave').onclick;$('fSave').onclick=()=>{const bad=['start','sfarsit','montaj','demontaj','proba','acces'].find(k=>$('f_'+k)?.value&&normTime($('f_'+k).value)===null);if(bad){root.querySelectorAll('.section-tabs button').forEach(b=>{if(b.dataset.section===(['start','sfarsit'].includes(bad)?'Rezervare':'Tehnic'))b.click();});return toast('Oră nevalidă: '+bad);}orig();};
}
openForm=function(e,prefill){
 if(!canWrite())return toast('Nu ai dreptul de a modifica evenimente.');
 if(e&&isHold(e))return openHoldForm(e);
 if(e||prefill?.titlu)return modularForm(e,prefill);
 const v={data:S.selDay||S.data.now,status:'Opțiune',...(prefill||{})},L=S.data.lists;
 openSheet(`<div class="sheet-heading"><div class="eyebrow">REZERVARE RAPIDĂ</div><h3>Eveniment nou</h3><p>Rezervă spațiul; completează dosarul pe măsură ce se confirmă detaliile.</p></div><div class="suggested"><b>Clientul încă nu a confirmat?</b><p class="hint">Blochează temporar sala pentru 24, 48 sau 72 de ore, fără dosar și fără date de facturare.</p>${action('qHold','HOLD rapid · rezervare temporară','pri')}</div><label>Tip de eveniment *</label><select id="qType">${opts(L.tipuri,v.tip,'Alege tipul…')}</select><label>Titlu *</label><input id="qTitle" placeholder="ex. Concert / proiecție"><div class="row2"><div><label>Data de început *</label><input type="date" id="qDate" lang="ro" value="${esc(v.data)}"></div><div><label>Data de sfârșit</label><input type="date" id="qDateEnd" lang="ro" value="${esc(v.dataSfarsit||v.data)}"></div></div><p class="hint" id="qMultiHint" hidden>Sala este blocată continuu, inclusiv noaptea.</p><label>Spațiu *</label><select id="qSpace">${opts(L.spatii.map(x=>x.name),v.spatiu,'Alege…')}</select><div class="row2"><div><label>Început *</label><input type="time" id="qStart" value="${esc(v.start||'18:00')}"></div><div><label>Final</label><input type="time" id="qEnd" value="${esc(v.sfarsit||'')}"></div></div><div class="row2"><div><label>Responsabil</label><select id="qOwner">${ownerOptions(v.responsabil||S.data.user.name)}</select></div><div><label>Status</label><select id="qStatus">${dropdown(['Opțiune','Confirmat'],v.status)}</select></div></div><label>Contact adus de</label><select id="qAttribution">${ownerOptions(v.adusDe||'')}</select><input type="hidden" id="qProduction" value="${esc(v.productionId||'')}"><label for="qGuests">Număr persoane estimate</label><input id="qGuests" type="number" min="0" step="1" placeholder="Necunoscut" value="${esc(v.participanti??'')}"><div class="hint">Pentru pregătirea barului; poți completa ulterior.</div><label for="qTechnicalMode">Necesar tehnic</label><select id="qTechnicalMode">${technicalModeOptions(technicalMode(v)||'fara_tehnic')}</select><div id="qModules" class="suggested"></div><div id="qOtherBox"><label for="qNote">Altele · Observații și cerințe speciale</label><textarea id="qNote" rows="4" placeholder="Solicitări speciale, particularități, promoții sau alte informații utile echipei…">${esc(shown(v.note||''))}</textarea><div class="hint">Opțional · Informații interne, nepublice.</div></div><div class="actions">${action('qCreate','Rezervă și deschide dosarul','pri')}${action('qFull','Formular complet')}${action('qCancel','Renunță')}</div>`);
 bindEndDate('qDate','qDateEnd','qMultiHint');
 const modules=()=>{const list=(S.data.modules||[]).filter(m=>m.tipuri.includes($('qType').value));if($('qSpace').value===L.spatiuConcession&&+$('qGuests').value>=L.pragConcession){const m=S.data.modules.find(x=>x.cod==='concession');if(m&&!list.includes(m))list.push(m);}return list;};
 const refresh=()=>{$('qModules').innerHTML='<b>Module sugerate</b><div class="module-pills">'+modules().filter(m=>$('qTechnicalMode').value==='tehnic_republica'||!['tehnic','echipament','tehnician'].includes(m.cod)).map(m=>cap(m.nume,'green')).join('')+($('qTechnicalMode').value==='tehnic_basic'?cap('Kit basic · omul de tură','green'):$('qTechnicalMode').value==='tehnic_organizator'?cap('Coordonare montaj organizator','green'):'')+'</div>';};['qType','qSpace','qGuests','qTechnicalMode'].forEach(id=>$(id).oninput=refresh);refresh();
 const fields=()=>({titlu:$('qTitle').value.trim(),tip:$('qType').value,data:$('qDate').value,dataSfarsit:$('qDateEnd').value,spatiu:$('qSpace').value,start:normTime($('qStart').value),sfarsit:normTime($('qEnd').value),responsabil:$('qOwner').value,adusDe:$('qAttribution').value,status:$('qStatus').value,productionId:$('qProduction').value,participanti:$('qGuests').value,note:$('qNote').value,module:withTechnicalMode(modules().map(x=>x.cod).join(','),$('qTechnicalMode').value),vizibil:defVizibil($('qType').value)});
 $('qHold').onclick=()=>openHoldForm(null,{...v,data:$('qDate').value,dataSfarsit:$('qDateEnd').value,spatiu:$('qSpace').value,start:$('qStart').value,sfarsit:$('qEnd').value,titlu:$('qTitle').value,responsabil:$('qOwner').value,note:$('qNote').value});$('qCancel').onclick=closeSheet;$('qFull').onclick=()=>modularForm(null,fields());
 const create=(force=false,reason='')=>{const event=fields();if(!event.titlu||!event.tip||!actualDate(event.data)||!event.spatiu||!event.start)return toast('Completează câmpurile obligatorii.');if(event.dataSfarsit<event.data)return toast('Data de sfârșit precedă începutul.');if(event.dataSfarsit>event.data&&!event.sfarsit)return toast('Completează ora de sfârșit.');if(event.participanti!==''&&estimatedPeople(event)===null)return toast('Introdu un număr întreg de persoane estimate.');perform('save',{event,opts:{force,reason}},r=>{if(r.needsConfirm){const text=r.conflicts.map(c=>c.titlu+' · '+c.data+' '+c.start).join('\n');if(!isManager())return toast('Suprapunere: '+text,6000);const why=prompt('Suprapuneri:\n'+text+'\nMotivul derogării (sau renunță):');if(why?.trim())create(true,why);return;}r.events.forEach(replaceEvent);mergeById(S.data.tasks,r.tasks);render();openDetail(r.events[0].id);toast('Rezervare creată');});};$('qCreate').onclick=()=>create();
};
function openHoldForm(e,prefill={}){
 if(!canWrite())return toast('Nu ai dreptul de a modifica evenimente.');
 const v=e||prefill,L=S.data.lists;
 openSheet(`<div class="sheet-heading"><div class="eyebrow">HOLD COMERCIAL</div><h3>${e?'Reînnoiește HOLD':'Rezervare temporară'}</h3><p>Blochează intervalul până primești confirmarea clientului. Nu este necesar un contract sau date de facturare.</p></div><label>Spațiu *</label><select id="holdSpace">${opts(L.spatii.map(x=>x.name),v.spatiu,'Alege…')}</select><label>Data evenimentului *</label><input id="holdDate" type="date" lang="ro" value="${esc(v.data||S.selDay||S.data.now)}"><label>Data de sfârșit</label><input id="holdDateEnd" type="date" lang="ro" value="${esc(v.dataSfarsit||v.data||S.selDay||S.data.now)}"><p class="hint" id="holdMultiHint" hidden>Sala este blocată continuu, inclusiv noaptea, până la final.</p><div class="row2"><div><label>Început *</label><input id="holdStart" type="time" value="${esc(v.start||'18:00')}"></div><div><label>Final estimat</label><input id="holdEnd" type="time" value="${esc(v.sfarsit||'')}"></div></div><div class="hint">Dacă nu completezi finalul, sala se blochează pentru 2 ore de la început.</div><label>Valabilitatea HOLD *</label><select id="holdHours">${dropdown(['24','48','72'],['24','48','72'].includes(String(v.holdHours))?String(v.holdHours):'48')}</select><div id="holdPreview" class="suggested" aria-live="polite"></div><label>Titlu / nume client (opțional)</label><input id="holdTitle" value="${esc(v.titlu||'')}" placeholder="ex. Ofertă transmisă clientului"><label>Responsabil</label><select id="holdOwner">${ownerOptions(v.responsabil||S.data.user.name)}</select><label for="holdNote">Altele · Observații și cerințe speciale</label><textarea id="holdNote" rows="4" placeholder="ex. Aștept confirmarea ofertei">${esc(shown(v.note||''))}</textarea><div class="hint">Opțional · Informații interne, nepublice.</div><div class="actions">${action('holdSave',e?'Reînnoiește HOLD':'Rezervă temporar','pri')}${action('holdBack','Înapoi')}</div>`);
 bindEndDate('holdDate','holdDateEnd','holdMultiHint');
 const preview=()=>{const h=Number($('holdHours').value),start=normTime($('holdStart').value),until=holdDeadline($('holdDate').value,start,h);$('holdPreview').textContent=until?'Se eliberează automat la '+holdLabel({optiunePana:until})+' (cel târziu la începutul evenimentului).':'Alege o dată și oră viitoare.';};['holdDate','holdStart','holdHours'].forEach(id=>$(id).oninput=preview);preview();
 $('holdBack').onclick=()=>e?openDetail(e.id):openForm(null,{data:$('holdDate').value,dataSfarsit:$('holdDateEnd').value,spatiu:$('holdSpace').value,start:$('holdStart').value,note:$('holdNote').value});
 const save=(force=false,reason='')=>{const start=normTime($('holdStart').value),end=normTime($('holdEnd').value),data=$('holdDate').value,dataSfarsit=$('holdDateEnd').value,spatiu=$('holdSpace').value,hours=Number($('holdHours').value);if(!spatiu||!actualDate(data)||!start||!holdDeadline(data,start,hours)||dataSfarsit<data||dataSfarsit>data&&!end||($('holdEnd').value&&(!end||end===start&&dataSfarsit===data)))return toast('Verifică spațiul, data și intervalul.');const event={...(e?{id:e.id}:{}),data,dataSfarsit,spatiu,start,sfarsit:end||holdEnd(start),titlu:$('holdTitle').value.trim(),responsabil:$('holdOwner').value,note:$('holdNote').value.trim()};perform('save',{event,opts:{holdHours:hours,force,reason,...(e?{expectedModified:e.modificatLa}:{})}},r=>{if(r.staleEdit){replaceEvent(r.current);toast('Rezervarea a fost modificată între timp.');return openDetail(r.current.id);}if(r.needsConfirm){const text=r.conflicts.map(c=>c.titlu+' · '+c.data+' '+c.start).join('\n');if(!isManager())return toast('Suprapunere: '+text,6000);const why=prompt('Suprapuneri:\n'+text+'\nMotivul derogării (sau renunță):');if(why?.trim())save(true,why);return;}r.events.forEach(replaceEvent);mergeById(S.data.tasks,r.tasks);render();openDetail(r.events[0].id);toast('HOLD salvat · până '+holdLabel(r.events[0]));});};$('holdSave').onclick=()=>save();
}
openDetail=function(id){
 const e=S.data.events.find(x=>x.id===id);if(!e)return;
 if(isHold(e)){
  openSheet(`<div class="sheet-heading"><div class="eyebrow">HOLD COMERCIAL</div><h3>${esc(shown(e.titlu))}</h3>${statusBadge(e)}</div><div class="suggested"><b>${esc(e.spatiu)} · ${esc(longDate(e.data))}${e.dataSfarsit?' – '+esc(longDate(e.dataSfarsit)):''}</b><p>${esc(e.start)}–${esc(e.sfarsit)} · Responsabil: ${esc(e.responsabil||'—')}</p><p>${e.status==='Anulat'||holdExpired(e)?'Intervalul nu mai este blocat.':'Interval rezervat până la '+esc(holdLabel(e))+'.'}</p></div>${e.note?'<p>'+esc(shown(e.note))+'</p>':''}<div class="actions">${canWrite()?action('holdConfirm','Confirmă și completează dosarul','pri')+action('holdRenew','Reînnoiește / modifică HOLD')+(e.status==='Opțiune'?action('holdCancel','Eliberează sala'):''):''}${action('holdClose','Închide')}</div>`);
  $('holdClose').onclick=closeSheet;if(canWrite()){$('holdConfirm').onclick=()=>{modularForm(e);$('f_status').value='Confirmat';$('f_status').dispatchEvent(new Event('change'));};$('holdRenew').onclick=()=>openHoldForm(e);if($('holdCancel'))$('holdCancel').onclick=()=>{if(!confirm('Eliberezi intervalul rezervat?'))return;perform('save',{event:{id:e.id,status:'Anulat'},opts:{expectedModified:e.modificatLa}},r=>{if(r.staleEdit){replaceEvent(r.current);return openDetail(e.id);}r.events.forEach(replaceEvent);mergeById(S.data.tasks,r.tasks);render();openDetail(e.id);toast('Sala a fost eliberată');});};}return;
 }
 OLD.openDetail(id);const root=$('sheet'),nodes=[...root.children],title=nodes[0],actions=root.querySelector(':scope > .actions');
 const groups={Rezumat:[],Sarcini:[],Tehnic:[],Documente:[],Resurse:[],Comunicare:[],Financiar:[],Activitate:[]};
 const header=document.createElement('div');header.className='detail-overview';const p=progress(e);header.innerHTML=`<div class="detail-chips">${statusBadge(e)}${readyBadge(e)}${e.productionId?cap(productionCountLabel(e)||'Producție comună','blue'):''}</div><div class="progress-label">${p.done}/${p.total} sarcini · ${p.late} întârziate · ${p.blocked} blocate</div>${meter(p.done,p.total)}`;title.after(header);if(!isBlock(e)&&e.status!=='Anulat')header.insertAdjacentHTML('beforeend','<div class="hint"><b>Bar:</b> '+esc(estimateLabel(e))+'</div>');header.insertAdjacentHTML('beforeend','<div class="contract-quick">'+action('eventAi','✦ Discută cu AI')+'</div>');$('eventAi').onclick=()=>{closeSheet();openAi('risk',id);};if(S.data.documentReady?canWrite():contractCanWrite())header.insertAdjacentHTML('beforeend','<div class="contract-quick">'+action('quickContract',S.data.documentReady?'📎 Încarcă document':'📎 Încarcă contract PDF','sec')+'</div>');
 nodes.forEach(n=>{if(n===title||n===actions)return;const text=n.querySelector('h4')?.textContent||'';const tab=/^Sarcini|Necesar logistic/.test(text)?'Sarcini':/^Montaj|Rider/.test(text)?'Tehnic':/^Program public/.test(text)?'Comunicare':/^Rezultat/.test(text)?'Financiar':n.classList.contains('stamp')?'Activitate':'Rezumat';groups[tab].push(n);});
 if(e.productionId&&canSeeProductions()){
  const production=(S.data.productions||[]).find(p=>p.id===e.productionId);
  const related=productionShows(e.productionId),shared=S.data.tasks.filter(t=>t.productionId===e.productionId&&t.stare!=='Anulată');
  const group=document.createElement('div');group.className='suggested production-detail';
  group.innerHTML='<h4>Reprezentații grupate</h4><b>'+esc(production?.titlu||'Producție comună')+'</b><p>'+esc(related.length+' reprezentații · '+shared.filter(t=>['Gata','Nu se aplică'].includes(t.stare)).length+'/'+shared.length+' sarcini comune rezolvate')+'</p>'+
    related.map(other=>other.id===e.id?'<div class="entity-row"><span><b>'+esc(shortDay(other.data)+' · '+other.start)+'</b><small>Reprezentația curentă</small></span>'+readyBadge(other)+'</div>':'<button class="entity-row" data-event="'+esc(other.id)+'"><span><b>'+esc(shortDay(other.data)+' · '+other.start)+'</b><small>'+esc(other.titlu)+'</small></span>'+readyBadge(other)+'</button>').join('')+
    (shared.length?'<details><summary>Sarcini comune · '+shared.length+'</summary>'+shared.map(t=>'<div class="entity-row"><span><b>'+esc(shown(t.sarcina))+'</b><small>'+esc((t.responsabil||'Neatribuit')+' · '+due(t))+'</small></span>'+cap(taskState(t,S.data.tasks),stateClass(taskState(t,S.data.tasks)))+'</div>').join('')+'</details>':'')+
    '<div class="actions">'+action('groupTasks','Deschide sarcinile')+action('groupDocs','Documente')+(S.data.user.finance?action('groupFinance','Contract / încasări'):'')+action('groupAll','Gestionează grupările')+'</div>';
  groups.Rezumat.unshift(group);
 }
 const docs=document.createElement('div');docs.innerHTML=documentHtml(e);groups.Documente.push(docs);
 const reserves=document.createElement('div');const ownReservations=(S.data.reservations||[]).filter(r=>r.eventId===id);reserves.innerHTML=(ownReservations.some(r=>r.stare==='Rezervat'&&(r.start.slice(0,10)>e.data||r.end.slice(0,10)<e.data))?'<div class="dependency">Verifică rezervările: unele intervale nu mai includ ziua evenimentului.</div>':'')+reservationHtml(ownReservations)+(canWrite()?action('eventReserve','+ Rezervă resursă','pri'):'');groups.Resurse.push(reserves);
 const hist=document.createElement('div');hist.innerHTML=isManager()?action('eventHistory','Încarcă jurnalul')+'<div id="historyRows"></div>':'';groups.Activitate.push(hist);
 // General section keeps event metadata; separate financial rows where available
 const kv=groups.Rezumat.find(n=>n.classList.contains('kv'));if(kv){const finance=document.createElement('div');finance.className='kv';const ch=[...kv.children];for(let i=0;i<ch.length;i+=2){if(/Valoare|Avans|Pachet bar|Consum bar realizat/.test(ch[i].textContent)){if(S.data.user.finance){finance.append(ch[i],ch[i+1]);}else{ch[i].remove();ch[i+1].remove();}}}if(finance.children.length)groups.Financiar.unshift(finance);}
 if(e.rentalStart&&e.rentalEnd){const window=document.createElement('div');window.className='suggested';window.innerHTML='<b>Ocupare contractuală:</b> '+esc(e.rentalStart+'–'+e.rentalEnd)+' · distinctă de orarul spectacolului';groups.Rezumat.unshift(window);}
 if(S.data.user.finance){const section=document.createElement('div');section.innerHTML=action('eventFinance',e.sharedContractId?'Deschide contractul comun / încasări':'Registru încasări și comision','pri');groups.Financiar.unshift(section);}
 if(!isBlock(e)&&e.status!=='Anulat'){
  const tech=document.createElement('div');tech.className='suggested';
  const canTech=canWrite()&&(isManager()||e.responsabil===S.data.user.name);
  tech.innerHTML='<h4>Necesar tehnic</h4>'+(canTech?'<label for="dTechnicalMode">Servicii tehnice pentru eveniment</label><select id="dTechnicalMode">'+technicalModeOptions(technicalMode(e))+'</select><button class="btn sec" id="dTechSave">Salvează necesarul tehnic</button>':'<b>'+esc(TECH_LABELS[technicalMode(e)]||'De clarificat')+'</b>')+'<p class="hint">Siguranța, montajul, accesul publicului și proiecția filmelor rămân separate.</p>';
  groups.Tehnic.unshift(tech);
  if(canTech)tech.querySelector('#dTechSave').onclick=()=>{
   const value=tech.querySelector('#dTechnicalMode').value;if(!value)return;
   if(value!=='tehnic_republica'&&!confirm('Confirmi necesarul selectat: '+TECH_LABELS[value]+'? Sarcinile automate neaplicabile vor fi exceptate.'))return;
   perform('save',{event:{id:e.id,module:withTechnicalMode(e.module,value)},opts:{expectedModified:e.modificatLa,techReconcile:true}},r=>{if(r.staleEdit){replaceEvent(r.current);toast('Eveniment modificat între timp.');return openDetail(e.id);}if(r.needsConfirm||!r.events?.length)return toast('Nu s-a salvat. Verifică suprapunerile.');r.events.forEach(replaceEvent);mergeById(S.data.tasks,r.tasks);render();v2.detailTab='Tehnic';openDetail(e.id);toast('Necesar tehnic actualizat');});
  };
 }
 formTabs(root,Object.entries(groups).filter(([k])=>k!=='Financiar'||S.data.user.finance),v2.detailTab);
 if($('groupAll')){
  const selectTab=tab=>root.querySelector('.section-tabs button[data-section="'+tab+'"]')?.click();
  $('groupTasks').onclick=()=>selectTab('Sarcini');
  $('groupDocs').onclick=()=>selectTab('Documente');
  if($('groupFinance'))$('groupFinance').onclick=()=>openFinanceEvent(e.id);
  $('groupAll').onclick=()=>{closeSheet();setView('productii');};
  bindNav(root.querySelector('.production-detail'));
 }
 root.querySelectorAll('.section-tabs button').forEach(b=>b.addEventListener('click',()=>v2.detailTab=b.dataset.section));if(actions){root.appendChild(actions);actions.classList.add('sticky-actions');}
 if(actions&&canWrite()&&e.status!=='Anulat'&&(isManager()||e.responsabil===S.data.user.name)){
  actions.insertAdjacentHTML('beforeend',action('dCancel','Anulează evenimentul','warn'));
  $('dCancel').onclick=()=>{if(!confirm('Anulezi „'+shown(e.titlu)+'” din '+longDate(e.data)+'? Sala se eliberează, sarcinile deschise se anulează; documentele și istoricul rămân.'))return;
   perform('save',{event:{id:e.id,status:'Anulat'},opts:{expectedModified:e.modificatLa}},r=>{if(r.staleEdit){replaceEvent(r.current);toast('Evenimentul a fost modificat între timp. Verifică și încearcă din nou.');return openDetail(e.id);}if(r.needsConfirm||!r.events?.length)return toast('Anularea nu a fost confirmată de server.');r.events.forEach(replaceEvent);mergeById(S.data.tasks,r.tasks);render();openDetail(e.id);toast('Eveniment anulat · sala eliberată');});
  };
 }
 if(!isManager()&&$('dArch'))$('dArch').hidden=true;
 if(!canWrite()){['dEdit','dDup','dArch','taskAddBtn','modsEdit','riderAddBtn'].forEach(k=>{if($(k))$(k).hidden=true;});root.querySelectorAll('[data-rid],#modsView').forEach(el=>{el.onclick=null;});}
 if($('taskAddBtn'))$('taskAddBtn').onclick=()=>newTask(id);
 if($('eventFinance'))$('eventFinance').onclick=()=>openFinanceEvent(e.id);
 if($('eventDoc'))$('eventDoc').onclick=()=>openDoc(e);
 bindContractActions(root,e);
 if($('eventFolder'))$('eventFolder').onclick=()=>perform('folder_create',{eventId:id},r=>{mergeById(S.data.documents,[r.row]);openDetail(id);toast('Dosar disponibil');});
 if($('eventReserve'))$('eventReserve').onclick=()=>openReservation(null,e.id);
 bindReservationRows(root);
 if($('eventHistory'))$('eventHistory').onclick=()=>perform('history',{eventId:id},r=>{$('historyRows').innerHTML=r.rows?.map(x=>`<div class="history-entry"><b>${esc(x[2])}</b><small>${esc(x[0])} · ${esc(x[1])}</small><p>${esc(x[5])}</p></div>`).join('')||blank('Nicio modificare în jurnal.');});
};
function documentHtml(e){
 const docs=(S.data.documents||[]).filter(x=>x.eventId===e.id||(e.productionId&&x.productionId===e.productionId));
 return '<h4>Documente asociate</h4>'+contractPanel(e)+docs.filter(x=>!isUploadedContract(x)&&(!S.data.documentReady||!x.documentKey)).map(x=>'<div class="entity-row"><div><b>'+esc(x.titlu)+'</b><small>'+esc(x.tip)+'</small></div>'+(safeHttps(x.url)?'<a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">Deschide ↗</a>':'')+'</div>').join('')+
  (!docs.length&&!S.data.user.finance?blank('Niciun document asociat.'):'')+(canWrite()?action('eventDoc','+ Link document','sec'):'')+(isManager()?action('eventFolder','Generează dosar Drive'):'');
}
function openDoc(e){openSheet(`<h3>Asociază document</h3><label>Tip</label><select id="docType">${dropdown(S.data.user.finance?['Contract','Financiar','Rider','Comunicare','Raport','Altele']:['Rider','Comunicare','Raport','Altele'],'Rider')}</select><label>Denumire *</label><input id="docTitle"><label>Link HTTPS Google Drive / document *</label><input id="docUrl" type="url"><label class="dep-choice"><input id="docShared" type="checkbox" ${e.productionId?'':'disabled'}>Comun pentru producție</label><div class="actions">${action('docSave','Salvează','pri')}${action('docCancel','Renunță')}</div>`);$('docCancel').onclick=()=>openDetail(e.id);$('docSave').onclick=()=>perform('document_save',{row:{eventId:e.id,productionId:$('docShared').checked?e.productionId:'',tip:$('docType').value,titlu:$('docTitle').value,url:$('docUrl').value}},r=>{mergeById(S.data.documents,[r.row]);v2.detailTab='Documente';openDetail(e.id);});}
function renderProductions(){
 const ps=S.data.productions||[];$('view').innerHTML=panelHeader('Reprezentații grupate','Contracte, rider și promovare comune pentru mai multe reprezentații.',action('backAgenda','Înapoi la agendă')+(isManager()?action('newProduction','+ Producție','pri'):''))+`<div class="production-grid">${ps.length?ps.map(p=>{const ev=productionShows(p.id),tasks=S.data.tasks.filter(t=>t.productionId===p.id&&t.stare!=='Anulată');return `<section class="ops-panel"><div class="panel-top"><div><div class="eyebrow">PRODUCȚIE</div><h2>${esc(p.titlu)}</h2><p>${esc(p.responsabil||'Neatribuit')} · ${ev.length} reprezentații</p></div>${isManager()?'<button class="mini" data-prod-edit="'+esc(p.id)+'">Editează</button>':''}</div><div class="progress-label">${tasks.filter(t=>t.stare==='Gata').length}/${tasks.length} sarcini comune</div>${meter(tasks.filter(t=>t.stare==='Gata').length,tasks.length)}<div class="show-list">${ev.map(e=>`<button class="entity-row" data-event="${esc(e.id)}"><span><b>${esc(shortDay(e.data))} · ${esc(e.start)}</b><small>${esc(e.titlu)}</small></span>${readyBadge(e)}</button>`).join('')||blank('Adaugă o reprezentație.')}</div>${canWrite()?'<button class="btn sec" data-prod-add="'+esc(p.id)+'">+ Reprezentație</button>':''}</section>`;}).join(''):blank('Nicio producție.')}</div>`;bindNav($('view'));$('backAgenda').onclick=()=>setView('agenda');if($('newProduction'))$('newProduction').onclick=()=>openProduction();$('view').querySelectorAll('[data-prod-edit]').forEach(b=>b.onclick=()=>openProduction(ps.find(p=>p.id===b.dataset.prodEdit)));$('view').querySelectorAll('[data-prod-add]').forEach(b=>b.onclick=()=>openForm(null,{productionId:b.dataset.prodAdd}));
}
function openProduction(p={}){openSheet(`<h3>${p.id?'Editează':'Producție nouă'}</h3><label>Titlu *</label><input id="prTitle" value="${esc(p.titlu||'')}"><label>Responsabil</label><select id="prOwner">${ownerOptions(p.responsabil)}</select><label>Note</label><textarea id="prNote">${esc(p.note||'')}</textarea><div class="actions">${action('prSave','Salvează','pri')}${action('prCancel','Renunță')}</div>`);$('prCancel').onclick=closeSheet;$('prSave').onclick=()=>perform('production_save',{row:{id:p.id,expectedModified:p.modificatLa,titlu:$('prTitle').value,responsabil:$('prOwner').value,note:$('prNote').value}},r=>{mergeById(S.data.productions,[r.row]);closeSheet();renderProductions();});}
function reservationHtml(rows){return rows.length?rows.map(r=>`<button class="entity-row" data-reservation="${esc(r.id)}"><span><b>${esc(S.data.resources.find(x=>x.id===r.resourceId)?.nume||'Resursă')} × ${esc(r.cantitate)}</b><small>${esc(r.start.replace('T',' '))} → ${esc(r.end.replace('T',' '))}</small></span>${cap(r.stare,r.stare==='Rezervat'?'green':'neutral')}</button>`).join(''):blank('Nicio rezervare de resurse.');}
function bindReservationRows(root){root.querySelectorAll('[data-reservation]').forEach(x=>x.onclick=()=>openReservation(S.data.reservations.find(r=>r.id===x.dataset.reservation)));}
function renderResources(){
 const day=v2.resourceDay||S.data.now;const res=S.data.resources||[],rows=(S.data.reservations||[]).filter(r=>r.start.slice(0,10)<=day&&r.end.slice(0,10)>=day);
 $('view').innerHTML=panelHeader('Resurse','Planificarea echipamentelor și a personalului, cu verificare de capacitate.',(isManager()?action('newResource','+ Resursă'):'')+(canWrite()?action('newReserve','+ Rezervare','pri'):''))+`<div class="toolbar"><label for="resourceDay">Ziua</label><input id="resourceDay" type="date" value="${esc(day)}"></div><div class="production-grid">${res.map(r=>{const bookings=rows.filter(b=>b.resourceId===r.id);const used=maxConcurrent(bookings.filter(b=>b.stare==='Rezervat'),day+'T00:00',addDaysIso(day,1)+'T00:00');return `<section class="ops-panel"><div class="panel-top"><div><h2>${esc(r.nume)}</h2><p>${esc(r.tip)} · capacitate ${esc(r.cantitate)}</p></div>${isManager()?'<button class="mini" data-resource="'+esc(r.id)+'">Editează</button>':''}</div><div class="progress-label">Vârf ocupare: ${used}/${r.cantitate}</div>${meter(used,Number(r.cantitate))}${reservationHtml(bookings)}</section>`;}).join('')||blank('Nicio resursă configurată.')}</div>`;
 $('resourceDay').onchange=e=>{v2.resourceDay=e.target.value;renderResources();};if($('newResource'))$('newResource').onclick=()=>openResource();if($('newReserve'))$('newReserve').onclick=()=>openReservation();$('view').querySelectorAll('[data-resource]').forEach(x=>x.onclick=()=>openResource(res.find(r=>r.id===x.dataset.resource)));bindReservationRows($('view'));
}
function openResource(r={}){openSheet(`<h3>Resursă</h3><label>Nume *</label><input id="rsName" value="${esc(r.nume||'')}"><label>Tip</label><select id="rsType">${dropdown(['Echipament','Personal','Spațiu','Altele'],r.tip||'Echipament')}</select><label>Capacitate / cantitate *</label><input id="rsQty" type="number" min="1" value="${r.cantitate||1}"><label>Note</label><textarea id="rsNote">${esc(r.note||'')}</textarea><div class="actions">${action('rsSave','Salvează','pri')}${action('rsCancel','Renunță')}</div>`);$('rsCancel').onclick=closeSheet;$('rsSave').onclick=()=>perform('resource_save',{row:{id:r.id,expectedModified:r.modificatLa,nume:$('rsName').value,tip:$('rsType').value,cantitate:$('rsQty').value,note:$('rsNote').value}},x=>{mergeById(S.data.resources,[x.row]);closeSheet();renderResources();});}
function openReservation(r={},eventId=''){
 if(!canWrite())return toast('Rezervarea poate fi modificată doar de echipa autorizată.');
 r=r||{};const e=S.data.events.find(x=>x.id===(r.eventId||eventId)),dt=e?.data||v2.resourceDay||S.data.now;
 openSheet(`<h3>Rezervare resursă</h3><label>Eveniment *</label><select id="rvEvent">${activeEvents().map(x=>`<option value="${esc(x.id)}" ${x.id===(r.eventId||eventId)?'selected':''}>${esc(x.titlu)}</option>`).join('')}</select><label>Resursă *</label><select id="rvResource">${(S.data.resources||[]).map(x=>`<option value="${esc(x.id)}" ${x.id===r.resourceId?'selected':''}>${esc(x.nume)} (max. ${x.cantitate})</option>`).join('')}</select><label>Început *</label><input id="rvStart" type="datetime-local" value="${esc(r.start||dt+'T'+(e?.montaj||e?.start||'09:00'))}"><label>Final *</label><input id="rvEnd" type="datetime-local" value="${esc(r.end||(e?.dataSfarsit||dt)+'T'+(e?.demontaj||e?.sfarsit||'18:00'))}"><div class="row2"><div><label>Cantitate</label><input id="rvQty" type="number" min="1" value="${r.cantitate||1}"></div><div><label>Stare</label><select id="rvState">${dropdown(['Rezervat','Anulat'],r.stare||'Rezervat')}</select></div></div><div id="rvHint" class="suggested"></div><div class="actions">${canWrite()?action('rvSave','Salvează','pri'):''}${action('rvCancel','Înapoi')}</div>`);
 const check=()=>{const res=S.data.resources.find(x=>x.id===$('rvResource').value),used=maxConcurrent(S.data.reservations.filter(x=>x.resourceId===res?.id&&x.id!==r.id&&x.stare==='Rezervat'),$('rvStart').value,$('rvEnd').value);$('rvHint').textContent=res?'Disponibil în interval: '+Math.max(0,res.cantitate-used)+'/'+res.cantitate:'Selectează resursa.';};['rvResource','rvStart','rvEnd'].forEach(id=>$(id).oninput=check);check();$('rvCancel').onclick=()=>eventId?openDetail(eventId):closeSheet();if($('rvSave'))$('rvSave').onclick=()=>perform('reservation_save',{row:{id:r.id,expectedModified:r.modificatLa,eventId:$('rvEvent').value,resourceId:$('rvResource').value,start:$('rvStart').value,end:$('rvEnd').value,cantitate:$('rvQty').value,stare:$('rvState').value}},x=>{mergeById(S.data.reservations,[x.row]);closeSheet();render();if(eventId){v2.detailTab='Resurse';openDetail(eventId);}toast('Rezervare salvată');});
}
renderWeek=function(){
 if(!S.week)S.week=mondayOf(S.data.now);if(!v2.timeline){OLD.renderWeek();const nav=$('view').querySelector('.wnav');const btn=document.createElement('button');btn.className='navbtn';btn.textContent='Planificare orară';btn.onclick=()=>{v2.timeline=true;renderWeek();};nav?.append(btn);return;}
 const days=Array.from({length:7},(_,i)=>addDaysIso(S.week,i)),day=v2.timelineDay&&days.includes(v2.timelineDay)?v2.timelineDay:days[0],base=dayN(day)*1440;
 const spaces=S.data.lists.spatii.filter(x=>!S.hiddenSpaces.has(x.name));
 let h=panelHeader('Planificare orară','Intervale ocupate, montaj, acces public și demontaj.',action('wGrid','Grilă săptămânală'));
 h+=`<div class="toolbar"><button id="tlPrev" class="navbtn">‹</button>${days.map(x=>`<button class="navbtn ${x===day?'on':''}" data-tlday="${x}">${esc(shortDay(x))}</button>`).join('')}<button id="tlNext" class="navbtn">›</button></div><div class="timeline-scroll"><div class="timeline"><div class="timeline-label">Spațiu</div><div class="timeline-axis">${Array.from({length:12},(_,i)=>`<span style="left:${i/12*100}%">${String(i*2).padStart(2,'0')}:00</span>`).join('')}</div>`;
 spaces.forEach(sp=>{const ev=S.data.events.filter(e=>e.status!=='Anulat').filter(e=>(e.spatiu===sp.name||e.spatiu==='Toată locația')&&(!S.resp||e.responsabil===S.resp)).map(e=>({e,interval:eventInterval(e)})).filter(x=>x.interval[0]<base+1440&&x.interval[1]>base).sort((a,b)=>a.interval[0]-b.interval[0]);h+=`<div class="timeline-label">${esc(sp.name)}</div><div class="timeline-track" style="min-height:${Math.max(1,ev.length)*46+10}px">${ev.map(({e,interval:[a,b]},i)=>{const left=(Math.max(a,base)-base)/1440*100,w=(Math.min(b,base+1440)-Math.max(a,base))/1440*100,st=(dayN(e.data)*1440+(minOf(e.start)||0));return `<button class="timeline-bar ${isFilmEvent(e)?'film-event':''} ${e.status==='Opțiune'?'tentative':''}" data-event="${esc(e.id)}" style="left:${left}%;width:${w}%;top:${i*46+6}px;border-left-color:${esc(sp.color)}"><b>${isFilmEvent(e)?'Film · ':''}${esc(e.titlu)}</b><small>${timeLabel(Math.max(a,base))}–${timeLabel(Math.min(b,base+1440))} · start ${esc(e.start)}</small><span class="show-marker" style="left:${Math.max(0,Math.min(100,(st-Math.max(a,base))/(Math.min(b,base+1440)-Math.max(a,base))*100))}%"></span></button>`;}).join('')}</div>`;});
 (S.data.resources||[]).forEach(res=>{const rs=(S.data.reservations||[]).filter(r=>r.resourceId===res.id&&r.stare==='Rezervat'&&r.start<addDaysIso(day,1)+'T00:00'&&r.end>day+'T00:00');if(!rs.length)return;
 h+=`<div class="timeline-label resource-label">${esc(res.nume)}<small> · max ${res.cantitate}</small></div><div class="timeline-track" style="min-height:${rs.length*46+10}px">${rs.map((r,i)=>{const a=dayN(r.start.slice(0,10))*1440+minOf(r.start.slice(11)),b=dayN(r.end.slice(0,10))*1440+minOf(r.end.slice(11)),x=(Math.max(a,base)-base)/1440*100,w=(Math.min(b,base+1440)-Math.max(a,base))/1440*100;return `<button class="timeline-bar resource-bar" data-reservation="${esc(r.id)}" style="left:${x}%;width:${w}%;top:${i*46+6}px"><b>${esc(S.data.events.find(e=>e.id===r.eventId)?.titlu||'Rezervat')}</b><small>${timeLabel(Math.max(a,base))}–${timeLabel(Math.min(b,base+1440))} · ×${r.cantitate}</small></button>`;}).join('')}</div>`;});
 h+='</div></div><div class="hint">Intervalul include montaj și demontaj. Albastru deschis = film. Marcajul vertical indică începutul spectacolului; opțiunile sunt hașurate.</div>';$('view').innerHTML=h;bindNav($('view'));bindReservationRows($('view'));$('wGrid').onclick=()=>{v2.timeline=false;renderWeek();};$('tlPrev').onclick=()=>{S.week=addDaysIso(S.week,-7);renderWeek();};$('tlNext').onclick=()=>{S.week=addDaysIso(S.week,7);renderWeek();};$('view').querySelectorAll('[data-tlday]').forEach(b=>b.onclick=()=>{v2.timelineDay=b.dataset.tlday;renderWeek();});
};
function renderPublishing(){
 const month=v2.pubMonth||S.data.now.slice(0,7),list=publicEvents(month),ok=list.filter(isPublishable);
 $('view').innerHTML=panelHeader('Program & publicare','O singură sursă pentru site, ziar-meniu și ecrane.',action('pubEditorial','Calendar editorial')+action('pubExport','Export CSV','pri'))+`<div class="toolbar"><label>Luna</label><input id="pubMonth" type="month" value="${esc(month)}"><span>${ok.length} din ${list.length} pregătite pentru publicare</span></div><section class="ops-panel"><div class="panel-top"><h2>Evenimente publice</h2></div>${list.map(e=>`<button class="entity-row" data-event="${esc(e.id)}"><span><b>${esc(pubTitle(e))}</b><small>${esc(shortDay(e.data))} · ${esc(e.start)} · ${esc(e.spatiu)}</small></span>${cap(isPublishable(e)?'Publicabil':e.status==='Opțiune'?'Opțiune':'De verificat',isPublishable(e)?'green':'amber')}</button>`).join('')||blank('Niciun eveniment public în această lună.')}</section>`;
 bindNav($('view'));$('pubMonth').onchange=e=>{v2.pubMonth=e.target.value;renderPublishing();};$('pubEditorial').onclick=()=>openProgram(month,'com');$('pubExport').disabled=!ok.length;$('pubExport').onclick=()=>downloadCsv('Program Republica '+month,programCsv(ok));
}
function downloadCsv(name,data){const url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function renderManagement(){
 const month=v2.mgmtMonth||S.data.now.slice(0,7),events=activeEvents().filter(e=>e.data.startsWith(month)),confirmed=events.filter(e=>e.status==='Confirmat'),known=confirmed.filter(e=>e.valoare!==''&&e.valoare!=null),tasks=liveTasks(),byOwner=S.data.lists.responsabili.map(n=>({n,open:tasks.filter(t=>t.responsabil===n&&isOpenTask(t)).length,late:tasks.filter(t=>t.responsabil===n&&taskLate(t)).length,done:tasks.filter(t=>t.responsabil===n&&t.stare==='Gata').length}));
 let h=panelHeader('Management','Indicatori operaționali și comerciali, cu date incomplete marcate explicit.')+`<div class="toolbar"><label>Luna</label><input id="mgMonth" type="month" value="${esc(month)}"></div><div class="metrics"><div class="metric"><span>Confirmate</span><b>${confirmed.length}</b></div><div class="metric"><span>Opțiuni</span><b>${events.filter(e=>e.status==='Opțiune').length}</b></div><div class="metric"><span>Pregătite complet</span><b>${confirmed.filter(e=>{const r=readiness(e);return r.total>0&&r.gata===r.total;}).length}</b></div>`;
 if(S.data.user.finance)h+=`<div class="metric"><span>Valoare confirmată cunoscută</span><b>${lei0(known.reduce((a,e)=>a+(Number(e.valoare)||0),0))}</b><small>${confirmed.length-known.length} fără valoare</small></div>`;
 h+=`</div><section class="ops-panel"><h2>Încărcarea echipei</h2><div class="report-table"><table><thead><tr><th>Responsabil</th><th>Deschise</th><th>Întârziate</th><th>Finalizate</th></tr></thead><tbody>${byOwner.map(x=>`<tr><td>${esc(x.n)}</td><td>${x.open}</td><td>${x.late}</td><td>${x.done}</td></tr>`).join('')}</tbody></table></div></section>`;
 if(S.data.user.finance)h+=`<section class="ops-panel"><div class="panel-top"><div><h2>Contracte și încasări</h2><p>Registru de plăți confirmate, solduri și comision eligibil.</p></div><button class="text-btn" data-go="financiar">Deschide Financiar →</button></div></section>`;
 const start=month+'-01',end=ymAdd(month,1)+'-01',from=dayN(start)*1440,to=dayN(end)*1440;
 const spaceRows=S.data.lists.spatii.filter(sp=>sp.name!=='Terasă'&&sp.name!=='Toată locația').map(sp=>{const intervals=S.data.events.filter(e=>e.status!=='Anulat'&&(e.spatiu===sp.name||e.spatiu==='Toată locația')).map(eventInterval).map(([a,b])=>[Math.max(a,from),Math.min(b,to)]).filter(([a,b])=>a<b).sort((a,b)=>a[0]-b[0]);const days=new Set();let minutes=0,last=null;intervals.forEach(([a,b])=>{for(let i=Math.floor(a/1440);i<=Math.floor((b-1)/1440);i++)days.add(i);if(last&&a<=last[1]){minutes+=Math.max(0,b-last[1]);last[1]=Math.max(last[1],b);}else{minutes+=b-a;last=[a,b];}});return {sp,days:days.size,h:Math.round(minutes/60)};});
 h+=`<section class="ops-panel"><h2>Ocupare lunară · rezervări și blocaje</h2>${spaceRows.map(x=>`<div class="entity-row"><b>${esc(x.sp.name)}</b><div style="width:45%">${meter(x.days,(to-from)/1440)}</div><span>${x.days} zile · ${x.h} h</span></div>`).join('')}</section>`;
 if(S.data.user.finance){const names=[...new Set(confirmed.map(e=>e.adusDe).filter(Boolean))];h+=`<section class="ops-panel"><h2>Contracte aduse</h2><div class="report-table"><table><thead><tr><th>Agent</th><th>Confirmate</th><th>Valoare cunoscută</th></tr></thead><tbody>${names.map(n=>{const xs=confirmed.filter(e=>e.adusDe===n),sum=xs.reduce((a,e)=>a+(Number(e.valoare)||0),0);return `<tr><td>${esc(n)}</td><td>${xs.length}</td><td>${lei0(sum)}</td></tr>`;}).join('')}</tbody></table></div>${names.length?'':blank('Nu există contracte cu agent completat.')}</section>`;}
 $('view').innerHTML=h;bindNav($('view'));$('mgMonth').onchange=e=>{v2.mgmtMonth=e.target.value;renderManagement();};
}

function renderCinema(){
 const month=v2.cinemaMonth||S.data.now.slice(0,7);
 const list=S.data.events.filter(e=>isCinema(e)&&e.status!=='Anulat'&&e.data.startsWith(month)).sort((a,b)=>(a.data+a.start).localeCompare(b.data+b.start));
 const count=list.filter(e=>e.data>=S.data.now).length;
 const sync=S.data.cinemaSync;
 const syncStatus=sync?({WAITING:'Așteaptă prima preluare',PENDING:'Import în așteptare',RUNNING:'Import în curs',DONE:'Sincronizat',EXCEPTIONS:'Sincronizat · excepții',ERROR:'Import nereușit',DUPLICATE:'Preluare deja procesată'}[sync.status]||'În așteptare'):'';
 const syncHtml=sync?'<section class="ops-panel"><div class="panel-top"><div><h2>Sincronizare Eventbook</h2><p>Marți și miercuri, 18:00 · '+esc(syncStatus)+'</p>'+(sync.processedAt?'<p>'+esc(sync.processedAt.slice(0,10))+' · '+esc(sync.created)+' noi · '+esc(sync.existing)+' existente · '+esc(sync.tasks)+' sarcini</p>':'')+'</div></div>'+(sync.issues?.length?'<details><summary>'+esc(sync.issueCount||sync.issues.length)+' excepții de verificat</summary><ul>'+sync.issues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></details>':'')+'</section>':'';

 const check=(e,codes,label)=>{const ts=tasksOf(e.id).filter(t=>codes.includes(t.sablon)&&t.stare!=='Anulată');const done=ts.length===codes.length&&ts.every(t=>['Gata','Nu se aplică'].includes(t.stare));return cap(label+' · '+(done?'Gata':ts.length?'De pregătit':'Neverificat'),done?'green':ts.length?'amber':'neutral');};
 $('view').innerHTML=panelHeader('Cinema','Programul proiecțiilor · Sala mare · Proiecție, bar și concession',canWrite()?action('newFilm','+ Proiecție','pri'):'')+
 '<div class="toolbar"><label for="cinemaMonth">Luna</label><input id="cinemaMonth" type="month" value="'+esc(month)+'"><span>'+list.length+' proiecții · '+count+' viitoare</span></div>'+
 syncHtml+'<section class="ops-panel"><div class="panel-top"><div><h2>Programul de film</h2><p>Rezervă direct în calendarul comun, fără suprapuneri. Între proiecții: minimum '+Math.min(Number(S.data.lists.pauza)||0,15)+' min; pentru celelalte evenimente: '+esc(S.data.lists.pauza)+' min.</p></div></div>'+
 (list.length?list.map(e=>'<article class="cinema-row film-event"><div class="cinema-date"><b>'+esc(shortDay(e.data))+'</b><strong>'+esc(e.start)+' – '+esc(e.sfarsit||'—')+'</strong></div><div class="cinema-info"><button class="text-btn cinema-title" data-event="'+esc(e.id)+'">'+esc(e.titlu)+'</button><div class="hint">'+esc(e.responsabil||'Neatribuit')+' · '+esc(e.tip)+' · '+esc(estimateLabel(e))+'</div><div class="module-pills">'+check(e,['CIN01','CIN02'],'Proiecție')+check(e,['CIN03','CIN04'],'Concession')+check(e,['CIN04'],'Bar')+'</div></div><div>'+statusBadge(e)+readyBadge(e)+'</div></article>').join(''):blank('Nicio proiecție programată în această lună.'))+'</section>';
 bindNav($('view'));$('cinemaMonth').onchange=e=>{v2.cinemaMonth=e.target.value;renderCinema();};if($('newFilm'))$('newFilm').onclick=()=>openCinemaForm();
}
function openCinemaForm(){
 if(!canWrite())return toast('Nu ai dreptul de a adăuga proiecții.');
 const month=v2.cinemaMonth||S.data.now.slice(0,7),day=S.data.now.startsWith(month)?S.data.now:month+'-01';
 const cinemaTasks=(S.data.templates||[]).filter(t=>t.modul==='cinema');
 const preview=cinemaTasks.length?'<ul>'+cinemaTasks.map(t=>'<li>'+esc(t.sarcina)+' · '+esc(t.responsabil.startsWith('@')?'Din fișa evenimentului':t.responsabil||'Neatribuit')+' · '+esc(t.rez?'R+'+t.zile:t.zile===0?'În ziua proiecției':t.zile>0?t.zile+' zile înainte':(-t.zile)+' zile după')+'</li>').join('')+'</ul>':'<p class="hint">Șabloanele Cinema lipsesc. Contactează managerul.</p>';
 openSheet('<div class="sheet-heading"><div class="eyebrow">CINEMA / SALA MARE</div><h3>Proiecție nouă</h3><p>O reprezentație = o rezervare în calendarul comun. Responsabilitățile și termenele sunt preluate din Șabloane.</p></div><label>Titlu film *</label><input id="filmTitle" placeholder="Titlul filmului"><label>Data *</label><input id="filmDate" type="date" value="'+esc(day)+'"><div class="row2"><div><label>Început *</label><input id="filmStart" type="time" value="18:00"></div><div><label>Final *</label><input id="filmEnd" type="time"></div></div><label>Acces public de la (opțional)</label><input id="filmAccess" type="time"><label>Status</label><select id="filmStatus">'+dropdown(['Confirmat','Opțiune'],'Confirmat')+'</select><label>Responsabil program</label><select id="filmOwner">'+ownerOptions('Ioana')+'</select><label for="filmGuests">Număr persoane estimate</label><input id="filmGuests" type="number" min="0" step="1" placeholder="Necunoscut"><div class="hint">Pentru pregătirea barului; poți completa ulterior.</div><label>Note operaționale (format, versiune, subtitrare)</label><textarea id="filmNote"></textarea><div class="suggested"><b>Sarcini generate automat</b><p>Sarcinile sunt configurate în foaia Șabloane. Intervalul include accesul public, dacă este completat.</p>'+preview+'</div><div class="actions">'+action('filmSave','Adaugă proiecția','pri')+action('filmCancel','Renunță')+'</div>');
 $('filmCancel').onclick=closeSheet;
 const save=()=>{const event={titlu:$('filmTitle').value.trim(),tip:'Proiecție film',spatiu:'Sala mare',data:$('filmDate').value,start:$('filmStart').value,sfarsit:$('filmEnd').value,acces:$('filmAccess').value,status:$('filmStatus').value,responsabil:$('filmOwner').value,participanti:$('filmGuests').value,note:$('filmNote').value,module:'cinema',vizibil:'Public'};
 if(!event.titlu||!actualDate(event.data)||!actualTime(event.start)||!actualTime(event.sfarsit)||event.start===event.sfarsit)return toast('Completează titlul, data și intervalul complet al proiecției.');
 if(event.participanti!==''&&estimatedPeople(event)===null)return toast('Introdu un număr întreg de persoane estimate.');
 if(event.acces&&event.acces>event.start)return toast('Accesul public trebuie să fie înainte de început.');
 perform('save',{event,opts:{}},r=>{if(r.needsConfirm)return toast('Suprapunere: '+r.conflicts.map(c=>c.titlu+' · '+c.data+' '+c.start).join('; '),8000);r.events.forEach(replaceEvent);mergeById(S.data.tasks,r.tasks);v2.cinemaMonth=event.data.slice(0,7);closeSheet();renderCinema();toast('Proiecție adăugată în calendar');});};
 $('filmSave').onclick=save;
}

/* Financial dashboard. Values are in bani to avoid rounding discrepancies. */
const financeWritable=()=>!!S.data.financeReady&&S.data.user.financeWrite===true;
function financeRows(){
 const ledger=S.data.financialLedger||[],events=S.data.events.concat(S.data.archivedFinancialEvents||[]);
 return events.filter(e=>!e.sharedContractId&&((e.status==='Confirmat'&&!isBlock(e))||ledger.some(r=>r.eventId===e.id)||(S.data.invoices||[]).some(r=>r.eventId===e.id)||(S.data.documents||[]).some(r=>r.eventId===e.id&&r.tip==='Factură'))).map(e=>({e,linked:events.filter(x=>x.sharedContractId===e.id),...financeTotals(e,ledger)}));
}
function financeMoney(cents){return cents==null?'—':new Intl.NumberFormat('ro-RO',{style:'currency',currency:'RON',minimumFractionDigits:2}).format(cents/100);}
function financeSum(rows){
 const out=['contract','received','balance','eligible','settled','due','excess'].reduce((o,k)=>(o[k]=rows.reduce((s,r)=>s+(r[k]||0),0),o),{});
 out.missing=rows.filter(r=>r.contract===null).length;
 out.unknownReceived=rows.filter(r=>r.contract===null&&r.received>0).length;
 out.unknownAgent=rows.filter(r=>!String(r.e.adusDe||'').trim()).length;
 if(rows.length&&out.missing===rows.length){out.contract=null;out.balance=null;}
 return out;
}
function financeIncomplete(r){return r.contract===null||r.pending||!String(r.e.adusDe||'').trim();}
function financeCanEditContract(e){return canWrite()&&S.data.user.finance&&e.arhivat!=='DA'&&!e.sharedContractId&&(isManager()||!(S.data.financialLedger||[]).some(r=>r.eventId===e.id&&!r.anulatLa));}
function financeStateSummary(e,r){
 const docs=(S.data.documents||[]).filter(x=>x.eventId===e.id&&isUploadedContract(x));
 const invoices=(S.data.invoices||[]).filter(x=>x.eventId===e.id).concat((S.data.documents||[]).filter(x=>x.eventId===e.id&&x.tip==='Factură'&&x.documentKey).map(x=>({...x,dataFactura:x.dataEmitere})));
 const group=S.data.events.filter(x=>x.id===e.id||x.sharedContractId===e.id);
 const programs=(group.length?group:[e]).map(x=>programDocumentState(x,S.data.events));
 const conflicts=[...new Map(programs.flatMap(x=>x.conflicts).map(x=>[x.id,x])).values()];
 const program=conflicts.length?{label:'Posibilă suprapunere',tone:'red'}:programs.length>1?{label:programs.every(x=>x.label==='Confirmat')?'Confirmat · '+programs.length+' reprezentații':'Stări diferite · verifică reprezentațiile',tone:programs.every(x=>x.label==='Confirmat')?'green':'amber'}:programs[0];
 return {states:[['Contract',contractDocumentState(docs,S.data.contractSignatures||[],S.data.signatureReady)],['Factură',invoiceDocumentState(e,invoices,S.data.invoiceDocsReady)],['Încasare',paymentDocumentState(r,S.data.financeReady)],['Program',program]],conflicts};
}
function financeStateHtml(e,r,detail=false){
 const {states,conflicts}=financeStateSummary(e,r);
 return (detail?'<div class="contract-panel"><h4>Stări independente</h4>':'<div class="finance-states">')+states.map(([label,status])=>'<div style="margin:3px 0"><small>'+label+':</small> '+cap(status.label,status.tone)+'</div>').join('')+(detail&&conflicts.length?'<p class="hint">Suprapuneri posibile (intervale din calendar, inclusiv durate estimate): '+conflicts.map(x=>esc(x.titlu+' · '+x.data+' '+x.start)).join('; ')+'</p>':'')+'</div>';
}
function financeStatus(r){if(r.e.status!=='Confirmat')return cap('De reconciliat','amber');if(r.contract===null)return cap(r.received>0?'Încasare fără valoare contractuală':'Valoare lipsă','amber');if(r.received>r.contract)return cap('Încasat peste contract','amber');if(r.contract===0)return cap('Contract zero','neutral');return r.received===0?cap('Fără confirmare','amber'):r.balance===0?cap('Încasat integral','green'):cap('Parțial','blue');}
function invoiceStatusHtml(e,r){
 const invoiceStates=(S.data.documentArrears||[]).filter(x=>x.eventId===e.id);
 if(invoiceStates.length)return invoiceStates.map(x=>'<div class="invoice-due"><small>'+esc(x.numar||'Factură')+' · '+esc(x.scadenta)+'</small> '+(x.overdue?cap('Restantă · '+financeMoney(x.remaining),'red'):x.remaining===0?cap('Încasată','green'):cap('De încasat · '+financeMoney(x.remaining),'amber'))+(x.needsAllocation?'<small>Verifică repartizarea încasărilor pe facturi</small>':'')+'</div>').join('');
 const due=invoiceDeadline(e);
 if(!e.invoiceSent)return '<small>Factură: transmitere neînregistrată</small>';
 if(!due)return '<small>Factură transmisă: '+esc(e.invoiceSent)+' · scadență de confirmat</small>';
 const overdue=r.balance>0&&due.date<S.data.now;
 return '<small>Scadență '+(due.estimated?'estimată ':'')+esc(due.date)+'</small>'+(overdue?cap('Restanță','red'):'');
}
const INVOICE_UI_FIELDS={numar:'Serie și număr factură',dataFactura:'Data emiterii',moneda:'Monedă (cod ISO, ex. RON)',net:'Valoare fără TVA',tva:'TVA',total:'Total factură',scadenta:'Scadență înscrisă în factură'};
const invoiceDocWritable=e=>!!S.data.invoiceDocsReady&&!S.data.user.readonly&&S.data.user.finance&&S.data.user.financeWrite===true&&e.arhivat!=='DA'&&!e.sharedContractId;
function invoiceDocMoney(v,c){if(v==null||v==='')return '—';return Number(v).toLocaleString('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2})+(c?' '+c:'');}
function invoiceDocsPanel(e,r){
 if(S.data.invoiceDocsReady===undefined)return '';
 if(!S.data.invoiceDocsReady)return '<div class="dependency">Registrul facturilor este indisponibil. Încasările și contractul rămân accesibile.</div>';
 const docs=(S.data.invoices||[]).filter(x=>x.eventId===e.id).sort((a,b)=>String(b.dataFactura||b.creatLa).localeCompare(String(a.dataFactura||a.creatLa)));
 const numbers=docs.map(x=>String(x.numar||'').trim().toUpperCase()).filter(Boolean),duplicateNumbers=new Set(numbers).size!==numbers.length;
 const valid=docs.length&&!duplicateNumbers&&docs.every(x=>x.moneda==='RON'&&x.net!==''&&x.net!=null&&Number.isFinite(Number(x.net)));
 const net=valid?docs.reduce((s,x)=>s+Math.round(Number(x.net)*100),0):null;
 const compare=duplicateNumbers?'<div class="dependency">Același număr apare în mai multe PDF-uri. Verifică dacă sunt copii sau documente distincte; comparația totalurilor este suspendată.</div>':net!==null&&r.contract!==null?'<p class="hint">Facturi înregistrate fără TVA: <b>'+financeMoney(net)+'</b> · valoare contractuală: '+financeMoney(r.contract)+'</p>'+(net===r.contract?cap('Total net egal cu contractul','green'):cap('Diferență netă: '+financeMoney(net-r.contract)+' · verifică facturarea parțială / storno','amber')):docs.length?'<p class="hint">Comparația necesită toate valorile nete în RON și valoarea contractuală.</p>':'';
 return '<div class="contract-panel"><div class="panel-top"><div><h4>Facturi PDF</h4><p>Documente aferente contractului principal · '+docs.length+' PDF</p></div></div>'+
 (docs.length?docs.map(x=>'<div class="contract-doc"><div><b>'+esc(x.numar||x.filename)+'</b><small>'+esc(x.filename)+' · '+esc(x.dataFactura||'Data necompletată')+'</small><small>Net '+esc(invoiceDocMoney(x.net,x.moneda))+' · TVA '+esc(invoiceDocMoney(x.tva,x.moneda))+' · Total '+esc(invoiceDocMoney(x.total,x.moneda))+'</small><small>Scadență: '+esc(x.scadenta||'—')+'</small></div><div class="contract-actions"><button class="btn sec" data-invoice-view="'+esc(x.id)+'">Vezi PDF</button><button class="btn sec" data-invoice-download="'+esc(x.id)+'">↓ PDF</button>'+(invoiceDocWritable(e)?'<button class="btn sec" data-invoice-edit="'+esc(x.id)+'">Date factură</button>':'')+'</div></div>').join(''):blank('Nicio factură PDF încărcată.'))+
 compare+'<p class="hint">Stare încasări la nivel de contract: '+financeStatus({...r,e})+'. Încasările confirmate nu sunt repartizate automat pe facturi. Încărcarea PDF nu confirmă plata.</p>'+
 (invoiceDocWritable(e)&&!S.data.documentReady?action('uploadInvoice','+ Încarcă factură PDF','pri'):'')+'</div>';
}
function bindInvoiceDocs(e){
 const find=id=>(S.data.invoices||[]).find(x=>x.id===id&&x.eventId===e.id);
 if($('uploadInvoice'))$('uploadInvoice').onclick=()=>openInvoiceUpload(e);
 $('sheet').querySelectorAll('[data-invoice-edit]').forEach(b=>b.onclick=()=>{const row=find(b.dataset.invoiceEdit);if(row)openInvoiceEdit(e,row);});
 $('sheet').querySelectorAll('[data-invoice-download]').forEach(b=>b.onclick=()=>invoiceDownload(e,b.dataset.invoiceDownload,false));
 $('sheet').querySelectorAll('[data-invoice-view]').forEach(b=>b.onclick=()=>invoiceDownload(e,b.dataset.invoiceView,true));
}
async function invoiceDownload(e,id,view){
 const tab=view?window.open('about:blank','_blank'):null;
 if(tab)tab.opener=null;
 if(view&&!tab)return toast('Permite deschiderea unei file noi sau descarcă PDF-ul.');
 const ok=await perform('invoice_get',{eventId:e.id,id},r=>{
   if(!tab){saveContractPdf(r);return;}
   const bytes=Uint8Array.from(atob(r.base64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));tab.location.href=url;setTimeout(()=>URL.revokeObjectURL(url),120000);
 });
 if(!ok&&tab)tab.close();
}
function openInvoiceUpload(e){
 if(!invoiceDocWritable(e))return;
 openSheet('<div class="sheet-heading"><div class="eyebrow">FINANCIAR / FACTURĂ</div><h3>Încarcă factură PDF</h3><p>'+esc(e.titlu)+'</p></div><label for="invoiceFile">Fișier PDF (maximum 10 MB)</label><input id="invoiceFile" type="file" accept="application/pdf,.pdf"><p class="hint">PDF-ul se salvează în dosarul privat al contractului principal. Poți încărca mai multe facturi. Nicio sumă sau încasare nu se modifică automat.</p><div class="actions">'+action('invoiceUploadSave','Încarcă PDF','pri')+action('invoiceBack','Înapoi')+'</div>');
 $('invoiceBack').onclick=()=>openFinanceEvent(e.id);
 $('invoiceUploadSave').onclick=async()=>{
  const f=$('invoiceFile').files[0],button=$('invoiceUploadSave');
  if(!f||!/\.pdf$/i.test(f.name)||f.size<=0||f.size>CONTRACT_SIZE_LIMIT)return toast('Alege un PDF valid de maximum 10 MB.');
  button.disabled=true;
  try{const base64=await pdfFromFile(f);await perform('invoice_upload',{eventId:e.id,filename:f.name,base64},res=>{mergeById(S.data.invoices,[res.row]);render();openInvoiceEdit(e,res.row);toast(res.duplicate?'Factura era deja încărcată.':'Factură PDF salvată.');});}
  catch(err){toast(err.message||'Încărcare nereușită.');}finally{button.disabled=false;}
 };
}
function openInvoiceEdit(e,row,review=null){
 if(!invoiceDocWritable(e))return;
 const facts=review?.facts||{},draft=review?.draft||row;
 const controls=Object.entries(INVOICE_UI_FIELDS).map(([k,label])=>{
  const val=draft[k]??'',fact=facts[k];
  const type=['dataFactura','scadenta'].includes(k)?'date':['net','tva','total'].includes(k)?'number':'text';
  return '<label for="inv_'+k+'">'+esc(label)+'</label><input id="inv_'+k+'" type="'+type+'" '+(type==='number'?'step="0.01" ':'')+'value="'+esc(val)+'">'+(fact?'<p class="hint">AI: <b>'+esc(fact.value)+'</b> · '+esc(fact.evidence)+(fact.page?' · p. '+fact.page:'')+' <button class="text-btn" data-invoice-fact="'+k+'">Preia</button></p>':'');
 }).join('');
 openSheet('<div class="sheet-heading"><div class="eyebrow">FINANCIAR / FACTURĂ</div><h3>Date factură</h3><p>'+esc(e.titlu)+' · '+esc(row.filename)+'</p></div><div class="actions">'+action('invoicePdfView','Vezi PDF')+action('invoicePdfDownload','↓ PDF')+(S.data.contractAiReady?action('invoiceAi','✦ Analizează factura','pri'):'')+'</div>'+(review?'<div class="suggested"><b>Rezultat AI · verifică înainte de salvare</b><p>Preia câmpurile individual sau pe toate. Valorile existente nu sunt suprascrise automat.</p>'+action('invoiceUseFacts','Preia toate propunerile')+(review.warnings||[]).map(w=>'<p>'+esc(w)+'</p>').join('')+'</div>':'')+controls+'<p class="hint">Lasă necompletat unde factura nu precizează valoarea. 0 este o valoare explicită. Scadența documentului nu înlocuiește data transmiterii facturii sau scadența contractuală confirmată. Nu se confirmă nicio încasare.</p><div class="actions">'+action('invoiceMetaSave','Salvează datele facturii','pri')+action('invoiceBack','Înapoi')+'</div>');
 const fields=()=>Object.fromEntries(Object.keys(INVOICE_UI_FIELDS).map(k=>[k,$('inv_'+k).value.trim()]));
 $('invoiceBack').onclick=()=>openFinanceEvent(e.id);$('invoicePdfView').onclick=()=>invoiceDownload(e,row.id,true);$('invoicePdfDownload').onclick=()=>invoiceDownload(e,row.id,false);
 $('sheet').querySelectorAll('[data-invoice-fact]').forEach(b=>b.onclick=()=>{$('inv_'+b.dataset.invoiceFact).value=facts[b.dataset.invoiceFact].value;});
 if($('invoiceUseFacts'))$('invoiceUseFacts').onclick=()=>{for(const [k,f] of Object.entries(facts))$('inv_'+k).value=f.value;};
 if($('invoiceAi'))$('invoiceAi').onclick=()=>{
  if(!confirm('Factura PDF va fi transmisă serviciului AI pentru extragerea datelor. Nu se modifică contractul sau încasările. Continui?'))return;
  const draft=fields();
  perform('invoice_analyze',{eventId:e.id,id:row.id,consent:true},res=>{if(res.expectedModified!==row.modificatLa){toast('Factura a fost modificată. Reîncarcă.');return;}openInvoiceEdit(e,row,{...res.result,draft});});
 };
 $('invoiceMetaSave').onclick=()=>perform('invoice_save',{eventId:e.id,id:row.id,expectedModified:row.modificatLa,fields:fields()},res=>{mergeById(S.data.invoices,[res.row]);render();openFinanceEvent(e.id);toast('Date factură salvate.');});
}

function invoicePanel(e,r){
 return '<div class="contract-panel"><h4>Factură și scadență</h4>'+(e.contractRef||e.contractDate?'<p><b>Contract:</b> '+esc([e.contractRef,e.contractDate].filter(Boolean).join(' · '))+'</p>':'')+'<p>'+esc(e.paymentTerms||'Termen contractual necompletat')+'</p>'+invoiceStatusHtml(e,r)+(financeWritable()&&e.arhivat!=='DA'?'<label>Data transmiterii facturii</label><input type="date" id="invoiceSent" max="'+esc(S.data.now)+'" value="'+esc(e.invoiceSent||'')+'"><label>Scadență confirmată (opțional)</label><input type="date" id="invoiceDue" value="'+esc(e.invoiceDueOverride||'')+'"><p class="hint">Termenul în zile lucrătoare este estimat luni–vineri, fără sărbători legale. Contabilitatea confirmă data exactă; clauzele complexe nu sunt calculate automat.</p>'+action('invoiceSave','Salvează informațiile facturii','pri'):'')+'</div>';
}
function renderFinance(){
 if(!S.data.user.finance)return;
 const month=v2.finMonth||'',query=(v2.finSearch||'').toLowerCase(),filter=v2.finFilter||'all';
 const cohort=financeRows().filter(r=>!month||r.e.data.startsWith(month)),total=financeSum(cohort);
 const rows=cohort.filter(r=>!query||[r.e.titlu,r.e.adusDe,r.e.data,...r.linked.map(x=>x.titlu+' '+x.data)].join(' ').toLowerCase().includes(query)).filter(r=>filter==='all'||(filter==='open'?(r.balance===null||r.balance>0||(S.data.documentArrears||[]).some(x=>x.eventId===r.e.id&&x.overdue)):filter==='commission'?r.attributed:filter==='incomplete'?financeIncomplete(r):r.excess>0)).sort((a,b)=>a.e.data.localeCompare(b.e.data));
 const screeningUnknown=cohort.filter(r=>r.contract===null&&r.e.tip==='Proiecție film'&&r.received===0&&!(S.data.invoices||[]).some(x=>x.eventId===r.e.id)).length;
 const kpi=(title,val,sub,cls='')=>`<div class="metric ${cls}"><span>${title}</span><b>${financeMoney(val)}</b><small>${sub}</small></div>`;
 $('view').innerHTML=panelHeader('Financiar','Contractat, încasat efectiv și comision datorat · în lei')+
 (!S.data.financeReady?'<div class="dependency">Registrul de încasări încă nu este configurat. Nicio sumă veche de avans nu este considerată încasată.</div>':'')+
 `<div class="toolbar"><label for="finMonth">Luna evenimentului financiar principal</label><input id="finMonth" type="month" value="${esc(month)}">${action('finAll','Toate lunile')}<select id="finFilter">${dropdown(['all','open','incomplete','commission','excess'],filter)}</select><input id="finSearch" placeholder="Caută eveniment / agent" value="${esc(v2.finSearch||'')}"></div><div class="metrics finance-kpis">${kpi('Valoare contractuală cunoscută',total.contract,total.missing?'Total parțial · '+total.missing+' fără valoare':'Toate valorile înregistrate')}${kpi('Încasat confirmat',total.received,'Conform registrului')}${kpi('Rest de încasat cunoscut',total.balance,total.missing?'Total parțial · '+total.missing+' resturi necunoscute':'Contracte cu valoare cunoscută','warn')}${kpi('Comision Ioana eligibil',total.eligible,(S.data.commissionRates?'20% / 25%':'20%')+' din profitul net · '+cohort.filter(r=>r.pending).length+' cu bază neconfirmată · '+total.unknownAgent+' agent neatribuit')}${kpi('Comision deja decontat',total.settled,'Facturat sau plătit, o singură dată')}${kpi('Ioana · de facturat suplimentar',total.due,'Nu include comisioane deja decontate')}${kpi('Comision în plus',total.excess,'De reconciliat cu contabilitatea',total.excess?'risk':'')}</div>${total.missing||total.unknownAgent?'<div class="dependency" role="status"><b>Situație financiară incompletă</b><p>'+total.missing+' contracte fără valoare; '+total.unknownReceived+' cu încasări confirmate fără valoare contractuală; '+total.unknownAgent+' cu agent neatribuit. Totalurile cunoscute nu reflectă toate obligațiile. Nu toate evenimentele fără sumă sunt contracte comerciale. '+(screeningUnknown?screeningUnknown+' sunt proiecții obișnuite fără sumă sau factură înregistrată. ':'')+'Verifică tipul și documentele înainte de reconciliere.</p>'+action('finIncomplete','Vezi datele incomplete')+'</div>':''}<section class="ops-panel"><div class="panel-top"><div><h2>Contracte · situație individuală</h2><p>Avansul din fișa evenimentului nu este o încasare. Confirmarea necesită sumă, dată și referință.</p></div></div><div class="report-table"><table class="finance-table"><thead><tr><th>Eveniment / agent</th><th>Contractat</th><th>Încasat</th><th>Rest</th><th>Profit net</th><th>Comision eligibil</th><th>Decontat</th><th>De facturat suplimentar</th><th>În plus</th><th>Stare</th></tr></thead><tbody>${rows.map(r=>`<tr><td><button class="text-btn" data-fin-event="${esc(r.e.id)}">${esc(r.e.titlu)}</button><small>${esc(r.e.data)} · ${esc(r.e.adusDe||'Agent neatribuit')+(r.linked.length?' · '+(r.linked.length+1)+' reprezentații':'')}${r.e.arhivat==='DA'?' · Arhivat':''}</small></td><td>${financeMoney(r.contract)}</td><td>${financeMoney(r.received)}</td><td>${financeMoney(r.balance)}</td><td>${r.attributed?financeMoney(r.netProfit):'—'}</td><td>${r.attributed?'<small>'+ (r.rate===null?'Procent invalid':r.rate+'%')+'</small>':''}${r.pending?cap('Deduceri / bază de confirmat','amber'):financeMoney(r.eligible)}</td><td>${financeMoney(r.settled)}</td><td><b>${r.pending?'—':financeMoney(r.due)}</b></td><td>${r.excess?cap(financeMoney(r.excess),'red'):'—'}</td><td>${financeStateHtml(r.e,r)}${invoiceStatusHtml(r.e,r)}${S.data.invoiceDocsReady?'<small>'+((S.data.invoices||[]).filter(x=>x.eventId===r.e.id).length+(S.data.documents||[]).filter(x=>x.eventId===r.e.id&&x.tip==='Factură'&&x.documentKey).length)+' PDF factură (incl. istoric)</small>':''}</td></tr>`).join('')}</tbody></table></div>${rows.length?'':blank('Nu există contracte în acest filtru.')}</section><p class="hint">Exclusiv pentru contractele confirmate cu „Contact adus de: Ioana”: ${S.data.commissionRates?'20% sau 25%, conform procentului ales pe contract':'20%'} din profitul net pozitiv (valoarea contractuală fără TVA − costurile evenimentului − RADEF − taxele aferente), după încasarea integrală. Toate cele trei deduceri trebuie confirmate de contabilitate, inclusiv 0 lei unde nu se aplică. Datele incomplete nu generează comision eligibil; decontările istorice rămân vizibile și se reconciliază după confirmarea bazei. Rândurile anulate rămân în istoric. Contractele comune sunt contabilizate o singură dată, în luna evenimentului financiar principal. Sumele afișate sunt pe contracte, nu fluxul bancar al lunii.</p>`;
 if($('finIncomplete'))$('finIncomplete').onclick=()=>{v2.finFilter='incomplete';renderFinance();};
 const labels={all:'Toate stările',open:'Rest de încasat',incomplete:'Date incomplete',commission:'Comision Ioana',excess:'Comision în plus'};Array.from($('finFilter').options).forEach(o=>{const key=o.value;o.value=key;o.textContent=labels[key];});
 $('finMonth').onchange=e=>{v2.finMonth=e.target.value;renderFinance();};$('finAll').onclick=()=>{v2.finMonth='';renderFinance();};$('finFilter').onchange=e=>{v2.finFilter=e.target.value;renderFinance();};$('finSearch').onchange=e=>{v2.finSearch=e.target.value;renderFinance();};$('view').querySelectorAll('[data-fin-event]').forEach(b=>b.onclick=()=>openFinanceEvent(b.dataset.finEvent));
}
function financeDeductionPanel(e,r){
 if(!r.attributed)return '<p class="hint">Comisionul Ioana se aplică numai contractelor confirmate cu „Contact adus de: Ioana”.</p>';
 const items=[['Costuri eveniment',r.costs],['RADEF',r.radef],['Taxe',r.taxes]];
 const cell=(label,value,type)=>'<div>'+esc(label)+'</div><div>'+financeMoney(value)+(value===null&&financeWritable()&&type?' <button class="text-btn" data-fin-deduction="'+esc(type)+'">Confirmă totalul</button>':'')+'</div>';
 return '<div class="contract-panel"><h4>Calcul comision · profit net</h4><p class="hint">Totaluri finale în lei, fără dublarea cheltuielilor. Costurile exclud RADEF și taxele, care se deduc distinct. Confirmă explicit 0 lei dacă nu se aplică. După o corecție a bazei, reverifică deducerile ulterioare.</p><div class="kv">'+
 cell('Valoare contractuală fără TVA',r.contract)+cell('1. Minus costuri eveniment',r.costs,items[0][0])+cell('Rămas după costuri',r.afterCosts)+cell('2. Minus RADEF',r.radef,items[1][0])+cell('Rămas după RADEF',r.afterRadef)+cell('3. Minus taxe',r.taxes,items[2][0])+cell('Profit net',r.netProfit)+'</div>'+
 (r.pending?'<p class="hint">Bază necunoscută: confirmă valoarea și toate deducerile înainte de calculul comisionului. Decontările anterioare nu se șterg.</p>':'<p class="hint">Comision: '+r.rate+'% din profitul net pozitiv, numai după încasarea integrală.</p>')+'</div>';
}
function financeRatePanel(e,r){
 if(!S.data.commissionRates)return '';
 const editable=financeWritable()&&isManager()&&e.arhivat!=='DA';
 return '<div class="contract-panel"><h4>Procent comision</h4>'+(editable?'<label for="financeRate">Procent aplicat contractului principal</label><select id="financeRate"><option value="20"'+(r.rate===20?' selected':'')+'>20%</option><option value="25"'+(r.rate===25?' selected':'')+'>25%</option></select>'+action('financeRateSave','Salvează procentul','pri'):'<p>'+(r.rate===null?'Procent invalid':r.rate+'%')+'</p>')+'<p class="hint">Comisionul se aplică numai contractelor eligibile atribuite Ioanei. Reprezentațiile aceluiași contract nu dublează comisionul. Înregistrările decontate rămân în istoric.</p></div>';
}
function openFinanceEvent(id){
 if(!S.data.user.finance)return;
 const e=S.data.events.concat(S.data.archivedFinancialEvents||[]).find(x=>x.id===id);if(!e)return;if(e.sharedContractId)return openFinanceEvent(e.sharedContractId);const ledger=S.data.financialLedger||[],r=financeTotals(e,ledger),rows=ledger.filter(x=>x.eventId===id).sort((a,b)=>b.data.localeCompare(a.data));
 openSheet(`<div class="sheet-heading"><div class="eyebrow">FINANCIAR / REGISTRU</div><h3>${esc(e.titlu)}</h3><p>${esc(e.data)} · Contact adus de: ${esc(e.adusDe||'Neatribuit')}</p></div>${financeStateHtml(e,r,true)}${r.contract===null?'<div class="dependency"><b>Valoare contractuală lipsă</b><p>'+ (r.received>0?'Există încasări confirmate. ':'')+'Restul de încasat nu poate fi calculat. Completează valoarea din documentul contractual.</p></div>':''}${financeCanEditContract(e)?'<div class="actions">'+action('editFinanceFields','Editează valoarea și agentul','sec')+'</div>':''}${S.data.events.some(x=>x.sharedContractId===id)?'<div class="suggested"><b>Contract comun · reprezentații incluse</b>'+S.data.events.filter(x=>x.sharedContractId===id).map(x=>'<p>'+esc(x.data+' · '+x.start+' · '+x.titlu)+'</p>').join('')+'</div>':''}<div class="kv"><div>Valoare contract</div><div>${financeMoney(r.contract)}</div><div>Avans contractual (neconfirmat)</div><div>${financeMoney(financeCents(e.avans))}</div><div>Încasat confirmat</div><div>${financeMoney(r.received)}</div><div>Rest de încasat</div><div>${financeMoney(r.balance)}</div><div>Comision eligibil</div><div>${r.pending?'În așteptarea deducerilor':financeMoney(r.eligible)}${r.contract!==null&&r.balance>0?' · așteaptă încasarea integrală':''}</div><div>Comision deja decontat</div><div>${financeMoney(r.settled)}</div><div>De facturat suplimentar</div><div><b>${r.pending?'—':financeMoney(r.due)}</b></div>${r.excess?'<div>Comision în plus</div><div>'+cap(financeMoney(r.excess),'red')+'</div>':''}</div>${invoiceDocsPanel(e,r)}${financeRatePanel(e,r)}${financeDeductionPanel(e,r)}${financeWritable()?'<div class="actions">'+action('newReceipt','+ Confirmă încasare','pri')+action('newCommission','+ Comision decontat')+'</div>':'<p class="hint">Doar persoanele autorizate pentru confirmări financiare pot confirma sau corecta plățile și deducerile.</p>'}${invoicePanel(e,r)}${contractPanel(e)}<h4>Istoric confirmări</h4>${rows.map(x=>`<div class="history-entry"><b>${esc(x.tip)} · ${financeMoney(financeCents(x.suma))}</b> ${x.anulatLa?cap('Anulat','red'):cap('Confirmat','green')}<small>${esc(x.data)} · ${esc(x.referinta)} · ${esc(x.confirmatDe||'')} · ${esc(x.confirmatLa||'')}</small>${x.note?'<p>'+esc(x.note)+'</p>':''}${x.anulatLa?'<small>'+esc(x.anulatDe+' · '+x.anulatLa+' · '+x.motivAnulare)+'</small>':financeWritable()?'<button class="text-btn" data-fin-void="'+esc(x.id)+'">Anulează înregistrarea</button>':''}</div>`).join('')||blank('Nicio încasare, deducere sau decontare confirmată.')}<div class="actions">${canWrite()&&e.arhivat!=='DA'?action('editContract','Editează contract'):''}${action('finClose','Închide')}</div>`);
 if($('financeRateSave'))$('financeRateSave').onclick=()=>{const rate=$('financeRate').value;if(r.settled>0&&Number(rate)!==r.rate&&!confirm('Există comision decontat. Schimbarea procentului recalculează diferența, fără a șterge istoricul. Continui?'))return;perform('finance_rate',{eventId:e.id,expectedModified:e.modificatLa,rate},res=>{replaceEvent(res.event);render();openFinanceEvent(e.id);toast('Procent comision salvat.');});};
 bindInvoiceDocs(e);
 if($('invoiceSave'))$('invoiceSave').onclick=()=>perform('finance_invoice',{eventId:e.id,expectedModified:e.modificatLa,sent:$('invoiceSent').value,due:$('invoiceDue').value},res=>{replaceEvent(res.event);render();openFinanceEvent(e.id);toast('Date factură salvate.');});
 if($('editFinanceFields'))$('editFinanceFields').onclick=()=>openFinanceFields(e);
 bindContractActions($('sheet'),e);$('finClose').onclick=closeSheet;if($('editContract'))$('editContract').onclick=()=>openForm(e);if($('newReceipt'))$('newReceipt').onclick=()=>openFinanceEntry(e,'Încasare',r);if($('newCommission'))$('newCommission').onclick=()=>openFinanceEntry(e,'Comision decontat',r);
 $('sheet').querySelectorAll('[data-fin-deduction]').forEach(b=>b.onclick=()=>openFinanceEntry(e,b.dataset.finDeduction,r));
 $('sheet').querySelectorAll('[data-fin-void]').forEach(b=>b.onclick=()=>{const reason=prompt('Motivul anulării confirmării (rămâne în istoric):');if(!reason?.trim())return;perform('finance_void',{id:b.dataset.finVoid,reason},async resp=>{mergeById(S.data.financialLedger,[resp.row]);if(S.data.documentReady)await reloadDocumentData();else render();openFinanceEvent(id);});});
}
function openFinanceFields(e){
 if(!financeCanEditContract(e))return;
 openSheet('<h3>Valoare contractuală și agent</h3><p class="hint">'+esc(e.titlu)+' · Editează numai datele contractuale confirmate. Încasările și reprezentațiile asociate rămân neschimbate.</p><label>Valoare contractuală (lei)</label><input id="finContractValue" type="number" step="0.01" min="0" value="'+esc(e.valoare??'')+'"><p class="hint">Lasă gol dacă este necunoscută. Înscrie zero numai dacă prețul contractual este explicit zero. Pentru baza comisionului verifică tratamentul TVA.</p><label>Contact adus de</label><input id="finAgent" list="finAgentList" value="'+esc(e.adusDe||'')+'" placeholder="Neatribuit"><datalist id="finAgentList">'+S.data.lists.responsabili.map(x=>'<option value="'+esc(x)+'">').join('')+'</datalist><p class="hint">Responsabilul evenimentului nu este automat agentul comercial.</p><div class="actions">'+action('finFieldsSave','Salvează','pri')+action('finFieldsBack','Înapoi')+'</div>');
 $('finFieldsBack').onclick=()=>openFinanceEvent(e.id);
 $('finFieldsSave').onclick=async()=>{
  const value=$('finContractValue').value.trim(),agent=$('finAgent').value.trim();
  if(value!==''&&financeCents(value)===null)return toast('Valoare invalidă.');
  const button=$('finFieldsSave');button.disabled=true;
  try{await perform('save',{event:{id:e.id,valoare:value,adusDe:agent},opts:{expectedModified:e.modificatLa}},r=>{
   if(r.staleEdit){replaceEvent(r.current);render();openFinanceEvent(e.id);return toast('Date modificate între timp. Verifică din nou.');}
   if(r.needsConfirm){toast('Suprapunere existentă. Verifică fișa completă a evenimentului.',6000);return;}
   if(!Array.isArray(r.events)||!r.events.length)return toast('Salvarea nu a fost confirmată.');
   r.events.forEach(replaceEvent);mergeById(S.data.tasks,r.tasks||[]);render();openFinanceEvent(e.id);toast('Date contractuale salvate.');
  });}finally{button.disabled=false;}
 };
}
function openFinanceEntry(e,tip,totals){
 if(!financeWritable())return;
 const comm=tip==='Comision decontat',deduction=FIN_DEDUCTIONS.includes(tip);const suggested=deduction?null:comm?totals.due:totals.balance;
 const deductionHint=tip==='Costuri eveniment'?'Totalul costurilor aferente evenimentului, fără RADEF și fără taxele înscrise separat.':tip==='RADEF'?'Suma finală datorată RADEF pentru acest contract, după verificarea costurilor.':'Taxele aferente contractului, determinate după costuri și RADEF. Nu dubla TVA sau alte sume deja deduse.';
 openSheet(`<h3>${deduction?'Confirmă total: '+esc(tip):comm?'Comision facturat / plătit':'Confirmă încasarea facturii'}</h3><p class="hint">${esc(e.titlu)} · ${deduction?esc(deductionHint)+' Introdu totalul final documentat, nu o tranșă. Dacă nu se aplică, înscrie explicit 0 lei.':comm?'Înregistrează o singură dată aceeași decontare, chiar dacă ulterior factura se plătește.':'Verifică plata efectivă în extrasul bancar / casă, inclusiv pentru un avans.'}</p><label>Data efectivă *</label><input id="finEntryDate" type="date" max="${esc(S.data.now)}" value="${esc(S.data.now)}"><label>Suma (lei) *</label><input id="finEntryAmount" type="number" step="0.01" min="${deduction?0:0.01}" value="${suggested>0?suggested/100:''}"><label>Referință document / calcul / tranzacție *</label><input id="finEntryRef" maxlength="200" placeholder="ex. MKMC 608 | OP 123">${!deduction&&!comm&&S.data.documentReady?'<p class="hint">Dacă sunt mai multe facturi, scrie numărul exact urmat de | și referința unică a plății (ex. MKMC 608 | OP 123).</p>':''}<label>Observații</label><textarea id="finEntryNote" maxlength="1000"></textarea>${comm?'<label class="dep-choice"><input type="checkbox" id="finHistorical"> Decontare istorică deja efectuată (poate depăși eligibilul)</label>':''}<div class="actions">${action('finEntrySave','Confirmă și înregistrează','pri')}${action('finEntryBack','Înapoi')}</div>`);
 $('finEntryBack').onclick=()=>openFinanceEvent(e.id);$('finEntrySave').onclick=()=>{const row={eventId:e.id,tip,data:$('finEntryDate').value,suma:$('finEntryAmount').value,referinta:$('finEntryRef').value,note:$('finEntryNote').value,istoric:!!$('finHistorical')?.checked};if(!row.data||!row.referinta.trim()||row.suma.trim()===''||!Number.isFinite(Number(row.suma))||Number(row.suma)<(deduction?0:0.01))return toast('Completează data, suma și referința.');perform('finance_add',{row},async resp=>{S.data.financialLedger=S.data.financialLedger||[];mergeById(S.data.financialLedger,[resp.row]);if(S.data.documentReady)await reloadDocumentData();else render();openFinanceEvent(e.id);toast('Confirmare înregistrată.');});};
}


function renderDownloads(){
 const root=$('view');
 root.innerHTML=panelHeader('Downloads','Oferte active · PDF-uri gata de trimis clienților')+
 '<section class="ops-panel download-catalog"><div class="download-intro"><b>Oferte oficiale, mereu actualizate</b><p>Descarcă documentul cu datele de contact potrivite. Ofertele expirate dispar automat. Drepturile de ofertare rămân neschimbate.</p></div><div class="download-list" aria-live="polite">Se încarcă ofertele din Drive…</div></section>';
 const list=root.querySelector('.download-list');
 api('downloads_list').then(r=>{
   if(!list.isConnected)return;
   if(r.error)throw Error(r.error);
   if(!r.configured){list.innerHTML=blank('Folderul Downloads nu este încă configurat.');return;}
   if(!r.offers?.length){list.innerHTML=blank('Nu există oferte active momentan.');return;}
   list.innerHTML=r.offers.map(o=>'<article class="download-offer"><div class="download-title"><div><h2>'+esc(o.title)+'</h2><p>Valabilă până la '+esc(o.validUntil.split('-').reverse().join('.'))+'</p></div>'+cap('Activă','green')+'</div>'+
    o.variants.map(v=>'<div class="download-row '+(v.mine?'mine':'')+'"><span class="pdf-icon">PDF</span><div class="download-info"><b>'+esc(v.label)+'</b><small>'+Math.ceil(v.size/1024)+' KB'+(v.mine?' · Varianta ta':'')+'</small></div><button type="button" class="btn '+(v.mine?'pri':'sec')+'" data-download="'+esc(v.id)+'">↓ Descarcă PDF</button></div>').join('')+'</article>').join('');
   list.querySelectorAll('[data-download]').forEach(b=>b.onclick=()=>downloadOffer(b));
 }).catch(e=>{if(list.isConnected){list.innerHTML=blank('Nu am putut încărca ofertele. Verifică internetul și încearcă din nou.')+'<button class="btn sec" id="retryDownloads">Reîncearcă</button>';$('retryDownloads').onclick=renderDownloads;}});
}
async function downloadOffer(button){
 button.disabled=true;const original=button.textContent;button.textContent='Se descarcă…';
 try{
   const r=await api('downloads_get',{id:button.dataset.download});
   if(!r.ok||!r.base64)throw Error(r.error||'Document indisponibil.');
   const raw=atob(r.base64),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');
   a.href=url;a.download=r.filename;a.rel='noopener';document.body.appendChild(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
   toast('PDF pregătit pentru descărcare.');
 }catch(e){if(!['expired','not_member'].includes(e.message))toast('Descărcarea nu a reușit: '+e.message,5000);}
 finally{button.disabled=false;button.textContent=original;}
}


const CONTRACT_SIZE_LIMIT=10*1024*1024;
const CONTRACT_FIELD_LABELS={rentalStart:'Ocupare contractuală de la',rentalEnd:'Ocupare contractuală până la',paymentTerms:'Termen de plată contractual',contractRef:'Număr contract',contractDate:'Data contractului',titlu:'Titlu',client:'Client / organizator',contact:'Contact organizator',data:'Data evenimentului',start:'Ora început',sfarsit:'Ora final',montaj:'Montaj',montajData:'Data montaj',demontaj:'Demontaj',proba:'Probă sunet',acces:'Acces public',participanti:'Participanți estimați',valoare:'Valoare contractuală sală (lei)',avans:'Avans contractual (lei)',pachetBar:'Pachet bar (lei)',tehnic:'Necesar tehnic / rider',contactTehnic:'Contact tehnic',bar:'Bar și consum',barInterval:'Interval bar'};
const contractCanWrite=()=>!!S.data.user.finance&&canWrite();
const isUploadedContract=x=>x.tip==='Contract'&&(!!x.documentKey||String(x.titlu||'').startsWith('Contract PDF — '))&&!x.productionId;
function contractPanel(e){
 if(S.data.documentReady)return multiDocumentPanel(e);
 if(!S.data.user.finance)return '';
 const docs=(S.data.documents||[]).filter(x=>x.eventId===e.id&&isUploadedContract(x)).sort((a,b)=>String(b.modificatLa).localeCompare(String(a.modificatLa)));
 const write=contractCanWrite()&&e.arhivat!=='DA';
 return '<div class="contract-panel">'+(e.sharedContractId?'<div class="suggested"><b>Contract comun</b><p>Documentele și încasările comune se gestionează la evenimentul financiar principal.</p>'+action('sharedContractOpen','Deschide contractul comun','pri')+'</div>':'')+'<div class="panel-top"><div><h4>Contracte PDF</h4><p>Documente originale, salvate privat în Drive. Versiunile anterioare se păstrează.</p></div>'+cap(docs.length+' PDF','neutral')+'</div>'+
  (docs.length?docs.map(x=>'<div class="contract-doc"><div><b>'+esc(x.titlu.slice('Contract PDF — '.length))+'</b><small>'+esc(x.modificatLa||'')+'</small>'+(S.data.signatureReady?cap(SIGNATURE_LABELS[signatureState(x,S.data.contractSignatures||[])],signatureState(x,S.data.contractSignatures||[])==='bilateral'?'green':'amber'):'')+'</div><div class="contract-actions">'+(S.data.signatureReady&&!S.data.user.readonly&&(contractCanWrite()||financeWritable())&&e.arhivat!=='DA'?'<button class="btn sec" data-signature-edit="'+esc(x.id)+'">Verifică semnături</button>':'')+'<button class="btn sec" data-contract-download="'+esc(x.id)+'">↓ PDF</button>'+(write&&S.data.contractAiReady?'<button class="btn pri contract-ai-action" data-contract-ai="'+esc(x.id)+'">✦ Analizează contractul</button>':'')+'</div></div>').join(''):blank('Niciun contract PDF încărcat.'))+
  (write?action('uploadContract','+ Încarcă contract PDF','pri'):'')+
  (write&&!S.data.contractAiReady?'<p class="hint">Analiza AI va fi disponibilă după configurarea serviciului. Până atunci, încarcă PDF-ul și completează manual valorile.</p>':'')+'</div>';
}
function bindContractActions(root,e){
 const up=$('uploadContract'),quick=$('quickContract');
 if($('sharedContractOpen'))$('sharedContractOpen').onclick=()=>openFinanceEvent(e.sharedContractId);
 const uploadTarget=e.sharedContractId?S.data.events.find(x=>x.id===e.sharedContractId)||e:e;
 if(up)up.onclick=()=>S.data.documentReady?openDocumentUpload(uploadTarget):openContractUpload(uploadTarget);
 if(quick)quick.onclick=()=>S.data.documentReady?openDocumentUpload(uploadTarget):openContractUpload(uploadTarget);
 if(S.data.documentReady)bindMultiDocuments(root,uploadTarget);
 root.querySelectorAll('[data-signature-edit]').forEach(b=>b.onclick=()=>openSignatureReview(S.data.documentReady?uploadTarget:e,b.dataset.signatureEdit));
 root.querySelectorAll('[data-contract-download]').forEach(b=>b.onclick=()=>contractDownload(e,b));
 root.querySelectorAll('[data-contract-ai]').forEach(b=>b.onclick=()=>openContractConsent(S.data.documentReady?uploadTarget:e,b.dataset.contractAi));
}
function openSignatureReview(e,id){
 const doc=(S.data.documents||[]).find(x=>x.id===id&&x.eventId===e.id&&isUploadedContract(x));
 if(!doc||!S.data.signatureReady||S.data.user.readonly||!(contractCanWrite()||financeWritable())||e.arhivat==='DA')return;
 const prev=(S.data.contractSignatures||[]).find(x=>x.id===id&&x.eventId===e.id);
 openSheet('<h3>Verificare semnături contract</h3><p>'+esc(doc.titlu)+'</p><p class="hint">Verifică pagina de semnături a PDF-ului. Confirmarea este o verificare umană a documentului, nu o validare criptografică și nu schimbă programul, factura sau încasarea.</p><div class="actions"><button id="signatureDownload" class="btn sec" data-contract-download="'+esc(id)+'">↓ PDF</button></div><label>Stare</label><select id="signatureStateSelect">'+Object.entries(SIGNATURE_LABELS).map(([v,l])=>'<option value="'+v+'" '+((prev?.state||'unverified')===v?'selected':'')+'>'+l+'</option>').join('')+'</select><label>Observații / dovadă verificată</label><textarea id="signatureNote" maxlength="1000">'+esc(prev?.note||'')+'</textarea><p class="hint">'+(prev?esc('Ultima verificare: '+prev.modificatDe+' · '+prev.modificatLa):'Nicio verificare înregistrată.')+'</p><div class="actions">'+action('signatureSave','Salvează verificarea','pri')+action('signatureBack','Înapoi')+'</div>');
 $('signatureDownload').onclick=()=>contractDownload(e,$('signatureDownload'));
 $('signatureBack').onclick=()=>openFinanceEvent(e.sharedContractId||e.id);
 $('signatureSave').onclick=()=>{const state=$('signatureStateSelect').value,note=$('signatureNote').value.trim();if(state!=='unverified'&&!note)return toast('Notează ce ai verificat în PDF.');perform('contract_signature',{eventId:e.id,id,state,note,expectedModified:prev?.modificatLa||''},res=>{S.data.contractSignatures=S.data.contractSignatures||[];mergeById(S.data.contractSignatures,[res.row]);render();openFinanceEvent(e.sharedContractId||e.id);toast('Verificare salvată.');});};
}
function pdfFromFile(file){
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('Fișierul nu poate fi citit.'));reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file);});
}
function openContractUpload(e){
 if(!contractCanWrite()||e.arhivat==='DA')return;
 openSheet('<div class="sheet-heading"><div class="eyebrow">DOSAR CONTRACT</div><h3>Încarcă contract PDF</h3><p>'+esc(e.titlu)+' · '+esc(e.data)+'</p></div><label for="contractFile">Fișier PDF (maximum 10 MB)</label><input id="contractFile" type="file" accept="application/pdf,.pdf"><div class="suggested"><b>Salvare în Google Drive</b><p>Contractul rămâne privat și asociat doar acestui eveniment. Încărcarea nu confirmă nicio încasare și nu modifică automat valoarea contractului. Dacă ai mai multe reprezentații, nu dubla valoarea contractuală.</p></div><div class="actions">'+action('contractSave','Încarcă PDF','pri')+action('contractCancel','Înapoi')+'</div>');
 $('contractCancel').onclick=()=>{v2.detailTab='Documente';openDetail(e.id);};
 $('contractSave').onclick=async()=>{
  const f=$('contractFile').files[0],button=$('contractSave');
  if(!f||!/\.pdf$/i.test(f.name)||f.size<=0||f.size>CONTRACT_SIZE_LIMIT)return toast('Alege un PDF valid, de maximum 10 MB.');
  button.disabled=true;button.textContent='Se încarcă…';
  try{
   const base64=await pdfFromFile(f);
   await perform('contract_upload',{eventId:e.id,filename:f.name,base64},r=>{
    mergeById(S.data.documents,[r.row]);mergeById(S.data.tasks,r.tasks||[]);render();v2.detailTab='Documente';openDetail(e.id);toast(r.duplicate?'Acest contract era deja încărcat.':'Contract salvat în dosarul Drive.');
   });
  }catch(err){toast(err.message||'Încărcarea a eșuat.');}
  finally{button.disabled=false;button.textContent='Încarcă PDF';}
 };
}
function saveContractPdf(r){
 const bytes=Uint8Array.from(atob(r.base64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');
 a.href=url;a.download=r.filename;a.rel='noopener';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
async function contractDownload(e,b){
 b.disabled=true;
 try{await perform('contract_get',{eventId:e.id,id:b.dataset.contractDownload},r=>{saveContractPdf(r);toast('Contract pregătit pentru descărcare.');});}
 finally{b.disabled=false;}
}
function openContractConsent(e,id){
 if(!contractCanWrite()||!S.data.contractAiReady)return;
 openSheet('<h3>Analiză contract cu AI</h3><p>Asistentul analizează documentul prin serviciul AI configurat și îți propune informațiile relevante pentru eveniment.</p><div class="suggested">Datele rămân neatinse până când selectezi propunerile și salvezi formularul. Nu se confirmă plăți și nu se calculează comision în această etapă.</div><div class="actions">'+action('contractAnalyze','Confirm și analizez','pri')+action('contractBack','Renunță')+'</div>');
 $('contractBack').onclick=()=>{v2.detailTab='Documente';openDetail(e.id);};
 $('contractAnalyze').onclick=()=>{const b=$('contractAnalyze');b.disabled=true;perform('contract_analyze',{eventId:e.id,id,consent:true},r=>{if(b.isConnected)openContractReview(e,id,r);}).finally(()=>{b.disabled=false;});};
}
const CONTRACT_INFO_LABELS={contractNumber:'Număr / dată contract',contractTotal:'Preț total menționat în contract (lei)',rentAmount:'Chirie sală menționată (lei)',servicesBreakdown:'Servicii distincte și tarife',vatTreatment:'TVA conform documentului',netTotal:'Total fără TVA (lei)',vatTotal:'TVA explicit (lei)',grossTotal:'Total cu TVA (lei)',rentalStart:'Închiriere · de la',rentalEnd:'Închiriere · până la',paymentTerms:'Termen de plată',priceBasis:'Baza de tarifare',unitPrice:'Tarif unitar explicit (lei)'};
const CONTRACT_OP_STATUS={explicit:'Prevăzut în contract',partial:'Incomplet · de clarificat',missing:'Lipsește din contract',unclear:'Neconfirmat · verifică'};
function contractOperationsHtml(plan){
 const info=(plan||[]).filter(p=>p.informational),working=(plan||[]).filter(p=>!p.informational);
 const reference=info.length?'<details class="contract-panel"><summary>Clauze informative ('+info.length+') · fără sarcini</summary>'+info.map(p=>'<div class="contract-suggestion">'+cap(({locator:'Republica',locatar:'Organizator',both:'Comună',unclear:'Parte neclară'})[p.party]||'De clarificat','amber')+'<p>'+esc(p.evidence)+'</p><small>'+(p.page?'Pagina '+p.page+' · ':'')+'Referință contractuală; fără responsabil intern sau termen implicit.</small></div>').join('')+'</details>':'';
 plan=working;
 if(!plan?.length)return '<div class="suggested"><b>Nicio excepție operațională de validat.</b><p>Sarcinile evidente sunt deja în lista echipei.</p></div>'+reference;
 return '<div class="contract-panel"><h4>Excepții și recomandări de validat</h4><p class="hint">Au rămas doar elementele care necesită o decizie sau o clarificare. Sarcinile evidente au fost deja atribuite. Sarcinile existente nu sunt dublate.</p>'+
 plan.slice().sort((a,b)=>Number(!!b.topic)-Number(!!a.topic)||Number(a.status==='explicit')-Number(b.status==='explicit')).map(p=>'<div class="contract-suggestion"><div class="detail-chips">'+cap(CONTRACT_OP_STATUS[p.status]||'De verificat',p.status==='explicit'?'green':p.status==='missing'?'red':'amber')+(p.party?cap(({locator:'Republica',locatar:'Organizator',both:'Comună',unclear:'Responsabilitate neclară'})[p.party]||'De clarificat','amber'):'')+(p.conditional?cap('Condițională','amber'):'')+(p.urgent&&!p.existing?cap('Urgentă · termen inițial depășit','red'):'')+'</div><b>'+esc(p.label)+'</b><p>'+esc(p.evidence||'Consultă documentul și anexele; informația nu a putut fi confirmată.')+'</p>'+(p.page?'<small>Pagina '+p.page+'</small>':'')+(p.existing?'<div class="suggested"><b>Sarcină existentă · '+esc(p.existing.state)+'</b><p>'+esc(p.existing.title)+' · '+esc(p.existing.owner||'Fără responsabil')+'</p>'+(p.evidence?'<label class="dep-choice"><input type="checkbox" data-contract-task="'+esc(p.key)+'" data-enrich="yes">Adaugă informația contractuală în nota sarcinii</label>':'')+'</div>':'<label class="dep-choice"><input type="checkbox" data-contract-task="'+esc(p.key)+'" '+(!p.owner&&!isManager()?'disabled':'')+'><b>'+esc(p.title)+'</b></label><div class="row2"><div><label>Responsabil</label><select data-contract-owner="'+esc(p.key)+'" '+(isManager()?'':'disabled')+'>'+ownerOptions(p.owner)+'</select></div><div><label>Termen propus</label><input type="date" data-contract-due="'+esc(p.key)+'" value="'+esc(p.due||'')+'" '+(isManager()?'':'disabled')+'></div></div>')+'</div>').join('')+
 '<p class="hint">Sarcinile bifate vor fi atribuite la salvarea selecției.</p>'+'</div>'+reference;
}
function contractAutomaticHtml(a){
 if(!a)return '';
 const counts=[['Sarcini noi',a.createdCount||0],['Sarcini actualizate',a.updatedCount||0],['Deja existente',a.existingCount||0],['Urgente',a.urgentCount||0]];
 return '<details class="contract-panel contract-automatic"><summary><b>Automatizare operațională</b> · '+(a.createdCount||0)+' noi · '+(a.updatedCount||0)+' actualizate · '+(a.existingCount||0)+' existente'+(a.warnings?.length?' · ⚠':'')+'</summary><div class="contract-auto-grid">'+counts.map(([label,n])=>'<div class="suggested"><b>'+esc(n)+'</b><small>'+esc(label)+'</small></div>').join('')+'</div>'+
 (!a.createdCount&&!a.updatedCount&&!a.warnings?.length&&a.existingCount>0?'<p class="hint">Sarcinile existente sunt păstrate. Nicio modificare operațională la această analiză.</p>':'')+
 ((a.created||[]).length?'<details><summary>Sarcini nou atribuite ('+a.created.length+')</summary>'+a.created.map(t=>'<div class="contract-auto-task"><b>'+esc(t.title)+'</b><small>'+esc(t.owner)+' · '+esc(t.due||'')+(t.urgent?' · Urgentă':'')+'</small></div>').join('')+'</details>':'')+
 ((a.updated||[]).length?'<details><summary>Sarcini actualizate ('+a.updated.length+')</summary>'+a.updated.map(t=>'<div class="contract-auto-task"><b>'+esc(t.title)+'</b><small>'+esc(t.owner)+'</small></div>').join('')+'</details>':'')+'</details>';
}
function contractReferenceRows(fact){
 if(!fact)return [];
 const value=String(fact.value||'').trim(),m=value.match(/(?:\s*[/·,–—-]\s*|\s+din\s+|\s+)(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/);
 const im=value.match(/(?:^|\s*[/·,–—]\s*|\s+din\s+|\s+)(\d{4}-\d{2}-\d{2})$/);
 const iso=im?im[1]:m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):'';
 if((m||im)&&actualDate(iso)){
  const ref=value.slice(0,(im||m).index).replace(/^Nr\.\s*/i,'').trim();
  return [...(ref?[{...fact,field:'contractRef',value:ref}]:[]),{...fact,field:'contractDate',value:iso}];
 }
 // A number without any ambiguous date may be saved separately.
 return /\d/.test(value)&&!/\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}/.test(value)?[{...fact,field:'contractRef',value}]:[];
}
function contractTitleEquivalent(a,b){
 const norm=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s*\(stand[ -]?up\)\s*$/i,'').replace(/\s+/g,' ').trim();
 return norm(a)===norm(b);
}
function contractPreselect(row,current,occupancyPairOk){
 const blank=v=>v==null||String(v).trim()==='';
 if(!blank(current[row.field])||!row.value||!row.evidence)return false;
 if(row.field==='contractRef')return /\d/.test(row.value);
 if(row.field==='contractDate')return actualDate(row.value);
 if(row.field==='valoare'){
  const money=financeCents(row.value),evidence=String(row.evidence).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  // Only an explicit total contractual price. Not a unit tariff, installment, or ambiguous VAT.
  if(money===null||money<=0||!/(pretul contractului|valoarea contractului|pretul total|chiria totala)/.test(evidence)||/pe ora|lei\s*\/\s*h|eur|avans|tarif|tva inclus|plus tva|cu tva/.test(evidence))return false;
  const matches=[...evidence.matchAll(/(?:^|[^\d])((?:\d{1,3}(?:[ .\u00a0]\d{3})+|\d+)(?:[,.]\d{1,2})?)\s*(?:ron|lei)\b/g)];
  return matches.length===1&&financeCents(matches[0][1].replace(/[ \u00a0]/g,'').replace(/\.(?=\d{3}(?:[.,]|$))/g,'').replace(',','.'))===money;
 }
 if(['rentalStart','rentalEnd'].includes(row.field))return occupancyPairOk;
 return false; // no inferred times, money or contractual exceptions.
}
function contractCriticalWarnings(warnings,automatic,context){
 const list=[...(automatic||[]),...(warnings||[]).filter(x=>/tva|financiar|pre[tț]|sum[aă]|tarif|pl[aă]t|scaden|contract.*reprezenta|reprezenta.*contract|suprapun|neconcord|conflict|contradic|orar|program|interval|ocupare|orele|valut/i.test(x))];
 if(context.vatUnknown&&!list.some(x=>/tva/i.test(x)))list.push('TVA neprecizat în contract. Verifică tratamentul înainte de confirmarea valorii.');
 if(context.groupUnresolved&&!list.some(x=>/asociere financiar|mai multe reprezenta/i.test(x)))list.push('Confirmă dacă reprezentațiile sunt acoperite de același contract sau au contracte distincte.');
 for(const mismatch of context.mismatches||[])if(!list.includes(mismatch))list.push(mismatch);
 return [...new Set(list)];
}
function openContractReview(e,id,r){
 (r.events||[]).forEach(replaceEvent);mergeById(S.data.tasks,r.tasks||[]);
 const current=S.data.events.find(x=>x.id===e.id);
 if(!current||current.modificatLa!==r.expectedModified){toast('Evenimentul s-a modificat între timp. Reîncarcă și analizează din nou.');return openDetail(e.id);}
 const rootId=current.sharedContractId||current.id,principal=S.data.events.find(x=>x.id===rootId)||current;
 const candidates=S.data.events.filter(x=>x.status==='Confirmat'&&x.arhivat!=='DA'&&(x.id===current.id||x.id===rootId||x.sharedContractId===rootId||current.productionId&&x.productionId===current.productionId)).sort((a,b)=>(a.data+a.start).localeCompare(b.data+b.start));
 let rows=(r.suggestions||[]).filter(x=>Object.hasOwn(CONTRACT_FIELD_LABELS,x.field));
 const facts=(r.facts||[]).filter(x=>Object.hasOwn(CONTRACT_INFO_LABELS,x.field)).sort((a,b)=>{const order=['contractTotal','rentAmount','unitPrice'];const rank=x=>order.includes(x.field)?order.indexOf(x.field):99;return rank(a)-rank(b);});
 const otherAmounts=current.productionId?S.data.events.filter(x=>x.id!==current.id&&x.productionId===current.productionId&&Number(x.valoare)>0):[];
 const rent=facts.find(x=>x.field==='rentAmount');
 if(rent&&!rows.some(x=>x.field==='valoare')&&!facts.some(x=>x.field==='servicesBreakdown'||x.field==='unitPrice')&&!/TVA inclus|cu TVA|plus TVA/i.test(rent.evidence+' '+(facts.find(x=>x.field==='vatTreatment')?.value||'')))rows.unshift({...rent,field:'valoare',evidence:rent.evidence+' · Confirmă că această sumă este fără TVA și că este înregistrată numai o singură dată.'});
 {const pay=facts.find(x=>x.field==='paymentTerms');if(pay&&!rows.some(x=>x.field==='paymentTerms'))rows.push(pay);}
 const refs=contractReferenceRows(facts.find(x=>x.field==='contractNumber'));rows.push(...refs);
 const rs=facts.find(x=>x.field==='rentalStart'),re=facts.find(x=>x.field==='rentalEnd');if(rs&&re)rows.push(rs,re);
 const value=x=>x===undefined||x===null||x===''?'—':String(x);
 const financeKeys=new Set(['valoare','avans','pachetBar','paymentTerms','contractRef','contractDate']);
 const compare=(a,b)=>String(a??'').trim().replace(/\s+/g,' ')==String(b??'').trim().replace(/\s+/g,' ');
 const ref=x=>financeKeys.has(x.field)?principal:current;
 const equal=x=>x.field==='titlu'&&contractTitleEquivalent(ref(x)[x.field],x.value)||compare(ref(x)[x.field],x.value)||(['valoare','avans','pachetBar'].includes(x.field)&&ref(x)[x.field]!==''&&ref(x)[x.field]!=null&&financeCents(ref(x)[x.field])===financeCents(x.value));
 const pairChanged=rows.some(x=>['rentalStart','rentalEnd'].includes(x.field)&&!equal(x));
 const unchanged=rows.filter(x=>equal(x)&&!(['rentalStart','rentalEnd'].includes(x.field)&&pairChanged));
 rows=rows.filter(x=>!unchanged.includes(x));
 const shownFacts=facts.filter(x=>!(x.field==='contractNumber'&&refs.length>0)&&!(x.field==='contractTotal'&&rent&&compare(rent.value,x.value)&&!facts.some(f=>f.field==='servicesBreakdown'))&&!rows.some(y=>y.field===x.field||x.field==='rentAmount'&&y.field==='valoare'&&compare(x.value,y.value)||x.field==='contractTotal'&&y.field==='valoare'&&compare(x.value,y.value)&&!facts.some(f=>f.field==='servicesBreakdown'))&&!unchanged.some(y=>y.field===x.field||x.field==='rentAmount'&&y.field==='valoare'&&compare(x.value,y.value)));
 const financeFacts=new Set(['contractTotal','rentAmount','servicesBreakdown','vatTreatment','netTotal','vatTotal','grossTotal','paymentTerms','priceBasis','unitPrice']);
 const factHtml=items=>items.length?'<div class="contract-panel"><h4>Informații contractuale</h4><p class="hint">Valori de referință; nu modifică automat evenimentul.</p>'+items.map(x=>'<div class="contract-suggestion"><b>'+esc(CONTRACT_INFO_LABELS[x.field])+'</b><p>'+esc(x.value)+'</p><small>'+(x.page?'Pagina '+x.page+' · ':'')+esc(x.evidence)+'</small></div>').join('')+'</div>':'';
 const pairCompatible=!!rs&&!!re&&/^\d{2}:\d{2}$/.test(rs.value)&&/^\d{2}:\d{2}$/.test(re.value)&&rs.value!==re.value&&[rs,re].every(x=>!String(current[x.field]??'').trim()||equal(x));
 const preselected=x=>x.field==='valoare'&&(otherAmounts.length||candidates.some(z=>z.id!==current.id&&(z.sharedContractId||z.id)!==rootId))?false:['rentalStart','rentalEnd'].includes(x.field)?pairCompatible&&[rs,re].some(v=>!String(current[v.field]??'').trim()):contractPreselect(x,ref(x),pairCompatible);
 const rowHtml=(x,i)=>'<div class="contract-suggestion"><label class="dep-choice"><input type="checkbox" data-contract-select="'+i+'" '+(preselected(x)?'checked':'')+'><b>'+esc(CONTRACT_FIELD_LABELS[x.field])+'</b>'+(preselected(x)?cap('Preselectat','green'):'')+'</label><small data-contract-current="'+i+'">În calendar: '+esc(value(ref(x)[x.field]))+'</small><textarea rows="2" data-contract-value="'+i+'">'+esc(x.value)+'</textarea><small>'+(x.page?'Pagina '+x.page+' · ':'')+esc(x.evidence)+'</small></div>';
 const inFinance=x=>financeKeys.has(x.field)&&!['contractRef','contractDate'].includes(x.field);
 const suggestions=fin=>rows.map((x,i)=>inFinance(x)===fin?rowHtml(x,i):'').join('');
 const warnings=(r.warnings||[]).filter(x=>!x.startsWith('Mai multe reprezentații:'));
 const mismatches=rows.filter(x=>['data','start','sfarsit','rentalStart','rentalEnd'].includes(x.field)&&String(ref(x)[x.field]??'').trim()&&!equal(x)).map(x=>'Neconcordanță: '+CONTRACT_FIELD_LABELS[x.field]+' · calendar '+value(ref(x)[x.field])+' / contract '+x.value+'.');
 if(rs&&re&&rs.value<re.value){
  for(const show of candidates.length?candidates:[current]){
   if(show.data!==current.data)continue;
   if(show.start&&show.start<rs.value||show.sfarsit&&show.sfarsit>re.value)mismatches.push('Verifică dacă '+show.titlu+' ('+(show.start||'—')+'–'+(show.sfarsit||'—')+') este acoperit de intervalul contractual '+rs.value+'–'+re.value+'.');
  }
 }
 const critical=contractCriticalWarnings(warnings,r.automatic?.warnings,{vatUnknown:facts.some(x=>x.field==='vatTreatment'&&/neprecizat|nespecificat|nu (?:este|se) preciz/i.test(x.value)),groupUnresolved:candidates.some(x=>x.id!==current.id&&(x.sharedContractId||x.id)!==rootId),mismatches});
 const remaining=warnings.filter(x=>!critical.includes(x));
 const missingAmount=financeCents(principal.valoare)===null&&rows.some(x=>x.field==='valoare');
 if(missingAmount)critical.unshift('Valoarea contractuală este necompletată. Verifică și confirmă suma în fila Financiar.');
 const criticalHtml=critical.length?'<div class="dependency"><b>De verificat înainte de salvare</b>'+critical.map(x=>'<p>'+esc(x)+'</p>').join('')+'</div>':'';
 const warningHtml=remaining.length?'<details class="dependency"><summary>Alte atenționări ('+remaining.length+')</summary>'+remaining.map(x=>'<p>'+esc(x)+'</p>').join('')+'</details>':'';
 const unchangedHtml=fin=>{const list=unchanged.filter(x=>inFinance(x)===fin);return list.length?'<details class="contract-panel"><summary>Deja în calendar ('+list.length+')</summary>'+list.map(x=>'<p>'+esc(CONTRACT_FIELD_LABELS[x.field])+' · '+esc(x.value)+'</p>').join('')+'</details>':'';};
 const groupHtml=candidates.length>1?'<div class="contract-panel"><h4>Un contract, o evidență financiară</h4><p>Asociază numai reprezentațiile acoperite de acest contract. Pentru contracte distincte lasă bifată doar reprezentația analizată.</p>'+candidates.map(x=>'<label class="dep-choice"><input type="checkbox" data-contract-show="'+esc(x.id)+'" '+(x.id===current.id||x.id===rootId||x.sharedContractId===rootId?'checked':'')+' '+(x.id===current.id||current.sharedContractId&&x.id===rootId||x.sharedContractId===rootId?'disabled':'')+'><span>'+esc(x.data+' · '+x.start+' · '+x.titlu)+(Number(x.valoare)>0?' · '+financeMoney(financeCents(x.valoare)):'')+'</span></label>').join('')+'<label>Eveniment financiar principal</label><select id="contractPrincipal">'+candidates.filter(x=>!x.sharedContractId).map(x=>'<option value="'+esc(x.id)+'" '+(x.id===rootId?'selected':'')+'>'+esc(x.data+' · '+x.start+' · '+x.titlu)+'</option>').join('')+'</select><p class="hint">Valorile bifate mai jos se salvează numai la principal. Nu se confirmă plăți și nu se șterg sume existente.</p>'+'</div>':'';
 const groupUnresolved=candidates.some(x=>x.id!==current.id&&(x.sharedContractId||x.id)!==rootId);
 const financial=(groupUnresolved?'<p class="hint">Verifică dacă prețul este comun sau per reprezentație; alege explicit toate reprezentațiile acoperite.</p>':'')+groupHtml+(groupUnresolved?'<label class="dep-choice"><input type="checkbox" id="contractSeparate">Confirm că doar reprezentațiile bifate sunt acoperite de acest contract (și nu celelalte).</label>':'')+
  (otherAmounts.length?'<div class="dependency"><b>Alte sume existente în producție — verifică să nu fie același contract</b>'+otherAmounts.map(x=>'<p>'+esc(x.data+' · '+x.start+' · '+x.titlu)+' · '+financeMoney(financeCents(x.valoare))+'</p>').join('')+'</div>':'')+suggestions(true)+(rows.some(x=>x.field==='valoare')?'<label class="dep-choice"><input type="checkbox" id="contractMoneyConfirmed">Am verificat valoarea contractuală, tratamentul TVA și că suma se înregistrează o singură dată.</label>':'')+factHtml(shownFacts.filter(x=>financeFacts.has(x.field)))+unchangedHtml(true);
 openSheet('<div class="sheet-heading"><div class="eyebrow">REVIZUIRE / AI</div><h3>Propuneri din contract</h3><p>'+esc(e.titlu)+' · Sarcinile evidente sunt atribuite automat. Câmpurile contractuale clare și goale sunt preselectate. Verifică diferențele, finanțele și excepțiile.</p></div>'+contractAutomaticHtml(r.automatic)+criticalHtml+'<div id="reviewData">'+warningHtml+suggestions(false)+factHtml(shownFacts.filter(x=>!financeFacts.has(x.field)))+unchangedHtml(false)+'</div><div id="reviewFin">'+financial+'</div><div id="reviewOps">'+contractOperationsHtml(r.operationalPlan)+'</div><div class="actions sticky-actions">'+(rows.length||groupHtml||(r.operationalPlan||[]).length?action('contractApply','Salvează selecția','pri'):'')+action('contractReviewBack','Înapoi')+'</div>');
 formTabs($('sheet'),[['Date contractuale',[$('reviewData')]],['Financiar',[$('reviewFin')]],['Operațional',[$('reviewOps')]]],r.activeTab||'Date contractuale');
 $('sheet').appendChild($('contractReviewBack').closest('.actions'));
 // The selected values survive switching review tabs. Contractual occupancy is a pair.
 const pair=rows.map((x,i)=>['rentalStart','rentalEnd'].includes(x.field)?i:-1).filter(i=>i>=0);
 pair.forEach(i=>{const b=$('sheet').querySelector('[data-contract-select="'+i+'"]');b.onchange=()=>pair.forEach(j=>$('sheet').querySelector('[data-contract-select="'+j+'"]').checked=b.checked);});
 $('contractReviewBack').onclick=()=>{v2.detailTab='Documente';openDetail(e.id);};
 const controls=$('sheet');
 if($('contractPrincipal'))$('contractPrincipal').onchange=()=>{
  const selected=candidates.find(x=>x.id===$('contractPrincipal').value);
  if(!selected)return;
  rows.forEach((x,i)=>{if(!financeKeys.has(x.field))return;const b=controls.querySelector('[data-contract-select="'+i+'"]');b.checked=false;controls.querySelector('[data-contract-current="'+i+'"]').textContent='În calendar: '+value(selected[x.field]);});
  if($('contractSeparate'))$('contractSeparate').checked=false;if($('contractMoneyConfirmed'))$('contractMoneyConfirmed').checked=false;
  toast('Principal schimbat: verifică din nou valorile financiare și datele contractului.');
 };
 controls.querySelectorAll('[data-contract-show]').forEach(b=>b.onchange=()=>{if($('contractSeparate'))$('contractSeparate').checked=false;if($('contractMoneyConfirmed'))$('contractMoneyConfirmed').checked=false;});
 const amountIndex=rows.findIndex(x=>x.field==='valoare');
 if(amountIndex>=0)controls.querySelector('[data-contract-value="'+amountIndex+'"]').oninput=()=>{$('contractMoneyConfirmed').checked=false;};
 const selectedTasks=()=>[...controls.querySelectorAll('[data-contract-task]:checked')].map(b=>({key:b.dataset.contractTask,enrich:b.dataset.enrich==='yes',owner:controls.querySelector('[data-contract-owner="'+b.dataset.contractTask+'"]')?.value,due:controls.querySelector('[data-contract-due="'+b.dataset.contractTask+'"]')?.value}));
 if($('contractApply'))$('contractApply').onclick=async()=>{
  const button=$('contractApply'),fresh=S.data.events.find(x=>x.id===e.id);
  if(!fresh||fresh.modificatLa!==r.expectedModified){toast('Eveniment modificat. Reîncarcă analiza.');return openDetail(e.id);}
  const contract={},financial={},tasks=selectedTasks();
  controls.querySelectorAll('[data-contract-select]:checked').forEach(b=>{const i=Number(b.dataset.contractSelect),field=rows[i].field,v=controls.querySelector('[data-contract-value="'+i+'"]').value.trim();(financeKeys.has(field)?financial:contract)[field]=v;});
  let items=[...controls.querySelectorAll('[data-contract-show]:checked')].map(b=>{const x=candidates.find(v=>v.id===b.dataset.contractShow);return {id:x.id,expectedModified:x.modificatLa};});
  if(!items.length)items=[{id:fresh.id,expectedModified:fresh.modificatLa}];
  const principalId=$('contractPrincipal')?.value||fresh.id;
  if(groupUnresolved&&(Object.keys(financial).some(k=>!['contractRef','contractDate'].includes(k))||items.some(x=>x.id!==principalId&&(S.data.events.find(v=>v.id===x.id)?.sharedContractId||'')!==principalId))&&!$('contractSeparate')?.checked){controls.querySelector('[data-section="Financiar"]')?.click();return toast('Confirmă reprezentațiile acoperite de contract înainte de salvarea financiară.');}
  if(Object.hasOwn(financial,'valoare')&&!$('contractMoneyConfirmed')?.checked){controls.querySelector('.section-tabs [data-section="Financiar"]')?.click();return toast('Confirmă valoarea și tratamentul TVA înainte de salvare.');}
  if(!items.some(x=>x.id===principalId))return toast('Alege principalul dintre reprezentațiile selectate.');
  const hasChanges=Object.keys(contract).length||Object.keys(financial).length||items.some(x=>(S.data.events.find(v=>v.id===x.id)?.sharedContractId||'')!==(x.id===principalId?'':principalId));
  if(!hasChanges&&!tasks.length)return toast('Nu ai selectat modificări.');
  if(missingAmount&&!Object.hasOwn(financial,'valoare')&&!confirm('Valoarea contractuală rămâne necompletată. Salvezi celelalte date fără valoare?')){controls.querySelector('.section-tabs [data-section="Financiar"]')?.click();return;}
  button.disabled=true;
  let revision=r, saved=false;
  try{
   if(hasChanges){
    const ok=await perform('contract_scope_apply',{eventId:e.id,id,reviewId:r.reviewId,principalId,items,financial,contract,single:items.length===1,scopeConfirmed:$('contractSeparate')?.checked===true},res=>{
     (res.events||[]).forEach(replaceEvent);mergeById(S.data.tasks,res.tasks||[]);revision={...r,...res};saved=true;
    });
    if(!ok)return;
   }
   if(tasks.length){
    const ok=await perform('contract_tasks_create',{eventId:e.id,id,expectedModified:revision.expectedModified,items:tasks,reviewId:revision.reviewId},res=>{mergeById(S.data.tasks,res.tasks||[]);});
    if(!ok){if(saved){toast('Datele contractului sunt salvate; sarcinile selectate nu au fost atribuite. Poți relua selecția.');openContractReview(e,id,{...revision,activeTab:'Operațional'});}return;}
   }
   toast('Selecția din contract a fost salvată.');v2.detailTab='Documente';openDetail(e.id);
  }finally{button.disabled=false;}
 };

}

// AI is intentionally request-driven: no background polling or automatic writes.
const AI_LABELS={brief:'Brief-ul meu',risk:'Riscurile unui eveniment',tasks:'Propuneri de sarcini',question:'Întreabă Republica',commercial:'Draft comercial',communication:'Draft comunicare',weekly:'Sinteză managerială',contract:'Analiză contract PDF',invoice:'Analiză factură PDF',chat:'Conversații AI',chat_plan:'Selectare date AI'};
const canManageAiCost=()=>S.data?.user?.aiCostAdmin===true;
const aiUserKey=u=>[u.email||u.name,u.role,!!u.manager,!!u.finance,!!u.publish,!!u.readonly,!!u.taskOnly,!!u.aiCostAdmin].join('|');
const aiUi={eventId:'',conversationMonth:'',messages:[],usage:null,user:'',question:'',docId:'',busy:false,session:0};
function aiReset(){Object.assign(aiUi,{eventId:'',conversationMonth:'',messages:[],question:'',docId:'',busy:false,session:aiUi.session+1});}
function openAi(mode,eventId=''){aiReset();if(aiUi.user!==aiUserKey(S.data.user))aiUi.usage=null;aiUi.user=aiUserKey(S.data.user);aiUi.eventId=eventId;aiUi.question=mode==='brief'?'Ce am de rezolvat astăzi?':mode==='risk'?'Ce riscuri și blocaje are acest eveniment?':'';setView('ai');}
function aiUsd(m){return '$'+(Number(m||0)/1e6).toFixed(4);}
function aiUsageHtml(u){
 if(!u)return '<p class="hint">Încarcă situația consumului. Nu se face nicio cerere AI.</p>';
 const remaining=Math.max(0,u.budgetMicros-u.micros-u.reserved);
 return '<div class="ai-cost-grid"><div><small>Cost estimat · '+esc(u.month)+'</small><strong>'+aiUsd(u.micros)+'</strong></div><div><small>Buget lunar</small><strong>'+aiUsd(u.budgetMicros)+'</strong></div><div><small>Rezervat / disponibil</small><strong>'+aiUsd(u.reserved)+' / '+aiUsd(remaining)+'</strong></div><div><small>Analize / reutilizări gratuite</small><strong>'+u.requests+' / '+u.cacheHits+'</strong></div></div>'+meter(Math.min(u.budgetMicros,u.micros+u.reserved),u.budgetMicros)+'<p class="hint">Model: '+esc(u.model||'—')+(u.fallback?' · fallback '+esc(u.fallback):'')+' · '+u.input+' tokeni intrare / '+u.output+' ieșire · '+u.failed+' eșecuri'+(u.uncertain?' · '+u.uncertain+' costuri incerte (rezervate conservator)':'')+'. Valori estimate din consumul raportat, nu factură. Cache-ul nu generează cost API.</p><div class="ai-breakdown">'+Object.entries(u.byKind||{}).map(([k,v])=>'<div class="entity-row"><b>'+esc(AI_LABELS[k]||k)+'</b><span>'+v.requests+' cereri · '+v.cacheHits+' cache · '+aiUsd(v.micros)+'</span></div>').join('')+'</div><div class="toolbar"><label for="aiBudget">Buget lunar USD</label><input id="aiBudget" type="number" step="0.01" min="0" max="1000" value="'+(u.budgetMicros/1e6)+'">'+action('aiBudgetSave','Salvează bugetul','pri')+'</div><p class="hint">0 oprește cererile noi plătite. La schimbarea lunii contorul pornește de la zero.</p>'+((u.history||[]).length?'<h3>Istoric lunar</h3>'+u.history.map(m=>'<div class="entity-row"><b>'+esc(m.month)+'</b><span>'+aiUsd(m.micros)+' · '+m.requests+' cereri · '+m.cacheHits+' reutilizări</span></div>').join(''):'');
}
function renderAi(){
 const d=S.data,uid=aiUserKey(d.user);if(aiUi.user!==uid){aiReset();aiUi.user=uid;aiUi.usage=null;}
 const e=d.events.find(x=>x.id===aiUi.eventId),ready=d.aiReady||CONFIG.demo;
 const suggestions=['Ce am de rezolvat astăzi?','Ce evenimente avem săptămâna aceasta?','Care sunt riscurile și blocajele?'].concat(canWrite()?['Propune sarcini pentru următorul eveniment.','Pregătește un draft de ofertă.']:[],d.user.publish&&!d.user.readonly?['Scrie un text de promovare.']:[],isManager()?['Fă-mi o sinteză managerială.']:[],d.user.manager&&d.user.finance?['Ce evenimente avem încasate în luna aceasta?','Cât mai avem de încasat în luna aceasta?']:[]);
 const hasMessages=aiUi.messages.length>0;
 let h='<section class="ops-panel ai-chat'+(hasMessages?'':' ai-chat--empty')+'" aria-label="Conversație cu Republica AI"><div class="ai-chat-top"><div><h1>✦ Asistent AI</h1><small>'+(ready?'Republica · asistent operațional':'AI nu este încă activ pe server')+'</small></div>'+(hasMessages?action('aiNew','+ Conversație nouă','mini'):'')+(e?'<span class="ai-context">'+esc(e.titlu)+' · '+esc(e.data)+' <button id="aiClearContext" class="mini" aria-label="Elimină contextul" title="Elimină contextul">×</button></span>':'')+'</div><div class="ai-thread" id="aiThread" aria-live="polite">';
 if(!hasMessages)h+='<div class="ai-welcome"><h2>Cu ce te pot ajuta, '+esc(d.user.name)+'?</h2><p>Întreabă despre evenimente, sarcini, program sau echipă.</p></div>';
 aiUi.messages.forEach((m,i)=>{if(m.role==='user'){h+='<div class="ai-message user"><div class="ai-bubble">'+esc(m.text)+(m.docName?'<small>📎 '+esc(m.docName)+'</small>':'')+'</div></div>';return;}h+='<div class="ai-message assistant"><div class="ai-avatar">✦</div><div class="ai-reply"><div class="ai-message-name">Republica AI '+(m.cached?cap(canManageAiCost()?'Reutilizat · fără cost':'Reutilizat','green'):'')+'</div><div class="ai-answer">'+esc(m.text)+'</div>'+(m.source?'<div class="ai-source"><small>Sursă · '+esc(m.source)+'</small>'+(m.sources||[]).filter(r=>r.kind==='finance'&&d.user.finance).map(r=>'<button class="mini" data-ai-finance="'+esc(r.eventId)+'">'+esc(r.title)+' · '+esc(r.date)+' → Registru</button>').join('')+'</div>':'')+(m.hold&&canWrite()?'<div class="ai-source"><small>Propunere HOLD · neaplicată</small><span>'+esc(m.hold.spatiu+' · '+m.hold.data+' · '+m.hold.start+' · '+m.hold.holdHours+'h')+'</span><button class="mini" data-ai-hold="'+i+'">Revizuiește rezervarea</button></div>':'')+'<button class="mini" data-ai-copy="'+i+'">Copiază</button>'+(m.tasks||[]).map((t,j)=>'<div class="entity-row ai-proposal"><div><b>'+esc(t.title)+'</b><small>'+esc([d.events.find(x=>x.id===t.eventId)?.titlu,t.owner,t.due||'Termen de stabilit',t.priority].filter(Boolean).join(' · '))+'</small><p>'+esc(t.reason)+'</p></div>'+(canWrite()?'<button class="mini" data-ai-proposal="'+i+':'+j+'">Revizuiește &amp; adaugă</button>':'')+'</div>').join('')+'</div></div>';});
 if(aiUi.busy)h+='<div class="ai-message assistant"><div class="ai-avatar">✦</div><div class="ai-reply"><div class="ai-thinking">Analizez datele…</div></div></div>';
 h+='</div><div class="ai-composer">';
 h+='<form id="aiForm"><textarea id="aiQuestion" aria-label="Mesaj pentru Republica AI" rows="2" maxlength="1200" placeholder="Scrie un mesaj…">'+esc(aiUi.question)+'</textarea><button type="submit" id="aiRun" class="btn pri" '+(!ready||aiUi.busy?'disabled':'')+' aria-label="Trimite mesaj">Trimite ↑</button></form>';
 if(e&&contractCanWrite()){const docs=(d.documents||[]).filter(x=>x.eventId===e.id&&isUploadedContract(x)),selected=docs.find(x=>x.id===aiUi.docId);if(docs.length)h+='<details class="ai-attachments"><summary>'+(selected?'📎 '+esc(selected.titlu):'Atașează un PDF (opțional)')+'</summary><div class="ai-attachment-options">'+docs.map(x=>'<button type="button" class="mini '+(aiUi.docId===x.id?'chosen':'')+'" aria-pressed="'+(aiUi.docId===x.id)+'" data-ai-doc="'+esc(x.id)+'">📎 '+esc(x.titlu)+'</button>').join('')+'</div></details>';}
 h+='<p class="hint">Verifică rezultatele asistentului; nimic nu este modificat automat.</p></div>';
 if(!hasMessages)h+='<details class="ai-suggestions"><summary>Idei de întrebări</summary><div class="ai-starters">'+suggestions.map((q,i)=>'<button data-ai-prompt="'+i+'">'+esc(q)+'</button>').join('')+'</div></details>';
 h+='</section>';
 if(canManageAiCost())h+='<section class="ops-panel ai-usage"><div class="panel-top"><div><h2>Consum și buget AI</h2><p>Toate funcțiile AI, inclusiv PDF</p></div>'+action('aiUsage','Actualizează contorul')+'</div><div id="aiUsageBody">'+aiUsageHtml(aiUi.usage)+'</div></section>';
 $('view').innerHTML=h;
 const input=$('aiQuestion');input.oninput=()=>aiUi.question=input.value;
 if($('aiNew'))$('aiNew').onclick=()=>{aiReset();renderAi();$('aiQuestion').focus();};
 if($('aiClearContext'))$('aiClearContext').onclick=()=>{aiUi.eventId='';aiUi.docId='';renderAi();};
 $('view').querySelectorAll('[data-ai-prompt]').forEach(b=>b.onclick=()=>{aiUi.question=suggestions[Number(b.dataset.aiPrompt)];renderAi();$('aiQuestion').focus();});
 $('view').querySelectorAll('[data-ai-doc]').forEach(b=>b.onclick=()=>{aiUi.docId=aiUi.docId===b.dataset.aiDoc?'':b.dataset.aiDoc;renderAi();});
 input.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing){ev.preventDefault();$('aiForm').requestSubmit();}};
 $('aiForm').onsubmit=async ev=>{ev.preventDefault();const question=input.value.trim();if(!question||aiUi.busy||!ready)return;const session=aiUi.session,history=aiUi.messages.slice(-12).map(m=>({role:m.role,text:m.text.slice(0,1200)})),eventId=aiUi.eventId,docId=aiUi.docId,docName=d.documents?.find(x=>x.id===docId)?.titlu;aiUi.messages.push({role:'user',text:question,docName});aiUi.question='';aiUi.docId='';aiUi.busy=true;renderAi();let res;try{res=await api('ai_assist',{mode:'chat',question,history,eventId,docId,conversationMonth:aiUi.conversationMonth});}catch(err){res={error:err.message||'Serviciul AI nu a răspuns.'};}if(session!==aiUi.session||uid!==aiUi.user||!S.data||uid!==aiUserKey(S.data.user))return;aiUi.busy=false;if(typeof res?.result?.conversationMonth==='string')aiUi.conversationMonth=res.result.conversationMonth;else if(/^20\d{2}-\d{2}$/.test(res?.result?.window||''))aiUi.conversationMonth=res.result.window;aiUi.messages.push({role:'assistant',text:res?.result?.answer||res?.error||'Nu am primit un răspuns.',tasks:res?.result?.tasks||[],cached:res?.cached,source:res?.result?.source||'',sources:res?.result?.sources||[],hold:res?.result?.hold||null});if(S.view==='ai'){const focused=document.activeElement===$('aiQuestion');renderAi();if(focused)$('aiQuestion').focus({preventScroll:true});if(canManageAiCost())refreshAiUsage();}};
 $('view').querySelectorAll('[data-ai-copy]').forEach(b=>b.onclick=()=>navigator.clipboard.writeText(aiUi.messages[Number(b.dataset.aiCopy)].text).then(()=>toast('Text copiat')).catch(()=>toast('Selectează textul pentru copiere.')));
 $('view').querySelectorAll('[data-ai-hold]').forEach(b=>b.onclick=()=>{const draft=aiUi.messages[Number(b.dataset.aiHold)]?.hold;if(canWrite()&&draft)openHoldForm(null,draft);});
 $('view').querySelectorAll('[data-ai-finance]').forEach(b=>b.onclick=()=>{if(S.data.user.finance)openFinanceEvent(b.dataset.aiFinance);});
 $('view').querySelectorAll('[data-ai-proposal]').forEach(b=>b.onclick=()=>{const [i,j]=b.dataset.aiProposal.split(':').map(Number),t=aiUi.messages[i].tasks[j];newTask(t.eventId,t);});
 if($('aiUsage')){$('aiUsage').onclick=refreshAiUsage;bindAiBudget();}
 $('aiThread').scrollTop=$('aiThread').scrollHeight;
}
function bindAiBudget(){if(canManageAiCost()&&$('aiBudgetSave'))$('aiBudgetSave').onclick=()=>{const amount=Number($('aiBudget').value);if($('aiBudget').value===''||!Number.isFinite(amount)||amount<0||amount>1000)return toast('Introdu un buget între 0 și 1000 USD.');const uid=aiUserKey(S.data.user);perform('ai_budget',{amount},r=>{if(!canManageAiCost()||uid!==aiUserKey(S.data.user))return;aiUi.usage=r;if(S.view==='ai'&&$('aiUsageBody')){ $('aiUsageBody').innerHTML=aiUsageHtml(r);bindAiBudget();}toast('Buget actualizat');});};}
function refreshAiUsage(){if(!canManageAiCost())return;const uid=aiUserKey(S.data.user);return perform('ai_usage',{},r=>{if(!canManageAiCost()||uid!==aiUserKey(S.data.user))return;aiUi.usage=r;if(S.view==='ai'&&$('aiUsageBody')){$('aiUsageBody').innerHTML=aiUsageHtml(r);bindAiBudget();}});}

// Multi-document panel, enabled only after a compatible backend migration.
const UPLOAD_DOCUMENT_TYPES=['Contract','Anexă','Act adițional','Factură','Dovadă plată','Proces-verbal','Altul'];
function documentRiskItems(e){
 if(!S.data.documentReady||e._montaj||isHold(e)||e.status==='Anulat')return [];
 const x=(S.data.documentCompleteness||[]).find(d=>d.eventId===e.id);
 if(!x?.required)return [];
 return [['Contract',x.missingContract,x.contractDue,x.contractOverdue],['Factură finală',x.missingInvoice,x.invoiceDue,x.invoiceOverdue]].filter(a=>a[1]).map(([label,_,due,overdue])=>({label,due,overdue:!!overdue,text:label+(overdue?(label==='Contract'?' restant':' restantă'):' de încărcat')+(due?' · termen '+due:' · termen nestabilit')}));
}
function documentRiskText(e){return documentRiskItems(e).map(x=>x.text).join(' · ');}
function documentRiskBadge(e){return documentRiskItems(e).map(x=>cap(x.text,x.overdue?'red':'amber')).join('');}
function documentCalendarRisk(e){const items=documentRiskItems(e);if(!items.length)return '';const overdue=items.some(x=>x.overdue);return ' <span class="doc-calendar-risk '+(overdue?'':'doc-calendar-pending')+'" aria-label="'+esc(documentRiskText(e))+'" title="'+esc(documentRiskText(e))+'">!</span>';}
function documentCalendarLegend(){return S.data.documentReady?'<span><span class="doc-calendar-risk doc-calendar-pending">!</span> Documente de încărcat (termen nedepășit/nestabilit)</span><span><span class="doc-calendar-risk">!</span> Documente restante</span>':'';}
function documentDisplayName(x){return x.documentKey?x.titlu:String(x.titlu||'').replace(/^Contract PDF — /,'');}
function documentLogicalKey(x){return x.documentKey||(isUploadedContract(x)?'contract':x.id);}
function documentOwner(e){return e.sharedContractId?S.data.events.concat(S.data.archivedFinancialEvents||[]).find(x=>x.id===e.sharedContractId)||e:e;}
function multiDocumentPanel(event){
 const e=documentOwner(event),write=canWrite()&&e.arhivat!=='DA'&&e.status!=='Anulat'&&!e.sharedContractId;
 const docs=(S.data.documents||[]).filter(x=>x.eventId===e.id&&(x.documentKey||isUploadedContract(x)));
 const old=(S.data.invoices||[]).filter(x=>x.eventId===e.id).map(x=>({...x,tip:'Factură',titlu:x.filename,dataEmitere:x.dataFactura,suma:x.total,legacyInvoice:true}));
 const all=docs.concat(old),groups=new Map();
 all.forEach(x=>{
   const key=x.tip+'|'+(x.legacyInvoice&&x.numar?'Factură:'+String(x.numar).trim().toUpperCase():documentLogicalKey(x));
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(x);
 });
 const histories=[...groups.values()].map(xs=>xs.slice().reverse().sort((a,b)=>Number(!!b.documentKey)-Number(!!a.documentKey)||String(b.modificatLa||b.creatLa).localeCompare(String(a.modificatLa||a.creatLa))));
 function line(x,active){
  const details=[x.numar,x.dataEmitere?'Emisă '+x.dataEmitere:'',x.scadenta?'Scadență '+x.scadenta:'',x.suma!==''&&x.suma!=null?invoiceDocMoney(x.suma,x.moneda||'RON'):''].filter(Boolean);
  return '<div class="contract-doc"><div><b>'+esc(documentDisplayName(x))+'</b><small>'+esc(details.join(' · '))+'</small><small>'+esc(x.modificatLa||x.creatLa||'')+'</small>'+(x.tip==='Contract'&&S.data.signatureReady?cap(SIGNATURE_LABELS[signatureState(x,S.data.contractSignatures||[])],signatureState(x,S.data.contractSignatures||[])==='bilateral'?'green':'amber'):'')+'</div><div class="contract-actions">'+
   (x.legacyInvoice?'<button class="btn sec" data-legacy-invoice="'+esc(x.id)+'">↓ PDF</button>':'<button class="btn sec" data-document-download="'+esc(x.id)+'">↓ PDF</button>')+
   (active&&write&&!x.legacyInvoice?'<button class="btn sec" data-document-version="'+esc(x.id)+'">Versiune nouă</button>':'')+
   (active&&x.tip==='Contract'&&S.data.signatureReady&&contractCanWrite()&&write?'<button class="btn sec" data-signature-edit="'+esc(x.id)+'">Verifică semnături</button>':'')+
   (active&&x.tip==='Contract'&&contractCanWrite()&&write&&S.data.contractAiReady?'<button class="btn pri" data-contract-ai="'+esc(x.id)+'">✦ Analizează contractul</button>':'')+'</div></div>';
 }
 const sections=UPLOAD_DOCUMENT_TYPES.map(type=>{
  const rows=histories.filter(xs=>xs[0].tip===type).sort((a,b)=>String(a[0].numar||'').localeCompare(String(b[0].numar||''),'ro',{numeric:true}));
  if(!rows.length)return '';
  return '<section class="doc-type-group"><h4>'+esc(type)+' '+cap(rows.length+'','neutral')+'</h4>'+rows.map(xs=>line(xs[0],true)+(xs.length>1?'<details class="doc-history"><summary>Istoric · '+(xs.length-1)+' versiuni anterioare</summary>'+xs.slice(1).map(x=>line(x,false)).join('')+'</details>':'')).join('')+'</section>';
 }).join('');
 const counts=UPLOAD_DOCUMENT_TYPES.map(t=>[t,histories.filter(xs=>xs[0].tip===t).length]).filter(x=>x[1]).map(([t,n])=>cap(t+' · '+n,'neutral')).join(' ');
 return '<div class="contract-panel multi-document-panel"><div class="panel-top"><div><h4>Dosar eveniment</h4><p>Documente originale, private în Drive. Istoricul este separat pentru fiecare document.</p></div>'+cap(histories.length+' PDF','neutral')+'</div>'+
 (event.id!==e.id?'<p class="hint">Dosar comun · '+esc(e.titlu)+'</p>':'')+
 '<div class="detail-chips">'+counts+'</div>'+documentRiskBadge(event)+
 (write?action('uploadContract','+ Încarcă document','pri'):'')+
 (sections||blank('Niciun document PDF încărcat.'))+
 (write?'<div class="doc-exception"><label class="dep-choice"><input type="checkbox" id="noContractCheck" '+(e.faraContractMotiv?'checked':'')+'>Fără contract (motiv)</label><div id="noContractFields" '+(e.faraContractMotiv?'':'hidden')+'><label for="noContractReason">Motiv obligatoriu</label><textarea id="noContractReason" maxlength="1000">'+esc(e.faraContractMotiv||'')+'</textarea></div>'+action('noContractSave','Salvează excepția','sec')+'</div>':e.faraContractMotiv?'<p class="hint">Fără contract: '+esc(e.faraContractMotiv)+'</p>':'')+'</div>';
}
async function reloadDocumentData(){
 const data=await api('bootstrap');if(!data||data.error)throw Error(data?.error||'Reîncărcarea nu a reușit.');
 S.data=data;render();
}
function bindMultiDocuments(root,e){
 const byId=id=>(S.data.documents||[]).find(x=>x.id===id&&x.eventId===e.id);
 root.querySelectorAll('[data-document-download]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await perform('document_get',{eventId:e.id,id:b.dataset.documentDownload},saveContractPdf);}finally{b.disabled=false;}});
 root.querySelectorAll('[data-legacy-invoice]').forEach(b=>b.onclick=()=>invoiceDownload(e,b.dataset.legacyInvoice,false));
 root.querySelectorAll('[data-document-version]').forEach(b=>b.onclick=()=>{const x=byId(b.dataset.documentVersion);if(x)openDocumentUpload(e,x);});
 if($('noContractCheck'))$('noContractCheck').onchange=()=>{$('noContractFields').hidden=!$('noContractCheck').checked;};
 if($('noContractSave'))$('noContractSave').onclick=()=>{
  const enabled=$('noContractCheck').checked,reason=$('noContractReason').value.trim();
  if(enabled&&!reason)return toast('Completează motivul obligatoriu.');
  perform('document_exception',{eventId:e.id,expectedModified:e.modificatLa,enabled,reason},async()=>{await reloadDocumentData();v2.detailTab='Documente';openDetail(e.id);toast('Excepție salvată.');});
 };
}
function openDocumentUpload(e,previous=null){
 if(!canWrite()||e.arhivat==='DA'||e.status==='Anulat'||e.sharedContractId)return;
 openSheet('<div class="sheet-heading"><div class="eyebrow">DOSAR EVENIMENT</div><h3>'+(previous?'Versiune nouă':'Încarcă document')+'</h3><p>'+esc(e.titlu)+'</p></div><label for="docUploadType">Tip document</label><select id="docUploadType" '+(previous?'disabled':'')+'>'+dropdown(UPLOAD_DOCUMENT_TYPES,previous?.tip||'Contract')+'</select><div id="docNumberWrap"><label for="docUploadNumber">Identificator (opțional)</label><input id="docUploadNumber" maxlength="100" value="'+esc(previous?.numar||'')+'" '+(previous?'disabled':'')+' placeholder="Ex. Anexa 2 / MKMC 608"></div><div id="docInvoiceFields" hidden><div class="row2"><div><label>Data emiterii</label><input id="docIssue" type="date" value="'+esc(previous?.dataEmitere||'')+'"></div><div><label>Scadența</label><input id="docDue" type="date" value="'+esc(previous?.scadenta||'')+'"></div></div><div class="row2"><div><label>Suma totală (RON)</label><input id="docAmount" type="number" min="0.01" step="0.01" value="'+esc(previous?.suma||'')+'"></div><div><label>Data transmiterii (confirmată)</label><input id="docSent" type="date" max="'+esc(S.data.now)+'" value="'+esc(e.invoiceSent||'')+'"></div></div><p class="hint">Pentru scadență și sumă, confirmă când a fost transmisă factura. Încărcarea nu confirmă încasarea.</p></div><label for="docUploadFile">Fișier PDF (maximum 10 MB)</label><input id="docUploadFile" type="file" accept="application/pdf,.pdf"><p class="hint">Același tip și identificator = versiune nouă. Fără identificator, documentul este separat; folosește butonul Versiune nouă pentru a-i continua istoricul.</p><div class="actions">'+action('docUploadSave','Încarcă PDF','pri')+action('docUploadBack','Înapoi')+'</div>');
 function update(){const t=$('docUploadType').value;$('docInvoiceFields').hidden=t!=='Factură';$('docNumberWrap').hidden=t==='Contract';}
 $('docUploadType').onchange=update;update();
 $('docUploadBack').onclick=()=>{v2.detailTab='Documente';openDetail(e.id);};
 $('docUploadSave').onclick=async()=>{
  const f=$('docUploadFile').files[0],b=$('docUploadSave'),tip=$('docUploadType').value;
  if(!f||!/\.pdf$/i.test(f.name)||f.size<=0||f.size>CONTRACT_SIZE_LIMIT)return toast('Alege un PDF valid de maximum 10 MB.');
  if(tip==='Factură'&&$('docDue').value&&$('docAmount').value&&!$('docSent').value)return toast('Confirmă data transmiterii facturii.');
  b.disabled=true;b.textContent='Se încarcă…';
  try{
   const req={eventId:e.id,tip,filename:f.name,base64:await pdfFromFile(f),numar:tip==='Contract'?'':$('docUploadNumber').value,versionOf:previous?.id||'',dataEmitere:$('docIssue').value,scadenta:$('docDue').value,suma:$('docAmount').value,invoiceSent:$('docSent').value};
   let r=await api('document_upload',req);
   if(r.needsInvoiceConfirm){
    const c=r.current,overwrite=confirm('Date deja completate: '+(c.invoiceSent||'—')+' / '+(c.invoiceDueOverride||'—')+'.\nÎnlocuiești datele existente cu datele acestei facturi? OK = actualizează; Anulare = păstrează datele existente și încarcă documentul.');
    r=await api('document_upload',{...req,overwrite,expectedModified:c.modificatLa});
   }
   if(!r.ok)throw Error(r.error||'Încărcare eșuată.');
   await reloadDocumentData();v2.detailTab='Documente';openDetail(e.id);toast(r.duplicate?'Documentul era deja salvat.':'Document salvat în dosar.');
  }catch(err){toast(err.message||'Încărcarea a eșuat.',6000);}
  finally{b.disabled=false;b.textContent='Încarcă PDF';}
 };
}
