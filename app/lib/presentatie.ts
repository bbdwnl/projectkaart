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

// ---------- Passend op het scherm ----------
// Niets scrolt op een scherm aan de muur. De pagina zet één lettergrootte (schaal × 16px) en alle maten staan in em;
// deze functies rekenen uit hoe groot die schaal kan zijn.

/** Maten in pixels bij schaal 1 (lettergrootte 16px). */
export interface KolomMaten {
  tegelBreed: number
  tegelHoog: number
  /** Tussen twee tegels, in beide richtingen. */
  tussen: number
  /** De kop van een fase. */
  kopHoog: number
  /** Tussen twee fasen. */
  faseTussen: number
  min: number
  max: number
}
/** De maten van de opmaak in main.css (blok presentatie): wijzigt de opmaak, dan hier ook. */
export const KOLOM_MATEN: Record<'basis' | 'details', KolomMaten> = {
  basis: { tegelBreed: 250, tegelHoog: 74, tussen: 10, kopHoog: 58, faseTussen: 22, min: 0.55, max: 2.6 },
  details: { tegelBreed: 280, tegelHoog: 132, tussen: 10, kopHoog: 58, faseTussen: 22, min: 0.55, max: 2.6 },
}

export interface KolomIndeling {
  schaal: number
  /** Hoeveel tegels er onder elkaar passen. */
  rijen: number
  /** Per fase: hoeveel kolommen tegels. Een lege fase houdt er één. */
  kolommen: number[]
}

/**
 * De grootste schaal waarbij alle tegels op het scherm passen. aantallen: de projecten per fase; breedte en hoogte:
 * de ruimte voor de fasen, in pixels. Een fase met veel projecten krijgt meer kolommen tegels. Past het ook bij de
 * kleinste schaal niet, dan die schaal: liever een scherm dat net niet past dan een letter die niemand leest.
 */
export function pasKolommen(aantallen: number[], breedte: number, hoogte: number, m: KolomMaten): KolomIndeling {
  const bij = (s: number) => {
    const rijen = Math.floor((hoogte - m.kopHoog * s) / ((m.tegelHoog + m.tussen) * s))
    const kolommen = aantallen.map(n => Math.max(1, Math.ceil(n / Math.max(1, rijen))))
    const nodig = kolommen.reduce((a, b) => a + b, 0) * (m.tegelBreed + m.tussen) * s + Math.max(0, kolommen.length - 1) * m.faseTussen * s
    return { rijen, kolommen, nodig }
  }
  // Van groot naar klein in stappen van 0,02. Hele stappen tellen (i / 50), zodat de schaal precies twee decimalen
  // heeft en de controle met dezelfde waarde rekent als wat terugkomt.
  for (let i = Math.round(m.max * 50); i >= Math.round(m.min * 50); i--) {
    const s = i / 50
    const { rijen, kolommen, nodig } = bij(s)
    if (rijen >= 1 && nodig <= breedte) return { schaal: s, rijen, kolommen }
  }
  const { rijen, kolommen } = bij(m.min)
  return { schaal: m.min, rijen: Math.max(1, rijen), kolommen }
}

export interface BordMaten { rijHoog: number, kopHoog: number, min: number, max: number }
export const BORD_MATEN: BordMaten = { rijHoog: 44, kopHoog: 64, min: 0.7, max: 2.4 }

export interface BordIndeling { schaal: number, perPagina: number, paginas: number }

/**
 * Het vertrekbord: de grootste schaal waarbij alle regels passen. Wordt de letter daarmee kleiner dan de ondergrens,
 * dan de ondergrens, met zoveel regels per pagina als er dan passen.
 */
export function pasBord(aantal: number, hoogte: number, m: BordMaten): BordIndeling {
  const schaal = Math.min(m.max, hoogte / (m.kopHoog + aantal * m.rijHoog))
  if (schaal >= m.min) return { schaal, perPagina: aantal, paginas: 1 }
  const perPagina = Math.max(1, Math.floor((hoogte - m.kopHoog * m.min) / (m.rijHoog * m.min)))
  return { schaal: m.min, perPagina, paginas: Math.ceil(aantal / perPagina) }
}
