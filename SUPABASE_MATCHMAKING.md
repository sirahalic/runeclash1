# RuneClash — server matchmaking

## Endpoint
Deploy Supabase Edge Function `matchmaking`. It accepts an authenticated POST body:

- Join: `{"action":"join","arenaScope":"global"}`
- Leave: `{"action":"leave"}`

The player identity is taken from the verified bearer JWT. The client cannot submit another player's UUID, rating, or country. The server reads rating/country from `public.players`.

## Pairing rules
- One private queue row per player.
- Queue mutations are serialized by a transaction-scoped advisory lock.
- Local mode pairs only players with the same profile country code.
- Global mode pairs across countries.
- Initial rating window is +/- 300.
- The oldest compatible waiting player is selected.
- Pairing creates one `matches` row and exactly six `match_rounds` in the RULES.md order.
- Both rounds and match remain queued/pending; a repeat join returns the existing match rather than creating a duplicate.
- A player can leave the queue while still waiting.

## Important launch boundary
This migration does **not** start the match. Only Pitanja currently has a server-side round engine; starting a full match before Slagalica, MemoryStrike, Kombinacije, Spojnice and Asocijacije are implemented would violate the approved game order and fairness rules. The paired lobby is therefore created safely, but gameplay activation must wait until all six round engines, content validation and orchestration are ready.

## Deployment
1. Apply migrations in order through `202612230008_server_matchmaking.sql` to the intended Supabase project.
2. Deploy Edge Function `matchmaking`.
3. Enable Anonymous Sign-Ins if the app uses guest sessions.
4. Test with two distinct authenticated users and confirm one shared queued match and six pending rounds.
5. Confirm a third user remains waiting and that repeat join does not create duplicate matches.

No production Supabase project has been modified by this repository commit.
