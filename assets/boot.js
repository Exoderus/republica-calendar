(function boot() {
  if(CONFIG.demo){bootDemo();return;}
  if(!CONFIG.SERVICE_URL || !CONFIG.CLIENT_ID){loginScreen('Configurarea serviciului de test lipsește.');return;}
  const m = /^#e=([^&]+)/.exec(location.hash || '');
  if (m) { try { sessionStorage.setItem('rcal.open', decodeURIComponent(m[1])); } catch (_) {} history.replaceState(null, '', location.pathname + location.search); }
  const r = consumeRedirect();
  TOKEN = (r && r.token) || savedToken();
  if (!TOKEN) {
    if (!r && store.get(HINT_KEY)) { startLogin(true); return; }
    loginScreen(r && r.error && r.error !== 'access_denied' && r.error !== 'interaction_required' && r.error !== 'login_required' ? 'Autentificarea nu a reușit. Încearcă din nou.' : '');
    return;
  }
  load(false);
  setTimeout(maybeInstall, 1500);
})();
