import { describe, expect, it } from 'vitest'
import { koppelrijen, lijstnamen, namenVan, opPlanning, opPlanningVan, voorstellen } from '~/lib/accounts'
import type { Account, Naamkoppeling } from '~/lib/types'

const acc = (id: string, naam: string | null, rol: Account['rol'] = 'medewerker', email = `${id}@bbdw.nl`): Account => ({ id, email, naam, rol })
const LIJSTEN = { planning: ['Nuria', 'Tess', ' Lotte '], pm: ['Benno', 'Dimitry', 'Nuria'] }
const koppel = (naam: string, profiel_id: string): Naamkoppeling => ({ naam, profiel_id })

describe('accounts: de namen op de lijsten (beslissing 61)', () => {
  it('noemt elke naam één keer, met de lijsten waar hij op staat', () => {
    expect(lijstnamen(LIJSTEN)).toEqual([
      { naam: 'Nuria', waar: ['Planning', 'Projectmanager'] },
      { naam: 'Tess', waar: ['Planning'] },
      { naam: 'Lotte', waar: ['Planning'] },
      { naam: 'Benno', waar: ['Projectmanager'] },
      { naam: 'Dimitry', waar: ['Projectmanager'] },
    ])
    expect(lijstnamen({ planning: [' ', ''], pm: [] })).toEqual([])
  })

  it('zet koppelingen aan een naam die op geen lijst meer staat eronder, zodat het MT ze ziet', () => {
    const rijen = koppelrijen({ planning: ['Nuria'], pm: [] }, [koppel('Nuria', 'ns'), koppel('Nuria oud', 'ns'), koppel('Tess', 'tess')])
    expect(rijen).toEqual([{ naam: 'Nuria', waar: ['Planning'] }, { naam: 'Nuria oud', waar: [] }, { naam: 'Tess', waar: [] }])
  })
})

describe('accounts: wat een koppeling op Planning geeft, zoals de database', () => {
  const k = [koppel('Nuria', 'ns'), koppel('Tess', 'tess'), koppel('Lotte', 'tess'), koppel('Dimitry', 'dim'), koppel('Weg', 'hugo')]

  it('volgt alleen de koppeling, niet de naam van het account', () => {
    expect(opPlanningVan('ns', k, LIJSTEN)).toEqual({ rijen: ['Nuria'], projectmanager: true })
    expect(opPlanningVan('tess', k, LIJSTEN)).toEqual({ rijen: ['Tess', 'Lotte'], projectmanager: false })
    expect(opPlanningVan('dim', k, LIJSTEN)).toEqual({ rijen: [], projectmanager: true })
    // Gekoppeld aan een naam die op geen lijst (meer) staat: niets.
    expect(opPlanningVan('hugo', k, LIJSTEN)).toEqual({ rijen: [], projectmanager: false })
    expect([...namenVan(k, 'tess')]).toEqual(['Tess', 'Lotte'])
    expect(namenVan(k, undefined).size).toBe(0)
  })

  it('zegt in woorden wat iemand op Planning mag', () => {
    expect(opPlanning(acc('benno', 'Benno van Bergen', 'mt'), { rijen: [], projectmanager: true })).toBe('MT · Projectmanager')
    expect(opPlanning(acc('ns', 'N. Starmans'), opPlanningVan('ns', k, LIJSTEN))).toBe('Projectmanager · Eigen rij: Nuria')
    expect(opPlanning(acc('tess', 'Tess'), opPlanningVan('tess', k, LIJSTEN))).toBe('Eigen rijen: Tess, Lotte')
    expect(opPlanning(acc('hugo', 'Hugo'), opPlanningVan('hugo', k, LIJSTEN))).toBe('Kijkt mee')
  })
})

describe('accounts: voorstellen om te koppelen', () => {
  const namen = ['Nuria', 'Tess', 'Dimitry', 'Benno']

  it('stelt het account voor met dezelfde voornaam, hetzelfde e-mailadres of alleen een passende voorletter', () => {
    const accounts = [
      acc('ns', 'N. Starmans'),
      acc('tess', 'tess de Boer'),
      acc('dim', 'D. Jansen', 'medewerker', 'dimitry@bbdw.nl'),
      acc('benno', 'Benno van Bergen', 'mt'),
    ]
    const v = voorstellen(namen, accounts, [])
    expect(Object.fromEntries([...v].map(([n, a]) => [n, a.id]))).toEqual({ Nuria: 'ns', Tess: 'tess', Dimitry: 'dim', Benno: 'benno' })
  })

  it('kijkt ook naar een voorletter in het e-mailadres, en negeert accenten', () => {
    const v = voorstellen(['Núria', 'Tess'], [acc('ns', null, 'medewerker', 'n.starmans@bbdw.nl'), acc('t', 'Tess', 'medewerker', 'tdb@bbdw.nl')], [])
    expect(v.get('Núria')?.id).toBe('ns')
    expect(v.get('Tess')?.id).toBe('t')
  })

  it('stelt niets voor bij twijfel, en niets voor wat al gekoppeld is', () => {
    // Twee accounts met alleen de voorletter N: geen voorstel.
    expect(voorstellen(['Nuria'], [acc('a', 'N. Starmans'), acc('b', 'N. de Vries')], []).size).toBe(0)
    // De voornaam voluit gaat voor de voorletter.
    expect(voorstellen(['Nuria'], [acc('a', 'N. Starmans'), acc('b', 'Nuria de Vries')], []).get('Nuria')?.id).toBe('b')
    // Eén account met voorletter N, maar twee namen met een N: voor geen van beide.
    expect(voorstellen(['Nuria', 'Niels'], [acc('a', 'N. Starmans')], []).size).toBe(0)
    // Al gekoppeld: de naam, of het account aan een andere naam.
    expect(voorstellen(['Nuria'], [acc('a', 'N. Starmans')], [koppel('Nuria', 'x')]).size).toBe(0)
    expect(voorstellen(['Nuria', 'Tess'], [acc('a', 'N. Starmans')], [koppel('Tess', 'a')]).size).toBe(0)
    // Een koppeling aan een naam die van de lijsten is gehaald, houdt het account niet bezet.
    expect(voorstellen(['Nuria S'], [acc('a', 'N. Starmans')], [koppel('Nuria', 'a')]).get('Nuria S')?.id).toBe('a')
    // Een andere voornaam voluit: niets, ook niet op de voorletter van het e-mailadres (het MT kiest zelf).
    expect(voorstellen(['Dimitry'], [acc('d', 'Dimitri Jansen', 'medewerker', 'd.jansen@bbdw.nl')], []).size).toBe(0)
    expect(voorstellen(['Dimitry'], [acc('d', 'Daan', 'medewerker', 'd.jansen@bbdw.nl')], []).size).toBe(0)
  })
})
