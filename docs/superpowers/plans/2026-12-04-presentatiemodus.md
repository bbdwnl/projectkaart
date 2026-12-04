# Presentatiemodus Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Een pagina `/presentatie` voor de monitor op de afdeling: het projectenoverzicht zonder bediening, passend op het scherm, dat elk half uur ververst en de inlog in leven houdt, met drie voorinstellingen.

**Architecture:** De rekenkant (instellingen, voorinstellingen, passend maken, de regels van het vertrekbord, de zijbalk) staat als pure functies in `app/lib/presentatie.ts`, met tests. De pagina laadt de gegevens via de bestaande `Bron`, meet het venster en geeft de uitkomst door aan onderdelen die alleen tekenen. Maten in `em`: de pagina zet één lettergrootte (`schaal × 16px`) en alles schaalt mee.

**Tech Stack:** Nuxt 4 (SPA), Vue 3 `<script setup lang="ts">`, handgeschreven CSS in `app/assets/css/main.css`, Vitest (alleen `app/lib`, omgeving `node`), Supabase via `useBron()`.

**Spec:** `docs/superpowers/specs/2026-12-04-presentatiemodus-design.md`

## Global Constraints

- Geen wijziging in de database en geen nieuwe dependencies.
- Code, namen en teksten in het Nederlands, zoals de rest van de repo. Geen `alert`/`confirm`/`prompt` (beslissing 43).
- De opmaak van de presentatie staat los van de thema's: klassen met het voorvoegsel `pr-`, geen gedeelde klassen als `.tab`, `.label`, `.kaart` of `.knop` binnen `.presentatie`. De letter is altijd `"Schibsted Grotesk Variable","Schibsted Grotesk",system-ui,sans-serif`. Het ziet er hetzelfde uit met `data-thema="kaarten"` en `data-thema="zakelijk"`.
- Kleuren van de stand: te laat `--baksteen`, let op `--oker`, klaar `--salie`, open neutraal. Een stand nooit alleen als kleur: er staat altijd een woord of getal bij.
- Cookie `projectkaart_presentatie`, een jaar, `sameSite: 'lax'`, `path: '/'`.
- Verversen: 15, 30 of 60 minuten, standaard 30. Bij elke verversing `ik_ben_actief`. Na een mislukte poging elke minuut opnieuw. Elke nacht om 04:00 de pagina herladen.
- Op het scherm: alleen de fasen haalbaarheid, ontwikkeling, uitvoering en nazorg; geen leads; geen afgehandelde nazorg.
- Controle na elke taak: `npm run check` (tests en typecheck) slaagt.
- Committen per taak op `main`, lokaal; niet pushen (push = productie, alleen na akkoord van de opdrachtgever). Commitbericht in het Nederlands, één zin, met de afsluitregel uit de sessie.

## Review Focus

1. **Een fase zonder projecten, of nul projecten in totaal** (alle fasen leeg na het filter): het scherm toont de fase met "Geen projecten" en breekt niet. Test in taak 2 (`pasKolommen` met `0`).
2. **Een bewaarde cookie die kapot is of alle fasen uit heeft**: de standaard, en nooit een leeg scherm. Test in taak 1 (`leesPresentatie`).
3. **Een project zonder datum voor zijn mijlpaal**: staat onderaan het vertrekbord met een streepje, en niet in de zijbalk. Test in taak 3 (`bordRijen`, `komendeMijlpalen`).
4. **Meer projecten dan er leesbaar passen**: het vertrekbord krijgt pagina's in plaats van een onleesbare letter. Test in taak 2 (`pasBord`).
5. **Het scherm staat over middernacht aan, of de verbinding valt weg**: de dag wordt bij elke verversing opnieuw bepaald; na een fout volgt de volgende poging na een minuut. Test in taak 3 (`msTotHerladen`, `volgendePoging`); het opnieuw bepalen van de dag hoort bij taak 4 en staat daar als controlestap.

---

## Bestanden

| Bestand | Verantwoordelijk voor |
|---|---|
| `app/lib/presentatie.ts` (nieuw) | Instellingen, voorinstellingen, passend maken, regels van het bord, zijbalk, tijden |
| `app/lib/overzicht.ts` (wijzigen) | `overzichtZin`, ook gebruikt door `app/pages/index.vue` |
| `app/composables/usePresentatie.ts` (nieuw) | De instellingen in de cookie |
| `app/composables/useGebruiker.ts` (wijzigen) | `actief` naar buiten |
| `app/pages/presentatie.vue` (nieuw) | Laden, verversen, meten, volledig scherm, wakker blijven |
| `app/components/presentatie/PresentatieKop.vue` (nieuw) | Logo, zin, legenda, klok, bijgewerkt |
| `app/components/presentatie/PresentatieBediening.vue` (nieuw) | De balk bij muisbeweging en het instellingenpaneel |
| `app/components/presentatie/PresentatieKolommen.vue`, `PresentatieTegel.vue` (nieuw) | Weergave Kolommen |
| `app/components/presentatie/PresentatieZijbalk.vue` (nieuw) | Mijlpalen, aandachtspunten, acties te laat |
| `app/components/presentatie/PresentatieBord.vue` (nieuw) | Weergave Vertrekbord |
| `app/app.vue`, `app/components/AppBalk.vue` (wijzigen) | Geen balk op `/presentatie`; de knop |
| `app/assets/css/main.css` (wijzigen) | Blok `/* presentatie */` aan het eind |
| `tests/presentatie.test.ts` (nieuw) | Tests van `app/lib/presentatie.ts` |

---

### Task 1: Instellingen en voorinstellingen

**Files:**
- Create: `app/lib/presentatie.ts`, `app/composables/usePresentatie.ts`
- Test: `tests/presentatie.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type SchermFase = 'haalbaarheid' | 'ontwikkeling' | 'uitvoering' | 'nazorg'
  export const SCHERM_FASEN: SchermFase[]            // in deze volgorde
  export const VERVERS_KEUZES = [15, 30, 60] as const
  export interface Presentatie {
    weergave: 'kolommen' | 'vertrekbord'
    details: boolean; zijbalk: boolean; donker: boolean; klok: boolean
    ververs: 15 | 30 | 60
    fasen: Record<SchermFase, boolean>
  }
  export const PRESENTATIE_STANDAARD: Presentatie    // kolommen, details/zijbalk/donker uit, klok aan, 30, alle fasen aan
  export type VoorinstellingId = 'basis' | 'extra' | 'creatief'
  export const VOORINSTELLINGEN: { id: VoorinstellingId, naam: string, uitleg: string, zet: Pick<Presentatie, 'weergave' | 'details' | 'zijbalk' | 'donker'> }[]
  export function leesPresentatie(bewaard: unknown): Presentatie
  export function voorinstellingVan(p: Presentatie): VoorinstellingId | 'aangepast'
  export function metVoorinstelling(p: Presentatie, id: VoorinstellingId): Presentatie
  // usePresentatie(): { instellingen: Ref<Presentatie>, voorinstelling: ComputedRef<VoorinstellingId | 'aangepast'>, kies(id: VoorinstellingId): void }
  ```
  Namen: Basis, Extra info, Creatief. Waarden van `zet` uit de tabel in de spec.

- [ ] **Step 1: Schrijf de falende tests** in `tests/presentatie.test.ts`

```ts
describe('presentatie: instellingen', () => {
  it('begint met de standaard: kolommen, klok aan, elke 30 minuten, alle fasen', () => {
    expect(leesPresentatie(null)).toEqual(PRESENTATIE_STANDAARD)
    expect(PRESENTATIE_STANDAARD).toMatchObject({ weergave: 'kolommen', details: false, zijbalk: false, donker: false, klok: true, ververs: 30 })
  })
  it('neemt een bewaarde keuze over, ook als tekst, en negeert wat niet klopt', () => {
    expect(leesPresentatie(JSON.stringify({ weergave: 'vertrekbord', ververs: 60, fasen: { nazorg: false } }))).toMatchObject({ weergave: 'vertrekbord', ververs: 60, fasen: { haalbaarheid: true, nazorg: false } })
    expect(leesPresentatie({ weergave: 'iets', ververs: 7, klok: 'ja', onzin: 1 })).toEqual(PRESENTATIE_STANDAARD)
    expect(leesPresentatie('{kapot')).toEqual(PRESENTATIE_STANDAARD)
  })
  it('zet alle fasen weer aan als ze allemaal uit staan', () => {
    const uit = { haalbaarheid: false, ontwikkeling: false, uitvoering: false, nazorg: false }
    expect(leesPresentatie({ fasen: uit }).fasen).toEqual(PRESENTATIE_STANDAARD.fasen)
  })
  it('kent drie voorinstellingen en herkent welke aan staat', () => {
    expect(VOORINSTELLINGEN.map(v => v.id)).toEqual(['basis', 'extra', 'creatief'])
    expect(voorinstellingVan(PRESENTATIE_STANDAARD)).toBe('basis')
    const extra = metVoorinstelling(PRESENTATIE_STANDAARD, 'extra')
    expect(extra).toMatchObject({ weergave: 'kolommen', details: true, zijbalk: true, donker: false })
    expect(metVoorinstelling(extra, 'creatief')).toMatchObject({ weergave: 'vertrekbord', details: true, zijbalk: false, donker: true })
    expect(voorinstellingVan({ ...extra, donker: true })).toBe('aangepast')
  })
  it('laat klok, verversen en fasen staan bij een voorinstelling', () => {
    const eigen = { ...PRESENTATIE_STANDAARD, klok: false, ververs: 60 as const, fasen: { ...PRESENTATIE_STANDAARD.fasen, nazorg: false } }
    expect(metVoorinstelling(eigen, 'creatief')).toMatchObject({ klok: false, ververs: 60, fasen: { nazorg: false } })
    expect(voorinstellingVan({ ...eigen, klok: false })).toBe('basis')
  })
})
```

- [ ] **Step 2: Draai de tests en zie ze falen.** Run: `npx vitest run tests/presentatie.test.ts` · Expected: FAIL (module bestaat niet).
- [ ] **Step 3: Schrijf `app/lib/presentatie.ts`** met de namen hierboven. `leesPresentatie` werkt zoals `leesWeergave` in `app/lib/weergave.ts` (alleen bekende sleutels met het juiste type), en controleert daarna `weergave` en `ververs` tegen de toegestane waarden.
- [ ] **Step 4: Schrijf `app/composables/usePresentatie.ts`** naar het voorbeeld van `app/composables/useWeergave.ts` (cookie `projectkaart_presentatie`, `useState('presentatie')`, diep volgen en terugschrijven).
- [ ] **Step 5: Draai `npm run check`.** Expected: alle tests slagen, typecheck zonder fouten.
- [ ] **Step 6: Commit** `Presentatie: instellingen en voorinstellingen`.

### Task 2: Passend maken op het scherm

**Files:**
- Modify: `app/lib/presentatie.ts`
- Test: `tests/presentatie.test.ts`

**Interfaces:**
- Produces:
  ```ts
  /** Maten in pixels bij schaal 1 (lettergrootte 16px). */
  export interface KolomMaten { tegelBreed: number, tegelHoog: number, tussen: number, kopHoog: number, faseTussen: number, min: number, max: number }
  export const KOLOM_MATEN: Record<'basis' | 'details', KolomMaten>
  export interface KolomIndeling { schaal: number, rijen: number, kolommen: number[] }
  /** aantallen: projecten per fase. breedte en hoogte: de ruimte voor de fasen, in pixels. */
  export function pasKolommen(aantallen: number[], breedte: number, hoogte: number, m: KolomMaten): KolomIndeling
  export interface BordMaten { rijHoog: number, kopHoog: number, min: number, max: number }
  export const BORD_MATEN: BordMaten
  export interface BordIndeling { schaal: number, perPagina: number, paginas: number }
  export function pasBord(aantal: number, hoogte: number, m: BordMaten): BordIndeling
  ```

- [ ] **Step 1: Schrijf de falende tests**

```ts
describe('presentatie: passend op het scherm', () => {
  const m = { tegelBreed: 200, tegelHoog: 60, tussen: 10, kopHoog: 50, faseTussen: 20, min: 0.5, max: 2 }
  it('kiest de grootste schaal waarbij alle tegels passen, met meer kolommen voor een volle fase', () => {
    const r = pasKolommen([2, 18, 7, 0], 1920, 900, m)
    expect(r.kolommen.length).toBe(4)
    expect(r.kolommen[3]).toBe(1)                                   // een lege fase houdt één kolom
    r.kolommen.forEach((k, i) => expect(k * r.rijen).toBeGreaterThanOrEqual([2, 18, 7, 0][i]!))
    const breed = (s: number, kol: number[]) => kol.reduce((a, b) => a + b, 0) * (m.tegelBreed + m.tussen) * s + (kol.length - 1) * m.faseTussen * s
    expect(breed(r.schaal, r.kolommen)).toBeLessThanOrEqual(1920)
    expect(r.rijen * (m.tegelHoog + m.tussen) * r.schaal + m.kopHoog * r.schaal).toBeLessThanOrEqual(900)
    expect(pasKolommen([2, 18, 7, 0], 3840, 1800, m).schaal).toBeGreaterThan(r.schaal)   // 4K: groter
  })
  it('blijft tussen de kleinste en de grootste schaal, ook zonder projecten of op een piepklein scherm', () => {
    expect(pasKolommen([0, 0, 0, 0], 1920, 900, m)).toMatchObject({ schaal: 2, kolommen: [1, 1, 1, 1] })
    expect(pasKolommen([40, 40, 40, 40], 400, 300, m).schaal).toBe(0.5)
    expect(pasKolommen([], 1920, 900, m).kolommen).toEqual([])
  })
  const b = { rijHoog: 40, kopHoog: 60, min: 0.6, max: 2 }
  it('zet het hele bord op één pagina als de regels leesbaar passen', () => {
    expect(pasBord(20, 900, b)).toEqual({ schaal: 900 / (60 + 20 * 40), perPagina: 20, paginas: 1 })
    expect(pasBord(3, 900, b)).toMatchObject({ schaal: 2, paginas: 1 })
    expect(pasBord(0, 900, b)).toMatchObject({ paginas: 1, perPagina: 0 })
  })
  it('maakt pagina\'s als de letter anders te klein wordt', () => {
    const r = pasBord(60, 900, b)                                    // 900/(60+2400) = 0,37 < 0,6
    expect(r.schaal).toBe(0.6)
    expect(r.perPagina).toBe(Math.floor((900 - 60 * 0.6) / (40 * 0.6)))   // 36
    expect(r.paginas).toBe(2)
  })
})
```

- [ ] **Step 2: Draai de tests en zie ze falen.** Run: `npx vitest run tests/presentatie.test.ts` · Expected: FAIL.
- [ ] **Step 3: Schrijf `pasKolommen` en `pasBord`.** Het algoritme van `pasKolommen` (de handtekening en de tests leggen dit niet vast):

```ts
// Van groot naar klein, in stappen van 0,02: de eerste schaal waarbij alles past. Hele stappen tellen (i / 50),
// zodat de schaal precies twee decimalen heeft en de controle met dezelfde waarde rekent als wat terugkomt.
for (let i = Math.round(m.max * 50); i >= Math.round(m.min * 50); i--) {
  const s = i / 50
  const rijen = Math.floor((hoogte - m.kopHoog * s) / ((m.tegelHoog + m.tussen) * s))
  if (rijen < 1) continue
  const kolommen = aantallen.map(n => Math.max(1, Math.ceil(n / rijen)))
  const nodig = kolommen.reduce((a, b) => a + b, 0) * (m.tegelBreed + m.tussen) * s + Math.max(0, kolommen.length - 1) * m.faseTussen * s
  if (nodig <= breedte) return { schaal: s, rijen, kolommen }
}
// Past het bij de kleinste schaal niet: die schaal, met de rijen die dan passen (minstens 1).
```

  `KOLOM_MATEN` en `BORD_MATEN` krijgen beginwaarden die bij de opmaak van taak 5 en 7 horen (`basis`: tegel 250×74, `details`: 280×132, tussen 10, kop 58, faseTussen 22, schaal 0,55 tot 2,6; bord: rij 44, kop 64, schaal 0,7 tot 2,4). Die taken stellen ze bij aan wat de opmaak werkelijk meet.
- [ ] **Step 4: Draai `npm run check`.** Expected: slaagt.
- [ ] **Step 5: Commit** `Presentatie: passend maken op het scherm`.

### Task 3: Wat er op het scherm staat

**Files:**
- Modify: `app/lib/presentatie.ts`, `app/lib/overzicht.ts`, `app/pages/index.vue` (de zin komt uit `overzichtZin`)
- Test: `tests/presentatie.test.ts`

**Interfaces:**
- Consumes: `Kaartje`, `kaartjesVan`, `isAfgehandeld`, `KOLOMMEN` uit `~/lib/overzicht`; `volgendeMijlpaal`, `Mijlpaal` uit `~/lib/stoplicht`; `Presentatie`, `SCHERM_FASEN` uit taak 1.
- Produces:
  ```ts
  // app/lib/overzicht.ts
  export function overzichtZin(kaartjes: Kaartje[]): string   // "27 lopende projecten. 17 hebben taken die te laat zijn." / "… 1 heeft …" / "… Niets te laat."
  // app/lib/presentatie.ts
  export function schermKaartjes(kaartjes: Kaartje[], p: Presentatie): Kaartje[]   // fasen die aan staan, zonder afgehandeld; volgorde blijft
  export function standTekst(t: Record<Licht, number>): { licht: Licht, tekst: string }   // "2 te laat" | "1 let op" | "Op schema"
  export interface BordRij { k: Kaartje, mijlpaal: Mijlpaal | null, stand: { licht: Licht, tekst: string } }
  export function bordRijen(kaartjes: Kaartje[], nu: Date): BordRij[]              // op datum van de mijlpaal; zonder datum onderaan, op naam
  export interface SchermMijlpaal { naam: string, project: string, datum: Date, dagen: number }
  export function komendeMijlpalen(kaartjes: Kaartje[], nu: Date, vooruit?: number): SchermMijlpaal[]   // 0 ≤ dagen ≤ vooruit (35), eerste bovenaan
  export function msTotHerladen(nu: Date, uur?: number): number                     // tot de eerstvolgende 04:00 plaatselijke tijd
  export function volgendePoging(gelukt: boolean, ververs: number): number          // ms: ververs minuten, of 60 000 na een fout
  ```

- [ ] **Step 1: Schrijf de falende tests.** Bouw de kaartjes zoals in `tests/overzicht.test.ts` (`maakDemoGegevens(nu, projecten)` met `nu = new Date(2026, 9, 12)`).

```ts
describe('presentatie: wat er op het scherm staat', () => {
  it('toont alleen de fasen die aan staan, zonder afgehandelde nazorg', () => {
    const p = { ...PRESENTATIE_STANDAARD, fasen: { ...PRESENTATIE_STANDAARD.fasen, ontwikkeling: false } }
    const s = schermKaartjes(kaartjes, p)
    expect(s.some(k => k.p.fase === 'ontwikkeling')).toBe(false)
    expect(s.every(k => !isAfgehandeld(k.p))).toBe(true)
    expect(schermKaartjes(kaartjes, PRESENTATIE_STANDAARD).length).toBe(kaartjes.filter(k => !isAfgehandeld(k.p)).length)
  })
  it('zegt de stand in woorden', () => {
    expect(standTekst({ telaat: 2, letop: 1, open: 3, klaar: 0, later: 0 })).toEqual({ licht: 'telaat', tekst: '2 te laat' })
    expect(standTekst({ telaat: 0, letop: 1, open: 3, klaar: 0, later: 0 })).toEqual({ licht: 'letop', tekst: '1 let op' })
    expect(standTekst({ telaat: 0, letop: 0, open: 3, klaar: 4, later: 0 })).toEqual({ licht: 'klaar', tekst: 'Op schema' })
  })
  it('zet het vertrekbord op datum van de mijlpaal, zonder datum onderaan', () => {
    const rijen = bordRijen(kaartjes, nu)
    expect(rijen.length).toBe(kaartjes.length)
    const met = rijen.filter(r => r.mijlpaal)
    for (let i = 1; i < met.length; i++) expect(met[i - 1]!.mijlpaal!.datum.getTime()).toBeLessThanOrEqual(met[i]!.mijlpaal!.datum.getTime())
    const eersteZonder = rijen.findIndex(r => !r.mijlpaal)
    if (eersteZonder >= 0) expect(rijen.slice(eersteZonder).every(r => !r.mijlpaal)).toBe(true)
  })
  it('geeft de mijlpalen van de komende 35 dagen, de eerste bovenaan', () => {
    const m = komendeMijlpalen(kaartjes, nu)
    expect(m.every(x => x.dagen >= 0 && x.dagen <= 35)).toBe(true)
    for (let i = 1; i < m.length; i++) expect(m[i - 1]!.dagen).toBeLessThanOrEqual(m[i]!.dagen)
    expect(komendeMijlpalen(kaartjes, nu, 0).every(x => x.dagen === 0)).toBe(true)
  })
  it('rekent tot de eerstvolgende 04:00, ook over middernacht', () => {
    expect(msTotHerladen(new Date(2026, 11, 4, 3, 0))).toBe(60 * 60_000)
    expect(msTotHerladen(new Date(2026, 11, 4, 4, 0))).toBe(24 * 60 * 60_000)
    expect(msTotHerladen(new Date(2026, 11, 4, 23, 30))).toBe(4.5 * 60 * 60_000)
  })
  it('probeert het na een fout over een minuut opnieuw', () => {
    expect(volgendePoging(true, 30)).toBe(30 * 60_000)
    expect(volgendePoging(false, 30)).toBe(60_000)
  })
  it('zegt hoeveel projecten lopen en hoeveel taken te laat hebben', () => {
    const laat = kaartjes.filter(k => k.t.telaat).length
    expect(overzichtZin(kaartjes)).toBe(`${kaartjes.length} lopende projecten. ${laat === 1 ? '1 heeft' : `${laat} hebben`} taken die te laat zijn.`)
    expect(overzichtZin([])).toBe('0 lopende projecten. Niets te laat.')
  })
})
```

- [ ] **Step 2: Draai de tests en zie ze falen.** Run: `npx vitest run tests/presentatie.test.ts` · Expected: FAIL.
- [ ] **Step 3: Schrijf de functies.** `overzichtZin` krijgt de tekst die nu in `zin` in `app/pages/index.vue` staat; die pagina roept daarna `overzichtZin(lopend.value)` aan.
- [ ] **Step 4: Draai `npm run check`.** Expected: slaagt.
- [ ] **Step 5: Commit** `Presentatie: wat er op het scherm staat`.

### Task 4: De pagina, starten en stoppen, verversen

**Files:**
- Create: `app/pages/presentatie.vue`, `app/components/presentatie/PresentatieKop.vue`, `app/components/presentatie/PresentatieBediening.vue`
- Modify: `app/app.vue`, `app/components/AppBalk.vue`, `app/composables/useGebruiker.ts`, `app/assets/css/main.css`

**Interfaces:**
- Consumes: `usePresentatie()` (taak 1); `schermKaartjes`, `msTotHerladen`, `volgendePoging` (taak 3); `overzichtZin`; `useBron()`.
- Produces:
  - `useGebruiker()` geeft ook `actief: () => Promise<void>` terug.
  - De pagina zet op zijn wortel `class="presentatie"`, `:data-donker`, `:data-weergave` en `:style="{ fontSize: schaal * 16 + 'px' }"`, en heeft een element `.pr-podium` waarvan hij breedte en hoogte meet (`ResizeObserver`): `podium: { breedte: number, hoogte: number }`.
  - De pagina houdt bij: `kaartjes: Kaartje[]` (al gefilterd met `schermKaartjes`), `acties: Actie[]`, `projecten: Project[]`, `nu: Date`, `bijgewerkt: Date | null`, `storing: Date | null`, `tik: number` (telt elke geslaagde verversing: de weergaven gebruiken hem als sleutel voor de beweging).
  - `PresentatieKop`: props `zin: string`, `klok: boolean`, `bijgewerkt: Date | null`, `storing: Date | null`.
  - `PresentatieBediening`: geen props; gebruikt `usePresentatie()`; emits `stop`, `volledig`.

- [ ] **Step 1: `useGebruiker.ts`**: zet `actief` in het teruggegeven object.
- [ ] **Step 2: `app.vue`**: `metBalk` is ook onwaar op `/presentatie` (`definePageMeta({ presentatie: true })` op de pagina, `!route.meta.presentatie` in de voorwaarde).
- [ ] **Step 3: `AppBalk.vue`**: vóór `<ThemaKeuze class="alleen-breed" />`, alleen als `route.path === '/'`, een knop **Presentatie** (`class="knop klein alleen-breed presentatie-knop"`, met een klein schermicoon). De klik roept eerst `document.documentElement.requestFullscreen?.().catch(() => {})` aan (binnen de klik, anders weigert de browser) en dan `navigateTo('/presentatie')`.
- [ ] **Step 4: `presentatie.vue`**: laad `bron.projecten()`, `bron.taken()`, `bron.uitzonderingen()` en `bron.acties()`; reken `nu = vandaag()` **bij elke verversing opnieuw uit**; `kaartjes = schermKaartjes(kaartjesVan(projecten zonder leads, taken, catalogus, nu), instellingen)`. Na elke poging: `setTimeout(ververs, volgendePoging(gelukt, instellingen.ververs))`; bij succes `bijgewerkt = new Date()`, `storing = null`, `tik++` en `actief()`; bij een fout blijft de stand staan en wordt `storing` gezet (alleen de eerste keer). Wijzigt `instellingen.ververs`, dan begint de wekker opnieuw. Verder: `setTimeout(() => location.reload(), msTotHerladen(new Date()))`; `navigator.wakeLock?.request('screen')`, opnieuw bij `visibilitychange` naar zichtbaar; alles opruimen in `onBeforeUnmount`. Eerste keer laden: de bestaande laadstrepen; mislukt dat, de bestaande foutmelding met "Probeer het opnieuw".
- [ ] **Step 5: Bediening**: bij `mousemove`, `keydown` of `touchstart` op de pagina is `PresentatieBediening` vier seconden zichtbaar (klasse `pr-actief` op de wortel; zonder die klasse `cursor: none`). De balk: drie knoppen voor de voorinstellingen (`aria-pressed`, "Aangepast" als tekst ernaast wanneer geen van de drie aan staat), **Instellingen** (opent het paneel met de zeven instellingen uit de spec: schakelaars en keuzeknoppen), **Volledig scherm** (wisselt `requestFullscreen` / `exitFullscreen`) en **Stoppen** (`navigateTo('/')`, en `exitFullscreen` als dat aan staat). Escape sluit eerst het paneel, daarna stopt hij. Zolang het paneel open is, blijft de balk staan.
- [ ] **Step 6: `PresentatieKop`** met het logo (`<BbdwLogo />`), de zin, de legenda (Te laat · Let op · Klaar · Open, elk met kleurvlak en woord), de klok (uur en minuten, en de datum voluit zoals "vrijdag 4 december"; ververst elke 20 seconden) en "Bijgewerkt 14:30". Bij een storing rechtsonder op de pagina: "Geen verbinding sinds 14:30".
- [ ] **Step 7: CSS**: begin van het blok `/* presentatie */` aan het eind van `main.css`: `.presentatie` als raster van de volle hoogte (`100dvh`, `overflow: hidden`), eigen kleurvariabelen met een lichte en een donkere set (`[data-donker="true"]`), de kop, de bediening en het paneel. Alles in `em`.
- [ ] **Step 8: Controleer.** Run: `npm run check` · Expected: slaagt. Open `/presentatie` op de lokale omgeving (zie het geheugenbestand *lokaal-visueel-controleren*): de kop staat er, de bediening verschijnt bij muisbeweging en verdwijnt na vier seconden, een voorinstelling kiezen verandert `data-weergave` en `data-donker` en staat na herladen nog, **Stoppen** brengt je naar Projecten. Zet in de database de klok niet: controleer het opnieuw bepalen van de dag door in de code te lezen dat `vandaag()` binnen de verversing staat.
- [ ] **Step 9: Commit** `Presentatie: de pagina, de knop in de balk en het verversen`.

### Task 5: Weergave Kolommen

**Files:**
- Create: `app/components/presentatie/PresentatieKolommen.vue`, `app/components/presentatie/PresentatieTegel.vue`
- Modify: `app/pages/presentatie.vue`, `app/assets/css/main.css`, `app/lib/presentatie.ts` (alleen de waarden van `KOLOM_MATEN`)

**Interfaces:**
- Consumes: `pasKolommen`, `KOLOM_MATEN`, `KolomIndeling` (taak 2); `kaartjeInfo`, `dagenKort`, `balkTekst` uit `~/lib/overzicht`; `faseInfo`, `ROLLEN` uit `~/lib/fasen`; `podium`, `kaartjes`, `tik` van de pagina (taak 4).
- Produces:
  - `PresentatieKolommen`: props `kaartjes: Kaartje[]`, `fasen: SchermFase[]` (die aan staan, in volgorde), `indeling: KolomIndeling`, `details: boolean`, `nu: Date`, `tik: number`.
  - `PresentatieTegel`: props `k: Kaartje`, `details: boolean`, `nu: Date`.
  - De pagina berekent `indeling = pasKolommen(aantallen per fase, podium.breedte, podium.hoogte, KOLOM_MATEN[details ? 'details' : 'basis'])` en zet `schaal = indeling.schaal`.

- [ ] **Step 1: `PresentatieTegel`**: nummer, naam (één regel, afgekapt met `…`, de hele naam in `title`), de kleurenbalk (vier delen met `flex-grow` zoals `mini-balk` in `ProjectKaartje.vue`, met `role="img"` en `balkTekst`), een rand links in de kleur van `k.licht` en `data-licht`. Met `details`: plaats achter het nummer, de mensen (`kaartjeInfo().mensen`, of "PO nog niet gekozen"), de aantallen ("2 te laat · 1 let op · 12/37 klaar") en de mijlpaal ("Start afbouw 01-07-2026 · over 12 d").
- [ ] **Step 2: `PresentatieKolommen`**: per fase een blok met `flex-grow` gelijk aan zijn aantal kolommen; kop: gekleurde stip (`faseKleur`), naam, aantal, rol. De tegels in een raster `grid-auto-flow: column; grid-template-rows: repeat(indeling.rijen, auto); grid-template-columns: repeat(kolommen, minmax(0, 1fr))`. Een fase zonder projecten: "Geen projecten". Bij een nieuwe `tik` krijgen de tegels een korte beweging (één voor één, hoogstens 1,2 seconde in totaal; niet bij `prefers-reduced-motion`).
- [ ] **Step 3: CSS** voor de tegel en de blokken, licht en donker. Stel daarna `KOLOM_MATEN` bij: meet in de browser bij schaal 1 de werkelijke hoogte van een tegel (basis en details), de kop van een fase en de tussenruimte, en zet die waarden erin.
- [ ] **Step 4: Controleer met schermafbeeldingen** (Playwright in de scratchpad, 27 projecten uit de seed): 1920×1080 en 3840×2160, Basis en Extra info zonder zijbalk, licht en donker, `data-thema` kaarten en zakelijk. Expected: geen schuifbalk (`document.documentElement.scrollHeight <= innerHeight`), geen tegel buiten beeld (`getBoundingClientRect().bottom <= innerHeight` voor elke `.pr-tegel`), geen overlappende tekst, en de twee thema's geven hetzelfde beeld. Run ook: `npm run check` · Expected: slaagt.
- [ ] **Step 5: Commit** `Presentatie: weergave Kolommen`.

### Task 6: Zijbalk

**Files:**
- Create: `app/components/presentatie/PresentatieZijbalk.vue`
- Modify: `app/pages/presentatie.vue`, `app/assets/css/main.css`

**Interfaces:**
- Consumes: `komendeMijlpalen` (taak 3); `signalen`, `SOORTEN` uit `~/lib/signalen`; `actiepunten` uit `~/lib/actiepunten`; `fmt`, `dagen`, `dagenTussen` uit `~/lib/datum`.
- Produces: `PresentatieZijbalk`: props `mijlpalen: SchermMijlpaal[]`, `signalen: Signaal[]`, `acties: Actiepunt[]` (alleen `stand === 'telaat'`), `nu: Date`. De pagina geeft de signalen van de getoonde projecten (`signalen(projecten van de kaartjes, nu)`).

- [ ] **Step 1: Het onderdeel**: drie blokken met een kop en het aantal: **Komende mijlpalen** ("09-12 · Start afbouw · Rijswijk · over 5 d"), **Aandachtspunten** (het woord van de soort en de tekst), **Acties te laat** (de tekst, het project, de actiehouder, "11 dagen te laat"). Staat `zijbalk` aan, dan is de zijbalk 20% van de breedte en meet `.pr-podium` de rest. Een leeg blok zegt "Niets" in plaats van te verdwijnen.
- [ ] **Step 2: Wat past**: elk blok krijgt een derde van de hoogte en verbergt wat niet past (`overflow: hidden`); de pagina telt na het tekenen per blok hoeveel regels volledig zichtbaar zijn en toont daaronder "+ 3 meer". Doe dat met één meting na `nextTick` bij elke `tik` en bij een andere maat.
- [ ] **Step 3: Controleer met schermafbeeldingen**: Extra info op 1920×1080 en 3840×2160, licht en donker. Voeg vooraf in de lokale database acties toe waarvan een paar te laat zijn (zoals in het geheugenbestand *lokaal-visueel-controleren*). Expected: de kolommen passen nog (zelfde controles als taak 5), geen half zichtbare regel in de zijbalk, "+ n meer" klopt met het aantal. Run: `npm run check` · Expected: slaagt.
- [ ] **Step 4: Commit** `Presentatie: zijbalk met mijlpalen, aandachtspunten en acties te laat`.

### Task 7: Weergave Vertrekbord

**Files:**
- Create: `app/components/presentatie/PresentatieBord.vue`
- Modify: `app/pages/presentatie.vue`, `app/assets/css/main.css`, `app/lib/presentatie.ts` (alleen de waarden van `BORD_MATEN`)

**Interfaces:**
- Consumes: `bordRijen`, `BordRij`, `pasBord`, `BORD_MATEN`, `BordIndeling` (taak 2 en 3); `faseInfo`, `faseKleur`, `ROLLEN`; `fmt`, `dagenKort`.
- Produces: `PresentatieBord`: props `rijen: BordRij[]`, `indeling: BordIndeling`, `details: boolean`, `tik: number`. De pagina berekent `indeling = pasBord(rijen.length, podium.hoogte, BORD_MATEN)` en zet `schaal = indeling.schaal`.

- [ ] **Step 1: Het onderdeel**: een tabel met de kolommen Datum, Project, Mijlpaal, Fase, Wie, Stand. Datum als `dd-mm` in oker, of `—`; onder de datum klein "over 12 d" of "3 d geleden". Project: de naam, en met `details` de plaats en het nummer erachter. Fase met een gekleurde stip. Wie: de rol en de voornaam, of "nog niet gekozen". Stand: de tekst van `stand` op een vlak in de kleur van `stand.licht`. Zonder `details` vervallen de kolommen Fase en Wie.
- [ ] **Step 2: Pagina's**: toon `indeling.perPagina` regels; zijn er meer pagina's, dan elke twintig seconden de volgende, met rechtsonder "1 / 2". Het aantal pagina's verandert mee met de maat van het venster; staat de huidige pagina daardoor buiten bereik, dan terug naar de eerste.
- [ ] **Step 3: Het omklappen**: bij een nieuwe `tik` en bij een paginawissel klapt elke regel om zijn horizontale as (`rotateX`), één voor één met 40 ms ertussen. Niet bij `prefers-reduced-motion`.
- [ ] **Step 4: CSS**: donker is de bedoelde stand (zwart bord, witte namen, oker datums); licht moet ook kloppen. Stel `BORD_MATEN` bij aan de gemeten hoogte van een regel en de kop bij schaal 1.
- [ ] **Step 5: Controleer met schermafbeeldingen**: Creatief op 1920×1080 en 3840×2160, en op 1280×720 om de pagina's te zien. Expected: alle regels binnen beeld, geen afgekapte kolomkop, de volgorde is die van `bordRijen`, en op 1280×720 staat er "1 / 2" en wisselt de pagina na twintig seconden. Run: `npm run check` · Expected: slaagt.
- [ ] **Step 6: Commit** `Presentatie: weergave Vertrekbord`.

### Task 8: Vastleggen en de eindcontrole

**Files:**
- Modify: `docs/BESLISSINGEN.md`, `README.md`

- [ ] **Step 1: `docs/BESLISSINGEN.md`**: beslissing 53 in de tabel Product, na 52, in de stijl van de andere regels: wat de presentatiemodus is, de drie voorinstellingen en de instellingen, verversen en de inlog, het herladen om 04:00, en waarom een ingelogd scherm (`info@bbdw.nl`) en geen schermlink.
- [ ] **Step 2: `README.md`**: onder Inrichten een punt **Scherm op de afdeling**: inloggen op het scherm met `info@bbdw.nl` (de code uit de mail typen kan op het scherm zelf), `https://projectkaart.bbdw.nl/presentatie` als startpagina van de browser, volledig scherm met F11 of de knop, en dat wie bij het toetsenbord kan de app heeft onder die naam.
- [ ] **Step 3: De eindcontrole**: de hele stroom op de lokale omgeving, op 1920×1080: op Projecten op **Presentatie** klikken, de drie voorinstellingen langs, elke instelling één keer omzetten, **Stoppen**. Zet daarna tijdelijk in de browser de verversing op een korte tijd (via de wekker in de devtools, niet in de code) of wacht één verversing af en lees in het netwerkpaneel dat `ik_ben_actief` wordt aangeroepen. Expected: geen fouten in de console, de aanroep is er. Run: `npm run check` · Expected: slaagt.
- [ ] **Step 4: Commit** `Presentatiemodus vastgelegd (beslissing 53)`.
