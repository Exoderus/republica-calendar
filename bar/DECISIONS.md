# Republica | Bar — decizii de proiect

## D-001 · 9 decembrie 2026 · Independență față de furnizorul POS

**Decizie.** Dezvoltarea integrării specifice Donau este suspendată, deoarece se evaluează înlocuirea furnizorului POS. Republica | Bar devine complet independentă de furnizorul POS.

**Se păstrează:** Supabase Free (PostgreSQL, Frankfurt), migrările existente 001–003, arhitectura de securitate (schema `bar_private`, deny-by-default, RLS, audit), portalul Calendar / Bar și lista utilizatorilor autorizați.

**Nu se continuă:** agentul Windows Donau (nu se instalează). Tabelele `pos_sync_batches`, `pos_staged_lines`, `pos_line_reviews` din 003 rămân în istoric, marcate ca depreciate, și nu sunt folosite de aplicație. Se pot elimina printr-o migrare separată după confirmarea că sunt goale.

**Perimetru.** Bar + Cinema Concessions = o singură gestiune și un singur centru de profit, separat financiar de cinema (bilete) și de evenimente (închirieri, contracte). Categoriile au `analysis_group` = `bar` / `concessions` doar pentru analiză.

**Calendarul din producție nu se modifică.** Toată lucrarea rămâne pe ramura `feature/bar-management-foundation`.

### Priorități (ordinea implementării)

| # | Funcționalitate | Bază de date |
|---|---|---|
| 1 | Import nomenclator produse + prețuri (export Donau existent) | 004 |
| 2 | Validare și versionare rețetar | 004 |
| 3 | Facturi furnizori: foto / PDF / XML (e-Factura), AI doar pentru extragere | 005 |
| 4 | Recepție (NIR), actualizare stoc, cost mediu ponderat (CMP) | 005 |
| 5 | Import manual rapoarte detaliate vânzări POS (zilnic / la 2–3 zile), deduplicare + validare | 006 |
| 6 | Consum automat din rețetar | 006 |
| 7 | Inventar fizic, pierderi, praguri, propuneri de aprovizionare | 007 |
| 8 | Controlling: costuri fixe/variabile, TVA, impozit, break-even, marje, profit, rezerve | 008 |
| 9 | Interfață desktop + telefon | următoarea etapă (UI) |

### Modelul de import al vânzărilor — independent de furnizor

```
 fișier export POS ──► adaptor (parser) ──┐
 API POS nou ───────► adaptor (API) ──────┼─► sales_import_batches + sales_import_lines  (format canonic, staging)
 introducere manuală ─────────────────────┘          │ validate_sales_batch()
                                                     ▼
                                          sales_lines (registru canonic, unic pe source_system + dedupe_key)
                                                     │ post_sales_batch()
                                                     ▼
                                          consum din rețetar ► stock_movements (CMP)
```

- Doar **adaptoarele** cunosc formatul furnizorului. Ele transformă orice sursă în linia canonică: `external_line_id?`, `document_ref`, `sold_at`, `external_product_code`, `quantity`, `line_gross`, `discount_gross`, `vat_rate`, `sale_kind`, `raw`.
- Produsele se leagă prin `pos_aliases(source_system, external_code)`. Un POS nou = un `source_system` nou + aliasuri noi; catalogul, rețetarul, stocul și controllingul nu se schimbă.
- **Deduplicare.** Cheia este `id:<external_line_id>` când sursa are ID stabil; altfel un hash determinist din bon, moment, produs, cantitate, valoare și numărul apariției identice pe același bon. Reimportul unui fișier identic este respins (SHA-256); perioadele suprapuse sunt permise — liniile deja înregistrate se sar și se raportează.
- **Validare blocantă:** produs nemapat, linie în afara perioadei declarate, total declarat diferit, TVA lipsă, produs cu consum de stoc fără rețetă publicată la momentul vânzării, ID extern dublat în lot.
- Ziua comercială: ora locală Europe/Bucharest, cu prag configurabil (`business_day_cutoff`, implicit 05:00).

### Reguli de calcul

- Toate calculele sunt deterministe, în SQL, auditabile (`audit_log` + registru de mișcări append-only).
- **CMP** în ordinea înregistrării: la intrare `(q·c + Δq·c_in)/(q+Δq)`; ieșirile se evaluează la CMP curent. Dacă stocul era ≤ 0, CMP devine costul intrării. Stocul negativ e permis, dar semnalat.
- Reducerile de pe factură se repartizează proporțional pe liniile de stoc; garanția SGR nu intră în costul mărfii.
- **AI** extrage date din foto / PDF și propune; nu înregistrează nimic financiar. Orice factură trebuie validată de o persoană (`validated_by`). XML e-Factura se citește determinist, fără AI.
- Regulile fiscale (regim impozit, cote) se introduc ca setări și sunt folosite în calcule numai după validare (cu Alina). Fără regulă validată, impozitul apare „nevalidat”, nu estimat.
- Impozitul și TVA la nivel de centru de profit sunt **estimări manageriale alocate**, nu declarații fiscale.

### Teste

`tests/bar-db.sh` creează o bază temporară cu rolurile Supabase (`anon`, `authenticated`, `service_role`), aplică 001–008 și rulează scenariile din `tests/bar-db.sql`: securitate, import nomenclator, versiuni de rețetă, factură XML cu reducere și SGR, CMP, import vânzări cu suprapunere și deduplicare, POS nou prin alias, pierderi, inventar, propunere de aprovizionare, controlling. Rulează automat în GitHub Actions la push pe `feature/bar-**`.

### Roluri

| Operație | admin | finance | operations |
|---|---|---|---|
| Import nomenclator, publicare rețetă | ✓ | ✓ | ✓ |
| Încărcare factură, recepție, import vânzări, inventar, pierderi | ✓ | ✓ | ✓ |
| Validare factură, înregistrare recepție | ✓ | ✓ | – |
| Costuri, reguli fiscale, rezerve, controlling | ✓ | ✓ | – |
