// Presentatiemodus (beslissing 53): het projectenoverzicht op de monitor van de afdeling. Hier staat wat geen scherm
// nodig heeft: de instellingen en de voorinstellingen, het passend maken op het scherm, en wat er getoond wordt.
// Ontwerp: docs/superpowers/specs/2026-12-04-presentatiemodus-design.md
import type { Licht } from './types'
import { isAfgehandeld, overzichtZin, type Kaartje } from './overzicht'
import { volgendeMijlpaal, type Mijlpaal } from './stoplicht'
import { samenvoegen } from './weergave'
import { DATUMVELDEN } from './fasen'
import { dagenTussen, fmt, naarDatum, naarIso, plusDagen } from './datum'
import { looptijd } from './planning'

/** De fasen op het scherm: de kolommen van Projecten. Leads staan er niet op. */
export type SchermFase = 'haalbaarheid' | 'ontwikkeling' | 'uitvoering' | 'nazorg'
export const SCHERM_FASEN: SchermFase[] = ['haalbaarheid', 'ontwikkeling', 'uitvoering', 'nazorg']

/** Om de hoeveel minuten het scherm ververst. */
export const VERVERS_KEUZES = [15, 30, 60] as const
const WEERGAVEN = ['kolommen', 'vertrekbord'] as const
/** Hoeveel projecten er per fase hooguit op het scherm staan; 0 = alles. */
export const TOP_KEUZES = [5, 10, 15, 20, 0] as const
/** Welke projecten op het scherm staan: alles, wat in de komende zoveel dagen loopt, of in een eigen periode. */
export const PERIODE_KEUZES = ['alles', '30', '90', '182', '365', 'eigen'] as const

/** Wat het scherm toont. Per apparaat bewaard in een cookie. */
export interface Presentatie {
  weergave: typeof WEERGAVEN[number]
  /** Meer per project: plaats, mensen, aantallen en de volgende mijlpaal. */
  details: boolean
  /** Rechts: komende mijlpalen, aandachtspunten en acties te laat. */
  zijbalk: boolean
  donker: boolean
  klok: boolean
  ververs: typeof VERVERS_KEUZES[number]
  /** Per fase de zoveel dringendste; wat daarbuiten valt staat als "en nog 3 meer". 0 = alles. */
  top: typeof TOP_KEUZES[number]
  /** Alleen de projecten die in deze periode lopen (periodeVan en inPeriode). */
  periode: typeof PERIODE_KEUZES[number]
  /** Bij de eigen periode: 'JJJJ-MM-DD', of leeg voor een open begin of einde. */
  van: string
  tot: string
  fasen: Record<SchermFase, boolean>
}

export const PRESENTATIE_STANDAARD: Presentatie = {
  weergave: 'kolommen',
  details: false,
  zijbalk: false,
  donker: false,
  klok: true,
  ververs: 30,
  top: 15,
  periode: 'alles',
  van: '',
  tot: '',
  fasen: { haalbaarheid: true, ontwikkeling: true, uitvoering: true, nazorg: true },
}

export type VoorinstellingId = 'basis' | 'extra' | 'creatief'
type Gezet = Pick<Presentatie, 'weergave' | 'details' | 'zijbalk' | 'donker'>

/** Een voorinstelling zet weergave, details, zijbalk en donker in één keer. Klok, verversen, top, periode en fasen blijven staan. */
export const VOORINSTELLINGEN: { id: VoorinstellingId, naam: string, uitleg: string, zet: Gezet }[] = [
  { id: 'basis', naam: 'Basis', uitleg: 'De vier fasen met de projecten als tegels.', zet: { weergave: 'kolommen', details: false, zijbalk: false, donker: false } },
  { id: 'extra', naam: 'Extra info', uitleg: 'Meer per project, en rechts de mijlpalen, aandachtspunten en acties te laat.', zet: { weergave: 'kolommen', details: true, zijbalk: true, donker: false } },
  { id: 'creatief', naam: 'Creatief', uitleg: 'Een donker vertrekbord, op volgorde van de eerstvolgende mijlpaal.', zet: { weergave: 'vertrekbord', details: true, zijbalk: false, donker: true } },
]

const kopie = <T>(o: T): T => JSON.parse(JSON.stringify(o))

/** Een datum zoals een datumveld hem geeft, en een dag die bestaat (dus niet 31 februari). */
const echteDatum = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && naarIso(naarDatum(s)!) === s

export function leesPresentatie(bewaard: unknown): Presentatie {
  const p = kopie(PRESENTATIE_STANDAARD)
  let bron = bewaard
  if (typeof bron === 'string') {
    try { bron = JSON.parse(bron) } catch { bron = null }
  }
  samenvoegen(p as unknown as Record<string, unknown>, bron)
  if (!WEERGAVEN.includes(p.weergave)) p.weergave = PRESENTATIE_STANDAARD.weergave
  if (!VERVERS_KEUZES.includes(p.ververs)) p.ververs = PRESENTATIE_STANDAARD.ververs
  if (!TOP_KEUZES.includes(p.top)) p.top = PRESENTATIE_STANDAARD.top
  if (!PERIODE_KEUZES.includes(p.periode)) p.periode = PRESENTATIE_STANDAARD.periode
  if (!echteDatum(p.van)) p.van = ''
  if (!echteDatum(p.tot)) p.tot = ''
  // Een scherm zonder fasen is leeg: dan liever alles.
  if (!SCHERM_FASEN.some(f => p.fasen[f])) p.fasen = kopie(PRESENTATIE_STANDAARD.fasen)
  return p
}

/** De voorinstelling die nu aan staat, of 'aangepast' als je ervan afweek. */
export function voorinstellingVan(p: Presentatie): VoorinstellingId | 'aangepast' {
  return VOORINSTELLINGEN.find(v => (Object.keys(v.zet) as (keyof Gezet)[]).every(k => p[k] === v.zet[k]))?.id ?? 'aangepast'
}

export function metVoorinstelling(p: Presentatie, id: VoorinstellingId): Presentatie {
  return { ...kopie(p), ...VOORINSTELLINGEN.find(v => v.id === id)!.zet }
}

// ---------- Passend op het scherm ----------
// Niets scrolt op een scherm aan de muur. De pagina zet één lettergrootte (schaal × 16px) en alle maten staan in em;
// deze functies rekenen uit hoe groot die schaal kan zijn.

/** Maten in pixels bij schaal 1 (lettergrootte 16px). */
export interface KolomMaten {
  tegelBreed: number
  tegelHoog: number
  /** Tussen twee tegels, in beide richtingen. */
  tussen: number
  /** De kop van een fase. */
  kopHoog: number
  /** Tussen twee fasen. */
  faseTussen: number
  min: number
  max: number
}
/** De maten van de opmaak in main.css (blok presentatie): wijzigt de opmaak, dan hier ook. */
export const KOLOM_MATEN: Record<'basis' | 'details', KolomMaten> = {
  basis: { tegelBreed: 250, tegelHoog: 76, tussen: 10, kopHoog: 58, faseTussen: 22, min: 0.55, max: 2.6 },
  details: { tegelBreed: 290, tegelHoog: 120, tussen: 10, kopHoog: 58, faseTussen: 22, min: 0.55, max: 2.6 },
}

/** De hoogte van de regel "en nog 3 meer" onder de tegels van een fase, in pixels bij schaal 1. */
export const MEER_HOOG = 30

export interface KolomIndeling {
  schaal: number
  /** Hoeveel tegels er onder elkaar passen. */
  rijen: number
  /** Per fase: hoeveel kolommen tegels. Een lege fase blijft staan, maar smal (LEGE_FASE van een kolom). */
  kolommen: number[]
}
/** Hoe breed een fase zonder projecten is, in kolommen tegels: genoeg voor de naam en "Geen projecten". */
export const LEGE_FASE = 0.6

/**
 * De grootste schaal waarbij alle tegels op het scherm passen. aantallen: de projecten per fase; breedte en hoogte:
 * de ruimte voor de fasen, in pixels. Een fase met veel projecten krijgt meer kolommen tegels. Past het ook bij de
 * kleinste schaal niet, dan die schaal: liever een scherm dat net niet past dan een letter die niemand leest.
 */
export function pasKolommen(aantallen: number[], breedte: number, hoogte: number, m: KolomMaten): KolomIndeling {
  const bij = (s: number) => {
    const rijen = Math.floor((hoogte - m.kopHoog * s) / ((m.tegelHoog + m.tussen) * s))
    const kolommen = aantallen.map(n => (n ? Math.ceil(n / Math.max(1, rijen)) : LEGE_FASE))
    const nodig = kolommen.reduce((a, b) => a + b, 0) * (m.tegelBreed + m.tussen) * s + Math.max(0, kolommen.length - 1) * m.faseTussen * s
    return { rijen, kolommen, nodig }
  }
  // Van groot naar klein in stappen van 0,02. Hele stappen tellen (i / 50), zodat de schaal precies twee decimalen
  // heeft en de controle met dezelfde waarde rekent als wat terugkomt.
  for (let i = Math.round(m.max * 50); i >= Math.round(m.min * 50); i--) {
    const s = i / 50
    const { rijen, kolommen, nodig } = bij(s)
    if (rijen >= 1 && nodig <= breedte) return { schaal: s, rijen, kolommen }
  }
  const { rijen, kolommen } = bij(m.min)
  return { schaal: m.min, rijen: Math.max(1, rijen), kolommen }
}

export interface BordMaten {
  rijHoog: number
  kopHoog: number
  min: number
  max: number
  /** Tussen twee panelen naast elkaar. */
  paneelTussen: number
  maxPanelen: number
}
/** De maten van de opmaak in main.css (blok presentatie, vertrekbord): wijzigt de opmaak, dan hier ook. */
export const BORD_MATEN: BordMaten = { rijHoog: 52, kopHoog: 40, min: 0.7, max: 2.4, paneelTussen: 20, maxPanelen: 3 }
/** De kleinste breedte van één paneel bij schaal 1 (pixels): de vaste kolommen plus ruimte voor de naam van het project. */
export const BORD_MIN_BREED = { basis: 698, details: 866 }

export interface BordIndeling {
  schaal: number
  /** Hoeveel panelen naast elkaar, zoals de borden op een station. */
  panelen: number
  /** Regels per paneel. */
  perPaneel: number
  perPagina: number
  paginas: number
}

/**
 * Het vertrekbord: de grootste schaal waarbij alle regels passen. Onder elkaar in één paneel, of over twee of drie
 * panelen naast elkaar als de letter daar groter van wordt (minder regels onder elkaar, zolang het in de breedte past).
 * Wordt de letter ook dan kleiner dan de ondergrens, dan de ondergrens, met pagina's.
 * minBreed: de kleinste breedte van één paneel bij schaal 1. Zonder gemeten breedte (0): één paneel.
 */
export function pasBord(aantal: number, breedte: number, hoogte: number, m: BordMaten, minBreed: number): BordIndeling {
  const breedVoor = (n: number) => n * minBreed + (n - 1) * m.paneelTussen
  const hoogstens = breedte > 0 ? m.maxPanelen : 1
  let beste = { schaal: 0, panelen: 1, perPaneel: aantal }
  for (let n = 1; n <= hoogstens; n++) {
    const perPaneel = Math.ceil(aantal / n)
    const schaal = Math.min(m.max, hoogte / (m.kopHoog + perPaneel * m.rijHoog), breedte > 0 ? breedte / breedVoor(n) : Infinity)
    // Alleen meer panelen als de letter er echt groter van wordt.
    if (schaal > beste.schaal + 1e-9) beste = { schaal, panelen: n, perPaneel }
  }
  if (beste.schaal >= m.min) return { ...beste, perPagina: aantal, paginas: 1 }
  // Te veel regels: de kleinste letter, zoveel panelen als er dan in de breedte passen, en de rest op volgende pagina's.
  let panelen = 1
  for (let n = 2; n <= hoogstens; n++) if (breedVoor(n) * m.min <= breedte) panelen = n
  const perPaneel = Math.max(1, Math.floor((hoogte - m.kopHoog * m.min) / (m.rijHoog * m.min)))
  return { schaal: m.min, panelen, perPaneel, perPagina: panelen * perPaneel, paginas: Math.ceil(aantal / (panelen * perPaneel)) }
}

/**
 * Het bord met wat buiten de top valt ("en nog 3 meer"). Past alles op één pagina, dan is dat de laatste regel van het
 * bord. Zijn er pagina's nodig, of zou die ene regel een extra pagina kosten, dan staat het in de kop: anders kwam er
 * een pagina met alleen die regel.
 */
export function bordMetMeer(aantal: number, meer: number, breedte: number, hoogte: number, m: BordMaten, minBreed: number): BordIndeling & { meerAlsRegel: boolean } {
  if (meer > 0) {
    const met = pasBord(aantal + 1, breedte, hoogte, m, minBreed)
    if (met.paginas === 1) return { ...met, meerAlsRegel: true }
  }
  return { ...pasBord(aantal, breedte, hoogte, m, minBreed), meerAlsRegel: false }
}

/**
 * De hoogte van een regel op het bord, in pixels bij schaal 1. Bepaalt de breedte de schaal, dan blijft er hoogte
 * over: de regels worden dan wat hoger (hooguit 30 procent), in alle panelen even hoog.
 */
export function bordRijHoogte(i: BordIndeling, hoogte: number, m: BordMaten): number {
  if (!i.perPaneel) return m.rijHoog
  const past = (hoogte / i.schaal - m.kopHoog) / i.perPaneel
  return Math.round(Math.min(m.rijHoog * 1.3, Math.max(m.rijHoog, past)) * 100) / 100
}

// ---------- Wat er op het scherm staat ----------

/** De periode van het datumfilter. van of tot null: open aan die kant. tekst: voor de zin bovenaan het scherm. */
export interface Periode { van: Date | null, tot: Date | null, tekst: string }

const VOORUIT: Record<'30' | '90' | '182' | '365', string> = {
  30: 'in de komende 30 dagen', 90: 'in de komende 90 dagen', 182: 'in het komende half jaar', 365: 'in het komende jaar',
}

/**
 * De periode uit de instellingen, of null als alles op het scherm staat. Vooruit vanaf vandaag schuift elke dag mee
 * (het scherm staat weken aan); de eigen periode staat vast, mag aan één kant open zijn, en zonder datums is er geen.
 */
export function periodeVan(p: Presentatie, nu: Date): Periode | null {
  if (p.periode === 'alles') return null
  if (p.periode !== 'eigen') return { van: nu, tot: plusDagen(nu, Number(p.periode)), tekst: VOORUIT[p.periode] }
  let van = naarDatum(p.van)
  let tot = naarDatum(p.tot)
  if (!van && !tot) return null
  if (van && tot && van > tot) [van, tot] = [tot, van]
  const tekst = van && tot ? `van ${fmt(van)} tot en met ${fmt(tot)}` : van ? `vanaf ${fmt(van)}` : `tot en met ${fmt(tot)}`
  return { van, tot, tekst }
}

/**
 * De projecten die in de periode lopen: hun looptijd (van de eerste datum tot de oplevering, lib/planning.ts) raakt de
 * periode; de randen tellen mee. Wat nog niet is opgeleverd, loopt door. Zo valt weg wat al is opgeleverd vóór de
 * periode, en wat pas na de periode begint.
 */
export function inPeriode(kaartjes: Kaartje[], periode: Periode | null, nu: Date): Kaartje[] {
  if (!periode) return kaartjes
  const van = periode.van?.getTime() ?? -Infinity
  const tot = periode.tot?.getTime() ?? Infinity
  return kaartjes.filter((k) => {
    const l = looptijd(k.p, nu)
    return !!l && l.van.getTime() <= tot && (l.tot?.getTime() ?? Infinity) >= van
  })
}

/** De zin bovenaan: zonder periode die van het overzicht; met een periode ook hoeveel van de projecten erin lopen. */
export function schermZin(getoond: Kaartje[], totaal: number, periode: Periode | null): string {
  if (!periode) return overzichtZin(getoond)
  const laat = getoond.filter(k => k.t.telaat).length
  return `${getoond.length} van ${totaal} projecten ${getoond.length === 1 ? 'loopt' : 'lopen'} ${periode.tekst}. ${laat ? `${laat} ${laat === 1 ? 'heeft' : 'hebben'} taken die te laat zijn.` : 'Niets te laat.'}`
}

/** De projecten van de fasen die aan staan, zonder afgehandelde nazorg. De volgorde (het dringendste eerst) blijft. */
export function schermKaartjes(kaartjes: Kaartje[], p: Presentatie): Kaartje[] {
  return kaartjes.filter(k => p.fasen[k.p.fase as SchermFase] && !isAfgehandeld(k.p))
}

/**
 * Per fase de eerste zoveel projecten (ze staan al op urgentie: het dringendste eerst) en hoeveel er per fase buiten
 * vallen: die staan op het scherm als "en nog 3 meer". top 0 = alles. De volgorde over de fasen heen blijft.
 */
export function topPerFase(kaartjes: Kaartje[], top: number): { getoond: Kaartje[], meer: Partial<Record<SchermFase, number>> } {
  if (!top) return { getoond: kaartjes, meer: {} }
  const gezien: Partial<Record<string, number>> = {}
  const meer: Partial<Record<SchermFase, number>> = {}
  const getoond = kaartjes.filter((k) => {
    const n = (gezien[k.p.fase] = (gezien[k.p.fase] ?? 0) + 1)
    if (n > top) meer[k.p.fase as SchermFase] = n - top
    return n <= top
  })
  return { getoond, meer }
}

/** De stand van een project in woorden: een kleur staat er nooit alleen. */
export function standTekst(t: Record<Licht, number>): { licht: Licht, tekst: string } {
  if (t.telaat) return { licht: 'telaat', tekst: `${t.telaat} te laat` }
  if (t.letop) return { licht: 'letop', tekst: `${t.letop} let op` }
  return { licht: 'klaar', tekst: 'Op schema' }
}

export interface BordRij { k: Kaartje, mijlpaal: Mijlpaal | null, stand: { licht: Licht, tekst: string } }

/** Het vertrekbord: op datum van de mijlpaal van de fase (wat voorbij is bovenaan); zonder datum onderaan, op naam. */
export function bordRijen(kaartjes: Kaartje[], nu: Date): BordRij[] {
  return kaartjes
    .map(k => ({ k, mijlpaal: volgendeMijlpaal(k.p, nu), stand: standTekst(k.t) }))
    .sort((a, b) => Number(!a.mijlpaal) - Number(!b.mijlpaal)
      || (a.mijlpaal?.datum.getTime() ?? 0) - (b.mijlpaal?.datum.getTime() ?? 0)
      || a.k.p.naam.localeCompare(b.k.p.naam, 'nl'))
}

export interface SchermMijlpaal { naam: string, project: string, datum: Date, dagen: number }

/**
 * Alle harde datums van deze projecten van vandaag tot en met zoveel dagen vooruit, de eerste bovenaan. Niet alleen de
 * mijlpaal van de fase: een oplevering over tien dagen hoort erbij, ook al is de mijlpaal van uitvoering start afbouw.
 * Dezelfde lijst als "Komende mijlpalen" in de Maand meeting (lib/maandmeeting.ts).
 */
export function komendeMijlpalen(kaartjes: Kaartje[], nu: Date, vooruit = 35): SchermMijlpaal[] {
  const uit: SchermMijlpaal[] = []
  for (const k of kaartjes) {
    for (const d of DATUMVELDEN) {
      const datum = naarDatum(k.p[d.veld])
      if (!datum) continue
      const dagen = dagenTussen(nu, datum)
      if (dagen >= 0 && dagen <= vooruit) uit.push({ naam: d.naam, project: k.p.naam, datum, dagen })
    }
  }
  return uit.sort((a, b) => a.datum.getTime() - b.datum.getTime() || a.project.localeCompare(b.project, 'nl') || a.naam.localeCompare(b.naam, 'nl'))
}

// ---------- Tijden ----------

/** Milliseconden tot de eerstvolgende keer dat het zo laat is (04:00): dan laadt het scherm zichzelf opnieuw. */
export function msTotHerladen(nu: Date, uur = 4): number {
  const straks = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate(), uur)
  if (straks.getTime() <= nu.getTime()) straks.setDate(straks.getDate() + 1)
  return straks.getTime() - nu.getTime()
}

/** Wanneer de volgende verversing is (ms): na het ingestelde aantal minuten, of na een minuut als het ophalen mislukte. */
export const volgendePoging = (gelukt: boolean, ververs: number): number => (gelukt ? ververs * 60_000 : 60_000)
