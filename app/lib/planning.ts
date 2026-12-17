import type { Fase, Project } from './types'
import { DATUMVELDEN } from './fasen'
import { naarDatum, plusDagen } from './datum'
import { namenBij, verantwoordelijken, voornaam } from './overzicht'

// Het planningsoverzicht van Projecten: per project een balk in de tijd, per verantwoordelijke onder elkaar, en
// bovenaan per maand hoeveel projecten er lopen. Elke balk volgt de harde datums van het project, in haalbaarheid net
// zo als in ontwikkeling, uitvoering en nazorg (de aparte prognose van haalbaarheid is vervallen, beslissing 55).

/** De fasen in het overzicht. Een lead staat er niet in. */
export const PLANFASEN: Fase[] = ['haalbaarheid', 'ontwikkeling', 'uitvoering', 'nazorg']

/** Drie stappen in de tijd: voorbereiding en casco, inkoop gereed tot start afbouw, afbouw tot oplevering. */
export type Stap = 0 | 1 | 2

/** open: de afbouw heeft nog geen opleverdatum; de balk loopt vervagend door. */
export interface Segment { van: Date, tot: Date, stap: Stap, naam: string, open?: boolean }
export interface PlanRegel {
  p: Project
  /** Voornaam van wie in deze fase verantwoordelijk is (of van de buddy), of 'geen'. */
  wie: string
  /** De regel van de buddy: licht in beeld, telt niet mee. */
  buddy?: boolean
  segmenten: Segment[]
}

/** Hoe lang de balk van een afbouw zonder opleverdatum vervagend doorloopt. */
export const OPEN_DAGEN = 120

const STAP_VANAF: Record<string, Stap> = {
  datum_casco: 0, datum_voorbereiding: 0, datum_inkoop: 1, datum_afbouw: 2,
}

/** Van elke datum naar de volgende: zo overlappen de stukken nooit, net als op de tijdlijn van de kaart. */
function tussen(punten: { veld: string, naam: string, datum: Date }[]): Segment[] {
  const s = [...punten].sort((a, b) => a.datum.getTime() - b.datum.getTime())
  return s.slice(0, -1).flatMap((a, i) => {
    const b = s[i + 1]!
    if (b.datum <= a.datum) return []
    return [{ van: a.datum, tot: b.datum, stap: STAP_VANAF[a.veld] ?? 0, naam: `${a.naam} → ${b.naam.toLowerCase()}` }]
  })
}

function punten(p: Project, velden: { veld: string, naam: string }[]) {
  return velden.flatMap(v => {
    const datum = naarDatum(p[v.veld as keyof Project] as string | null)
    return datum ? [{ veld: v.veld, naam: v.naam, datum }] : []
  })
}

/** Is de afbouw de laatste datum (geen oplevering erna), dan loopt de balk vervagend door. */
function metOpenAfbouw(s: Segment[], pts: { veld: string, datum: Date }[]): Segment[] {
  const laatste = [...pts].sort((a, b) => b.datum.getTime() - a.datum.getTime())[0]
  if (!laatste || !laatste.veld.endsWith('afbouw')) return s
  return [...s, { van: laatste.datum, tot: plusDagen(laatste.datum, OPEN_DAGEN), stap: 2, naam: 'Start afbouw → nog geen opleverdatum', open: true }]
}

/** De balk van een project: de harde datums, van datum naar datum. */
export function segmentenVan(p: Project): Segment[] {
  const pts = punten(p, DATUMVELDEN)
  return metOpenAfbouw(tussen(pts), pts)
}

/** Per project een regel voor elke verantwoordelijke (in ontwikkeling twee), en een voor de buddy als die een ander is. */
export function planRegels(projecten: Project[]): PlanRegel[] {
  return projecten.flatMap((p) => {
    if (!PLANFASEN.includes(p.fase)) return []
    const segmenten = segmentenVan(p)
    const namen = namenBij(verantwoordelijken(p))
    const regels: PlanRegel[] = namen.map(wie => ({ p, wie, segmenten }))
    const buddy = voornaam(p.buddy)
    return buddy && !namen.includes(buddy) ? [...regels, { p, wie: buddy, buddy: true, segmenten }] : regels
  })
}

/** Hoeveel projecten dit zijn: een project met twee verantwoordelijken telt één keer, een buddy telt niet mee. */
export const aantalProjecten = (regels: PlanRegel[]) => new Set(regels.filter(r => !r.buddy).map(r => r.p.id)).size

/**
 * Van wanneer tot wanneer een project loopt: van zijn eerste datum tot de oplevering. tot null: nog geen opleverdatum,
 * dus het project loopt door (ook als alle bekende datums al voorbij zijn: het is nog niet opgeleverd). Zonder datums
 * loopt het vanaf vandaag: het project is er, alleen de planning niet. In haalbaarheid loopt het project altijd vanaf
 * vandaag (er wordt nu aan gewerkt, ook als de eerste datum nog ver weg ligt); een opleverdatum die al voorbij is,
 * telt daar niet. Een lead heeft geen looptijd (null). Het datumfilter van de presentatie gebruikt dit: een project
 * staat erop als zijn looptijd de periode raakt.
 */
export function looptijd(p: Project, nu: Date): { van: Date, tot: Date | null } | null {
  if (!PLANFASEN.includes(p.fase)) return null
  if (p.fase === 'haalbaarheid') {
    const oplevering = naarDatum(p.datum_oplevering)
    return { van: nu, tot: oplevering && oplevering >= nu ? oplevering : null }
  }
  const eerste = punten(p, DATUMVELDEN).reduce<Date | null>((m, x) => (!m || x.datum < m ? x.datum : m), null)
  return { van: eerste ?? nu, tot: naarDatum(p.datum_oplevering) }
}

export const begin = (r: PlanRegel) => r.segmenten.reduce((m, s) => Math.min(m, s.van.getTime()), Infinity)
export const eind = (r: PlanRegel) => r.segmenten.reduce((m, s) => Math.max(m, s.tot.getTime()), -Infinity)

const maand = (j: number, m: number) => new Date(j, m, 1)

/** Een tijdas van de ene maand tot de andere: de maanden, en pos geeft de plek van een datum in procenten. */
export function asTussen(van: Date, tot: Date) {
  const maanden: Date[] = []
  for (let d = van; d < tot; d = maand(d.getFullYear(), d.getMonth() + 1)) maanden.push(d)
  const pos = (d: Date) => Math.max(0, Math.min(100, (d.getTime() - van.getTime()) / (tot.getTime() - van.getTime()) * 100))
  return { van, tot, maanden, pos }
}
export type Tijdas = ReturnType<typeof asTussen>

/** De tijdas: vanaf de vorige maand tot de laatste einddatum, minstens anderhalf jaar en hoogstens drie jaar. */
export function tijdas(regels: PlanRegel[], nu: Date): Tijdas {
  const van = maand(nu.getFullYear(), nu.getMonth() - 1)
  const laatste = Math.max(...regels.map(eind), maand(nu.getFullYear(), nu.getMonth() + 17).getTime())
  const l = new Date(laatste)
  const tot = new Date(Math.min(maand(l.getFullYear(), l.getMonth() + 1).getTime(), maand(van.getFullYear(), van.getMonth() + 36).getTime()))
  return asTussen(van, tot)
}

/** Per maand hoeveel projecten er lopen: een project telt mee als een stuk van zijn balk in die maand valt. */
export function bezetting(regels: PlanRegel[], maanden: Date[]): { maand: Date, lopend: number }[] {
  return maanden.map((m) => {
    const volgend = maand(m.getFullYear(), m.getMonth() + 1)
    return { maand: m, lopend: aantalProjecten(regels.filter(r => r.segmenten.some(s => s.van < volgend && s.tot > m))) }
  })
}
