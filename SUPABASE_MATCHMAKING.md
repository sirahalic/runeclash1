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
This migration does **not** guarantee that a complete production match can start. Server engines and clients now exist for all six disciplines, plus reconnect handling and sudden-death tie-break. However, Spojnice and Asocijacije readiness gates require 500 valid active tasks each, and the content currently in the repository is not sufficient or active. The full match must remain blocked until the content pools and live Supabase deployment are ready.

## Deployment
1. Apply migrations in order through `202612230008_server_matchmaking.sql` to the intended Supabase project.
2. Deploy Edge Functions `matchmaking`, `friend-invites`, `get-match-state`, `submit-move`, `slagalica`, `memorystrike`, `kombinacije`, `spojnice`, `asocijacije` and `tiebreak`.
3. Enable Anonymous Sign-Ins if the app uses guest sessions.
4. Test with two distinct authenticated users and confirm one shared queued match and six pending rounds.
5. Confirm a third user remains waiting and that repeat join does not create duplicate matches.

No production Supabase project has been modified by this repository commit.

## Private friend invitations
- The host creates a one-time 10-character hexadecimal code, valid for 15 minutes.
- The host sends the code to one friend; the guest enters it in the app.
- The server rejects self-acceptance, expired/used codes, and players already in another queued or active match.
- Accepting creates the same six-round match sequence as global matchmaking.
- Both clients then enter the same server-owned match; no client-supplied player UUID is trusted.
