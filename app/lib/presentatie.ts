// Presentatiemodus (beslissing 53): het projectenoverzicht op de monitor van de afdeling. Hier staat wat geen scherm
// nodig heeft: de instellingen en de voorinstellingen, het passend maken op het scherm, en wat er getoond wordt.
// Ontwerp: docs/superpowers/specs/2026-12-04-presentatiemodus-design.md

/** De fasen op het scherm: de kolommen van Projecten. Leads staan er niet op. */
export type SchermFase = 'haalbaarheid' | 'ontwikkeling' | 'uitvoering' | 'nazorg'
export const SCHERM_FASEN: SchermFase[] = ['haalbaarheid', 'ontwikkeling', 'uitvoering', 'nazorg']

/** Om de hoeveel minuten het scherm ververst. */
export const VERVERS_KEUZES = [15, 30, 60] as const
const WEERGAVEN = ['kolommen', 'vertrekbord'] as const

/** Wat het scherm toont. Per apparaat bewaard in een cookie. */
export interface Presentatie {
  weergave: typeof WEERGAVEN[number]
  /** Meer per project: plaats, mensen, aantallen en de volgende mijlpaal. */
  details: boolean
  /** Rechts: komende mijlpalen, aandachtspunten en acties te laat. */
  zijbalk: boolean
  donker: boolean
  klok: boolean
  ververs: typeof VERVERS_KEUZES[number]
  fasen: Record<SchermFase, boolean>
}

export const PRESENTATIE_STANDAARD: Presentatie = {
  weergave: 'kolommen',
  details: false,
  zijbalk: false,
  donker: false,
  klok: true,
  ververs: 30,
  fasen: { haalbaarheid: true, ontwikkeling: true, uitvoering: true, nazorg: true },
}

export type VoorinstellingId = 'basis' | 'extra' | 'creatief'
type Gezet = Pick<Presentatie, 'weergave' | 'details' | 'zijbalk' | 'donker'>

/** Een voorinstelling zet weergave, details, zijbalk en donker in één keer. Klok, verversen en fasen blijven staan. */
export const VOORINSTELLINGEN: { id: VoorinstellingId, naam: string, uitleg: string, zet: Gezet }[] = [
  { id: 'basis', naam: 'Basis', uitleg: 'De vier fasen met de projecten als tegels.', zet: { weergave: 'kolommen', details: false, zijbalk: false, donker: false } },
  { id: 'extra', naam: 'Extra info', uitleg: 'Meer per project, en rechts de mijlpalen, aandachtspunten en acties te laat.', zet: { weergave: 'kolommen', details: true, zijbalk: true, donker: false } },
  { id: 'creatief', naam: 'Creatief', uitleg: 'Een donker vertrekbord, op volgorde van de eerstvolgende mijlpaal.', zet: { weergave: 'vertrekbord', details: true, zijbalk: false, donker: true } },
]

const kopie = <T>(o: T): T => JSON.parse(JSON.stringify(o))

/** Neemt alleen bekende sleutels met het juiste type over: een oude of kapotte cookie breekt niets. */
function samenvoegen(basis: Record<string, unknown>, extra: unknown): void {
  if (!extra || typeof extra !== 'object') return
  for (const [k, v] of Object.entries(extra as Record<string, unknown>)) {
    if (!(k in basis)) continue
    const b = basis[k]
    if (b && typeof b === 'object' && v && typeof v === 'object') samenvoegen(b as Record<string, unknown>, v)
    else if (typeof b === typeof v) basis[k] = v
  }
}

export function leesPresentatie(bewaard: unknown): Presentatie {
  const p = kopie(PRESENTATIE_STANDAARD)
  let bron = bewaard
  if (typeof bron === 'string') {
    try { bron = JSON.parse(bron) } catch { bron = null }
  }
  samenvoegen(p as unknown as Record<string, unknown>, bron)
  if (!WEERGAVEN.includes(p.weergave)) p.weergave = PRESENTATIE_STANDAARD.weergave
  if (!VERVERS_KEUZES.includes(p.ververs)) p.ververs = PRESENTATIE_STANDAARD.ververs
  // Een scherm zonder fasen is leeg: dan liever alles.
  if (!SCHERM_FASEN.some(f => p.fasen[f])) p.fasen = kopie(PRESENTATIE_STANDAARD.fasen)
  return p
}

/** De voorinstelling die nu aan staat, of 'aangepast' als je ervan afweek. */
export function voorinstellingVan(p: Presentatie): VoorinstellingId | 'aangepast' {
  return VOORINSTELLINGEN.find(v => (Object.keys(v.zet) as (keyof Gezet)[]).every(k => p[k] === v.zet[k]))?.id ?? 'aangepast'
}

export function metVoorinstelling(p: Presentatie, id: VoorinstellingId): Presentatie {
  return { ...kopie(p), ...VOORINSTELLINGEN.find(v => v.id === id)!.zet }
}
