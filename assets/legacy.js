
const RO_ZILE = ['Duminică','Luni','Marți','Miercuri','Joi','Vineri','Sâmbătă'];
const RO_ZILE_SC = ['L','Ma','Mi','J','V','S','D'];
const RO_LUNI = ['ianuarie','februarie','martie','aprilie','mai','iunie','iulie','august','septembrie','octombrie','noiembrie','decembrie'];
const S = {
  data: null, view: 'acasa', month: null, selDay: null, week: null,
  hiddenSpaces: new Set(), resp: '', showCancelled: false, showPast: false, q: ''
};

/* ---------- utilitare ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => ('0' + n).slice(-2);
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseIso = s => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
const shown = v => String(v == null ? '' : v).replace(/^'/, '');
function longDate(s) { const d = parseIso(s); return RO_ZILE[d.getDay()] + ', ' + d.getDate() + ' ' + RO_LUNI[d.getMonth()] + ' ' + d.getFullYear(); }
function shortDate(s) { const d = parseIso(s); return RO_ZILE[d.getDay()].slice(0,3) + ' ' + d.getDate() + ' ' + RO_LUNI[d.getMonth()].slice(0,3); }
function optState(e) {
  if (e.status !== 'Opțiune' || !e.optiunePana) return null;
  const t = S.data.now;
  if (isHold(e)) return holdExpired(e)?'expired':Date.parse(e.optiunePana)-Date.now()<=86400000?'today':'ok';
  if (e.optiunePana < t) return 'expired';
  if (e.optiunePana === t) return 'today';
  return 'ok';
}
function statusBadge(e) {
  if(isHold(e))return '<span class="badge '+(e.status==='Anulat'||holdExpired(e)?'b-exp':'b-Opțiune')+'">'+esc(e.status==='Anulat'?(Date.parse(e.optiunePana)<=Date.now()?'HOLD expirat':'HOLD anulat'):holdExpired(e)?'HOLD expirat':'HOLD până '+holdLabel(e))+'</span>';
  const st = optState(e);
  if (st === 'expired') return '<span class="badge b-exp">Opțiune expirată</span>';
  if (st === 'today') return '<span class="badge b-exp">Opțiune · expiră azi</span>';
  if (st === 'ok') return '<span class="badge b-Opțiune">Opțiune până ' + esc(shortDate(e.optiunePana)) + '</span>';
  return '<span class="badge b-' + esc(e.status) + '">' + esc(e.status || '—') + '</span>';
}
function addDaysIso(iso, n) { const d = parseIso(iso); d.setDate(d.getDate() + n); return iso && iso.length ? (d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())) : ''; }
function timeRange(e) { return e._dayRange || (e.dataSfarsit&&e.dataSfarsit>e.data ? (shortDay(e.data)+' '+e.start+' – '+shortDay(e.dataSfarsit)+' '+e.sfarsit) : (e.start || '') + (e.sfarsit ? '–' + e.sfarsit : '')); }
function colorOf(sp) { const f = S.data.lists.spatii.find(x => x.name === sp); return f ? f.color : '#4A4A4A'; }
function nameOf(email) { return String(email || '').split('@')[0]; }
function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', ms || 2600); }
function loading(on) { $('loading').classList.toggle('show', !!on); }
/* ============ CONFIGURARE ============ */
const CONFIG = window.OPERATIONS_CONFIG;

/* ---------- autentificare Google (același mecanism ca la aplicația fraților) ---------- */
const AUTH_KEY = 'rcal.v2.auth', HINT_KEY = 'rcal.hint', STATE_KEY = 'rcal.state', NONCE_KEY = 'rcal.nonce';
const store = {
  get(k) { try { return (k===AUTH_KEY?sessionStorage:localStorage).getItem(k); } catch (_) { return null; } },
  set(k, v) { try { (k===AUTH_KEY?sessionStorage:localStorage).setItem(k, v); } catch (_) {} },
  del(k) { try { (k===AUTH_KEY?sessionStorage:localStorage).removeItem(k); } catch (_) {} }
};
function jwtPayload(t) { try { const b = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(decodeURIComponent(escape(atob(b + '==='.slice((b.length + 3) % 4))))); } catch (_) { return null; } }
function savedToken() { try { const a = JSON.parse(store.get(AUTH_KEY) || 'null'); if (a && a.exp > Date.now() + 60000) return a.token; } catch (_) {} return null; }
function redirectUri() { return location.origin + location.pathname.replace(/index\.html$/, ''); }
function startLogin(silent) {
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join(''); const state = random(), nonce = random();
  try { sessionStorage.setItem(STATE_KEY, state); sessionStorage.setItem(NONCE_KEY, nonce); } catch (_) {}
  const p = new URLSearchParams({ client_id: CONFIG.CLIENT_ID, redirect_uri: redirectUri(), response_type: 'id_token', scope: 'openid email', state, nonce });
  const hint = store.get(HINT_KEY);
  if (silent && hint) { p.set('prompt', 'none'); p.set('login_hint', hint); } else p.set('prompt', 'select_account');
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + p.toString();
}
function consumeRedirect() {
  if (!location.hash || location.hash.length < 2) return null;
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get('id_token') && !h.get('error')) return null;
  history.replaceState(null, '', location.pathname + location.search);
  let st = null, nonce = null; try { st = sessionStorage.getItem(STATE_KEY); nonce = sessionStorage.getItem(NONCE_KEY); } catch (_) {}
  if (h.get('error')) return { error: h.get('error') };
  if (!st || h.get('state') !== st) return { error: 'state_mismatch' };
  const token = h.get('id_token'), pl = jwtPayload(token) || {};
  if (!nonce || pl.nonce !== nonce) return { error: 'nonce_mismatch' };
  store.set(AUTH_KEY, JSON.stringify({ token, exp: pl.exp ? pl.exp * 1000 : Date.now() + 3600e3 }));
  if (pl.email) store.set(HINT_KEY, pl.email);
  return { token };
}
function logout() { [AUTH_KEY, HINT_KEY].forEach(k => store.del(k)); location.reload(); }
function loginScreen(msg) {
  loading(false);
  $('loginErr').style.display = msg ? 'block' : 'none';
  $('loginErr').textContent = msg || '';
  $('login').classList.add('show');
  showGoogleButton();
}
$('loginBtn').onclick = () => startLogin(false);
/* Butonul oficial Google (Google Identity Services). Dacă scriptul Google nu se încarcă, rămâne butonul nostru, cu redirecționare. */
let gisReady = false;
function showGoogleButton() {
  if (!(window.google && google.accounts && google.accounts.id)) { $('loginBtn').style.display = ''; return; }
  if (!gisReady) {
    google.accounts.id.initialize({
      client_id: CONFIG.CLIENT_ID, auto_select: true, use_fedcm_for_prompt: true,
      login_hint: store.get(HINT_KEY) || undefined,
      callback: r => {
        const pl = jwtPayload(r.credential) || {};
        store.set(AUTH_KEY, JSON.stringify({ token: r.credential, exp: pl.exp ? pl.exp * 1000 : Date.now() + 3600e3 }));
        if (pl.email) store.set(HINT_KEY, pl.email);
        location.reload();
      }
    });
    gisReady = true;
  }
  $('gbtn').innerHTML = '';
  google.accounts.id.renderButton($('gbtn'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ro', width: 260 });
  $('loginBtn').style.display = 'none';
}
window.onGisLoad = () => { if ($('login').classList.contains('show')) showGoogleButton(); };

let TOKEN = null;
async function api(action, extra) {
  if (CONFIG.demo) return demoApi(action,extra||{});
  const pl = jwtPayload(TOKEN) || {};
  if (!TOKEN || (pl.exp && pl.exp * 1000 < Date.now() + 30000)) { store.del(AUTH_KEY); startLogin(true); throw new Error('expired'); }
  const r = await fetch(CONFIG.SERVICE_URL, { method: 'POST', body: JSON.stringify(Object.assign({ token: TOKEN, action, nbFlow:2 }, extra || {})) });
  const j = await r.json();
  if (j && j.error === 'unauthorized') { store.del(AUTH_KEY); startLogin(true); throw new Error('expired'); }
  if (j && j.error === 'not_member') { loginScreen('Contul Google' + (j.email ? ' ' + j.email : '') + ' nu este autorizat. Alege un cont autorizat sau contactează administratorul platformei.'); store.del(AUTH_KEY); throw new Error('not_member'); }
  if (j && j.error && !j.needsConfirm && !j.staleEdit && j.error !== 'server' && typeof j.error === 'string' && j.error.length < 40 && !/ /.test(j.error)) throw new Error(j.error);
  if (j && j.error === 'server') throw new Error(j.message || 'eroare de server');
  return j;
}
const ACTIONS = {
  getData: () => api('bootstrap'),
  saveEvent: (ev, opts) => api('save', { event: ev, opts: opts }),
  archiveEvent: (id, expectedModified) => api('archive', { id: id, expectedModified: expectedModified }),
  taskUpdate: (id, patch) => api('task', { id: id, patch: patch }),
  taskAdd: (task) => api('task_add', { task: task }),
  riderSave: (row) => api('rider_save', { row: row })
};
function call(fn, args, ok) {
  loading(true);
  ACTIONS[fn].apply(null, args || [])
    .then(r => { loading(false); ok(r); })
    .catch(err => { loading(false); if (err && (err.message === 'expired' || err.message === 'not_member')) return; toast('Eroare: ' + (err && err.message ? err.message : err) + '. Verifică semnalul și încearcă din nou.', 5000); if(fn==='getData'&&!S.data){$('view').innerHTML='<div class="empty">Datele necesită conexiune. <button id="retryLoad" class="btn sec">Reîncearcă</button></div>';$('retryLoad').onclick=()=>load(false);} });
}

/* ---------- încărcare ---------- */
function load(silent) {
  if (silent) {
    ACTIONS.getData().then(r => { if(r.error||r.version!==2)throw new Error(r.error||'Backend V2 incompatibil'); S.data = r; document.body.classList.toggle('ro', !!(r.user && r.user.readonly)); render(); }).catch(() => {});
  } else {
    call('getData', [], r => { if(r.error||r.version!==2){loginScreen(r.error||'Backend V2 incompatibil');return;} S.data = r; document.body.classList.toggle('ro', !!(r.user && r.user.readonly)); if (!S.month) { const t = parseIso(r.now); S.month = new Date(t.getFullYear(), t.getMonth(), 1); } render(); openPending(); });
  }
}

/* ---------- filtre ---------- */
function filtered() {
  const q = S.q.trim().toLowerCase();
  const evs = S.data.events.concat(S.data.events.filter(e => e.montajData && e.montaj && e.montajData < e.data && e.status !== 'Anulat')
    .map(e => Object.assign({}, e, { _montaj: e.data, data: e.montajData, start: e.montaj, sfarsit: '', titlu: 'Montaj: ' + shown(e.titlu) })));
  return evs.filter(e =>
    !S.hiddenSpaces.has(e.spatiu) &&
    (!S.resp || e.responsabil === S.resp) &&
    (S.showCancelled || e.status !== 'Anulat') &&
    (!q || [e.titlu, e.client, e.contact, e.adusDe, e.note, e.tip, e.spatiu, e.responsabil].join(' ').toLowerCase().includes(q))
  ).sort((a, b) => (a.data + (a.start || '')).localeCompare(b.data + (b.start || '')));
}

function renderFilters() {
  const L = S.data.lists;
  let h = L.spatii.map(s => `<button class="chip ${S.hiddenSpaces.has(s.name) ? 'off' : ''}" data-sp="${esc(s.name)}"><span class="dot" style="background:${esc(s.color)}"></span>${esc(s.name)}</button>`).join('');
  h += `<span class="chip"><select id="fResp"><option value="">Toți responsabilii</option>${L.responsabili.map(r => `<option ${S.resp === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></span>`;
  h += `<button class="chip ${S.showCancelled ? '' : 'off'}" id="fCanc">Anulate</button>`;
  $('filters').innerHTML = h;
  $('filters').querySelectorAll('[data-sp]').forEach(b => b.onclick = () => {
    const n = b.dataset.sp; S.hiddenSpaces.has(n) ? S.hiddenSpaces.delete(n) : S.hiddenSpaces.add(n); render();
  });
  $('fResp').onchange = e => { S.resp = e.target.value; render(); };
  $('fCanc').onclick = () => { S.showCancelled = !S.showCancelled; render(); };
}

/* ---------- randare ---------- */
function openPending() {
  let id = null; try { id = sessionStorage.getItem('rcal.open'); sessionStorage.removeItem('rcal.open'); } catch (_) {}
  if (!id) return;
  if (S.data.events.some(x => x.id === id)) openDetail(id); else toast('Evenimentul din link nu mai e în calendar (a fost arhivat sau șters).', 4500);
}
window.addEventListener('hashchange', () => {
  const m = /^#e=([^&]+)/.exec(location.hash || '');
  if (!m || !S.data) return;
  try { sessionStorage.setItem('rcal.open', decodeURIComponent(m[1])); } catch (_) {}
  history.replaceState(null, '', location.pathname + location.search); openPending();
});
function eventLink(id) { return location.origin + location.pathname + '#e=' + encodeURIComponent(id); }
function copyText(t, ok) {
  const done = () => toast(ok || 'Copiat');
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, () => prompt('Copiază de aici:', t));
  else prompt('Copiază de aici:', t);
}
function render() {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.view === S.view));
  const noFilters = S.view === 'acasa' || S.view === 'sarcini';
  $('filters').style.display = noFilters ? 'none' : '';
  $('q').style.display = noFilters ? 'none' : '';
  if (S.data.user) $('who').textContent = S.data.user.name + (S.data.user.readonly ? ' · doar citire' : '');
  renderFilters();
  if (S.view === 'luna') renderMonth();
  else if (S.view === 'sarcini') renderTasks();
  else if (S.view === 'sapt') renderWeek();
  else if (S.view === 'acasa') renderHome();
  else renderAgenda();
}

function cardHtml(e) {
  return `<div class="card ${isFilmEvent(e) ? 'film-event' : ''} ${e.status === 'Anulat' ? 'cancel' : ''} ${e.status === 'Opțiune' && !e._montaj ? 'opt' : ''} ${isBlock(e) ? 'blk' : ''}" data-id="${esc(e.id)}">
    <div class="bar" style="background:${esc(colorOf(e.spatiu))}"></div>
    <div class="body">
      <div class="time">${esc(e._montaj ? 'de la ' + e.start : timeRange(e))} · ${esc(e.spatiu)}${e._montaj ? ' <span class="badge b-Montaj">Montaj pentru ' + esc(shortDay(e._montaj)) + '</span>' : statusBadge(e)}</div>
      <div class="title">${esc(shown(e.titlu))}</div>
      <div class="meta">${esc([e.tip, e.responsabil, shown(e.client),!isBlock(e)&&estimateLabel(e)].filter(Boolean).join(' · '))}</div>
      ${e._montaj ? '' : progHtml(e)}${readyBadge(e)}
    </div></div>`;
}

function progHtml(e) {
  const ts = tasksOf(e.id).filter(t => t.stare !== 'Anulată');
  if (!ts.length) return '';
  const done = ts.filter(t => t.stare === 'Gata').length, late = ts.filter(taskLate).length;
  return `<span class="prog ${late ? 'late' : ''}">Sarcini ${done}/${ts.length}${late ? ' · ' + late + ' întârziate' : ''}</span>`;
}

function groupHtml(list) {
  const today = S.data.now;
  let h = '', cur = '';
  list.forEach(e => {
    if (e.data !== cur) { cur = e.data; h += `<div class="dayhead" ${e.data === today ? 'id="todayMark"' : ''}><span>${esc(longDate(e.data))}</span>${e.data === today ? '<span class="today">Azi</span>' : ''}</div>`; }
    h += cardHtml(e);
  });
  return h;
}

function bindCards(root) { root.querySelectorAll('.card').forEach(c => c.onclick = () => openDetail(c.dataset.id)); }

function renderAgenda() {
  const today = S.data.now;
  const all = filtered().map(e=>!e._montaj&&e.data<today&&eventCoversDay(e,today)?{...e,data:today,_dayRange:timeRange(e)}:e).sort((a,b)=>(a.data+a.start).localeCompare(b.data+b.start));
  const past = all.filter(e => e.data < today);
  const next = all.filter(e => e.data >= today);
  let h = '';
  const pend = S.data.events.filter(e => { const st = optState(e); return (st === 'expired' || st === 'today') && e.data >= today; });
  if (pend.length) h += `<div class="alert" id="pendAlert"><b>${pend.length === 1 ? 'O opțiune' : pend.length + ' opțiuni'} de rezervare ${pend.length === 1 ? 'a expirat sau expiră' : 'au expirat sau expiră'} azi.</b> Confirmă clientul sau anulează, ca să eliberezi spațiul.</div>` + pend.map(cardHtml).join('');
  if (past.length) h += `<button class="linkbtn" id="tPast">${S.showPast ? 'Ascunde evenimentele trecute' : 'Arată evenimentele trecute (' + past.length + ')'}</button>`;
  if (S.showPast) h += groupHtml(past.slice().reverse().slice(0, 200).reverse());
  // ziua de azi apare mereu, chiar și fără evenimente, ca să ai un reper (și ca butonul Azi să aibă unde duce)
  if (!next.length || next[0].data !== today) h += `<div class="dayhead" id="todayMark"><span>${esc(longDate(today))}</span><span class="today">Azi</span></div><div class="nothing" style="padding:4px 2px 14px">Nimic programat azi.${next.length ? ' Urmează ' + esc(longDate(next[0].data).toLowerCase()) + '.' : ''}</div>`;
  h += next.length ? groupHtml(next) : '<div class="empty">Niciun eveniment programat de azi înainte.</div>';
  $('view').innerHTML = '<div class="narrow">' + h + '</div>';
  if ($('tPast')) $('tPast').onclick = () => { S.showPast = !S.showPast; renderAgenda(); };
  bindCards($('view'));
}

function renderMonth() {
  const m = S.month, today = S.data.now;
  const first = new Date(m.getFullYear(), m.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(first); start.setDate(1 - offset);
  const byDay = {};
  eventDayCopies(filtered(),iso(start),addDaysIso(iso(start),41)).forEach(e => (byDay[e.data] = byDay[e.data] || []).push(e));
  let h = `<div class="monthnav"><button class="navbtn" id="mPrev">&#8249;</button><h2>${RO_LUNI[m.getMonth()]} ${m.getFullYear()}</h2><button class="navbtn" id="mNext">&#8250;</button></div><div class="grid">`;
  h += RO_ZILE_SC.map(z => `<div class="wd">${z}</div>`).join('');
  const maxPills = window.innerWidth >= 800 ? 4 : 3, small = window.innerWidth < 600;
  if (small && !S.selDay && today.slice(0, 7) === iso(first).slice(0, 7)) S.selDay = today;
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const k = iso(d), ev = byDay[k] || [];
    if (i === 35 && d.getMonth() !== m.getMonth()) break;
    h += `<div class="cell ${d.getMonth() !== m.getMonth() ? 'out' : ''} ${k === today ? 'today' : ''} ${k === S.selDay ? 'sel' : ''}" data-day="${k}"><div class="n">${d.getDate()}</div>`;
    if (small) {
      if (ev.length) h += '<div class="dots">' + ev.slice(0, 6).map(e => {
        const c = esc(colorOf(e.spatiu));
        const cls = e.status === 'Anulat' ? 'cancel' : (e.status === 'Opțiune' ? 'opt' : '');
        return `<i class="${cls} ${isFilmEvent(e) ? 'film-event' : ''}" title="${esc(e.tip + ' · ' + shown(e.titlu))}" style="background:${c};border-color:${c}"></i>`;
      }).join('') + '</div>';
      h += '</div>'; continue;
    }
    ev.slice(0, maxPills).forEach(e => {
      const c = esc(colorOf(e.spatiu));
      const cls = e.status === 'Anulat' ? 'cancel' : (e.status === 'Opțiune' ? 'opt' + (optState(e) === 'expired' ? ' expired' : '') : '');
      h += `<div class="pill ${cls} ${isFilmEvent(e) ? 'film-event' : ''}" data-id="${esc(e.id)}" title="${esc(timeRange(e) + ' · ' + e.tip + ' · ' + shown(e.titlu)+(typeof documentRiskText==='function'&&documentRiskText(e)?' · '+documentRiskText(e):''))}" style="background:${c};border-color:${c}">${maxPills > 3 ? esc(e._dayRange==='Toată ziua'?'Toată ziua':e.start) + ' ' : ''}${esc(shown(e.titlu))}${typeof documentCalendarRisk==='function'?documentCalendarRisk(e):''}</div>`;
    });
    if (ev.length > maxPills) h += `<div class="more">+${ev.length - maxPills}</div>`;
    h += `</div>`;
  }
  h += `</div><div class="legend"><span><i class="c"></i>Confirmat</span><span><i class="o"></i>Opțiune: dată propusă, neconfirmată</span><span><i class="film-swatch"></i>Film</span>${typeof documentCalendarLegend==='function'?documentCalendarLegend():''}<span>Culoarea sălii (margine la filme): ${S.data.lists.spatii.map(x => `<b style="color:${esc(x.color)}">${esc(x.name)}</b>`).join(', ')}</span></div><div class="daypanel" id="dayPanel"></div>`;
  $('view').innerHTML = h;
  $('mPrev').onclick = () => { S.month = new Date(m.getFullYear(), m.getMonth() - 1, 1); S.selDay = null; renderMonth(); };
  $('mNext').onclick = () => { S.month = new Date(m.getFullYear(), m.getMonth() + 1, 1); S.selDay = null; renderMonth(); };
  $('view').querySelectorAll('.pill[data-id]').forEach(p => p.onclick = ev => { ev.stopPropagation(); openDetail(p.dataset.id); });
  $('view').querySelectorAll('.cell').forEach(c => c.onclick = () => { S.selDay = c.dataset.day; renderMonth(); $('dayPanel').scrollIntoView({behavior: 'smooth', block: 'start'}); });
  if (S.selDay) {
    const ev = byDay[S.selDay] || [];
    $('dayPanel').innerHTML = `<div class="dayhead"><span>${esc(longDate(S.selDay))}</span></div>` +
      (ev.length ? ev.map(cardHtml).join('') : '<div class="empty">Nimic programat.</div>') +
      `<button class="linkbtn" id="addDay">+ Adaugă eveniment în această zi</button>`;
    $('addDay').onclick = () => openForm(null, { data: S.selDay });
    bindCards($('dayPanel'));
  }
}

/* ---------- Acasă ---------- */
function lei0(n) { return (Math.round(Number(n) || 0)).toLocaleString('ro-RO') + ' lei'; }
function evRoles(e, name) {
  return [e.responsabil === name && 'responsabil', e.deschide === name && 'montaj', e.inchide === name && 'demontaj'].filter(Boolean);
}
function rowEvHtml(e, name, withDay) {
  const r = name ? evRoles(e, name) : [];
  const bits = [e.spatiu, isBlock(e) && 'blocaj intern'];
  if (e._montaj) bits.push('montaj pentru ' + shortDay(e._montaj));
  else {
    if (e.status !== 'Confirmat') bits.push(e.status === 'Opțiune' ? 'opțiune' : e.status.toLowerCase());
    if (e.montaj) bits.push('montaj ' + (e.montajData ? shortDay(e.montajData) + ' ' : '') + e.montaj);
    if (e.acces) bits.push('acces ' + e.acces);
  }
  if (r.length) bits.push('tu: ' + r.join(', '));
  return `<div class="rowev ${isFilmEvent(e) ? 'film-event' : ''} ${e.status === 'Anulat' ? 'cancel' : ''}" data-id="${esc(e.id)}"><span class="t">${withDay ? '<small>' + esc(shortDay(e.data).split(' ').slice(0, 2).join(' ')) + '</small>' : ''}${esc(e.start || '—')}</span><span class="b" style="background:${esc(colorOf(e.spatiu))}"></span><div class="x"><b>${esc(shown(e.titlu))}</b><span>${esc(bits.filter(Boolean).join(' · '))}</span></div></div>`;
}
function allWithMontaj() {
  return S.data.events.concat(S.data.events.filter(e => e.montajData && e.montaj && e.montajData < e.data && e.status !== 'Anulat')
    .map(e => Object.assign({}, e, { _montaj: e.data, data: e.montajData, start: e.montaj, sfarsit: '', titlu: 'Montaj: ' + shown(e.titlu) })));
}
function occMinutes(e) {
  const st = minOf(e.start); if (st === null) return 120;
  const md = e.montajData && e.montaj && e.montajData < e.data ? (dayN(e.data) - dayN(e.montajData)) * 1440 : 0;
  const s = (minOf(e.montaj) !== null ? minOf(e.montaj) : st) - md;
  let f = minOf(e.demontaj); if (f === null) f = minOf(e.sfarsit); if (f === null) f = st + 120; if (f <= st) f += 1440;
  return Math.max(30, f - s);
}
function renderHome() {
  const D = S.data, today = D.now, tom = addDaysIso(today, 1), me = D.user ? D.user.name : '', ro = D.user && D.user.readonly;
  const live = D.events.filter(e => e.status !== 'Anulat' && !isBlock(e));
  const all = allWithMontaj().filter(e => e.status !== 'Anulat').sort((a, b) => (a.data + (a.start || '')).localeCompare(b.data + (b.start || '')));
  const ym = today.slice(0, 7), lunaN = RO_LUNI[Number(ym.slice(5)) - 1];
  const inMonth = live.filter(e => e.data.slice(0, 7) === ym);
  const monthCounts = managerialCalendarCounts(inMonth), conf = monthCounts.events.confirmed, optN = monthCounts.events.options;
  const valLuna = inMonth.reduce((a, e) => a + (Number(e.valoare) || 0), 0);
  const viit = live.filter(e => e.data >= today && Number(e.valoare) > 0);
  const deIncasat = viit.reduce((a, e) => a + Math.max(0, (Number(e.valoare) || 0) - (Number(e.avans) || 0)), 0);
  const liveIds = new Set(live.map(e => e.id));
  const openT = (D.tasks || []).filter(t => t.stare === 'De făcut' && operationalTaskInScope(t,live,today));
  const lateAll = openT.filter(t => t.termen && t.termen < today);
  const mine = openT.filter(t => t.responsabil === me);
  const lateMine = mine.filter(t => t.termen && t.termen < today);
  const opts = live.filter(e => e.status === 'Opțiune').sort((a, b) => (a.optiunePana || '').localeCompare(b.optiunePana || ''));
  const h0 = new Date().getHours();
  const hi = h0 < 12 ? 'Bună dimineața' : h0 < 18 ? 'Bună ziua' : 'Bună seara';

  let h = `<div class="hello"><h2>${hi}${me ? ', ' + esc(me) : ''}</h2><span class="hint">${esc(longDate(today))} &nbsp; <button class="navbtn" id="hBrief" style="padding:0 12px">Brief-ul zilei</button> <button class="navbtn" id="hProg" style="padding:0 12px">Program public</button></span></div>`;
  h += `<div class="kpis">
    <div class="kpi" data-go="luna"><div class="k">Evenimente în ${lunaN}</div><div class="v">${monthCounts.events.total}</div><div class="s">${conf} confirmate · ${optN} opțiuni · ${monthCounts.screenings.total} proiecții separat</div></div>
    <div class="kpi" data-go="luna"><div class="k">Valoare contractată în ${lunaN}</div><div class="v">${lei0(valLuna)}</div><div class="s">din câmpul Valoare</div></div>
    <div class="kpi" data-go="agenda"><div class="k">De încasat, de azi înainte</div><div class="v">${lei0(deIncasat)}</div><div class="s">valoare minus avans · ${viit.length} evenimente</div></div>
    <div class="kpi ${(ro ? lateAll : lateMine).length ? 'bad' : ''}" data-go="sarcini"><div class="k">${ro ? 'Sarcini întârziate (echipa)' : 'Sarcinile tale întârziate'}</div><div class="v">${(ro ? lateAll : lateMine).length}</div><div class="s">${ro ? openT.length + ' deschise în total' : mine.length + ' deschise ale tale'}</div></div>
    <div class="kpi ${opts.some(e => optState(e) === 'expired') ? 'bad' : ''}" data-go="agenda"><div class="k">Opțiuni deschise</div><div class="v">${opts.length}</div><div class="s">${opts.filter(e => optState(e) === 'expired').length} expirate</div></div>
  </div>`;

  // Azi și mâine
  const day = d => all.filter(e => e.data === d);
  const dayList = (d, lbl) => `<h5>${lbl} · ${esc(shortDay(d))}</h5>` + (day(d).length ? day(d).map(e => rowEvHtml(e, me)).join('') : '<div class="nothing">Nimic programat.</div>');
  h += `<div class="hgrid"><section class="panel"><h4>Azi și mâine <a data-go="sapt">Săptămâna →</a></h4>${dayList(today, 'Azi')}${dayList(tom, 'Mâine')}`;
  const next7 = all.filter(e => e.data > tom && e.data <= addDaysIso(today, 7));
  h += `<h5>Până ${esc(shortDay(addDaysIso(today, 7)))}</h5>` + (next7.length ? next7.map(e => rowEvHtml(e, me, true)).join('') : '<div class="nothing">Nimic programat.</div>') + `</section>`;

  // Sarcini
  if (!ro) {
    const show = mine.filter(t => !t.termen || t.termen <= addDaysIso(today, 3)).sort((a, b) => (a.termen || '9').localeCompare(b.termen || '9'));
    h += `<section class="panel"><h4>Sarcinile tale <a data-go="sarcini">Toate →</a></h4>` +
      (show.length ? show.slice(0, 6).map(t => taskHtml(t, true)).join('') + (show.length > 6 ? `<div class="nothing">și încă ${show.length - 6} în tabul Sarcini</div>` : '') : '<div class="nothing">Nimic întârziat sau urgent. Bravo.</div>') + `</section>`;
  } else {
    const per = {};
    lateAll.forEach(t => per[t.responsabil || '—'] = (per[t.responsabil || '—'] || 0) + 1);
    const rows = Object.entries(per).sort((a, b) => b[1] - a[1]);
    h += `<section class="panel"><h4>Sarcini întârziate pe oameni <a data-go="sarcini">Toate →</a></h4>` +
      (rows.length ? rows.map(([n, c]) => `<div class="todo"><i style="background:var(--red)"></i><span style="flex:1">${esc(n)}</span><b>${c}</b></div>`).join('') : '<div class="nothing">Nicio sarcină întârziată.</div>') + `</section>`;
  }

  // De rezolvat
  const soon = live.filter(e => e.data >= today && e.data <= addDaysIso(today, 14));
  const issues = [];
  opts.filter(e => e.optiunePana && e.optiunePana <= addDaysIso(today, 3)).forEach(e => issues.push([e, optState(e) === 'expired' ? 'De confirmat: opțiunea a expirat pe ' + shortDay(e.optiunePana) : 'De confirmat: opțiunea expiră ' + shortDay(e.optiunePana), optState(e) === 'expired' || e.optiunePana <= addDaysIso(today, 1) ? 'var(--red)' : 'var(--amber)']));
  soon.filter(e => e.data <= addDaysIso(today, 7)).forEach(e => { const r = readiness(e); if (r.total && r.gata < r.total) { const st = readyState(e, r); if (st === 'bad') issues.push([e, (r.late ? 'Sarcină critică întârziată' : 'Nepregătit, e mâine') + ' (' + r.gata + '/' + r.total + '): ' + r.list.filter(t => t.stare !== 'Gata').map(t => shown(t.sarcina)).slice(0, 2).join('; '), 'var(--red)']); } });
  soon.filter(e => !e.sfarsit).forEach(e => issues.push([e, 'Fără oră de final', 'var(--amber)']));
  soon.filter(e => !e.responsabil).forEach(e => issues.push([e, 'Fără responsabil', 'var(--rust)']));
  h += `<section class="panel"><h4>De rezolvat <small>următoarele 14 zile</small></h4>` +
    (issues.length ? issues.slice(0, 12).map(([e, why, c]) => `<div class="todo" data-id="${esc(e.id)}"><i style="background:${c}"></i><span style="flex:1"><b>${esc(why)}</b><br><span class="hint">${esc(shown(e.titlu))} · ${esc(shortDay(e.data))}</span></span></div>`).join('') + (issues.length > 12 ? `<div class="nothing">și încă ${issues.length - 12}…</div>` : '')
      : '<div class="nothing">Totul e în regulă.</div>') + `</section>`;

  // Contracte aduse, pe oameni, în luna aleasă (după data evenimentului; anulatele nu se numără)
  const aym = S.adusYm || today.slice(0, 7);
  const [ay, am] = aym.split('-').map(Number);
  const adus = D.events.filter(e => e.adusDe && e.status !== 'Anulat' && e.data.slice(0, 7) === aym).sort((a, b) => a.data.localeCompare(b.data));
  const byP = {}; adus.forEach(e => (byP[e.adusDe] = byP[e.adusDe] || []).push(e));
  const rowsA = Object.entries(byP).sort((a, b) => b[1].length - a[1].length);
  h += `<section class="panel span3" id="adusPanel"><h4>Contracte aduse · ${esc(RO_LUNI[am - 1])} ${ay} <span style="display:flex;gap:6px"><button class="navbtn" id="aPrev">&#8249;</button><button class="navbtn" id="aNext">&#8250;</button></span></h4>` +
    (rowsA.length ? `<table class="adus"><tr><th>Adus de</th><th>Contracte</th><th>Confirmate</th><th>Valoare confirmată</th></tr>` + rowsA.map(([n, l]) => {
      const c = l.filter(e => e.status === 'Confirmat'), v = c.reduce((a, e) => a + (Number(e.valoare) || 0), 0);
      return `<tr class="ahead" data-p="${esc(n)}"><td><b>${esc(n)}</b></td><td>${l.length}</td><td>${c.length}${l.length > c.length ? ` <span class="hint">+ ${l.length - c.length} opțiuni</span>` : ''}</td><td>${lei0(v)}</td></tr>` +
        l.map(e => `<tr class="arow" data-id="${esc(e.id)}"><td colspan="2">${esc(shortDay(e.data))} · ${esc(shown(e.titlu))}</td><td>${esc(e.status)}</td><td>${e.valoare ? lei0(Number(e.valoare)) : '<span class="hint">fără valoare</span>'}</td></tr>`).join('');
    }).join('') + `</table><div class="hint" style="margin-top:6px">După data evenimentului. Valoarea este suma contractelor confirmate.</div>`
      : `<div class="nothing">Niciun contract cu „Contact adus de” completat în ${esc(RO_LUNI[am - 1])}.</div>`) + `</section>`;

  // Ocupare 30 de zile
  const end30 = addDaysIso(today, 29);
  const occ = D.lists.spatii.filter(sp => sp.name !== 'Terasă').map(sp => {
    const ev = live.filter(e => e.data >= today && e.data <= end30 && (e.spatiu === sp.name || e.spatiu === 'Toată locația'));
    const days = new Set(ev.map(e => e.data)).size;
    const hrs = Math.round(ev.reduce((a, e) => a + occMinutes(e), 0) / 60);
    return { sp, days, hrs, n: ev.length };
  });
  h += `<section class="panel span3"><h4>Ocupare, următoarele 30 de zile <small>zile cu cel puțin un eveniment, inclusiv montaj</small></h4><div class="occ">` +
    occ.map(o => `<div><b>${esc(o.sp.name)}</b></div><div class="bar"><i style="width:${Math.round(o.days / 30 * 100)}%;background:${esc(o.sp.color)}"></i></div><div class="n">${o.days}/30 zile · ${o.hrs} h</div>`).join('') + `</div></section>`;
  h += `</div><div class="shortcuts">Scurtături: <kbd>N</kbd> eveniment nou · <kbd>/</kbd> caută · <kbd>T</kbd> azi · <kbd>B</kbd> brief · <kbd>1</kbd>–<kbd>5</kbd> taburi · <kbd>←</kbd> <kbd>→</kbd> săptămâna/luna · <kbd>Esc</kbd> închide</div>`;
  $('view').innerHTML = h;
  if ($('aPrev')) {
    const mv = n => { const d = new Date(ay, am - 1 + n, 1); S.adusYm = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); renderHome(); setTimeout(() => $('adusPanel') && $('adusPanel').scrollIntoView({ block: 'nearest' }), 0); };
    $('aPrev').onclick = () => mv(-1); $('aNext').onclick = () => mv(1);
    $('view').querySelectorAll('#adusPanel .arow').forEach(r => r.onclick = () => openDetail(r.dataset.id));
  }
  $('view').querySelectorAll('[data-go]').forEach(b => b.onclick = () => setView(b.dataset.go));
  $('hBrief').onclick = () => openBrief(today);
  // spre finalul lunii, dacă nu mai e nimic public de azi încolo, programul se deschide direct pe luna următoare
  $('hProg').onclick = () => { const ym = today.slice(0, 7); openProgram(publicEvents(ym).some(e => e.data >= today) ? ym : ymAdd(ym, 1)); };
  $('view').querySelectorAll('.rowev, .todo[data-id]').forEach(r => r.onclick = () => openDetail(r.dataset.id));
  bindTaskChecks($('view'), renderHome);
}

/* ---------- Săptămână ---------- */
function mondayOf(isoD) { const d = parseIso(isoD); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return iso(d); }
function renderWeek() {
  if (!S.week) S.week = mondayOf(S.data.now);
  const days = [...Array(7)].map((_, i) => addDaysIso(S.week, i)), today = S.data.now;
  const ev = eventDayCopies(filtered(),days[0],days[6]);
  const d0 = parseIso(days[0]), d6 = parseIso(days[6]);
  const title = d0.getMonth() === d6.getMonth() ? `${d0.getDate()}–${d6.getDate()} ${RO_LUNI[d6.getMonth()]} ${d6.getFullYear()}` : `${d0.getDate()} ${RO_LUNI[d0.getMonth()].slice(0, 3)} – ${d6.getDate()} ${RO_LUNI[d6.getMonth()].slice(0, 3)} ${d6.getFullYear()}`;
  let h = `<div class="wnav"><button class="navbtn" id="wPrev" title="Săptămâna trecută (←)">&#8249;</button><button class="navbtn" id="wNext" title="Săptămâna următoare (→)">&#8250;</button><h2>${title}</h2><button class="navbtn" id="wNow" style="padding:0 12px">Săptămâna asta</button></div>`;
  if (window.innerWidth < 900) {
    days.forEach(d => {
      const l = ev.filter(e => e.data === d);
      h += `<div class="dayhead"><span>${esc(longDate(d))}</span>${d === today ? '<span class="today">Azi</span>' : ''}</div>` + (l.length ? l.map(cardHtml).join('') : '<div class="nothing" style="padding:0 6px 6px">Liber.</div>');
    });
    $('view').innerHTML = h; bindWeekNav(); bindCards($('view')); return;
  }
  const spaces = S.data.lists.spatii.filter(sp => !S.hiddenSpaces.has(sp.name) && (sp.name !== 'Terasă' || ev.some(e => e.spatiu === sp.name)));
  h += `<div class="wgrid"><div class="wh"></div>` + days.map(d => { const x = parseIso(d); return `<div class="wh ${d === today ? 'today' : ''}" data-brief="${d}" style="cursor:pointer" title="Brief-ul zilei">${RO_ZILE[x.getDay()]}<b>${x.getDate()} ${RO_LUNI[x.getMonth()].slice(0, 3)}</b></div>`; }).join('');
  spaces.forEach(sp => {
    h += `<div class="sp"><i style="background:${esc(sp.color)}"></i>${esc(sp.name)}</div>`;
    days.forEach(d => {
      const l = ev.filter(e => e.data === d && e.spatiu === sp.name);
      h += `<div class="wc ${d === today ? 'today' : ''}" data-day="${d}" data-sp="${esc(sp.name)}">` + l.map(e => {
        const cls = e._montaj ? 'mont' : isBlock(e) ? 'blk' : e.status === 'Anulat' ? 'cancel' : e.status === 'Opțiune' ? 'opt' : '';
        const tm = e._montaj ? 'montaj de la ' + e.start : (e.montaj && !e.montajData ? 'montaj ' + e.montaj + ' · ' : '') + timeRange(e);
        return `<div class="wb ${cls} ${isFilmEvent(e) ? 'film-event' : ''}" data-id="${esc(e.id)}" style="border-left-color:${esc(colorOf(e.spatiu))}" title="${esc(e.tip + ' · ' + shown(e.titlu)+(typeof documentRiskText==='function'&&documentRiskText(e)?' · '+documentRiskText(e):''))}"><div class="tm">${isFilmEvent(e) ? 'Film · ' : ''}${esc(tm)}${e.status === 'Opțiune' && !e._montaj ? ' · opțiune' : ''}</div><div class="tt">${esc(e._montaj ? 'Montaj: ' + shown(e.titlu).replace(/^Montaj: /, '') : shown(e.titlu))}${typeof documentCalendarRisk==='function'?documentCalendarRisk(e):''}</div></div>`;
      }).join('') + `<div class="add">+ adaugă</div></div>`;
    });
  });
  h += `</div><div class="wlegend"><span><i style="background:#E4EEE8"></i>eveniment confirmat</span><span><i class="film-swatch"></i>film</span><span><i style="background:#FADCE3;outline:1px dashed #F2B8C6"></i>opțiune (propusă, neconfirmată)</span><span><i style="background:repeating-linear-gradient(135deg,#F3EFE7 0 4px,#EAE4D8 4px 8px)"></i>montaj în altă zi</span>${typeof documentCalendarLegend==='function'?documentCalendarLegend():''}<span>Apasă pe o celulă goală ca să adaugi un eveniment în sala și ziua respectivă.</span></div>`;
  $('view').innerHTML = h; bindWeekNav();
  $('view').querySelectorAll('.wb').forEach(b => b.onclick = x => { x.stopPropagation(); openDetail(b.dataset.id); });
  $('view').querySelectorAll('[data-brief]').forEach(b => b.onclick = () => openBrief(b.dataset.brief));
  $('view').querySelectorAll('.wc').forEach(c => c.onclick = () => { if (!(S.data.user && S.data.user.readonly)) openForm(null, { data: c.dataset.day, spatiu: c.dataset.sp }); });
}
function bindWeekNav() {
  $('wPrev').onclick = () => { S.week = addDaysIso(S.week, -7); renderWeek(); };
  $('wNext').onclick = () => { S.week = addDaysIso(S.week, 7); renderWeek(); };
  $('wNow').onclick = () => { S.week = mondayOf(S.data.now); renderWeek(); };
}
/* ---------- Brief-ul zilei ---------- */
function openBrief(day) {
  const evs = S.data.events.filter(e => e.status !== 'Anulat' && (eventCoversDay(e,day) || (e.montajData === day && e.montaj)))
    .sort((a, b) => (a.data + (a.start || '')).localeCompare(b.data + (b.start || '')));
  const mom = [];
  evs.forEach(e => {
    const today = e.data === day, col = colorOf(e.spatiu), t = shown(e.titlu);
    if (e.montaj && (e.montajData ? e.montajData === day : today)) mom.push([e.montaj, e, 'Montaj începe' + (e.echipOrg ? ' · ' + echipVal(e.echipOrg).toLowerCase() : '') + (inchiriaza(e.echipOrg) && shown(e.tehnic) ? ' (' + shown(e.tehnic) + ')' : '') + (areTehnician(e.sprijinTehnic) ? ' · cu tehnician de la noi' : ''), 'deschide: ' + (e.deschide || DE_TURA)]);
    if (!today){if(eventCoversDay(e,day)){mom.push(['00:00',e,'Eveniment în desfășurare · sala ocupată','']);if((e.dataSfarsit||e.data)===day){if(e.sfarsit)mom.push([e.sfarsit,e,'Final','']);if(e.demontaj)mom.push([e.demontaj,e,'Demontaj gata','închide: '+(e.inchide||DE_TURA)]);}}return;}
    if (e.proba) mom.push([e.proba, e, 'Probă de sunet', e.probaResponsabil || 'De desemnat']);
    if (e.acces) mom.push([e.acces, e, 'Acces public', e.responsabil ? 'resp.: ' + e.responsabil : '']);
    mom.push([e.start, e, isBlock(e) ? 'Blocaj / mentenanță' : 'Început' + (e.participanti ? ' · ' + e.participanti + ' persoane estimate' : ''), e.responsabil ? 'resp.: ' + e.responsabil : '']);
    if (e.sfarsit&&(!e.dataSfarsit||e.dataSfarsit===day)) mom.push([e.sfarsit, e, 'Final', '']);
    if (e.demontaj&&(!e.dataSfarsit||e.dataSfarsit===day)) mom.push([e.demontaj, e, 'Demontaj gata', 'închide: ' + (e.inchide || DE_TURA)]);
  });
  const key = t => { const m = minOf(t); return m === null ? 9999 : m; };
  mom.sort((a, b) => key(a[0]) - key(b[0]));
  const ppl = {};
  const add = (n, x) => { if (n) (ppl[n] = ppl[n] || []).push(x); };
  evs.forEach(e => {
    const t = shown(e.titlu);
    if (eventCoversDay(e,day)) add(e.responsabil, 'responsabil ' + t);
    if (e.deschide && e.montaj && (e.montajData ? e.montajData === day : e.data === day)) add(e.deschide, 'montaj de la ' + e.montaj + ', ' + e.spatiu);
    if (e.inchide && e.demontaj && (e.dataSfarsit||e.data) === day) add(e.inchide, 'demontaj până la ' + e.demontaj + ', ' + e.spatiu);
  });
  const liveIds = new Set(evs.map(e => e.id));
  (S.data.tasks || []).filter(t => isOpenTask(t) && t.termen === day && operationalTaskInScope(t,S.data.events,day) && t.modul !== 'montaj').forEach(t => add(t.responsabil || 'fără responsabil', shown(t.sarcina)));
  const nepreg = evs.filter(e => e.data === day).map(e => [e, readiness(e)]).filter(([e, r]) => r.total && r.gata < r.total);
  let h = `<div class="brief"><h3>Brief operațional</h3><div class="hint" style="font-size:14px">${esc(longDate(day))} · Republica | 1963</div>
    <div class="bnav noprint"><button class="navbtn" id="bPrev">&#8249; ziua dinainte</button><button class="navbtn" id="bNext">ziua următoare &#8250;</button><button class="navbtn" id="bPrint" style="padding:0 12px">Tipărește</button><button class="navbtn" id="bClose" style="padding:0 12px">Închide</button></div>`;
  if (!evs.length && !Object.keys(ppl).length) h += '<div class="empty">Nimic programat în această zi.</div>';
  else {
    if (nepreg.length) h += `<div class="conf" style="border-left-color:var(--red)"><b style="color:var(--red)">Încă nepregătite operațional:</b> ${nepreg.map(([e, r]) => esc(shown(e.titlu)) + ' (' + r.gata + '/' + r.total + ')').join(', ')}</div>`;
    h += `<div class="sec" style="border:0;margin-top:6px;padding-top:0"><h4>Orarul zilei</h4><table>` + mom.map(([t, e, what, who]) =>
      `<tr><td class="t">${esc(t || '—')}</td><td><span class="dot" style="background:${esc(colorOf(e.spatiu))}"></span><b>${esc(what)}</b><br><span class="hint">${esc(shown(e.titlu))} · ${esc(e.spatiu)}</span></td><td class="w">${esc(who)}</td></tr>`).join('') + `</table></div>`;
    h += `<div class="sec"><h4>Oamenii zilei</h4><div class="ppl">` + Object.entries(ppl).map(([n, l]) => `<div>${esc(n)}</div><div>${l.map(esc).join('<br>')}</div>`).join('') + `</div></div>`;
    h += `<div class="sec"><h4>Evenimentele</h4>` + evs.map(e => {
      const r = readiness(e), mods = modsOf(e).map(modName);
      const lines = [e.status + (e.tip ? ' · ' + e.tip : ''), e.client && 'client: ' + shown(e.client) + (e.contact ? ' (' + shown(e.contact) + ')' : ''), e.contactTehnic && 'tehnic organizator: ' + shown(e.contactTehnic), e.configurare && e.spatiu !== 'Sala mare' && 'sala: ' + e.configurare, e.participanti && e.participanti + ' persoane estimate', mods.length && 'necesar: ' + mods.join(', '), r.total && 'pregătire: ' + r.gata + '/' + r.total, e.note && 'note: ' + shown(e.note)].filter(Boolean);
      return `<div class="evc ${isFilmEvent(e) ? 'film-event' : ''}" style="border-left-color:${esc(colorOf(e.spatiu))}"><b>${esc(shown(e.titlu))}</b> · ${esc(e.spatiu)} · ${esc(eventCoversDay(e,day) ? timeRange(e) : 'montaj pentru ' + shortDay(e.data))}<div class="m">${lines.map(esc).join('<br>')}</div></div>`;
    }).join('') + `</div>`;
  }
  h += `</div>`;
  openSheet(h, true);
  $('bPrev').onclick = () => openBrief(addDaysIso(day, -1));
  $('bNext').onclick = () => openBrief(addDaysIso(day, 1));
  $('bPrint').onclick = () => window.print();
  $('bClose').onclick = closeSheet;
}

/* ---------- program public și calendar editorial ---------- */
function ymAdd(ym, n) { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
function publicEvents(ym) {
  return S.data.events.filter(e => e.data.slice(0,7)<=ym&&(e.dataSfarsit||e.data).slice(0,7)>=ym && e.status !== 'Anulat' && !isBlock(e) && vizOf(e) === 'Public')
    .sort((a, b) => (a.data + (a.acces || a.start || '')).localeCompare(b.data + (b.acces || b.start || '')));
}
function programText(list) {
  return list.map(e => {
    const d = parseIso(e.data);
    const ora = e.dataSfarsit&&e.dataSfarsit>e.data?timeRange(e):e.acces ? 'acces ' + e.acces + ', începe ' + e.start : e.start;
    return [RO_ZILE[d.getDay()] + ' ' + d.getDate() + ' ' + RO_LUNI[d.getMonth()] + ', ' + ora + ' · ' + e.spatiu,
      pubTitle(e), shown(e.descrierePublic), shown(e.bilLink) && 'Bilete: ' + shown(e.bilLink)].filter(Boolean).join('\n');
  }).join('\n\n');
}
function programCsv(list) {
  const q = v => '"' + csvSafe(v).replace(/"/g, '""') + '"';
  const head = ['Data', 'Ora acces', 'Ora început', 'Ora sfârșit', 'Spațiu', 'Tip', 'Titlu public', 'Descriere', 'Afiș', 'Bilete', 'Status', 'Aprobat', 'Data de sfârșit'];
  return '﻿' + [head].concat(list.map(e => [e.data, e.acces, e.start, e.sfarsit, e.spatiu, e.tip, pubTitle(e), shown(e.descrierePublic), shown(e.afis), shown(e.bilLink), e.status, e.aprobatPublicare === 'DA' ? 'DA' : 'nu',e.dataSfarsit||e.data])).map(r => r.map(q).join(';')).join('\r\n');
}
function openProgram(ym, tab) {
  tab = tab || 'program';
  const [y, m] = ym.split('-').map(Number), lbl = RO_LUNI[m - 1] + ' ' + y;
  const all = publicEvents(ym), ok = all.filter(isPublishable);
  let h = `<h3>Program public · ${esc(lbl)}</h3>
    <div class="bnav"><button class="navbtn" id="pPrev">&#8249; luna dinainte</button><button class="navbtn" id="pNext">luna următoare &#8250;</button>
    <button class="navbtn ${tab === 'program' ? 'on' : ''}" id="pTabP" style="padding:0 12px">Program</button><button class="navbtn ${tab === 'com' ? 'on' : ''}" id="pTabC" style="padding:0 12px">Calendar editorial</button>
    <button class="navbtn" id="pClose" style="padding:0 12px">Închide</button></div>`;
  if (tab === 'program') {
    h += `<p class="hint" style="margin-top:0">Aceeași sursă pentru site, ziarul-meniu și ecrane. Copierea și exportul iau doar evenimentele aprobate pentru publicare (${ok.length} din ${all.length}).</p>`;
    h += all.length ? all.map(e => {
      const lips = [!shown(e.descrierePublic) && 'descriere', !shown(e.afis) && 'afiș', modsOf(e).includes('bilete') && !shown(e.bilLink) && 'link bilete'].filter(Boolean);
      return `<div class="prow" data-id="${esc(e.id)}" style="border-left-color:${esc(colorOf(e.spatiu))}">
        <b>${esc(shortDay(e.data))} · ${esc(e.acces ? 'acces ' + e.acces + ', ' : '')}${esc(e.start)}</b> · ${esc(e.spatiu)}
        ${e.aprobatPublicare === 'DA' ? '<span class="ready ok">Aprobat</span>' : '<span class="ready part">De aprobat</span>'}${e.status === 'Opțiune' ? '<span class="ready bad">încă opțiune</span>' : ''}
        <div class="t">${esc(pubTitle(e))}</div>${lips.length ? `<div class="hint">Lipsește: ${lips.join(', ')}</div>` : ''}</div>`;
    }).join('') : '<div class="empty">Niciun eveniment public în ' + esc(lbl) + '. Apasă „luna următoare”.</div>';
    if (all.length) h += `<div class="actions"><button class="btn pri" id="pCopy" ${ok.length ? '' : 'disabled'}>Copiază textul</button><button class="btn sec" id="pCsv" ${ok.length ? '' : 'disabled'}>Descarcă tabel (CSV)</button></div>` +
      (ok.length ? '' : '<div class="hint">Butoanele se activează după ce aprobi pentru publicare cel puțin un eveniment (în formular, la Program public).</div>');
  } else {
    const ids = new Set(S.data.events.filter(e => e.status !== 'Anulat').map(e => e.id));
    const ts = (S.data.tasks || []).filter(t => t.modul === 'comunicare' && ids.has(t.eventId) && t.stare !== 'Anulată' && t.termen && t.termen.slice(0, 7) === ym)
      .sort((a, b) => a.termen.localeCompare(b.termen));
    h += `<p class="hint" style="margin-top:0">Sarcinile de comunicare și promovare din ${esc(lbl)}, pe zile: anunțuri, afișe, postări, newsletter.</p>`;
    const byDay = {}; ts.forEach(t => (byDay[t.termen] = byDay[t.termen] || []).push(t));
    h += Object.keys(byDay).length ? Object.entries(byDay).map(([d, l]) => `<h5 style="margin:14px 0 4px">${esc(shortDay(d))}${d === S.data.now ? ' · azi' : ''}</h5>` + l.map(t => taskHtml(t, true)).join('')).join('')
      : '<div class="empty">Nicio sarcină de comunicare în această lună. Bifează „Comunicare și promovare” la evenimente.</div>';
  }
  openSheet(h, true);
  $('pPrev').onclick = () => openProgram(ymAdd(ym, -1), tab);
  $('pNext').onclick = () => openProgram(ymAdd(ym, 1), tab);
  $('pTabP').onclick = () => openProgram(ym, 'program');
  $('pTabC').onclick = () => openProgram(ym, 'com');
  $('pClose').onclick = closeSheet;
  $('sheet').querySelectorAll('.prow[data-id]').forEach(r => r.onclick = () => openDetail(r.dataset.id));
  $('sheet').querySelectorAll('[data-open]').forEach(a => a.onclick = ev => { ev.preventDefault(); openDetail(a.dataset.open); });
  if (tab === 'program' && ok.length) {
    $('pCopy').onclick = () => copyText(programText(ok), 'Programul din ' + lbl + ' e copiat');
    $('pCsv').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([programCsv(ok)], { type: 'text/csv;charset=utf-8' }));
      a.download = 'Program Republica ' + ym + '.csv'; document.body.appendChild(a); a.click(); a.remove();
    };
  }
  bindTaskChecks($('sheet'), () => openProgram(ym, tab));
}

function setView(v) { S.view = v; render(); window.scrollTo({ top: 0 }); }

/* ---------- modal ---------- */
/* Pe calculator, câmpul de oră nativ din Chrome (două coloane de derulat) e greu de folosit.
   Îl înlocuim cu un câmp în care scrii ora (19, 1930, 19.30, 7:5) și o listă cu orele din jumătate în jumătate de oră. */
const FINE_POINTER = window.matchMedia && matchMedia('(pointer:fine)').matches;
function normTime(v) {
  v = String(v || '').trim().replace(/[.,h ]/g, ':');
  if (!v) return '';
  let m = /^(\d{1,2})$/.exec(v) || /^(\d{1,2}):(\d{1,2})$/.exec(v) || /^(\d{2})(\d{2})$/.exec(v) || /^(\d)(\d{2})$/.exec(v);
  if (!m) return null;
  const h = +m[1], mi = +(m[2] || 0);
  if (h > 23 || mi > 59) return null;
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
}
function enhanceTimes(root) {
  if (!FINE_POINTER) return;
  if (!$('timeList')) {
    const dl = document.createElement('datalist'); dl.id = 'timeList';
    for (let i = 0; i < 48; i++) { const o = document.createElement('option'); o.value = String(Math.floor(i / 2)).padStart(2, '0') + ':' + (i % 2 ? '30' : '00'); dl.appendChild(o); }
    document.body.appendChild(dl);
  }
  root.querySelectorAll('input[type="time"]').forEach(el => {
    const v = el.value; el.type = 'text'; el.value = v;
    el.setAttribute('list', 'timeList'); el.setAttribute('placeholder', 'ex. 19:30'); el.setAttribute('maxlength', '5'); el.setAttribute('autocomplete', 'off');
    el.classList.add('tm-in');
    el.addEventListener('blur', () => {
      const n = normTime(el.value);
      if (n === null) { el.classList.add('bad'); toast('Ora „' + el.value + '” nu e bună. Scrie de forma 19:30.', 3500); return; }
      el.classList.remove('bad');
      if (n !== el.value) { el.value = n; el.dispatchEvent(new Event('input', { bubbles: true })); }
    });
  });
}
function openSheet(html, wide) { $('sheet').innerHTML = html; enhanceTimes($('sheet')); $('sheet').classList.toggle('wide', !!wide); $('ov').classList.add('show'); $('sheet').scrollTop = 0; }
function closeSheet() { $('ov').classList.remove('show'); }
$('ov').onclick = e => { if (e.target === $('ov')) closeSheet(); };

const FIELDS = [
  ['tip','Tip'],['spatiu','Spațiu'],['data','Data de început'],['dataSfarsit','Data de sfârșit'],['start','Ora început'],['sfarsit','Ora sfârșit'],
  ['status','Status'],['optiunePana','Opțiune valabilă până la'],['responsabil','Responsabil'],
  ['client','Client / partener'],['contact','Contact'],['adusDe','Contact adus de'],['sprijinTehnic','Sprijin tehnic la montaj'],['participanti','Număr persoane estimate'],
  ['valoare','Valoare (lei)'],['avans','Avans contractual (lei)'],['pachetBar','Pachet bar inclus (lei)'],['barInterval','Bar: interval'],
  ['bilPlatforma','Bilete: platformă'],['bilLink','Bilete: link'],['capacitate','Capacitate'],['bilVandute','Bilete vândute'],
  ['tehnic','Necesar tehnic / de închiriat de la noi'],['bar','Bar și consum'],['note','Altele · Observații și cerințe speciale'],
  ['spectatoriReali','Spectatori reali'],['consumBar','Consum bar realizat (lei)'],['feedback','Feedback client'],
  ['montaj','Montaj de la'],['demontaj','Demontaj până la'],['deschide','Deschide la montaj'],['inchide','Închide după demontaj'],
  ['echipOrg','Vin cu echipamentul lor'],['configurare','Configurare sală'],['contactTehnic','Contact tehnic organizator'],
  ['montajData','Montaj din ziua'],['proba','Probă de sunet'],['acces','Acces public de la'],
  ['productionId','Producție'],['sharedContractId','Contract comun'],['rentalStart','Ocupare contractuală de la'],['rentalEnd','Ocupare contractuală până la'],['paymentTerms','Termen de plată contractual'],['contractRef','Număr contract'],['contractDate','Data contractului'],['probaResponsabil','Responsabil probă de sunet'],['vizibil','Vizibil'],['titluPublic','Titlu public'],['descrierePublic','Descriere scurtă'],['afis','Afiș (link)'],['aprobatPublicare','Aprobat pentru publicare']
];
const PUBLIC_KEYS = ['vizibil','titluPublic','descrierePublic','afis','aprobatPublicare'];
const TIPURI_PRIVATE = ['Închiriere sală','Închiriază un film','Intern','Rezervare terasă'];
function defVizibil(tip) { return TIPURI_PRIVATE.includes(tip || '') || /^Blocaj/i.test(tip || '') ? 'Privat' : 'Public'; }
function vizOf(e) { return e.vizibil === 'Public' || e.vizibil === 'Privat' ? e.vizibil : defVizibil(e.tip); }
function pubTitle(e) { return shown(e.titluPublic) || shown(e.titlu); }
const DE_TURA = 'Omul de tură', ZILE_OPTIUNE = 10;
/* o opțiune nouă ține minim 10 zile, dar nu după ziua evenimentului */
function optMin(data) { const m = addDaysIso(S.data.now, ZILE_OPTIUNE); return data && data < m ? data : m; }
const MONTAJ_KEYS = ['montaj','demontaj','deschide','inchide','echipOrg','sprijinTehnic','configurare','contactTehnic','montajData','proba','acces'];
function dayN(d) { const p = String(d || '').split('-').map(Number); return p.length === 3 ? Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 864e5) : 0; }
function durMin(m) { m = Math.round(m); if (m <= 0) return ''; const h = Math.floor(m / 60), mi = m % 60; return [h && h + ' h', mi && mi + ' min'].filter(Boolean).join(' '); }
function shortDay(d) { const p = String(d || '').split('-').map(Number); if (p.length !== 3) return ''; const dt = new Date(p[0], p[1] - 1, p[2]); return RO_ZILE[dt.getDay()].slice(0, 3).toLowerCase() + ' ' + p[2] + ' ' + RO_LUNI[p[1] - 1].slice(0, 3); }
const ECHIP_OPTS = ['Vin cu tot echipamentul lor', 'Parțial: închiriază o parte de la noi', 'Nu: închiriază tot de la noi'];
const ECHIP_VECHI = { 'Da, tot': ECHIP_OPTS[0], 'Parțial': ECHIP_OPTS[1], 'Nu, folosesc ce avem': ECHIP_OPTS[2] };
const echipVal = v => ECHIP_VECHI[v] || v || '';
const SPRIJIN_OPTS = ['Nu: montează ei', 'Da: tehnician de la noi (cost suplimentar)'];
const areTehnician = v => /^Da/.test(v || '');
const inchiriaza = v => { const x = echipVal(v); return x === ECHIP_OPTS[1] || x === ECHIP_OPTS[2]; };
const CONFIG_OPTS = ['Scaune (teatru)', 'Mese (cabaret)', 'În picioare', 'Mixt', 'Altfel (vezi note)'];
function minOf(t) { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; }
function durTxt(a, b) {
  const x = minOf(a), y = minOf(b); if (x === null || y === null) return '';
  let d = y - x; if (d < 0) d += 1440; if (!d) return '';
  return (d >= 60 ? Math.floor(d / 60) + ' h' : '') + (d % 60 ? ' ' + (d % 60) + ' min' : '');
}
function occTxt(v) {
  const a = v.montaj || v.start, b = v.demontaj || v.sfarsit;
  if (!(v.montaj || v.demontaj) || !a || !b || minOf(a) === null || minOf(b) === null || minOf(v.start) === null) return '';
  const md = v.montajData && v.montaj && v.montajData < v.data ? v.montajData : '';
  const s = (md ? dayN(md) - dayN(v.data) : 0) * 1440 + minOf(a);
  let f = minOf(b)+Math.max(0,dayN(v.dataSfarsit||v.data)-dayN(v.data))*1440; if (f <= minOf(v.start)) f += 1440;
  const tot = durMin(f - s), pub = v.dataSfarsit&&v.dataSfarsit>v.data?'':durTxt(v.start, v.sfarsit);
  return tot ? `Sala ocupată ${md||v.dataSfarsit&&v.dataSfarsit>v.data ? shortDay(md||v.data) + ' ' + a + ' – ' + shortDay(v.dataSfarsit||v.data) + ' ' + b : a + '–' + b}: ${tot}${pub ? ' (cu public ' + pub + ')' : ''}. Se facturează tot intervalul.` : '';
}
function montajHtml(e) {
  if (!MONTAJ_KEYS.some(k => e[k] !== '' && e[k] != null)) return '';
  const dm = e.montajData && e.montaj ? '' : durTxt(e.montaj, e.start), dd = durTxt(e.sfarsit, e.demontaj);
  const r = [];
  if (e.montaj) r.push(['Montaj', `${e.montajData ? 'din ' + esc(shortDay(e.montajData)) + ', ' : ''}de la ${esc(e.montaj)}${dm ? ` <span class="hint">(${dm} înainte de început)</span>` : ''}`]);
  if (e.proba) r.push(['Probă de sunet', esc(e.proba)]);
  if (e.acces) r.push(['Acces public', 'de la ' + esc(e.acces)]);
  if (e.demontaj) r.push(['Demontaj', `până la ${esc(e.demontaj)}${dd ? ` <span class="hint">(${dd} după final)</span>` : ''}`]);
  const occ = occTxt(e); if (occ) r.unshift(['Sala ocupată', `<b>${occ.replace(/^Sala ocupată /, '')}</b>`]);
  r.push(['Montaj, de la noi', e.deschide ? esc(e.deschide) + ' <span class="hint">deschide, predă echipamentele, supraveghează</span>' : esc(DE_TURA) + ' <span class="hint">cine e pe grafic în ziua aceea</span>']);
  r.push(['Demontaj, de la noi', e.inchide ? esc(e.inchide) + ' <span class="hint">supraveghează, preia echipamentele, închide</span>' : esc(DE_TURA) + ' <span class="hint">cine e pe grafic în ziua aceea</span>']);
  if (e.echipOrg) r.push(['Echipament', esc(echipVal(e.echipOrg))]);
  if (inchiriaza(e.echipOrg) && shown(e.tehnic)) r.push(['De închiriat de la noi', esc(shown(e.tehnic))]);
  if (e.sprijinTehnic) r.push(['Sprijin tehnic', esc(e.sprijinTehnic)]);
  if (e.configurare && e.spatiu !== 'Sala mare') r.push(['Sala', esc(e.configurare)]);
  if (e.contactTehnic) r.push(['Tehnic organizator', esc(shown(e.contactTehnic))]);
  return `<div class="sec"><h4>Montaj și demontaj</h4><div class="kv">${r.map(([a, b]) => `<div>${a}</div><div>${b}</div>`).join('')}</div></div>`;
}
const MONEY = ['valoare','avans','pachetBar','consumBar'];
const lei = n => (Number(n) || 0).toLocaleString('ro-RO') + ' lei';
function isBlock(e) { return /^Blocaj/i.test(e.tip || ''); }
function readiness(e) {
  const crit = new Set((S.data.templates || []).filter(t => t.critica).map(t => t.cod));
  const ts = tasksOf(e.id).filter(t => crit.has(t.sablon) && t.stare !== 'Anulată');
  const late = ts.filter(t => t.stare !== 'Gata' && t.termen && t.termen < S.data.now).length;
  return { total: ts.length, gata: ts.filter(t => t.stare === 'Gata').length, late: late, list: ts };
}
/* ok = pregătit operațional; part = în pregătire, nimic întârziat; bad = o sarcină critică a trecut de termen sau evenimentul e mâine */
function readyState(e, r) {
  r = r || readiness(e);
  if (!r.total) return '';
  if (r.gata === r.total) return 'ok';
  return r.late || e.data <= addDaysIso(S.data.now, 1) ? 'bad' : 'part';
}
function readyBadge(e) {
  if (e._montaj || e.status === 'Anulat' || isBlock(e)) return '';
  const r = readiness(e); if (!r.total) return '';
  const cls = readyState(e, r);
  const txt = cls === 'ok' ? 'Pregătit' : cls === 'bad' && r.late ? 'Întârziat ' + r.gata + '/' + r.total : 'În pregătire ' + r.gata + '/' + r.total;
  return `<span class="ready ${cls}" title="Verificări critice: ${r.gata} din ${r.total} gata${r.late ? ', ' + r.late + ' trecute de termen' : ''}">${txt}</span>`;
}
function modsOf(e) { return String(e.module || '').split(',').map(x => x.trim()).filter(x=>x&&!TECH_MODES.includes(x)); }
function technicalModeOptions(value){return (value?'':'<option value="">De clarificat (configurație existentă)</option>')+Object.entries(TECH_LABELS).map(([k,label])=>'<option value="'+esc(k)+'" '+(k===value?'selected':'')+'>'+esc(label)+'</option>').join('');}
function modName(c) { const m = (S.data.modules || []).find(x => x.cod === c); return m ? m.nume : c; }
function tasksOf(id) { const e=S.data.events.find(x=>x.id===id); return (S.data.tasks || []).filter(t => t.eventId === id || (e?.productionId && t.productionId===e.productionId&&techApplicable(e,t))); }
function riderOf(id) { return (S.data.rider || []).filter(r => r.eventId === id); }
function taskLate(t) { return isOpenTask(t) && t.termen && t.termen < S.data.now; }
function mergeById(arr, items) { (items || []).forEach(it => { const i = arr.findIndex(x => x.id === it.id); if (i >= 0) arr[i] = it; else arr.push(it); }); }

function openDetail(id) {
  const e = S.data.events.find(x => x.id === id);
  if (!e) return;
  const rows = FIELDS.filter(([k]) => !MONTAJ_KEYS.includes(k) && !PUBLIC_KEYS.includes(k) && !(k === 'tehnic' && inchiriaza(e.echipOrg)) && e[k] !== '' && e[k] != null).map(([k, l]) => {
    let v = k==='optiunePana'&&isHold(e)?holdLabel(e):(k === 'data' || k === 'dataSfarsit' || k === 'optiunePana') ? longDate(e[k]) : shown(e[k]);
    if (MONEY.includes(k)) v = lei(e[k]);
    return `<div>${esc(l)}</div><div>${esc(v)}</div>`;
  }).join('');
  openSheet(`<h3>${esc(shown(e.titlu))}</h3><div class="kv">${rows}</div>
    ${dossierHtml(e)}
    <div class="stamp">Adăugat de ${esc(nameOf(e.creatDe))} la ${esc(e.creatLa)}${e.modificatLa && e.modificatLa !== e.creatLa ? '<br>Modificat de ' + esc(nameOf(e.modificatDe)) + ' la ' + esc(e.modificatLa) : ''}<br>ID ${esc(e.id)}</div>
    <div class="actions">
      <button class="btn pri" id="dEdit">Editează</button>
      <button class="btn sec" id="dDup">Duplică</button>
      <button class="btn sec" id="dLink">Copiază linkul</button>
      <button class="btn warn" id="dArch">Arhivează</button>
      <button class="btn sec" id="dClose">Închide</button>
    </div>`);
  $('dEdit').onclick = () => openForm(e);
  $('dLink').onclick = () => copyText(eventLink(e.id), 'Linkul fișei e copiat. Îl poți trimite pe WhatsApp sau email.');
  $('dDup').onclick = () => { const c = Object.assign({}, e); delete c.id; c.status = 'Opțiune'; c.optiunePana = ''; ['spectatoriReali','consumBar','feedback','bilVandute','aprobatPublicare','valoare','avans','pachetBar','sharedContractId'].forEach(k => c[k] = ''); openForm(null, c); };
  $('dArch').onclick = () => {
    if (!confirm('Arhivezi „' + shown(e.titlu) + '”? Dispare din calendar, dar rămâne în Sheet.')) return;
    call('archiveEvent', [e.id, e.modificatLa], r => {
      if (r.staleEdit) { replaceEvent(r.current); toast('Între timp evenimentul a fost modificat. Verifică și încearcă din nou.', 4500); openDetail(id); return; }
      if (r.error) return toast(r.message || r.error, 7000);
      mergeById(S.data.tasks, r.tasks);
      S.data.events = S.data.events.filter(x => x.id !== id); closeSheet(); render(); toast('Arhivat');
    });
  };
  $('dClose').onclick = closeSheet;
  bindDossier(e);
}

/* ---------- dosarul evenimentului: module, sarcini, rider, rezultat ---------- */
function dossierHtml(e) {
  const mods = modsOf(e);
  const tasks = tasksOf(e.id).filter(t => t.stare !== 'Anulată').sort((a, b) => (a.termen || '9').localeCompare(b.termen || '9'));
  const done = tasks.filter(t => t.stare === 'Gata').length;
  const rider = riderOf(e.id);
  let h = '';
  h += montajHtml(e);
  h += publicHtml(e);
  const rd = readiness(e);
  if (rd.total && !isBlock(e)) h += `<div class="sec"><h4>Pregătire operațională <small>${rd.gata} din ${rd.total} verificări critice${rd.late ? ' · ' + rd.late + ' întârziate' : ''}</small></h4>` +
    rd.list.map(t => { const done = ['Gata','Nu se aplică'].includes(t.stare); const late = !done && t.termen && t.termen < S.data.now; return `<div class="chk ${done ? 'ok' : late ? 'no' : 'wait'}"><i>${done ? '✓' : late ? '!' : '·'}</i><span>${esc(shown(t.sarcina))}${!done ? ' · ' + esc(t.responsabil || 'fără responsabil') + (t.termen ? ' · ' + (late ? 'întârziată, termen ' : 'termen ') + esc(shortDay(t.termen)) : '') : ''}</span></div>`; }).join('') +
    (rd.gata < rd.total ? '<div class="hint">Evenimentul nu e gata pentru accesul publicului până nu sunt bifate toate.</div>' : '') + `</div>`;
  h += `<div class="sec"><h4>Necesar logistic <small><a href="#" id="modsEdit">modifică</a></small></h4><div class="mods" id="modsView" style="cursor:pointer">${mods.map(c => `<span class="mod on">${esc(modName(c))}</span>`).join('') || '<span class="mod">Nimic bifat. Apasă ca să alegi.</span>'}</div></div>`;
  h += `<div class="sec"><h4>Sarcini <small>${done} din ${tasks.length} gata</small></h4>`;
  h += tasks.map(t => taskHtml(t, false)).join('') || '<div class="hint">Nicio sarcină încă. Bifează necesarul logistic (Editează) sau adaugă una de mână.</div>';
  h += `<div id="taskAddBox"></div><button class="mini" id="taskAddBtn">+ Sarcină</button></div>`;
  if ((mods.includes('tehnic')&&customTech(e)) || rider.length) {
    const act = rider.filter(r => r.stare !== 'Anulat');
    const cost = act.reduce((a, r) => a + (Number(r.cost) || 0), 0), pret = act.reduce((a, r) => a + (Number(r.pret) || 0), 0);
    h += `<div class="sec"><h4>Rider tehnic <small>${act.length === 1 ? "1 echipament" : act.length + " echipamente"}</small></h4>`;
    h += rider.map(r => `<div class="rid ${r.stare === 'Anulat' ? 'cancel' : ''}" data-rid="${esc(r.id)}"><div class="top"><b>${esc(shown(r.echipament))}${r.cantitate ? ' × ' + esc(r.cantitate) : ''}</b><span class="badge b-Confirmat">${esc(r.stare)}</span></div>
      <div class="sub">${esc(r.sursa)}${r.partener ? ' · ' + esc(shown(r.partener)) : ''}${S.data.user.finance?' · cost '+lei(r.cost)+' · preț '+lei(r.pret)+' · marjă '+lei((Number(r.pret)||0)-(Number(r.cost)||0)):''}</div></div>`).join('');
    h += `<div id="riderBox"></div>${customTech(e)?'<button class="mini" id="riderAddBtn">+ Echipament</button>':''}`;
    if (act.length && S.data.user.finance) h += `<div class="tot" style="margin-top:8px"><div>Cost la noi</div><div>${lei(cost)}</div><div>Preț Organizator</div><div>${lei(pret)}</div><div class="sum">Marjă rider</div><div class="sum ${pret - cost < 0 ? 'neg' : ''}">${lei(pret - cost)}</div></div>`;
    h += `</div>`;
  }
  if(S.data.user.finance) h += resultHtml(e);
  return h;
}

function publicHtml(e) {
  if (isBlock(e) || e.status === 'Anulat') return '';
  const v = vizOf(e);
  if (v === 'Privat') return `<div class="sec"><h4>Program public</h4><div class="hint">Privat. Nu apare pe site, în ziar-meniu sau pe ecrane.</div></div>`;
  const lips = [!shown(e.descrierePublic) && 'descrierea', !shown(e.afis) && 'afișul', modsOf(e).includes('bilete') && !shown(e.bilLink) && 'linkul de bilete'].filter(Boolean);
  const st = e.aprobatPublicare === 'DA' ? '<span class="ready ok">Aprobat pentru publicare</span>' : '<span class="ready part">De aprobat</span>';
  return `<div class="sec"><h4>Program public ${st}</h4><div class="kv">
    <div>Titlu public</div><div>${esc(pubTitle(e))}</div>
    ${shown(e.descrierePublic) ? `<div>Descriere</div><div>${esc(shown(e.descrierePublic))}</div>` : ''}
    ${safeHttps(e.afis) ? `<div>Afiș</div><div><a href="${esc(shown(e.afis))}" target="_blank" rel="noopener">deschide</a></div>` : ''}
    ${safeHttps(e.bilLink) ? `<div>Bilete</div><div><a href="${esc(shown(e.bilLink))}" target="_blank" rel="noopener">link</a></div>` : ''}
  </div>${lips.length ? `<div class="hint">Mai lipsește ${lips.join(', ')}.</div>` : ''}</div>`;
}

function resultHtml(e) {
  const act = riderOf(e.id).filter(r => r.stare !== 'Anulat');
  const cost = act.reduce((a, r) => a + (Number(r.cost) || 0), 0), pret = act.reduce((a, r) => a + (Number(r.pret) || 0), 0);
  const valoare = Number(e.valoare) || 0;
  const peste = e.consumBar !== '' && e.consumBar != null ? Math.max(0, (Number(e.consumBar) || 0) - (Number(e.pachetBar) || 0)) : 0;
  if (!valoare && !pret && !cost && !peste) return '';
  const total = valoare + pret + peste - cost;
  return `<div class="sec"><h4>Rezultat <small>estimat din ce e trecut</small></h4><div class="tot">
    <div>Valoare contract</div><div>${lei(valoare)}</div>
    ${pret ? `<div>Servicii tehnice refacturate</div><div>${lei(pret)}</div>` : ''}
    ${peste ? `<div>Bar peste pachet</div><div>${lei(peste)}</div>` : ''}
    ${cost ? `<div>Cost echipamente</div><div class="neg">− ${lei(cost)}</div>` : ''}
    <div class="sum">Rezultat</div><div class="sum ${total < 0 ? 'neg' : ''}">${lei(total)}</div>
  </div><div class="hint">Fără personal, consumabile și utilități. Avans contractual, neconfirmat: ${lei(e.avans)}.</div></div>`;
}

function taskHtml(t, withEvent) {
  const ev = withEvent ? S.data.events.find(x => x.id === t.eventId) : null;
  const cls = t.stare === 'Gata' ? 'done' : (t.stare === 'Anulată' ? 'cancel' : (taskLate(t) ? 'late' : ''));
  const when = t.termen ? (t.termen === S.data.now ? 'azi' : shortDate(t.termen)) : 'fără termen';
  return `<div class="task ${cls}"><input type="checkbox" data-task="${esc(t.id)}" ${t.stare === 'Gata' ? 'checked' : ''} ${t.stare === 'Anulată' ? 'disabled' : ''}>
    <div class="tt"><b>${esc(shown(t.sarcina))}</b>
    <div class="tm">${esc(t.responsabil || 'fără responsabil')} · termen <span class="d">${esc(when)}</span>${ev ? ` · <a href="#" data-open="${esc(ev.id)}">${esc(shown(ev.titlu))}, ${esc(shortDate(ev.data))}</a>` : ''}</div></div></div>`;
}

function bindTaskChecks(root, after) {
  root.querySelectorAll('[data-task]').forEach(cb => cb.onchange = () => {
    const id = cb.dataset.task, gata = cb.checked;
    call('taskUpdate', [id, { stare: gata ? 'Gata' : 'De făcut' }], r => {
      if (r.error) return toast(r.error, 4000);
      mergeById(S.data.tasks, [r.task]);
      if (r.event) { replaceEvent(r.event); toast('Gata. Opțiunea e prelungită până ' + shortDay(r.event.optiunePana), 4000); }
      else toast(gata ? 'Gata' : 'Redeschisă');
      after();
    });
  });
  root.querySelectorAll('[data-open]').forEach(a => a.onclick = ev => { ev.preventDefault(); openDetail(a.dataset.open); });
}

function bindDossier(e) {
  const reopen = () => { render(); openDetail(e.id); };
  const toEdit = ev => { ev.preventDefault(); openForm(e); setTimeout(() => { const b = $('modsBox'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 50); };
  $('modsEdit').onclick = toEdit; $('modsView').onclick = toEdit;
  bindTaskChecks($('sheet'), reopen);
  $('taskAddBtn').onclick = () => {
    $('taskAddBtn').style.display = 'none';
    $('taskAddBox').innerHTML = `<div class="inl"><label style="margin-top:0">Ce trebuie făcut</label><input id="ta_s">
      <div class="row2"><div><label>Responsabil</label><select id="ta_r">${opts(S.data.lists.responsabili, e.responsabil, '—')}</select></div>
      <div><label>Termen</label><input id="ta_t" type="date" value="${esc(e.data)}"></div></div>
      <div class="actions"><button class="btn pri" id="ta_ok">Adaugă sarcina</button></div></div>`;
    $('ta_s').focus();
    $('ta_ok').onclick = () => call('taskAdd', [{ eventId: e.id, sarcina: $('ta_s').value, responsabil: $('ta_r').value, termen: $('ta_t').value }], r => {
      if (r.error) return toast(r.error, 4000);
      mergeById(S.data.tasks, [r.task]); reopen(); toast('Sarcină adăugată');
    });
  };
  const rb = $('riderAddBtn');
  if (!rb) return;
  const form = (r) => {
    r = r || { sursa: 'În casă', stare: 'Cerut' };
    rb.style.display = 'none';
    const num = v => esc(v === '' || v == null ? '' : v);
    $('riderBox').innerHTML = `<div class="inl"><label style="margin-top:0">Echipament</label><input id="ri_e" value="${esc(shown(r.echipament || ''))}" placeholder="ex. Mixer digital 32 canale">
      <div class="row2"><div><label>Cantitate</label><input id="ri_q" inputmode="numeric" value="${num(r.cantitate)}"></div>
      <div><label>Stare</label><select id="ri_st">${opts(['Cerut','Confirmat','Livrat','Montat','Anulat'], r.stare)}</select></div></div>
      <div class="row2"><div><label>Sursă</label><select id="ri_s">${opts(['În casă','Partener'], r.sursa)}</select></div>
      <div><label>Partener</label><input id="ri_p" value="${esc(shown(r.partener || ''))}"></div></div>
      <div class="row2"><div class="finance-only"><label>Cost la noi (lei)</label><input id="ri_c" inputmode="decimal" value="${num(r.cost)}"></div>
      <div class="finance-only"><label>Preț Organizator (lei)</label><input id="ri_pr" inputmode="decimal" value="${num(r.pret)}"></div></div>
      <label>Note</label><input id="ri_n" value="${esc(shown(r.note || ''))}">
      <div class="actions"><button class="btn pri" id="ri_ok">${r.id ? 'Salvează' : 'Adaugă'}</button><button class="btn sec" id="ri_x">Renunță</button></div></div>`;
    $('ri_x').onclick = () => openDetail(e.id);
    $('ri_ok').onclick = () => call('riderSave', [{ id: r.id, expectedModified:r.modificatLa, eventId: e.id, echipament: $('ri_e').value, cantitate: $('ri_q').value, stare: $('ri_st').value,
      sursa: $('ri_s').value, partener: $('ri_p').value, cost: $('ri_c').value, pret: $('ri_pr').value, note: $('ri_n').value }], res => {
      if (res.error) return toast(res.error, 4000);
      mergeById(S.data.rider, [res.row]); openDetail(e.id); toast('Rider salvat');
    });
    $('riderBox').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  rb.onclick = () => form(null);
  $('sheet').querySelectorAll('[data-rid]').forEach(d => d.onclick = () => form(S.data.rider.find(x => x.id === d.dataset.rid)));
}

/* ---------- tab Sarcini ---------- */
function renderTasks() {
  const me = S.data.user && S.data.user.name;
  const live = new Set(S.data.events.map(e => e.id));
  let list = (S.data.tasks || []).filter(t => t.stare === 'De făcut' && operationalTaskInScope(t,S.data.events,S.data.now));
  if (S.taskScope !== 'toti') list = list.filter(t => t.responsabil === me);
  else if (S.resp) list = list.filter(t => t.responsabil === S.resp);
  list.sort((a, b) => (a.termen || '9').localeCompare(b.termen || '9'));
  const t = S.data.now, week = addDaysIso(t, 7);
  const groups = [['Întârziate', x => x.termen && x.termen < t], ['Azi', x => x.termen === t],
    ['În următoarele 7 zile', x => x.termen > t && x.termen <= week], ['Mai târziu', x => !x.termen || x.termen > week]];
  let h = `<div class="mods" style="margin-bottom:12px"><span class="mod ${S.taskScope !== 'toti' ? 'on' : ''}" data-scope="eu">Ale mele (${esc(me || '')})</span><span class="mod ${S.taskScope === 'toti' ? 'on' : ''}" data-scope="toti">Toată echipa</span></div>`;
  groups.forEach(([name, fn]) => {
    const g = list.filter(fn);
    if (g.length) h += `<div class="dayhead"><span>${name}</span><span class="hint">${g.length}</span></div>` + g.map(x => taskHtml(x, true)).join('');
  });
  if (!list.length) h += '<div class="empty">Nicio sarcină deschisă.</div>';
  $('view').innerHTML = '<div class="narrow">' + h + '</div>';
  $('view').querySelectorAll('[data-scope]').forEach(b => b.onclick = () => { S.taskScope = b.dataset.scope; renderTasks(); });
  bindTaskChecks($('view'), renderTasks);
}

function opts(list, val, empty) {
  return (empty ? `<option value="">${esc(empty)}</option>` : '') +
    list.map(x => `<option ${x === val ? 'selected' : ''}>${esc(x)}</option>`).join('') +
    (val && !list.includes(val) ? `<option selected>${esc(val)}</option>` : '');
}

function openForm(e, prefill) {
  const isNew = !e;
  const v = Object.assign({ status: 'Opțiune', data: S.selDay || S.data.now }, prefill || {}, e || {});
  const L = S.data.lists;
  const f = k => esc(shown(v[k]));
  const hasLog = ['participanti','valoare','avans','bar'].some(k => v[k] !== '' && v[k] != null);
  openSheet(`<h3>${isNew ? 'Eveniment nou' : 'Editează evenimentul'}</h3>
    <label>Titlu *</label><input id="f_titlu" value="${f('titlu')}" placeholder="ex. Concert Compact">
    <div class="row2">
      <div><label>Data de început *</label><input id="f_data" type="date" value="${f('data')}"></div>
      <div><label>Data de sfârșit</label><input id="f_dataSfarsit" type="date" lang="ro" min="${f('data')}" value="${f('dataSfarsit')||f('data')}"></div>
    </div>
    <p class="hint" id="f_multiHint" hidden>Sala este rezervată continuu, inclusiv noaptea, până la data și ora de sfârșit.</p>
    <label>Spațiu *</label><select id="f_spatiu">${opts(L.spatii.map(s => s.name), v.spatiu, 'Alege…')}</select>
    <div class="row2">
      <div><label>Ora început *</label><input id="f_start" type="time" value="${f('start')}"></div>
      <div><label>Ora sfârșit</label><input id="f_sfarsit" type="time" value="${f('sfarsit')}"></div>
    </div>
    <div class="row2">
      <div><label>Tip</label><select id="f_tip">${opts(L.tipuri, v.tip, '—')}</select></div>
      <div><label>Status</label><select id="f_status">${L.statusuri.concat(L.statusuri.includes(v.status) ? [] : [v.status]).map(x => `<option value="${esc(x)}" ${x === v.status ? 'selected' : ''}>${esc(x === 'Opțiune' ? 'Opțiune (propusă, neconfirmată)' : x)}</option>`).join('')}</select></div>
    </div>
    <label for="f_participanti">Număr persoane estimate</label><input id="f_participanti" type="number" min="0" step="1" value="${f('participanti')}" placeholder="Necunoscut"><div class="hint">Estimare pentru pregătirea și personalul barului; actualizează când ai informații noi.</div>
    <div class="box">
      <div class="boxh">Orar tehnic, montaj și demontaj</div>
      <label for="f_technicalMode">Necesar tehnic</label><select id="f_technicalMode" ${e&&!S.data.user.manager&&e.responsabil!==S.data.user.name?'disabled':''}>${technicalModeOptions(technicalMode(v)||(isNew||isHold(v)?'fara_tehnic':''))}</select><div class="hint">Basic: pregătește kitul omul de tură. Echipamente solicitate: rider și suport tehnic. Echipament propriu: coordonarea accesului și montajului. Siguranța rămâne obligatorie.</div>
      <div class="row2">
        <div><label>Vin la montaj de la</label><input id="f_montaj" type="time" value="${f('montaj')}"></div>
        <div><label>Montaj din ziua (dacă e mai devreme)</label><input id="f_montajData" type="date" value="${f('montajData')}"></div>
      </div>
      <div class="row2">
        <div><label>Probă de sunet</label><input id="f_proba" type="time" value="${f('proba')}"></div>
        <div><label>Acces public de la</label><input id="f_acces" type="time" value="${f('acces')}"></div>
      </div>
      <div class="row2">
        <div><label>Demontaj gata până la</label><input id="f_demontaj" type="time" value="${f('demontaj')}"></div>
        <div></div>
      </div>
      <div class="hint" id="durHint"></div>
      <div class="row2">
        <div><label>Om de la noi la montaj</label><select id="f_deschide">${opts([DE_TURA].concat(L.responsabili), v.deschide || DE_TURA)}</select></div>
        <div><label>Om de la noi la demontaj</label><select id="f_inchide">${opts([DE_TURA].concat(L.responsabili), v.inchide || DE_TURA)}</select></div>
      </div>
      <label>Echipament</label><select id="f_echipOrg">${opts(ECHIP_OPTS, echipVal(v.echipOrg), '—')}</select>
      <div id="tehBox"><label id="tehLbl">Ce închiriază de la noi</label><textarea id="f_tehnic" rows="3" placeholder="ex. 2 microfoane wireless, proiector, 4 monitoare de scenă, mixer">${f('tehnic')}</textarea>
        <div class="hint">Lista ajunge la omul de la montaj în brief, ca să pregătească echipamentele din timp.</div></div>
      <label>Sprijin tehnic la montaj</label><select id="f_sprijinTehnic">${opts(SPRIJIN_OPTS, v.sprijinTehnic, '—')}</select>
      <div class="hint" id="tehCost" style="display:none">Tehnicianul nostru înseamnă cost de om: include-l în Valoare și în contract, separat de chiria echipamentelor.</div>
      <label>Responsabil probă de sunet</label><select id="f_probaResponsabil">${opts(L.responsabili, v.probaResponsabil, "—")}</select><div id="configurareBox"><label>Configurare sală</label><select id="f_configurare">${opts(CONFIG_OPTS, v.configurare, '—')}</select></div>
      <label>Contact tehnic organizator (nume, telefon)</label><input id="f_contactTehnic" value="${f('contactTehnic')}" placeholder="omul lor de sunet / lumini">
    </div>
    <div id="optBox"><label>Rezervare temporară valabilă până la</label><input id="f_optiunePana" type="date" value="${f('optiunePana')}"><div class="hint">Minim ${ZILE_OPTIUNE} zile. Nu se anulează singură: cu 3 zile înainte de termen responsabilul primește mail să confirme cu clientul, și tot așa zilnic până se decide.</div></div>
    <input type="hidden" id="f_productionId" value="${f('productionId')}"><label>Responsabil</label><select id="f_responsabil">${opts(L.responsabili, v.responsabil, '—')}</select>
    <div class="row2">
      <div><label>Client / organizator</label><input id="f_client" value="${f('client')}" placeholder="firma sau persoana"></div>
      <div><label>Persoană de contact</label><input id="f_contact" value="${f('contact')}" placeholder="nume, telefon, email"></div>
    </div>
    <label>Contact adus de</label><input id="f_adusDe" list="adusList" value="${f('adusDe')}" placeholder="cine a adus clientul (alege sau scrie un nume)" autocomplete="off">
    <datalist id="adusList">${L.responsabili.map(x => `<option value="${esc(x)}">`).join('')}</datalist>

    <label>Necesar logistic</label>
    <div class="mods" id="modsBox">${(S.data.modules || []).map(m => `<label class="mod"><input type="checkbox" value="${esc(m.cod)}" ${modsOf(v).includes(m.cod) ? 'checked' : ''}>${esc(m.nume)}</label>`).join('')}</div>
    <div class="hint">${(S.data.modules || []).length ? `Fiecare bifă creează sarcinile oamenilor implicați. Concession se bifează singur peste ${esc(L.pragConcession)} de spectatori în ${esc(L.spatiuConcession)}.` : 'Lista de module nu s-a încărcat. Motorul din Apps Script trebuie actualizat.'}</div>
    <div id="barBox"><label>Bar: interval</label><input id="f_barInterval" value="${f('barInterval')}" placeholder="ex. 18:00–23:00"></div>
    <div id="bilBox"><div class="row2"><div><label>Bilete: platformă</label><input id="f_bilPlatforma" value="${f('bilPlatforma')}" placeholder="Eventbook, iaBilet…"></div>
      <div><label>Capacitate</label><input id="f_capacitate" inputmode="numeric" value="${f('capacitate')}"></div></div>
      <div class="row2"><div><label>Bilete: link</label><input id="f_bilLink" value="${f('bilLink')}"></div>
      <div><label>Bilete vândute</label><input id="f_bilVandute" inputmode="numeric" value="${f('bilVandute')}"></div></div></div>
    <div id="fOtherBox"><label for="f_note">Altele · Observații și cerințe speciale</label><textarea id="f_note" rows="4" placeholder="Solicitări speciale, particularități, promoții sau alte informații utile echipei…">${f('note')}</textarea><div class="hint">Opțional · Informații interne, nepublice.</div></div>
    <details id="pubDet" ${v.titluPublic || v.descrierePublic || v.afis || v.aprobatPublicare ? 'open' : ''}><summary>Program public (site, ziar-meniu, ecrane)</summary>
      <div class="row2">
        <div><label>Vizibil</label><select id="f_vizibil">${opts(['Public','Privat'], v.vizibil || defVizibil(v.tip))}</select></div>
        <div id="aprBox"><label>Aprobat pentru publicare</label><select id="f_aprobatPublicare"><option value="">Nu încă</option><option value="DA" ${v.aprobatPublicare === 'DA' ? 'selected' : ''}>Da, poate fi publicat</option></select></div>
      </div>
      <div id="pubBox">
        <label>Titlu public (dacă diferă de titlul intern)</label><input id="f_titluPublic" value="${f('titluPublic')}" placeholder="cum apare pe site și pe afiș">
        <label>Descriere scurtă (2–3 rânduri)</label><textarea id="f_descrierePublic" rows="3">${f('descrierePublic')}</textarea>
        <label>Afiș (link Drive sau imagine)</label><input id="f_afis" value="${f('afis')}" placeholder="https://…">
        <div class="hint">Dacă modifici titlul, data, ora, spațiul, descrierea, afișul sau linkul de bilete după aprobare, aprobarea se anulează și trebuie dată din nou.</div>
      </div>
    </details>
    <details class="finance-section" ${hasLog ? 'open' : ''}><summary>Bani și logistică</summary>
      <div class="row2">
        <div><label>Valoare conform contractului (lei)</label><input id="f_valoare" inputmode="decimal" value="${f('valoare')}"><div class="hint" id="occHint2"></div></div>
        <div><label>Avans contractual (lei)</label><input id="f_avans" inputmode="decimal" value="${f('avans')}"><div class="hint">Nu reprezintă încasare. Contabilitatea confirmă separat.</div></div>
      </div>
      <label>Pachet bar inclus pentru Organizator (lei)</label><input id="f_pachetBar" inputmode="decimal" value="${f('pachetBar')}">
      <label>Bar și consum</label><textarea id="f_bar">${f('bar')}</textarea>
    </details>
    ${!isNew ? `<details ${['spectatoriReali','consumBar','feedback'].some(k => v[k] !== '' && v[k] != null) ? 'open' : ''}><summary>După eveniment</summary>
      <div class="row2"><div><label>Spectatori reali</label><input id="f_spectatoriReali" inputmode="numeric" value="${f('spectatoriReali')}"></div>
      <div><label>Consum bar realizat (lei)</label><input id="f_consumBar" inputmode="decimal" value="${f('consumBar')}"></div></div>
      <label>Feedback client</label><textarea id="f_feedback">${f('feedback')}</textarea></details>` : ''}
    ${isNew ? `<details><summary>Se repetă</summary>
      <div class="row2">
        <div><label>Cum</label><select id="r_mode">
          <option value="">Nu se repetă</option>
          <option value="saptamanal">Săptămânal</option>
          <option value="doua">La 2 săptămâni</option>
          <option value="lunar_zi">Lunar, aceeași dată</option>
          <option value="lunar_pozitie">Lunar, aceeași zi a săptămânii (ex. prima luni)</option>
        </select></div>
        <div><label>De câte ori, în total</label><input id="r_count" type="number" min="1" max="52" value="4"></div>
      </div></details>` : ''}
    <div class="actions">
      <button class="btn pri" id="fSave">${isNew ? 'Adaugă' : 'Salvează'}</button>
      <button class="btn sec" id="fCancel">Renunță</button>
    </div>`);
  $('fCancel').onclick = () => isNew ? closeSheet() : openDetail(e.id);
  $('fSave').onclick = () => submit(e, false);
  bindOptBox();
  bindMods(isNew, v);
  bindPublic(isNew, v);
  const tehSync = () => { const ok = inchiriaza($('f_echipOrg').value); $('tehBox').style.display = ok || $('f_tehnic').value.trim() ? '' : 'none'; $('tehLbl').textContent = ok ? 'Ce închiriază de la noi' : 'Necesar tehnic'; };
  $('f_echipOrg').addEventListener('change', tehSync); tehSync();
  const costSync = () => { $('tehCost').style.display = areTehnician($('f_sprijinTehnic').value) ? '' : 'none'; };
  $('f_sprijinTehnic').addEventListener('change', costSync); costSync();
}
function bindPublic(isNew, v) {
  let manual = !!v.vizibil;
  const sync = () => { const pub = $('f_vizibil').value === 'Public'; $('pubBox').style.display = pub ? '' : 'none'; $('aprBox').style.visibility = pub ? '' : 'hidden'; };
  $('f_vizibil').onchange = () => { manual = true; sync(); };
  $('f_tip').addEventListener('change', () => { if (!manual) { $('f_vizibil').value = defVizibil($('f_tip').value); sync(); } });
  sync();
}
function bindMods(isNew, v) {
  const L = S.data.lists, box = $('modsBox');
  if (!box) return;
  let touched = !isNew || modsOf(v).length > 0, concManual = false;
  const cb = c => box.querySelector('input[value="' + c + '"]');
  const paint = () => {
    box.querySelectorAll('.mod').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
    const on = c => cb(c) && cb(c).checked;
    $('barBox').style.display = on('bar') ? '' : 'none';
    $('bilBox').style.display = on('bilete') ? '' : 'none';
  };
  const conc = () => {
    if (concManual || !cb('concession')) return;
    const n = Number(String($('f_participanti').value).replace(/\s/g, '')) || 0;
    if ($('f_spatiu').value === L.spatiuConcession && n >= Number(L.pragConcession)) { cb('concession').checked = true; paint(); }
  };
  box.querySelectorAll('input').forEach(i => i.onchange = () => { touched = true; if (i.value === 'concession') concManual = true; paint(); });
  $('f_tip').onchange = () => {
    if (touched) return;
    const tip = $('f_tip').value;
    (S.data.modules || []).forEach(m => { if (cb(m.cod)) cb(m.cod).checked = m.tipuri.includes(tip); });
    paint(); conc();
  };
  $('f_participanti').oninput = conc;
  const dur = () => {
    const md = $('f_montajData').value && $('f_montajData').value < $('f_data').value;
    const a = md ? '' : durTxt($('f_montaj').value, $('f_start').value), b = durTxt($('f_sfarsit').value, $('f_demontaj').value);
    const occ = occTxt({ montaj: $('f_montaj').value, demontaj: $('f_demontaj').value, start: $('f_start').value, sfarsit: $('f_sfarsit').value, data: $('f_data').value, dataSfarsit:$('f_dataSfarsit').value, montajData: $('f_montajData').value });
    $('durHint').textContent = [a && 'Montaj: ' + a + ' înainte de început', b && 'Demontaj: ' + b + ' după final', occ].filter(Boolean).join(' · ');
    if ($('occHint2')) $('occHint2').textContent = occ;
    if (($('f_montaj').value || $('f_demontaj').value) && cb('montaj') && !cb('montaj').checked) { cb('montaj').checked = true; paint(); }
  };
  ['f_montaj','f_demontaj','f_start','f_sfarsit','f_montajData','f_data','f_dataSfarsit'].forEach(id => $(id).addEventListener('input', dur));
  dur();
  const syncConfigurare = () => { const main=$('f_spatiu').value==='Sala mare'; $('configurareBox').hidden=main; $('f_configurare').disabled=main; };
  $('f_spatiu').onchange = () => { conc(); syncConfigurare(); };
  syncConfigurare();
  paint();
}
function bindOptBox() {
  const sync = () => {
    const on = $('f_status').value === 'Opțiune';
    $('optBox').style.display = on ? '' : 'none';
    if (on && (!$('f_optiunePana').value || auto)) { $('f_optiunePana').value = optMin($('f_data').value); auto = true; }
  };
  let auto = false;
  $('f_optiunePana').addEventListener('input', () => auto = false);
  $('f_data').addEventListener('input', () => { if (auto) sync(); });
  bindEndDate('f_data','f_dataSfarsit','f_multiHint');
  $('f_status').onchange = sync; sync();
}

function bindEndDate(startId,endId,hintId){
 const start=$(startId),end=$(endId),hint=$(hintId);let prior=start.value;
 const refresh=()=>{end.min=start.value;if(hint)hint.hidden=!end.value||end.value<=start.value;};
 start.addEventListener('input',()=>{if(!end.value||end.value===prior)end.value=start.value;prior=start.value;refresh();});
 end.addEventListener('input',refresh);refresh();
}
function readForm(e) {
  const o = e ? { id: e.id } : {};
  FIELDS.forEach(([k]) => { const el = $('f_' + k); if (el) o[k] = el.value; });
  ['start','sfarsit','montaj','demontaj','proba','acces'].forEach(k => { if (o[k] !== undefined) { const n = normTime(o[k]); o[k] = n === null ? o[k] : n; } });
  o.titlu = $('f_titlu').value;
  if ($('modsBox')) o.module = Array.from($('modsBox').querySelectorAll('input:checked')).map(i => i.value).join(',');
  if($('f_technicalMode'))o.module=withTechnicalMode(o.module,$('f_technicalMode').value);
  if (o.status !== 'Opțiune') o.optiunePana = '';
  if (o.vizibil === 'Privat') o.aprobatPublicare = '';
  if (!o.montaj) o.deschide = '';
  if (!o.demontaj) o.inchide = '';
  return o;
}

function submit(e, force) {
  const input = readForm(e);
  if (!input.titlu.trim()) return toast('Lipsește titlul.');
  if (!input.data) return toast('Alege data.');
  if(input.dataSfarsit&&input.dataSfarsit<input.data)return toast('Data de sfârșit nu poate preceda începutul.');
  if(input.dataSfarsit>input.data&&!input.sfarsit)return toast('Completează ora de sfârșit pentru evenimentul de mai multe zile.');
  if (!input.spatiu) return toast('Alege spațiul.');
  if (!input.start) return toast('Lipsește ora de început.');
  if(input.participanti!==''&&estimatedPeople(input)===null)return toast('Introdu un număr întreg, pozitiv sau zero, de persoane estimate.');
  const badT = ['start','sfarsit','montaj','demontaj','proba','acces'].find(k => input[k] && !actualTime(input[k]));
  if (badT) return toast('Verifică ora „' + input[badT] + '”. Scrie de forma 19:30.', 4000);
  if (input.status === 'Opțiune' && (!e || e.status !== 'Opțiune') && (!input.optiunePana || input.optiunePana < optMin(input.data))) {
    input.optiunePana = optMin(input.data); if ($('f_optiunePana')) $('f_optiunePana').value = input.optiunePana;
    toast('Rezervarea ține minim ' + ZILE_OPTIUNE + ' zile: până ' + shortDay(input.optiunePana) + '.', 3500);
  }
  const o = { force: !!force, reason: typeof force === 'string' ? force : '' };
  if (e) o.expectedModified = e.modificatLa;
  else if ($('r_mode') && $('r_mode').value) o.repeat = { mode: $('r_mode').value, count: Number($('r_count').value) || 1, financeScope: $('r_financeScope')?.value || '' };
  submit._last = { e: e, input: input, repeat: o.repeat };
  call('saveEvent', [input, o], r => {
    if (r.error) return toast(r.message || r.error, 7000);
    if (r.staleEdit) {
      replaceEvent(r.current);
      toast('Între timp ' + nameOf(r.current.modificatDe) + ' a modificat evenimentul. Am încărcat versiunea nouă; refă modificarea.', 6000);
      return openForm(r.current);
    }
    if (r.needsConfirm) return showConflicts(r.conflicts, e);
    if (r.unchanged) { toast('Nimic de salvat'); return openDetail(e.id); }
    r.events.forEach(replaceEvent);
    mergeById(S.data.tasks, r.tasks);
    render();
    // după salvare deschidem fișa, ca să se vadă clar că evenimentul e în calendar, oricât de departe ar fi data
    const first = r.events[0];
    openDetail(first.id);
    toast(r.warning || (r.events.length > 1 ? 'Am adăugat ' + r.events.length + ' evenimente, primul ' + shortDay(first.data) + ' ' + first.data.slice(0, 4)
      : (e ? 'Salvat' : 'Salvat în calendar: ' + longDate(first.data))), r.warning?7000:4000);
  });
}

function showConflicts(list, e) {
  const saved = submit._last.input;
  const html = list.map(c => `<div class="conf"><b>${esc(c.dataSfarsit&&c.dataSfarsit>c.data?'':shortDate(c.data)+' · ')}${esc(timeRange(c))}</b> · ${esc(c.spatiu)}<br>${esc(shown(c.titlu))} ${statusBadge(c)}${c.responsabil ? ' · ' + esc(c.responsabil) : ''}${c.motiv ? `<br><b style="color:var(--rust)">Om dublat: ${esc(c.motiv)}</b>` : ''}${c.pauza ? `<br><b style="color:var(--amber)">${esc(c.pauza)}</b>` : ''}</div>`).join('');
  const back = $('sheet').innerHTML;
  openSheet(`<h3>Se suprapune cu ${list.length === 1 ? 'un eveniment' : list.length + ' evenimente'}</h3>
    <p style="margin-top:0;color:var(--muted)">În același spațiu și interval (inclusiv montaj, demontaj și pauza de pregătire dintre evenimente), sau același om de la noi prins în două locuri:</p>${html}
    <div class="actions"><button class="btn sec" id="cBack">Înapoi la formular</button><button class="btn pri" id="cForce">Salvează oricum</button></div>`);
  $('cBack').onclick = () => { modularForm(e ? Object.assign({},e,saved) : null, saved); if(submit._last.repeat && $('r_mode')){$('r_mode').value=submit._last.repeat.mode;$('r_count').value=submit._last.repeat.count;if($('r_financeScope'))$('r_financeScope').value=submit._last.repeat.financeScope||'';} };
  $('cForce').onclick = () => { if (!S.data.user.manager) return toast('Doar managerul poate aproba derogări.'); const reason=prompt('Motivul derogării (obligatoriu)'); if(!reason?.trim())return; modularForm(e ? Object.assign({},e,saved) : null, saved); if(submit._last.repeat && $('r_mode')){$('r_mode').value=submit._last.repeat.mode;$('r_count').value=submit._last.repeat.count;if($('r_financeScope'))$('r_financeScope').value=submit._last.repeat.financeScope||'';} submit(e, reason); };
}

function restoreForm(html, values, e) {
  $('sheet').innerHTML = html; enhanceTimes($('sheet'));
  Object.keys(values).forEach(k => { const el = $('f_' + k); if (el) el.value = shown(values[k]); });
  const rp = submit._last.repeat;
  if (rp && $('r_mode')) { $('r_mode').value = rp.mode; $('r_count').value = rp.count; if($('r_financeScope'))$('r_financeScope').value=rp.financeScope||''; }
  $('fCancel').onclick = () => e ? openDetail(e.id) : closeSheet();
  $('fSave').onclick = () => submit(e, false);
  const mods = String(values.module || '').split(',');
  if ($('modsBox')) $('modsBox').querySelectorAll('input').forEach(i => i.checked = mods.includes(i.value));
  if($('f_technicalMode'))$('f_technicalMode').value=technicalMode(values)||'fara_tehnic';
  bindOptBox();
  bindMods(false, values);
}

function replaceEvent(ev) {
  const i = S.data.events.findIndex(x => x.id === ev.id);
  if (ev.arhivat === 'DA') { if (i >= 0) S.data.events.splice(i, 1); return; }
  if (i >= 0) S.data.events[i] = ev; else S.data.events.push(ev);
}

/* ---------- evenimente UI ---------- */
document.querySelectorAll('.tab').forEach(t => t.onclick = () => setView(t.dataset.view));
$('fab').onclick = () => openForm(null);
$('btnNew').onclick = () => openForm(null);
$('btnRefresh').onclick = () => load(false);
$('btnToday').onclick = () => {
  const t = parseIso(S.data.now); S.month = new Date(t.getFullYear(), t.getMonth(), 1); S.selDay = S.data.now; S.week = mondayOf(S.data.now); render();
  const m = $('todayMark');
  if (S.view === 'agenda' && m) {
    window.scrollTo({ top: Math.max(0, m.getBoundingClientRect().top + window.scrollY - 150), behavior: 'smooth' });
    m.classList.add('flash'); setTimeout(() => m.classList.remove('flash'), 1600);
  } else window.scrollTo({ top: 0, behavior: 'smooth' });
};
$('q').oninput = e => { S.q = e.target.value; render(); };
// Scurtături de tastatură, pentru lucrul pe calculator
document.addEventListener('keydown', ev => {
  if (!S.data) return;
  const open = $('ov').classList.contains('show');
  if (ev.key === 'Escape') { if (open) { closeSheet(); ev.preventDefault(); } else if (document.activeElement === $('q')) $('q').blur(); return; }
  const tag = (ev.target.tagName || '').toLowerCase();
  if (open || ev.metaKey || ev.ctrlKey || ev.altKey || ['input', 'textarea', 'select'].includes(tag) || ev.target.isContentEditable) return;
  const k = ev.key.toLowerCase();
  if (k === 'n' && !(S.data.user && S.data.user.readonly)) { ev.preventDefault(); openForm(null); }
  else if (k === '/') { ev.preventDefault(); if (S.view === 'acasa' || S.view === 'sarcini') setView('agenda'); $('q').focus(); }
  else if (k === 't') $('btnToday').click();
  else if (k === 'b') openBrief(S.data.now);
  else if (['1', '2', '3', '4', '5'].includes(k)) setView(['acasa', 'agenda', 'sapt', 'luna', 'sarcini'][Number(k) - 1]);
  else if ((k === 'arrowleft' || k === 'arrowright') && (S.view === 'sapt' || S.view === 'luna')) {
    const dir = k === 'arrowleft' ? -1 : 1;
    if (S.view === 'sapt') { S.week = addDaysIso(S.week || mondayOf(S.data.now), 7 * dir); renderWeek(); }
    else { S.month = new Date(S.month.getFullYear(), S.month.getMonth() + dir, 1); S.selDay = null; renderMonth(); }
  }
});
let _rz; addEventListener('resize', () => { clearTimeout(_rz); _rz = setTimeout(() => { if (S.data && (S.view === 'sapt' || S.view === 'luna')) render(); }, 200); });
// Reîmprospătare automată la 2 minute, doar cât timp pagina e vizibilă și nu e deschis un formular
setInterval(() => { if (!document.hidden && !$('ov').classList.contains('show')) load(true); }, 120000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.data && !$('ov').classList.contains('show')) load(true); });


/* ---------- instalare pe ecranul telefonului ---------- */
const INST_KEY = 'rcal.inst.later';
let deferredPrompt = null;
addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); deferredPrompt = ev; maybeInstall(); });
addEventListener('appinstalled', () => { $('inst').classList.remove('show'); $('btnInstall').style.display = 'none'; toast('Aplicația e pe ecran'); });
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const ua = navigator.userAgent;
const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(ua);
const inApp = /FBAN|FBAV|Instagram|Line\/|WhatsApp|Messenger|GSA\//i.test(ua);
const ICON_SHARE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v8h14v-8"/></svg>';
const ICON_PLUS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>';
const ICON_DOTS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
function installHtml() {
  const head = `<h5><img src="icon-192.png" alt="">Pune calendarul pe ecran</h5>`;
  const btns = (go) => `<div class="row">${go ? `<button class="go" id="instGo">${go}</button>` : ''}<button class="no" id="instNo">Mai târziu</button></div>`;
  if (inApp) return head + `<ol><li>Linkul s-a deschis în aplicația de mesaje, unde nu se poate instala.</li>
      <li>Apasă <b>Copiază linkul</b>, deschide <b>${isIOS ? 'Safari' : 'Chrome'}</b> și lipește-l în bara de adrese.</li></ol>` + btns('Copiază linkul');
  if (deferredPrompt) return head + `<ol><li>Apasă <b>Instalează</b>, apoi confirmă.</li><li>Iconița cu steaua apare pe ecran, ca orice aplicație.</li></ol>` + btns('Instalează');
  if (isIOS) return head + `<ol>
      <li>Apasă butonul <span class="ic">${ICON_SHARE}</span> <b>Partajare</b>${/CriOS/.test(ua) ? ', din bara de adrese, sus' : ', jos în bara Safari'}.</li>
      <li>Derulează și alege <span class="ic">${ICON_PLUS}</span> <b>Adaugă pe ecranul principal</b>.</li>
      <li>Apasă <b>Adaugă</b>, sus în dreapta. Gata: deschizi calendarul de pe ecran.</li></ol>` + btns(null) + (/CriOS/.test(ua) ? '' : '<div class="arrow">↓</div>');
  if (isAndroid) return head + `<ol>
      <li>Apasă meniul <span class="ic">${ICON_DOTS}</span> din dreapta-sus al browserului.</li>
      <li>Alege <b>Instalează aplicația</b> sau <b>Adaugă pe ecranul de pornire</b>.</li>
      <li>Confirmă. Iconița cu steaua apare pe ecran.</li></ol>` + btns(null);
  return head + `<ol><li>În Chrome sau Edge, apasă iconița de instalare din bara de adrese (un monitor cu săgeată) sau meniul ⋮ → <b>Instalează</b>.</li>
      <li>Pe telefon: deschide același link și urmează pașii care apar.</li></ol>` + btns(null);
}
function showInstall() {
  const box = $('inst');
  box.innerHTML = installHtml(); box.classList.add('show');
  $('instNo').onclick = () => { box.classList.remove('show'); store.set(INST_KEY, String(Date.now() + 3 * 86400000)); };
  const go = $('instGo');
  if (go) go.onclick = async () => {
    if (inApp) { try { await navigator.clipboard.writeText(location.origin + location.pathname); toast('Link copiat'); } catch (_) { prompt('Copiază linkul:', location.origin + location.pathname); } return; }
    if (deferredPrompt) { deferredPrompt.prompt(); const r = await deferredPrompt.userChoice; deferredPrompt = null; box.classList.remove('show'); if (r && r.outcome === 'accepted') $('btnInstall').style.display = 'none'; }
  };
}
function maybeInstall() {
  if (isStandalone() || !TOKEN) return;
  $('btnInstall').style.display = '';
  const later = Number(store.get(INST_KEY) || 0);
  if ((isIOS || isAndroid || deferredPrompt) && Date.now() > later) showInstall();
}
$('btnInstall').onclick = showInstall;

$('btnOut').onclick = () => { if (confirm('Ieși din cont pe acest dispozitiv?')) logout(); };
if ('serviceWorker' in navigator && !CONFIG.demo) { navigator.serviceWorker.register('sw.js').catch(() => {}); }

