import type { PlanFoto, PlanLogRegel } from './types'
import { begin, beginTekst, duur, einde, periode } from './inplannen'

// De geschiedenis van Planning (beslissing 65). De database schrijft per blok op hoe het was en werd; hier wordt dat één
// regel per handeling: wat iemand deed met het blok dat hij aanraakte (hoofd), en daaronder wat er meeschoof.

export type Daad = 'gepland' | 'teruggezet' | 'weggehaald' | 'verplaatst' | 'langer' | 'korter' | 'geknipt' | 'samengevoegd' | 'gewijzigd'
/** "Hugo haalde Mijdrecht weg": wat voor en na de naam van het project komt. */
export const DAADTEKST: Record<Daad, [string, string]> = {
  gepland: ['plande', 'in'],
  teruggezet: ['zette', 'terug'],
  weggehaald: ['haalde', 'weg'],
  verplaatst: ['verplaatste', ''],
  langer: ['maakte', 'langer'],
  korter: ['maakte', 'korter'],
  geknipt: ['knipte', 'in tweeën'],
  samengevoegd: ['voegde', 'weer samen'],
  gewijzigd: ['wijzigde', ''],
}

export interface Handeling {
  id: number
  op: string
  door: string
  daad: Daad
  /** Het project en wat er gedaan wordt, of Afwezig. */
  wat: string
  /** Wie en wanneer; bij een wijziging van → naar. */
  waar: string
  /** Wat er meeschoof, per blok een zin. */
  mee: string[]
  /** Alle namen erin, in kleine letters, om op te zoeken. */
  zoek: string
}

const watVan = (f: PlanFoto) => (f.project_id
  ? `${f.project ?? 'Onbekend project'}${f.notitie ? `, ${f.notitie}` : ''}`
  : `Afwezig${f.notitie ? ` (${f.notitie})` : ''}`)
const opTijd = (fs: PlanFoto[]) => [...fs].sort((a, b) => begin(a) - begin(b))
const samen = (fs: PlanFoto[]) => fs.reduce((s, f) => s + f.uren, 0)

/** Wie en wanneer, voor werk in een of meer stukken. */
function plekTekst(fs: PlanFoto[]): string {
  const l = opTijd(fs)
  return [l[0]!.persoon, periode(begin(l[0]!), Math.max(...l.map(einde))), `${duur(samen(l))}${l.length > 1 ? ` in ${l.length} stukken` : ''}`].join(' · ')
}

/** Wat er aan bestaand werk veranderde. */
function verschil(oud: PlanFoto[], nieuw: PlanFoto[]): { daad: Daad, waar: string } {
  const [a, b] = [opTijd(oud)[0]!, opTijd(nieuw)[0]!]
  const [ua, ub] = [samen(oud), samen(nieuw)]
  const wie = a.persoon !== b.persoon
  const start = begin(a) !== begin(b)
  const daad: Daad = wie || start ? 'verplaatst'
    : ua !== ub ? (ub > ua ? 'langer' : 'korter')
      : nieuw.length !== oud.length ? (nieuw.length > oud.length ? 'geknipt' : 'samengevoegd') : 'gewijzigd'
  const delen = [
    wie ? `${a.persoon} → ${b.persoon}` : a.persoon,
    start ? `${beginTekst(begin(a))} → ${beginTekst(begin(b))}` : daad === 'geknipt' ? `op ${beginTekst(begin(opTijd(nieuw)[1]!))}` : beginTekst(begin(a)),
    ...(ua !== ub ? [`${duur(ua)} → ${duur(ub)}`] : []),
    ...(watVan(a) !== watVan(b) ? [`${watVan(a)} → ${watVan(b)}`] : []),
  ]
  return { daad, waar: delen.join(' · ') }
}

function meeTekst(r: PlanLogRegel): string {
  if (r.oud && r.nieuw) return `${watVan(r.nieuw)}: ${verschil([r.oud], [r.nieuw]).waar}`
  return r.nieuw ? `${watVan(r.nieuw)}: nieuw stuk, ${plekTekst([r.nieuw])}` : `${watVan(r.oud!)}: stuk weg, ${plekTekst([r.oud!])}`
}

/** De regels uit de database als handelingen, de nieuwste eerst. */
export function handelingen(regels: readonly PlanLogRegel[]): Handeling[] {
  const groepen = new Map<string, PlanLogRegel[]>()
  for (const r of [...regels].sort((a, b) => a.id - b.id)) {
    const sleutel = `${r.handeling} ${r.op}`
    groepen.set(sleutel, [...groepen.get(sleutel) ?? [], r])
  }
  const weg = new Set<string>()
  const uit: Handeling[] = []
  for (const g of groepen.values()) {
    // Onbekend wat de gebruiker aanraakte (een app van voor beslissing 65 die nog openstond): dan het eerste blok.
    const zelf = g.some(r => r.hoofd) ? g.filter(r => r.hoofd) : g.slice(0, 1)
    const oud = zelf.flatMap(r => r.oud ?? [])
    const nieuw = zelf.flatMap(r => r.nieuw ?? [])
    const { daad, waar } = !oud.length ? { daad: zelf.every(r => weg.has(r.blok_id)) ? 'teruggezet' as const : 'gepland' as const, waar: plekTekst(nieuw) }
      : !nieuw.length ? { daad: 'weggehaald' as const, waar: plekTekst(oud) }
        : verschil(oud, nieuw)
    for (const r of g) r.nieuw ? weg.delete(r.blok_id) : weg.add(r.blok_id)
    uit.push({
      id: g[0]!.id, op: g[0]!.op, door: g[0]!.door, daad, waar,
      wat: watVan(opTijd(nieuw.length ? nieuw : oud)[0]!),
      mee: g.filter(r => !zelf.includes(r)).map(meeTekst),
      zoek: [g[0]!.door, ...g.flatMap(r => [r.oud, r.nieuw]).flatMap(f => (f ? [f.persoon, watVan(f)] : []))].join(' ').toLowerCase(),
    })
  }
  return uit.reverse()
}
