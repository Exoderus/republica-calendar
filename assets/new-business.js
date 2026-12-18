/* Private New Business workspace. Calendar records are read, never written by this module. */
const NB_UI_STAGES=['Identificat','Abordat','În discuție','Opțiune','Ofertă transmisă','În negociere','Contract semnat','Renunțat / pierdut'];
const NB_UI_PRI=['Critică','Ridicată','Normală','Scăzută'];
const nbUI={tab:'Oportunități',query:'',owner:'',period:'',stage:''};
const nbData=()=>S.data.newBusiness;
const nbMe=()=>String(S.data.user.email||'').toLowerCase();
const nbOrg=id=>nbData().organizations.find(o=>o.id===id);
const nbResponsible=o=>o?.orgId?nbOrg(o.orgId):o;
const nbOwner=o=>o?.owner===nbMe()&&!!nbMe();
const nbEditable=o=>nbOwner(o)||isManager();
const nbClosed=o=>['Contract semnat','Renunțat / pierdut'].includes(o.stage);
const nbFmt=v=>esc(v||'—');
const nbPerson=e=>nbData().members.find(x=>x.email===e)?.name||e;
const nbOpts=(arr,val,empty)=> (empty!==undefined?'<option value="">'+esc(empty)+'</option>':'')+arr.map(x=>{const [key,label]=Array.isArray(x)?x:[x,x];return '<option value="'+esc(key)+'" '+(key===val?'selected':'')+'>'+esc(label)+'</option>';}).join('');
const nbBtn=(label,kind,id,style='sec')=>'<button type="button" class="btn '+style+'" data-nb="'+esc(kind)+'" data-nbid="'+esc(id||'')+'">'+esc(label)+'</button>';
const nbField=(label,name,val='',type='text',required=false)=>'<label class="nb-field">'+esc(label)+'<input name="'+esc(name)+'" type="'+type+'" value="'+esc(val)+'" '+(required?'required':'')+' maxlength="800"></label>';
const nbArea=(label,name,val='',required=false)=>'<label class="nb-field">'+esc(label)+'<textarea name="'+esc(name)+'" rows="3" maxlength="1200" '+(required?'required':'')+'>'+esc(val)+'</textarea></label>';
const nbSelect=(label,name,arr,val,empty,required=true)=>'<label class="nb-field">'+esc(label)+'<select name="'+name+'" '+(required?'required':'')+'>'+nbOpts(arr,val,empty)+'</select></label>';
function nbForm(title,html,submit){
 openSheet('<div class="nb-modal"><div class="panel-top"><h2>'+esc(title)+'</h2><button class="btn sec" id="nbClose">Închide</button></div><form id="nbForm" class="nb-form">'+html+'<div class="nb-form-footer"><button type="submit" class="btn pri">Salvează</button></div></form></div>',true);
 $('nbClose').onclick=closeSheet;
 $('nbForm').onsubmit=async ev=>{ev.preventDefault();const f=ev.currentTarget,vals=Object.fromEntries(new FormData(f).entries());f.querySelector('button[type=submit]').disabled=true;try{await submit(vals,f);}finally{if(f.isConnected)f.querySelector('button[type=submit]').disabled=false;}};
}
async function nbSend(mode,vals,after){
 const scope=nbMe(),requestId=crypto.randomUUID();
 await perform('new_business',{mode,...vals,requestId},r=>{if(scope!==nbMe())return;S.data.newBusiness=r.newBusiness;closeSheet();render();if(after)after();toast('Salvat în istoricul New Business');});
}
function nbOrganization(id=''){
 const o=nbOrg(id)||{};
 nbForm(id?'Date organizator':'Organizator nou',nbField('Organizator / companie','name',o.name,'text',true)+nbField('Persoană de contact','contact',o.contact)+nbField('Email','email',o.email,'email')+nbField('Telefon','phone',o.phone,'tel')+nbArea('Note','notes',o.notes),
 v=>nbSend('organization',{...v,orgId:id,revision:o.revision}));
}
function nbOpportunity(id='',orgId=''){
 const o=nbData().opportunities.find(x=>x.id===id)||{},org=orgId||o.orgId||'';
 const initial=id?'':('<p><b>Owner:</b> '+esc(S.data.user.name)+' · Preluare la salvare. Dacă ai abordat deja pe cineva, înregistrează discuția aici.</p>'+
 nbSelect('Stadiu discuție','stage',['Identificat','Abordat','În discuție','Ofertă transmisă','În negociere'],'Identificat')+
 nbField('Persoană abordată (dacă ai contactat deja)','approached')+nbSelect('Canal abordare','channel',['Telefon','Email','Întâlnire','WhatsApp','Alt canal'],'','Alege dacă ai abordat',false)+nbArea('Rezultat / observații abordare','detail'));
 nbForm(id?'Editează oportunitatea':'Oportunitate nouă',
 nbField('Eveniment / artist / producție','title',o.title,'text',true)+
 (id?'<p>Organizator: '+nbFmt(nbOrg(org)?.name||'De identificat')+'</p>':nbSelect('Organizator (opțional)','orgId',nbData().organizations.map(x=>[x.id,x.name+' · '+(x.ownerName||'nepreluat')]),org,'Încă necunoscut',false))+
 initial+nbField('Următoarea acțiune','next',o.next)+nbField('Termen abordare / follow-up','due',o.due,'date')+
 nbField('Categorie','category',o.category)+nbSelect('Prioritate','priority',NB_UI_PRI,o.priority||'Normală')+
 nbField('Sursă','source',o.source)+nbField('Link către sursă (HTTPS)','sourceUrl',o.sourceUrl,'url')+nbArea('Unde joacă / context','tour',o.tour)+nbArea('Ce propunem','proposal',o.proposal)+
 nbField('Spațiu vizat','space',o.space)+nbField('Perioadă vizată','period',o.period),
 v=>nbSend('opportunity',{...v,orgId:id?org:v.orgId,oppId:id,revision:o.revision},id?()=>nbOpenOpportunity(id):null));
}
function nbAttach(id){
 const o=nbData().opportunities.find(x=>x.id===id);
 nbForm('Identifică organizatorul', '<p>Asociază un organizator existent sau introdu unul nou. Owner-ul rămâne același; un conflict de owner trebuie rezolvat de manager.</p>'+
 nbSelect('Organizator existent','targetOrgId',nbData().organizations.map(x=>[x.id,x.name+' · '+(x.ownerName||'nepreluat')]),'','Sau adaugă unul nou',false)+
 nbField('Nume organizator nou','name')+nbField('Persoană de contact','contact')+nbField('Email','email','','email')+nbField('Telefon','phone','','tel')+nbArea('Note','notes'),
 v=>{if(v.targetOrgId&&v.name)return toast('Alege organizatorul existent sau introdu unul nou, nu ambele.');return nbSend('attachOrganizer',{...v,oppId:id,revision:o.revision,targetOrgRevision:nbOrg(v.targetOrgId)?.revision},()=>nbOpenOpportunity(id));});
}
function nbTransferOpportunity(id){
 const o=nbData().opportunities.find(x=>x.id===id);
 nbForm('Transferă oportunitatea',nbSelect('Owner nou','target',nbData().members.filter(p=>p.email!==o.owner).map(p=>[p.email,p.name]),'','Selectează')+nbArea('Motiv transfer','reason','',true),v=>nbSend('transferOpportunity',{...v,oppId:id,revision:o.revision},()=>nbOpenOpportunity(id)));
}
function nbClaim(id){
 const org=nbOrg(id);if(!org||org.owner)return toast('Organizatorul are deja owner. Reîncarcă.');
 if(confirm('Preiei relația cu '+org.name+' și toate oportunitățile sale?'))nbSend('claim',{orgId:id,revision:org.revision},()=>nbOpenOrg(id));
}
function nbTransfer(id){
 const o=nbOrg(id);nbForm('Transferă responsabilitatea',nbSelect('Owner nou','target',nbData().members.filter(p=>p.email!==o.owner).map(p=>[p.email,p.name]),'','Selectează')+nbArea('Motiv transfer','reason','',true),v=>nbSend('transfer',{...v,orgId:id,revision:o.revision},()=>nbOpenOrg(id)));
}
function nbActivity(id){
 const o=nbData().opportunities.find(x=>x.id===id),org=nbOrg(o.orgId);
 nbForm('Înregistrează abordare / actualizare',nbField('Persoană abordată','approached',o.approached)+nbSelect('Canal','channel',['Telefon','Email','Întâlnire','WhatsApp','Alt canal','Actualizare internă'],'','Selectează')+
 nbSelect('Stadiu după discuție','stage',NB_UI_STAGES.slice(1),o.stage==='Identificat'?'Abordat':o.stage)+nbArea('Rezultat / observații','detail','',true)+
 nbField('Următoarea acțiune','next',o.next)+nbField('Termen follow-up','due',o.due,'date')+nbArea('Motiv pierdere (obligatoriu dacă renunțăm)','reason',o.lostReason),
 v=>nbSend('activity',{...v,orgId:org?.id||'',oppId:id,revision:o.revision,orgRevision:org?.revision},()=>nbOpenOpportunity(id)));
}
function nbHelp(id){
 const o=nbData().opportunities.find(x=>x.id===id),org=nbOrg(o.orgId);
 nbForm('Cere ajutor', '<p>Sprijinul nu transferă owner-ul. Nu contactați organizatorul în paralel.</p><fieldset><legend>Colegii solicitați</legend>'+nbData().members.filter(p=>p.email!==nbMe()).map(p=>'<label class="nb-check"><input type="checkbox" name="targets" value="'+esc(p.email)+'"> '+esc(p.name)+'</label>').join('')+'</fieldset>'+nbArea('Ce sprijin îți este necesar?','message','',true),
 (v,f)=>nbSend('help',{message:v.message,targets:new FormData(f).getAll('targets'),orgId:org?.id||'',oppId:id,revision:o.revision,orgRevision:org?.revision},()=>nbOpenOpportunity(id)));
}
function nbReply(id){
 const h=nbData().help.find(x=>x.id===id);nbForm('Răspunde solicitării', '<p>'+esc(h.message)+'</p>'+nbArea('Răspuns / introducere posibilă','message','',true),v=>nbSend('reply',{...v,helpId:id,revision:h.revision}));
}
function nbLink(id){
 const o=nbData().opportunities.find(x=>x.id===id),org=nbOrg(o.orgId);
 const events=S.data.events.filter(e=>['Opțiune','Confirmat'].includes(e.status)&&!holdExpired(e)&&!nbData().opportunities.some(x=>x.eventId===e.id&&x.id!==id)).sort((a,b)=>a.data.localeCompare(b.data));
 nbForm('Asociază Calendar', '<p>Creează rezervarea sau evenimentul în Calendar ca până acum. Aici se salvează doar referința; nu se modifică nimic în Calendar.</p>'+nbSelect('Rezervare / eveniment existent','eventId',events.map(e=>[e.id,e.data+' · '+e.titlu+' · '+e.status]),o.eventId,'Selectează'),v=>nbSend('link',{...v,orgId:org?.id||'',oppId:id,revision:o.revision},()=>nbOpenOpportunity(id)));
}
function nbHistory(orgId,oppId){
 const ids=new Set(nbData().opportunities.filter(o=>orgId&&o.orgId===orgId).map(o=>o.id));const rows=nbData().history.filter(h=>oppId?h.oppId===oppId||!!orgId&&h.orgId===orgId&&!h.oppId:!!orgId&&(h.orgId===orgId||ids.has(h.oppId))).slice().reverse();
 return rows.length?'<div class="nb-history">'+rows.map(h=>'<article><small>'+esc(h.at)+' · '+esc(h.actorName)+(h.channel?' · '+esc(h.channel):'')+(h.approached?' · '+esc(h.approached):'')+'</small><p>'+esc(h.detail)+'</p>'+(h.stage?cap(h.stage):'')+'</article>').join('')+'</div>':blank('Nu există interacțiuni înregistrate.');
}
function nbHelpCard(h){
 const o=nbData().opportunities.find(x=>x.id===h.oppId),org=nbOrg(o?.orgId),mine=h.targets.includes(nbMe()),unanswered=mine&&!h.responses.some(r=>r.author===nbMe());
 return '<article class="nb-item"><div class="nb-line"><b>'+nbFmt(o?.title)+'</b>'+cap(h.closed?'Închisă':unanswered?'Necesită răspuns':'Deschisă',h.closed?'green':unanswered?'amber':'neutral')+'</div><small>'+nbFmt(org?.name)+' · '+esc(h.requesterName)+' · '+esc(h.createdAt)+'</small><p>'+esc(h.message)+'</p><small>Către: '+esc(h.targets.map(nbPerson).join(', '))+'</small>'+h.responses.map(r=>'<div class="nb-response"><b>'+esc(r.name)+'</b> · '+esc(r.at)+'<p>'+esc(r.message)+'</p></div>').join('')+'<div class="nb-buttons">'+(!h.closed&&mine?nbBtn('Răspunde','reply',h.id,'pri'):'')+(!h.closed&&nbEditable(nbResponsible(o))?nbBtn('Închide solicitarea','closeHelp',h.id):'')+'</div></article>';
}
function nbOpenOrg(id){
 const org=nbOrg(id);if(!org)return;
 const items=nbData().opportunities.filter(x=>x.orgId===id);
 openSheet('<div class="nb-modal"><div class="panel-top"><div><h2>'+esc(org.name)+'</h2><p>Owner: '+nbFmt(org.ownerName)+'</p></div><button class="btn sec" id="nbClose">Închide</button></div><div class="nb-buttons">'+(!org.owner?nbBtn('Preia organizatorul','claim',id,'pri'):'')+(isManager()&&org.owner?nbBtn('Transferă owner','transfer',id):'')+(nbEditable(org)?nbBtn('Editează','orgEdit',id):'')+nbBtn('+ Oportunitate','oppNew',id)+'</div><div class="nb-details"><p>Contact: '+nbFmt(org.contact)+'</p><p>Email: '+nbFmt(org.email)+'</p><p>Telefon: '+nbFmt(org.phone)+'</p><p>'+nbFmt(org.notes)+'</p></div><h3>Oportunități</h3>'+items.map(nbCard).join('')+'<h3>Istoric organizator</h3>'+nbHistory(id)+'</div>',true);
 $('nbClose').onclick=closeSheet;nbBind($('sheet'));
}
function nbOpenOpportunity(id){
 const o=nbData().opportunities.find(x=>x.id===id);if(!o)return;const org=nbOrg(o.orgId),p=nbResponsible(o),linked=S.data.events.find(e=>e.id===o.eventId);
 openSheet('<div class="nb-modal"><div class="panel-top"><div><h2>'+esc(o.title)+'</h2><p>'+nbFmt(org?.name||'Organizator de identificat')+' · Owner: '+nbFmt(p?.ownerName)+'</p></div><button class="btn sec" id="nbClose">Închide</button></div><div class="nb-buttons">'+cap(o.stage)+cap(o.priority)+(org?nbBtn('Fișa organizatorului','org',org.id)+(!org.owner?nbBtn('Preia organizatorul','claim',org.id,'pri'):''):nbEditable(p)?nbBtn('Identifică organizatorul','attach',id)+(isManager()?nbBtn('Transferă owner','transferOpp',id):''):'')+(nbOwner(p)?nbBtn('Loghează abordare','activity',id,'pri')+nbBtn('Cere ajutor','help',id):'')+(nbEditable(p)?nbBtn('Editează','oppEdit',id)+nbBtn('Asociază Calendar','link',id):'')+'</div><div class="nb-details"><p><b>Contact:</b> '+nbFmt(o.approached||org?.contact)+' · '+nbFmt(org?.email)+' · '+nbFmt(org?.phone)+'</p><p><b>Context:</b> '+nbFmt(o.tour)+'</p><p><b>Propunere:</b> '+nbFmt(o.proposal)+'</p><p><b>Perioadă / sală:</b> '+nbFmt(o.period)+' · '+nbFmt(o.space)+'</p><p><b>Sursă:</b> '+nbFmt(o.source)+(o.sourceUrl&&/^https:\/\//i.test(o.sourceUrl)?' · <a target="_blank" rel="noopener noreferrer" href="'+esc(o.sourceUrl)+'">Deschide sursa</a>':'')+'</p><p><b>Următor pas:</b> '+nbFmt(o.next)+' · '+nbFmt(o.due)+'</p>'+(o.lostReason?'<p><b>Motiv:</b> '+esc(o.lostReason)+'</p>':'')+(o.eventId?'<p><b>Calendar:</b> '+nbFmt(linked?.titlu||o.eventId)+' · '+nbFmt(linked?.status||'Referință indisponibilă')+(linked?nbBtn('Deschide','event',linked.id):'')+'</p>':'')+'</div><h3>Sprijin</h3>'+nbData().help.filter(h=>h.oppId===id).map(nbHelpCard).join('')+'<h3>Istoric</h3>'+nbHistory(org?.id||'',id)+'</div>',true);
 $('nbClose').onclick=closeSheet;nbBind($('sheet'));
}
function nbCard(o){
 const org=nbOrg(o.orgId);
 return '<article class="nb-item"><button class="nb-title" data-nb="opp" data-nbid="'+esc(o.id)+'">'+esc(o.title)+'</button><small>'+nbFmt(org?.name||'Organizator de identificat')+' · '+nbFmt(nbResponsible(o)?.ownerName||'Nepreluat')+'</small><div class="nb-line">'+cap(o.priority,o.priority==='Critică'?'red':'neutral')+(o.due&&!nbClosed(o)?cap(o.due,o.due<S.data.now?'red':'neutral'):'')+'</div>'+(o.approached?'<p>Abordat: '+esc(o.approached)+'</p>':'')+(o.next?'<p>'+esc(o.next)+'</p>':'')+'</article>';
}
function nbBind(root){
 root.querySelectorAll('[data-nb]').forEach(b=>b.onclick=()=>{const id=b.dataset.nbid;switch(b.dataset.nb){
  case 'org':return nbOpenOrg(id);case 'opp':return nbOpenOpportunity(id);case 'orgNew':return nbOrganization();case 'orgEdit':return nbOrganization(id);case 'oppNew':return nbOpportunity('',id);case 'oppEdit':return nbOpportunity(id);case 'attach':return nbAttach(id);case 'transferOpp':return nbTransferOpportunity(id);case 'claim':return nbClaim(id);case 'transfer':return nbTransfer(id);case 'activity':return nbActivity(id);case 'help':return nbHelp(id);case 'reply':return nbReply(id);case 'link':return nbLink(id);case 'event':closeSheet();return openDetail(id);
  case 'closeHelp':{const h=nbData().help.find(x=>x.id===id);if(confirm('Închizi solicitarea de ajutor?'))return nbSend('closeHelp',{helpId:id,revision:h.revision});break;}
 }});
}
function nbMetrics(){
 const d=nbData(),day=S.data.now,monday=addDaysIso(day,-((new Date(day+'T00:00:00Z').getUTCDay()+6)%7)),month=day.slice(0,7);
 const approaches=d.history.filter(h=>h.channel&&h.channel!=='Actualizare internă'&&['activity','opportunity'].includes(h.action));
 const firstByKey=new Map();for(const h of approaches){const o=d.opportunities.find(x=>x.id===h.oppId),key=o?.orgId||h.orgId||h.oppId;if(key&&!firstByKey.has(key))firstByKey.set(key,h);}
 return d.members.map(p=>{const first=[...firstByKey.values()].filter(h=>h.actor===p.email&&h.at.slice(0,10)>=monday&&h.at.slice(0,10)<=day),contacts=approaches.filter(h=>h.actor===p.email&&h.at.slice(0,10)>=monday&&h.at.slice(0,10)<=day);
 const signed=new Set(d.history.filter(h=>h.actor===p.email&&h.stage==='Contract semnat'&&h.at.startsWith(month)&&d.opportunities.some(o=>o.id===h.oppId&&o.stage==='Contract semnat')).map(h=>h.oppId));
 const offers=new Set(d.history.filter(h=>h.actor===p.email&&h.stage==='Ofertă transmisă'&&h.at.startsWith(month)).map(h=>h.oppId));return {name:p.name,first:first.length,contacts:contacts.length,signed:signed.size,offers:offers.size};});
}
function renderNewBusiness(){
 const root=$('view'),d=nbData();
 if(!d?.ready){root.innerHTML=panelHeader('New Business','Registru comercial separat')+blank('Modulul așteaptă instalarea securizată a registrului pe server. Calendarul nu este modificat.');return;}
 const pending=d.help.filter(h=>!h.closed&&h.targets.includes(nbMe())&&!h.responses.some(r=>r.author===nbMe())).length;
 const active=d.opportunities.filter(o=>!nbClosed(o)),late=active.filter(o=>o.due&&o.due<S.data.now),metrics=nbMetrics();
 const q=nbUI.query.toLocaleLowerCase('ro'),matches=o=>(!nbUI.owner||(nbUI.owner==='unassigned'?!o.owner:o.owner===nbUI.owner)),visible=d.opportunities.filter(o=>{const org=nbOrg(o.orgId);return matches(nbResponsible(o)||{})&&(!q||[o.title,o.category,o.approached,org?.name,org?.contact,nbResponsible(o)?.ownerName,o.proposal].join(' ').toLocaleLowerCase('ro').includes(q))&&(!nbUI.stage||o.stage===nbUI.stage);});
 const tabs=['Oportunități','Organizatori','Follow-up','Ajutor solicitat','Performanță'];
 let html=panelHeader('New Business','Prospectare, relații comerciale și colaborare',nbBtn('+ Organizator','orgNew','','sec')+nbBtn('+ Oportunitate','oppNew','','pri'))+
 '<div class="nb-kpis"><div><small>Oportunități active</small><b>'+active.length+'</b></div><div><small>Relații noi abordate / săpt.</small><b>'+metrics.reduce((a,x)=>a+x.first,0)+'</b></div><div><small>Follow-up restant</small><b>'+late.length+'</b></div><div><small>Ajutor pentru mine</small><b>'+pending+'</b></div></div>'+
 '<nav class="nb-tabs" aria-label="New Business">'+tabs.map(t=>'<button class="btn '+(nbUI.tab===t?'pri':'sec')+'" data-nbtab="'+esc(t)+'">'+esc(t)+(t==='Ajutor solicitat'&&pending?' ('+pending+')':'')+'</button>').join('')+'</nav>';
 if(['Oportunități','Organizatori','Follow-up'].includes(nbUI.tab))html+='<div class="nb-filters"><input id="nbSearch" placeholder="Caută organizator, producție, contact…" value="'+esc(nbUI.query)+'"><select id="nbOwner" aria-label="Owner">'+nbOpts([['unassigned','Nepreluat'],...d.members.map(p=>[p.email,p.name])],nbUI.owner,'Toți responsabilii')+'</select>'+(nbUI.tab==='Oportunități'?'<select id="nbStage" aria-label="Stadiu">'+nbOpts(NB_UI_STAGES,nbUI.stage,'Toate stadiile')+'</select>':'')+'</div>';
 if(nbUI.tab==='Oportunități')html+='<div class="nb-pipeline">'+NB_UI_STAGES.filter(s=>!nbUI.stage||s===nbUI.stage).map(s=>{const items=visible.filter(o=>o.stage===s);return '<section class="nb-lane"><h3>'+esc(s)+' <span>'+items.length+'</span></h3>'+items.map(nbCard).join('')+(!items.length?'<small class="nb-empty">Nicio oportunitate</small>':'')+'</section>';}).join('')+'</div>';
 if(nbUI.tab==='Organizatori')html+='<div class="nb-list">'+d.organizations.filter(o=>matches(o)&&(!q||[o.name,o.contact,o.email,o.phone,o.ownerName].join(' ').toLowerCase().includes(q))).map(o=>'<article class="nb-item"><button class="nb-title" data-nb="org" data-nbid="'+esc(o.id)+'">'+esc(o.name)+'</button><small>'+nbFmt(o.contact)+' · '+nbFmt(o.email)+'</small><div class="nb-line">'+cap(o.ownerName||'Nepreluat',o.owner?'green':'amber')+cap(d.opportunities.filter(x=>x.orgId===o.id).length+' oportunități')+'</div>'+(!o.owner?nbBtn('Preia','claim',o.id):'')+'</article>').join('')+'</div>';
 if(nbUI.tab==='Follow-up')html+='<div class="nb-list">'+visible.filter(o=>!nbClosed(o)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')).map(nbCard).join('')+'</div>';
 if(nbUI.tab==='Ajutor solicitat')html+='<div class="nb-list">'+d.help.slice().sort((a,b)=>Number(a.closed)-Number(b.closed)||b.createdAt.localeCompare(a.createdAt)).map(nbHelpCard).join('')+(!d.help.length?blank('Nicio solicitare de sprijin.'):'')+'</div>';
 if(nbUI.tab==='Performanță')html+='<section class="ops-panel"><h2>Activitate săptămânală și rezultate lunare</h2><p>Obiectiv: 5 relații noi abordate/săptămână/de event manager. Oportunitățile fără organizator se numără individual; după asociere, prima abordare se numără o singură dată per organizator.</p><div class="nb-table"><table><thead><tr><th>Membru</th><th>Noi / săpt.</th><th>Abordări / săpt.</th><th>Oferte / lună</th><th>Semnate / lună</th></tr></thead><tbody>'+metrics.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+m.first+' / 5</td><td>'+m.contacts+'</td><td>'+m.offers+'</td><td>'+m.signed+'</td></tr>').join('')+'</tbody></table></div></section>';
 root.innerHTML=html;nbBind(root);root.querySelectorAll('[data-nbtab]').forEach(b=>b.onclick=()=>{nbUI.tab=b.dataset.nbtab;nbUI.stage='';renderNewBusiness();});
 if($('nbSearch'))$('nbSearch').onchange=e=>{nbUI.query=e.target.value;renderNewBusiness();};
 if($('nbOwner'))$('nbOwner').onchange=e=>{nbUI.owner=e.target.value;renderNewBusiness();};
 if($('nbStage'))$('nbStage').onchange=e=>{nbUI.stage=e.target.value;renderNewBusiness();};
}
