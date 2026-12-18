/**
 * Republica | 1963 — Calendar evenimente · serviciul (Google Apps Script)
 * Script legat de Sheet-ul „Republica | 1963 — Calendar evenimente”.
 * Rulează pe contul care îl publică. Primește tokenul Google (doar email) al
 * utilizatorului, verifică în foaia „Echipa” că are „Activ” la „Acces” și abia
 * apoi citește sau scrie în calendar.
 *
 * Implementare: Aplicație web · Execută ca „Eu” · Acces „Oricine”.
 */

const SHEET_EV = 'Evenimente';
const SHEET_LISTE = 'Liste';
const SHEET_LOG = 'Jurnal';
const SHEET_TEAM = 'Echipa';
const SHEET_TASKS = 'Sarcini';
const SHEET_RIDER = 'Rider';
const SHEET_MODULES = 'Module';
const SHEET_TEMPLATES = 'Șabloane';
const TZ = 'Europe/Bucharest';

// Spații cu reguli speciale la verificarea suprapunerilor (numele trebuie să fie identice cu cele din „Liste”)
const SPATIU_TOT = 'Toată locația';      // se suprapune cu orice spațiu
const SPATIU_EXTERN = 'Terasă'; // mesele de pe terasă se rezervă în paralel, deci terasa nu intră în verificarea de suprapuneri
const STATUS_ANULAT = 'Anulat';
const STATUS_OPTIUNE = 'Opțiune';   // rezervare temporară, până la confirmare
const ZILE_OPTIUNE = 10;           // o opțiune nouă ține cel puțin atâtea zile (sau până în ziua evenimentului)
const ZILE_AVERTIZARE = 3;         // cu câte zile înainte de expirare apare în rezumatul zilnic
const DE_TURA = 'Omul de tură';    // la montaj și demontaj: cine e pe grafic în ziua aceea
const APP_URL = 'https://calendar.republica1963.ro/';

const COLS = ['id', 'titlu', 'tip', 'spatiu', 'data', 'start', 'sfarsit', 'montaj', 'demontaj',
  'status', 'responsabil', 'client', 'contact', 'participanti', 'valoare', 'avans',
  'tehnic', 'bar', 'note', 'creatDe', 'creatLa', 'modificatDe', 'modificatLa', 'arhivat', 'optiunePana',
  'module', 'barInterval', 'pachetBar', 'bilPlatforma', 'bilLink', 'capacitate', 'bilVandute', 'spectatoriReali', 'consumBar', 'feedback',
  'deschide', 'inchide', 'echipOrg', 'configurare', 'contactTehnic', 'acces', 'proba', 'montajData',
  'titluPublic', 'descrierePublic', 'afis', 'vizibil', 'aprobatPublicare', 'adusDe', 'sprijinTehnic', 'productionId', 'probaResponsabil', 'sharedContractId', 'rentalStart', 'rentalEnd', 'paymentTerms', 'invoiceSent', 'invoiceDueOverride', 'contractRef', 'contractDate', 'commissionRate', 'faraContractMotiv', 'dataSfarsit'];

const LABELS = {
  titlu: 'Titlu', tip: 'Tip', spatiu: 'Spațiu', data: 'Data de început', dataSfarsit: 'Data de sfârșit', start: 'Ora început',
  sfarsit: 'Ora sfârșit', montaj: 'Montaj de la', demontaj: 'Demontaj până la', status: 'Status',
  responsabil: 'Responsabil', client: 'Client / partener', contact: 'Contact',
  participanti: 'Participanți estimați', valoare: 'Valoare contract (lei)', avans: 'Avans contractual (lei)',
  tehnic: 'Necesar tehnic', bar: 'Bar și consum', note: 'Note',
  optiunePana: 'Opțiune valabilă până la', module: 'Module', barInterval: 'Bar: interval',
  pachetBar: 'Pachet bar inclus (lei)', bilPlatforma: 'Bilete: platformă', bilLink: 'Bilete: link',
  capacitate: 'Capacitate', bilVandute: 'Bilete vândute', spectatoriReali: 'Spectatori reali',
  consumBar: 'Consum bar realizat (lei)', feedback: 'Feedback client',
  deschide: 'Deschide la montaj', inchide: 'Închide după demontaj', echipOrg: 'Vin cu echipamentul lor',
  configurare: 'Configurare sală', contactTehnic: 'Contact tehnic organizator',
  acces: 'Acces public de la', proba: 'Probă de sunet', montajData: 'Montaj din ziua',
  titluPublic: 'Titlu public', descrierePublic: 'Descriere scurtă', afis: 'Afiș (link)', vizibil: 'Vizibil', aprobatPublicare: 'Aprobat pentru publicare', adusDe: 'Contact adus de', sprijinTehnic: 'Sprijin tehnic la montaj', productionId: 'Producție', probaResponsabil: 'Responsabil probă de sunet', sharedContractId: 'Contract comun (eveniment financiar)', rentalStart:'Ocupare contractuală de la', rentalEnd:'Ocupare contractuală până la', paymentTerms:'Termen de plată contractual', invoiceSent:'Factură transmisă la', invoiceDueOverride:'Scadență confirmată de contabilitate', contractRef:'Număr contract', contractDate:'Data contractului', faraContractMotiv:'Fără contract (motiv)'
};

const EDITABLE = Object.keys(LABELS);
const NUMERIC = ['participanti', 'valoare', 'avans', 'pachetBar', 'capacitate', 'bilVandute', 'spectatoriReali', 'consumBar'];

/* ---------- Intrare web ---------- */

let USER_ = null; // { email, name } pentru cererea curentă

function doGet(e) {
  if(e && e.parameter && e.parameter.action === 'public_program') return json_(publicFeed_(e.parameter.month));
  return json_({ ok: true, service: 'Republica | 1963 · Calendar' });
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (req.action === 'public_program') return json_(publicFeed_(req.month));
    const who = verify_(req.token);
    if (who.error) return json_(who);
    const me = member_(who.email);
    if (!me) return json_({ error: 'not_member', email: who.email });
    USER_ = me;
    if (req.action === 'bootstrap') {const data=getData();if(req.nbFlow!==2&&data.newBusiness)data.newBusiness={ready:false};return json_(data);}
    if (!actionAllowed_(me,req.action)) return json_({ error: 'forbidden', message: 'Nu ai dreptul de a efectua această operațiune.' });
    if (req.action === 'new_business') return json_(req.nbFlow===2?nbAction_(req):{error:'Actualizează aplicația (reîncarcă pagina) pentru New Business.'});
    if (req.action === 'bar_offer') return json_(barOffer_(req));
    if (req.action === 'bar_save') return json_(barSave_(req));
    if (req.action === 'bar_reply') return json_(barChange_(req,false));
    if (req.action === 'bar_cancel') return json_(barChange_(req,true));
    if (req.action === 'downloads_list') return json_(downloadsList_());
    if (req.action === 'downloads_get') return json_(downloadsGet_(req.id));
    if (req.action === 'finance_add') return json_(financeAdd_(req.row));
    if (req.action === 'finance_rate') return json_(financeRate_(req.eventId,req.expectedModified,req.rate));
    if (req.action === 'finance_invoice') return json_(financeInvoice_(req.eventId,req.expectedModified,req.sent,req.due));
    if (req.action === 'invoice_upload') return json_(invoiceUpload_(req.eventId,req.filename,req.base64));
    if (req.action === 'invoice_get') return json_(invoiceGet_(req.eventId,req.id));
    if (req.action === 'invoice_save') return json_(invoiceSave_(req.eventId,req.id,req.expectedModified,req.fields));
    if (req.action === 'invoice_analyze') return json_(invoiceAnalyze_(req.eventId,req.id,req.consent));
    if (req.action === 'finance_void') return json_(financeVoid_(req.id,req.reason));
    if (req.action === 'save') return json_(saveEvent(req.event || {}, req.opts || {}));
    if (req.action === 'production_save') return json_(saveEntity_('Productii', PRODUCTION_COLS, [], req.row));
    if (req.action === 'resource_save') return json_(saveEntity_('Resurse', RESOURCE_COLS, ['cantitate'], req.row));
    if (req.action === 'reservation_save') return json_(saveReservation_(req.row));
    if (req.action === 'contract_signature') return json_(signatureSave_(req));
    if (req.action === 'document_upload') return json_(documentUpload_(req));
    if (req.action === 'document_get') return json_(documentGet_(req.eventId,req.id));
    if (req.action === 'document_exception') return json_(documentException_(req));
    if (req.action === 'contract_upload') return json_(contractUpload_(req.eventId,req.filename,req.base64));
    if (req.action === 'contract_get') return json_(contractGet_(req.eventId,req.id));
    if (req.action === 'ai_usage') return json_(aiUsage_());
    if (req.action === 'ai_budget') return json_(aiBudget_(req.amount));
    if (req.action === 'ai_assist') return json_(aiAssist_(req));
    if (req.action === 'contract_scope_apply') return json_(contractScopeApply_(req));
    if (req.action === 'contract_tasks_create') return json_(contractTasksCreate_(req.eventId,req.id,req.expectedModified,req.items,req.reviewId));
    if (req.action === 'contract_analyze') return json_(contractAnalyze_(req.eventId,req.id,req.consent));
    if (req.action === 'document_save') return json_(saveDocument_(req.row));
    if (req.action === 'folder_create') return json_(createEventFolder_(req.eventId));
    if (req.action === 'history') return json_(eventHistory_(req.eventId));
    if (req.action === 'archive') return json_(archiveEvent(String(req.id || ''), req.expectedModified));
    if (req.action === 'task') return json_(taskUpdate(String(req.id || ''), req.patch || {}));
    if (req.action === 'task_add') return json_(taskAdd(req.task || {}));
    if (req.action === 'rider_save') return json_(riderSave(req.row || {}));
    return json_({ error: 'bad_request' });
  } catch (err) {
    console.error(err);
    return json_({ error: 'server', message: 'Operațiunea nu a reușit. Verifică jurnalul serverului.' });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- autentificare ---------- */

function verify_(token) {
  if (!token) return { error: 'unauthorized' };
  const cache = CacheService.getScriptCache();
  const ck = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  const hit = cache.get(ck);
  if (hit) { const cached = JSON.parse(hit); if (cached.exp * 1000 > Date.now()) return cached; }
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return { error: 'unauthorized' };
  const t = JSON.parse(r.getContentText());
  const okIss = t.iss === 'accounts.google.com' || t.iss === 'https://accounts.google.com';
  if (t.aud !== operationsProperty_('OPERATIONS_CLIENT_ID') || !okIss || String(t.email_verified) !== 'true' || Number(t.exp) * 1000 < Date.now()) return { error: 'unauthorized' };
  const out = { email: String(t.email).toLowerCase(), exp: Number(t.exp) };
  const ttl = Math.max(1, Math.min(600, Number(t.exp) - Math.floor(Date.now() / 1000)));
  cache.put(ck, JSON.stringify(out), ttl);
  return out;
}

/** Foaia „Echipa”: Nume | Email Google | Acces (Activ / Inactiv) */
function member_(email) {
  const sh = ss_().getSheetByName(SHEET_TEAM);
  const rows = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), Math.min(sh.getMaxColumns(), 7)).getDisplayValues();
  const ok = ['activ', 'doar citire'];
  const r = rows.find(x => String(x[1]).trim().toLowerCase() === email && ok.indexOf(String(x[2]).trim().toLowerCase()) >= 0);
  if (!r) return null;
  const configuredRole=String(r[4]||'').trim();
  const operationalFinance=configuredRole==='Operațional + Financiar';
  const readonly=String(r[2]).trim().toLowerCase()==='doar citire';
  // Dedicated receipt permission, independent of the existing operational access.
  const receiptGrant=String(r[6]||'').trim().toUpperCase()==='DA';
  const role = ['Manager','Comercial','Operațional','Comunicare','Proiecție','Contabilitate'].includes(configuredRole) ? configuredRole : 'Operațional';
  return { email: email, name: String(r[0]).trim() || email, readonly: readonly, role: role, taskOnly: role === 'Proiecție', accounting: role === 'Contabilitate', financeWrite: (receiptGrant && role !== 'Proiecție' && (role === 'Manager' || role === 'Comercial' || role === 'Contabilitate' || operationalFinance)) || (!readonly && (role === 'Manager' || role === 'Contabilitate')), department: r[5] || '', finance: role === 'Manager' || role === 'Comercial' || role === 'Contabilitate' || operationalFinance, publish: role === 'Manager' || role === 'Comunicare', manager: role === 'Manager' };
}

/* ---------- API ---------- */

function getData() {
  if(!ss_().getSheetByName('Productii')) return {error:'Migrarea V2 nu a fost executată.'};
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const all = readAll_(false);
    const events = all.filter(e => e.arhivat !== 'DA');
    const docReady=documentSchemaReady_();
    syncUploadedContractTasks_(all);
    if(docReady) syncDocumentArrears_(all);
    events.forEach(e => delete e._row);
    const tasks=readTable_(SHEET_TASKS, TASK_COLS, TASK_NUM).map(strip_),today=Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
    return redactData_({
      version: 2, newBusiness:nbSnapshot_(), documentReady:docReady, bar: USER_.accounting ? null : barSnapshot_(all), user: {...USER_, aiCostAdmin: aiCostOwner_(USER_)}, aiReady: contractAiReady_(),
      ...(USER_.finance ? {commissionRates:true, ...invoiceSnapshot_(), ...signatureSnapshot_(), financeReady: !!ss_().getSheetByName(FIN_LEDGER), contractAiReady: contractAiReady_(), financialLedger: financeRead_().map(strip_), archivedFinancialEvents: all.filter(e=>e.arhivat==='DA').map(financeEvent_)} : {}),
      lists: readLists_(),
      ...(USER_.manager ? {cinemaSync:eventbookSyncSummary_()} : {}),
      taskWritableOwners: team_().filter(p=>p.role!=='Contabilitate').map(p=>p.name),
      templateWarning: templateWarning_(),
      modules: readModules_(),
      templates: technicalTemplates_(readTemplates_()),
      events: events,
      tasks,
      rider: readTable_(SHEET_RIDER, RIDER_COLS, RIDER_NUM).map(strip_),
      productions: readTable_('Productii', PRODUCTION_COLS, []).map(strip_),
      resources: readTable_('Resurse', RESOURCE_COLS, ['cantitate']).map(strip_),
      reservations: readTable_('RezervariResurse', RESERVATION_COLS, ['cantitate']).map(strip_),
      documents: documentRows_().map(strip_),
      ...(docReady?{documentCompleteness:documentCompleteness_(all,documentRows_(),invoiceRead_(),tasks,today).filter(x=>events.some(e=>e.id===x.eventId)), ...(USER_.finance?{documentArrears:documentArrears_(all,documentRows_(),invoiceRead_(),financeRead_())}:{})}:{}),
      now: today
    });
  } finally {
    lock.releaseLock();
  }
}

/**
 * input: obiect cu câmpurile din LABELS (+ id la editare)
 * opts: { force: bool, expectedModified: string, repeat: { mode, count } }
 */
function saveEvent(input, opts) {
  opts = opts || {};
  let ev;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const all = readAll_(false);
    const existing = input.id ? all.find(e => e.id === input.id) : null;
    if (input.id && (!existing || existing.arhivat === 'DA')) return {error:'Evenimentul nu există.'};
    const proposed = Object.assign({}, existing || {}, input);
    const holdRequest = opts.holdHours !== undefined;
    if (holdRequest) {
      if (![24,48,72].includes(opts.holdHours) || existing && !holdStamp_(existing.optiunePana) || opts.repeat) return {error:'Durată HOLD invalidă.'};
      if (proposed.dataSfarsit>proposed.data&&!proposed.sfarsit) return {error:'Completează ora finală a rezervării de mai multe zile.'};
      if (!validDate_(proposed.data) || !validTime_(proposed.start)) return {error:'Alege data și ora de început.'};
      const until = holdDeadline_(proposed.data, proposed.start, opts.holdHours);
      if (!until) return {error:'HOLD-ul trebuie să fie pentru o programare viitoare.'};
      Object.assign(proposed,{titlu:String(proposed.titlu||'').trim()||'HOLD – ofertă transmisă',tip:'Închiriere sală',status:STATUS_OPTIUNE,optiunePana:until,vizibil:'Privat',aprobatPublicare:'',module:'',productionId:'',sfarsit:proposed.sfarsit||holdEnd_(proposed.start)});
      if(proposed.sfarsit===proposed.start&&!(proposed.dataSfarsit>proposed.data)) return {error:'Ora finală trebuie să difere de început.'};
    } else if (existing && holdStamp_(existing.optiunePana)) {
      // A regular edit cannot silently change the expiry or reactivate an expired hold.
      if (proposed.status===STATUS_OPTIUNE) {
        if(existing.status!==STATUS_OPTIUNE) return {error:'HOLD expirat. Creează o nouă rezervare sau confirmă după verificarea disponibilității.'};
        return {error:'Pentru modificarea HOLD-ului alege durata de 24, 48 sau 72 de ore.'};
      } else if(proposed.status===STATUS_ANULAT) proposed.optiunePana=existing.optiunePana;
    } else if (holdStamp_(proposed.optiunePana)) return {error:'Folosește durata HOLD de 24, 48 sau 72 de ore.'};
    if (!USER_.finance) FINANCE_FIELDS.forEach(k => proposed[k] = existing ? existing[k] : '');
    if(!financeCanConfirm_(USER_)) ['invoiceSent','invoiceDueOverride'].forEach(k=>proposed[k]=existing?existing[k]:'');
    if (!USER_.publish) proposed.aprobatPublicare = existing ? existing.aprobatPublicare : '';
    if(proposed.spatiu==='Sala mare') proposed.configurare = existing && existing.spatiu==='Sala mare' ? existing.configurare : '';
    // New bookings default to no stage-technical services; legacy bookings retain their existing workflow.
    if(!holdRequest&&(!existing||holdStamp_(existing.optiunePana))&&!technicalMode_(proposed))proposed.module=withTechnicalMode_(proposed.module,'fara_tehnic');
    const beforeTech=technicalMode_(existing),nextTech=technicalMode_(proposed);
    if(existing&&!holdRequest&&(beforeTech!==nextTech||opts.techReconcile===true)&&!USER_.manager&&existing.responsabil!==USER_.name)return {error:'Doar responsabilul evenimentului sau managerul poate modifica necesarul tehnic.'};
    if(existing&&!holdRequest&&beforeTech!==nextTech&&!nextTech&&!holdStamp_(existing.optiunePana))return {error:'Alege o opțiune pentru necesarul tehnic.'};
    if(nextTech&&!customTech_(proposed)&&!holdRequest){
      if((nextTech==='fara_tehnic'&&proposed.proba)||/^Da/.test(String(proposed.sprijinTehnic||''))||/^(Parțial|Nu)/.test(String(proposed.echipOrg||'')))return {error:'Există cerințe tehnice completate. Clarifică necesarul tehnic înainte de salvare.'};
      if(existing&&readTable_(SHEET_RIDER,RIDER_COLS,RIDER_NUM).some(r=>r.eventId===existing.id&&r.stare!=='Anulat'))return {error:'Există echipamente active în rider. Anulează-le sau selectează necesar tehnic.'};
    }
    ev = clean_(proposed);
    const err = validate_(ev); if (err) return {error:err};
    const scopeError=contractScopeError_(ev,existing,all,financeRead_()); if(scopeError)return {error:scopeError};
    if(existing && !USER_.manager && (String(ev.adusDe||'')!==String(existing.adusDe||'') || financeCents_(ev.valoare)!==financeCents_(existing.valoare)) && financeRead_().some(r=>r.eventId===existing.id&&!r.anulatLa)) return {error:'Contractul are înregistrări financiare confirmate. Doar managerul poate modifica valoarea sau atribuirea.'};
    const templateIssue = templateWarning_();
    const workflowChanged = !existing || workflowChanged_(existing, ev) || opts.techReconcile===true;
    const cancelling = !!existing && ev.status===STATUS_ANULAT;
    if(ev.tip===CINEMA_TYPE && workflowChanged && !cancelling) { const cinemaIssue=cinemaTemplateWarning_(readTemplates_(),ev); if(cinemaIssue)return {error:cinemaIssue}; }
    if(templateIssue && workflowChanged && !cancelling && !holdRequest) return {error:templateIssue+' — schimbarea afectează sarcinile. Remediază șablonul înainte de salvare.'};
    if(existing && ev.status!=='Anulat' && !USER_.manager && modsOf_(existing).some(m=>!modsOf_(ev).includes(m)&&readTemplates_().some(t=>t.modul===m&&t.critica))) return {error:'Doar managerul poate elimina un modul critic.'};
    if (ev.productionId && !readTable_('Productii', PRODUCTION_COLS, []).some(p => p.id === ev.productionId)) return {error:'Producție necunoscută.'};
    if (ev.aprobatPublicare === 'DA' && (!existing || existing.aprobatPublicare !== 'DA') && (ev.status !== 'Confirmat' || !publicComplete_(ev))) return {error:'Pentru publicare: confirmă evenimentul și completează descrierea, afișul și linkul de bilete (dacă se aplică).'};
    const user = currentUser_();
    const now = stamp_();
    const sh = ss_().getSheetByName(SHEET_EV);

    if (ev.id) {
      const cur = all.find(e => e.id === ev.id);
      if (!cur) return { error: 'Evenimentul nu mai există în Sheet.' };
      if (String(cur.modificatLa || '') !== String(opts.expectedModified || '')) {
        const fresh = Object.assign({}, cur); delete fresh._row;
        return redactResponse_({ staleEdit: true, current: fresh });
      }
      if (ev.status === STATUS_OPTIUNE && cur.status !== STATUS_OPTIUNE && !holdStamp_(ev.optiunePana)) ev.optiunePana = optMin_(ev.optiunePana, ev.data);
      const conflicts = findConflicts_(ev, all, [ev.id]);
      if (conflicts.length && !(opts.force && USER_.manager && String(opts.reason || '').trim())) return { needsConfirm: true, conflicts: conflicts };

      const changes = [];
      EDITABLE.forEach(k => {
        const a = String(cur[k] === undefined ? '' : cur[k]);
        const b = String(ev[k] === undefined ? '' : ev[k]);
        if (a !== b) changes.push(LABELS[k] + ': ' + (a || '—') + ' → ' + (b || '—'));
      });
      if (!changes.length) {
        const same = Object.assign({}, cur); delete same._row;
        return redactResponse_({ ok: true, events: [same], unchanged: true });
      }
      const merged = Object.assign({}, cur, ev, { modificatDe: user, modificatLa: now });
      // aprobarea pentru publicare cade dacă se schimbă ce vede publicul după ce a fost aprobat
      if (cur.aprobatPublicare === 'DA' && merged.aprobatPublicare === 'DA' &&
          ['titluPublic', 'titlu', 'descrierePublic', 'afis', 'data', 'dataSfarsit', 'start', 'sfarsit', 'acces', 'tip', 'spatiu', 'bilLink', 'status', 'vizibil'].some(k => String(cur[k] || '') !== String(merged[k] || ''))) {
        merged.aprobatPublicare = ''; changes.push('Aprobat pentru publicare: DA → — (s-a schimbat ce vede publicul)');
      }
      writeRow_(sh, cur._row, merged);
      log_(user, 'Modificat', merged.id, merged.titlu, changes.join('; ') + (conflicts.length ? ' | Derogare: ' + safeText_(opts.reason) : ''));
      const tasks = cancelling ? cancelExistingTasks_(merged) : holdRequest ? [] : workflowChanged ? syncTasks_([{ ev: merged, prev: cur }]) : [];
      if(merged.status===STATUS_ANULAT) cancelResourceBookings_(merged.id);
      notifyChange_(cur, merged);
      delete merged._row;
      return redactResponse_({ ok: true, events: [merged], conflicts: conflicts, tasks: tasks, warning: templateIssue ? templateIssue+' — sarcinile existente au fost păstrate.' : '' });
    }

    // Eveniment nou (eventual repetat)
    if (ev.status === STATUS_OPTIUNE && !holdStamp_(ev.optiunePana)) ev.optiunePana = optMin_(ev.optiunePana, ev.data);
    const dates = repeatDates_(ev.data, opts.repeat);
    const repeatScope=USER_.finance?opts.repeat?.financeScope:'';
    if(dates.length>1&&!ev.sharedContractId&&hasContractAmounts_(ev)&&!['series','each'].includes(repeatScope))return {error:'Alege dacă sumele sunt pentru întreaga serie sau pentru fiecare reprezentație.'};
    const rows = [];
    let conflicts = [];
    dates.forEach(d => {
      const copy = Object.assign({}, ev, { data: d, dataSfarsit:ev.dataSfarsit ? addDays_(d,daysBetween_(ev.data,ev.dataSfarsit)) : '', invoiceSent:'', invoiceDueOverride:'' });
      applySeriesContract_(copy,rows,repeatScope);
      if (ev.montajData) copy.montajData = addDays_(d, -daysBetween_(ev.montajData, ev.data));
      if (copy.optiunePana && !holdStamp_(copy.optiunePana) && copy.optiunePana > d) copy.optiunePana = d;
      conflicts = conflicts.concat(findConflicts_(copy, all.concat(rows), []).map(c => Object.assign(c, { pentru: d })));
      rows.push(Object.assign(copy, {
        id: newId_(all.concat(rows)), creatDe: user, creatLa: now, modificatDe: user, modificatLa: now, arhivat: ''
      }));
    });
    if (conflicts.length && !(opts.force && USER_.manager && String(opts.reason || '').trim())) return { needsConfirm: true, conflicts: conflicts };

    ensureContractScopeColumn_(sh);
    const start = sh.getLastRow() + 1;
    ensureRows_(sh, start + rows.length);
    formatRows_(sh, start, rows.length);
    sh.getRange(start, 1, rows.length, COLS.length).setValues(rows.map(toRow_));
    const det = rows.length > 1 ? 'Serie de ' + rows.length + ': ' + rows.map(r => r.data).join(', ') : summary_(rows[0]);
    log_(user, rows.length > 1 ? 'Adăugat (serie)' : 'Adăugat', rows.map(r => r.id).join(', '), ev.titlu, det + (conflicts.length ? ' | Derogare: ' + safeText_(opts.reason) : ''));
    const tasks = holdRequest ? [] : syncTasks_(rows.map(r => ({ ev: r, prev: null })));
    return redactResponse_({ ok: true, events: rows, conflicts: conflicts, tasks: tasks });
  } finally {
    lock.releaseLock();
  }
}

/** Nu ștergem nimic: evenimentul primește „Arhivat = DA” și dispare din aplicație, dar rămâne în Sheet. */
function archiveEvent(id, expectedModified) {
  if (!USER_.manager) return {error:'Doar managerul poate arhiva.'};
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const all = readAll_(false);
    const cur = all.find(e => e.id === id);
    if (!cur) return { error: 'Evenimentul nu mai există în Sheet.' };
    if (String(cur.modificatLa || '') !== String(expectedModified || '')) {
      const fresh = Object.assign({}, cur); delete fresh._row;
      return redactResponse_({ staleEdit: true, current: fresh });
    }
    if(all.some(e=>e.sharedContractId===id&&e.arhivat!=='DA'&&e.status!=='Anulat'))return {error:'Contractul este comun altor reprezentații active. Reatribuie contractul înainte de arhivare.'};
    const user = currentUser_();
    const merged = Object.assign({}, cur, { arhivat: 'DA', modificatDe: user, modificatLa: stamp_() });
    writeRow_(ss_().getSheetByName(SHEET_EV), cur._row, merged);
    log_(user, 'Arhivat', id, cur.titlu, summary_(cur));
    const tasks = cancelExistingTasks_(merged);
    cancelResourceBookings_(merged.id);
    notifyChange_(cur, merged);
    return { ok: true, id: id, tasks: tasks };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Citire și scriere ---------- */

function ss_() { return SpreadsheetApp.openById(operationsProperty_('OPERATIONS_SHEET_ID')); }

function currentUser_() {
  return USER_ ? USER_.name : 'necunoscut';
}

function stamp_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss.SSS'); }

// Append-only extension. Never overwrite an occupied column or existing event data.
const EVENT_EXTENSION_START=COLS.indexOf('sharedContractId');
function eventWidth_(sh){
  const max=Math.min(sh.getMaxColumns(),COLS.length);
  for(let i=EVENT_EXTENSION_START;i<max;i++){
    const h=sh.getRange(1,i+1).getDisplayValue();
    if(h!==COLS[i])return i;
  }
  return max;
}
function ensureContractScopeColumn_(sh){
  const from=eventWidth_(sh),max=sh.getMaxColumns(),last=sh.getLastRow();
  // Check all extension cells before changing anything.
  for(let i=from;i<Math.min(max,COLS.length);i++){
    const h=sh.getRange(1,i+1).getDisplayValue();
    if(h&&h!==COLS[i])throw Error('Coloană ocupată: '+COLS[i]);
    if(!h&&last>1&&sh.getRange(2,i+1,last-1,1).getValues().some(r=>r[0]!==''&&r[0]!=null))throw Error('Coloană cu date fără antet: '+COLS[i]);
  }
  if(max<COLS.length)sh.insertColumnsAfter(max,COLS.length-max);
  for(let i=from;i<COLS.length;i++)sh.getRange(1,i+1).setValue(COLS[i]);
}
function readAll_(fillMissingIds, rawHolds) {
  const sh = ss_().getSheetByName(SHEET_EV);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const width=eventWidth_(sh);
  const vals = sh.getRange(2, 1, last - 1, width).getValues();
  const out = [];
  const missing = [];
  vals.forEach((r, i) => {
    if (!String(r[0]).trim() && !String(r[1]).trim()) return; // rând gol
    const e = rowToEv_(r);
    e._row = i + 2;
    if (!e.id) missing.push(e);
    if (!rawHolds && holdExpired_(e)) e.status = STATUS_ANULAT;
    out.push(e);
  });
  // Rânduri adăugate de mână în Sheet, fără ID: primesc un ID ca să poată fi editate din aplicație
  if (fillMissingIds && missing.length) {
    missing.forEach(e => {
      e.id = newId_(out);
      sh.getRange(e._row, 1).setNumberFormat('@').setValue(e.id);
    });
  }
  return out;
}

function rowToEv_(r) {
  const e = {};
  COLS.forEach((k, i) => {
    let v = r[i];
    if (k === 'data' || k === 'dataSfarsit' || k === 'optiunePana' || k === 'montajData' || k==='invoiceSent' || k==='invoiceDueOverride' || k==='contractDate') v = normDate_(v);
    else if (['start', 'sfarsit', 'montaj', 'demontaj','proba','acces','rentalStart','rentalEnd'].indexOf(k) >= 0) v = normTime_(v);
    else if (NUMERIC.indexOf(k) >= 0) v = (v === '' || v === null) ? '' : Number(String(v).replace(/\s/g, '').replace(',', '.')) || 0;
    else if (v instanceof Date) v = Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss');
    else v = String(v === null || v === undefined ? '' : v).trim();
    e[k] = v;
  });
  return e;
}

function toRow_(e) {
  return COLS.map(k => {
    const v = e[k];
    if (NUMERIC.indexOf(k) >= 0) return (v === '' || v === null || v === undefined) ? '' : Number(v);
    return v === null || v === undefined ? '' : String(v);
  });
}

function writeRow_(sh, row, e) {
  ensureContractScopeColumn_(sh);
  formatRows_(sh, row, 1);
  sh.getRange(row, 1, 1, COLS.length).setValues([toRow_(e)]);
}

function ensureRows_(sh, needed) {
  const max = sh.getMaxRows();
  if (needed > max) sh.insertRowsAfter(max, Math.max(200, needed - max));
}

function formatRows_(sh, start, n) {
  formatCols_(sh, start, n, COLS, NUMERIC);
}

/** Pune formatul fiecărei coloane: text pentru tot, număr pentru coloanele numerice. */
function formatCols_(sh, start, n, cols, numeric) {
  let i = 0;
  while (i < cols.length) {
    const isNum = numeric.indexOf(cols[i]) >= 0;
    let j = i;
    while (j + 1 < cols.length && (numeric.indexOf(cols[j + 1]) >= 0) === isNum) j++;
    sh.getRange(start, i + 1, n, j - i + 1).setNumberFormat(isNum ? '#,##0' : '@');
    i = j + 1;
  }
}

function readLists_() {
  const sh = ss_().getSheetByName(SHEET_LISTE);
  const vals = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 8).getValues();
  const col = i => vals.map(r => String(r[i]).trim()).filter(Boolean);
  const spatii = vals.filter(r => String(r[0]).trim())
    .map(r => ({ name: String(r[0]).trim(), color: String(r[1]).trim() || '#4A4A4A' }));
  const set = {};
  const lastCol = sh.getLastColumn();
  if (lastCol >= 11) {
    sh.getRange(2, 10, Math.max(sh.getLastRow() - 1, 1), 2).getDisplayValues()
      .forEach(r => { if (String(r[0]).trim()) set[String(r[0]).trim()] = String(r[1]).trim(); });
  }
  return {
    spatii: spatii, tipuri: [...new Set(col(3).concat(CINEMA_TYPE))], responsabili: col(5), statusuri: col(7),
    pragConcession: Number(set['Prag concession (spectatori)']) || 150,
    spatiuConcession: set['Spațiu concession'] || 'Sala mare',
    pauza: set['Pauză între evenimente (min)'] === '' || set['Pauză între evenimente (min)'] == null ? 30 : (Number(set['Pauză între evenimente (min)']) || 0)
  };
}

function log_(user, action, id, titlu, details) {
  const sh = ss_().getSheetByName(SHEET_LOG);
  const row = sh.getLastRow() + 1;
  ensureRows_(sh, row);
  sh.getRange(row, 1, 1, 6).setNumberFormat('@').setValues([[stamp_(), user + (USER_ ? ' <' + USER_.email + '>' : ''), action, id, titlu, details].map(safeText_)]);
}


/* ---------- Module, șabloane, sarcini, rider ---------- */

const TASK_COLS = ['id', 'eventId', 'modul', 'sarcina', 'responsabil', 'zile', 'termen', 'stare', 'sablon', 'note', 'modificatDe', 'modificatLa', 'prioritate', 'dependsOn', 'productionId', 'motiv', 'critica', 'termManual'];
const TASK_NUM = ['zile'];
const RIDER_COLS = ['id', 'eventId', 'echipament', 'cantitate', 'sursa', 'partener', 'cost', 'pret', 'stare', 'note', 'modificatDe', 'modificatLa'];
const RIDER_NUM = ['cantitate', 'cost', 'pret'];
const T_OPEN = 'De făcut', T_DONE = 'Gata', T_CANCEL = 'Anulată';

function strip_(o) { delete o._row; return o; }

function readModules_() {
  const sh = ss_().getSheetByName(SHEET_MODULES);
  if (sh.getLastRow() < 2) return [CINEMA_MODULE];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getDisplayValues()
    .filter(r => String(r[0]).trim())
    .map(r => ({
      cod: String(r[0]).trim(), nume: String(r[1]).trim() || String(r[0]).trim(),
      tipuri: String(r[2]).split(',').map(x => x.trim()).filter(Boolean)
    })).concat(CINEMA_MODULE);
}

function readTemplates_() {
  const sh = ss_().getSheetByName(SHEET_TEMPLATES);
  if (sh.getLastRow() < 2) return [];
  const nc = Math.min(Math.max(sh.getLastColumn(), 5), 11);
  return sh.getRange(2, 1, sh.getLastRow() - 1, nc).getDisplayValues()
    .filter(r => String(r[0]).trim() && String(r[1]).trim() && String(r[2]).trim())
    .map(r => ({
      cod: String(r[0]).trim(), modul: String(r[1]).trim(), sarcina: String(r[2]).trim(),
      responsabil: String(r[3]).trim(),
      // „R+2” = la 2 zile după rezervare; un număr simplu = zile înainte de eveniment (negativ = după)
      rez: /^R/i.test(String(r[4]).trim()),
      zile: Number(String(r[4]).trim().replace(/^R\+?/i, '').replace(',', '.')) || 0,
      critica: /^(da|x|1|true)$/i.test(String(r[5] || '').trim()),
      prelungire: Number(r[6]) || 0, dependsOn: String(r[7] || ''), scope: String(r[8] || '') === 'producție' ? 'producție' : 'eveniment', prioritate: String(r[9] || 'Normală'), anchor: String(r[10] || 'eveniment')
    }));
}

function readTable_(name, cols, numeric) {
  const sh = ss_().getSheetByName(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, cols.length).getValues()
    .map((r, i) => {
      const o = { _row: i + 2 };
      cols.forEach((k, j) => {
        let v = r[j];
        if (numeric.indexOf(k) >= 0) v = (v === '' || v === null) ? '' : Number(v) || 0;
        else if (k === 'termen') v = normDate_(v);
        else if (v instanceof Date) v = Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss');
        else v = String(v === null || v === undefined ? '' : v).trim();
        o[k] = v;
      });
      return o;
    })
    .filter(o => o.id);
}

function tableRow_(o, cols, numeric) {
  return cols.map(k => {
    const v = o[k];
    if (numeric.indexOf(k) >= 0) return (v === '' || v === null || v === undefined) ? '' : Number(v);
    return v === null || v === undefined ? '' : String(v);
  });
}

function writeTableRow_(name, cols, numeric, row, o) {
  const sh = ss_().getSheetByName(name);
  formatCols_(sh, row, 1, cols, numeric);
  sh.getRange(row, 1, 1, cols.length).setValues([tableRow_(o, cols, numeric)]);
}

function appendTableRows_(name, cols, numeric, list) {
  if (!list.length) return;
  const sh = ss_().getSheetByName(name);
  const start = sh.getLastRow() + 1;
  ensureRows_(sh, start + list.length);
  formatCols_(sh, start, list.length, cols, numeric);
  sh.getRange(start, 1, list.length, cols.length).setValues(list.map(o => tableRow_(o, cols, numeric)));
}

function newSimpleId_(prefix, existing) {
  const used = {};
  existing.forEach(e => used[e.id] = true);
  let id;
  do { id = prefix + Utilities.formatDate(new Date(), TZ, 'yyMMdd') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase(); } while (used[id]);
  return id;
}

function modsOf_(ev) {
  const m = String(ev.module || '').split(',').map(x => x.trim()).filter(Boolean);
  if(ev.tip===CINEMA_TYPE && !m.includes('cinema')) m.push('cinema');
  if(['tehnic_basic','tehnic_organizator','tehnic_republica'].includes(technicalMode_(ev))&&!m.includes('tehnic'))m.push('tehnic');
  // dacă au oră de montaj sau demontaj, cineva trebuie să deschidă și să închidă
  if ((ev.montaj || ev.demontaj) && m.indexOf('montaj') < 0) m.push('montaj');
  // dacă închiriază echipamente de la noi, cineva trebuie să le pregătească; altfel modulul dispare
  const inch = /^(Parțial|Nu)/.test(String(ev.echipOrg || ''));
  const i = m.indexOf('echipament');
  if (inch && i < 0) m.push('echipament');
  if (!inch && i >= 0) m.splice(i, 1);
  // tehnician de la noi la montaj = om plătit în plus
  const teh = /^Da/.test(String(ev.sprijinTehnic || ''));
  const j = m.indexOf('tehnician');
  if (teh && j < 0) m.push('tehnician');
  if (!teh && j >= 0) m.splice(j, 1);
  return m;
}

/** Responsabilul unei sarcini din șablon: „@câmp” = persoana din acel câmp al evenimentului. */
function tplResp_(tp, ev) {
  return tp.responsabil.charAt(0) === '@' ? String(ev[tp.responsabil.slice(1)] || '') : tp.responsabil;
}

/** Textul sarcinii, cu {montaj}, {demontaj}, {start}, {sfarsit} înlocuite. */
function tplText_(tp, ev) {
  const val = k => k === 'montaj' && ev.montaj && ev.montajData ? fmtZi_(ev.montajData) + ' ' + ev.montaj : (ev[k] || '');
  return tp.sarcina
    .replace(/\s*\(\{(montaj|demontaj|start|sfarsit|acces|proba)\}\)/g, (m, k) => val(k) ? ' (' + val(k) + ')' : '')
    .replace(/\{(montaj|demontaj|start|sfarsit|acces|proba)\}/g, (_, k) => val(k) || '?');
}

/**
 * Ține sarcinile evenimentelor la zi față de modulele bifate:
 * modul bifat → sarcinile din șabloane (create o singură dată);
 * modul debifat, eveniment anulat sau arhivat → sarcinile nefăcute devin „Anulată”;
 * data sau responsabilul schimbat → termenele și responsabilii sarcinilor nefăcute se actualizează.
 * Întoarce sarcinile modificate sau create.
 */
function syncTasks_(pairs) { return syncOperationsTasks_(pairs); }
function taskUpdate(id, patch) { return updateOperationsTask_(id, patch); }

/** Prelungește opțiunea unui eveniment (ex. după ce contractul a fost trimis clientului). */
function extendOption_(eventId, zile, motiv) {
  const all = readAll_(false);
  const cur = all.find(e => e.id === eventId);
  if (!cur || cur.status !== STATUS_OPTIUNE || holdStamp_(cur.optiunePana)) return null;
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const nou = [addDays_(today, zile), cur.data].sort()[0];
  if (cur.optiunePana && cur.optiunePana >= nou) return null;
  const merged = Object.assign({}, cur, { optiunePana: nou, modificatDe: currentUser_(), modificatLa: stamp_() });
  writeRow_(ss_().getSheetByName(SHEET_EV), cur._row, merged);
  log_(currentUser_(), 'Opțiune prelungită', cur.id, cur.titlu, (cur.optiunePana || '—') + ' → ' + nou + ' (' + motiv + ')');
  delete merged._row;
  return merged;
}

function taskAdd(input) { return addOperationsTask_(input); }

function riderSave(input) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const all = readTable_(SHEET_RIDER, RIDER_COLS, RIDER_NUM);
    const num = v => { v = String(v === undefined || v === null ? '' : v).replace(/\s/g, '').replace(',', '.'); return v === '' || isNaN(Number(v)) ? '' : Number(v); };
    const o = {
      eventId: String(input.eventId || ''), echipament: safeText_(input.echipament), cantitate: num(input.cantitate),
      sursa: input.sursa === 'Partener' ? 'Partener' : 'În casă', partener: safeText_(input.partener),
      cost: num(input.cost), pret: num(input.pret),
      stare: ['Cerut', 'Confirmat', 'Livrat', 'Montat', 'Anulat'].indexOf(input.stare) >= 0 ? input.stare : 'Cerut',
      note: safeText_(input.note), modificatDe: currentUser_(), modificatLa: stamp_()
    };
    if (!o.echipament || !o.eventId) return { error: 'Scrie echipamentul.' };
    const event=readAll_(false).find(e=>e.id===o.eventId&&e.arhivat!=='DA'&&e.status!==STATUS_ANULAT);
    if(!event)return {error:'Eveniment indisponibil.'};
    if(!customTech_(event)&&o.stare!=='Anulat')return {error:'Selectează mai întâi „Echipamente tehnice solicitate”.'};
    if (o.cantitate !== '' && (!Number.isFinite(o.cantitate) || o.cantitate <= 0)) return {error:'Cantitate invalidă.'};
    if (input.id) {
      const cur = all.find(x => x.id === input.id);
      if (!cur) return { error: 'Rândul nu mai există.' };
      if (cur.eventId !== o.eventId) return {error:'Riderul aparține altui eveniment.'};
      if (String(cur.modificatLa || '') !== String(input.expectedModified || '')) return {error:'Rider modificat între timp. Reîncarcă.'};
      if (!USER_.finance) {o.cost = cur.cost; o.pret = cur.pret;}
      const merged = Object.assign(cur, o);
      writeTableRow_(SHEET_RIDER, RIDER_COLS, RIDER_NUM, cur._row, merged);
      log_(o.modificatDe, 'Rider', o.eventId, o.echipament, o.stare + ' · ' + o.sursa + (o.partener ? ' (' + o.partener + ')' : '') + ' · cost ' + o.cost + ' · preț ' + o.pret);
      return redactResponse_({ ok: true, row: strip_(merged) });
    }
    if (!USER_.finance) {o.cost = ''; o.pret = ''; }
    o.id = newSimpleId_('R', all);
    appendTableRows_(SHEET_RIDER, RIDER_COLS, RIDER_NUM, [o]);
    log_(o.modificatDe, 'Rider nou', o.eventId, o.echipament, o.sursa + (o.partener ? ' (' + o.partener + ')' : '') + ' · cost ' + o.cost + ' · preț ' + o.pret);
    return redactResponse_({ ok: true, row: o });
  } finally {
    lock.releaseLock();
  }
}

function safeText_(v) {
  v = String(v === undefined || v === null ? '' : v).trim().slice(0, 2000);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

/* ---------- Validare și normalizare ---------- */

function clean_(input) {
  const ev = {};
  if (input.id) ev.id = String(input.id).trim();
  EDITABLE.forEach(k => {
    let v = input[k];
    if (v === undefined || v === null) v = '';
    if (NUMERIC.indexOf(k) >= 0) {
      v = String(v).replace(/\s/g, '').replace(',', '.');
      v = v === '' ? '' : Number(v);
    } else {
      v = String(v).trim().slice(0, 2000);
      if (/^[=+\-@]/.test(v)) v = "'" + v; // textul nu devine formulă în Sheet
    }
    ev[k] = v;
  });
  ev.data = normDate_(ev.data);
  ev.dataSfarsit=normDate_(ev.dataSfarsit);
  if(ev.dataSfarsit===ev.data)ev.dataSfarsit='';
  // Opțiunea (rezervarea temporară) are mereu o dată de expirare; celelalte statusuri nu
  if (ev.status === STATUS_OPTIUNE) {
    ev.optiunePana = normDate_(ev.optiunePana) || addDays_(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), ZILE_OPTIUNE);
  } else if (!(ev.status===STATUS_ANULAT && holdStamp_(ev.optiunePana))) {
    ev.optiunePana = '';
  }
  ['start', 'sfarsit', 'montaj', 'demontaj', 'acces', 'proba','rentalStart','rentalEnd'].forEach(k => ev[k] = normTime_(ev[k]));
  ev.montajData = normDate_(ev.montajData);
   // doar o zi anterioară, și doar cu oră
  if (ev.montaj && !ev.deschide) ev.deschide = DE_TURA;
  if (ev.demontaj && !ev.inchide) ev.inchide = DE_TURA;
  ev.module = modsOf_(ev).join(',');
  if (ev.vizibil !== 'Public' && ev.vizibil !== 'Privat') ev.vizibil = defaultVizibil_(ev.tip);
  ev.aprobatPublicare = ev.vizibil === 'Public' && ev.aprobatPublicare === 'DA' && ev.status === 'Confirmat' ? 'DA' : '';
  if (ev.optiunePana && !holdStamp_(ev.optiunePana) && ev.optiunePana > ev.data) ev.optiunePana = ev.data;
  return ev;
}

function validate_(ev) {
  if (!ev.titlu) return 'Lipsește titlul.';
  if (!validDate_(ev.data)) return 'Data nu e validă.';
  if (ev.dataSfarsit && (!validDate_(ev.dataSfarsit)||ev.dataSfarsit<ev.data)) return 'Data de sfârșit trebuie să fie în aceeași zi sau după început.';
  if (ev.dataSfarsit && !ev.sfarsit) return 'Completează ora de sfârșit pentru un eveniment de mai multe zile.';
  if (!ev.spatiu) return 'Alege spațiul.';
  if (!ev.start) return 'Lipsește ora de început.';
  if(ev.tip===CINEMA_TYPE && (ev.spatiu!=='Sala mare'||!ev.sfarsit||!ev.dataSfarsit&&ev.sfarsit===ev.start)) return 'Proiecția necesită Sala mare și o oră de final diferită de început.';
  const dateFields=['optiunePana','montajData','invoiceSent','invoiceDueOverride','contractDate'];
  if(!!ev.rentalStart!==!!ev.rentalEnd||ev.rentalStart&&ev.rentalStart===ev.rentalEnd&&!ev.dataSfarsit)return 'Ocuparea contractuală necesită ambele ore, distincte.';
  if(ev.invoiceSent&&ev.invoiceSent>Utilities.formatDate(new Date(),TZ,'yyyy-MM-dd'))return 'Transmiterea facturii nu poate fi în viitor.';
  if(ev.invoiceDueOverride&&(!ev.invoiceSent||ev.invoiceDueOverride<ev.invoiceSent))return 'Scadența precedă transmiterea facturii.';
  if (dateFields.some(k => ev[k] && !validDate_(ev[k]) && !(k==='optiunePana' && holdStamp_(ev[k])))) return 'Dată invalidă.';
  if (['start','sfarsit','montaj','demontaj','proba','acces','rentalStart','rentalEnd'].some(k => ev[k] && !validTime_(ev[k]))) return 'Oră invalidă.';
  if (ev.montaj && !ev.montajData && ev.montaj > ev.start) return 'Montajul începe după eveniment.';
  if (ev.acces && ev.acces > ev.start) return 'Accesul public este după început.';
  if (ev.proba && ev.proba > ev.start) return 'Proba este după început.';
  if (NUMERIC.some(k => ev[k] !== '' && ev[k] != null && (!Number.isFinite(ev[k]) || ev[k] < 0))) return 'Valoare numerică invalidă.';
  if (['afis','bilLink'].some(k => ev[k] && !safeUrl_(ev[k]))) return 'Folosește linkuri HTTPS valide.';
  const lists=readLists_();
  if (!lists.spatii.some(s=>s.name===ev.spatiu) || !lists.statusuri.includes(ev.status)) return 'Spațiu sau status necunoscut.';
  if ([ev.responsabil,ev.probaResponsabil].some(r=>r && !lists.responsabili.includes(r))) return 'Responsabil necunoscut.';
  if (ev.montajData && (!ev.montaj || ev.montajData >= ev.data)) return 'Data montajului trebuie să fie anterioară evenimentului.';
  if (ev.montajData && daysBetween_(ev.montajData, ev.data) > 7) return 'Montajul poate începe cu cel mult 7 zile înainte.';
  return '';
}

function normDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return m[1] + '-' + pad_(m[2]) + '-' + pad_(m[3]);
  m = s.match(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})$/);
  if (m) return m[3] + '-' + pad_(m[2]) + '-' + pad_(m[1]);
  return s;
}

function normTime_(v) {
  if (v instanceof Date) return pad_(v.getHours()) + ':' + pad_(v.getMinutes());
  const s = String(v || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2})(?:[:.](\d{2}))?$/);
  if (m && Number(m[1]) < 24 && Number(m[2] || 0) < 60) return pad_(m[1]) + ':' + (m[2] || '00');
  return s;
}

function addDays_(iso, n) {
  const p = iso.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.getUTCFullYear() + '-' + pad_(d.getUTCMonth() + 1) + '-' + pad_(d.getUTCDate());
}

function pad_(n) { return ('0' + Number(n)).slice(-2); }

function newId_(existing) {
  const used = {};
  existing.forEach(e => used[e.id] = true);
  const base = 'E' + Utilities.formatDate(new Date(), TZ, 'yyMMdd') + '-';
  let id;
  do { id = base + Math.random().toString(36).slice(2, 6).toUpperCase(); } while (used[id]);
  return id;
}

function summary_(e) {
  return [e.data+(e.dataSfarsit?' – '+e.dataSfarsit:''), e.start + (e.sfarsit ? '–' + e.sfarsit : ''), e.spatiu, e.tip, e.status, e.responsabil]
    .filter(Boolean).join(' · ');
}

/* ---------- Suprapuneri ---------- */

function toMin_(t) {
  const m = String(t || '').match(/^(\d{2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Ziua ca număr (zile de la 1970), ca să comparăm intervale peste mai multe zile. */
function dayNum_(d) {
  const p = String(d || '').split('-').map(Number);
  return p.length === 3 ? Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 864e5) : 0;
}
function daysBetween_(a, b) { return dayNum_(b) - dayNum_(a); }

/**
 * Intervalul ocupat, în minute absolute: de la montaj (sau start) până la demontaj
 * (sau sfârșit; implicit start + 2h). Montajul poate fi într-o zi anterioară,
 * iar demontajul poate trece de miezul nopții.
 */
function interval_(e,ignoreRental=false) {
  const base = dayNum_(e.data) * 1440;
  let st = toMin_(e.start); if (st === null) st = 0;
  let s = toMin_(e.montaj);
  let sBase = base;
  if (s === null) s = toMin_(e.acces) === null ? st : Math.min(st,toMin_(e.acces));
  else if (e.montajData) sBase = dayNum_(e.montajData) * 1440;
  else if (s > st) s = st; // montaj trecut după start în aceeași zi: îl tratăm ca start
  const last = e.dataSfarsit && e.dataSfarsit>e.data ? dayNum_(e.dataSfarsit)*1440 : base;
  if(last===base){let f=toMin_(e.demontaj)??toMin_(e.sfarsit)??st+120;if(f<=st)f+=1440;const r=toMin_(e.rentalStart),z=toMin_(e.rentalEnd);return !ignoreRental&&r!==null&&z!==null&&r!==z?[Math.min(sBase+s,base+r),Math.max(base+f,base+z+(z<r?1440:0))]:[sBase+s,base+f];}
  let showEnd=toMin_(e.sfarsit);
  if(showEnd===null)showEnd=st+120;
  if(last===base&&showEnd<=st)showEnd+=1440;
  let finish=last+showEnd;
  const teardown=toMin_(e.demontaj);
  if(teardown!==null){let d=last+teardown;while(d<finish)d+=1440;finish=d;}
  const rentalStart=toMin_(e.rentalStart),rentalEnd=toMin_(e.rentalEnd);
  // A contractual window never shortens actual occupancy; its end is on the final day.
  if(!ignoreRental&&rentalStart!==null&&rentalEnd!==null&&(last>base||rentalStart!==rentalEnd))return [Math.min(sBase+s,base+rentalStart),Math.max(finish,last+rentalEnd+(last===base&&rentalEnd<rentalStart?1440:0))];
  return [sBase+s,finish];
}

function spacesClash_(a, b) {
  if (!a || !b || a === SPATIU_EXTERN || b === SPATIU_EXTERN) return false;
  return a === b || a === SPATIU_TOT || b === SPATIU_TOT;
}

/** Ferestrele în care oamenii noștri sunt prinși la un eveniment: montaj (deschide) și demontaj (închide). */
function staffWindows_(e,templates,tasks) {
  const base = dayNum_(e.data) * 1440, st = toMin_(e.start);
  if (st === null) return [];
  const out = [];
  if(e.tip===CINEMA_TYPE){const who=cinemaOperator_(e,templates||readTemplates_(),tasks||readTable_(SHEET_TASKS,TASK_COLS,TASK_NUM));if(who&&who!==DE_TURA){const [s,f]=interval_(e);out.push({who,rol:'proiecție',s,f});}}
  if (e.deschide && e.deschide !== DE_TURA && toMin_(e.montaj) !== null) {
    const s0 = (e.montajData ? dayNum_(e.montajData) * 1440 : base) + toMin_(e.montaj);
    out.push({ who: e.deschide, rol: 'montaj', s: s0, f: base + st });
  }
  if (e.probaResponsabil && toMin_(e.proba) !== null) out.push({who:e.probaResponsabil,rol:'probă',s:base+toMin_(e.proba),f:base+Math.max(st,toMin_(e.proba)+1)});
  if (e.inchide && e.inchide !== DE_TURA && toMin_(e.demontaj) !== null) {
    const last=e.dataSfarsit&&e.dataSfarsit>e.data?dayNum_(e.dataSfarsit)*1440:base;
    let fin=toMin_(e.sfarsit);if(fin===null)fin=st+120;if(last===base&&fin<=st)fin+=1440;
    let d=toMin_(e.demontaj);while(d<fin)d+=1440;
    out.push({who:e.inchide,rol:'demontaj',s:last+fin,f:last+Math.max(d,fin+1)});
  }
  return out;
}

/** Ce apare implicit în programul public: tot, mai puțin închirierile, internele și blocajele. */
const TIPURI_PRIVATE_ = ['Închiriere sală', 'Închiriază un film', 'Intern', 'Rezervare terasă'];
function defaultVizibil_(tip) { tip = String(tip || ''); return TIPURI_PRIVATE_.indexOf(tip) >= 0 || /^Blocaj/i.test(tip) ? 'Privat' : 'Public'; }

let PAUZA_ = null;
function pauza_() { if (PAUZA_ === null) { try { PAUZA_ = readLists_().pauza; } catch (e) { PAUZA_ = 0; } } return PAUZA_; }

function findConflicts_(ev, all, excludeIds) {
  const today=Utilities.formatDate(new Date(),TZ,'yyyy-MM-dd');
  all=all.filter(o=>!bookingOptionExpired_(o,today));
  if (ev.status === STATUS_ANULAT || ev.arhivat==='DA' || bookingOptionExpired_(ev,today)) return [];
  const sharedWindow=o=>ev.data===o.data&&ev.spatiu===o.spatiu&&((ev.sharedContractId&&ev.sharedContractId===(o.sharedContractId||o.id))||(o.sharedContractId&&o.sharedContractId===ev.id));
  const pair=o=>[interval_(ev,sharedWindow(o)),interval_(o,sharedWindow(o))];
  const B = pauza_();
  const buffer=o=>ev.tip===CINEMA_TYPE&&o.tip===CINEMA_TYPE&&ev.spatiu==='Sala mare'&&o.spatiu==='Sala mare'?Math.min(B,15):B;
  const hasCinema=ev.tip===CINEMA_TYPE||all.some(o=>o.tip===CINEMA_TYPE&&o.arhivat!=='DA'&&o.status!==STATUS_ANULAT);
  const templates=hasCinema?readTemplates_():[], tasks=hasCinema?readTable_(SHEET_TASKS,TASK_COLS,TASK_NUM):[];
  const mine = staffWindows_(ev,templates,tasks);
  const people = mine.length ? all.filter(o =>
    excludeIds.indexOf(o.id) < 0 && o.arhivat !== 'DA' && o.status !== STATUS_ANULAT
  ).map(o => {
    const hit = [];
    staffWindows_(o,templates,tasks).forEach(w => mine.forEach(m => { if (w.who === m.who && w.s < m.f && m.s < w.f) hit.push(m.who + ' e la ' + m.rol + ' aici și la ' + w.rol + ' acolo'); }));
    return hit.length ? { id: o.id, titlu: o.titlu, data: o.data, dataSfarsit:o.dataSfarsit, start: o.start, sfarsit: o.sfarsit, spatiu: o.spatiu, status: o.status, responsabil: o.responsabil, optiunePana: o.optiunePana, motiv: hit.join('; ') } : null;
  }).filter(Boolean) : [];
  return all.filter(o =>
    excludeIds.indexOf(o.id) < 0 &&
    o.arhivat !== 'DA' &&
    o.status !== STATUS_ANULAT &&
    spacesClash_(o.spatiu, ev.spatiu) &&
    (() => { const [[s,f],[os,of]]=pair(o), b=buffer(o); return os < f + b && s < of + b; })()
  ).map(o => {
    const [[s,f],[os,of]]=pair(o);
    const r = {
      id: o.id, titlu: o.titlu, data: o.data, dataSfarsit:o.dataSfarsit, start: o.start, sfarsit: o.sfarsit,
      spatiu: o.spatiu, status: o.status, responsabil: o.responsabil, optiunePana: o.optiunePana
    };
    if (!(os < f && s < of)) r.pauza = 'Între ele rămân mai puțin de ' + buffer(o) + ' minute pentru curățenie și pregătire';
    return r;
  }).concat(people);
}

/* ---------- Repetare ---------- */

/** mode: '' | 'saptamanal' | 'doua' | 'lunar_zi' | 'lunar_pozitie'; count = numărul total de apariții */
function repeatDates_(first, repeat) {
  const mode = repeat && repeat.mode;
  const count = Math.min(Math.max(Number(repeat && repeat.count) || 1, 1), 52);
  if (!mode || count === 1) return [first];
  const p = first.split('-').map(Number);
  const d0 = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  const out = [];
  const fmt = d => d.getUTCFullYear() + '-' + pad_(d.getUTCMonth() + 1) + '-' + pad_(d.getUTCDate());

  if (mode === 'saptamanal' || mode === 'doua') {
    const step = mode === 'saptamanal' ? 7 : 14;
    for (let i = 0; i < count; i++) out.push(fmt(new Date(d0.getTime() + i * step * 86400000)));
    return out;
  }
  if (mode === 'lunar_zi') {
    for (let i = 0; out.length < count && i < count * 2; i++) {
      const d = new Date(Date.UTC(p[0], p[1] - 1 + i, p[2]));
      if (d.getUTCDate() === p[2]) out.push(fmt(d)); // sare peste lunile fără ziua respectivă
    }
    return out;
  }
  if (mode === 'lunar_pozitie') {
    const wd = d0.getUTCDay();
    const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const isLast = p[2] + 7 > daysInMonth(p[0], p[1] - 1);
    const nth = Math.ceil(p[2] / 7);
    for (let i = 0; i < count; i++) {
      const y = new Date(Date.UTC(p[0], p[1] - 1 + i, 1));
      const yy = y.getUTCFullYear(), mm = y.getUTCMonth();
      let day;
      if (isLast) {
        const lastD = daysInMonth(yy, mm);
        const lastWd = new Date(Date.UTC(yy, mm, lastD)).getUTCDay();
        day = lastD - ((lastWd - wd + 7) % 7);
      } else {
        const firstWd = new Date(Date.UTC(yy, mm, 1)).getUTCDay();
        day = 1 + ((wd - firstWd + 7) % 7) + (nth - 1) * 7;
      }
      out.push(fmt(new Date(Date.UTC(yy, mm, day))));
    }
    return out;
  }
  return [first];
}


/* ---------- Zilnic: anulare opțiuni expirate + rezumat pe email ---------- */

/** Rulează o singură dată din editor: pornește rularea zilnică (în jur de 7:30). */
function setupTriggers() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dailyRun').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyRun').timeBased().atHour(7).nearMinute(30).everyDays(1).inTimezone(TZ).create();
  return 'Rularea zilnică e pornită.';
}

/**
 * Pentru test: trimite rezumatul de azi al unei persoane (implicit Ioana) la adresa lui Mihai din Echipa,
 * fără să anuleze nimic și fără să scrie altcuiva.
 */
function testDigest(nume) {
  const team = team_();
  const mihai = team.find(p => p.name === 'Mihai');
  if (!mihai) return 'Mihai nu are adresă în Echipa.';
  return dailyRun({ onlyTo: nume || 'Ioana', previewTo: mihai.email, dryCancel: true });
}

function dailyRun(o) {
  o = (o && o.onlyTo !== undefined) ? o : {};
  USER_ = { email: 'automat', name: 'Calendar (automat)' };
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (!o.dryCancel) {expireHolds_(); const lock=LockService.getScriptLock();lock.waitLock(20000);try{const events=readAll_(false);syncUploadedContractTasks_(events);if(documentSchemaReady_())syncDocumentArrears_(events);}finally{lock.releaseLock();}}
  let backupError='';
  if (!o.dryCancel && PropertiesService.getScriptProperties().getProperty('OPERATIONS_ENABLE_BACKUP') === 'yes') {
    try { backup_(today); } catch(e) { backupError=String(e); console.error('Backup eșuat: '+backupError); }
  }
  const enabled=PropertiesService.getScriptProperties().getProperty('OPERATIONS_ENABLE_NOTIFICATIONS') === 'yes';
  const result=enabled?sendDigests_(today, [], o.onlyTo || '', o.previewTo || ''):{sent:0,disabled:true};
  if(backupError) throw Error('Backup eșuat; notificările au fost procesate separat: '+backupError);
  return result;
}

/** Termenul unei opțiuni noi: cel puțin ZILE_OPTIUNE zile de azi, dar nu după ziua evenimentului. */
function holdStamp_(value) { return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(String(value||'')) && Number.isFinite(Date.parse(value)); }
function holdExpired_(e, now=Date.now()) { return e.status===STATUS_OPTIUNE && holdStamp_(e.optiunePana) && Date.parse(e.optiunePana)<=now; }
// Legacy date-only options expire after their final local calendar day; they remain visible for follow-up.
function bookingOptionExpired_(e,today=Utilities.formatDate(new Date(),TZ,'yyyy-MM-dd')) { return holdExpired_(e) || e.status===STATUS_OPTIUNE && !!e.optiunePana && !holdStamp_(e.optiunePana) && validDate_(e.optiunePana) && e.optiunePana<today; }
function holdEnd_(start) { const m=(toMin_(start)+120)%1440;return pad_(Math.floor(m/60))+':'+pad_(m%60); }
function holdDeadline_(date,start,hours,now=Date.now()) {
  if (![24,48,72].includes(hours)||!validDate_(date)||!validTime_(start)) return '';
  const when=Utilities.parseDate(date+' '+start,TZ,'yyyy-MM-dd HH:mm').getTime();
  if(when<=now)return '';
  return new Date(Math.min(now+hours*3600000,when)).toISOString();
}
// Persist expiry without changing existing date-only options. Reads also enforce it immediately.
function expireHolds_() {
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try { const all=readAll_(false,true),sh=ss_().getSheetByName(SHEET_EV);
    all.filter(e=>e.arhivat!=='DA'&&holdExpired_(e)).forEach(cur=>{
      const merged={...cur,status:STATUS_ANULAT,modificatDe:'Calendar (automat)',modificatLa:stamp_()};
      writeRow_(sh,cur._row,merged);log_('Calendar (automat)','HOLD expirat',cur.id,cur.titlu,cur.optiunePana);
      cancelExistingTasks_(merged);cancelResourceBookings_(merged.id);
    });
  } finally {lock.releaseLock();}
}
function optMin_(dorit, data) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  let min = addDays_(today, ZILE_OPTIUNE);
  if (data && data < min) min = data;
  const result = dorit && dorit > min ? dorit : min; return data && result > data ? data : result;
}

/** NU se mai folosește: opțiunile expirate nu se anulează singure, apar în rezumat până le rezolvă cineva. */
function cancelExpiredOptions_(today) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const all = readAll_(false);
    const sh = ss_().getSheetByName(SHEET_EV);
    const limit = addDays_(today, -2);
    const out = [];
    all.filter(e => e.arhivat !== 'DA' && e.status === STATUS_OPTIUNE && e.optiunePana && !holdStamp_(e.optiunePana) && e.optiunePana < limit)
      .forEach(cur => {
        const note = (cur.note ? cur.note + '\n' : '') + 'Opțiune expirată pe ' + fmtZi_(cur.optiunePana) + ', anulată automat pe ' + fmtZi_(today) + '.';
        const merged = Object.assign({}, cur, { status: STATUS_ANULAT, optiunePana: '', note: note, modificatDe: USER_.name, modificatLa: stamp_() });
        writeRow_(sh, cur._row, merged);
        log_(USER_.name, 'Anulat automat', cur.id, cur.titlu, 'Opțiune expirată pe ' + cur.optiunePana);
        syncTasks_([{ ev: merged, prev: cur }]);
        out.push(merged);
      });
    return out;
  } finally {
    lock.releaseLock();
  }
}

function team_() {
  const sh = ss_().getSheetByName(SHEET_TEAM);
  return sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), Math.min(sh.getMaxColumns(), 5)).getDisplayValues()
    .filter(r => String(r[0]).trim() && /@/.test(r[1]) && String(r[2]).trim().toLowerCase() === 'activ')
    .map(r => ({ name: String(r[0]).trim(), email: String(r[1]).trim(), role: String(r[4]||'') }));
}

const ZILE_SC_ = ['dum', 'lun', 'mar', 'mie', 'joi', 'vin', 'sâm'];
const LUNI_SC_ = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'noi', 'dec'];
function fmtZi_(d) {
  const p = String(d || '').split('-').map(Number);
  if (p.length !== 3) return String(d || '');
  const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return ZILE_SC_[dt.getUTCDay()] + ' ' + p[2] + ' ' + LUNI_SC_[p[1] - 1];
}
function h_(s) { return String(s == null ? '' : s).replace(/^'/, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// Past preparation is history, not an active obligation. Keep close-out and genuine payment follow-up.
function historicalTaskFinancial_(t){
 const code=String(t.sablon||''),title=String(t.sarcina||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 return code==='S17'||code.startsWith('DOC_RESTANT:')||/factura finala|urmare.*incasar|incasar.*termen|rest de incasat|decont final/.test(title);
}
function operationalTaskInScope_(t,events,today){
 if(!t.eventId&&!t.productionId)return true;
 const linked=events.filter(e=>e.id===t.eventId||t.productionId&&e.productionId===t.productionId).filter(e=>e.status!=='Anulat'&&e.arhivat!=='DA');
 if(!linked.length)return false;
 const end=e=>e.dataSfarsit||e.data||'';
 if(linked.some(e=>!end(e)||end(e)>=today))return true;
 if(historicalTaskFinancial_(t)||t.modul==='dupa'||['S23','S24','S25','CIN05'].includes(t.sablon))return true;
 // Preserve explicit, unscheduled or post-event manual follow-up; old automatic preparation isn't actionable.
 return !t.sablon&&(!t.termen||linked.some(e=>t.termen>end(e)));
}

function sendDigests_(today, cancelled, onlyName, previewTo) {
  const all = readAll_(false);
    const events = all.filter(e => e.arhivat !== 'DA');
  const byId = {}; events.forEach(e => byId[e.id] = e);
  const allTasks = readTable_(SHEET_TASKS, TASK_COLS, TASK_NUM), templates = readTemplates_();
  const scopedTasks = allTasks.filter(t => taskOpen_(t) && operationalTaskInScope_(t,events,today));
  const pastFinance = scopedTasks.filter(t => historicalTaskFinancial_(t) && byId[t.eventId] && (byId[t.eventId].dataSfarsit||byId[t.eventId].data)<today);
  const tasks = scopedTasks.filter(t => !pastFinance.includes(t));
  const tomorrow = addDays_(today, 1);
  const live = events.filter(e => e.status !== STATUS_ANULAT);
  const barDigestRows=barDigestRows_();
  let sent = 0;
  team_().forEach(p => {
    if (onlyName && p.name !== onlyName) return;
    const mine = tasks.filter(t => t.responsabil === p.name && t.termen && t.termen <= tomorrow)
      .sort((a, b) => a.termen.localeCompare(b.termen));
    const escalated = p.role==='Manager'?tasks.filter(t=>t.responsabil!==p.name&&t.termen&&t.termen<today&&(t.critica==='DA'||templates.some(x=>x.cod===t.sablon&&x.critica))):[];
    const late = mine.filter(t => t.termen < today), now = mine.filter(t => t.termen >= today);
    const financeFollowup=pastFinance.filter(t=>(t.responsabil===p.name||p.role==='Manager')&&t.termen&&t.termen<=tomorrow);
    const roles = e => [e.responsabil === p.name && 'responsabil', e.deschide === p.name && 'montaj', e.inchide === p.name && 'demontaj'].filter(Boolean);
    const myEv = live.filter(e => (e.data === today || e.data === tomorrow || e.montajData === today || e.montajData === tomorrow) && roles(e).length)
      .sort((a, b) => (a.data + a.start).localeCompare(b.data + b.start));
    const opts = live.filter(e => e.status === STATUS_OPTIUNE && (e.dataSfarsit||e.data)>=today && (e.responsabil ? e.responsabil === p.name : p.name === 'Mihai') && e.optiunePana && e.optiunePana.slice(0,10) <= addDays_(today, ZILE_AVERTIZARE))
      .sort((a, b) => a.optiunePana.localeCompare(b.optiunePana));
    const expTxt = e => holdStamp_(e.optiunePana) ? 'HOLD până la '+Utilities.formatDate(new Date(e.optiunePana),TZ,'dd.MM.yyyy HH:mm') : e.optiunePana < today ? `<b style="color:#CB2125">expirată de ${daysBetween_(e.optiunePana, today)} ${daysBetween_(e.optiunePana, today) === 1 ? 'zi' : 'zile'}</b> (era până ${fmtZi_(e.optiunePana)})`
      : e.optiunePana === today ? '<b style="color:#CB2125">expiră azi</b>' : 'expiră ' + fmtZi_(e.optiunePana);
    const barLines=barDigestLines_(barDigestRows,all,p,today,tomorrow);
    const lipsa = []; // omul de la montaj/demontaj nu mai lipsește: dacă nu e ales, e cel de tură
    const anulate = cancelled.filter(e => e.responsabil === p.name);
    const nepreg = live.filter(e => (e.responsabil === p.name || p.role==='Manager') && (e.dataSfarsit||e.data) >= today && e.data <= addDays_(today, 3))
      .map(e => ({ e: e, r: readiness_(e, allTasks, templates) })).filter(x => x.r.total && x.r.gata < x.r.total);
    if (!escalated.length && !late.length && !now.length && !myEv.length && !opts.length && !lipsa.length && !anulate.length && !nepreg.length && !barLines.length && !financeFollowup.length) return;

    const evLine = e => `<a href="${APP_URL}#e=${encodeURIComponent(e.id)}" style="color:#24382E"><b>${h_(e.titlu)}</b></a> · ${fmtZi_(e.data)}, ${h_(e.start)}${e.sfarsit ? '–' + h_(e.sfarsit) : ''} · ${h_(e.spatiu)}`;
    const taskLine = t => `${h_(t.sarcina)}<br><span style="color:#6B706C">${byId[t.eventId] ? evLine(byId[t.eventId]) : ''} · termen ${fmtZi_(t.termen)}</span>`;
    const sec = (title, items, color) => items.length ? `<h3 style="font:600 16px Georgia,serif;color:${color || '#24382E'};margin:22px 0 8px">${title}</h3><ul style="padding-left:18px;margin:0">${items.map(x => `<li style="margin:0 0 8px">${x}</li>`).join('')}</ul>` : '';
    let html = `<div style="font:14px/1.5 Arial,sans-serif;color:#1E2420;max-width:560px">`;
    html += `<p style="margin:0 0 4px">Bună dimineața, ${h_(p.name)}.</p><p style="margin:0;color:#6B706C">Ce ai de urmărit azi, ${fmtZi_(today)}, în calendarul Republica | 1963.</p>`;
    html += sec('Nu sunt gata pentru public', nepreg.map(x => evLine(x.e) + `<br><span style="color:#6B706C">gata ${x.r.gata} din ${x.r.total}; lipsește: ${x.r.lipsa.map(h_).join('; ')}</span>`), '#CB2125');
    html += sec('Escaladări echipă', escalated.slice(0,20).map(t=>taskLine(t)+' · '+h_(t.responsabil||'Neatribuit')), '#CB2125');
    html += sec('Întârziate' + (late.length > 15 ? ' (primele 15 din ' + late.length + ')' : ''), late.slice(0, 15).map(taskLine), '#CB2125');
    html += sec('De făcut azi și mâine', now.map(taskLine));
    html += sec('Financiar · după eveniment',financeFollowup.map(t=>taskLine(t)+' · '+h_(t.responsabil||'Neatribuit')),'#B24732');
    html += sec('Alocări bar · azi și mâine',barLines);
    html += sec('Evenimentele tale, azi și mâine', myEv.map(e => {
      const r = roles(e), extra = [];
      if (r.indexOf('montaj') >= 0 && e.montaj) extra.push('montaj de la ' + (e.montajData ? fmtZi_(e.montajData) + ' ' : '') + h_(e.montaj));
      if (r.indexOf('demontaj') >= 0 && e.demontaj) extra.push('demontaj până la ' + h_(e.demontaj));
      if (e.proba) extra.push('probă de sunet ' + h_(e.proba));
      if (e.acces) extra.push('acces public ' + h_(e.acces));
      return evLine(e) + `<br><span style="color:#6B706C">Tu: ${r.join(', ')}${extra.length ? ' · ' + extra.join(' · ') : ''}</span>`;
    }));
    html += sec('Rezervări de confirmat cu clientul', opts.map(e => evLine(e) + `<br><span style="color:#6B706C">${expTxt(e)}${e.client ? ' · ' + h_(e.client) : ''}${e.contact ? ', ' + h_(e.contact) : ''}. Sună pentru confirmare, apoi treci evenimentul pe Confirmat, prelungește opțiunea sau anulează. Rezervarea rămâne în calendar până decizi.</span>`), '#B24732');
    html += sec('Lipsește omul de la montaj sau demontaj', lipsa.map(e => evLine(e) + `<br><span style="color:#6B706C">${!e.deschide ? 'montaj: nimeni ales' : ''}${!e.deschide && !e.inchide ? ' · ' : ''}${!e.inchide ? 'demontaj: nimeni ales' : ''}</span>`), '#B24732');
    html += sec('Anulate automat azi-noapte', anulate.map(e => evLine(e) + `<br><span style="color:#6B706C">opțiunea a expirat și n-a fost confirmată</span>`), '#6B706C');
    html += `<p style="margin:26px 0 0"><a href="${APP_URL}" style="background:#24382E;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;display:inline-block">Deschide calendarul</a></p></div>`;
    const parts = [financeFollowup.length && financeFollowup.length+' urmăriri financiare', escalated.length && escalated.length + ' escaladări', nepreg.length && nepreg.length + ' nepregătite', late.length && late.length + ' întârziate', now.length && now.length + ' de făcut', myEv.length && (myEv.length === 1 ? '1 eveniment' : myEv.length + ' evenimente'),
      opts.length && (opts.length === 1 ? '1 rezervare de confirmat' : opts.length + ' rezervări de confirmat'), anulate.length && anulate.length + ' anulate automat', lipsa.length && 'lipsesc oameni la montaj'].filter(Boolean);
    MailApp.sendEmail({ to: previewTo || p.email, subject: (previewTo ? '[Test, rezumatul lui ' + p.name + '] ' : '') + 'Calendar Republica: ' + (parts.join(', ') || 'rezumatul zilei'), htmlBody: html, name: 'Calendar Republica | 1963' });
    sent++;
  });
  return { sent: sent, cancelled: cancelled.length };
}


/* ---------- Notificări imediate la schimbări importante ---------- */

const CRITICE_ = ['data', 'spatiu', 'start', 'sfarsit', 'montajData', 'montaj', 'proba', 'acces', 'demontaj', 'deschide', 'inchide', 'responsabil', 'status'];

/** Trimite imediat email oamenilor implicați când se schimbă ceva important la un eveniment. */
function notifyChange_(cur, nou) {
  if (PropertiesService.getScriptProperties().getProperty('OPERATIONS_ENABLE_NOTIFICATIONS') !== 'yes') return;
  try {
    const arhivat = nou.arhivat === 'DA' && cur.arhivat !== 'DA';
    const diffs = CRITICE_.filter(k => String(cur[k] || '') !== String(nou[k] || ''));
    if (!arhivat && !diffs.length) return;
    if (!arhivat && diffs.length === 1 && diffs[0] === 'status' && nou.status !== STATUS_ANULAT && cur.status !== STATUS_ANULAT) return; // Opțiune → Confirmat nu e o alarmă
    const names = {};
    [cur, nou].forEach(e => ['responsabil', 'deschide', 'inchide'].forEach(k => { if (e[k]) names[e[k]] = 1; }));
    readTable_(SHEET_TASKS, TASK_COLS, TASK_NUM).filter(t => t.eventId === nou.id && taskOpen_(t) && t.responsabil).forEach(t => names[t.responsabil] = 1);
    const me = USER_ ? USER_.name : '';
    delete names[me];
    const team = team_().filter(p => names[p.name]);
    if (!team.length) return;
    const val = (e, k) => {
      const v = String(e[k] || '').replace(/^'/, '');
      if (!v) return '—';
      return (k === 'data' || k === 'montajData') ? fmtZi_(v) : v;
    };
    const rows = arhivat ? ['<li><b>Evenimentul a fost scos din calendar (arhivat).</b></li>']
      : diffs.map(k => `<li>${h_(LABELS[k])}: <s style="color:#9C9286">${h_(val(cur, k))}</s> → <b>${h_(val(nou, k))}</b></li>`);
    const anulat = arhivat || (nou.status === STATUS_ANULAT && cur.status !== STATUS_ANULAT);
    const titlu = String(nou.titlu || '').replace(/^'/, '');
    const subj = (anulat ? 'Anulat: ' : 'Modificare: ') + titlu + ' · ' + fmtZi_(nou.data);
    const html = `<div style="font:14px/1.5 Arial,sans-serif;color:#1E2420;max-width:560px">
      <p style="margin:0 0 6px">${h_(me || 'Cineva')} a modificat un eveniment la care ești implicat:</p>
      <h3 style="font:600 17px Georgia,serif;color:${anulat ? '#CB2125' : '#24382E'};margin:10px 0 4px">${h_(titlu)}</h3>
      <p style="margin:0;color:#6B706C">${fmtZi_(nou.data)}, ${h_(nou.start)}${nou.sfarsit ? '–' + h_(nou.sfarsit) : ''} · ${h_(nou.spatiu)}</p>
      <ul style="padding-left:18px">${rows.join('')}</ul>
      <p style="margin:20px 0 0"><a href="${APP_URL}${arhivat ? '' : '#e=' + encodeURIComponent(nou.id)}" style="background:#24382E;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;display:inline-block">${arhivat ? 'Deschide calendarul' : 'Deschide fișa evenimentului'}</a></p></div>`;
    team.forEach(p => MailApp.sendEmail({ to: p.email, subject: subj, htmlBody: html, name: 'Calendar Republica | 1963' }));
    log_(me, 'Notificare trimisă', nou.id, titlu, team.map(p => p.name).join(', ') + ': ' + (arhivat ? 'arhivat' : diffs.map(k => LABELS[k]).join(', ')));
  } catch (err) {
    try { log_(USER_ ? USER_.name : '', 'Eroare notificare', nou.id, nou.titlu, String(err && err.message || err)); } catch (_) {}
  }
}

/* ---------- Backup zilnic ---------- */

/** O copie a Sheet-ului în fiecare zi, în folderul „Backup calendar” de lângă el. Nu șterge nimic. */
function backup_(today) {
  try {
    const file = DriveApp.getFileById(operationsProperty_('OPERATIONS_SHEET_ID'));
    const parent = file.getParents().hasNext() ? file.getParents().next() : DriveApp.getRootFolder();
    const it = parent.getFoldersByName('Backup calendar');
    const folder = it.hasNext() ? it.next() : parent.createFolder('Backup calendar');
    const name = 'Calendar backup ' + today;
    if (folder.getFilesByName(name).hasNext()) return;
    file.makeCopy(name, folder);
  } catch (err) {
    try { log_('Calendar (automat)', 'Eroare backup', '', '', String(err && err.message || err)); } catch (_) {}
    throw err;
  }
}

/** Gata pentru public: sarcinile critice ale evenimentului (marcate „DA” în Șabloane, coloana F). */
function readiness_(ev, tasks, templates) {
  const crit = {}; templates.filter(t => t.critica).forEach(t => crit[t.cod] = 1);
  const ts = requiredTasks_(ev,tasks,templates);
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const open = ts.filter(t => t.stare !== T_DONE && t.stare !== 'Nu se aplică');
  return { total: ts.length, gata: ts.length - open.length, lipsa: open.map(t => t.sarcina + (t.termen && t.termen < today ? ' (întârziată)' : '')),
    intarziate: open.filter(t => t.termen && t.termen < today).length };
}
