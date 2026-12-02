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
- [ ] Smoke Chromium (include test Sala mare și raport fără comision).
- [ ] Test live autorizat: utilizator Comercial/Operațional finalizează sarcină comună reală după confirmarea operațională.
