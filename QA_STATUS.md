# RuneClash — QA status

Status is based on repository inspection and GitHub Actions only. A passing static test is not a substitute for a live two-player match.

| Zahtev | Status | Dokaz u repozitorijumu | Šta još nedostaje |
|---|---|---|---|
| Redosled šest disciplina | DELIMIČNO | `RULES.md`; `supabase/migrations/202612230032_pitanja_orchestration_prepare.sql`; `tests/match-orchestration.test.mjs` | Primena migracija na živom Supabase projektu i stvarna partija. |
| Slagalica serverski engine | DELIMIČNO | `supabase/migrations/202612230009_slagalica_server_engine.sql`; `src/runeclash-slagalica.js`; `tests/slagalica-client.test.mjs` | Spremnost rečnika i živi meč nisu potvrđeni. |
| MemoryStrike serverski engine | DELIMIČNO | `supabase/migrations/202612230012_memorystrike_server_engine.sql`; `src/runeclash-memorystrike.js`; `tests/memorystrike-client.test.mjs` | Živi meč i oba uređaja nisu testirani. |
| Kombinacije serverski engine | DELIMIČNO | `supabase/migrations/202612230014_kombinacije_server_engine.sql`; `src/runeclash-kombinacije.js`; `tests/kombinacije-client.test.mjs` | Readiness gate traži 500 aktivnih zadataka; živi backend nije dostupan. |
| Spojnice serverski engine | DELIMIČNO | `supabase/migrations/202612230018_spojnice_server_engine.sql`; `supabase/functions/spojnice/index.ts`; `src/runeclash-spojnice.js`; `tests/spojnice-client.test.mjs` | Potrebno 500 validnih aktivnih zadataka sa osam parova; postojeći seed podaci nisu dovoljni. |
| Pitanja serverski engine i priprema šest pitanja | DELIMIČNO | `supabase/migrations/202612230006_pitanja_server_engine.sql`; `supabase/migrations/202612230031_prepare_pitanja_round.sql`; `tests/pitanja-preparation.test.mjs` | Potrebno 500 aktivnih validnih pitanja i live test. |
| Asocijacije serverski engine | DELIMIČNO | `supabase/migrations/202612230021_asocijacije_server_engine.sql`; `supabase/functions/asocijacije/index.ts`; `src/runeclash-asocijacije.js`; `tests/asocijacije-client.test.mjs` | Potrebno 500 validnih aktivnih zadataka; live test nije urađen. |
| Bodovanje i tajmeri prema pravilima | DELIMIČNO | `RULES.md`; discipline migrations; testovi za svaku disciplinu | Nije urađen potpuni dinamički test svih granica i bodova protiv živog servera. |
| Dva igrača i automatski prelaz rundi | DELIMIČNO | `supabase/functions/matchmaking/index.ts`; migrations 013–033; `tests/match-orchestration.test.mjs` | Nije odigran kompletan meč na dva naloga. |
| Poziv prijatelju | DELIMIČNO | `supabase/migrations/202612230030_friend_invites.sql`; `supabase/functions/friend-invites/index.ts`; `src/runeclash-friend-invite.js`; `tests/friend-invites.test.mjs` | Potrebno je deploy-ovati Supabase funkciju i testirati kod na dva telefona. |
| Taj-brejk za nerešen rezultat | DELIMIČNO | `supabase/migrations/202612230028_match_tiebreak.sql`; `src/runeclash-tiebreak.js`; `tests/tiebreak.test.mjs` | Nije potvrđen na živom meču. |
| Reconnect rok od 30 sekundi | DELIMIČNO | `supabase/migrations/202612230026_reconnect_grace_period.sql`; `src/runeclash-matchmaking.js`; `tests/reconnect.test.mjs` | Nisu izvršeni mrežni prekidi i lifecycle testovi na fizičkim telefonima. |
| Spori internet i gubitak veze | NIJE | Reconnect/polling kod postoji; `tests/reconnect.test.mjs` | Nije pokrenuta mrežna simulacija (latency, packet loss, offline). |
| Izlazak iz aplikacije i povratak | NIJE | Serverski heartbeat i reconnect logika postoje | Nije testirano na Android/iOS lifecycle-u. |
| Dupli klik i ponovljeni potez | DELIMIČNO | Idempotency u server engine-ima; testovi discipline | Nije izvršen end-to-end konkurentni test na živom backend-u za svih šest disciplina. |
| Istek vremena | DELIMIČNO | Serverski deadline-i u SQL funkcijama i testovi | Nisu testirane sve granične milisekunde na živom Supabase satu. |
| Lažni poeni i čitanje rešenja iz klijenta | DELIMIČNO | RLS, service-role RPC, privatni server_state i testovi Spojnice/Asocijacija/taj-brejka | Nije urađen potpuni penetration test svih funkcija i izgrađenog APK-a. |
| Mali i veliki ekrani | NIJE | Responsive CSS u `index.html` | Nije urađeno vizuelno testiranje na fizičkim uređajima i različitim viewport-ima. |
| Č, Ć, Š, Ž, Đ i LJ, NJ, DŽ | DELIMIČNO | UTF-8 HTML i srpski tekst u UI/sadržaju | Nije sproveden kompletan test renderovanja, pretrage i unosa na više tastatura/uređaja. |
| Android APK | DELIMIČNO | `.github/workflows/android-apk.yml`; `capacitor.config.ts`; `ANDROID_TESTING.md` | Čeka se uspešan APK artefakt za poslednji commit; online build traži GitHub Actions promenljive. |
| Živi Supabase backend | NIJE | `supabase/config.toml` i migrations su pripremljeni | Supabase konektor ne prikazuje nijedan projekat; migracije/funkcije nisu deploy-ovane. |
| Sabotaža | UKLONJENO IZ OPSEGA | `RULES.md`; `tests/security/no-sabotage.test.mjs` | Nije deo aplikacije niti QA plana. |

## Automatizovane provere

- GitHub Actions `Security tests` i `Validate content bank` prošli su na commit-u `51677b4` (Security tests: SUCCESS; APK workflow je u toku).
- Poslednji CI za commit `51677b4` pokrenut je; konačan rezultat proveriti u Actions tabu.
- Android APK build je zaseban workflow i mora imati status SUCCESS i artefakt `runeclash-debug-apk`.
- SQL migracije nisu izvršene na Supabase projektu u ovoj proveri.
