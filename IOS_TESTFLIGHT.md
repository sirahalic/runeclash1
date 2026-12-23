# RuneClash za iPhone — TestFlight

RuneClash koristi Capacitor i već ima iOS paket `@capacitor/ios` i Bundle ID `com.runeclash.game`. Workflow `.github/workflows/ios-testflight.yml` pravi iOS arhivu, izvozi IPA i šalje build u TestFlight.

## Šta je potrebno pre prvog pokretanja

1. Aktivno Apple Developer Program članstvo (plaćeno, od Apple-a).
2. App Store Connect aplikacija sa Bundle ID-jem `com.runeclash.game`.
3. App Store Connect API ključ sa pravom pristupa aplikaciji.
4. Apple Distribution sertifikat i App Store provisioning profil za isti Bundle ID.
5. U GitHub repozitorijumu otvori **Settings → Secrets and variables → Actions → New repository secret** i dodaj:

| Secret | Vrednost |
|---|---|
| `IOS_TEAM_ID` | Apple Developer Team ID |
| `IOS_CERTIFICATE_P12_BASE64` | Base64 sadržaj .p12 sertifikata |
| `IOS_CERTIFICATE_PASSWORD` | Lozinka .p12 sertifikata |
| `IOS_PROVISIONING_PROFILE_BASE64` | Base64 sadržaj App Store provisioning profila |
| `IOS_PROVISIONING_PROFILE_NAME` | Ime provisioning profila |
| `APP_STORE_CONNECT_API_KEY_ID` | Key ID |
| `APP_STORE_CONNECT_ISSUER_ID` | Issuer ID |
| `APP_STORE_CONNECT_API_PRIVATE_KEY` | Ceo sadržaj .p8 privatnog ključa |

Ne šalji sertifikate, privatni ključ, lozinke ili recovery kodove u ChatGPT razgovor ili javni repozitorijum. Unesi ih samo kao GitHub Actions secrets.

## Pokretanje

GitHub → Actions → **iOS TestFlight** → **Run workflow** → izaberi granu `security/phase-1-lockdown`.

Ako nedostaje bilo koji secret ili Apple nije odobrio identifikator aplikacije, workflow će stati i prikazati grešku. Uspešan upload ne znači da je aplikacija već dostupna testerima: u App Store Connect treba završiti TestFlight obradu, dodati testere i poslati pozivnice.

## Ograničenja

- Ovaj workflow ne objavljuje aplikaciju javno u App Store.
- Prvi build mora proći Apple obradu i eventualne provere usklađenosti.
- Broj verzije/builda i App Store Connect zapis moraju ostati usklađeni za naredne buildove.
