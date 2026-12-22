# Faza 1 — audit prototipa i stabilizacioni backlog

**Status:** audit završen; stabilizacioni popravci još nisu završeni.  
**Osnovna verzija:** `main/index.html` pregledan statički.  
**Ova faza:** dokumentacija i reproduktivni nalazi; bez rizičnih izmena igre pre definisanja regresionih testova.

## 1. Inventar ponašanja koje trenutno postoji

- Glavni tok ima šest disciplina navedenim redosledom.
- Pojedinačni tajmeri u kodu su: Slagalica 45 s, MemoryStrike 75 s, Kombinacije 60 s, Spojnice 50 s, Asocijacije 75 s.
- Između disciplina postoji automatski prelaz nakon 3 sekunde.
- Pitanja trenutno biraju 11 zadataka i daju igraču 10 sekundi po pitanju; bot odgovara nakon pogrešnog odgovora ili isteka.
- Odgovori u kvizu se zaključavaju preko lokalne promenljive `answered`.
- Aplikacija trenutno radi lokalno u browser-u i koristi RuneBot; dugme za prijatelja prikazuje poruku da online funkcija nije dostupna.
- Rang-lista je demo sadržaj.

## 2. Kritična odstupanja od zahteva

| Oblast | Trenutni kod | Zahtev | Rizik |
|---|---|---|---|
| MemoryStrike | 4×4, 4×5 i 5×5 polja; kratko prikazivanje pa pitanja | 4, 6 i 8 polja; tri nivoa po 25 s | Pravila i trajanje nivoa nisu usklađeni |
| Kombinacije | 6 simbola, dozvoljeno ponavljanje, 6 pokušaja | Voda, vatra, kovanica, čekić; 4 polja; 7 pokušaja | Drugačija igra od specifikacije |
| Spojnice | 4 para | 8 parova | Polovina potrebnog sadržaja i poteza |
| Pitanja | 11 pitanja, 10 s po pitanju, 135 s runda | 6 pitanja, 10 s po pitanju, 60 s runda | Pogrešan broj pitanja i tajmer runde |
| Slagalica | Lokalni demo niz reči; bodovi po dužini bez rečničke provere | Najduža validna reč iz otvoreno licenciranog rečnika | Ne može pouzdano potvrditi validnost reči |
| Asocijacije | Fiksna tabla; slobodan izbor rešenja kolone | 4 kolone i konačno rešenje među 4 opcije | Kolone su fiksne; ne postoji puna rotacija zadataka |
| Duel | Bot dobija nasumične poene po rundi | Dva igrača dobijaju iste zadatke; server validira rezultat | Rezultat nije fer ni bezbedan za online takmičenje |
| Sabotaže | Nisu implementirane | Energija i tri sabotaže po pravilima | Nedostaje kompletna funkcionalnost |
| NumberForge | Nije prisutan u trenutnom meniju/kodu | Poseban mod, izvan glavne partije | Nedostaje poseban mod |
| Kratki mod | Nije prisutan | 3 nasumične runde | Nedostaje mod |
| Engleski | Promena jezika samo prikazuje poruku da prevod dolazi | Srpski i engleski | Nije funkcionalna lokalizacija |

## 3. Problemi u implementaciji koje treba pokriti testovima

1. `finishRound` dodaje botu podrazumevane nasumične poene ako mu eksplicitno ne prosledimo rezultat. To utiče na više disciplina i čini rezultat nepredvidivim.
2. Dugme „Sledeća disciplina“ se prikazuje, ali prelaz se pokreće automatski posle 3 sekunde; klik nije povezan sa handler-om. Potrebno je odlučiti da li je prikaz samo informativan ili igrač sme da ubrza prelaz.
3. Tajmeri koriste više intervala i timeout-a. Potrebni su testovi za dupli završetak runde, odlazak u meni tokom runde, ponovno pokretanje i istek vremena.
4. U MemoryStrike se koristi unutrašnji timeout od 6 sekundi po pitanju i 4 sekunde za prikaz nivoa, dok ukupni tajmer discipline istovremeno radi. Ovo može dovesti do prekida nivoa pre njegovog završetka.
5. U Spojnicama se grešan par ne zaključava i korisnik može ponavljati pokušaje; potrebno je precizno definisati bodovanje i broj pokušaja.
6. Slagalica prihvata svako sastavljeno slovo dužine najmanje četiri bez provere rečnika.
7. Kviz je klijentski i odgovor se nalazi u JS objektu. To je prihvatljivo samo za lokalni prototip, nikako za rangirane online mečeve.

## 4. Test plan pre stabilizacionih izmena

### Jedinični testovi logike
- svaki tajmer završava rundu tačno jednom;
- poziv `finishRound` dva puta ne menja rezultat drugi put;
- klik na odgovor nakon zaključavanja ne menja rezultat;
- rezultat se ne menja nakon završetka runde;
- prelaz na sledeću rundu dešava se jednom, nakon 3 sekunde;
- prekid i ponovno pokretanje ne ostavljaju aktivne stare intervale;
- broj pitanja, polja, pokušaja i parova odgovara specifikaciji;
- bot rezultat je deterministički u testu, ne nasumično generisan u produkcionom toku.

### Integracioni / ručni testovi
- pokrenuti partiju i završiti svih šest rundi;
- sačekati istek vremena u svakoj disciplini;
- odgovoriti na poslednjoj sekundi i proveriti da nema duplog bodovanja;
- brzo kliknuti više puta na odgovor;
- izaći u meni i ponovo započeti partiju;
- proveriti viewport širine 320, 375, 390 i 430 px.

## 5. Odluke koje moraju biti zaključane pre implementacije

- Da li se u MemoryStrike 4/6/8 polja odnose na broj kartica/polja ili broj simbola u nizu? U ovom planu tretira se kao broj polja.
- Da li Kombinacije daje povratnu informaciju posle svakog pokušaja i da li se pokušaj troši tek kada su popunjena sva 4 polja? Predlog: da.
- Bodovanje svih šest disciplina i bot-a mora biti definisano u jednoj tabeli, a ne kroz nasumične vrednosti.
- Glavni mod ima tačno šest rundi i fiksne tajmere iz specifikacije; NumberForge i kratki mod su odvojeni.

## 6. Ograničenja ovog pregleda

- Nije izvršen `npm install`, `npm run build`, browser test ili mobilni build.
- Nisu izvršeni Supabase upiti niti migracije.
- Nisu provereni stvarni FPS, zvuk, vibracija, safe-area ponašanje ili pristupačnost na uređajima.
- Ovo je statički pregled izvornog koda. Navedeni nalazi su osnova za naredni stabilizacioni commit, a ne tvrdnja da je aplikacija već popravljena.

## 7. Kriterijum završetka Faze 1

Faza 1 neće biti označena kao završena dok:
- ne postoji automatizovan regresioni test za logiku poteza, tajmera i završetka runde;
- ne budu popravljeni dupli završeci, curenje tajmera i nekonzistentno bodovanje;
- ne budu usklađeni osnovni parametri disciplina sa zahtevima;
- build i testovi ne prođu u CI.

**Sledeći radni korak:** izdvojiti logiku igre iz DOM-a u testabilne funkcije i napraviti prvi regresioni test paket. Nakon toga menjati ponašanje po testovima, bez velikog prepisivanja prototipa u jednom potezu.
