# RuneClash — PLAN za produkcionu verziju

**Status:** plan za pregled; u ovoj fazi nema izmena aplikacionog koda.  
**Polazna grana:** `main`  
**Ciljne platforme:** Android (Google Play) i iOS (App Store)

## 1. Nalaz početnog pregleda repozitorijuma

Pregledan je ceo trenutni spisak fajlova na `main`, uključujući aplikaciju, konfiguraciju, SQL šemu i migraciju, oba seed paketa, importer, validator i GitHub Actions workflow.

- Aplikacija je trenutno jedna samostalna `index.html` datoteka sa ugrađenim CSS-om i JavaScript-om (oko 33 KB), a ne React/TypeScript/Tailwind projekat.
- `package.json` sadrži Vite i Capacitor Android/iOS pakete, ali nema React, React DOM, TypeScript, Tailwind, Capacitor CLI ni Supabase JS klijent.
- `capacitor.config.ts` cilja `dist`, ali trenutni build je samo Vite build postojeće HTML datoteke.
- Postoji Supabase SQL šema, ali njen dozvoljeni `round_type` skup (`runebreak`, `numberforge`, `flashtrivia`, `mindvault`) nije usklađen sa šest novih disciplina iz migracije.
- Postoji migracija za cilj od 50.000 zadataka i alati za uvoz/proveru sadržaja. Migracija nije potvrđena kao primenjena na živu bazu.
- U repozitorijumu su dva seed paketa po 60 zadataka (ukupno 120), a ne 50.000.
- Postoji GitHub Actions workflow za validaciju sadržaja; nije pronađen workflow za Android build/APK ili iOS build.
- Trenutni `index.html` prikazuje lokalni bot duel i šest disciplina; nema dokaza o aktivnom Supabase povezivanju, pravom matchmaking-u, sobama sa kodom, server-side bodovanju ili trajnom profilu.
- Prema trenutnom kodu, engleski interfejs nije kompletan. Postojeća igra zato nije spremna za objavu u prodavnicama.

Ovo je statički pregled repozitorijuma. Build, izvršavanje u pregledaču, SQL migracija i mobilni build nisu pokretani u ovoj fazi.

## 2. Ciljna arhitektura

- **Frontend:** Vite + React + TypeScript + Tailwind CSS; modularne komponente, stranice, game engine i tipizovani modeli.
- **Mobilno:** Capacitor za Android/iOS, sa bezbednim upravljanjem status bar-om, tastaturom, safe-area i životnim ciklusom aplikacije.
- **Backend:** Supabase Auth, Postgres, RLS, Realtime privatni kanali i Edge Functions za matchmaking, meč, validaciju poteza, bodovanje i sabotaže.
- **Sadržaj:** kanonski ID zadatka, odvojeni prevodi `sr` i `en`, lokalna/globalna arena, poreklo/licenca i datum provere; neaktivni sadržaj dok ne prođe automatsku i uredničku kontrolu.
- **Testiranje:** Vitest za logiku, React Testing Library za UI, Playwright za ključne tokove, SQL/RLS provere i CI build. Testovi moraju proveravati pravila igre, ne samo da li se aplikacija otvara.

## 3. Pravila igre — specifikacija koju treba očuvati

Glavna partija, u tačno ovom redosledu:

1. **Slagalica — 45 s:** najduža ispravna reč od zadatih slova.
2. **MemoryStrike — 75 s:** tri nivoa od po 25 s; 4, 6 i 8 polja. Dok se niz prikazuje, polja ostaju vidljiva; skrivanje počinje tek nakon prikaza.
3. **Kombinacije — 60 s:** tajna kombinacija od 4 polja; dozvoljeni simboli su voda, vatra, kovanica i čekić; ponavljanje je dozvoljeno; 7 pokušaja; povratna informacija mora razlikovati tačan simbol na tačnom mestu i tačan simbol na pogrešnom mestu.
4. **Spojnice — 50 s:** 8 parova.
5. **Pitanja — 60 s:** 6 pitanja, svako sa 10 s.
6. **Asocijacije — 75 s:** 4 kolone, tragovi i konačno rešenje; konačan odgovor se bira između 4 ponuđene opcije.

Između rundi prikazuje se rezultat 3 sekunde. **NumberForge ostaje poseban mod**, van obavezne šestodisciplinarne partije. Dodaje se kratki mod od 3 nasumično izabrane runde.

### Bodovanje i potezi

Pre implementacije mora se zaključati jedinstvena tabela bodovanja za svih šest disciplina, oba igrača i sabotaže. Server je jedini autoritet za rezultat, rokove, redosled poteza i završetak meča. Klijent ne sme moći da dodeli sebi poene niti da pošalje unapred rešenje protivniku.

### Sabotaže

- Energija: najviše 10; troši se samo kada je potez sabotaže stvarno prihvaćen i primenjen.
- Led (3): zamrzava 2 polja.
- Magla (4): traje 4 sekunde.
- Haos (5): meša raspored 5 sekundi.
- Svaka sabotaža ima server-side proveru energije, validnog cilja, cooldown-a i zaštitu od ponovljenog zahteva.
- U MemoryStrike sabotaža ne sme sakriti polja dok je prikaz sekvence u toku.

## 4. Plan rada po fazama

Svaka faza ide kroz zasebnu granu i pull request. Sledeća faza počinje tek posle korisnikovog „DALJE“ i zatvaranja kriterijuma prethodne faze.

| Faza | Sadržaj | Kriterijum za završetak |
|---|---|---|
| 0. Plan i audit | Ovaj dokument, inventar, rizici, zaključana specifikacija | PR plana pregledan i odobren |
| 1. Stabilizacija prototipa | Testovi trenutnih pravila, popis bugova, snimak ponašanja, bez gubitka postojeće igre | Testovi za tajmere, poteze, bodove, runde i prekide prolaze |
| 2. Modularni frontend | Migracija na Vite/React/TypeScript/Tailwind, struktura modula, tipovi i routing | `npm run build`, lint i unit testovi prolaze; prototip funkcionalno sačuvan |
| 3. Game engine | Šest disciplina, NumberForge poseban mod, kratki mod, 3 s između rundi, animacije/zvuk/vibracija/tutorijal | Deterministički testovi svih pravila i vremenskih ograničenja |
| 4. Dizajn i pristupačnost | Originalan RuneClash UI; paleta #0b0d17, #7c4dff, #00e5ff, #ffca28; upotreba jednom rukom, čitljivost, reduced motion i pristupačnost | Mobilni viewport testovi i provera osnovne pristupačnosti |
| 5. Supabase model i sadržaj | Usklađena šema, migracije, RLS, prevodi, arene, licence rečnika, JSON pipeline i kontrola duplikata | Migracije proverene na test projektu; RLS testovi; validacija batch-eva |
| 6. Bezbedan meč server | Edge Functions, server clock, tajni odgovori, idempotency, rate limits, anti-spam i audit događaja | Testovi pokušaja varanja, ponovljenih poteza, isteka vremena i konkurentnih zahteva |
| 7. Online funkcije | Matchmaking, soba/kod, bot nakon 3 s jasno označen, reconnect 30 s, napuštanje = poraz | Dva stvarna klijenta mogu završiti meč; test mrežnih prekida |
| 8. Nalozi i meta-igra | Profil, trofeji, lige, rang-lista, turnir, dnevni izazov, prijava/blokiranje i žalba | RLS i autorizacioni testovi za svaki korisnički resurs |
| 9. Mobilna integracija | Capacitor Android/iOS, status bar, safe areas, deep links, offline/error stanja | Android debug APK i iOS simulator build prolaze |
| 10. Zaštita platforme i privatnosti | Play Integrity / App Attest gde je podržano, FLAG_SECURE gde je smisleno, zaštita od overlay-a u okviru mogućnosti OS-a, brisanje naloga i minimizacija podataka | Dokumentovane platformске granice i testovi; nema tvrdnje da klijentska zaštita zaustavlja snimanje/varanje u potpunosti |
| 11. CI/CD i izdanje | GitHub Actions test/build, debug APK artefakt, potpisani AAB preko GitHub Secrets, iOS uputstvo i release checklist | Čist CI prolaz; potpisivanje testirano bez tajni u repozitorijumu |
| 12. Store readiness | Politike privatnosti, uslovi, rating, listing, screenshot-i, deklaracije podataka, test track/TestFlight i završna QA | Provera Google Play i App Store zahteva i odobrenje vlasnika naloga |

## 5. Sadržaj i ciljevi baze

Cilj ostaje 50.000 zadataka kroz šest disciplina, uz postojeću raspodelu:

- Slagalica: 10.000
- MemoryStrike: 5.000
- Kombinacije: 5.000
- Spojnice: 10.000
- Pitanja: 15.000
- Asocijacije: 5.000

Početni repozitorijum trenutno sadrži 120 seed zadataka. Do 50.000 se dolazi urednički proveravanim serijama, bez automatskog izmišljanja činjenica. Svaki činjenični kviz zadatak mora imati izvor, URL i datum provere. Rečnik mora imati jasno utvrđenu otvorenu licencu i atribuciju. Isti ID se koristi za srpski i engleski tekst. Sandžak sadržaj mora biti geografski precizan, neutralan i zastupljen bez omalovažavanja bilo koje zajednice.

## 6. Bezbednost, privatnost i pravila prodavnica

- RLS po principu najmanjih privilegija; privatni Realtime kanali; nikada ne izlagati service-role ključ aplikaciji.
- Odgovori i ispravna rešenja ostaju server-side do zatvaranja pitanja/runde.
- Server meri vreme i validira svaku akciju; nonce/sekvenca i jedinstveni ID poteza sprečavaju replay.
- Rate limiting, detekcija neuobičajenih obrazaca, ljudska provera i žalbeni postupak.
- Play Integrity i App Attest tretirati kao signale integriteta, ne kao nepogrešivu zaštitu. FLAG_SECURE i blokiranje overlay-a zavise od platforme i ne mogu garantovati sprečavanje snimanja na svim uređajima.
- Minimalni podaci, bez nepotrebnog praćenja; jasna politika privatnosti; brisanje naloga i podataka; prijava i blokiranje korisnika; moderacija nadimaka i sadržaja.
- Posebna procena zaštite dece, roditeljskih saglasnosti i uzrasta. COPPA se primenjuje samo ako je relevantno tržište/uzrast obuhvaćen; GDPR i srpski ZZPL zahtevaju pravnu procenu stvarnih tokova podataka. Potrebna je provera važećih pravila Google Play i Apple App Store pre objave.
- Ovo je tehnički plan, ne pravno mišljenje. Vlasnik aplikacije mora obezbediti pravnu proveru, politiku privatnosti, kontakt za podršku i store naloge.

## 7. Rizici i zavisnosti

1. Potreban je pristup Supabase test projektu i potvrda da li postojeća baza sadrži podatke koje treba sačuvati.
2. Pre online razvoja mora se razrešiti neslaganje trenutne SQL šeme i šest novih tipova zadataka.
3. Potrebna je konačna tabela bodovanja i pravilo poteza za sve discipline; bez toga se ne sme tvrditi da je kompetitivno bodovanje završeno.
4. Za Android potpisivanje vlasnik obezbeđuje keystore i tajne u GitHub Secrets. Za iOS su potrebni Apple Developer nalog i macOS/Xcode okruženje.
5. Objavljivanje zahteva stvarne naloge, test uređaje, privatnost/pravnu proveru i odobrenje prodavnica.

## 8. Pravilo prihvatanja svake faze

Za svaku fazu:
- poseban PR, bez direktnog menjanja `main`;
- automatski testovi i produkcioni build moraju proći;
- greške se popravljaju pre sledeće faze;
- korisnik dobija kratak opis, korake za testiranje, šta mora sam da uradi i šta nije provereno;
- nema tvrdnje „spremno za prodavnice“ dok kompletan release checklist nije prošao na stvarnim uređajima i nalozima.

---
**Sledeći korak:** pregledati i odobriti ovaj plan. Nakon toga faza 1 počinje tek kada korisnik napiše „DALJE“.
