import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const migration=await readFile(new URL("../supabase/migrations/202612230030_friend_invites.sql",import.meta.url),"utf8");
const edge=await readFile(new URL("../supabase/functions/friend-invites/index.ts",import.meta.url),"utf8");
const client=await readFile(new URL("../src/runeclash-friend-invite.js",import.meta.url),"utf8");
const matchmaking=await readFile(new URL("../src/runeclash-matchmaking.js",import.meta.url),"utf8");
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const config=await readFile(new URL("../supabase/config.toml",import.meta.url),"utf8");

test("Friend invites use expiring one-time codes and cannot be accepted by the host",()=>{
 assert.match(migration,/invite_code text not null unique/);
 assert.match(migration,/v_now\+interval '15 minutes'/);
 assert.match(migration,/cannot_accept_own_invite/);
 assert.match(migration,/status='accepted',guest_player_id=p_player_id,match_id=v_match/);
});
test("Invite creation and acceptance are serialized and prevent a player entering two matches",()=>{
 assert.match(migration,/pg_advisory_xact_lock\(hashtext\('runeclash:friend-host:'/);
 assert.match(migration,/pg_advisory_xact_lock\(hashtext\('runeclash:friend-invite:'/);
 assert.match(migration,/player_already_in_match/);
 assert.match(migration,/host_already_in_match/);
 assert.match(migration,/order by id for update/);
});
test("Friend invite Edge Function authenticates users and never accepts a client-supplied player id",()=>{
 assert.match(edge,/auth\.auth\.getUser/);
 assert.match(edge,/accept_friend_invite/);
 assert.doesNotMatch(edge,/p_player_id:\s*body/);
});
test("Friend invite UI creates, copies, polls, accepts and enters the existing match",()=>{
 assert.match(client,/functions\.invoke\("friend-invites"/);
 assert.match(client,/navigator\.clipboard\.writeText/);
 assert.match(client,/setInterval\(checkInvite,2000\)/);
 assert.match(client,/accept/);
 assert.match(client,/mountExistingMatch/);
 assert.match(matchmaking,/mountExistingMatch/);
 assert.match(html,/RuneClashFriendInvite\.mount/);
 assert.match(html,/runeclash-friend-invite\.js/);
});
test("Friend invite Edge Function is registered with JWT verification",()=>{
 assert.match(config,/\[functions\.friend-invites\]/);
 assert.match(config,/verify_jwt = true/);
});
