# RuneClash — QA status (2026-12-23)

Status je zasnovan na stvarnim rezultatima GitHub Actions i živog Supabase projekta `runeclash` (`zssloxhbxovsjotjfxxd`). Ovaj izveštaj razlikuje uspešan build/test od stvarno igrive produkcione partije.

## Rezultat provere

| Oblast | Status | Dokaz |
|---|---|---|
| Supabase projekat | URAĐENO | Projekat je `ACTIVE_HEALTHY`, region `eu-north-1`, PostgreSQL 17. |
| SQL migracije | URAĐENO | `list_migrations` vraća 32 primenjene migracije, zaključno sa `optimize_rls_auth_calls`. |
| Edge Functions | URAĐENO | 10/10 funkcija je `ACTIVE`, sve sa `verify_jwt=true`: `get-match-state`, `submit-move`, `matchmaking`, `slagalica`, `memorystrike`, `kombinacije`, `spojnice`, `asocijacije`, `tiebreak`, `friend-invites`. |
| Supabase Security / Performance / Health checks | URAĐENO | `get_issues(type=all,severity=warning)` vratio je praznu listu; sva tri tipa provera su `complete`. |
| GitHub Security tests | URAĐENO | Run `51230276010`, conclusion `success`; korak `npm run test:security` je uspešan. |
| GitHub Quality gates | URAĐENO | Run `51230275892`, conclusion `success`; build aplikacije i security schema tests su uspešni. |
| Android debug APK | URAĐENO | Run `51230275914`, conclusion `success`; svi koraci build-a i upload-a su uspešni. Artefakt `runeclash-debug-apk`, ID `17620102755`, SHA-256 `7db49a97dd35322fdc12e0d8a56fefe78d43bc5dd602dcb72c37fc8fbdb86fe5`. |
| Seed sadržaj | DELIMIČNO | U živu bazu ubačeno je 277 zadataka kao `active=false`: po 20 za Slagalicu, MemoryStrike, Kombinacije, Spojnice i Asocijacije, plus 177 urednički odobrenih pitanja. Provera strukture pitanja potvrdila je četiri ponuđena odgovora, tačan indeks, izvor i datum provere; upit potvrđuje unos 277 zadataka i prevoda. |
| Pitanja | NIJE SPREMNO | U bazi je 0 pitanja. Seed primeri bez urednički potvrđenih izvora nisu uvezeni. |
| Produkciona spremnost disciplina | NIJE | `round_engine_registry` prikazuje svih šest disciplina sa `ready=false`; nema odobrenih aktivnih zadataka. |
| Aktivacija seed sadržaja | NAMERNO NIJE | Uvezeni zadaci ostaju neaktivni dok se ne završi urednička provera. Ne aktivirati neproverene odgovore samo da bi se zaobišao readiness gate. |
| Živi meč sa dva igrača | NIJE PROVERENO | Baza ima 0 igrača i 0 mečeva; nije izvršen end-to-end test sa dva stvarna naloga/uređaja. |
| Spori internet, prekid i povratak | NIJE PROVERENO | Postoje testovi reconnect logike, ali nije izvršena mrežna simulacija na živom meču niti fizičkim telefonima. |
| Auth/anonimna prijava | NIJE PROVERENO | Nema kreiranih Auth korisnika; konfiguracija anonymous sign-in nije potvrđena kroz dashboard. |
| Kompletan 50.000 zadataka | NIJE | Ciljevi su 10k Slagalica, 5k MemoryStrike, 5k Kombinacije, 10k Spojnice, 15k Pitanja, 5k Asocijacije. Trenutno je u bazi 277 neaktivnih zadataka. |

## Trenutni sadržaj baze

| Disciplina | Ukupno uvezeno | Aktivno | Cilj |
|---|---:|---:|---:|
| Slagalica | 20 | 0 | 10.000 |
| MemoryStrike | 20 | 0 | 5.000 |
| Kombinacije | 20 | 0 | 5.000 |
| Spojnice | 20 | 0 | 10.000 |
| Pitanja | 177 | 0 | 15.000 |
| Asocijacije | 20 | 0 | 5.000 |
| **Ukupno** | **277** | **0** | **50.000** |

## Zaključak

Infrastruktura, migracije, deployment funkcija, CI testovi i Android debug APK su uspešno provereni. RuneClash još NIJE spreman za javnu/produkcijsku partiju: nema aktivnog odobrenog sadržaja, svih šest readiness gate-ova je zatvoreno i nije odigran meč sa dva stvarna igrača. APK je debug build, ne potpisan release za Google Play.

Sledeći obavezni koraci: urednički proveriti i uvesti sadržaj za svaku disciplinu, pripremiti validan rečnik Slagalice, potvrditi Auth podešavanja, proći readiness gate-ove, pa testirati kompletan meč i mrežne prekide na dva uređaja. Ne menjati `main`; rad ostaje na grani `security/phase-1-lockdown`.


## Dodatna provera zaštite naloga (2026-12-23)

| Provera | Rezultat |
|---|---|
| Tačan spisak Edge Functions | 10 funkcija, sve `ACTIVE`, `verify_jwt=true`: `matchmaking`, `friend-invites`, `get-match-state`, `submit-move`, `slagalica`, `memorystrike`, `kombinacije`, `spojnice`, `asocijacije`, `tiebreak`. |
| Direktno čitanje odgovora iz baze | BLOKIRANO: `authenticated` nema SELECT nad `tasks` i `task_translations`. |
| Direktna izmena meča i rezultata | BLOKIRANO: nema UPDATE nad `matches`, `match_rounds`, `match_round_player_scores`; nema INSERT u `match_moves`. |
| Izmena rejtinga igrača | PRONAĐEN PROPUST I POPRAVLJEN: migracija `202612230035_player_update_column_lockdown.sql` ukida UPDATE nad `players.rating`; ostavlja samo `nickname`, `country_code`, `locale`. Ponovni SQL upit potvrđuje da je `can_change_rating=false`. |
| Ponovna provera pristupa | Prošlo: `can_read_tasks=false`, `can_read_translations=false`, `can_change_match=false`, `can_change_rounds=false`, `can_insert_moves=false`, `can_change_scores=false`. |
| GitHub Security tests nakon popravke | Run `51231495209`: SUCCESS. |
| GitHub Quality gates nakon popravke | Run `51231495220`: SUCCESS. |
| GitHub Android APK nakon popravke | Run `51231495199`: build pokrenut; konačni rezultat i artefakt proveriti u Actions. |
| Dva odvojena igrača / kod sobe / kompletan meč | NIJE TESTIRANO: nema Auth korisnika ni mečeva u projektu; svih šest disciplina je `ready=false`, jer nema aktivnog odobrenog sadržaja. Bez dva stvarna Auth naloga nije moguće pošteno potvrditi kompletan meč. |

