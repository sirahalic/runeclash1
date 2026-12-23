# RuneClash security and server-engine tests

## Local run

```sh
npm run test:security
npm run build
```

Schema and contract tests run locally. Supabase integration tests are skipped unless
all required environment variables are configured.

## Supabase integration environment

Use a **dedicated test Supabase project**, never production. Seed one active test match,
one active Pitanja round, six active reviewed question slots, and an active first
question with a unique canonical answer. Create two authenticated test users: one
participant and one non-participant. Supply:

- `SUPABASE_URL`: test project URL
- `SUPABASE_ANON_KEY`: test project's publishable/anon key
- `RC_TEST_PLAYER_A_JWT`: access token for a match participant
- `RC_TEST_OUTSIDER_JWT`: access token for a user not in the match
- `RC_TEST_MATCH_ID`: seeded match UUID
- `RC_TEST_ROUND_ID`: seeded active Pitanja round UUID
- `RC_TEST_QUESTION_ID`: seeded active question UUID
- `RC_TEST_SECRET_ANSWER`: unique canonical answer used by the seeded question

## Pitanja server engine

Migration `202612230006_pitanja_server_engine.sql` adds six server-only question slots,
a 10-second deadline per question, one accepted answer per player/question, and
per-player round scores. The privileged SQL function calculates the +7 correct-answer
score, 0–3 speed bonus, −3 incorrect-answer penalty, and round floor of zero. Only
the server-computed score delta updates the match score.

The Edge Functions are:

- `POST /functions/v1/get-match-state`: authenticates the caller, checks match
  membership, advances an expired/completed Pitanja question, and returns only the
  current prompt/options and deadline. It never selects or returns `answer_index`.
- `POST /functions/v1/submit-move`: authenticates the caller, rejects extra/client
  score fields, and delegates answer validation, idempotency, deadline enforcement,
  and scoring to the privileged SQL function.

Deploy only to a dedicated test project after applying migrations 003–006 in order:

```sh
supabase db push
supabase functions deploy get-match-state
supabase functions deploy submit-move
```

The Supabase service-role key must exist only in the Edge Function environment.
Never add it to the app, GitHub source, or client configuration.

## Integration test behavior

The integration suite checks:
- same idempotency key returns the original move receipt and does not score twice;
- client-supplied score fields are rejected;
- match state does not disclose canonical answers or server-only fields;
- non-participants cannot read a match;
- unauthenticated callers cannot read match state.

The test suite requires an active question that has not already been answered by the
participant. Use a fresh seeded match/round/question for every integration run.

## Current verification status

The migration and Edge Functions have been committed to
`security/phase-1-lockdown` and read back from GitHub. They have **not** been applied
to Supabase or deployed, and no live database integration test has been run. GitHub
Actions verifies the repository build and static security/schema tests only; it does
not prove that the remote SQL migration or Edge Functions work in a live Supabase
project. The next deployment gate is a dedicated test project and a fresh seeded match.


## Pitanja — povezivanje ekrana sa Supabase klijentom

Frontend koristi `@supabase/supabase-js` i fajl `src/runeclash-online.js`.
Pre pokretanja kopirati `.env.example` u `.env.local` i popuniti:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (publishable/anon ključ; nikada service-role ključ)

U Supabase Dashboard-u uključiti **Authentication → Providers → Anonymous sign-ins**.
Na test projektu primeniti migracije redom 003, 004, 005 i 006, pa deploy-ovati Edge Functions
`get-match-state` i `submit-move`. Service-role ključ ostaje isključivo u Supabase Edge Function secrets.

Ekran Pitanja trenutno prihvata UUID već kreiranog aktivnog meča. Potrebno je da meč već ima
aktivnu rundu tipa `pitanja` i šest unapred upisanih pitanja, a da je pozvana funkcija
`start_pitanja_round`. Automatsko kreiranje meča, matchmaking i priprema šest slotova još nisu
implementirani. Bez tih koraka ekran ne može sam da napravi online duel.

Klijent prikazuje odbrojavanje iz serverskog `deadlineAt`, zaključava sve odgovore odmah po
slanju ili kada server označi da je pokušaj iskorišćen, i periodično osvežava stanje.
Rezultat prikazuje iz serverske tabele `match_round_player_scores`; klijent ne šalje bodove.
