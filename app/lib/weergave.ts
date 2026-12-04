/** Wat iemand op de projectkaart wil zien. Per apparaat bewaard in een cookie. */

export const TABS = ['proces', 'taken', 'acties', 'controle', 'fotodossier', 'details'] as const
export type Tab = typeof TABS[number]

export interface Weergave {
  tab: Tab
  kop: { stoplicht: boolean, planningstrook: boolean }
  taken: {
    eerstDit: boolean
    compact: boolean
    kolommen: { eigenaar: boolean, deadline: boolean, akkoord: boolean, document: boolean }
  }
  proces: { flow: boolean, tijdlijn: boolean, datums: boolean }
  details: { gegevens: boolean, leveranciers: boolean, tekeningen: boolean, geld: boolean, logboek: boolean }
}

export const WEERGAVE_STANDAARD: Weergave = {
  tab: 'proces',
  kop: { stoplicht: true, planningstrook: false },
  taken: { eerstDit: false, compact: false, kolommen: { eigenaar: true, deadline: true, akkoord: true, document: true } },
  proces: { flow: true, tijdlijn: true, datums: true },
  details: { gegevens: true, leveranciers: true, tekeningen: true, geld: true, logboek: true },
}

const kopie = <T>(o: T): T => JSON.parse(JSON.stringify(o))

/**
 * Neemt alleen bekende sleutels met het juiste type over: een oude of kapotte cookie breekt niets. Een groep (object)
 * wordt alleen met een groep samengevoegd; staat er null, een lijst of een losse waarde op die plek, dan blijft de
 * standaard staan (typeof null is ook 'object': zonder deze regel verving null de hele groep).
 */
export function samenvoegen(basis: Record<string, unknown>, extra: unknown): void {
  if (!extra || typeof extra !== 'object') return
  for (const [k, v] of Object.entries(extra as Record<string, unknown>)) {
    if (!(k in basis)) continue
    const b = basis[k]
    if (b && typeof b === 'object') {
      if (v && typeof v === 'object' && !Array.isArray(v)) samenvoegen(b as Record<string, unknown>, v)
    } else if (typeof b === typeof v) basis[k] = v
  }
}

export function leesWeergave(bewaard: unknown): Weergave {
  const w = kopie(WEERGAVE_STANDAARD)
  let bron = bewaard
  if (typeof bron === 'string') {
    try { bron = JSON.parse(bron) } catch { bron = null }
  }
  samenvoegen(w as unknown as Record<string, unknown>, bron)
  if (!TABS.includes(w.tab)) w.tab = 'proces'
  return w
}

export const standaardWeergave = (tab: Tab = 'proces'): Weergave => ({ ...kopie(WEERGAVE_STANDAARD), tab })

/** Kolommen van de takenlijst, in volgorde, met hun breedte. */
export const KOLOMMEN: { id: string, breedte: string, schakelbaar?: keyof Weergave['taken']['kolommen'] }[] = [
  { id: 'stand', breedte: '86px' },
  { id: 'taak', breedte: 'minmax(0,1fr)' },
  { id: 'eigenaar', breedte: '104px', schakelbaar: 'eigenaar' },
  { id: 'deadline', breedte: '116px', schakelbaar: 'deadline' },
  { id: 'akkoord', breedte: '62px', schakelbaar: 'akkoord' },
  { id: 'document', breedte: '186px', schakelbaar: 'document' },
  // Op een aanraakscherm breder (main.css): de keuzelijst heeft daar een letter van 16px.
  { id: 'status', breedte: 'var(--kol-status,128px)' },
  { id: 'knop', breedte: '32px' },
]

export function kolomSjabloon(w: Weergave): string {
  return KOLOMMEN.filter(k => !k.schakelbaar || w.taken.kolommen[k.schakelbaar]).map(k => k.breedte).join(' ')
}
