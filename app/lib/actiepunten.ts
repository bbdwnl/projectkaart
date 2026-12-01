import type { Actie, Project } from './types'
import { naarDatum } from './datum'

// Actiepunten: de acties uit het overleg van alle projecten in één lijst, op Projecten naast de Aandachtspunten
// (beslissing 52). Per project genummerd zoals op de kaart (in volgorde van aanmaken).

export type ActieStand = 'telaat' | 'open' | 'gereed'
export type ActieFilter = 'open' | 'gereed' | 'alles'

export interface Actiepunt {
  a: Actie
  /** Het nummer op de kaart van het project. */
  nr: number
  p: Pick<Project, 'id' | 'naam' | 'slug'>
  stand: ActieStand
}

/** Per project: 1, 2, 3 … in volgorde van aanmaken, zoals onder Acties op de kaart. */
export function actieNummers(acties: Actie[]): Map<string, number> {
  const per = new Map<string, Actie[]>()
  for (const a of acties) per.set(a.project_id, [...(per.get(a.project_id) ?? []), a])
  const nummers = new Map<string, number>()
  for (const lijst of per.values()) {
    ;[...lijst].sort((x, y) => x.aangemaakt_op.localeCompare(y.aangemaakt_op)).forEach((a, i) => nummers.set(a.id, i + 1))
  }
  return nummers
}

export function actieStand(a: Pick<Actie, 'gereed' | 'deadline'>, nu: Date): ActieStand {
  if (a.gereed) return 'gereed'
  return a.deadline && naarDatum(a.deadline)! < nu ? 'telaat' : 'open'
}

const VOLGORDE: Record<ActieStand, number> = { telaat: 0, open: 1, gereed: 2 }

/**
 * De acties van alle projecten, het dringendste bovenaan: te laat (oudste deadline eerst), dan open met een deadline
 * (eerstvolgende eerst), dan open zonder deadline, dan gereed (laatst gereed eerst). Een actie zonder tekst (net
 * toegevoegd, nog niet ingevuld) en een actie van een project dat er niet meer is, staan er niet in.
 */
export function actiepunten(acties: Actie[], projecten: Pick<Project, 'id' | 'naam' | 'slug'>[], nu: Date): Actiepunt[] {
  const nummers = actieNummers(acties)
  const project = new Map(projecten.map(p => [p.id, p]))
  return acties
    .filter(a => a.tekst.trim() && project.has(a.project_id))
    .map(a => ({ a, nr: nummers.get(a.id) ?? 0, p: project.get(a.project_id)!, stand: actieStand(a, nu) }))
    .sort((x, y) => VOLGORDE[x.stand] - VOLGORDE[y.stand]
      || (x.stand === 'gereed'
        ? (y.a.gereed_op ?? '').localeCompare(x.a.gereed_op ?? '')
        : Number(!x.a.deadline) - Number(!y.a.deadline) || (x.a.deadline ?? '').localeCompare(y.a.deadline ?? ''))
      || x.p.naam.localeCompare(y.p.naam, 'nl') || x.nr - y.nr)
}

/** houder: een naam, 'alle', of 'geen' (nog zonder actiehouder). Open telt te laat mee. */
export function pastActie(x: Actiepunt, filter: ActieFilter, houder: string): boolean {
  if (houder !== 'alle' && (x.a.actiehouder ?? 'geen') !== houder) return false
  return filter === 'alles' || (filter === 'gereed') === (x.stand === 'gereed')
}

/** De actiehouders die voorkomen, op naam. */
export function houdersVan(punten: Actiepunt[]): string[] {
  return [...new Set(punten.map(x => x.a.actiehouder).filter((n): n is string => !!n))].sort((a, b) => a.localeCompare(b, 'nl'))
}
