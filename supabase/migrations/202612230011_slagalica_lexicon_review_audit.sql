begin;
alter table public.slagalica_lexicon add column if not exists reviewed_by text;
alter table public.slagalica_lexicon drop constraint if exists slagalica_lexicon_approval_review_check;
alter table public.slagalica_lexicon add constraint slagalica_lexicon_approval_review_check
 check (not approved or (is_base_form and not is_proper and not is_abbreviation and reviewed_by is not null and length(trim(reviewed_by))>0 and reviewed_at is not null));
commit;
