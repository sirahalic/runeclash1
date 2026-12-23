# RuneClash — Red-team QA audit

Datum pregleda: 2026-12-23  
Pregledana grana: `security/phase-1-lockdown`  
Pregledani commit: `f34e7a6a6f1672eafdd2ed159862ae43fa25fe47`  
Opseg: statički pregled izvornog koda, SQL migracija, testova i GitHub Actions rezultata. Ovo NIJE fizičko testiranje APK-a niti test protiv aktivnog Supabase projekta.

## Legenda

- **URAĐENO** — postoji implementacija i dokaz koji je zaista izvršen.
- **DELIMIČNO** — deo postoji ili postoji samo statički test; nije potvrđeno u živom meču.
- **NIJE** — nedostaje implementacija ili nije izvršena potrebna provera.

## Matrica zahteva

| Zahtev | Status | Dokaz / fajl | Test i ograničenje |
|---|---|---|---|
| Očuvanje ranijeg rada i rad na posebnoj grani | URAĐENO | Cela provera je na `security/phase-1-lockdown`; `RULES.md`, server moduli i seed fajlovi postoje | Pregled GitHub branch head-a; `main` nije menjan |
| Meč 1 na 1 i uparivanje dva naloga | DELIMIČNO | `supabase/migrations/202612230008_server_matchmaking.sql`, `supabase/functions/matchmaking/index.ts` | `tests/matchmaking-client.test.mjs` proverava izvor; nije izvršen pravi meč |
| Direktno pozivanje prijatelja | NIJE | `index.html`: dugme „Igraj sa prijateljem” samo prikazuje poruku „Pozivanje prijatelja biće dostupno u narednoj fazi.” | Nema invite koda ni testa pozivnice |
| Redosled svih šest disciplina | DELIMIČNO | `RULES.md`, `supabase/migrations/202612230008_server_matchmaking.sql`, `supabase/migrations/202612230013_sequential_round_orchestration.sql` | `tests/match-orchestration.test.mjs`; test potvrđuje i da se neimplementirane runde ne preskaču |
| Slagalica | DELIMIČNO | `src/runeclash-slagalica.js`, `supabase/migrations/202612230009_slagalica_server_engine.sql` | `tests/slagalica-client.test.mjs`; statički testovi, bez živog dvostrukog klijenta |
| MemoryStrike | DELIMIČNO | `src/runeclash-memorystrike.js`, `supabase/migrations/202612230012_memorystrike_server_engine.sql` | `tests/memorystrike-client.test.mjs`; statički testovi, bez živog meča |
| Kombinacije | DELIMIČNO | `src/runeclash-kombinacije.js`, `supabase/migrations/202612230014_kombinacije_server_engine.sql` | `tests/kombinacije-client.test.mjs`; statički testovi, bez živog meča |
| Spojnice | NIJE | U orkestraciji je runda definisana, ali nema klijentskog/server engine fajla | `advance_match_round` vraća `engine_start_not_implemented` za ovaj tip |
| Pitanja | DELIMIČNO | `src/runeclash-online.js`, `supabase/functions/submit-move/index.ts`, `supabase/migrations/202612230006_pitanja_server_engine.sql` | `tests/pitanja-client.test.mjs`, `tests/security/security-schema.test.mjs`; integracioni testovi nisu pokrenuti nad Supabase-om |
| Asocijacije | NIJE | Runda je u nizu, ali nema serverskog/klijentskog engine-a; `index.html` sadrži samo lokalnu demo logiku | Orkestracija je neće pokrenuti; nema serverskog testa |
| Maksimum 368 poena i zbir svih šest rundi | DELIMIČNO | `RULES.md`; implementirani serveri za Slagalicu, MemoryStrike, Kombinacije i Pitanja | Nema kompletnog obračuna šest rundi jer Spojnice i Asocijacije nisu implementirane |
| Bodovanje Slagalice 5 po slovu, maksimum 60 | DELIMIČNO | `supabase/migrations/202612230009_slagalica_server_engine.sql` | `tests/slagalica-client.test.mjs`; nema izvršenog testa graničnih slučajeva nad bazom |
| MemoryStrike 10/20/30 i vremenski nivoi | DELIMIČNO | `supabase/migrations/202612230012_memorystrike_server_engine.sql` | `tests/memorystrike-client.test.mjs`; statička provera pravila |
| Kombinacije: 60, 60, 52, 44, 36, 28, 20 | DELIMIČNO | `supabase/migrations/202612230014_kombinacije_server_engine.sql` | `tests/match-orchestration.test.mjs` proverava formulu u SQL tekstu, ne izvršava SQL |
| Pitanja: 6 pitanja, 10 sekundi, +7 i bonus do 3, −3 | DELIMIČNO | `supabase/migrations/202612230006_pitanja_server_engine.sql` | `tests/security/security-schema.test.mjs`; nema stvarnog testa vremenskih granica u bazi |
| Spojnice 8 parova × 6 poena | NIJE | Nema engine-a | Nema testa |
| Asocijacije 4 kolone i konačno rešenje | NIJE | Nema engine-a | Nema testa |
| Taj-brejk dodatnim pitanjima | NIJE | Nije pronađen implementiran tie-break tok u meč orkestraciji | Nema testa |
| Server kao autoritet za bodove i rokove | DELIMIČNO | Server RPC/Edge Functions za četiri postojeće discipline | Testovi su pretežno statičke provere izvornog teksta; nema živog adversarial testa |
| Idempotentnost i dupli klik | DELIMIČNO | `match_moves`, jedinstveni ključevi i discipline koje šalju `crypto.randomUUID()` | Postoje statički testovi; integracioni dupli zahtev je preskočen zbog nedostajuće Supabase konfiguracije |
| Lažni poeni iz klijenta | DELIMIČNO | `supabase/functions/submit-move/index.ts` odbacuje neočekivana polja; SQL sam računa bodove | `tests/security/security.integration.test.mjs` postoji, ali je preskočen |
| Čitanje skrivenih rešenja iz server baze/API-ja | DELIMIČNO | Server-only tabele/RLS; `get-match-state`; MemoryStrike/Kombinacije server state | Postoje statički testovi; live API test otkrivanja odgovora je preskočen |
| Čitanje rešenja iz APK-a/klijentskog paketa | DELIMIČNO — bezbednosni nalaz | `index.html` sadrži lokalne demo podatke i ključeve: `baseQuiz`, `capitalData`, `assoc`, `assocFinal` | Rešenja se mogu pročitati iz HTML/JS paketa. Ovo je lokalni demo sadržaj; ne dokazuje da su server-side odgovori Pitanja izloženi |
| Spor internet / retry | DELIMIČNO | Klijenti koriste polling i prikazuju greške veze | Nema mrežnog throttling E2E testa ni kontrolisanog gubitka paketa |
| Prekid veze i povratak u roku 30 s | NIJE | Nije pronađen serverski reconnect grace period od 30 sekundi ni lifecycle handler za povratak iz pozadine | Nema testova na 29.999/30.000 ms |
| Izlazak iz aplikacije / background / foreground | NIJE | Nema dokaza o pouzdanom lifecycle oporavku u klijentskim modulima | Nije testirano na telefonu |
| Istek vremena | DELIMIČNO | Rokovi na serveru postoje za četiri implementirane discipline | Nema testa svake granice u živom backend-u; dve discipline nedostaju |
| Nerešeno i dodatna pitanja | NIJE | Tie-break nije implementiran | Nema testa |
| Sabotaže | UKLONJENO IZ OPSEGA | Vlasnik projekta je zatražio potpuno izbacivanje sabotaže; odeljak je uklonjen iz `RULES.md` i funkcija nije deo planirane igre | Nije potreban test sabotaže |
| Mali i veliki ekrani | DELIMIČNO | `index.html` ima responsive viewport, fluidni layout i media query za širinu do 390 px | Nema Playwright/browser screenshot testova na konkretnim dimenzijama |
| Srpska slova č ć š ž đ | DELIMIČNO | UTF-8 HTML/izvorni tekst i srpski sadržaj | Nema vizuelnog testa fontova i prikaza na Android/iOS uređajima |
| Digrafi LJ, NJ, DŽ kao jedna pločica | DELIMIČNO | `src/runeclash-slagalica.js` i Slagalica engine/lexicon | `tests/slagalica-client.test.mjs` sadrži statičku proveru digrafa; nije izvršena UI provera na uređaju |
| APK build i instalacija | NIJE | U pregledanom stablu nema Android projekta niti APK build skripte u `package.json` | Vite web build nije APK build |
| 10.000 bot-vs-bot simulacija i balans izveštaj | NIJE | Nema simulatora/profila botova/seed izveštaja | Nije izvršeno |
| Build web aplikacije | URAĐENO | `.github/workflows/quality-gates.yml` | GitHub Actions run za commit `f34e7a6` je uspešan; Vite 5.4.21 je napravio build |
| CI testovi | DELIMIČNO | `npm run test:security` | GitHub Actions: 59 prošlo, 0 palo, 5 preskočeno. Pet Supabase integration testova preskočeno jer nisu podešeni URL, anon key, JWT-ovi i ID-jevi test meča/pitanja |
| Supabase migracije i seed import | NIJE POTVRĐENO | Migracije i seed su u repozitorijumu; Supabase konektor vraća `projects: []` | Nije bilo moguće primeniti migracije, uvesti seed ili proveriti podatke u stvarnoj bazi |

## Rezultati izvršenih automatizovanih provera

- GitHub Actions Quality gates za commit `f34e7a6a6f1672eafdd2ed159862ae43fa25fe47`: **SUCCESS**.
- Vite production build: **SUCCESS** (51 modula transformisano).
- Node test suite: **64 ukupno; 59 passed; 0 failed; 5 skipped**.
- GitHub Actions Security tests: **SUCCESS**, ali pet live Supabase integracionih testova je preskočeno zbog nedostajućih tajni/test podataka.
- Ovo ne predstavlja test kompletnog meča, mobilnog APK-a, realnog mrežnog prekida ili dva stvarna igrača.

## Blokatori za stvarni probni meč

1. Povezati pravi Supabase projekat i primeniti proverene migracije.
2. Implementirati i registrovati engine-e za Spojnice i Asocijacije.
3. Implementirati tie-break i pravila završetka meča.
4. Implementirati reconnect grace period od 30 sekundi i testirati background/foreground.
5. Završiti reconnect grace period od 30 sekundi i povezati lifecycle oporavak (bez sabotaže).
6. Ukloniti lokalne answer-key podatke iz distributivnog klijentskog paketa ili izolovati demo kod tako da ne bude deo produkcionog APK-a.
7. Dodati pravi Android projekat/build workflow i testirati na uređajima.
8. Podesiti Supabase test tajne da integracioni testovi ne budu preskočeni.
9. Dodati E2E testove za dva naloga, duple/istovremene poteze, timeout, prekid mreže, ponovno povezivanje i nerešeno.
10. Tek nakon toga pokrenuti najmanje 10.000 bot-vs-bot simulacija sa izveštajem po rundama bez sabotaža.

## Zaključak

RuneClash ima koristan temelj za online meč i serverski autoritet u četiri discipline, ali trenutni dokazni nivo nije dovoljan da se potvrdi kompletan, bezbedan 1v1 meč. Ne distribuirati APK i ne predstavljati trenutni build kao spreman za prijateljski duel dok se blokatori ne zatvore.
