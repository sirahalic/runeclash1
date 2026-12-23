# RuneClash — QA status (2026-12-23)

Ovaj izveštaj opisuje provereno stanje grane `security/phase-1-lockdown` i živog Supabase projekta `zssloxhbxovsjotjfxxd`. Ne predstavlja potvrdu da je aplikacija spremna za javno objavljivanje.

## Trenutno stanje

| Oblast | Status | Dokaz |
|---|---|---|
| Radna grana | URAĐENO | Sve izmene su na `security/phase-1-lockdown`; `main` nije menjan. |
| Pull request | NIJE ZAVRŠEN | PR #4 je otvoren, draft, nije merge-ovan. |
| Supabase projekat | URAĐENO | Projekat je dostupan; 35 migracija je evidentirano. |
| Edge Functions | URAĐENO | 11/11 funkcija je ACTIVE i `verify_jwt=true`, uključujući `content-editorial`. |
| Security tests | PROLAZI | GitHub Actions run 51241105255: SUCCESS. |
| Quality gates | PROLAZI | GitHub Actions run 51241105227: SUCCESS. |
| Provera seed sadržaja | PADA | GitHub Actions run 51241105211: FAILURE; detalji ispod. |
| Android debug APK | PROLAZI | Run 51241105206: SUCCESS. Artefakt `runeclash-debug-apk`, ID 17624381720. |
| Produkcioni APK | NIJE SPREMAN | Postoji debug APK, ne potpisan release za Google Play. |
| Test sa dva stvarna igrača | NIJE TESTIRANO | U bazi je 0 Auth korisnika, 0 igrača i 0 mečeva. |
| Mrežni prekid na živom meču | NIJE TESTIRANO | Postoje automatski testovi reconnect logike, ali ne i potvrđen test na dva uređaja. |

## Živa baza — provereno

| Disciplina | Ukupno zadataka | Aktivno |
|---|---:|---:|
| Slagalica | 20 | 0 |
| MemoryStrike | 20 | 0 |
| Kombinacije | 20 | 0 |
| Spojnice | 20 | 0 |
| Pitanja | 177 | 0 |
| Asocijacije | 20 | 0 |
| **Ukupno** | **277** | **0** |

Svi postojeći zadaci trenutno imaju `editorial_status='predlog'` i `active=false`. Migracija `content_editorial_workflow` je promenila prethodno aktivne redove. Nije pronađen pouzdan spisak ID-jeva prethodno aktivnih zadataka niti potvrđen point-in-time backup. Ne aktivirati zadatke nasumično i ne menjati postojeću aktivnost bez izričitog odobrenja korisnika.

Svih šest redova u `round_engine_registry` imaju `ready=false`. To je ispravno dok sadržaj i engine-i ne prođu proveru.

## Zašto provera sadržaja pada

Run 51241105211 pokazuje da seed paketi nisu spremni za uvoz/odobravanje:
- Zadaci iz `batch-001-60-tasks.json` i `batch-002-60-tasks.json` nemaju potrebne izvore, HTTPS adrese i licence.
- Primeri Spojnica u tim paketima imaju po 4 para, a pravilo zahteva tačno 8.
- Više Asocijacija sadrži rešenje u tragu ili preklapanje sa konačnim rešenjem.
- `incult-quiz-rs-32-tasks.json` nema dokaz licence i proverljive izvore; ne uvoziti/aktivirati dok se prava ne razjasne.

Ovi zadaci ostaju predlozi. Ne popunjavati izvore, licence ili datume provere izmišljanjem.

## Šta još mora da se završi

1. Proveriti i popraviti sadržaj; samo urednički odobreni zadaci smeju postati aktivni.
2. Pripremiti i licencno proveriti rečnik Slagalice.
3. Proveriti admin pristup: `content-editorial` zahteva `app_metadata.role='admin'`; dodela nije potvrđena.
4. Potvrditi Supabase anonimnu prijavu i testirati prijavu korisnika.
5. Testirati kompletan meč sa dva odvojena naloga: svih šest disciplina, bodovanje, taj-brejk, poziv prijatelju, prekid i povratak veze.
6. Ispraviti sve greške, ponoviti CI, napraviti potpisan Android release i tek onda razmotriti objavu.

## Pravilo zaštite postojećih zadataka

Ne deaktivirati, brisati, prepisivati niti menjati aktivnost postojećih zadataka bez izričitog odobrenja korisnika. Novi uvezeni zadaci ostaju `active=false` i `editorial_status='predlog'` dok ne prođu proveru i odobrenje.

**Zaključak:** osnovni serverski engine-i, zaštita, CI testovi i debug APK postoje. RuneClash još nije spreman za javno puštanje ili potvrđenu online partiju sa dva igrača.