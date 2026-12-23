# RuneClash — bezbedan uvoz odobrenih pitanja

## Odobreni skup

`supabase/seeds/approved-pitanja-151-349.json` sadrži 177 pitanja:
- 148 iz ranije pregledanog paketa 151–300;
- 29 iz paketa 301–349 sa izvorima navedenim po pitanju.

Kod paketa 151–300 `source_url` vodi do pregledanog CSV fajla, a ne do nezavisnog primarnog izvora za svako pitanje. Zato je taj skup označen kao ranije urednički pregledan, a ne kao nezavisno dokumentovan po pojedinačnom pitanju.

Paket 1451–2200 nije uključen: trenutno je označen kao urednički pregledan/neaktivan, a nije za svako pitanje nezavisno potvrđen izvor.

Sva pitanja ostaju `active: false`; uvoz ih ne uključuje u aktivnu igru.

## Preduslovi

1. Povezati pravi Supabase projekat i proveriti da sadrži `public.tasks` i `public.task_translations`, kao i migraciju `202612230001_content_bank_50000.sql`.
2. Primeniti migraciju `202612230017_atomic_approved_question_import.sql`.
3. Držati `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY` samo u lokalnom/CI okruženju. Nikada ih ne stavljati u klijentski kod ili Git.

## Dry-run — ne menja bazu

```bash
node scripts/import-approved-questions.mjs supabase/seeds/approved-pitanja-151-349.json
```

## Stvarni uvoz

Tek nakon potvrde projekta i primene migracije:

```bash
export SUPABASE_URL="https://PROJECT_REF.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="..."
node scripts/import-approved-questions.mjs supabase/seeds/approved-pitanja-151-349.json --apply
```

## Zaštitne mere

- Provera jedinstvenih ID-jeva, promptova i SHA-256 hash vrednosti.
- Provera četiri različite opcije i tačnog indeksa odgovora.
- Provera izvora, datuma provere, težine i srpskog prevoda.
- RPC prima samo globalna pitanja discipline `pitanja` sa `active=false`.
- Ceo batch se izvršava u jednoj PostgreSQL transakciji; greška prekida ceo uvoz.
- Ponovni uvoz istog sadržaja je idempotentan; postojeći prevodi se porede, a nedostajući dodaju.
- ID sa drugim sadržajem ili konfliktan prevod prekida transakciju.
- Duplikat sadržaja pod drugim ID-jem se preskače.
- RPC nema DELETE/UPDATE putanju i dostupan je samo ulozi `service_role`.
- Nema automatske aktivacije pitanja.

## Status

Supabase MCP trenutno ne prikazuje nijedan projekat. Seed, migracija i importer su pripremljeni u Git grani, ali nisu primenjeni na udaljenu bazu. Posle povezivanja projekta treba izvršiti SELECT kontrolu broja i statusa uvezenih redova.
