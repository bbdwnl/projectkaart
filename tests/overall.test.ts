import { describe, expect, it } from 'vitest'
import { leegProject } from '~/lib/leads'
import { gewichtVan, inktOp, kansRand, meesteTegelijk, overallAs, overallGroepen, overallRegels, termijnen } from '~/lib/overall'
import type { Project } from '~/lib/types'

const nu = new Date(2026, 11, 14)
const project = (extra: Partial<Project>): Project => leegProject({ id: extra.naam ?? 'p1', slug: 'p1', naam: 'Proef', fase: 'ontwikkeling', ...extra })

describe('Overall Planning', () => {
  it('maakt van start afbouw tot oplevering een balk met de doorlooptijd in weken, met het casco ervoor', () => {
    const [r] = overallRegels([project({ datum_casco: '2026-11-01', datum_afbouw: '2027-02-01', datum_oplevering: '2027-05-24' })])
    expect(r!.afbouw).toEqual({ van: new Date(2027, 1, 1), tot: new Date(2027, 4, 24), open: false })
    expect(r!.weken).toBe(16)
    expect(r!.casco).toEqual({ van: new Date(2026, 10, 1), tot: new Date(2027, 1, 1) })
    expect(r!.periode).toBe('1 feb 27 – 24 mei 27')
  })

  it('laat een afbouw zonder opleverdatum open doorlopen, zonder weken', () => {
    const [r] = overallRegels([project({ datum_afbouw: '2027-02-01' })])
    expect(r!.afbouw.open).toBe(true)
    expect(r!.afbouw.tot > r!.afbouw.van).toBe(true)
    expect(r!.weken).toBeNull()
    expect(r!.periode).toBe('vanaf 1 feb 27')
  })

  it('tekent geen casco dat pas na de start van de afbouw begint, en rekent niet met een oplevering vóór de afbouw', () => {
    const [r] = overallRegels([project({ datum_casco: '2027-03-01', datum_afbouw: '2027-02-01', datum_oplevering: '2027-01-01' })])
    expect(r!.casco).toBeNull()
    expect(r!.weken).toBeNull()
    expect(r!.afbouw.open).toBe(true)
    // De datums zelf blijven te lezen, zodat je ziet wat er niet klopt.
    expect(r!.periode).toBe('1 feb 27 – 1 jan 27')
  })

  it('groepeert zoals de overzichtslijst: uitvoering, ontwikkeling, haalbaarheid, elk op start afbouw', () => {
    const datums = { datum_afbouw: '2027-02-01', datum_oplevering: '2027-05-24' }
    const ps = [
      project({ naam: 'H', fase: 'haalbaarheid', ...datums }),
      project({ naam: 'O later', datum_afbouw: '2027-06-01' }),
      project({ naam: 'O b', ...datums }),
      project({ naam: 'O a', ...datums }),
      project({ naam: 'U', fase: 'uitvoering', ...datums }),
      project({ naam: 'Nazorg', fase: 'nazorg', ...datums }),
      project({ naam: 'Lead', fase: 'lead', ...datums }),
      project({ naam: 'Zonder', datum_inkoop: '2027-01-01' }),
    ]
    const { groepen, zonder } = overallGroepen(ps)
    expect(groepen.map(g => [g.kort, g.regels.map(r => r.p.naam)])).toEqual([['UV', ['U']], ['ONT', ['O a', 'O b', 'O later']], ['HB', ['H']]])
    expect(zonder.map(p => p.naam)).toEqual(['Zonder'])
  })

  it('noemt bij uitvoering en ontwikkeling de projectmanager, bij haalbaarheid de accountmanager', () => {
    const mensen = { am: 'Jeroen de Wit', po: 'Michiel', pm: 'Dimitry', datum_afbouw: '2027-02-01' }
    const wie = (extra: Partial<Project>) => overallRegels([project({ ...mensen, ...extra })])[0]!.wie
    expect(wie({ fase: 'uitvoering' })).toEqual({ naam: 'Dimitry', rol: 'pm' })
    expect(wie({ fase: 'ontwikkeling' })).toEqual({ naam: 'Dimitry', rol: 'pm' })
    expect(wie({ fase: 'haalbaarheid' })).toEqual({ naam: 'Jeroen', rol: 'am' })
    // Zolang er in ontwikkeling nog geen projectmanager is: de projectontwikkelaar.
    expect(wie({ fase: 'ontwikkeling', pm: null })).toEqual({ naam: 'Michiel', rol: 'po' })
    expect(wie({ fase: 'uitvoering', pm: null })).toBeNull()
  })

  it('kiest zwarte of witte tekst bij elke fasekleur die het MT kan instellen', () => {
    for (const licht of ['#4caf50', '#d6a461', '#6ba4b8', '#ffffff']) expect(inktOp(licht)).toBe('#111111')
    for (const donker of ['#000000', '#1b3a5c', '#8a1c1c']) expect(inktOp(donker)).toBe('#ffffff')
  })

  it('legt de grenzen van KTP, MTP en LTP op 3 en 9 maanden vanaf vandaag', () => {
    const as = overallAs([], nu)
    expect(termijnen(as, nu).map(t => [t.kort, t.van, t.tot])).toEqual([
      ['KTP', nu, new Date(2027, 2, 14)],
      ['MTP', new Date(2027, 2, 14), new Date(2027, 8, 14)],
      ['LTP', new Date(2027, 8, 14), as.tot],
    ])
    // Aan het eind van een maand: de laatste dag, niet doorgeschoten naar de volgende maand.
    const eind = new Date(2026, 10, 30)
    expect(termijnen(overallAs([], eind), eind)[0]!.tot).toEqual(new Date(2027, 1, 28))
  })

  it('laat de tijdas lopen van de eerste start afbouw tot en met de laatste oplevering', () => {
    const as = overallAs(overallRegels([
      project({ naam: 'a', datum_casco: '2025-01-01', datum_afbouw: '2026-08-24', datum_oplevering: '2027-01-11' }),
      project({ naam: 'b', datum_afbouw: '2030-02-11', datum_oplevering: '2030-07-01' }),
    ]), nu)
    expect(as.van).toEqual(new Date(2026, 7, 1))
    expect(as.tot).toEqual(new Date(2030, 7, 1))
    expect(as.maanden).toHaveLength(48)
  })

  it('houdt de tijdas leesbaar: LTP is altijd in beeld en een tikfout in een datum rekt hem niet op', () => {
    const kort = overallAs([], nu)
    expect(kort.van).toEqual(new Date(2026, 10, 1))
    expect(kort.tot).toEqual(new Date(2028, 5, 1))
    const fout = overallAs(overallRegels([
      project({ naam: 'a', datum_afbouw: '2016-08-24', datum_oplevering: '2027-01-11' }),
      project({ naam: 'b', datum_afbouw: '2028-02-11', datum_oplevering: '2280-07-01' }),
    ]), nu)
    expect(fout.van).toEqual(new Date(2025, 11, 1))
    expect(fout.tot).toEqual(new Date(2032, 11, 1))
  })

  it('zoekt het grootste aantal afbouwen tegelijk, en vanaf wanneer', () => {
    const r = (van: string, tot: string) => project({ naam: van + tot, datum_afbouw: van, datum_oplevering: tot })
    expect(meesteTegelijk([])).toBeNull()
    expect(meesteTegelijk(overallRegels([
      r('2027-01-01', '2027-03-01'),
      r('2027-02-01', '2027-06-01'),
      // Begint op de dag dat de eerste oplevert: dat telt niet als tegelijk.
      r('2027-03-01', '2027-06-01'),
      r('2027-04-01', '2027-05-01'),
    ]))).toEqual({ aantal: 3, vanaf: new Date(2027, 3, 1) })
  })

  it('geeft de rand van de slagingskans: groen, oranje, rood of grijs, en geen bij 100% of in uitvoering', () => {
    const rand = (extra: Partial<Project>) => kansRand(project(extra))?.id ?? null
    expect([75, 50, 25, 0, null].map(slagingskans => rand({ slagingskans }))).toEqual(['hoog', 'midden', 'laag', 'laag', 'onbekend'])
    expect(rand({ fase: 'haalbaarheid', slagingskans: 50 })).toBe('midden')
    expect(rand({ slagingskans: 100 })).toBeNull()
    // In uitvoering gaat het door, wat er ook nog op de kaart staat.
    expect(rand({ fase: 'uitvoering', slagingskans: 25 })).toBeNull()
    expect(rand({ fase: 'uitvoering' })).toBeNull()
  })

  it('laat een project meetellen naar zijn slagingskans; onbekend en uitvoering tellen vol mee', () => {
    expect([100, 75, 50, 25, 0, null].map(slagingskans => gewichtVan(project({ slagingskans })))).toEqual([1, 0.75, 0.5, 0.25, 0, 1])
    expect(gewichtVan(project({ fase: 'uitvoering', slagingskans: 25 }))).toBe(1)
  })

  it('weegt het grootste aantal tegelijk naar slagingskans; dat kan in een andere periode vallen', () => {
    const r = (naam: string, van: string, tot: string, slagingskans: number | null) => project({ naam, datum_afbouw: van, datum_oplevering: tot, slagingskans })
    const regels = overallRegels([
      r('a', '2027-01-01', '2027-03-01', 100),
      r('b', '2027-02-01', '2027-03-01', null),
      r('c', '2028-01-01', '2028-06-01', 25),
      r('d', '2028-02-01', '2028-06-01', 25),
      r('e', '2028-03-01', '2028-06-01', 50),
    ])
    expect(meesteTegelijk(regels)).toEqual({ aantal: 3, vanaf: new Date(2028, 2, 1) })
    expect(meesteTegelijk(regels, r => gewichtVan(r.p))).toEqual({ aantal: 2, vanaf: new Date(2027, 1, 1) })
  })
})
