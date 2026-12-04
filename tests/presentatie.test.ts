import { describe, expect, it } from 'vitest'
import { leesPresentatie, metVoorinstelling, PRESENTATIE_STANDAARD, VOORINSTELLINGEN, voorinstellingVan } from '~/lib/presentatie'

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
