# RuneClash security tests

## Local run

```sh
npm run test:security
```

The schema guard tests always run. Supabase integration tests are skipped unless all
required environment variables are present.

## Supabase integration environment

Use a **dedicated test Supabase project**, never production. Seed one active test match
and one active round with a unique canonical answer. Create two participant test users
(player A and player B) and one authenticated non-participant. Supply:

- `SUPABASE_URL`: test project URL
- `SUPABASE_ANON_KEY`: test project's publishable/anon key
- `RC_TEST_PLAYER_A_JWT`: access token for participant A
- `RC_TEST_OUTSIDER_JWT`: access token for a user not in the match
- `RC_TEST_MATCH_ID`: seeded match UUID
- `RC_TEST_ROUND_ID`: seeded active round UUID
- `RC_TEST_SECRET_ANSWER`: unique canonical answer used by the seeded round

The integration suite expects two authenticated Edge Function endpoints:

- `POST /functions/v1/submit-move`
- `POST /functions/v1/get-match-state`

The move endpoint must return `moveId`, `awardedPoints`, and `score`. Repeating the
same `idempotencyKey` must return the original receipt and score. The state endpoint
must return only the caller-authorized public match/round view, never the canonical
answer or server-side state.

## Current implementation status

These tests define the security contract; they do not implement the Edge Functions.
At the time this suite was added, those functions and a live Supabase test project
were not yet present. Therefore a configured integration run is expected to fail
until the endpoints are implemented and deployed. Do not point these tests at
production. Keep service-role credentials out of test/client environments.
