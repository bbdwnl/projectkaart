import type { Account } from './types'
import { voornaamKlein } from './inplannen'

// Accounts (beslissing 60): wie met een eigen BBDW-adres heeft ingelogd, en hoe zijn naam hem aan de lijsten Planning
// en Projectmanager koppelt. Precies zoals de database (planning_ik en planning_pm): op voornaam, zonder op
// hoofdletters te letten, en alleen als geen ander account dezelfde voornaam heeft. Zo ziet het MT een typefout.

export interface Koppeling {
  /** De rijen op Planning (de namen zoals ze in de lijst staan) met dezelfde voornaam: daar plant hij zelf. */
  rijen: string[]
  /** Staat in de lijst Projectmanager: plant overal, zoals het MT. */
  projectmanager: boolean
  /** De namen van andere accounts met dezelfde voornaam: dan telt de voornaam voor geen van beiden. */
  dubbel: string[]
}

export interface Lijsten { planning: readonly string[], pm: readonly string[] }

/** Per account (op id) wat zijn naam hem op Planning oplevert. */
export function koppelingen(accounts: readonly Account[], lijsten: Lijsten): Map<string, Koppeling> {
  return new Map(accounts.map((a) => {
    const vn = voornaamKlein(a.naam)
    if (!vn) return [a.id, { rijen: [], projectmanager: false, dubbel: [] }]
    const dubbel = accounts.filter(b => b.id !== a.id && voornaamKlein(b.naam) === vn).map(b => b.naam!)
    const telt = !dubbel.length
    return [a.id, {
      rijen: telt ? lijsten.planning.filter(n => voornaamKlein(n) === vn) : [],
      projectmanager: telt && lijsten.pm.some(n => voornaamKlein(n) === vn),
      dubbel,
    }]
  }))
}

/** In woorden: MT, Projectmanager, Eigen rij: Tess; of Kijkt mee. */
export function opPlanning(a: Account, k: Koppeling): string {
  const delen = [
    ...(a.rol === 'mt' ? ['MT'] : []),
    ...(k.projectmanager ? ['Projectmanager'] : []),
    ...(k.rijen.length ? [`${k.rijen.length > 1 ? 'Eigen rijen' : 'Eigen rij'}: ${k.rijen.join(', ')}`] : []),
  ]
  return delen.length ? delen.join(' · ') : 'Kijkt mee'
}

/**
 * De namen op de lijsten Planning en Projectmanager waarvan nog niemand met die voornaam een account heeft: nog nooit
 * ingelogd, of een typefout (in de lijst of in de naam van het account). In de volgorde van de lijsten.
 */
export function zonderAccount(accounts: readonly Account[], lijsten: Lijsten): { naam: string, waar: ('Planning' | 'Projectmanager')[] }[] {
  const bekend = new Set(accounts.map(a => voornaamKlein(a.naam)).filter(Boolean))
  const uit: { naam: string, waar: ('Planning' | 'Projectmanager')[] }[] = []
  const voeg = (naam: string, waar: 'Planning' | 'Projectmanager') => {
    const vn = voornaamKlein(naam)
    if (!vn || bekend.has(vn)) return
    const er = uit.find(x => voornaamKlein(x.naam) === vn)
    if (er) {
      if (!er.waar.includes(waar)) er.waar.push(waar)
    } else uit.push({ naam: naam.trim(), waar: [waar] })
  }
  for (const n of lijsten.planning) voeg(n, 'Planning')
  for (const n of lijsten.pm) voeg(n, 'Projectmanager')
  return uit
}
