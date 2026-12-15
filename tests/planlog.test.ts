import { beforeEach, describe, expect, it } from 'vitest'
import { knip, metPlek, metWijziging, moment, omkeren, plaats, type Wijziging } from '~/lib/inplannen'
import { DAADTEKST, handelingen } from '~/lib/planlog'
import type { Blok, PlanFoto, PlanLogRegel } from '~/lib/types'

// Week 50 van 2026: maandag 7 tot en met vrijdag 11 december.
const MA = moment(new Date(2026, 11, 7))
const DI = MA + 8
const WO = MA + 16
const NAMEN: Record<string, string> = { p1: 'Mijdrecht', p2: 'Rijswijk' }

let teller = 0
const maakId = () => `n${++teller}`
const blok = (id: string, start: number, uren: number, extra: Partial<Blok> = {}): Blok =>
  metPlek({ id, persoon: 'Tess', project_id: 'p1', notitie: null, ...extra }, start, uren)

/** De planning, en wat de trigger planning_log in de database van elke wijziging opschrijft (weghalen eerst). */
let alle: Blok[] = []
let log: PlanLogRegel[] = []
const foto = (b: Blok | undefined): PlanFoto | null => (b
  ? { persoon: b.persoon, project_id: b.project_id, project: b.project_id && NAMEN[b.project_id]!, van: b.van, van_uur: b.van_uur, uren: b.uren, notitie: b.notitie }
  : null)
function doe(w: Wijziging, door = 'Hugo', bekend = true) {
  const n = log.length + 1
  const rijen = [...alle.filter(b => w.weg.includes(b.id)).map(b => [b, undefined] as const), ...w.bewaar.map(b => [alle.find(x => x.id === b.id), b] as const)]
  for (const [was, werd] of rijen) {
    if (JSON.stringify(foto(was)) === JSON.stringify(foto(werd))) continue
    const id = (was ?? werd)!.id
    log.push({ id: log.length + 1, handeling: n, op: '2026-12-15T10:00:00Z', door, blok_id: id, hoofd: bekend ? w.hoofd.includes(id) : null, oud: foto(was), nieuw: foto(werd) })
  }
  const terug = omkeren(alle, w)
  alle = metWijziging(alle, w)
  return terug
}
const laatste = () => {
  const h = handelingen(log)[0]!
  const [voor, na] = DAADTEKST[h.daad]
  return { zin: [h.door, voor, h.wat, na].filter(Boolean).join(' '), waar: h.waar, mee: h.mee }
}

beforeEach(() => {
  alle = [blok('a', MA, 16, { notitie: 'DO' }), blok('b', WO, 8, { project_id: 'p2' })]
  log = []
})

describe('de geschiedenis van Planning (beslissing 65)', () => {
  it('zegt wat er werd ingepland, weggehaald en teruggezet', () => {
    doe(plaats(alle, { persoon: 'Nuria', project_id: 'p2', notitie: 'VO', vanaf: MA, uren: 4 }, 'invullen', maakId))
    expect(laatste()).toEqual({ zin: 'Hugo plande Rijswijk, VO in', waar: 'Nuria · ma 7 dec, ochtend · 1 dagdeel', mee: [] })
    const terug = doe({ bewaar: [], weg: ['a'], hoofd: ['a'] })
    expect(laatste()).toEqual({ zin: 'Hugo haalde Mijdrecht, DO weg', waar: 'Tess · ma 7 dec ochtend t/m di 8 dec middag · 2 dagen', mee: [] })
    doe(terug, 'Tess')
    expect(laatste().zin).toBe('Tess zette Mijdrecht, DO terug')
    // Afwezig, met en zonder reden.
    doe({ bewaar: [blok('v', MA, 8, { persoon: 'Nuria', project_id: null, notitie: 'vakantie' })], weg: [], hoofd: ['v'] })
    expect(laatste().zin).toBe('Hugo plande Afwezig (vakantie) in')
    expect(handelingen(log).map(h => h.id)).toEqual([4, 3, 2, 1])
  })

  it('maakt van tussenvoegen één regel: het nieuwe werk, met eronder wat meeschoof', () => {
    // Midden in blok a (dinsdagochtend): a wordt geknipt, de rest en b schuiven op.
    const terug = doe(plaats(alle, { persoon: 'Tess', project_id: 'p2', notitie: 'UO', vanaf: DI, uren: 8 }, 'tussenvoegen', maakId))
    expect(handelingen(log)).toHaveLength(1)
    expect(laatste()).toEqual({
      zin: 'Hugo plande Rijswijk, UO in',
      waar: 'Tess · di 8 dec, hele dag · 1 dag',
      mee: [
        'Mijdrecht, DO: Tess · ma 7 dec ochtend · 2 dagen → 1 dag',
        'Mijdrecht, DO: nieuw stuk, Tess · wo 9 dec, hele dag · 1 dag',
        'Rijswijk: Tess · wo 9 dec ochtend → do 10 dec ochtend',
      ],
    })
    // Ongedaan maken: het nieuwe werk weg, de rest terug.
    doe(terug)
    expect(laatste().zin).toBe('Hugo haalde Rijswijk, UO weg')
    expect(laatste().mee).toContain('Rijswijk: Tess · do 10 dec ochtend → wo 9 dec ochtend')
  })

  it('houdt nieuw werk aan hetzelfde project uit elkaar met wat er al stond', () => {
    doe(plaats(alle, { persoon: 'Tess', project_id: 'p1', notitie: 'DO', vanaf: DI, uren: 4 }, 'tussenvoegen', maakId))
    expect(laatste()).toMatchObject({ zin: 'Hugo plande Mijdrecht, DO in', waar: 'Tess · di 8 dec, ochtend · 1 dagdeel' })
  })

  it('zegt van waar naar waar, en wat er nog meer wijzigde', () => {
    doe(plaats(alle, { id: 'b', persoon: 'Nuria', project_id: 'p2', notitie: 'VO', vanaf: DI, uren: 12 }, 'invullen', maakId))
    expect(laatste()).toMatchObject({ zin: 'Hugo verplaatste Rijswijk, VO', waar: 'Tess → Nuria · wo 9 dec ochtend → di 8 dec ochtend · 1 dag → 3 dagdelen · Rijswijk → Rijswijk, VO' })
    doe({ bewaar: [metPlek(alle.find(b => b.id === 'b')!, DI, 8)], weg: [], hoofd: ['b'] })
    expect(laatste()).toMatchObject({ zin: 'Hugo maakte Rijswijk, VO korter', waar: 'Nuria · di 8 dec ochtend · 3 dagdelen → 1 dag' })
    doe({ bewaar: [{ ...alle.find(b => b.id === 'b')!, notitie: null }], weg: [], hoofd: ['b'] })
    expect(laatste()).toMatchObject({ zin: 'Hugo wijzigde Rijswijk', waar: 'Nuria · di 8 dec ochtend · Rijswijk, VO → Rijswijk' })
  })

  it('herkent knippen, en het terugdraaien daarvan', () => {
    const terug = doe(knip(alle[0]!, DI, maakId))
    expect(laatste()).toEqual({ zin: 'Hugo knipte Mijdrecht, DO in tweeën', waar: 'Tess · op di 8 dec ochtend', mee: [] })
    doe(terug)
    expect(laatste()).toMatchObject({ zin: 'Hugo voegde Mijdrecht, DO weer samen', mee: [] })
  })

  it('telt werk in stukken bij elkaar op', () => {
    doe(plaats(alle, { persoon: 'Tess', project_id: 'p2', notitie: null, vanaf: MA + 32 - 8 - 4, uren: 4 }, 'invullen', maakId))
    doe(plaats([...alle, blok('x', MA + 32, 4)], { persoon: 'Tess', project_id: 'p2', notitie: null, vanaf: MA + 28, uren: 8 }, 'invullen', maakId))
    expect(laatste().waar).toBe('Tess · do 10 dec middag t/m vr 11 dec middag · 1 dag in 2 stukken')
  })

  it('kiest het eerste blok als onbekend is wat iemand aanraakte, en houdt de rest eronder', () => {
    doe({ bewaar: [blok('c', MA, 8, { project_id: 'p2' }), blok('a', DI, 16, { notitie: 'DO' })], weg: [], hoofd: [] }, 'Hugo', false)
    expect(laatste()).toMatchObject({ zin: 'Hugo plande Rijswijk in', mee: ['Mijdrecht, DO: Tess · ma 7 dec ochtend → di 8 dec ochtend'] })
  })

  it('is te doorzoeken op wie het deed, wie in de rij staat, en het project, ook van wat meeschoof', () => {
    doe(plaats(alle, { persoon: 'Tess', project_id: 'p1', notitie: 'UO', vanaf: WO, uren: 8 }, 'tussenvoegen', maakId))
    const { zoek } = handelingen(log)[0]!
    for (const z of ['hugo', 'tess', 'mijdrecht', 'rijswijk', 'uo']) expect(zoek).toContain(z)
  })

  it('blijft leesbaar als het project weg is', () => {
    doe({ bewaar: [], weg: ['a'], hoofd: ['a'] })
    log[0]!.oud!.project = null
    expect(laatste().zin).toBe('Hugo haalde Onbekend project, DO weg')
  })
})
