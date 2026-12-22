# RuneClash security tests

## Local run

```sh
npm run test:security
```

The schema guard tests always run. Supabase integration tests are skipped unless all
required environment variables are present.

## Supabase integration environment

Use a **dedicated test Supabase project**, never production. Seed one active test match
and one active round with a unique canonical answer. Create two authenticated test
users: one participant and one non-participant. Supply:

- `SUPABASE_URL`: test project URL
- `SUPABASE_ANON_KEY`: test project's publishable/anon key
- `RC_TEST_PLAYER_A_JWT`: access token for a match participant
- `RC_TEST_OUTSIDER_JWT`: access token for a user not in the match
- `RC_TEST_MATCH_ID`: seeded match UUID
- `RC_TEST_ROUND_ID`: seeded active round UUID
- `RC_TEST_SECRET_ANSWER`: unique canonical answer used by the seeded round

## Implemented endpoint

`POST /functions/v1/get-match-state` authenticates the bearer token, checks match
membership, and returns a limited match/round view. For the active task it selects
only `prompt` and `options`; it does not select the answer index, task payload,
translation extras, or server-side round state.

Deploy it only after applying the security migrations to a dedicated test project:

```sh
supabase functions deploy get-match-state
```

The service role key must exist only in the Supabase Edge Function environment.
Never add it to the app, GitHub source, test secrets, or client configuration.

## Pending move endpoint

The integration tests also specify the contract for:

- `POST /functions/v1/submit-move`

That endpoint is intentionally not implemented yet. `RULES.md` still marks the
complete game rules as awaiting final approval. Implementing scoring, accepted-move
semantics, and duplicate handling before that approval would risk silently changing
gameplay. The duplicate-move and forged-score tests will become executable once the
approved scoring contract and endpoint are in place.

## Current verification status

The new function and tests have been committed to the security branch and read back
from GitHub. They have **not** been deployed to Supabase or executed against a live
test database. Until the Edge Function is deployed and the integration secrets are
configured, the live authorization and solution-leak checks remain unverified.
