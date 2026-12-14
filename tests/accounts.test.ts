import { describe, expect, it } from 'vitest'
import { koppelingen, opPlanning, zonderAccount } from '~/lib/accounts'
import type { Account } from '~/lib/types'

const acc = (id: string, naam: string | null, rol: Account['rol'] = 'medewerker'): Account => ({ id, email: `${id}@bbdw.nl`, naam, rol })
const LIJSTEN = { planning: ['Tess', 'Lotte', 'Dimitri'], pm: ['Benno', 'Carlo', 'Dimitry', 'Patrick'] }

describe('accounts: wat een account op Planning mag (beslissing 60), zoals de database', () => {
  const accounts = [
    acc('benno', 'Benno van Bergen', 'mt'),
    acc('tess', 'tess de Boer'),
    acc('dimitry', 'Dimitry'),
    acc('patrick', 'Patrick Smit'),
    acc('patrick2', 'Patrick de Vries'),
    acc('hugo', 'Hugo'),
    acc('nieuw', null),
  ]
  const k = koppelingen(accounts, LIJSTEN)

  it('koppelt op voornaam, zonder op hoofdletters te letten', () => {
    expect(k.get('tess')).toEqual({ rijen: ['Tess'], projectmanager: false, dubbel: [] })
    expect(k.get('dimitry')).toEqual({ rijen: [], projectmanager: true, dubbel: [] })
    expect(k.get('benno')).toEqual({ rijen: [], projectmanager: true, dubbel: [] })
    expect(k.get('hugo')).toEqual({ rijen: [], projectmanager: false, dubbel: [] })
    expect(k.get('nieuw')).toEqual({ rijen: [], projectmanager: false, dubbel: [] })
    // Twee rijen met dezelfde voornaam: de database laat hem in allebei plannen.
    expect(koppelingen([acc('mark', 'Mark Visser')], { planning: ['Mark B', 'Mark V'], pm: [] }).get('mark')!.rijen).toEqual(['Mark B', 'Mark V'])
  })

  it('telt een voornaam die twee accounts hebben voor geen van beiden', () => {
    expect(k.get('patrick')).toEqual({ rijen: [], projectmanager: false, dubbel: ['Patrick de Vries'] })
    expect(k.get('patrick2')).toEqual({ rijen: [], projectmanager: false, dubbel: ['Patrick Smit'] })
  })

  it('zegt in woorden wat iemand op Planning mag', () => {
    expect(opPlanning(accounts[0]!, k.get('benno')!)).toBe('MT · Projectmanager')
    expect(opPlanning(accounts[1]!, k.get('tess')!)).toBe('Eigen rij: Tess')
    expect(opPlanning(accounts[2]!, k.get('dimitry')!)).toBe('Projectmanager')
    expect(opPlanning(accounts[5]!, k.get('hugo')!)).toBe('Kijkt mee')
    expect(opPlanning(acc('x', 'Lotte'), { rijen: ['Lotte'], projectmanager: true, dubbel: [] })).toBe('Projectmanager · Eigen rij: Lotte')
    expect(opPlanning(acc('m', 'Mark'), { rijen: ['Mark B', 'Mark V'], projectmanager: false, dubbel: [] })).toBe('Eigen rijen: Mark B, Mark V')
  })

  it('noemt namen op de lijsten zonder account met die voornaam, zoals een typefout', () => {
    expect(zonderAccount(accounts, LIJSTEN)).toEqual([
      { naam: 'Lotte', waar: ['Planning'] },
      { naam: 'Dimitri', waar: ['Planning'] },
      { naam: 'Carlo', waar: ['Projectmanager'] },
    ])
    expect(zonderAccount(accounts, { planning: ['Carlo'], pm: ['Carlo'] })).toEqual([{ naam: 'Carlo', waar: ['Planning', 'Projectmanager'] }])
  })
})
