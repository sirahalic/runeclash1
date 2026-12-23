# RuneClash — CONTENT.md

Ovaj dokument je obavezni urednički, izvorni i licencni standard za sav sadržaj igre. Važi za svih šest disciplina i za svaki budući uvoz.

## 1. Dozvoljeni izvori

- **Pitanja i Spojnice:** podatke i identifikatore preuzimati iz Wikidata, čiji su strukturirani podaci objavljeni pod CC0 1.0. Čuvati konkretan Wikidata Q-ID, URL entiteta ili SPARQL upita i oznaku licence.
- **Provera činjenica:** Vikipedija na srpskom, pouzdane enciklopedije, muzeji, biblioteke, naučne ustanove i zvanični sajtovi. Ovi izvori služe za proveru činjenica; tekst se ne prepisuje. Formulacije zadataka moraju biti originalne.
- **Slagalica:** koristiti srLex ili srpski Hunspell rečnik samo nakon provere licence konkretnog izdanja, verzije i datoteke. Zabeležiti naziv licence, URL licence, izvorni repozitorijum, verziju/commit i datum provere. Ako dozvola za komercijalnu i distribuciju u aplikaciji nije jasna, rečnik se ne uvozi.
- **Sandžak i lokalne teme:** koristiti muzeje, biblioteke, arhive, turističke organizacije i zvanične sajtove lokalnih ustanova. Bez konkretnog proverljivog izvora zadatak se odbacuje ili ostaje predlog; ne popunjavati praznine pretpostavkama.
- **Asocijacije:** originalni predlozi koje generiše urednik/autor. Svaki predlog čeka korisničku proveru i odobrenje.
- **Kombinacije i MemoryStrike:** generisati determinističkim ili kriptografski bezbednim algoritmom u runtime-u. Ne praviti ručne statične zadatke. Čuvati verziju generatora i parametre; seed samo kada je potreban za reprodukciju testa.

## 2. Zabranjeni izvori

- Ne koristiti pitanja, odgovore, asocijacije, rasporede, tekstove ili druge zadatke iz TV Slagalice, njene aplikacije ili bilo kog drugog kviza.
- Ne kopirati tekst iz Vikipedije, enciklopedija ili drugih izvora. Prepričati činjenice sopstvenim rečima i zabeležiti izvore.
- Ne izmišljati izvore, citate, URL-ove, datume provere, licence, činjenice ili statistiku.
- Ne koristiti sadržaj čija licenca nije jasna ili ne dozvoljava nameravanu upotrebu.

## 3. Obavezni metapodaci za SVAKI zadatak

Svaki zapis mora imati:
- stabilan i jedinstven ID;
- disciplinu, kategoriju i težinu 1–5;
- izvor: naziv, konkretan URL i po mogućnosti Q-ID/identifikator izvornog zapisa;
- licencu: naziv, verziju i URL licence ili jasno označeno autorsko delo RuneClash-a;
- datum provere u UTC;
- urednički status: `predlog`, `provereno`, `odobreno` ili `odbijeno`;
- razlog/status belešku kada je zadatak odbijen ili vraćen na doradu;
- content hash radi sprečavanja duplikata.

Dodatno:
- Pitanja moraju imati jedan tačan odgovor, četiri međusobno različite i verodostojne opcije, ključ koji odgovara tačnom odgovoru i konkretan izvor za tvrdnju.
- Spojnice moraju imati tačno osam parova. Svaki levi pojam mora imati tačno jednog desnog partnera, svaki desni pojam se koristi jednom, a parovi ne smeju biti dvosmisleni ili logički preklopljeni.
- Asocijacije moraju imati četiri kolone sa po četiri jasna traga, jedno nedvosmisleno rešenje po koloni i jedno konačno rešenje. Rešenja ne smeju biti deo tragova, ni kao cela reč ni kao očigledan deo složenice. Asocijacije ostaju `predlog` dok ih korisnik ne odobri.
- Slagalica mora čuvati poreklo reči i licencu rečnika; rešenje mora moći da se sastavi iz ponuđenih slova uz tačan broj ponavljanja svakog slova.
- Algoritamske discipline moraju čuvati `generator_version`, parametre težine i pravila validacije.

## 4. Statusi i aktiviranje

Dozvoljeni statusi:
- `predlog`: generisano ili uvezeno, još nije nezavisno provereno;
- `provereno`: prošlo automatske i činjenične/jezičke provere, čeka uredničko odobrenje;
- `odobreno`: korisnik/ovlašćeni urednik je eksplicitno odobrio;
- `odbijeno`: ne sme se prikazivati u igri; čuvati razlog odbijanja.

**Samo `odobreno` sme biti aktivno.** Za sve ostale statuse `active=false`. Promena statusa na `odobreno` mora biti zabeležena sa urednikom i vremenom. Aktiviranje mora biti serverski kontrolisano; klijent ne sme sam sebi dodeliti odobrenje.

## 5. Serije i kontrola kvaliteta

- Raditi u serijama od najviše 100 zadataka.
- Pre uvoza proveriti format, srpski jezik, jedinstvene ID-jeve, content hash, duplikate unutar serije i u celoj bazi, dvosmislenost, odgovore, izvore, licence i specifična pravila discipline.
- Pitanja: proveriti svaku tvrdnju prema navedenom izvoru; sumnjiv ili sporan zadatak odbaciti, ne nagađati.
- Spojnice: proveriti da ne postoji drugo razumno uparivanje.
- Asocijacije: zahtevati korisničko odobrenje; prikazati uzorke iz serije.
- Uvesti zadatke kao neaktivne. Aktivirati tek nakon odobrenja.
- Za svaku seriju izvesti tačan raport: primljeno, provereno, odobreno, odbijeno, ostalo kao predlog, duplikati preskočeni, broj aktiviranih i razlozi odbijanja.
- Brojeve prikazivati isključivo iz stvarnog rezultata baze, nikad iz planirane veličine serije ili lokalnog fajla.
- Ne ponavljati zadatak igraču dok ne potroši dostupnu odobrenu bazu za odgovarajući opseg igre. Izbor zadataka mora biti serverski i pratiti istoriju potrošnje igrača/meča.

## 6. Izvori u aplikaciji i prijava greške

- Aplikacija mora imati stranicu „Izvori” sa nazivom izvora, licencom i objašnjenjem upotrebe.
- Uz pojedinačni zadatak treba omogućiti pregled izvora kada je to smisleno.
- Dugme „Prijavi grešku” šalje ID zadatka, prijavljeni problem, igrača i vreme. Ne sme otkrivati tačan odgovor drugim igračima.
- Prijava greške ne menja automatski status. Ovlašćeni urednik je pregleda; opravdana prijava može privremeno deaktivirati zadatak do ponovne provere.

## 7. Pravila uvoza iz Wikidata

- Koristiti Wikidata Query Service / SPARQL i dokumentovati tačan upit, datum preuzimanja i Q-ID-jeve.
- Wikidata CC0 važi za strukturirane podatke; ne pretpostavljati da se ista licenca odnosi na spoljne slike, opise ili reference.
- Uvoznik mora biti ponovljiv, ograničen po seriji i bezbedan za ponovno pokretanje.
- Pre kreiranja pitanja/spojnica, normalizovati nazive, ukloniti duplikate i proveriti kolizije/ambigvitet naziva i entiteta.
- Wikidata zapis sam po sebi nije dovoljan dokaz za svaku tvrdnju: čuvati i proverni izvor prema pravilima iz odeljka 1.
- Uvoznik ne sme automatski postavljati status na `odobreno` niti `active=true`.

## 8. Obavezna kontrolna lista pre objave

- [ ] Izvor postoji i vodi na tačan entitet/tvrdnju.
- [ ] Licenca je proverena za nameravanu upotrebu.
- [ ] Datum provere je stvaran i u UTC.
- [ ] Srpski tekst je originalan, gramatički i jasan.
- [ ] Tačan odgovor je jedinstven i proverljiv.
- [ ] Nema duplikata u seriji ni u bazi.
- [ ] Nema dvosmislenosti ili logički alternativnog rešenja.
- [ ] Kategorija i težina su postavljene.
- [ ] Status i urednički trag su sačuvani.
- [ ] Aktivno je samo ono što ima status `odobreno`.

Svako odstupanje znači da zadatak ne može biti aktiviran.
