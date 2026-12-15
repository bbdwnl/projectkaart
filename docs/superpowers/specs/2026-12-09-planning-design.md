# Planning: ontwerp

Stand 09-12-2026. Een nieuwe pagina met een eigen tabel in de database.

## Waarom

Benno verdeelt het werk van de tekenaars en interieur (vier mensen) over de projecten. Nu staat dat nergens in de app.
Hij wil met een paar handelingen zien wie wanneer vrij is, een project op een dag, dagdeel of een aantal uren aan iemand
koppelen, en dat de mensen zelf zien wanneer ze aan welk project werken. Het moet heel makkelijk zijn: slepen en
loslaten, en het overzicht ziet eruit als de andere planningsschermen.

## Wat de opdrachtgever vroeg

- Een planningstool voor vier personen (tekenaars en interieur).
- Bovenin de projecten, te filteren en te sorteren; een project sleep je naar een persoon.
- Bij het loslaten kies je hoeveel dagdelen of uren; die komen achter elkaar te staan.
- In het overzicht versleep je ingeplande uren.
- Een gereedschapsbalk met een schaartje om een lang blok in tweeën te knippen.
- Valt het werk op een moment dat al bezet is, dan kies je **in hetzelfde venster** tussen invullen en tussenvoegen
  (keuze gebruiker 09-12-2026).

## Doelen

- Inplannen in drie handelingen: slepen, aantal kiezen, Inplannen.
- In één blik: per persoon wat hij de komende weken doet en hoeveel tijd er nog vrij is.
- Elke handeling is terug te draaien (Ongedaan maken).

## Wat het niet is

- Geen urenregistratie: dit is wat gepland is, niet wat gemaakt is.
- Geen koppeling met de taken of deadlines van de kaart.
- Geen feestdagen of roosters per persoon: een werkdag is maandag tot en met vrijdag, 8 uur.
- Op de telefoon alleen kijken.

## Wat het bederft, ook als het werkt

- Werk dat ongemerkt verschuift: tussenvoegen gebeurt alleen als je dat in het venster kiest, en het venster zegt
  vooraf wat er opschuift.
- Een planning die niet klopt met wat een ander net wijzigde: de pagina werkt live bij.

## Aanpakken

1. **Eigen tijdas in werkuren** (gekozen). Een blok is een begin (dag en uur) en een aantal uren; het loopt door over
   werkdagen en slaat het weekend over. Eén blok van drie dagen is één balk die je in één keer versleept of knipt.
2. Een vast rooster van dagdelen (een vakje per ochtend en middag). Afgevallen: uren kunnen dan niet, en een lang blok
   is een reeks losse vakjes; knippen heeft dan geen betekenis.
3. Een agenda-bibliotheek. Afgevallen: past niet bij de opmaak van de app en levert alleen een kalender, niet het
   slepen vanuit de projecten met invullen en tussenvoegen.

## Het ontwerp

### Tijd

- Een werkdag is 8 uur: ochtend 8:00–12:00 (4 uur), middag 13:00–17:00 (4 uur). Een dagdeel is 4 uur.
- Alles rekent in werkuren vanaf een vaste maandag: `moment = werkdag × 8 + uur`. Zaterdag en zondag bestaan op de as
  niet; een blok van vrijdagmiddag 4 uur + 4 uur loopt door naar maandagochtend.
- In de database: `van` (een werkdag), `van_uur` (0–7), `uren` (≥ 1) en `tot` (de laatste werkdag, rekent de database
  uit), zodat een periode op te vragen is.

### De pagina `/planning`

Menu-item **Planning**, tussen Acquisitie en Controle. Iedereen met een inlog ziet het overzicht; **plannen doet het MT**
(Benno, Ad, Stefan), op een scherm van minstens 900px breed.

```
Projecten  [Zoek]  Fase: Alle · Lead · Haalb. · Ontw. · Uitv. · Nazorg   Sorteer: Fase ▾
  ▢ Afwezig  ▢ P20038 Lochem 24u  ▢ P23028 Leersum  ▢ …                      ← slepen
[✋ Verplaatsen] [✂ Knippen] [⌫ Weghalen]  [↶ Ongedaan maken]   ‹  Deze week  ›   1 · 2 · 4 weken
              week 50                                     week 51
              ma 7   di 8   wo 9   do 10  vr 11           ma 14 …
Tekenaar 1    ████ Lochem 12u ████  ▒ Oss 4u
 32 van 80 u
Interieur     ░░░ Leersum 2 dagen ░░░░░
```

- **Projecten**: de projecten die niet afgehandeld zijn (ook leads), met een stip in de kleur van de fase, het nummer,
  de naam en hoeveel uur er in de weken in beeld gepland staat. Zoeken op naam, nummer of plaats; filter op fase; sorteren op
  fase, naam, nummer of laatst ingepland. Vooraan **Afwezig** (vakantie, vrij, ziek).
- **Rijen**: de mensen uit Instellingen → Mensen → Planning, in die volgorde. Wie niet meer in de lijst staat maar nog
  blokken in beeld heeft, staat eronder. Je eigen rij (op voornaam) is gemarkeerd. Links per persoon: geplande uren van
  de beschikbare uren in beeld (afwezig telt niet als beschikbaar), met een dunne balk.
- **Tijd**: 1, 2 of 4 weken, maandag tot en met vrijdag; vorige, deze week, volgende. Dagen met een fijne lijn tussen
  ochtend en middag; vandaag gemarkeerd. Week en aantal weken staan in de adresbalk.
- **Blokken**: een kaartje met de naam van het project en de duur ("12u"), links een streep in de kleur van de fase;
  afwezig gearceerd grijs. Een blok dat buiten beeld doorloopt, heeft daar een rechte kant. Overlappen er blokken (twee
  mensen plannen tegelijk), dan staan ze onder elkaar en wordt de rij hoger.

### Inplannen

- Sleep een project (of Afwezig) naar een rij en laat los. Tijdens het slepen zie je waar het begint (op het begin van
  een dagdeel). Zonder slepen kan ook: tik op een project (het licht op) en daarna op een plek in een rij.
- Het venster **{project} inplannen** vraagt:
  - **Hoeveel**: een getal met uren · dagdelen · dagen, en snelknoppen 1 dagdeel, 1 dag, 2 dagen, 3 dagen, 1 week.
    Standaard het aantal van de vorige keer (eerst 1 dag).
  - **Wie** en **begint** (datum en uur), al ingevuld met waar je losliet.
  - **Wat**: een korte notitie, optioneel ("VO-tekeningen").
  - Heeft die persoon dan al werk: **Invullen** (het nieuwe werk vult de eerste vrije uren vanaf dat moment; wat er
    staat blijft liggen) of **Tussenvoegen** (het nieuwe werk begint precies daar; wat in de weg staat schuift op tot
    het past, afwezig schuift nooit). Invullen staat voorgekozen. Onder elke keuze staat wat er gebeurt ("loopt van
    di ochtend t/m do middag, in 2 stukken" / "3 blokken schuiven op, het laatste tot vr 18 dec").
  - Zonder botsing alleen: "Loopt van di 8 dec ochtend t/m do 10 dec middag". Staat alleen afwezigheid in de weg, dan
    is er niets om op te schuiven: geen keuze, wel "Sanne is dan afwezig." voor de zin.

### Wijzigen

Gereedschapsbalk met drie standen (Escape gaat terug naar Verplaatsen):

- **Verplaatsen** (standaard): sleep een blok naar een ander moment of iemand anders (op hele uren). Is daar plek, dan
  verplaatst het meteen; botst het, dan opent het venster met invullen of tussenvoegen. Sleep de rechterkant om het
  korter of langer te maken (tot het volgende blok). Klik op een blok: het venster met wie, begint, hoeveel, wat,
  Weghalen en Naar de kaart. Is er een project gekozen (getikt), dan plant een tik op een blok daar in.
- **Knippen**: een lijn volgt de muis op hele uren binnen het blok; klik en het blok is twee blokken (met een tik: op
  het hele uur het dichtst bij de vinger).
- **Weghalen**: klik op een blok en het is weg.

Na elke wijziging een melding met **Ongedaan maken**; ook de knop in de balk en ⌘Z / Ctrl+Z draaien de laatste
wijzigingen één voor één terug.

### Wie wat mag

- Lezen: iedere medewerker (`is_medewerker()`); wijzigen, toevoegen, weghalen: alleen het MT (`is_mt()`), in RLS.
- Wie het laatst wijzigde en wanneer vult de database in.
- Voor wie niet plant: geen projectenbalk en geen gereedschap; een klik op een blok toont de gegevens en Naar de kaart.

### Mijn keuzes (niet met de opdrachtgever besproken)

- Dag 8 uur, ochtend 8–12, middag 13–17; geen feestdagen.
- Plannen alleen voor het MT en alleen op een breed scherm.
- **Afwezig** als eigen blok, zodat vrije tijd klopt.
- Nieuw werk springt naar het begin van een dagdeel; verplaatsen, rekken en knippen op hele uren.
- De mensen staan in een nieuwe lijst onder Instellingen → Mensen (leeg tot het MT hem vult).
- Live bijwerken, de melding met Ongedaan maken, en de eigen rij gemarkeerd.
- Een wijziging gaat in één keer naar de database (functie planning_wijzigen): half verschoven kan niet.

## Aanvulling 11-12-2026 (beslissing 57)

- **Werkweek per persoon** (Instellingen → Mensen → Planning): uren per week (1–40, standaard 40) en vaste vrije
  dagdelen (0–9: ma ochtend … vr middag). Een vrij dagdeel telt in het rooster als afwezig (gearceerd); invullen,
  tussenvoegen, rekken en botsen rekenen ermee. Beschikbaar = (werktijd − vrije tijd − afwezig in de periode) × uren /
  (40 − vrije uren per week), hoogstens 1 als factor, afgerond.
- **Maand** in plaats van 4 weken: de werkdagen van de kalendermaand; `?weken=maand&week=<een dag in die maand>`.
- **Zelf plannen**: wie op Planning staat (zelfde voornaam als in het profiel, en geen ander profiel met die voornaam)
  plant bij zichzelf, onder de naam precies zoals in de lijst, alleen invullen en alleen projecten. Blokken met `van_mt` (het MT maakte of wijzigde ze het laatst) wijzigt alleen het MT. De database
  bewaakt het (RLS, trigger `planning_bijwerken`, `planning_wijzigen`); de app laat het zien (vaste blokken openen ter
  inzage, geen Afwezig en geen Tussenvoegen).


## Aanvulling 13-12-2026 (beslissing 59)

Aanleiding: Benno meldde dat Dimitry (projectmanager) niets kon op Planning: hij zag de projecten niet en kon niets
neerzetten. Zelf plannen gold alleen voor wie een eigen rij heeft (de lijst Planning), en Dimitry staat daar niet in.

Besloten (gebruiker, 13-12-2026):

- **Projectmanagers plannen precies zoals het MT**: in elke rij, ook tussenvoegen en Afwezig, en ze wijzigen elk blok,
  ook wat het MT plande. Wat zij plannen, kan degene op die rij niet aanpassen (net als bij het MT).
- **Wie een rij heeft, vult de open plekken in de eigen rij**, zoals in beslissing 57; dat blijft zo, ook als er later
  meer mensen op Planning komen.

Mijn keuzes (gemeld, niet besproken):

- **Wie projectmanager is, volgt de lijst PM onder Instellingen → Mensen**, op voornaam, net als bij de rijen: je
  voornaam in je profiel is gelijk aan de voornaam van een naam in die lijst, en geen ander profiel heeft die
  voornaam. Ontbreekt de lijst in de instellingen, dan geldt de standaardlijst uit de app (`MENSEN.pm`), zodat app en
  database hetzelfde zeggen. De rol in `profielen` blijft `mt` of `medewerker`: een nieuwe rol is alleen met SQL te
  zetten, de lijst PM houdt het MT zelf bij. Gevolg: heeft een projectmanager uit de lijst nog geen account, dan plant
  een nieuwe collega met dezelfde voornaam als projectmanager (de README vraagt het MT de lijst bij te houden).
- **De app vraagt de database** of je overal plant (`plant_overal()`, bij elk laden), zodat app en database het ook bij
  een dubbele voornaam eens zijn; alleen zonder antwoord schat de app het zelf (`isProjectmanager`).
- **De kolom `van_mt` houdt zijn naam** en betekent nu: het MT of een projectmanager maakte of wijzigde het blok het
  laatst. Een andere naam zou de app die nog live staat breken tussen de migratie en de deploy.
- Wie niet plant, leest boven het rooster: *Het MT en de projectmanagers plannen.*

In de database: `planning_pm()` en `plant_overal()` (= `is_mt()` of een medewerker die projectmanager is) vervangen
`is_mt()` in de rechten op `planning`, in de trigger `planning_bijwerken` en in `planning_wijzigen`.

## Aanvulling 14-12-2026: namen koppelen aan accounts (beslissing 61)

De koppeling op voornaam (hierboven bij zelf plannen en bij de projectmanagers) is vervangen. De meeste accounts heten
voorletter en achternaam (N. Starmans), dus op voornaam vond niemand zijn rij (Nuria) terug. Nu koppelt het MT elke naam
van de lijsten Planning en Projectmanager aan een account, onder Instellingen → Accounts (*Wie is wie op Planning*),
met voorstellen op voornaam, e-mailadres of voorletter. Alleen die koppeling geeft rechten: `planning_ik()` en
`planning_pm()` kijken naar de tabel `naamkoppelingen`, de app markeert je rij met dezelfde koppelingen, en
`isProjectmanager` is weg. De naam op Planning blijft de naam uit de lijst. Wat op voornaam gekoppeld was, nam de
migratie `20261214150000_naamkoppelingen.sql` over.

## Aanvulling 15-12-2026: iedereen plant (beslissing 63)

De gebruiker wil dat ook de tekenaars alles op Planning kunnen, vooral zelf weghalen wat af is: *planning mag iedereen*.
Daarmee vervallen de regels hierboven over de eigen rij, de projectmanagers en wat van het MT vast staat.

- Iedere medewerker (`is_medewerker()`) plant, wijzigt en haalt weg, in elke rij, ook tussenvoegen en Afwezig.
- Mijn keuze: Ongedaan maken weigert als een ander het blok intussen wijzigde of weghaalde. Met iedereen aan het plannen
  zou het anders ongemerkt andermans werk terugdraaien.
- De koppelingen geven geen rechten meer, alleen nog JIJ bij de eigen rij.
