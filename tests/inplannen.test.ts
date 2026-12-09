import { describe, expect, it } from 'vitest'
import { banen, maandagVan, weekNr, begin, beginTekst, bezetting, botst, duur, einde, knip, metPlek, moment, omkeren, metWijziging, periode, plaats, plek, ruimte, werkdag, werkdagNr } from '~/lib/inplannen'
import type { Blok } from '~/lib/types'

// Week 50 van 2026: maandag 7 tot en met vrijdag 11 december; maandag 14 is de week erna.
const MA = moment(new Date(2026, 11, 7))
const DI = MA + 8
const WO = MA + 16
const DO = MA + 24
const VR = MA + 32
const MA2 = MA + 40

let teller = 0
const maakId = () => `n${++teller}`
const blok = (id: string, start: number, uren: number, extra: Partial<Blok> = {}): Blok =>
  metPlek({ id, persoon: 'Tess', project_id: 'p1', notitie: null, ...extra }, start, uren)
const opId = (bs: Blok[]) => [...bs].sort((a, b) => a.id.localeCompare(b.id))
const stuk = (b: Blok) => [b.id, b.van, b.van_uur, b.uren]

describe('de as in werkuren', () => {
  it('slaat het weekend over: vrijdagmiddag plus een dag loopt door tot maandagochtend', () => {
    const b = blok('a', VR + 4, 8)
    expect([b.van, b.van_uur, b.uren, b.tot]).toEqual(['2026-12-11', 4, 8, '2026-12-14'])
    expect(plek(einde(b) - 1)).toEqual({ dag: new Date(2026, 11, 14), uur: 3 })
  })

  it('zet zaterdag en zondag op de maandag erna, 8:00', () => {
    expect(moment(new Date(2026, 11, 12))).toBe(MA2)
    expect(moment(new Date(2026, 11, 13), 5)).toBe(MA2)
  })

  it('komt heen en terug op dezelfde dag, ook over de zomertijd en de jaarwisseling', () => {
    for (const d of [new Date(2026, 2, 30), new Date(2026, 9, 26), new Date(2027, 0, 1), new Date(2024, 0, 1)]) {
      expect(werkdag(werkdagNr(d))).toEqual(d)
    }
    expect(begin(blok('a', DI + 3, 2))).toBe(DI + 3)
  })
})

describe('inplannen', () => {
  it('vult de vrije uren in om bestaand werk heen, en botst dan', () => {
    const alle = [blok('a', DI, 8)]
    const p = { persoon: 'Tess', project_id: 'p2', notitie: null, vanaf: MA, uren: 16 }
    expect(botst(alle, p)).toBe(true)
    const w = plaats(alle, p, 'invullen', maakId)
    expect(w.bewaar.map(b => [b.van, b.van_uur, b.uren, b.project_id])).toEqual([['2026-12-07', 0, 8, 'p2'], ['2026-12-09', 0, 8, 'p2']])
    expect(w.weg).toEqual([])
    expect(w.stukken).toHaveLength(2)
  })

  it('botst niet met het werk van een ander', () => {
    expect(botst([blok('a', MA, 8, { persoon: 'Nora' })], { persoon: 'Tess', vanaf: MA, uren: 4 })).toBe(false)
  })

  it('tussenvoegen duwt alleen op wat in de weg staat', () => {
    const alle = [blok('a', DI, 8), blok('b', WO, 4), blok('c', MA2, 8)]
    const w = plaats(alle, { persoon: 'Tess', project_id: 'p2', notitie: 'VO', vanaf: DI, uren: 8 }, 'tussenvoegen', maakId)
    const ids = new Set(w.bewaar.map(b => b.id))
    expect(ids.has('c')).toBe(false)
    expect(stuk(w.bewaar.find(b => b.id === 'a')!)).toEqual(['a', '2026-12-09', 0, 8])
    expect(stuk(w.bewaar.find(b => b.id === 'b')!)).toEqual(['b', '2026-12-10', 0, 4])
    expect(w.bewaar.find(b => b.project_id === 'p2')).toMatchObject({ van: '2026-12-08', van_uur: 0, uren: 8, notitie: 'VO' })
    expect(w.opgeschoven).toBe(2)
  })

  it('tussenvoegen midden in een blok knipt het: het stuk ervoor blijft, de rest schuift op', () => {
    const alle = [blok('a', MA, 16)]
    const w = plaats(alle, { persoon: 'Tess', project_id: 'p2', notitie: null, vanaf: MA + 4, uren: 4 }, 'tussenvoegen', maakId)
    const a = w.bewaar.find(b => b.id === 'a')!
    expect([a.van, a.van_uur, a.uren]).toEqual(['2026-12-07', 0, 4])
    expect(w.bewaar.find(b => b.project_id === 'p2')).toMatchObject({ van: '2026-12-07', van_uur: 4, uren: 4 })
    const rest = w.bewaar.find(b => b.id !== 'a' && b.project_id === 'p1')!
    expect([rest.van, rest.van_uur, rest.uren]).toEqual(['2026-12-08', 0, 12])
    // Samen weer de 16 uur van a.
    expect(a.uren + rest.uren).toBe(16)
  })

  it('afwezig schuift nooit op: het opgeschoven werk loopt eromheen', () => {
    const alle = [blok('a', DI, 8), blok('x', WO, 8, { project_id: null, notitie: 'Vrij' })]
    const w = plaats(alle, { persoon: 'Tess', project_id: 'p2', notitie: null, vanaf: DI, uren: 8 }, 'tussenvoegen', maakId)
    expect(w.bewaar.some(b => b.id === 'x')).toBe(false)
    expect(stuk(w.bewaar.find(b => b.id === 'a')!)).toEqual(['a', '2026-12-10', 0, 8])
  })

  it('een blok verplaatsen telt zichzelf niet als bezet, en houdt zijn id', () => {
    const alle = [blok('a', MA, 8)]
    const p = { id: 'a', persoon: 'Tess', project_id: 'p1', notitie: null, vanaf: MA + 4, uren: 8 }
    expect(botst(alle, p)).toBe(false)
    const w = plaats(alle, p, 'invullen', maakId)
    expect(w.bewaar.map(stuk)).toEqual([['a', '2026-12-07', 4, 8]])
  })

  it('naar iemand anders verplaatsen zet de persoon om', () => {
    const w = plaats([blok('a', MA, 8)], { id: 'a', persoon: 'Nora', project_id: 'p1', notitie: null, vanaf: MA, uren: 8 }, 'invullen', maakId)
    expect(w.bewaar).toMatchObject([{ id: 'a', persoon: 'Nora', van: '2026-12-07', uren: 8 }])
  })
})

describe('wijzigen', () => {
  it('knipt op een heel uur binnen het blok, en niet op de rand', () => {
    const a = blok('a', MA, 16, { notitie: 'DO' })
    const w = knip(a, DI, maakId)
    expect(w.bewaar.map(b => [b.van, b.uren, b.notitie])).toEqual([['2026-12-07', 8, 'DO'], ['2026-12-08', 8, 'DO']])
    expect(w.bewaar[0]!.id).toBe('a')
    expect(knip(a, MA, maakId).bewaar).toEqual([])
    expect(knip(a, MA + 16, maakId).bewaar).toEqual([])
  })

  it('rekt tot aan het volgende blok van dezelfde persoon', () => {
    const alle = [blok('a', MA, 8), blok('b', WO, 8), blok('c', DI, 8, { persoon: 'Nora' })]
    expect(ruimte(alle, alle[0]!)).toBe(16)
  })

  it('laat een blok dat al overlapt zijn eigen lengte houden bij het rekken', () => {
    const alle = [blok('a', MA, 16), blok('b', MA + 4, 8)]
    expect(ruimte(alle, alle[0]!)).toBe(16)
  })

  it('draait een wijziging met stukken en weghalen helemaal terug', () => {
    const alle = [blok('a', MA, 8), blok('b', DI, 8), blok('c', WO, 8, { persoon: 'Nora' })]
    const w = plaats(alle, { persoon: 'Tess', project_id: 'p2', notitie: null, vanaf: MA, uren: 4 }, 'tussenvoegen', maakId)
    const ook = { bewaar: w.bewaar, weg: ['c'] }
    const na = metWijziging(alle, ook)
    expect(na.some(b => b.id === 'c')).toBe(false)
    expect(opId(metWijziging(na, omkeren(alle, ook)))).toEqual(opId(alle))
  })

  it('zet overlappende blokken onder elkaar', () => {
    const { baan, aantal } = banen([blok('a', MA, 8), blok('b', MA + 4, 8), blok('c', DI + 4, 4)])
    expect([baan.get('a'), baan.get('b'), baan.get('c'), aantal]).toEqual([0, 1, 0, 2])
  })

  it('telt geplande en afwezige uren in een periode', () => {
    const alle = [blok('a', VR, 16), blok('x', MA, 8, { project_id: null }), blok('n', MA, 8, { persoon: 'Nora' })]
    expect(bezetting(alle, 'Tess', MA, MA + 40)).toEqual({ gepland: 8, afwezig: 8, beschikbaar: 32 })
  })
})

describe('in woorden', () => {
  it('geeft het weeknummer zoals in de agenda, en de maandag van de week', () => {
    expect([weekNr(new Date(2026, 11, 7)), weekNr(new Date(2027, 0, 1)), weekNr(new Date(2027, 0, 4)), weekNr(new Date(2026, 0, 1))]).toEqual([50, 53, 1, 1])
    expect(werkdag(maandagVan(werkdagNr(new Date(2026, 11, 10))))).toEqual(new Date(2026, 11, 7))
  })

  it('noemt de duur in dagen, dagdelen of uren', () => {
    expect([8, 16, 4, 12, 1, 5].map(duur)).toEqual(['1 dag', '2 dagen', '1 dagdeel', '3 dagdelen', '1 uur', '5 uur'])
  })

  it('noemt de periode met dagdelen of tijden', () => {
    expect(periode(MA, MA + 4)).toBe('ma 7 dec, ochtend')
    expect(periode(MA + 4, MA + 8)).toBe('ma 7 dec, middag')
    expect(periode(MA, MA + 8)).toBe('ma 7 dec, hele dag')
    expect(periode(MA + 1, MA + 3)).toBe('ma 7 dec, 9:00–11:00')
    expect(periode(MA, WO + 8)).toBe('ma 7 dec ochtend t/m wo 9 dec middag')
    expect(periode(VR + 4, MA2 + 4)).toBe('vr 11 dec middag t/m ma 14 dec ochtend')
    expect(periode(MA + 2, DI + 6)).toBe('ma 7 dec 10:00 tot di 8 dec 15:00')
    expect(beginTekst(DO + 4)).toBe('do 10 dec middag')
    expect(beginTekst(DO + 5)).toBe('do 10 dec 14:00')
  })
})
