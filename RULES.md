# RuneClash — RULES.md

**Status:** predlog pravila za odobrenje  
**Važno:** Ovo je specifikacija. Ne menjati implementaciju dok vlasnik projekta izričito ne odobri ovaj dokument.

## 1. Format meča
- Standardni meč je 1 na 1; oba igrača dobijaju iste zadatke i iste uslove.
- Redosled: Slagalica, MemoryStrike, Kombinacije, Spojnice, Pitanja, Asocijacije.
- Maksimumi: 60 + 60 + 60 + 48 + 60 + 80 = **368 poena po igraču**.
- Nerešeno rešava se jednim dodatnim pitanjem; pobeđuje prvi tačan odgovor. Ako nema pobednika, server daje sledeće dodatno pitanje i nastavlja dok ne postoji pobednik. Ovo je predlog radi izbegavanja nerešenog ishoda.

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
- Šest pitanja; tačan odgovor nosi 7 poena i do 3 dodatna poena za brzinu.
- Predložena formula bonusa: floor(3 × preostalo_vreme / dozvoljeno_vreme), ograničeno na 0–3. Tačan odgovor = 7 + bonus.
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
- Najviše jedna aktivna sabotaža po igraču.
- Nakon aktiviranja sledi 5 sekundi zaštite od nove sabotaže.
- Sabotaža ne troši niti menja protivnikove pokušaje i ne menja već prihvaćene poteze ili poene.
- Sabotaža se prihvata samo uz dovoljnu energiju i u dozvoljenom stanju runde.
- Konkretni troškovi, trajanja i efekti sabotaža nisu definisani ovim zahtevom; moraju se posebno odobriti pre implementacije.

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
Pre implementacije potrebno je:
1. Jedinični test za svaku rundu, bodovanje, tajmere, pokušaje i zaključavanje poteza.
2. Granični testovi: poslednja dozvoljena milisekunda, posle isteka, dupli i istovremeni zahtevi, neispravni odgovori, minimum/maksimum bodova.
3. Sabotaže: nedovoljna energija, već aktivna sabotaža, zaštitni period, bez napretka i prekid veze.
4. Reconnect testovi na 29.999 ms, 30.000 ms i nakon 30.000 ms.
5. Najmanje 10.000 bot-vs-bot simulacija sa identičnim zadacima za oba igrača.
6. Izveštaj: prosečan rezultat po rundi, raspodela pobeda, nerešeni ishodi, doprinos svake runde razlici i uticaj sabotaža.
7. Prikazati simulaciju sa sabotažama i bez njih. Unapred definisati prag upozorenja za rundu/sabotažu koja previše utiče na ishod.

Simulacija botova nije dokaz fer-pleja među ljudima; služi za otkrivanje očigledne neravnoteže i dalju kalibraciju.

## 8. Odobrenje
Ovaj dokument je predlog. **Ne menjati kod igre, bazu, bodovanje ili tajmere dok vlasnik projekta izričito ne odobri RULES.md.**
