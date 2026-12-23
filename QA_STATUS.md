# RuneClash — QA status (2026-12-23)

Ovaj izveštaj opisuje provereno stanje grane `security/phase-1-lockdown` i živog Supabase projekta `zssloxhbxovsjotjfxxd`. Ne predstavlja potvrdu da je aplikacija spremna za javno objavljivanje.

## Trenutno stanje

| Oblast | Status | Dokaz |
|---|---|---|
| Radna grana | URAĐENO | Sve izmene su na `security/phase-1-lockdown`; `main` nije menjan. |
| Pull request | NIJE ZAVRŠEN | PR #4 je otvoren, draft, nije merge-ovan. |
| Supabase projekat | URAĐENO | Projekat ACTIVE_HEALTHY; 40 migracija evidentirano. |
| Edge Functions | URAĐENO | 11/11 funkcija je ACTIVE i `verify_jwt=true`, uključujući `content-editorial`. |
| Security tests | PROLAZI | GitHub Actions run 51244144330: SUCCESS; 101 testova, 96 prošlo, 0 palo, 5 preskočeno. |
| Quality gates | PROLAZI | GitHub Actions run 51244144321: SUCCESS; web build i security tests prošli. |
| Provera seed sadržaja | PADA | GitHub Actions run 51244147484: FAILURE; 112 predloga ima 173 greške. |
| Android debug APK | U TOKU | Run 51244144430: web build i Capacitor sync su prošli; Android debug build još traje. |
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

## Poslednja izmena pravila Pitanja

Na osnovu ranije odobrenog pravila usklađen je serverski engine: 11 pitanja po partiji, 10 sekundi po pitanju, +6 za tačan odgovor, 0 za netačan, maksimalno 66. Isti odgovor se prihvata samo jednom. Usklađeni su i serverski skor constraint (66 poena) i automatski prelaz kroz 11 pitanja. Migracije: `align_pitanja_eleven_questions_six_points`, `align_pitanja_round_advance_to_eleven`, `raise_pitanja_round_score_cap_to_66`. Live SQL provera potvrđuje 11 zadataka, +6/0 i CHECK limit 66.

Kombinacije su prebačene na algoritamsko generisanje četiri simbola i tajne kombinacije; više ne zavise od `public.tasks`. Uklonjen je i pogrešan zahtev za 500 ručno unetih Kombinacija. Live SQL provera potvrđuje generator i readiness funkciju bez tog uslova. Migracija: `make_kombinacije_algorithmic`.

Readiness pragovi su usklađeni sa odobrenim ciljevima: Spojnice 300 setova i Asocijacije 300 zadataka. Migracija: `adjust_spojnice_asocijacije_content_targets`. Iz dva seed paketa uklonjeno je 40 ručnih stavki za MemoryStrike i Kombinacije, jer su te discipline algoritamske.

## Zašto provera sadržaja pada

Run 51242187483 pokazuje da seed paketi nisu spremni za uvoz/odobravanje:
- Zadaci iz `batch-001-60-tasks.json` i `batch-002-60-tasks.json` nemaju potrebne izvore, HTTPS adrese i licence.
- Primeri Spojnica u tim paketima imaju po 4 para, a pravilo zahteva tačno 8.
- Više Asocijacija sadrži rešenje u tragu ili preklapanje sa konačnim rešenjem.
- `incult-quiz-rs-32-tasks.json` nema dokaz licence i proverljive izvore; ne uvoziti/aktivirati dok se prava ne razjasne.

Ovi zadaci ostaju predlozi. Ne popunjavati izvore, licence ili datume provere izmišljanjem. Posebno: Slagalica ima rešenja kraća od 7 slova i nema odobren rečnik; Spojnice imaju po 4 para umesto 8; Pitanja nemaju dokazive izvore/licence; Asocijacije imaju tragove koji sadrže rešenja ili se preklapaju sa konačnim rešenjem; Incult paket nema dokaz licence.

## Šta još mora da se završi

1. Proveriti i popraviti sadržaj; samo urednički odobreni zadaci smeju postati aktivni.
2. Pripremiti i licencno proveriti rečnik Slagalice.
3. Proveriti admin pristup: `content-editorial` zahteva `app_metadata.role='admin'`; dodela nije potvrđena.
4. Potvrditi Supabase anonimnu prijavu i testirati prijavu korisnika.
5. Testirati kompletan meč sa dva odvojena naloga: svih šest disciplina, bodovanje, taj-brejk, poziv prijatelju, prekid i povratak veze.
6. Ispraviti sve greške, ponoviti CI, napraviti potpisan Android release i tek onda razmotriti objavu.

## Pravilo zaštite postojećih zadataka

Ne deaktivirati, brisati, prepisivati niti menjati aktivnost postojećih zadataka bez izričitog odobrenja korisnika. Novi uvezeni zadaci ostaju `active=false` i `editorial_status='predlog'` dok ne prođu proveru i odobrenje.

**Zaključak:** osnovni serverski engine-i, zaštita, CI testovi i debug APK postoje. RuneClash još nije spreman za javno puštanje ili potvrđenu online partiju sa dva igrača. Najnoviji debug APK je izgrađen, ali zbog 0 odobrenih/aktivnih zadataka i `ready=false` za svih šest disciplina nije upotrebljiv za pravi kompletan meč.