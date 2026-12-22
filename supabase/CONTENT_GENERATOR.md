# Wikidata generator — RuneClash

## Obuhvat
Generator pravi samo činjenična pitanja i zadatke Spojnice. Slagalica, Kombinacije, NumberForge/Moj broj i MemoryStrike generišu se algoritamski i ne ulaze u cilj od 50.000 činjeničnih zadataka.

Početni cilj je 1.000 zadataka: 500 pitanja i 500 zadataka Spojnice (svaki sa 8 parova). Podaci imaju srpski (latinica) i engleski prevod.

## Izvor i licenca
Strukturirani podaci Wikidata dostupni su pod CC0 / javnim dobrom. Generator čuva ID entiteta, ID svojstva, URL izvora, naziv izvora i vreme preuzimanja.
Zvanične reference:
- https://www.wikidata.org/wiki/Wikidata:Licensing
- https://www.wikidata.org/wiki/Wikidata:Data_access
- https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service

## Automatsko odbacivanje
- nepodržana svojstva i neispravni Wikidata ID-jevi;
- nedostaju srpski ili engleski nazivi;
- isti naziv za stavku i odgovor;
- više različitih vrednosti istog svojstva za jednu stavku;
- pitanje bez tri različita distraktora iz istog svojstva;
- duplirani ID/hash;
- Spojnice bez 8 različitih levih i 8 različitih desnih stavki.

Distraktori su stvarne druge vrednosti istog Wikidata svojstva, ne izmišljeni tekst. To je strukturna provera, ne dokaz istinitosti činjenice.

## Urednička kapija
Svaki generisani zadatak ima review_status=pending_review i active=false. Ništa se ne prikazuje igračima dok urednik ne odobri činjenicu, opcije, prevod i izvor. Migracija 202612230002_content_review_status.sql dodaje status pregleda.

## Pokretanje
Node.js 22+:
```
node --test scripts/generate-wikidata-content.test.mjs
CONTENT_TARGET=1000 node scripts/generate-wikidata-content.mjs
```

Izlaz:
- supabase/generated/wikidata-1000-pending-review.json
- supabase/generated/wikidata-1000-report.json
- supabase/generated/wikidata-1000-report.md

Izveštaj sadrži broj prihvaćenih/odbijenih, razloge, manjak ako izvor nema dovoljno kvalitetnih podataka i do 50 nasumičnih primera. Generator ne izmišlja dodatne zapise da bi dostigao cilj.

## Ograničenja
Wikidata može sadržati netačne ili zastarele tvrdnje. Automatska kontrola ne može dokazati istinitost izvornog iskaza, razrešiti svaki sudar imena niti garantovati pedagoški kvalitet. Ljudsko odobrenje je obavezno. Upit je ograničen, koristi opisni User-Agent i timeout.
