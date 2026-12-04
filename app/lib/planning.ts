import type { Fase, Project, Rol } from './types'
import { DATUMVELDEN, faseInfo, PROGNOSEVELDEN } from './fasen'
import { naarDatum, plusDagen } from './datum'
import { voornaam } from './overzicht'

// Het planningsoverzicht van Projecten en Haalbaarheid: per project een balk in de tijd, per verantwoordelijke onder
// elkaar, en bovenaan per maand hoeveel projecten er lopen. Twee lagen: lopend (de harde datums van projecten in
// ontwikkeling, uitvoering en nazorg) en prognose (de verwachting van projecten in haalbaarheid). Samen laten ze zien
// waar nieuw werk samenvalt met wat er al loopt.

export type Laag = 'lopend' | 'prognose'
/** De fasen per laag. */
export const LAAG_FASEN: Record<Laag, Fase[]> = { lopend: ['ontwikkeling', 'uitvoering', 'nazorg'], prognose: ['haalbaarheid'] }

/** Drie stappen in de tijd, in de kleur van de laag van licht naar donker. */
export type Stap = 0 | 1 | 2
export const STAPPEN: Record<Laag, [string, string, string]> = {
  lopend: ['Voorbereiding en casco', 'Inkoop gereed → start afbouw', 'Afbouw → oplevering'],
  prognose: ['Haalbaarheid', 'Casco', 'Afbouw → oplevering'],
}

/** open: de afbouw heeft nog geen opleverdatum; de balk loopt vervagend door. */
export interface Segment { van: Date, tot: Date, stap: Stap, naam: string, open?: boolean }
export interface PlanRegel {
  p: Project
  laag: Laag
  rol: Rol
  /** Voornaam van wie in deze fase verantwoordelijk is (of van de buddy), of null. */
  wie: string | null
  /** De regel van de buddy: licht in beeld, telt niet mee. */
  buddy?: boolean
  segmenten: Segment[]
}

/** Hoe lang de balk van een afbouw zonder opleverdatum vervagend doorloopt. */
const OPEN_DAGEN = 120

const STAP_VANAF: Record<string, Stap> = {
  datum_casco: 0, datum_voorbereiding: 0, datum_inkoop: 1, datum_afbouw: 2,
  prognose_casco: 1, prognose_afbouw: 2,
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

/** Lopend: de harde datums. Prognose: haalbaarheid tot de eerste prognosedatum, daarna casco en afbouw. */
export function segmentenVan(p: Project, laag: Laag, nu: Date): Segment[] {
  if (laag === 'lopend') {
    const pts = punten(p, DATUMVELDEN)
    return metOpenAfbouw(tussen(pts), pts)
  }
  const prognose = punten(p, PROGNOSEVELDEN)
  const eerste = prognose.reduce<(typeof prognose)[number] | null>((m, x) => (!m || x.datum < m.datum ? x : m), null)
  const nog = eerste && eerste.datum > nu ? [{ van: nu, tot: eerste.datum, stap: 0 as Stap, naam: `Haalbaarheid → ${eerste.naam.toLowerCase()}` }] : []
  return metOpenAfbouw([...nog, ...tussen(prognose)], prognose)
}

export function planRegels(projecten: Project[], nu: Date): PlanRegel[] {
  return projecten.flatMap((p) => {
    const laag = (Object.keys(LAAG_FASEN) as Laag[]).find(l => LAAG_FASEN[l].includes(p.fase))
    if (!laag) return []
    const rol = faseInfo(p.fase).rol
    const r: PlanRegel = { p, laag, rol, wie: voornaam(p[rol]), segmenten: segmentenVan(p, laag, nu) }
    const buddy = voornaam(p.buddy)
    return buddy && buddy !== r.wie ? [r, { ...r, wie: buddy, buddy: true }] : [r]
  })
}

/**
 * Van wanneer tot wanneer een project loopt: van zijn eerste datum tot de oplevering. tot null: nog geen opleverdatum,
 * dus het project loopt door (ook als alle bekende datums al voorbij zijn: het is nog niet opgeleverd). Zonder datums
 * loopt het vanaf vandaag: het project is er, alleen de planning niet. In haalbaarheid telt de verwachting (prognose)
 * en loopt het project vanaf vandaag; een verwachte oplevering die al voorbij is, telt niet. Een lead heeft geen
 * looptijd (null). Het datumfilter van de presentatie gebruikt dit: een project staat erop als zijn looptijd de
 * periode raakt.
 */
export function looptijd(p: Project, nu: Date): { van: Date, tot: Date | null } | null {
  const laag = (Object.keys(LAAG_FASEN) as Laag[]).find(l => LAAG_FASEN[l].includes(p.fase))
  if (!laag) return null
  if (laag === 'prognose') {
    const oplevering = naarDatum(p.prognose_oplevering)
    return { van: nu, tot: oplevering && oplevering >= nu ? oplevering : null }
  }
  const eerste = punten(p, DATUMVELDEN).reduce<Date | null>((m, x) => (!m || x.datum < m ? x.datum : m), null)
  return { van: eerste ?? nu, tot: naarDatum(p.datum_oplevering) }
}

export const begin = (r: PlanRegel) => r.segmenten.reduce((m, s) => Math.min(m, s.van.getTime()), Infinity)
export const eind = (r: PlanRegel) => r.segmenten.reduce((m, s) => Math.max(m, s.tot.getTime()), -Infinity)

const maand = (j: number, m: number) => new Date(j, m, 1)

/**
 * De tijdas: vanaf de vorige maand tot de laatste einddatum, minstens anderhalf jaar en hoogstens drie jaar.
 * pos geeft de plek van een datum in procenten.
 */
export function tijdas(regels: PlanRegel[], nu: Date) {
  const van = maand(nu.getFullYear(), nu.getMonth() - 1)
  const laatste = Math.max(...regels.map(eind), maand(nu.getFullYear(), nu.getMonth() + 17).getTime())
  const l = new Date(laatste)
  const tot = new Date(Math.min(maand(l.getFullYear(), l.getMonth() + 1).getTime(), maand(van.getFullYear(), van.getMonth() + 36).getTime()))
  const maanden: Date[] = []
  for (let d = van; d < tot; d = maand(d.getFullYear(), d.getMonth() + 1)) maanden.push(d)
  const pos = (d: Date) => Math.max(0, Math.min(100, (d.getTime() - van.getTime()) / (tot.getTime() - van.getTime()) * 100))
  return { van, tot, maanden, pos }
}

/**
 * Per maand hoeveel projecten er lopen, per laag: een project telt mee als een stuk van zijn balk in die maand valt.
 * Een prognose telt pas vanaf de start van de bouw (casco), niet in de haalbaarheid ervoor: zo zie je waar nieuwe bouw
 * samenvalt met wat er al loopt.
 */
export function bezetting(regels: PlanRegel[], maanden: Date[]): { maand: Date, lopend: number, prognose: number }[] {
  return maanden.map((m) => {
    const volgend = maand(m.getFullYear(), m.getMonth() + 1)
    const loopt = regels.filter(r => !r.buddy && r.segmenten.some(s => s.van < volgend && s.tot > m && (r.laag === 'lopend' || s.stap > 0)))
    return { maand: m, lopend: loopt.filter(r => r.laag === 'lopend').length, prognose: loopt.filter(r => r.laag === 'prognose').length }
  })
}
