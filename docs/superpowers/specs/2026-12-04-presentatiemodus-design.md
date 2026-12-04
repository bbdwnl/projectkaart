# Presentatiemodus: ontwerp

Stand 04-12-2026. Een middelgrote toevoeging: één nieuwe pagina met twee weergaven, een instellingenpaneel en een
knop in de balk. Geen wijziging in de database.

## Waarom

Op de afdeling komt een grote monitor te hangen. Wie langsloopt moet in één blik zien hoe de projecten ervoor staan:
welke te laat zijn, welke aandacht vragen en wat eraan komt. Het scherm draait dagen achter elkaar zonder dat iemand
het aanraakt.

## Wat de opdrachtgever besliste

- Het scherm logt in met `info@bbdw.nl`. Een alleen-lezen schermlink zonder inlog is niet nodig.
- Starten met een knop rechtsboven in de balk, naast de themakeuze, op het overzicht (Projecten).
- Staat de modus aan, dan ververst het scherm elk half uur, en verlengt het de inlog van 30 dagen.
- Drie voorinstellingen: **Basis**, **Extra info** en **Creatief**. Hoe het eruitziet mocht ik zelf bepalen; het
  voorstel hieronder is goedgekeurd.

## Doelen

- Alle lopende projecten op één scherm, zonder scrollen, leesbaar vanaf een paar meter, op 1080p en op 4K.
- Draait weken zonder ingrijpen: geen verlopen inlog, geen verouderde dag, geen oude versie van de app.
- Voorinstellingen die je met één klik kiest, en daaronder instellingen om bij te stellen.

## Wat het niet is

- Geen bediening op het scherm: je wijzigt daar niets aan projecten.
- Geen eigen rechten of alleen-lezen rol. Het scherm heeft de rechten van het account waarmee het is ingelogd.
- Niets voor de telefoon. De knop staat alleen op een breed scherm.

## Wat het bederft, ook als het werkt

- Tekst die van een afstand niet te lezen is omdat er te veel op staat.
- Een scherm dat na een maand op het inlogscherm staat, of maandag nog de stand van vrijdag toont.

## Aanpakken

1. **Een eigen pagina `/presentatie`** (gekozen). Zonder balk en feedbackknop, met een eigen opmaak die los staat van
   de thema's Kaarten en Zakelijk. De knop in de balk gaat ernaartoe en zet de browser op volledig scherm. Het adres
   is ook rechtstreeks te openen, bijvoorbeeld als startpagina van de browser op het scherm.
2. Een stand van de pagina Projecten (`/?presentatie=1`). Afgevallen: die pagina heeft filters, kaartjes met vaste
   maten in pixels en twee thema's; alles schaalbaar maken raakt het gewone overzicht.
3. Een alleen-lezen schermlink zonder inlog. Afgevallen: de opdrachtgever wil dat niet.

## Het ontwerp

### Starten en stoppen

- In de balk op Projecten (`/`), naast de themakeuze: een knop **Presentatie**. Alleen op een breed scherm.
- Een klik gaat naar `/presentatie` en vraagt de browser om volledig scherm.
- In de presentatie zie je geen bediening. Beweeg je de muis, dan verschijnt rechtsboven een kleine balk: de drie
  voorinstellingen, **Instellingen**, **Volledig scherm** en **Stoppen**. Na vier seconden stilte verdwijnt hij weer,
  net als de muisaanwijzer. Escape sluit eerst het instellingenpaneel en stopt daarna (terug naar Projecten).

### Instellingen en voorinstellingen

De instellingen staan per apparaat in een cookie (`projectkaart_presentatie`, een jaar), zoals de weergave van de kaart.

| Instelling | Keuzes | Standaard |
|---|---|---|
| Weergave | Kolommen · Vertrekbord | Kolommen |
| Meer per project | aan · uit | uit |
| Zijbalk | aan · uit | uit |
| Donker | aan · uit | uit |
| Klok | aan · uit | aan |
| Verversen | elke 15 · 30 · 60 minuten | 30 |
| Top per fase (toegevoegd 04-12, na oplevering) | 5 · 10 · 15 · 20 · alles: per fase de zoveel dringendste; de rest staat als "en nog 3 meer" | 15 |
| Periode (toegevoegd 04-12, na oplevering) | alles · komende 30 dagen · 90 dagen · half jaar · jaar · eigen periode (van, tot en met): alleen de projecten die dan lopen, van hun eerste datum tot de oplevering | alles |
| Fasen | Haalbaarheid, Ontwikkeling, Uitvoering, Nazorg (elk aan of uit) | alle vier |

Een voorinstelling zet de eerste vier in één keer:

| Voorinstelling | Weergave | Meer per project | Zijbalk | Donker |
|---|---|---|---|---|
| **Basis** | Kolommen | uit | uit | uit |
| **Extra info** | Kolommen | aan | aan | uit |
| **Creatief** | Vertrekbord | aan | uit | aan |

Wijk je daarvan af, dan staat er **Aangepast**. Klok, verversen, top per fase en fasen horen niet bij een voorinstelling: die
blijven zoals je ze zette. Leads staan er niet op (zoals op Projecten), afgehandelde nazorg ook niet.

### Weergave Kolommen

Bovenaan: het logo, de zin van het overzicht ("27 lopende projecten. 17 hebben taken die te laat zijn."), de legenda
van de kleuren, de klok met de datum, en wanneer het scherm voor het laatst is bijgewerkt.

Daaronder per fase een blok met de naam, het aantal en de rol. In een blok staan de projecten als tegels, het
dringendste eerst (dezelfde volgorde als op Projecten). Een fase met veel projecten krijgt meer kolommen tegels.

- Een tegel: projectnummer, naam, de kleurenbalk van de taken, en een rand in de kleur van de stand.
- Met **Meer per project**: ook de plaats, wie verantwoordelijk is, de aantallen (te laat, let op, klaar van totaal)
  en de volgende mijlpaal met de datum.

### Zijbalk

Rechts, een vijfde van de breedte, drie blokken:

- **Komende mijlpalen**: de mijlpalen van de getoonde projecten in de komende 35 dagen, de eerste bovenaan.
- **Aandachtspunten**: wat opvalt in de planning (dezelfde lijst als het tabblad op Projecten), het ernstigste eerst.
- **Acties te laat**: de acties uit het overleg waarvan de deadline voorbij is, de oudste eerst.

Elk blok toont wat past, met "+ 3 meer" als er meer is.

### Weergave Vertrekbord

Een bord zoals op een station: één regel per project, op volgorde van de eerstvolgende mijlpaal (wat al voorbij is
bovenaan, projecten zonder datum onderaan). Kolommen: datum, project (met de plaats), mijlpaal, fase, wie, stand
("2 te laat", "1 let op" of "Op schema", in de kleur van de stand). Bij het verversen klappen de regels één voor één
om. Passen niet alle regels leesbaar op het scherm, dan wisselt het bord elke twintig seconden van pagina ("1 / 2").

### Passend op het scherm

Niets scrolt. De pagina rekent uit hoe groot alles kan zijn:

- **Kolommen**: de grootste letter waarbij alle tegels passen. Bij die maat krijgt elke fase zoveel kolommen tegels
  als nodig is om onder elkaar te passen; de breedte wordt daarna over alle kolommen verdeeld.
- **Vertrekbord**: de grootste letter waarbij alle regels passen, met een ondergrens; daaronder komen er pagina's.

Dit zijn twee rekenfuncties zonder scherm eromheen, met tests. De pagina meet het venster opnieuw als het van maat
verandert.

### Verversen

- Elke 30 minuten (of 15 of 60) haalt de pagina de gegevens stil opnieuw op en rekent hij de dag opnieuw uit, zodat
  "te laat" ook na middernacht klopt. De tegels of regels krijgen dan een korte beweging.
- Bij elke verversing meldt de pagina de database dat de inlog in gebruik is (`ik_ben_actief`). Zo blijft het scherm
  ingelogd zolang de presentatie draait.
- Lukt het ophalen niet (geen verbinding), dan blijft de laatste stand staan, met rechtsonder "Geen verbinding sinds
  14:30", en probeert de pagina het elke minuut opnieuw.
- Is de inlog toch verlopen, dan gaat de app zoals altijd naar het inlogscherm.

### Mijn keuzes (niet met de opdrachtgever besproken)

- **Elke nacht om 04:00 laadt de pagina zichzelf opnieuw**, zodat het scherm na een nieuwe versie van de app niet op
  de oude blijft staan.
- **Het scherm blijft wakker** (Screen Wake Lock) zolang de presentatie open staat, waar de browser dat kan.
- **De instellingen Donker, Klok, Verversen en Fasen**, naast de drie voorinstellingen.
- **Pagina's op het vertrekbord** als er meer projecten zijn dan leesbaar passen.
- **De opmaak staat los van de thema's**: de presentatie ziet er hetzelfde uit in Kaarten en Zakelijk.
- De eerste keer vraagt de app bij `info@bbdw.nl` om een naam; die staat nergens op het scherm. Wie bij het
  toetsenbord van het scherm kan, heeft de app onder die naam: dat is de keuze voor een ingelogd scherm.

## Wat de bouwer nog bepaalt

De precieze maten, kleuren en bewegingen; de vormgeving volgt het design system van de app (kaart met tab, de kleuren
van het logo: salie = klaar, oker = let op, baksteen = te laat, blauw = identiteit), maar met maten in `em`, zodat
alles meeschaalt. Controleren met schermafbeeldingen op 1920×1080 en 3840×2160, in beide thema's, met de 27
projecten uit de seed.

## Wat het raakt

- Nieuw: `app/pages/presentatie.vue`, onderdelen onder `app/components/presentatie/`, `app/lib/presentatie.ts` (de
  instellingen, de voorinstellingen en de rekenfuncties), `app/composables/usePresentatie.ts`, tests.
- Gewijzigd: `app/app.vue` (geen balk en feedback op `/presentatie`), `app/components/AppBalk.vue` (de knop),
  `app/composables/useGebruiker.ts` (de melding "in gebruik" beschikbaar maken), `app/assets/css/main.css`,
  `docs/BESLISSINGEN.md` (beslissing 53), `README.md` (het scherm inrichten).
