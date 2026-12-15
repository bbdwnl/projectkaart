import { describe, expect, it } from 'vitest'
import { koppelrijen, naamVoorPlanning, namenVan, planningnamen, rolEnRij, voorstellen } from '~/lib/accounts'
import type { Account, Naamkoppeling } from '~/lib/types'

const acc = (id: string, naam: string | null, rol: Account['rol'] = 'medewerker', email = `${id}@bbdw.nl`): Account => ({ id, email, naam, rol })
const LIJSTEN = { planning: ['Nuria', 'Tess', ' Lotte '], pm: ['Benno', 'Dimitry', 'Nuria'] }
const koppel = (naam: string, profiel_id: string): Naamkoppeling => ({ naam, profiel_id })

describe('accounts: wie is wie op Planning (beslissing 61)', () => {
  it('noemt elke naam op de lijst Planning één keer, zonder lege namen', () => {
    expect(planningnamen([...LIJSTEN.planning, 'Tess', ' ', ''])).toEqual(['Nuria', 'Tess', 'Lotte'])
  })

  it('zet koppelingen aan een naam die op geen lijst meer staat eronder; een projectmanager hoort er niet bij', () => {
    const k = [koppel('Nuria', 'ns'), koppel('Nuria oud', 'ns'), koppel('Dimitry', 'dim')]
    expect(koppelrijen({ planning: ['Nuria', 'Tess'], pm: ['Dimitry'] }, k)).toEqual([
      { naam: 'Nuria', over: false }, { naam: 'Tess', over: false }, { naam: 'Nuria oud', over: true },
    ])
  })

  it('zegt welke rij van een account is: volgt de koppeling, niet de naam van het account', () => {
    const k = [koppel('Nuria', 'ns'), koppel('Tess', 'tess'), koppel('Lotte', 'tess'), koppel('Dimitry', 'dim'), koppel('Weg', 'hugo')]
    expect([...namenVan(k, 'tess')]).toEqual(['Tess', 'Lotte'])
    expect(namenVan(k, undefined).size).toBe(0)
    const tekst = (a: Account) => rolEnRij(a, k, LIJSTEN.planning)
    expect(tekst(acc('ns', 'N. Starmans'))).toBe('Medewerker · rij Nuria')
    expect(tekst(acc('tess', 'Tess', 'mt'))).toBe('MT · rij Tess en Lotte')
    // Alleen projectmanager, of gekoppeld aan een naam die op geen lijst meer staat: geen rij.
    expect(tekst(acc('dim', 'Dimitry'))).toBe('Medewerker')
    expect(tekst(acc('hugo', 'Hugo'))).toBe('Medewerker')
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

describe('accounts: toevoegen onder Mensen → Planning', () => {
  it('neemt de naam van het account, of de naam waaraan hij al gekoppeld is', () => {
    expect(naamVoorPlanning(acc('ns', ' N. Starmans '), [])).toBe('N. Starmans')
    expect(naamVoorPlanning(acc('dim', 'D. Jansen'), [koppel('Dimitry', 'dim')])).toBe('Dimitry')
    expect(naamVoorPlanning(acc('nieuw', null), [])).toBe('')
  })
})
