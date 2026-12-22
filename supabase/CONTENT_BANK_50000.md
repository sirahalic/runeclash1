# RuneClash — baza od 50.000 zadataka

Cilj baze je 50.000 jedinstvenih zadataka kroz šest disciplina:

| Disciplina | Cilj |
|---|---:|
| Slagalica | 10.000 |
| MemoryStrike | 5.000 |
| Kombinacije | 5.000 |
| Spojnice | 10.000 |
| Pitanja | 15.000 |
| Asocijacije | 5.000 |
| **Ukupno** | **50.000** |

## Struktura

- `tasks`: kanonski zapis zadatka, disciplina, kategorija, težina, opseg arene i metapodaci izvora.
- `task_translations`: tekst zadatka po jeziku; isti `task_id` koristi se u svim prevodima.
- `content_hash`: jedinstveni otisak normalizovanog sadržaja radi sprečavanja duplikata.
- `source_name`, `source_url`, `verified_at`: poreklo i provera činjeničnih zadataka.
- `content_bank_progress`: pregled broja aktivnih zadataka i preostalog cilja po disciplini.

## Formati sadržaja

Sadržaj discipline se čuva u JSON polju `tasks.payload`, jer igre imaju različite formate:
- Slagalica: slova, prihvaćena rešenja i metapodaci rečnika.
- MemoryStrike: simboli, raspored, sekvenca i pitanja o pamćenju.
- Kombinacije: skup simbola, tajna kombinacija i pravila pokušaja.
- Spojnice: skup levih/desnih pojmova i kanonski parovi.
- Pitanja: pitanje, ponuđeni odgovori i tačan indeks odgovora.
- Asocijacije: tragovi po kolonama, rešenja kolona i konačno rešenje.

## Pravila kvaliteta

1. Ne generisati lažne činjenice radi dostizanja kvote.
2. Svaki zadatak mora imati stabilan i jedinstven ID.
3. Ne prihvatati duplikate; koristiti `content_hash` i uredničku proveru.
4. Činjenična pitanja moraju imati izvor i datum provere.
5. Jezičke verzije moraju deliti isti `task_id`.
6. Uvoziti i proveravati sadržaj u serijama; ne aktivirati neproverene zadatke.
7. Ne mešati testne/demo zadatke sa produkcionom bazom.

## Primena

Primeni SQL migraciju `supabase/migrations/202612230001_content_bank_50000.sql` u Supabase SQL Editor-u. Migracija priprema šemu i ciljeve; ne ubacuje izmišljene niti 50.000 praznih zapisa.

Napredak proveriti upitom:

```sql
select * from public.content_bank_progress order by round_type;
```

**Važno:** migracija u GitHub repozitorijumu sama po sebi ne menja živu Supabase bazu. Potrebno je izvršiti je u projektu Supabase.
