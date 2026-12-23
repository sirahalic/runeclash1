import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration=await readFile(new URL("../supabase/migrations/202612230026_reconnect_grace_period.sql",import.meta.url),"utf8");
const orchestration=await readFile(new URL("../supabase/migrations/202612230027_reconnect_orchestration.sql",import.meta.url),"utf8");
const edge=await readFile(new URL("../supabase/functions/matchmaking/index.ts",import.meta.url),"utf8");
const client=await readFile(new URL("../src/runeclash-matchmaking.js",import.meta.url),"utf8");

test("Reconnect uses a server-owned 30-second deadline and never trusts a client clock",()=>{
 assert.match(migration,/reconnect_deadline_at=v_now\+interval '30 seconds'/);
 assert.match(migration,/v_now>=v_deadline/);
 assert.match(migration,/finish_reason='disconnect_timeout'/);
 assert.doesNotMatch(migration,/p_deadline|client_now|p_client_time/);
});
test("Presence is tied to an authenticated match member and heartbeat clears the grace state",()=>{
 assert.match(migration,/p_player_id not in\(m\.player_a,m\.player_b\)/);
 assert.match(migration,/last_seen_at=v_now,disconnected_at=null,reconnect_deadline_at=null/);
 assert.match(edge,/match_heartbeat/);
 assert.match(edge,/ensure_match_presence/);
});
test("Match advancement checks presence before moving to another discipline",()=>{
 assert.match(orchestration,/check_match_presence\(p_match_id\)/);
 assert.match(orchestration,/v_presence->>'status'/);
});
test("Client displays reconnect countdown and continues polling authoritative state",()=>{
 assert.match(client,/state\.status === "reconnect_grace"/);
 assert.match(client,/state\.remainingMs/);
 assert.match(client,/mountedRoundKey = "";\s*stopDiscipline\(\);/);
 assert.match(client,/setInterval\(\(\) => void syncMatchState\(\), 1000\)/);
});
