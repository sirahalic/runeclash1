# Uvoz sadržaja u RuneClash

## Bezbedan uvoz

Importer je `scripts/import-content.mjs`. Koristi Supabase REST API i service-role ključ samo iz lokalnog okruženja ili tajni CI okruženja. **Nikada ne stavljaj ključ u HTML, JSON batch, GitHub commit ili aplikaciju.**

Podešavanje promenljivih okruženja:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Pokretanje:
```sh
npm run import:content -- supabase/seeds/batch.json
```

## Batch format

Primer se nalazi u `supabase/seeds/task-template.json`. Svaki zadatak sadrži:
- jedinstveni `id`;
- `round_type`: jednu od šest disciplina;
- `category`, `difficulty` (1–5), `arena_scope`;
- `payload`: format specifičan za disciplinu;
- najmanje jedan prevod u `translations`;
- za činjenična pitanja obavezne su `source_name`, `source_url` i `verified_at`.

Importer računa SHA-256 otisak sadržaja, preskače postojeće ID-jeve i duplikate, radi u manjim serijama i upisuje zadatke kao neaktivne. Aktiviranje sledi tek posle provere.

## Napomena o trenutnoj igri

Trenutni `index.html` i dalje koristi lokalne nizove podataka i nema aktivnu vezu sa Supabase bazom. Ovaj importer priprema pouzdan unos u bazu, ali ne prebacuje automatski igru na dinamičko učitavanje zadataka. To je zaseban naredni korak.
