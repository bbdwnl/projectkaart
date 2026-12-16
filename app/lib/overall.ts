import type { Fase, Project, Rol } from './types'
import { dagenTussen, naarDatum, plusDagen, plusMaand } from './datum'
import { voornaam } from './overzicht'
import { asTussen, OPEN_DAGEN, type Tijdas } from './planning'
import { kansGroep, type KansGroep } from './leads'

// Overall Planning (beslissing 64): de afbouw van alle projecten op één tijdlijn, naar het voorbeeld van de lijst
// "Overall planning projecten afbouw" van de opdrachtgever. Per fase een groep, met KTP, MTP en LTP bovenaan.

/** De groepen van boven naar beneden, met de afkorting van het voorbeeld. De kleur is de fasekleur van Instellingen. */
export const OVERALL_FASEN: { fase: Fase, kort: string }[] = [
  { fase: 'uitvoering', kort: 'UV' },
  { fase: 'ontwikkeling', kort: 'ONT' },
  { fase: 'haalbaarheid', kort: 'HB' },
]

/**
 * Zwart of wit, wat het best leest op een achtergrond (hex). Het MT kiest de fasekleur zelf, dus de tekst in de balk
 * moet meegaan. Gerekend met het contrast van WCAG.
 */
export function inktOp(kleur: string): '#111111' | '#ffffff' {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const k = parseInt(kleur.slice(i, i + 2), 16) / 255
    return k <= 0.04045 ? k / 12.92 : ((k + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const licht = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return 1.05 / (licht + 0.05) > (licht + 0.05) / 0.0555 ? '#ffffff' : '#111111'
}

/**
 * De rand om de balk laat de slagingskans zien (beslissing 66). Eigen kleuren en niet die van het stoplicht: het oker
 * daarvan is ook de kleur van ontwikkeling. Het percentage staat altijd bij de naam, dus de kleur is nooit het enige.
 */
export const KANSRANDEN: { id: KansGroep, naam: string, kleur: string }[] = [
  { id: 'hoog', naam: '75%', kleur: '#2e7d32' },
  { id: 'midden', naam: '50%', kleur: '#f57c00' },
  { id: 'laag', naam: '0–25%', kleur: '#d32f2f' },
  { id: 'onbekend', naam: 'onbekend', kleur: '#8a8a8a' },
]

/** In uitvoering gaat een project door; de slagingskans doet er alleen in de fasen ervoor toe. */
export const kansTelt = (p: Project) => p.fase !== 'uitvoering'

/** De rand bij de slagingskans; null als het project zeker doorgaat (100%, of in uitvoering). */
export function kansRand(p: Project) {
  if (!kansTelt(p) || p.slagingskans === 100) return null
  return KANSRANDEN.find(r => r.id === kansGroep(p.slagingskans))!
}

/** Hoe zwaar een project meetelt in het gewogen aantal. Een onbekende kans telt vol mee: liever te druk geschat dan te rustig. */
export const gewichtVan = (p: Project) => kansTelt(p) ? (p.slagingskans ?? 100) / 100 : 1

/** Korte, middellange en lange termijn: tot hoeveel maanden vanaf vandaag. */
const TERMIJNEN = [
  { kort: 'KTP', naam: 'Korte termijn', maanden: 3 },
  { kort: 'MTP', naam: 'Middellange termijn', maanden: 9 },
  { kort: 'LTP', naam: 'Lange termijn', maanden: null },
] as const

export interface OverallRegel {
  p: Project
  /** Wie de afbouw doet of het project heeft, met de rol. */
  wie: { naam: string, rol: Rol } | null
  /** open: er is nog geen (bruikbare) opleverdatum; de balk loopt vervagend door. */
  afbouw: { van: Date, tot: Date, open: boolean }
  casco: { van: Date, tot: Date } | null
  /** De doorlooptijd van de afbouw in weken; null zonder opleverdatum. */
  weken: number | null
  /** Zoals in het voorbeeld: '24 aug 26 – 11 jan 27'. */
  periode: string
}

export const MAANDEN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
/** Een datum kort, om er veel onder elkaar te lezen: '24 aug 26'. */
export const fmtKort = (d: Date) => `${d.getDate()} ${MAANDEN[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`

/** In uitvoering en ontwikkeling de projectmanager (is die er in ontwikkeling nog niet, de projectontwikkelaar), in haalbaarheid de accountmanager. */
const ROLLEN_BIJ: Partial<Record<Fase, Rol[]>> = { uitvoering: ['pm'], ontwikkeling: ['pm', 'po'], haalbaarheid: ['am'] }
function wieVan(p: Project): OverallRegel['wie'] {
  for (const rol of ROLLEN_BIJ[p.fase] ?? []) {
    const naam = voornaam(p[rol])
    if (naam) return { naam, rol }
  }
  return null
}

/** Per project met een start afbouw een regel. Zonder start afbouw is er geen balk te tekenen. */
export function overallRegels(projecten: Project[]): OverallRegel[] {
  return projecten.flatMap((p) => {
    const van = naarDatum(p.datum_afbouw)
    if (!van) return []
    const oplevering = naarDatum(p.datum_oplevering)
    const open = !oplevering || oplevering <= van
    const casco = naarDatum(p.datum_casco)
    return [{
      p,
      wie: wieVan(p),
      afbouw: { van, tot: open ? plusDagen(van, OPEN_DAGEN) : oplevering, open },
      casco: casco && casco < van ? { van: casco, tot: van } : null,
      weken: open ? null : Math.round(dagenTussen(van, oplevering) / 7),
      periode: oplevering ? `${fmtKort(van)} – ${fmtKort(oplevering)}` : `vanaf ${fmtKort(van)}`,
    }]
  })
}

/** Per fase de regels op start afbouw; een fase zonder regels staat er niet. zonder: de projecten zonder start afbouw. */
export function overallGroepen(projecten: Project[]) {
  const opNaam = (a: Project, b: Project) => a.naam.localeCompare(b.naam, 'nl')
  const per = OVERALL_FASEN.map(f => ({ ...f, projecten: projecten.filter(p => p.fase === f.fase) }))
  return {
    groepen: per.map(({ projecten: ps, ...f }) => ({
      ...f, regels: overallRegels(ps).sort((a, b) => a.afbouw.van.getTime() - b.afbouw.van.getTime() || opNaam(a.p, b.p)),
    })).filter(g => g.regels.length),
    zonder: per.flatMap(f => f.projecten.filter(p => !naarDatum(p.datum_afbouw)).sort(opNaam)),
  }
}

/**
 * De tijdas: van de maand waarin de eerste afbouw start (een casco dat eerder begon, loopt links het beeld uit) tot en
 * met de laatste oplevering. Minstens anderhalf jaar vooruit, zodat LTP altijd in beeld is; hoogstens een jaar terug en
 * zes jaar vooruit, zodat één tikfout in een datum niet alle balken onleesbaar smal maakt.
 */
export function overallAs(regels: OverallRegel[], nu: Date): Tijdas {
  const maand = (d: Date, n = 0) => new Date(d.getFullYear(), d.getMonth() + n, 1)
  const tijden = (kies: (r: OverallRegel) => Date) => regels.map(r => kies(r).getTime())
  const eerste = new Date(Math.min(...tijden(r => r.afbouw.van), maand(nu, -1).getTime()))
  const laatste = new Date(Math.max(...tijden(r => r.afbouw.tot), maand(nu, 17).getTime()))
  const van = new Date(Math.max(maand(eerste).getTime(), maand(nu, -12).getTime()))
  const tot = new Date(Math.min(maand(laatste, 1).getTime(), maand(nu, 72).getTime()))
  return asTussen(van, tot)
}

/** De drie termijnen op de tijdas: KTP vanaf vandaag, dan MTP, en LTP tot het einde. */
export function termijnen(as: Tijdas, nu: Date) {
  let van = nu
  return TERMIJNEN.map((t) => {
    const tot = t.maanden === null ? as.tot : plusMaand(nu, t.maanden)
    const r = { kort: t.kort, naam: t.naam, van, tot }
    van = tot
    return r
  })
}

/** Het grootste aantal afbouwen tegelijk, en de eerste dag waarop het er zoveel zijn. Met gewicht telt een regel naar rato mee. */
export function meesteTegelijk(regels: OverallRegel[], gewicht: (r: OverallRegel) => number = () => 1): { aantal: number, vanaf: Date } | null {
  let meeste: { aantal: number, vanaf: Date } | null = null
  // Het aantal loopt alleen op als er een afbouw start, dus die dagen nakijken is genoeg.
  for (const vanaf of regels.map(r => r.afbouw.van).sort((a, b) => a.getTime() - b.getTime())) {
    const aantal = regels.filter(r => r.afbouw.van <= vanaf && r.afbouw.tot > vanaf).reduce((som, r) => som + gewicht(r), 0)
    if (!meeste || aantal > meeste.aantal) meeste = { aantal, vanaf }
  }
  return meeste
}
