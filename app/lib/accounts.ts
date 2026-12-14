import type { Account, Naamkoppeling } from './types'

// Accounts (beslissingen 60 en 61): wie met een eigen BBDW-adres heeft ingelogd, en van wie de namen op de lijsten
// Planning en Projectmanager zijn. Die koppeling kiest het MT onder Instellingen → Accounts; zij geeft de rechten op
// Planning, precies zoals de database (planning_ik en planning_pm). De naam van het account doet daarvoor niet mee:
// "N. Starmans" kan de rij "Nuria" hebben.

export type Lijst = 'Planning' | 'Projectmanager'
export interface Lijsten { planning: readonly string[], pm: readonly string[] }
export interface Lijstnaam { naam: string, waar: Lijst[] }

/** De namen op de lijsten, elk één keer en zonder spaties eromheen, in de volgorde van de lijsten (eerst Planning). */
export function lijstnamen(l: Lijsten): Lijstnaam[] {
  const uit: Lijstnaam[] = []
  const voeg = (ruw: string, waar: Lijst) => {
    const naam = ruw.trim()
    if (!naam) return
    const er = uit.find(x => x.naam === naam)
    if (!er) uit.push({ naam, waar: [waar] })
    else if (!er.waar.includes(waar)) er.waar.push(waar)
  }
  for (const n of l.planning) voeg(n, 'Planning')
  for (const n of l.pm) voeg(n, 'Projectmanager')
  return uit
}

/**
 * De rijen onder Wie is wie op Planning: de namen op de lijsten, en daarna de koppelingen aan een naam die op geen lijst
 * (meer) staat (waar is dan leeg). Die geven geen rechten, maar komen terug als de naam weer op een lijst komt.
 */
export function koppelrijen(l: Lijsten, koppelingen: readonly Naamkoppeling[]): Lijstnaam[] {
  const namen = lijstnamen(l)
  const op = new Set(namen.map(n => n.naam))
  return [...namen, ...koppelingen.filter(k => !op.has(k.naam)).map(k => ({ naam: k.naam, waar: [] }))]
}

/** De namen die aan dit account gekoppeld zijn. */
export const namenVan = (koppelingen: readonly Naamkoppeling[], id: string | null | undefined) =>
  new Set(id ? koppelingen.filter(k => k.profiel_id === id).map(k => k.naam) : [])

export interface OpPlanning {
  /** De rijen op Planning die aan hem gekoppeld zijn: daar plant hij zelf. */
  rijen: string[]
  /** Een naam uit de lijst Projectmanager is aan hem gekoppeld: plant overal, zoals het MT. */
  projectmanager: boolean
}

/** Wat de koppelingen dit account op Planning geven. */
export function opPlanningVan(id: string, koppelingen: readonly Naamkoppeling[], l: Lijsten): OpPlanning {
  const namen = namenVan(koppelingen, id)
  return {
    rijen: [...new Set(l.planning.map(n => n.trim()))].filter(n => namen.has(n)),
    projectmanager: l.pm.some(n => namen.has(n.trim())),
  }
}

/** In woorden: MT, Projectmanager, Eigen rij: Nuria; of Kijkt mee. */
export function opPlanning(a: Account, k: OpPlanning): string {
  const delen = [
    ...(a.rol === 'mt' ? ['MT'] : []),
    ...(k.projectmanager ? ['Projectmanager'] : []),
    ...(k.rijen.length ? [`${k.rijen.length > 1 ? 'Eigen rijen' : 'Eigen rij'}: ${k.rijen.join(', ')}`] : []),
  ]
  return delen.length ? delen.join(' · ') : 'Kijkt mee'
}

/** Kleine letters zonder accenten: Núria → nuria. */
const plat = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
/** De woorden van een naam, zonder punten: "N. Starmans" → n, starmans. */
const woorden = (s: string | null | undefined) => plat(s ?? '').split(/[\s.]+/).filter(Boolean)
/** De woorden voor de @: "nuria.starmans@bbdw.nl" → nuria, starmans. */
const mailwoorden = (email: string) => plat(email.split('@')[0] ?? '').split(/[._\-+]+/).filter(Boolean)

/**
 * Een voorstel per naam die nog niet gekoppeld is: het enige account dat nog aan geen van deze namen hangt en waarvan de voornaam,
 * of het eerste woord van het e-mailadres, gelijk is aan de voornaam op de lijst; is er zo geen, dan het enige met
 * alleen een voorletter die past ("N. Starmans" bij Nuria; zonder naam: n.starmans@). Twee kandidaten, of één account
 * voor twee namen: dan geen voorstel. Het MT neemt een voorstel over of kiest zelf.
 */
export function voorstellen(namen: readonly string[], accounts: readonly Account[], koppelingen: readonly Naamkoppeling[]): Map<string, Account> {
  // Een koppeling aan een naam die van de lijsten is gehaald, telt niet: dat account is vrij voor de nieuwe naam.
  const bezet = new Set(koppelingen.filter(k => namen.includes(k.naam)).map(k => k.profiel_id))
  const gekoppeld = new Set(koppelingen.map(k => k.naam))
  const vrij = accounts.filter(a => !bezet.has(a.id))
  const uit = new Map<string, Account>()
  for (const naam of namen) {
    const v = woorden(naam)[0]
    if (gekoppeld.has(naam) || !v) continue
    const voluit = vrij.filter(a => woorden(a.naam)[0] === v || mailwoorden(a.email)[0] === v)
    const letter = vrij.filter((a) => {
      const w = woorden(a.naam)[0]
      const m = mailwoorden(a.email)[0]
      // Een andere voornaam voluit is een ander; zonder naam telt de voorletter van het e-mailadres.
      return w ? w.length === 1 && w === v[0] : m?.length === 1 && m === v[0]
    })
    const keus = voluit.length ? voluit : letter
    if (keus.length === 1) uit.set(naam, keus[0]!)
  }
  const keren = new Map<string, number>()
  for (const a of uit.values()) keren.set(a.id, (keren.get(a.id) ?? 0) + 1)
  for (const [naam, a] of uit) if (keren.get(a.id)! > 1) uit.delete(naam)
  return uit
}
