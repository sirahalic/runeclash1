# Supabase migration 007 — guest player profiles

Apply after migrations 003–006.

This migration creates a minimal public.players row automatically whenever Supabase Auth creates a user, including an anonymous guest. It uses a generated nickname (Igrač-XXXXXX) unless valid nickname metadata was supplied, defaults locale to Serbian, backfills existing auth users, and keeps the trigger function inaccessible to client roles.

This is matchmaking groundwork only. It does not create or start a match, pair two users, enable anonymous sign-in, or deploy any Edge Function. Enable Anonymous Sign-Ins in Supabase Auth separately. Review and add a user-facing nickname editor and moderation checks before public launch.
