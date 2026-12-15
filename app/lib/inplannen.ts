import type { Blok, IsoDatum, Werkweek } from './types'
import { naarDatum, naarIso } from './datum'

// Planning (beslissing 56): wie wanneer aan welk project werkt. Alles rekent in werkuren op één as zonder weekend: een
// werkdag is 8 uur (ochtend 8–12, middag 13–17), en moment = werkdag × 8 + uur. Zo is een blok van drie dagen één
// stuk dat over het weekend doorloopt, en zijn invullen, tussenvoegen en knippen gewoon rekenen met getallen.
//
// Een wijziging is wat er opgeslagen (bewaar) en weggehaald (weg) moet worden. omkeren geeft de wijziging die hem
// terugdraait: daarop draait Ongedaan maken.

export const UREN_PER_DAG = 8
export const UREN_PER_DAGDEEL = 4
export const UREN_PER_WEEK = 5 * UREN_PER_DAG
/** Ma ochtend, ma middag, … vr middag: de tien dagdelen van een werkweek (Werkweek.vrij). */
export const DAGDELEN = ['ma', 'di', 'wo', 'do', 'vr'].flatMap(d => [`${d} ochtend`, `${d} middag`])
/** Het begin en het eind van elk werkuur van de dag. */
export const BEGINTIJD = ['8:00', '9:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00']
export const EINDTIJD = ['9:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00']
/** Wat je aan een project doet: de keuzes bij Wat in het venster. Iets anders typ je zelf (beslissing 58). */
export const WERKSOORTEN = ['Vlekkenplan', 'Look en Feel', 'Adviesplattegrond', 'VO', 'DO', 'UO']
/** Meer uren in één blok laat de database niet toe (een jaar werk). */
export const MAX_UREN = 2000

export type Manier = 'invullen' | 'tussenvoegen'
/** Van moment tot moment (het eind telt niet mee). */
export type Stuk = [number, number]
/** hoofd: de blokken die de gebruiker zelf aanraakt; de rest schuift mee. Alleen voor de geschiedenis (beslissing 65). */
export interface Wijziging { bewaar: Blok[], weg: string[], hoofd: string[] }
/** Een wijziging die plaats() voorstelt, met wat het venster erover zegt. */
export interface Voorstel extends Wijziging {
  /** De stukken die het nieuwe (of verplaatste) werk krijgt. */
  stukken: Stuk[]
  /** Hoeveel bestaande blokken opschuiven. */
  opgeschoven: number
  /** Het eind van wat het laatst opschoof, of van het nieuwe werk. */
  laatste: number
}
/** Werk om in te plannen: nieuw, of een bestaand blok (id) op een nieuwe plek. */
export interface Plaatsing {
  id?: string
  persoon: string
  project_id: string | null
  notitie: string | null
  vanaf: number
  uren: number
}

// ---------- de as ----------

/** Maandag 1 januari 2024 is werkdag 0. */
const NUL = Date.UTC(2024, 0, 1)
const DAG = 864e5

/** Het nummer van een werkdag; zaterdag en zondag tellen als de maandag erna. */
export function werkdagNr(d: Date): number {
  const n = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - NUL) / DAG)
  const week = Math.floor(n / 7)
  return week * 5 + Math.min(n - week * 7, 5)
}

/** De datum van een werkdag (lokaal, om middernacht). */
export function werkdag(nr: number): Date {
  const week = Math.floor(nr / 5)
  const u = new Date(NUL + (week * 7 + nr - week * 5) * DAG)
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate())
}

/** Het moment van een dag en een werkuur (0–7). Een dag in het weekend wordt maandag 8:00. */
export function moment(d: Date, uur = 0): number {
  const weekend = d.getDay() === 0 || d.getDay() === 6
  return werkdagNr(d) * UREN_PER_DAG + (weekend ? 0 : uur)
}

/** De dag en het werkuur van een moment. */
export function plek(m: number): { dag: Date, uur: number } {
  const nr = Math.floor(m / UREN_PER_DAG)
  return { dag: werkdag(nr), uur: m - nr * UREN_PER_DAG }
}

export const begin = (b: Pick<Blok, 'van' | 'van_uur'>) => moment(naarDatum(b.van)!, b.van_uur)
export const einde = (b: Pick<Blok, 'van' | 'van_uur' | 'uren'>) => begin(b) + b.uren

type ZonderPlek = Omit<Blok, 'van' | 'van_uur' | 'uren' | 'tot'> & Partial<Pick<Blok, 'van' | 'van_uur' | 'uren' | 'tot'>>
/** Het blok op een plek: van start, zoveel uur. tot rekent hier ook, zodat het scherm klopt vóór de database antwoordt. */
export function metPlek(b: ZonderPlek, start: number, uren: number): Blok {
  const s = plek(start)
  return { ...b, van: naarIso(s.dag), van_uur: s.uur, uren, tot: naarIso(plek(start + uren - 1).dag) }
}

// ---------- rekenen ----------

/** Vanaf een moment zoveel uur in de vrije tijd, om de bezette stukken heen. */
export function vulIn(bezet: Stuk[], vanaf: number, uren: number): Stuk[] {
  const uit: Stuk[] = []
  let t = vanaf
  let rest = uren
  for (const [s, e] of bezet.filter(([, e]) => e > vanaf).sort((a, b) => a[0] - b[0])) {
    if (rest <= 0) break
    if (s > t) {
      const n = Math.min(rest, s - t)
      uit.push([t, t + n])
      rest -= n
    }
    t = Math.max(t, e)
  }
  if (rest > 0) uit.push([t, t + rest])
  return uit
}

const vanPersoon = (alle: Blok[], persoon: string, behalve?: string) => alle.filter(b => b.persoon === persoon && b.id !== behalve)
const stukVan = (b: Blok): Stuk => [begin(b), einde(b)]

/** Heeft de persoon op dat moment al iets staan (behalve het blok zelf)? */
export function botst(alle: Blok[], p: Pick<Plaatsing, 'id' | 'persoon' | 'vanaf' | 'uren'>): boolean {
  return vanPersoon(alle, p.persoon, p.id).some(b => begin(b) < p.vanaf + p.uren && einde(b) > p.vanaf)
}

/**
 * Plant werk in. Invullen: het werk vult de vrije uren vanaf het moment, om wat er staat heen. Tussenvoegen: het werk
 * begint precies op het moment, en wat in de weg staat schuift op tot het past (een gat verderop vangt het op).
 * Afwezig schuift nooit; opgeschoven werk loopt eromheen. Laat je los midden in een blok, dan blijft het stuk ervoor
 * staan en schuift de rest op. Een bestaand blok (p.id) houdt zijn id in het eerste stuk.
 */
export function plaats(alle: Blok[], p: Plaatsing, manier: Manier, maakId: () => string): Voorstel {
  const mijn = vanPersoon(alle, p.persoon, p.id)
  const werk = { persoon: p.persoon, project_id: p.project_id, notitie: p.notitie }
  const nieuwWerk = (stukken: Stuk[]) => stukken.map(([s, e], i) => metPlek({ ...werk, id: i === 0 && p.id ? p.id : maakId() }, s, e - s))

  if (manier === 'invullen' || !botst(alle, p)) {
    const stukken = vulIn(mijn.map(stukVan), p.vanaf, p.uren)
    const bewaar = nieuwWerk(stukken)
    return { bewaar, weg: [], hoofd: bewaar.map(b => b.id), stukken, opgeschoven: 0, laatste: stukken.at(-1)![1] }
  }

  const vast: Stuk[] = []
  const bewaar: Blok[] = []
  const schuif: { b: Blok, wens: number, uren: number, rest: boolean }[] = []
  for (const b of mijn) {
    const [s, e] = stukVan(b)
    if (b.project_id === null || e <= p.vanaf) vast.push([s, e])
    else if (s < p.vanaf) {
      vast.push([s, p.vanaf])
      bewaar.push(metPlek(b, s, p.vanaf - s))
      schuif.push({ b, wens: p.vanaf, uren: e - p.vanaf, rest: true })
    } else schuif.push({ b, wens: s, uren: b.uren, rest: false })
  }
  const stukken = vulIn(vast, p.vanaf, p.uren)
  const werkNu = nieuwWerk(stukken)
  bewaar.push(...werkNu)
  vast.push(...stukken)
  let tot = stukken.at(-1)![1]
  let laatste = tot
  const geschoven = new Set<string>()
  for (const x of schuif.sort((a, b) => a.wens - b.wens)) {
    if (!x.rest && x.wens >= tot) {
      // Staat niet in de weg: blijft liggen.
      vast.push([x.wens, x.wens + x.uren])
      tot = Math.max(tot, x.wens + x.uren)
      continue
    }
    const nieuw = vulIn(vast, Math.max(tot, x.wens), x.uren)
    bewaar.push(...nieuw.map(([s, e], i) => metPlek({ ...x.b, id: i === 0 && !x.rest ? x.b.id : maakId() }, s, e - s)))
    vast.push(...nieuw)
    tot = laatste = nieuw.at(-1)![1]
    geschoven.add(x.b.id)
  }
  return { bewaar, weg: [], hoofd: werkNu.map(b => b.id), stukken, opgeschoven: geschoven.size, laatste }
}

/** Knipt een blok op een moment in twee; op de rand of erbuiten gebeurt er niets. */
export function knip(b: Blok, op: number, maakId: () => string): Wijziging {
  const [s, e] = stukVan(b)
  if (op <= s || op >= e) return { bewaar: [], weg: [], hoofd: [] }
  const rest = metPlek({ ...b, id: maakId() }, op, e - op)
  return { bewaar: [metPlek(b, s, op - s), rest], weg: [], hoofd: [b.id, rest.id] }
}

/**
 * Hoe lang een blok mag worden: tot het volgende blok van dezelfde persoon. Overlapt dat volgende blok al (door een
 * wijziging van iemand anders), dan houdt het blok in elk geval zijn eigen lengte.
 */
export function ruimte(alle: Blok[], b: Blok): number {
  const s = begin(b)
  const volgende = vanPersoon(alle, b.persoon, b.id).map(begin).filter(x => x > s)
  return Math.max(1, b.uren, Math.min(MAX_UREN, ...volgende.map(x => x - s)))
}

/** De wijziging die w terugdraait, gegeven de blokken van vóór w. */
export function omkeren(alle: Blok[], w: Wijziging): Wijziging {
  const oud = new Map(alle.map(b => [b.id, b]))
  return {
    bewaar: [...w.bewaar.map(b => oud.get(b.id)), ...w.weg.map(id => oud.get(id))].filter((b): b is Blok => !!b),
    weg: w.bewaar.filter(b => !oud.has(b.id)).map(b => b.id),
    hoofd: w.hoofd,
  }
}

export function metWijziging(alle: Blok[], w: Pick<Wijziging, 'bewaar' | 'weg'>): Blok[] {
  const anders = new Set([...w.weg, ...w.bewaar.map(b => b.id)])
  return [...alle.filter(b => !anders.has(b.id)), ...w.bewaar]
}

/**
 * Iedereen plant (beslissing 63): heeft een ander intussen iets gewijzigd of weggehaald van wat ik met `gedaan` deed? Dan
 * kan het niet meer ongedaan, want dat zou zijn werk terugdraaien. Geeft het blok zoals het nu is, 'weg', of null als
 * alles nog is zoals ik het achterliet. Een blok buiten de geladen dagen (bereik) is niet te zien en telt niet.
 */
export function intussen(nu: Blok[], gedaan: Pick<Wijziging, 'bewaar' | 'weg'>, bereik: { van: IsoDatum, tot: IsoDatum }): Blok | 'weg' | null {
  const er = new Map(nu.map(b => [b.id, b]))
  for (const b of gedaan.bewaar) {
    const c = er.get(b.id)
    if (c ? PLANVELDEN.some(v => (c[v] ?? null) !== (b[v] ?? null)) : b.van <= bereik.tot && b.tot >= bereik.van) return c ?? 'weg'
  }
  return gedaan.weg.map(id => er.get(id)).find(b => !!b) ?? null
}
const PLANVELDEN = ['persoon', 'project_id', 'van', 'van_uur', 'uren', 'notitie'] as const

/** Blokken die elkaar overlappen (twee mensen planden tegelijk) komen onder elkaar: per blok de baan. */
export function banen(blokken: Blok[]): { baan: Map<string, number>, aantal: number } {
  const eindes: number[] = []
  const baan = new Map<string, number>()
  for (const b of [...blokken].sort((x, y) => begin(x) - begin(y) || y.uren - x.uren)) {
    let i = eindes.findIndex(e => e <= begin(b))
    if (i < 0) i = eindes.push(0) - 1
    eindes[i] = einde(b)
    baan.set(b.id, i)
  }
  return { baan, aantal: Math.max(1, eindes.length) }
}

// ---------- de werkweek: uren en vaste vrije dagdelen (beslissing 57) ----------

/** De werkweek van iemand: wat het MT instelde, anders 40 uur zonder vrije dagdelen. */
export function werkweekVan(weken: Werkweek[], naam: string): Werkweek {
  return weken.find(w => w.naam.toLowerCase() === naam.toLowerCase()) ?? { naam, uren: UREN_PER_WEEK, vrij: [] }
}

/** De vaste vrije tijd in een periode, als aaneengesloten stukken (vr middag en ma ochtend lopen in elkaar over). */
export function vrijeTijd(vrij: number[], van: number, tot: number): Stuk[] {
  const dagdelen = [...new Set(vrij)].filter(i => i >= 0 && i < 10).sort((a, b) => a - b)
  // Alles vrij kan niet (dan is er nooit plek): dan telt het niet.
  if (!dagdelen.length || dagdelen.length >= 10) return []
  const uit: Stuk[] = []
  for (let week = maandagVan(Math.floor(van / UREN_PER_DAG)); week * UREN_PER_DAG < tot; week += 5) {
    for (const i of dagdelen) {
      const s = Math.max(van, (week + Math.floor(i / 2)) * UREN_PER_DAG + (i % 2) * UREN_PER_DAGDEEL)
      const e = Math.min(tot, (week + Math.floor(i / 2)) * UREN_PER_DAG + (i % 2 + 1) * UREN_PER_DAGDEEL)
      if (e <= s) continue
      const vorig = uit.at(-1)
      if (vorig && vorig[1] === s) vorig[1] = e
      else uit.push([s, e])
    }
  }
  return uit
}

/**
 * De vaste vrije tijd als blokken zonder project, zodat invullen, tussenvoegen en rekken er net zo omheen gaan als om
 * afwezig. Ze zijn er alleen in de app (vrij: true) en komen nooit in een wijziging terecht.
 */
export function vrijeBlokken(persoon: string, stukken: Stuk[]): Blok[] {
  return stukken.map(([s, e]) => ({ ...metPlek({ id: `vrij:${persoon}:${s}`, persoon, project_id: null, notitie: 'Vrij' }, s, e - s), vrij: true }))
}

/**
 * Uren van een persoon in een periode: aan projecten, afwezig, en wat er beschikbaar is. Beschikbaar is de werktijd
 * buiten de vaste vrije dagdelen en buiten afwezig, naar rato van de uren die buiten de vrije dagdelen nog over zijn
 * (32 uur met één vrij dagdeel is 32 van de 36; 20 uur en twee dagen vrij is de helft van drie dagen). Afwezig op een
 * vast vrij dagdeel telt niet dubbel. Zo kloppen ook maanden met vier of vijf vrijdagen precies. Geef alleen echte
 * blokken mee (niet de vrije).
 */
export function bezetting(alle: Blok[], persoon: string, van: number, tot: number, week: Pick<Werkweek, 'uren' | 'vrij'> = { uren: UREN_PER_WEEK, vrij: [] }) {
  const vrij = vrijeTijd(week.vrij, van, tot)
  const inVrij = (s: number, e: number) => vrij.reduce((n, [a, z]) => n + Math.max(0, Math.min(e, z) - Math.max(s, a)), 0)
  let gepland = 0
  let afwezig = 0
  for (const b of vanPersoon(alle, persoon)) {
    if (b.vrij) continue
    const s = Math.max(begin(b), van)
    const e = Math.min(einde(b), tot)
    if (e <= s) continue
    if (b.project_id === null) afwezig += e - s - inVrij(s, e)
    else gepland += e - s
  }
  const buitenVrij = UREN_PER_WEEK - (vrij.length ? new Set(week.vrij).size * UREN_PER_DAGDEEL : 0)
  const deel = Math.min(1, week.uren / buitenVrij)
  return { gepland, afwezig, beschikbaar: Math.max(0, Math.round((tot - van - inVrij(van, tot) - afwezig) * deel)) }
}

// ---------- in woorden ----------

/** Het weeknummer (ISO, zoals in de agenda): de week met de eerste donderdag van het jaar is week 1. */
export function weekNr(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7))
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / DAG + 1) / 7)
}

/** De maandag van de week van een werkdag. */
export const maandagVan = (nr: number) => nr - (((nr % 5) + 5) % 5)

/** De werkdagen van de maand waarin een datum valt: de eerste (als werkdagnummer) en hoeveel het er zijn. */
export function maandVan(d: Date): { eerste: number, dagen: number } {
  const eerste = werkdagNr(new Date(d.getFullYear(), d.getMonth(), 1))
  return { eerste, dagen: werkdagNr(new Date(d.getFullYear(), d.getMonth() + 1, 1)) - eerste }
}

const DAGNAAM = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za']
const MAAND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const MAANDNAAM = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december']
/** "december 2026" */
export const maandTekst = (d: Date) => `${MAANDNAAM[d.getMonth()]} ${d.getFullYear()}`
/** "di 8 dec" */
export const dagTekst = (d: Date) => `${DAGNAAM[d.getDay()]} ${d.getDate()} ${MAAND[d.getMonth()]}`

/** "1 dag", "3 dagdelen", "5 uur". */
export function duur(uren: number): string {
  if (uren % UREN_PER_DAG === 0) return uren === UREN_PER_DAG ? '1 dag' : `${uren / UREN_PER_DAG} dagen`
  if (uren % UREN_PER_DAGDEEL === 0) return uren === UREN_PER_DAGDEEL ? '1 dagdeel' : `${uren / UREN_PER_DAGDEEL} dagdelen`
  return uren === 1 ? '1 uur' : `${uren} uur`
}

/** "do 10 dec middag" of "do 10 dec 14:00". */
export function beginTekst(m: number): string {
  const { dag, uur } = plek(m)
  return `${dagTekst(dag)} ${uur === 0 ? 'ochtend' : uur === UREN_PER_DAGDEEL ? 'middag' : BEGINTIJD[uur]}`
}

/** "ma 7 dec, ochtend", "ma 7 dec, 9:00–11:00", "ma 7 dec ochtend t/m wo 9 dec middag". */
export function periode(start: number, eind: number): string {
  const a = plek(start)
  const z = plek(eind - 1)
  if (a.dag.getTime() === z.dag.getTime()) {
    const deel = a.uur === 0 && z.uur === 7 ? 'hele dag' : a.uur === 0 && z.uur === 3 ? 'ochtend' : a.uur === 4 && z.uur === 7 ? 'middag' : `${BEGINTIJD[a.uur]}–${EINDTIJD[z.uur]}`
    return `${dagTekst(a.dag)}, ${deel}`
  }
  const eindTekst = z.uur === 7 ? `t/m ${dagTekst(z.dag)} middag` : z.uur === 3 ? `t/m ${dagTekst(z.dag)} ochtend` : `tot ${dagTekst(z.dag)} ${EINDTIJD[z.uur]}`
  return `${beginTekst(start)} ${eindTekst}`
}
