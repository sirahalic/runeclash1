# RuneClash — RULES.md

**Status:** vlasnik projekta je 23.12.2026. odobrio nastavak implementacije prema ovom dokumentu.  
**Važno:** Implementacija se radi fazno. Detalji koji nisu definisani u ovom dokumentu ne smeju se nagađati; razjašnjavaju se pre implementacije odgovarajuće discipline.

## 1. Format meča
- Standardni meč je 1 na 1; oba igrača dobijaju iste zadatke i iste uslove.
- Redosled: Slagalica, MemoryStrike, Kombinacije, Spojnice, Pitanja, Asocijacije.
- Maksimumi: 60 + 60 + 60 + 48 + 60 + 80 = **368 poena po igraču**.
- Nerešen rezultat rešava se dodatnim pitanjima.
- Oba igrača dobijaju isto dodatno pitanje i isti vremenski limit.
- Ako jedan igrač odgovori tačno, a drugi netačno ili mu istekne vreme, pobeđuje igrač sa tačnim odgovorom.
- Ako oba odgovore tačno, pobeđuje igrač sa bržim prihvaćenim odgovorom prema server-skom vremenu.
- Ako oba odgovore netačno ili ne odgovore u roku, server daje sledeće dodatno pitanje. Postupak se ponavlja dok se ne dobije pobednik.
- Dodatna pitanja ne menjaju rezultat regularnih rundi; služe samo za određivanje pobednika.

## 2. Bodovanje

### Slagalica — maksimum 60
- Sastavi najdužu ispravnu reč od ponuđenih slova.
- Svako slovo može se upotrebiti samo jednom.
- Svako slovo ispravne reči vredi 5 poena, najviše 12 slova / 60 poena.
- Reč mora biti u odobrenom rečniku.
- Svaki zadatak mora imati najmanje jedno validno rešenje od 7+ slova.

### MemoryStrike — maksimum 60
- Tri nivoa nose redom 10, 20 i 30 poena.
- Greška završava trenutni nivo; sledeći nivo može da se igra.
- Svaki nivo se boduje najviše jednom.
- Polja se ne skrivaju dok se niz prikazuje.
- Vreme prikaza i rokovi moraju biti jednaki za oba igrača i meriti se na serveru.

### MemoryStrike — vremenska pravila
- Nivo 1: prikaz niza 12 sekundi; rok za svaki od 3 zadatka je 18 sekundi; uspešan nivo vredi 10 poena.
- Nivo 2: prikaz niza 20 sekundi; rok za svaki od 3 zadatka je 25 sekundi; uspešan nivo vredi 20 poena.
- Nivo 3: prikaz niza 30 sekundi; rok za svaki od 3 zadatka je 35 sekundi; uspešan nivo vredi 30 poena.
- Vreme prikaza niza i rok za odgovor počinju i završavaju se prema serverskom satu. Klijentski tajmer je samo vizuelni prikaz.
- Svaki zadatak prihvata samo jedan konačan odgovor. Ponovljeni zahtev vraća prvobitni rezultat i ne menja bodove.
- Netačan odgovor ili istek roka završava samo trenutni nivo; igrač može nastaviti na sledećem nivou.
- Bodovi nivoa dodeljuju se samo jednom, nakon uspešno završena sva 3 zadatka tog nivoa.

### Kombinacije — maksimum 60
- Tajna kombinacija: 4 polja; simboli voda, vatra, kovanica, čekić; ponavljanje je dozvoljeno.
- Najviše 7 pokušaja; povratna informacija razlikuje tačan simbol na tačnom i pogrešnom mestu.
- Pogodak u 1. ili 2. pokušaju: 60 poena.
- Od 3. pokušaja vrednost opada za 8 poena po pokušaju: 3. = 52, 4. = 44, 5. = 36, 6. = 28, 7. = 20.
- Bez pogotka: 0 poena. Pokušaj se obračunava samo jednom.

### Spojnice — maksimum 48
- Osam parova; svaki tačan par vredi 6 poena.
- Samo jedan konačan pokušaj po paru; posle potvrde par se zaključava.
- Pogrešan par vredi 0 i ne može ponovo da se pokuša.

### Pitanja — maksimum 60
- Šest pitanja; svako pitanje traje 10 sekundi prema serverskom satu.
- Tačan odgovor nosi 7 poena i do 3 dodatna poena za brzinu.
- Bonus za brzinu = floor(3 × preostalo_vreme / dozvoljeno_vreme), ograničeno na raspon 0–3.
- Tačan odgovor = 7 + bonus.
- Netačan odgovor: −3 poena.
- Zbir runde ne može pasti ispod 0.
- Jedan prihvaćen odgovor po pitanju; vreme meri server.

### Asocijacije — maksimum 80
- Četiri kolone: svaka tačna kolona vredi 10 poena.
- Tačno konačno rešenje vredi 40 poena.
- Netačan izbor: −5 poena i blokada 3 sekunde.
- Svaka kolona i konačno rešenje boduju se najviše jednom.

## 3. Server i integritet poteza
- Server je autoritativan za vreme, rezultat, redosled poteza i ishod.
- Klijentski sat služi samo za prikaz.
- Svaki potez ima jedinstven ID i boduje se najviše jednom (idempotentnost).
- Potez nakon server-skog roka se odbacuje.
- Server proverava dozvoljenost poteza u trenutnom stanju runde.
- Ponovljeni/neispravni zahtevi ne daju poene niti otkrivaju skrivena rešenja.
- Rešenja se ne šalju klijentu pre nego što ih pravila dozvole otkriti.

## 4. Sabotaže
- Svaki igrač ima najviše **2 aktiviranja sabotaže po meču**.
- Igrač može imati najviše jednu svoju aktivnu sabotažu u datom trenutku.
- Sabotaža traje najviše **3 sekunde**.
- Nakon aktiviranja, pogođeni igrač dobija **5 sekundi zaštite** od nove sabotaže.
- Sabotaža izaziva samo kratku vizuelnu interferenciju; ne sme da prekriva pitanje, odgovore, važne informacije ili kontrole.
- Sabotaža ne troši niti menja protivnikove pokušaje, ne menja već prihvaćene poteze i ne oduzima poene.
- Sabotaža se ne može aktivirati tokom poslednje sekunde zadatka.
- Sabotaža se prihvata samo u dozvoljenom stanju runde i ako igrač ima preostalo aktiviranje.
- Broj preostalih aktiviranja i stanje zaštite vode se na serveru. Klijent ne može samostalno da ih menja.
- U ovom predlogu nema dodatne energetske valute niti troška energije za sabotažu.

## 5. Prekid veze
- Prekid veze ne zaustavlja server-ski sat.
- Rok za povratak je 30 sekundi.
- Povratak u roku nastavlja iz aktuelnog server-skog stanja.
- Po isteku 30 sekundi bez povratka, igrač gubi meč.
- Reconnect ne sme ponovo obračunati već prihvaćene poteze.

## 6. Validnost sadržaja
- Svaki zadatak mora imati validno rešenje.
- Slagalica mora imati bar jednu reč od 7+ slova.
- Igrači u istom meču dobijaju iste zadatke i parametre težine.
- Samo odobren sadržaj ulazi u aktivnu igru.
- Nejasan, dvosmislen, nepotpun ili netačan zadatak ne sme biti aktiviran.
- Odgovori i bodovi proveravaju se na serveru.

## 7. Testovi i simulacija
Pre puštanja implementacije u produkciju potrebno je:
1. Jedinični test za svaku rundu, bodovanje, tajmere, pokušaje i zaključavanje poteza.
2. Granični testovi: poslednja dozvoljena milisekunda, posle isteka, dupli i istovremeni zahtevi, neispravni odgovori, minimum/maksimum bodova.
3. Sabotaže: potrošena oba aktiviranja, već aktivna sabotaža, zaštitni period, poslednja sekunda zadatka, istek trajanja, nedozvoljeno stanje i prekid veze.
4. Reconnect testovi na 29.999 ms, 30.000 ms i nakon 30.000 ms.
5. Najmanje 10.000 bot-vs-bot simulacija sa identičnim zadacima za oba igrača i različitim profilima veštine (početnik, prosečan, iskusan i veoma brz).
6. Izveštaj: prosečan rezultat po rundi, raspodela pobeda, nerešeni ishodi, doprinos svake runde razlici i uticaj sabotaža.
7. Prikazati uporedive simulacije sa sabotažama i bez njih, koristeći iste seed-ove i zadatke gde je moguće.
8. Prag upozorenja za balans:
   - Runda dobija upozorenje ako objašnjava više od **40% varijanse razlika u ukupnom rezultatu** između igrača.
   - Sabotaža dobija upozorenje ako njeno uključivanje menja procenjenu verovatnoću pobede za više od **5 procentnih poena**.
9. Rezultati simulacije moraju navesti metod, profil botova, broj simulacija i ograničenja. Simulacija botova nije dokaz fer-pleja među ljudima; služi za otkrivanje očigledne neravnoteže i dalju kalibraciju.

## 8. Odobrenje
Vlasnik projekta je izričito dao dozvolu za nastavak izrade aplikacije i implementaciju pravila u fazama. Ova dozvola ne menja dogovorena pravila i ne daje pravo da se nedostajući detalji izmišljaju. Svaka disciplina mora imati testove bodovanja, tajmera, validacije i zaštite od ponovljenog poteza pre povezivanja sa produkcionim mečevima.
