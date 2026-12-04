import { describe, expect, it } from 'vitest'
import projecten from '~/data/projecten.json'
import { maakDemoGegevens } from './voorbeeldgegevens'
import { isAfgehandeld, kaartjesVan, KOLOMMEN, overzichtZin } from '~/lib/overzicht'
import {
  bordRijen, komendeMijlpalen, leesPresentatie, metVoorinstelling, msTotHerladen, pasBord, pasKolommen, PRESENTATIE_STANDAARD, schermKaartjes,
  standTekst, volgendePoging, VOORINSTELLINGEN, voorinstellingVan,
} from '~/lib/presentatie'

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
    expect(r.kolommen[3]).toBe(0.6) // een lege fase blijft staan, maar smal: ruim een halve tegel
    r.kolommen.forEach((k, i) => expect(k * r.rijen).toBeGreaterThanOrEqual([2, 18, 7, 0][i]!))
    const breed = (s: number, kol: number[]) => kol.reduce((a, b) => a + b, 0) * (m.tegelBreed + m.tussen) * s + (kol.length - 1) * m.faseTussen * s
    expect(breed(r.schaal, r.kolommen)).toBeLessThanOrEqual(1920)
    expect(r.rijen * (m.tegelHoog + m.tussen) * r.schaal + m.kopHoog * r.schaal).toBeLessThanOrEqual(900)
    expect(pasKolommen([2, 18, 7, 0], 3840, 1800, m).schaal).toBeGreaterThan(r.schaal) // 4K: groter
    // Een lege fase kost minder breedte dan een fase met één project: de rest kan dan groter.
    // (Hier is de breedte de beperking: 1400 breed, ruim hoog. 3,6 kolommen passen bij 1,7; 4 kolommen bij 1,54.)
    expect(pasKolommen([2, 5, 7, 0], 1400, 2000, m).schaal).toBe(1.7)
    expect(pasKolommen([2, 5, 7, 1], 1400, 2000, m).schaal).toBe(1.54)
  })
  it('blijft tussen de kleinste en de grootste schaal, ook zonder projecten of op een piepklein scherm', () => {
    expect(pasKolommen([0, 0, 0, 0], 1920, 900, m)).toMatchObject({ schaal: 2, kolommen: [0.6, 0.6, 0.6, 0.6] })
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

describe('presentatie: wat er op het scherm staat', () => {
  const nu = new Date(2026, 9, 12)
  const g = maakDemoGegevens(nu, projecten)
  const kaartjes = kaartjesVan(g.projecten.filter(p => KOLOMMEN.includes(p.fase)), g.taken, g.uitzonderingen, nu)

  it('toont alleen de fasen die aan staan, zonder afgehandelde nazorg', () => {
    const p = { ...PRESENTATIE_STANDAARD, fasen: { ...PRESENTATIE_STANDAARD.fasen, ontwikkeling: false } }
    const s = schermKaartjes(kaartjes, p)
    expect(s.length).toBeGreaterThan(0)
    expect(s.some(k => k.p.fase === 'ontwikkeling')).toBe(false)
    expect(s.every(k => !isAfgehandeld(k.p))).toBe(true)
    expect(schermKaartjes(kaartjes, PRESENTATIE_STANDAARD).length).toBe(kaartjes.filter(k => !isAfgehandeld(k.p)).length)
  })
  it('zegt de stand in woorden', () => {
    expect(standTekst({ telaat: 2, letop: 1, open: 3, klaar: 0, later: 0 })).toEqual({ licht: 'telaat', tekst: '2 te laat' })
    expect(standTekst({ telaat: 0, letop: 1, open: 3, klaar: 0, later: 0 })).toEqual({ licht: 'letop', tekst: '1 let op' })
    expect(standTekst({ telaat: 0, letop: 0, open: 3, klaar: 4, later: 0 })).toEqual({ licht: 'klaar', tekst: 'Op schema' })
  })
  it('zet het vertrekbord op datum van de mijlpaal, zonder datum onderaan', () => {
    const zonderDatum = { ...kaartjes[0]!, p: { ...kaartjes[0]!.p, naam: 'Zonder datum', datum_casco: null, datum_voorbereiding: null, datum_inkoop: null, datum_afbouw: null, datum_oplevering: null } }
    const rijen = bordRijen([zonderDatum, ...kaartjes], nu)
    expect(rijen.length).toBe(kaartjes.length + 1)
    const met = rijen.filter(r => r.mijlpaal)
    expect(met.length).toBeGreaterThan(1)
    for (let i = 1; i < met.length; i++) expect(met[i - 1]!.mijlpaal!.datum.getTime()).toBeLessThanOrEqual(met[i]!.mijlpaal!.datum.getTime())
    const eersteZonder = rijen.findIndex(r => !r.mijlpaal)
    expect(eersteZonder).toBeGreaterThan(0)
    expect(rijen.slice(eersteZonder).every(r => !r.mijlpaal)).toBe(true)
    expect(rijen.some(r => r.k.p.naam === 'Zonder datum' && r.mijlpaal === null)).toBe(true)
    expect(rijen[0]!.stand).toEqual(standTekst(rijen[0]!.k.t))
  })
  it('geeft de mijlpalen van de komende 35 dagen, de eerste bovenaan', () => {
    const alle = bordRijen(kaartjes, nu).filter(r => r.mijlpaal && r.mijlpaal.dagen >= 0 && r.mijlpaal.dagen <= 35)
    const m = komendeMijlpalen(kaartjes, nu)
    expect(m.length).toBe(alle.length)
    expect(m.every(x => x.dagen >= 0 && x.dagen <= 35)).toBe(true)
    for (let i = 1; i < m.length; i++) expect(m[i - 1]!.dagen).toBeLessThanOrEqual(m[i]!.dagen)
    expect(komendeMijlpalen(kaartjes, nu, 0).every(x => x.dagen === 0)).toBe(true)
    // Ver genoeg vooruit: dan staat elke mijlpaal die nog komt erin, met de naam van het project erbij.
    const ver = komendeMijlpalen(kaartjes, nu, 5000)
    expect(ver.length).toBeGreaterThan(0)
    expect(ver.every(x => x.project && x.naam)).toBe(true)
  })
  it('rekent tot de eerstvolgende 04:00, ook over middernacht', () => {
    expect(msTotHerladen(new Date(2026, 11, 4, 3, 0))).toBe(60 * 60_000)
    expect(msTotHerladen(new Date(2026, 11, 4, 4, 0))).toBe(24 * 60 * 60_000)
    expect(msTotHerladen(new Date(2026, 11, 4, 23, 30))).toBe(4.5 * 60 * 60_000)
  })
  it('probeert het na een fout over een minuut opnieuw', () => {
    expect(volgendePoging(true, 30)).toBe(30 * 60_000)
    expect(volgendePoging(false, 30)).toBe(60_000)
  })
  it('zegt hoeveel projecten lopen en hoeveel taken te laat hebben', () => {
    const laat = kaartjes.filter(k => k.t.telaat).length
    expect(laat).toBeGreaterThan(1)
    expect(overzichtZin(kaartjes)).toBe(`${kaartjes.length} lopende projecten. ${laat} hebben taken die te laat zijn.`)
    expect(overzichtZin([kaartjes.find(k => k.t.telaat)!])).toBe('1 lopende projecten. 1 heeft taken die te laat zijn.')
    expect(overzichtZin([])).toBe('0 lopende projecten. Niets te laat.')
  })
})
