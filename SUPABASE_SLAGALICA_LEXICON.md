# Serbian Slagalica lexicon: source, licence and import

## Selected source

RuneClash's initial candidate source is the Serbian Hunspell spelling dictionary maintained by Goran Rakic:
- Repository: https://github.com/grakic/hunspell-sr
- Licence statement: https://github.com/bataak/dictionaries-hunspell/blob/main/dictionaries/sr-Latn/license
- Maintainer/project notes: https://devbase.net/dict-sr/

The published dictionary offers a disjunctive choice of LGPL 2.1+, MPL 1.1+, GPL 2+ or Creative Commons Attribution-ShareAlike 3.0 Unported. This importer selects CC BY-SA 3.0. Keep the attribution and licence notice with redistributed data; derived lexicon data must comply with the ShareAlike terms. Do not combine entries from other resources unless their separate licence is reviewed.

The source is a spelling dictionary, not a clean list of dictionary lemmas. Hunspell entries can contain affix flags and inflected forms. Extraction therefore creates unapproved candidates only. It does not assert that a candidate is a base form, nor that it is suitable for a word game.

## Repeatable workflow

1. Obtain the upstream Serbian Latin .dic and .aff files from the source repository and retain the upstream commit/tag and downloaded files in your internal source archive.
2. Extract candidate spellings: node scripts/extract-hunspell-candidates.mjs sr-Latn.dic candidates.tsv
3. Have a Serbian-language editor review each candidate. Mark a row approved only when it is a standard Serbian base form, not a proper noun and not an abbreviation. Remove archaic, offensive, dialectal, foreign, malformed and disputed entries unless the game editorial policy explicitly permits them.
4. Keep the TSV header exactly: word<TAB>approved<TAB>is_base_form<TAB>is_proper<TAB>is_abbreviation<TAB>reviewed_by. Boolean fields are literal true or false. Approved rows require is_base_form=true, both exclusion flags false, and a named reviewer.
5. Apply migrations 009, 010 and 011 to a dedicated Supabase test project, then run the import with a service-role key kept only in the server/secure operator environment: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-slagalica-lexicon.mjs reviewed.tsv
6. Verify counts and sample entries in Supabase. Only approved entries are eligible for game generation. Keep the original licence and attribution alongside any exported/redistributed lexicon.

The importer defaults to the CC BY-SA 3.0 source metadata and rejects a different licence until a separate importer/licence review is implemented. Never put the service-role key in Vite variables or client code.

## Matchmaking and round activation

Migration 010 creates a private readiness registry for all six disciplines. All six are initially ready=false. After matchmaking, the Edge Function calls activate_match_if_ready. It atomically changes the match to active, activates round 1 and starts the 45-second Slagalica timer only when all six engine registry entries are ready. Until then the paired lobby continues polling and displays that the match is waiting. When the final engine is marked ready, a database trigger automatically attempts to activate every queued match; the Edge Function also checks readiness when matchmaking polls.

After Slagalica has been deployed, at least 500 reviewed base-form words are imported and its integration tests pass, an operator may set its readiness with service-role RPC: set_round_engine_readiness('slagalica', true, 'slagalica-v1').

Do not mark MemoryStrike, Kombinacije, Spojnice, Pitanja or Asocijacije ready until each server engine, content validation, tests and deployment have independently passed. This gate intentionally prevents a Slagalica-only partial match from starting.

When the server reports an active Slagalica round, the matchmaking client automatically mounts the Slagalica screen with the match and round IDs. No manual UUID entry is needed for the normal matchmaking path.

## Release checklist

- [ ] Confirm the upstream commit and exact downloaded .dic / .aff files.
- [ ] Record source attribution and CC BY-SA 3.0 notices in release materials.
- [ ] Complete human editorial review; no automatic lemma assumptions.
- [ ] Apply migrations to a test Supabase project.
- [ ] Import reviewed TSV; confirm approved base-form count is sufficient.
- [ ] Test simultaneous pairing, engine readiness transition and exactly-once round start.
- [ ] Test two physical clients and server-side 45-second deadline.
- [ ] Only then set Slagalica engine readiness to true.
