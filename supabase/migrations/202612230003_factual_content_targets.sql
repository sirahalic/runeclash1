-- The factual 50,000-task target counts only Wikidata/licensed factual content.
-- Algorithmic game modes (Slagalica, MemoryStrike, Kombinacije, NumberForge/Moj broj)
-- are intentionally excluded from this counter.
delete from public.content_bank_targets
where round_type not in ('pitanja','spojnice');

insert into public.content_bank_targets(round_type,target_count) values
 ('pitanja',25000),
 ('spojnice',25000)
on conflict (round_type) do update set target_count=excluded.target_count;

comment on table public.content_bank_targets is
 'Factual content target: 25,000 quiz questions + 25,000 matching-pair tasks. Algorithmic modes are excluded.';
