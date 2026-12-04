import { describe, expect, it } from 'vitest'
import projecten from '~/data/projecten.json'
import { maakDemoGegevens } from './voorbeeldgegevens'
import { isAfgehandeld, kaartjesVan, KOLOMMEN, overzichtZin } from '~/lib/overzicht'
import { naarIso, plusDagen } from '~/lib/datum'
import {
  BORD_MIN_BREED, bordMetMeer, bordRijen, bordRijHoogte, inPeriode, komendeMijlpalen, leesPresentatie, metVoorinstelling, msTotHerladen, pasBord, pasKolommen, PRESENTATIE_STANDAARD, schermKaartjes,
  periodeVan, schermZin, standTekst, TOP_KEUZES, topPerFase, volgendePoging, VOORINSTELLINGEN, voorinstellingVan,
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
  it('breekt niet op een cookie met null of een verkeerd type op de plek van een groep', () => {
    expect(leesPresentatie({ fasen: null })).toEqual(PRESENTATIE_STANDAARD)
    expect(leesPresentatie({ fasen: 'alles', top: null, klok: null })).toEqual(PRESENTATIE_STANDAARD)
    expect(leesPresentatie({ fasen: [false] }).fasen).toEqual(PRESENTATIE_STANDAARD.fasen)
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
  it('toont per fase standaard de 15 dringendste; de keuze is 5, 10, 15, 20 of alles', () => {
    expect(PRESENTATIE_STANDAARD.top).toBe(15)
    expect([...TOP_KEUZES]).toEqual([5, 10, 15, 20, 0]) // 0 = alles
    expect(leesPresentatie({ top: 10 }).top).toBe(10)
    expect(leesPresentatie({ top: 0 }).top).toBe(0)
    expect(leesPresentatie({ top: 7 }).top).toBe(15) // geen keuze: de standaard
    expect(leesPresentatie({ weergave: 'vertrekbord' }).top).toBe(15) // een cookie van vóór deze instelling
    expect(metVoorinstelling({ ...PRESENTATIE_STANDAARD, top: 5 }, 'creatief').top).toBe(5) // hoort niet bij een voorinstelling
  })
  it('kent een periode: alles, vooruit vanaf vandaag of eigen datums; een kapotte datum telt niet', () => {
    expect(PRESENTATIE_STANDAARD).toMatchObject({ periode: 'alles', van: '', tot: '' })
    expect(leesPresentatie({ periode: '90' }).periode).toBe('90')
    expect(leesPresentatie({ periode: 'eigen', van: '2027-01-01', tot: '2027-03-31' })).toMatchObject({ periode: 'eigen', van: '2027-01-01', tot: '2027-03-31' })
    expect(leesPresentatie({ periode: 'volgend jaar', van: '01-01-2027', tot: '2027-02-31' })).toMatchObject({ periode: 'alles', van: '', tot: '' })
    expect(metVoorinstelling({ ...PRESENTATIE_STANDAARD, periode: '30' as const }, 'creatief').periode).toBe('30') // hoort niet bij een voorinstelling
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
})

describe('presentatie: het vertrekbord passend op het scherm', () => {
  const b = { rijHoog: 40, kopHoog: 60, min: 0.6, max: 2, paneelTussen: 20, maxPanelen: 3 }
  it('houdt één paneel als de regels daar groot genoeg in passen', () => {
    expect(pasBord(3, 2000, 900, b, 500)).toEqual({ schaal: 2, panelen: 1, perPaneel: 3, perPagina: 3, paginas: 1 })
  })
  it('verdeelt de regels over twee panelen als de letter daar groter van wordt', () => {
    // één paneel: 900/(60+20×40) = 1,05; twee: 900/(60+10×40) = 1,96; drie: de breedte laat 1,95 toe
    const r = pasBord(20, 3000, 900, b, 500)
    expect(r).toMatchObject({ panelen: 2, perPaneel: 10, perPagina: 20, paginas: 1 })
    expect(r.schaal).toBeCloseTo(900 / (60 + 10 * 40), 5)
  })
  it('blijft bij één paneel op een smal scherm, en blijft daar binnen de breedte', () => {
    expect(pasBord(20, 600, 900, b, 500)).toMatchObject({ panelen: 1, perPaneel: 20, schaal: 900 / (60 + 20 * 40) })
    expect(pasBord(3, 400, 900, b, 500)).toMatchObject({ panelen: 1, schaal: 0.8 }) // 400/500: de breedte bepaalt
  })
  it('maakt pagina\'s als de letter anders te klein wordt, met zoveel panelen als er passen', () => {
    const r = pasBord(200, 1200, 900, b, 500) // drie panelen van 100/67 regels: hooguit 0,33 < 0,6
    expect(r.schaal).toBe(0.6)
    expect(r.panelen).toBe(3) // (3×500 + 2×20) × 0,6 = 924 ≤ 1200
    expect(r.perPaneel).toBe(Math.floor((900 - 60 * 0.6) / (40 * 0.6))) // 36
    expect(r.perPagina).toBe(108)
    expect(r.paginas).toBe(2)
    expect(pasBord(200, 400, 900, b, 500)).toMatchObject({ schaal: 0.6, panelen: 1, perPagina: 36, paginas: 6 })
  })
  it('breekt niet zonder projecten of zolang de breedte nog niet gemeten is', () => {
    expect(pasBord(0, 2000, 900, b, 500)).toEqual({ schaal: 2, panelen: 1, perPaneel: 0, perPagina: 0, paginas: 1 })
    expect(pasBord(20, 0, 900, b, 500)).toMatchObject({ panelen: 1, perPaneel: 20, schaal: 900 / (60 + 20 * 40) })
  })
  it('rekt de regels op als er hoogte over is, hooguit 30 procent', () => {
    const r = { schaal: 1, panelen: 2, perPaneel: 10, perPagina: 20, paginas: 1 }
    expect(bordRijHoogte(r, 60 + 10 * 40, b)).toBe(40) // precies passend: de gewone hoogte
    expect(bordRijHoogte(r, 60 + 10 * 46, b)).toBe(46) // wat over is, verdeeld over de regels
    expect(bordRijHoogte(r, 2000, b)).toBe(52) // hooguit 30 procent hoger
    expect(bordRijHoogte({ ...r, schaal: 0.5 }, (60 + 10 * 46) * 0.5, b)).toBe(46) // de schaal telt mee
    expect(bordRijHoogte({ ...r, perPaneel: 0 }, 900, b)).toBe(40) // zonder regels: de gewone hoogte
  })
  it('zet "en nog 3 meer" als laatste regel als alles op één pagina past, en anders in de kop', () => {
    // 20 regels en de regel erbij: 21 regels op één pagina
    expect(bordMetMeer(20, 3, 3000, 900, b, 500)).toMatchObject({ paginas: 1, perPagina: 21, meerAlsRegel: true })
    // niets buiten de top: geen extra regel
    expect(bordMetMeer(20, 0, 3000, 900, b, 500)).toMatchObject({ paginas: 1, perPagina: 20, meerAlsRegel: false })
    // met pagina's geen eigen regel: anders komt er een pagina met alleen die regel
    expect(bordMetMeer(200, 3, 1200, 900, b, 500)).toMatchObject({ paginas: 2, perPagina: 108, meerAlsRegel: false })
    // precies vol (108 regels in drie panelen): de regel erbij zou een tweede pagina kosten, dus in de kop
    expect(pasBord(108, 1200, 900, b, 500).paginas).toBe(1)
    expect(pasBord(109, 1200, 900, b, 500).paginas).toBe(2)
    expect(bordMetMeer(108, 3, 1200, 900, b, 500)).toMatchObject({ paginas: 1, perPagina: 108, meerAlsRegel: false })
  })
  it('heeft met details meer breedte nodig dan zonder', () => {
    expect(BORD_MIN_BREED.details).toBeGreaterThan(BORD_MIN_BREED.basis)
  })
})

describe('presentatie: de periode', () => {
  const nu = new Date(2026, 11, 4)
  const met = (extra: object) => ({ ...PRESENTATIE_STANDAARD, ...extra })
  it('is er niet bij "alles", en ook niet bij een eigen periode zonder datums', () => {
    expect(periodeVan(PRESENTATIE_STANDAARD, nu)).toBeNull()
    expect(periodeVan(met({ periode: 'eigen' }), nu)).toBeNull()
  })
  it('loopt vooruit vanaf vandaag: 30 of 90 dagen, een half jaar of een jaar', () => {
    expect(periodeVan(met({ periode: '30' }), nu)).toEqual({ van: nu, tot: new Date(2027, 0, 3), tekst: 'in de komende 30 dagen' })
    expect(periodeVan(met({ periode: '90' }), nu)!.tot).toEqual(new Date(2027, 2, 4))
    expect(periodeVan(met({ periode: '182' }), nu)!.tekst).toBe('in het komende half jaar')
    expect(periodeVan(met({ periode: '365' }), nu)).toMatchObject({ tot: new Date(2027, 11, 4), tekst: 'in het komende jaar' })
    // de eigen datums tellen dan niet mee
    expect(periodeVan(met({ periode: '30', van: '2030-01-01' }), nu)!.van).toEqual(nu)
  })
  it('neemt bij een eigen periode de datums over, ook als er maar één is of ze omgekeerd staan', () => {
    expect(periodeVan(met({ periode: 'eigen', van: '2027-01-01', tot: '2027-03-31' }), nu)).toEqual({ van: new Date(2027, 0, 1), tot: new Date(2027, 2, 31), tekst: 'van 01-01-2027 tot en met 31-03-2027' })
    expect(periodeVan(met({ periode: 'eigen', van: '2027-01-01' }), nu)).toEqual({ van: new Date(2027, 0, 1), tot: null, tekst: 'vanaf 01-01-2027' })
    expect(periodeVan(met({ periode: 'eigen', tot: '2027-03-31' }), nu)).toEqual({ van: null, tot: new Date(2027, 2, 31), tekst: 'tot en met 31-03-2027' })
    expect(periodeVan(met({ periode: 'eigen', van: '2027-03-31', tot: '2027-01-01' }), nu)).toMatchObject({ van: new Date(2027, 0, 1), tot: new Date(2027, 2, 31) })
  })

  const basis = kaartjesVan(maakDemoGegevens(new Date(2026, 9, 12), projecten).projecten.filter(p => p.fase === 'uitvoering').slice(0, 1), [], [], nu)[0]!
  const kaartje = (naam: string, datums: object) => ({ ...basis, p: { ...basis.p, naam, datum_casco: null, datum_voorbereiding: null, datum_inkoop: null, datum_afbouw: null, datum_oplevering: null, ...datums } })
  const lijst = [
    kaartje('Loopt nu', { datum_inkoop: '2026-06-01', datum_oplevering: '2027-06-01' }),
    kaartje('Al opgeleverd', { datum_inkoop: '2026-01-01', datum_oplevering: '2026-11-30' }),
    kaartje('Begint later', { datum_inkoop: '2027-09-01', datum_oplevering: '2028-03-01' }),
    kaartje('Begint op de laatste dag', { datum_inkoop: '2027-01-03', datum_oplevering: '2027-12-01' }),
    kaartje('Zonder datums', {}),
    kaartje('Afbouw zonder opleverdatum', { datum_inkoop: '2026-01-01', datum_afbouw: '2026-03-01' }),
  ]
  const namen = (p: object) => inPeriode(lijst, periodeVan(met(p), nu), nu).map(k => k.p.naam)
  it('houdt de projecten over die in de periode lopen: van hun eerste datum tot de oplevering', () => {
    // t/m 03-01-2027; de randen tellen mee. Wat nog niet is opgeleverd, loopt door.
    expect(namen({ periode: '30' })).toEqual(['Loopt nu', 'Begint op de laatste dag', 'Zonder datums', 'Afbouw zonder opleverdatum'])
    expect(namen({ periode: '365' })).toEqual(['Loopt nu', 'Begint later', 'Begint op de laatste dag', 'Zonder datums', 'Afbouw zonder opleverdatum'])
    expect(namen({ periode: 'eigen', van: '2027-07-01' })).toEqual(['Begint later', 'Begint op de laatste dag', 'Zonder datums', 'Afbouw zonder opleverdatum'])
  })
  it('laat bij een periode in het verleden zien wat toen liep', () => {
    expect(namen({ periode: 'eigen', van: '2026-11-01', tot: '2026-11-30' })).toEqual(['Loopt nu', 'Al opgeleverd', 'Afbouw zonder opleverdatum'])
    expect(namen({ periode: 'eigen', tot: '2026-05-31' })).toEqual(['Al opgeleverd', 'Afbouw zonder opleverdatum'])
  })
  it('laat zonder periode alles staan', () => {
    expect(namen({})).toEqual(lijst.map(k => k.p.naam))
    expect(inPeriode([], periodeVan(met({ periode: '30' }), nu), nu)).toEqual([])
  })
  it('zegt in de zin bovenaan hoeveel projecten in de periode lopen', () => {
    const p = periodeVan(met({ periode: '90' }), nu)
    const getoond = inPeriode(lijst, p, nu)
    const laat = getoond.filter(k => k.t.telaat).length
    expect(schermZin(getoond, lijst.length, p)).toBe(`${getoond.length} van 6 projecten lopen in de komende 90 dagen. ${laat ? `${laat} ${laat === 1 ? 'heeft' : 'hebben'} taken die te laat zijn.` : 'Niets te laat.'}`)
    expect(schermZin([getoond[0]!], 6, p)).toMatch(/^1 van 6 projecten loopt in de komende 90 dagen\. /)
    expect(schermZin(lijst, lijst.length, null)).toBe(overzichtZin(lijst)) // zonder periode: de gewone zin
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
  it('houdt per fase de x dringendste over en telt de rest', () => {
    const inFase = (lijst: typeof kaartjes, f: string) => lijst.filter(k => k.p.fase === f)
    const ontwikkeling = inFase(kaartjes, 'ontwikkeling')
    expect(ontwikkeling.length).toBeGreaterThan(15) // de voorbeeldgegevens: 18 in ontwikkeling
    const { getoond, meer } = topPerFase(kaartjes, 15)
    expect(inFase(getoond, 'ontwikkeling')).toEqual(ontwikkeling.slice(0, 15)) // de eerste 15: het dringendste eerst
    expect(meer.ontwikkeling).toBe(ontwikkeling.length - 15)
    expect(inFase(getoond, 'uitvoering')).toEqual(inFase(kaartjes, 'uitvoering')) // een fase met minder blijft heel
    expect(meer.uitvoering ?? 0).toBe(0)
    expect(getoond.length + Object.values(meer).reduce((a, b) => a + (b ?? 0), 0)).toBe(kaartjes.length)
    // de volgorde over de fasen heen blijft die van het overzicht
    expect(getoond).toEqual(kaartjes.filter(k => getoond.includes(k)))
  })
  it('toont alles als de top op alles staat, en nooit meer dan de top', () => {
    expect(topPerFase(kaartjes, 0)).toEqual({ getoond: kaartjes, meer: {} })
    const vijf = topPerFase(kaartjes, 5)
    for (const f of ['haalbaarheid', 'ontwikkeling', 'uitvoering', 'nazorg']) expect(vijf.getoond.filter(k => k.p.fase === f).length).toBeLessThanOrEqual(5)
    expect(vijf.meer.uitvoering).toBe(kaartjes.filter(k => k.p.fase === 'uitvoering').length - 5)
    expect(topPerFase([], 15)).toEqual({ getoond: [], meer: {} })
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
  it('geeft alle harde datums van de komende 35 dagen, niet alleen de mijlpaal van de fase', () => {
    const basis = kaartjes.find(k => k.p.fase === 'uitvoering')!
    // In uitvoering is de mijlpaal van de fase start afbouw (hier al voorbij); de oplevering over tien dagen hoort erbij.
    const proef = { ...basis, p: { ...basis.p, naam: 'Proef', datum_casco: null, datum_voorbereiding: null, datum_inkoop: naarIso(plusDagen(nu, 36)), datum_afbouw: naarIso(plusDagen(nu, -5)), datum_oplevering: naarIso(plusDagen(nu, 10)) } }
    expect(komendeMijlpalen([proef], nu)).toEqual([{ naam: 'Oplevering', project: 'Proef', datum: plusDagen(nu, 10), dagen: 10 }])
    // Vandaag en dag 35 tellen mee; de eerste datum staat bovenaan.
    const twee = { ...proef, p: { ...proef.p, naam: 'Twee', datum_oplevering: naarIso(nu), datum_casco: naarIso(plusDagen(nu, 35)) } }
    expect(komendeMijlpalen([proef, twee], nu).map(m => `${m.project}: ${m.naam} ${m.dagen}`)).toEqual(['Twee: Oplevering 0', 'Proef: Oplevering 10', 'Twee: Start casco 35'])
    expect(komendeMijlpalen([proef, twee], nu, 5).map(m => m.project)).toEqual(['Twee'])
    expect(komendeMijlpalen([], nu)).toEqual([])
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
