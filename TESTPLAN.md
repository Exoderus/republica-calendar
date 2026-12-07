# Plan de acceptanță V2 — verificări de lansare și regresie

- [x] Copie Google Sheets, folder Drive de test, config separat; niciun ID de producție.
- [x] Migrarea aditivă: toate foile, coloanele, numărul de rânduri și valorile vechi verificate.
- [ ] OAuth pe host test: membru activ, inactiv, token expirat, doar citire, Manager, Comercial, Operațional, Comunicare; verificare directă a răspunsurilor API.
- [ ] Rezervare nouă rapidă și detaliată, modificare, duplicare, anulare, arhivare, date/ore invalide, montaj anterior, traversare miezul nopții, serie repetată.
- [ ] Suprapuneri spații, personal, pauză, toată locația (derogare doar Manager + motiv).
- [ ] Generare șabloane, dependență circulară/refuz, blocare până la finalizarea predecesorului, exceptare critică justificată, termene manuale, sarcină independentă, notificări doar destinatar test.
- [ ] Producție cu două reprezentații: sarcini comune o singură dată, stări comune, anularea unui show, mutarea la altă producție, reconciliere task-uri existente.
- [ ] Capacitate resurse, rezervare simultană / succesivă, anulare, ajustare cantitate și dată, rider versiune concurrent.
- [ ] Documente: legături HTTPS, dosar Drive cu subfoldere, niciun leak de contract/financiar, permisiuni Drive reale.
- [ ] Publicare: confirmare + aprobare explicită + conținut complet, reset la modificări publice, CSV safe, verificare whitelist a feed-ului.
- [ ] Management: evenimente confirmate vs opțiuni, lipsă valoare vs zero, încărcare echipă, exporturi.
- [ ] Desktop, iPhone/Android, tastatură, dialoguri, PWA, eroare de rețea, refresh, link direct eveniment.
- [ ] Backup/restore din copie, notificări test, aprobarea utilizatorului, rollback precedent.

## Hotfix: regresii după lansare

- [x] Teste Node: sarcini comune editabile de membri activi, responsabil nemodificat, audit autor, dependențe respectate, manager pentru atribuiri și termene.
- [x] Teste Node: indicarea erorii din șablon; arhivare independentă, păstrarea sarcinilor finalizate și comune.
- [x] Verificare Apps Script: proprietăți backup/notificări = yes, trigger dailyRun prezent, o execuție din 2 decembrie 2026 marcată Completed.
- [x] Verificare folder documente sub Republica (nu sub loja Transilvania); rol Mara corectat în foaia Echipa.
- [x] Smoke Chromium (include test Sala mare și raport fără comision): GitHub Actions run 46842606170, success.
- [ ] Test live autorizat: utilizator Comercial/Operațional finalizează sarcină comună reală după confirmarea operațională.
- [x] Reconciliere live: prima producție cu 2 reprezentații; 3 sarcini comune, 3 duplicate păstrate ca Anulată cu motiv, referința activă S14 redirecționată. Comparație ID-uri și valori: 59 evenimente, 758 sarcini, 37 gata; numai câmpuri de reconciliere și audit modificate.
- [x] Backup automat 2 decembrie găsit în Drive; copie privată creată înainte de reconciliere.
- [x] Endpoint live versiune 14: șabloane valide, health OK, cerere anonimă refuzată, feed public dezactivat.
- [x] GitHub Pages: build/deployment success (run 46842604674); fișierele client verificate identic cu hotfixul publicat.

## Cinema, roluri și regresii (automat vs. live)

- [x] Node: citire CIN01–CIN05 din Șabloane, generare unică, dependențe ID, termen și operator editabile; atribuirile existente păstrate. Configurație absentă semnalată.
- [x] Node: suprapuneri fizice Sala mare / Toată locația și personalul configurat în CIN02; spații distincte fără conflict.
- [x] Node: capacitate resurse, rezervări suprapuse / succesive / anulate, interval invalid.
- [x] Node: dispecerat API cu OAuth simulat — token expirat, membru inactiv, manager, comercial, operațional, comunicare, proiecție, doar citire; refuz salvări pentru Proiecție/Doar citire; proiecție primește doar câmpuri de calendar.
- [x] Chromium DEMO: desktop 1440px, mobil 390px, roluri Proiecție și Comunicare — GitHub Actions run 46846017485 (success).
- [ ] OAuth live: sesiuni separate ale membrilor reali (inclusiv Proiecție și Doar citire), răspuns API redacționat.
- [ ] Test live autorizat: un coleg activ finalizează o sarcină comună reală fără schimbarea responsabilului; managerul verifică jurnalul.
- [ ] Dispozitive fizice iOS/Android, PWA instalată, erori rețea și refresh.

### Financiar (branch feature/financial-receipts)
- [x] Teste Node: avans vechi neconfirmat, încasare parțială, plafon contractual, comision deja plătit, anulare, validare sume și duplicate, separarea drepturilor API și redacție.
- [x] Prima versiune (commit 0fa734d) a trecut Chromium în CI, run 46860297186; noua regulă completă și permisiunea Vicky trebuie retestate pe commitul actual.
- [x] Reguli confirmate de Mihai: închiriere fără TVA, comision eligibil numai după încasarea integrală; conturile existente Alina și Vicky, cu drept separat de confirmare financiară.
- [ ] Copie de siguranță și migrare pe staging; reconciliază istoric fără modificări Evenimente/Sarcini.
- [ ] Test real: Ioana completează contractul dar nu confirmă încasarea; contabilitatea confirmă extrasul; numai după încasare integrală comisionul devine eligibil; decontare istorică nu este datorată a doua oară.
- [ ] Migrare producție și test cu utilizatorii reali numai după acceptarea regulii.

## Documente multiple — test de acceptare (copie izolată, fără notificări live)

1. Verifică backupul (toate foile, număr de rânduri și coloane, date intacte). Rulează numai `migrateMultipleDocuments()`. Confirmă Documente H:M și Evenimente BJ.
2. Creează un eveniment fictiv confirmat de tip Închiriere sală cu client, responsabil Ioana și valoare 12.500 lei. Folosește cont cu drept de editare. În agendă/calendar trebuie să apară lipsa contractului și a facturii.
3. Documente → + Încarcă document → Contract → contract 378.pdf. Verifică titlul original, descărcarea PDF, dispariția lipsei contractului (factura rămâne lipsă).
4. Încarcă Anexă, număr „Anexa 2”, apoi un PDF nou cu același tip și număr „2”. Trebuie să existe două documente logice (contract + anexă); anexa nouă activă și anexa veche în istoric. Reîncărcarea aceluiași PDF/aceleași date nu dublează. Încarcă Anexa 3 și verifică separarea.
5. Factură → MKMC 608 → data emiterii 23.11.2026 → transmitere confirmată 23.11.2026 → scadență 02.12.2026 → 12.500 lei → PDF. Verifică `invoiceSent` / `invoiceDueOverride`. În Financiar: Restantă 12.500 lei; Sarcini: exact două (Ioana + Vicky). Reîncarcă pagina de două ori: fără duplicate.
6. Confirmă o încasare de 2.500 lei (referință MKMC 608 | OP TEST-1). Restanță 10.000 lei. Confirmă încă 10.000 lei, referință distinctă; restanța dispare și ambele sarcini sunt Gata. Anulează ultima confirmare cu motiv: restanța și sarcinile se redeschid. PDF „Dovadă plată” fără rând Incasari nu schimbă starea.
7. Factură cu scadență diferită, același număr: verifică solicitarea confirmării la suprascriere; Anulare păstrează datele evenimentului și arhivează documentul; confirmarea actualizează numai dacă revizia este neschimbată. Încarcă MKMC 609 pentru o factură distinctă. Nu dubla aceeași plată între facturi.
8. Testează „Fără contract (motiv)” pe un eveniment fără contract: fără motiv este respins; cu motiv salvează; lipsa facturii rămâne. Debifarea restabilește indicatorul. Proiecțiile/filmările și închirierea explicit cu valoare 0 nu sunt marcate.
9. Matei și Vicky: PDF-urile sunt accesibile; nu există controale de încărcare/versionare și API respinge mutațiile. Cont de proiecție nu primește PDF-uri. Un membru cu drept de editare poate încărca. Testează PC la 1440px și telefon la 393px, inclusiv lista, calendarul și grupurile restrânse.
10. Confirmă că documentele vechi, semnăturile contractelor, Facturi, comisioanele, încasările și toate celelalte foi rămân funcționale; nu se modifică valorile contractelor sau drepturile Drive. Rulează `node tests/documents.cjs` și testul browser `tests/documents-ui.cjs` pe fixture izolat.
