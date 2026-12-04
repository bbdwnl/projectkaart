import { describe, expect, it } from 'vitest'
import { leesPresentatie, metVoorinstelling, pasBord, pasKolommen, PRESENTATIE_STANDAARD, VOORINSTELLINGEN, voorinstellingVan } from '~/lib/presentatie'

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

describe('presentatie: passend op het scherm', () => {
  const m = { tegelBreed: 200, tegelHoog: 60, tussen: 10, kopHoog: 50, faseTussen: 20, min: 0.5, max: 2 }
  it('kiest de grootste schaal waarbij alle tegels passen, met meer kolommen voor een volle fase', () => {
    const r = pasKolommen([2, 18, 7, 0], 1920, 900, m)
    expect(r.kolommen.length).toBe(4)
    expect(r.kolommen[3]).toBe(1) // een lege fase houdt één kolom
    r.kolommen.forEach((k, i) => expect(k * r.rijen).toBeGreaterThanOrEqual([2, 18, 7, 0][i]!))
    const breed = (s: number, kol: number[]) => kol.reduce((a, b) => a + b, 0) * (m.tegelBreed + m.tussen) * s + (kol.length - 1) * m.faseTussen * s
    expect(breed(r.schaal, r.kolommen)).toBeLessThanOrEqual(1920)
    expect(r.rijen * (m.tegelHoog + m.tussen) * r.schaal + m.kopHoog * r.schaal).toBeLessThanOrEqual(900)
    expect(pasKolommen([2, 18, 7, 0], 3840, 1800, m).schaal).toBeGreaterThan(r.schaal) // 4K: groter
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
    const r = pasBord(60, 900, b) // 900/(60+2400) = 0,37 < 0,6
    expect(r.schaal).toBe(0.6)
    expect(r.perPagina).toBe(Math.floor((900 - 60 * 0.6) / (40 * 0.6))) // 36
    expect(r.paginas).toBe(2)
  })
})
