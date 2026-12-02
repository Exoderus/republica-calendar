# Republica | 1963 — Operations V2

**Producție: https://calendar.republica1963.ro/ (main); test: develop/operations-v2.** Noua versiune păstrează Google Sheets + Apps Script și identitatea Republica, cu panou operațional, agendă, calendar săptămânal/lunar și planificare orară, Kanban, producții, resurse, documente și publicare. Configurația din main este live. Testele browserului interceptează config.js cu DEMO și blochează rețeaua externă; nu consumă serviciul original.

## Preview și testare

```sh
python3 -m http.server 8765
# http://localhost:8765
node tests/backend.cjs
node tests/client.cjs
# opțional: npm install --no-save playwright && npx playwright install chromium
node tests/smoke.cjs
```

Aplicația este PWA; cache-ul include doar shell-ul static, nu datele reale, API-ul sau datele de autentificare. Datele live necesită internet.

## Instanța de test (necesară înainte de merge)

1. Fă o copie a foii Google Sheets și creează un folder Drive de test cu acces restrâns. Nu utiliza spreadsheet-ul sau folderul live.
2. În proiectul Apps Script legat de copia respectivă, adaugă `server/Code.gs`, `server/Operations.gs` și manifestul. Setează Script Properties `OPERATIONS_SHEET_ID`, `OPERATIONS_DOCUMENT_ROOT_ID` la ID-urile de TEST. Configurează `OPERATIONS_ENABLE_NOTIFICATIONS=no` și `OPERATIONS_ENABLE_BACKUP=no` (implicit dezactivate în lipsa proprietății). Setează `OPERATIONS_CLIENT_ID` la OAuth client ID de test și verifică redirect URI-ul autorizat pentru hostul de test; backend-ul verifică audiența tokenului. `OPERATIONS_ENABLE_PUBLIC_FEED=no` implicit, activează doar după validare.
3. Execută manual `migrateOperationsV2()`. Nu suprascrie coloanele deja populate; dacă o coloană nouă este ocupată, migrarea se oprește. Verifică pozițiile și antetele reale ale foilor înainte de executare. Migrarea este aditivă, însă scrierile în Sheets nu sunt tranzacții. Copia este obligatorie.
4. Setează explicit rolurile din Echipa (coloana E; D rămâne rezervată instrucțiunilor existente, F = Departament): Manager, Comercial, Operațional, Comunicare; accesul existent Activ / Doar citire rămâne. Rol absent = Operațional. Verifică permisiunile directe Google Drive (aplicația nu le modifică). Persoanele fără rol financiar nu primesc câmpurile de bani în API, însă accesul direct la Sheet/Drive este controlat separat.
5. În Șabloane, după cele 7 coloane existente: `dependsOn` = coduri de șablon separate prin virgulă; `scope` = `producție` sau `eveniment`; `prioritate` = Critică/Ridicată/Normală/Scăzută; `anchor` = `montaj` sau `eveniment`. Rulează `validateOperationsTemplates()`. O sarcină comună nu poate depinde de o singură reprezentație. Codurile și rolurile reale se configurează după inventarierea foii; nu sunt presupuse din demo.
6. Publică un deployment separat Apps Script, executat ca administratorul copiei. Configurează `config.js` explicit cu demo:false, CLIENT_ID și SERVICE_URL *de test*. Nu înlocui config-ul original live înainte de validare.
7. Testează toate scenariile din TESTPLAN.md. Nu activa notificările până când destinatarii sunt verificați și nu conecta publicarea la site/ecrane înainte de acceptare. Feed public (numai cu `OPERATIONS_ENABLE_PUBLIC_FEED=yes`): GET la deployment cu `?action=public_program&month=YYYY-MM` (numai date publice confirmate, aprobate și complete).
8. După validare: backup verificat, repetarea migrării pe live, deployment nou, config live revizuit, apoi merge în main. Nu folosi config-ul DEMO în producție. Păstrează deployment-ul vechi și backupul pentru rollback.

## Limitări și decizii

- Producțiile se creează explicit. Sarcinile vechi ale unor evenimente grupate nu sunt deduplicate automat; migrarea lor necesită inspecție și reconciliere manuală, pentru a păstra istoricul.
- Dosarul Drive se generează la cerere din fișa evenimentului, sub un root configurat. Nicio permisiune Drive nu este extinsă automat.
- Rezervările de resurse au intervale explicite și cantitate; nu sunt mutate automat când evenimentul își schimbă data (trebuie revizuite). Anularea/arhivarea eliberează resursele.
- Bara de stare operațională nu este o autorizație de acces public; confirmarea efectivă rămâne decizia echipei.
- Feed-ul public este pregătit; integrarea în site-ul principal, ziar și ecrane necesită configurarea consumatorilor separați.
- Browser smoke test este furnizat pentru rulare pe o stație cu Chromium. Nu substituie testarea deployment-ului real.

- Sarcinile fără cont activ cu drept de editare (inclusiv Omul de tură) pot fi actualizate de membrii cu acces Activ, fără schimbarea responsabilului; managerul păstrează atribuirea, termenul, dependențele și excepțiile.
- Dacă Șabloane sunt invalide, modificările fără impact asupra fluxului rămân posibile; crearea și modificările care necesită regenerare sunt blocate cu motiv exact. Arhivarea nu depinde de șabloane.

## Cinema — configurare fără modificări de cod

Între două proiecții consecutive în Sala mare se aplică o pauză de maximum 15 minute din pauza generală configurată (implicit 30 minute). Între o proiecție și orice alt tip de eveniment se păstrează pauza generală. Suprapunerile efective și conflictele de personal rămân verificate.

În foaia **Șabloane**, modulul `cinema` conține codurile stabile CIN01–CIN05. Coloanele D/E stabilesc responsabilul și termenul, H dependențele; CIN02 este proba de proiecție și determină persoana rezervată în verificarea suprapunerilor (pentru proiecții existente se folosește responsabilul sarcinii active CIN02, pentru proiecții noi șablonul). Pentru o proiecție existentă managerul poate schimba responsabilul sarcinii CIN02; modificarea șablonului nu suprascrie atribuirea istorică. Păstrează codurile unice; actualizează rândurile, nu le duplica. Rolul Proiecție primește doar câmpurile de program și sarcini (note interne și contacte organizator excluse).

### Registru Financiar

- Foaia `Incasari` este creată prin `migrateFinancialLedger()`. Funcția este idempotentă și nu rescrie evenimente, sarcini sau încasări existente. Salvează o copie a foii înainte de migrare.
- `Evenimente.valoare` = suma contractuală, `avans` = avans contractual/istoric, **niciodată dovadă de plată**. Contabilitatea reconciliază inclusiv avansurile existente cu extrasul bancar/casa și confirmă fiecare tranșă separat.
- Rolul `Contabilitate` (Echipa, coloana E) confirmă și corectează încasări/comisioane, dar nu modifică evenimente sau sarcini. Managerul activ are drepturi financiare de scriere; Comercial și Operațional + Financiar pot vedea și completa contractele dar nu confirmă plăți implicit. În Echipa, coloana G «Confirmare încasări» = DA oferă confirmarea pentru Vicky și Alina, fără schimbarea rolului sau a accesului operațional. Vicky rămâne Doar citire pentru toate operațiunile nefinanciare. Conturile non-financiare nu primesc registrul în API.
- Regulă confirmată: 20% din valoarea contractuală fără TVA pentru închirierea sălii adusă de Ioana, numai după încasarea integrală a contractului confirmat. Comisionul rămâne zero până la ultima tranșă, chiar dacă lipsește un ban. Nu se adaugă TVA. După o confirmare financiară, modificările valorii sau atribuirii sunt rezervate managerului.
- Decontări anterioare facturate ori plătite se înregistrează o singură dată ca `Comision decontat`. Decontările istorice peste eligibil necesită motiv și se afișează distinct; nu autorizează o nouă plată. Suma de facturat suplimentar este eligibil minus decontat (minim 0). Documentele/invoice și plățile istorice fără facturi necesită reconciliere contabilă; aplicația nu emite facturi și nu efectuează plăți. Nu se compensează automat excedentul de la un contract cu alt contract.
- Contractele care acoperă mai multe reprezentații trebuie repartizate o singură dată (fără duplicarea valorii sau aceleiași încasări). Filtrul lunii este după data evenimentului, nu data tranzacției.
- Încasările sunt adăugate sub lock, cu dată, sumă, referință, autor, marcaj temporal; referințele duplicate per eveniment/tip sunt respinse. Corecțiile anulează rândul cu motiv și autor fără a-l șterge. Foaia trebuie să rămână privată și editabilă numai de persoane autorizate.

### Downloads — oferte active (Drive privat)
În același folder Drive ca foaia Calendar, creează un singur folder `Downloads — Oferte active`. Pentru fiecare ofertă creează un subfolder cu numele `Titlul ofertei [AAAA-LL-ZZ]`, unde data este ultima zi de valabilitate inclusivă (ora României). În interior încarcă fișiere PDF de cel mult 10 MB, denumite `Nume exact în Echipa — Nume complet.pdf` (de exemplu `Mara — Mara Gavra.pdf`). Fiecare membru autentificat poate descărca ofertele active; propria variantă este evidențiată. Aceasta nu acordă drept de ofertare. Pentru actualizare înlocuiește PDF-ul, nu adăuga duplicate; pentru retragere mută subfolderul în afara Downloads. Expiratele și fișierele care nu respectă convenția nu apar. API-ul verifică apartenența la echipă și catalogul la fiecare solicitare; nu e nevoie de linkuri publice sau de copierea PDF-urilor în Git. Dosarul de staging este separat de producție.

### Contracte PDF și analiză asistată de AI
- În fișa unui eveniment (Rezumat / Documente) și în Financiar se poate încărca direct un PDF de maximum 10 MB, numai cu rol financiar și acces activ la editarea evenimentelor. Contabilitatea și utilizatorii financiari read-only pot descărca contractele, nu le pot modifica. Celelalte roluri nu primesc documente de tip Contract.
- Fișierele originale sunt salvate sub root-ul privat `OPERATIONS_DOCUMENT_ROOT_ID` / `Contracte evenimente` / `ID — Titlu eveniment`. Root-ul trebuie să fie în același folder Drive ca foaia calendarului. ID-ul evenimentului rămâne stabil dacă se schimbă data/titlul. Hash-ul SHA-256 deduplică reîncărcarea acelorași bytes; versiuni diferite se păstrează. Folosește foaia Documente existentă; nu necesită migrare. Nu extinde permisiunile Drive.
- `contract_get` verifică asocierea cu evenimentul, înregistrarea Documente și folderul efectiv; documentul este descărcat prin API autentificat, nu prin partajare publică. Nu încărca DOCX; exportă în PDF.
- AI este dezactivat implicit. Pentru activare autorizată, setează în **Script Properties** (nu în Git, nu în config.js): `OPERATIONS_ENABLE_CONTRACT_AI=yes`, `OPERATIONS_OPENAI_API_KEY` (cheie proiect cu buget limitat) și `OPERATIONS_OPENAI_MODEL` (model cu input PDF și Structured Outputs, ex. gpt-4.1-mini). Testează întâi separat pe document sintetic. Funcția trimite PDF-ul și contextul minim al evenimentului către OpenAI Responses API numai după confirmarea explicită din UI; folosește store:false, dar se aplică politica furnizorului de procesare/retentie. Nu persistă răspunsul sau cheia în browser. Analiza este o propunere: utilizatorul verifică câmpurile, dovezile și pagina, selectează ce dorește și salvează formularul normal. Nu confirmă încasări, status sau comisioane. Documentul primează: chiria sălii este de regulă fără TVA, serviciile distincte pot avea TVA. Extrage prețul explicit, TVA menționat, chiria și serviciile separat; dacă TVA nu este precizat nu inventa o cotă sau o bază. Contractele mixte necesită revizuire financiară manuală. Pentru producțiile cu mai multe reprezentații, totalul contractual este informativ și alocarea se face manual o singură dată. Numărul contractului, intervalul de închiriere și termenul de plată sunt informații separate, nu suprascriu orele spectacolului. Riderul devine propunere de necesar tehnic, nu comandă automată de echipamente.

### Asistent AI / contor lunar
- Asistentul folosește aceeași cheie backend ca analiza PDF. Nu se trimit solicitări automat: mesajul se trimite direct din chat (fără checkbox); încărcarea PDF nu lansează analiza. Nicio propunere nu schimbă evenimente, finanțe, taskuri sau comunicări fără acțiunea omului.
- Conversație naturală (un singur apel AI pe mesaj, cu maximum 8 mesaje anterioare în context, fără clasificator separat), brief personal, riscuri, propuneri de taskuri din rider/contract, întrebări despre calendar (90 de zile), draft comercial/comunicare, sinteză managerială. Accesul este verificat server-side. Proiecția primește programul și sarcinile proprii; contabilitatea păstrează accesul financiar existent.
- Numai contul proprietarului (Mihai, prin identitatea autentificată din Echipa; opțional `OPERATIONS_AI_OWNER_EMAIL` în Script Properties) vede consumul, tokenii, eșecurile, reutilizările, istoricul lunar și poate modifica bugetul (implicit 5 USD/lună, 0 blochează cererile plătite). Estimările pornesc de la momentul instalării; nu reprezintă factura OpenAI. Costurile posibil suportate în caz de timeout sunt rezervate conservator.
- Cache server-side, maximum 32 răspunsuri comprimate / 30 zile, cheie izolată per rol/utilizator/date/model. Nu se stochează documentul sau promptul; rezultatele sunt inaccesibile clientului fără autorizare. Cache-ul se invalidează la schimbarea datelor/contextului; la evicțiune se poate genera o analiză nouă.
- Proprietăți opționale: `OPERATIONS_AI_MONTHLY_BUDGET_USD`, `OPERATIONS_AI_FALLBACK_MODEL`, `OPERATIONS_AI_MODEL_RATES` (JSON: model → [input, output, long input, long output], USD/milion tokeni Standard). Luna și Sol au tarife Standard configurate; un model necunoscut fără tarif explicit nu poate fi apelat. Fallback-ul este opțional și apare doar la indisponibilitatea confirmată a modelului; fiecare apel trece prin verificarea bugetului. Rezervările bugetare conservatoare pot bloca o cerere înainte de atingerea bugetului.
- Instalare: înlocuiește sursa Apps Script cu concatenarea Code.gs + Operations.gs, păstrează proprietățile și deployment ID existente, publică versiune nouă. Nu necesită migrarea foilor sau a datelor de producție.

### Contract comun: reprezentări multiple și serii
- Analiza PDF extrage faptele documentate (preț total, chirie, tarif unitar și bază de tarifare, TVA, termen și interval contractual) separat de calendar. Câmpurile lipsă sunt semnalate; nu se modifică automat ora spectacolului, sumele sau încasările.
- În Financiar, evenimentul principal păstrează suma totală; celelalte fișe selectează principalul la Evidență contractuală (sharedContractId). Producția artistică nu implică automat un singur contract. Sumele și încasările existente împiedică asocierea până la reconcilierea manuală; fără migrare retroactivă. Încasările și comisionul se înregistrează la principal. Luna dashboardului este luna acestuia.
- La repetare, cu valori financiare introduse se alege explicit total pe serie sau tarif pe reprezentație. Totalul pe serie se păstrează la prima dată, celelalte sunt legate de ea. Duplicarea manuală nu copiază sume.
- Extensie append-only: coloana sharedContractId se adaugă la sfârșitul foii Evenimente la prima scriere, doar dacă nu conține un antet sau date incompatibile. Citirile rămân compatibile cu antetul vechi. Verifică întâi backupul; nu edita sau muta coloanele existente. Deploy backend înainte de frontend.
- Pentru contracte cu chirie și servicii TVA, sumele extrase sunt informații de revizuire, nu un calcul automat al bazei comisionului.

### Revizuire operațională a contractelor PDF
Analiza afișează distinct informații explicite, incomplete, lipsă sau neconfirmate (rider, montaj/demontaj, probe, public, echipamente, siguranță, bar, bilete, proiecție). Sarcinile existente sunt afișate fără duplicare; selecția și confirmarea utilizatorului creează sarcini noi, fără modificarea fișei evenimentului. Responsabilii și termenele se propun din șabloanele existente; în lipsa unei potriviri se folosește responsabilul evenimentului. Managerul poate ajusta atribuirea. Nu se face o nouă cerere AI la generare.

### Revizuire contractuală extinsă
Taburi Date contractuale / Financiar / Operațional; obligații specifice extrase din PDF, completare explicită a notelor sarcinilor existente fără a rescrie starea, termene noi urgente dacă șablonul a expirat. Ocuparea contractuală se stochează distinct de programul spectacolului, intră în suprapuneri, iar reprezentațiile explicit asociate aceluiași contract în aceeași zi/sală nu intră în conflict doar din cauza ferestrei comune. Coloanele noi se adaugă numai la salvare, fără rescrierea datelor existente. În Financiar se salvează clauza de plată, data transmiterii facturii și scadența confirmată. Estimarea în zile lucrătoare exclude weekendul, nu sărbătorile legale; contabilitatea confirmă termenul exact.

### Automatizare la analiza contractului (v7)
- Apăsarea «Analizează cu AI» pentru un eveniment confirmat (astăzi sau viitor) completează modulele operaționale evidente și generează numai sarcinile lipsă. Folosește foile Module și Șabloane pentru responsabili, termene și dependențe; producțiile au sarcini comune o singură dată conform scope, iar sarcinile de execuție se atribuie fiecărei reprezentații. Nu se rulează retrospectiv/global. La cinema se folosesc CIN01–CIN05, fără dublarea noilor sarcini bar/concession. Evenimentele private nu primesc promovare automată.
- Sarcinile existente (inclusiv finalizate și exceptate) nu sunt redeschise; se pot adăuga note operaționale filtrate. Sarcinile nou create și întârziate primesc termen astăzi. Datele/orele, publicarea, sumele, TVA, încasările, comisioanele și obligațiile ambigue rămân de validat. Urmărirea încasării se propune numai la un principal financiar neambiguu; nu confirmă plata.
- Un singur apel AI; operațiunile ulterioare sunt deterministe, sub lock. Analiza repetată deduplicatează și nu rescrie termenele, responsabilii sau starea sarcinilor existente. Ecranul de revizuire arată sarcinile create, completate, urgente și excepțiile.
