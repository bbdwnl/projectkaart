import type { Account, Naamkoppeling } from './types'

// Accounts (beslissingen 60 en 61): wie met een eigen BBDW-adres heeft ingelogd, en van wie de namen op de lijst Planning
// zijn. Die koppeling kiest het MT onder Instellingen → Accounts; zo herkent de app op Planning je eigen rij. Rechten geeft
// zij niet: plannen mag iedereen (beslissing 63). De naam van het account doet er niet toe: "N. Starmans" kan de rij
// "Nuria" hebben.

export interface Lijsten { planning: readonly string[], pm: readonly string[] }

/** De namen op de lijst Planning, elk één keer en zonder spaties eromheen. */
export const planningnamen = (planning: readonly string[]) => [...new Set(planning.map(n => n.trim()).filter(Boolean))]

/**
 * De rijen onder Wie is wie op Planning: de namen op de lijst, en daarna de koppelingen aan een naam die op geen lijst
 * (meer) staat (over), zodat het MT ze kan opruimen. Een naam die alleen op de lijst Projectmanager staat, hoort hier niet:
 * die koppeling bleef over van voor beslissing 63 en komt van pas als hij ook op Planning komt (naamVoorPlanning).
 */
export function koppelrijen(l: Lijsten, koppelingen: readonly Naamkoppeling[]): { naam: string, over: boolean }[] {
  const namen = planningnamen(l.planning)
  const op = new Set([...namen, ...l.pm.map(n => n.trim())])
  return [...namen.map(naam => ({ naam, over: false })), ...koppelingen.filter(k => !op.has(k.naam)).map(k => ({ naam: k.naam, over: true }))]
}

/**
 * Onder welke naam een account op Planning komt als het MT hem onder Mensen toevoegt: de naam waaraan hij al gekoppeld
 * is (bijvoorbeeld op de lijst Projectmanager, zodat één koppeling voor allebei geldt), anders de naam van het account
 * zelf, zodat de namen gelijk zijn. Het MT mag hem daarna nog korter maken.
 */
export function naamVoorPlanning(a: Account, koppelingen: readonly Naamkoppeling[]): string {
  return koppelingen.find(k => k.profiel_id === a.id)?.naam ?? a.naam?.trim() ?? ''
}

/** De namen die aan dit account gekoppeld zijn. */
export const namenVan = (koppelingen: readonly Naamkoppeling[], id: string | null | undefined) =>
  new Set(id ? koppelingen.filter(k => k.profiel_id === id).map(k => k.naam) : [])

/** De rol, en welke rij op Planning van dit account is: "MT", "Medewerker · rij Nuria". */
export function rolEnRij(a: Account, koppelingen: readonly Naamkoppeling[], planning: readonly string[]): string {
  const mijn = namenVan(koppelingen, a.id)
  const rijen = planningnamen(planning).filter(n => mijn.has(n))
  return [a.rol === 'mt' ? 'MT' : 'Medewerker', ...(rijen.length ? [`rij ${rijen.join(' en ')}`] : [])].join(' · ')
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
