import { reactive } from 'vue'
import type { Discipline, Fase, ProjectDatums, Rol, Soort, Subfase, Werkweek } from './types'

// De keuzelijsten hieronder zijn de standaard. Onder Instellingen past het MT ze aan; de app zet die versie er na het
// inloggen overheen (pasToe in instellingen.ts). Daarom reactive: elk scherm volgt een wijziging vanzelf.

export interface FaseInfo {
  id: Fase
  naam: string
  /** Wie in deze fase verantwoordelijk is; in ontwikkeling twee rollen samen (beslissing 67). */
  rollen: Rol[]
  wat: string
  /** Eigen kleur, onder Instellingen aan te passen (hex). Uitvoering groen, nazorg rood. */
  kleur: string
}

/** De procesflow van BBDW, van lead tot nazorg (uit het prototype). */
export const FASEN: FaseInfo[] = reactive<FaseInfo[]>([
  { id: 'lead', naam: 'Lead', rollen: ['am'], wat: 'Kans in beeld', kleur: '#6b6b6b' },
  { id: 'haalbaarheid', naam: 'Haalbaarheid', rollen: ['am'], wat: 'SO / VO', kleur: '#6ba4b8' },
  { id: 'ontwikkeling', naam: 'Ontwikkeling', rollen: ['po', 'pm'], wat: 'Voorbereiding & inkoop', kleur: '#d6a461' },
  { id: 'uitvoering', naam: 'Uitvoering', rollen: ['pm'], wat: 'Bouwvoorbereiding, casco & afbouw', kleur: '#4caf50' },
  { id: 'nazorg', naam: 'Nazorg', rollen: ['pm'], wat: 'Actielijst tot afronding', kleur: '#e53935' },
])

export const faseInfo = (f: Fase): FaseInfo => FASEN.find(x => x.id === f)!
/** De kleur van een fase, zoals die onder Instellingen staat. */
export const faseKleur = (f: Fase): string => faseInfo(f).kleur
export const faseIndex = (f: Fase): number => FASEN.findIndex(x => x.id === f)

/** De codes zijn de kolommen in de database en blijven: am is de adviseur, pm de projectleider (beslissing 67). */
export const ROLLEN: Record<Rol, { kort: string, naam: string }> = reactive({
  am: { kort: 'ADV', naam: 'Adviseur' },
  po: { kort: 'PO', naam: 'Projectontwikkelaar' },
  pm: { kort: 'PL', naam: 'Projectleider' },
  opzichter: { kort: 'Opzichter', naam: 'Opzichter' },
})
/** De rollen van een fase, kort: 'ADV', of 'PO + PL'. */
export const rollenKort = (f: Fase): string => faseInfo(f).rollen.map(r => ROLLEN[r].kort).join(' + ')

/** Wie welke rol kan hebben (standaard: de mensen uit het prototype). */
export const MENSEN: Record<Rol, string[]> = reactive({
  am: ['Benno', 'Jeroen', 'Michiel', 'Peter'],
  po: ['Benno', 'Michiel'],
  pm: ['Benno', 'Carlo', 'Dimitry', 'Michiel', 'Patrick'],
  opzichter: ['Carlo', 'Heino', 'Hugo'],
})
/** Wie eigenaar van een taak of actiehouder kan zijn. */
export const EIGENAREN: string[] = reactive(['Michiel', 'Benno', 'Jeroen', 'Peter', 'Ad', 'Patrick', 'Dimitry', 'Carlo', 'Heino', 'Hugo', 'Architect', 'Adviseur', 'Aannemer', 'Leverancier'])

export const DATUMVELDEN: { veld: keyof ProjectDatums, naam: string, kort: string }[] = [
  { veld: 'datum_casco', naam: 'Start casco', kort: 'Start casco' },
  { veld: 'datum_voorbereiding', naam: 'Start voorbereiding', kort: 'Voorbereiding' },
  { veld: 'datum_inkoop', naam: 'Inkoop gereed', kort: 'Inkoop gereed' },
  { veld: 'datum_afbouw', naam: 'Start afbouw', kort: 'Start afbouw' },
  { veld: 'datum_oplevering', naam: 'Oplevering', kort: 'Oplevering' },
]

/**
 * Welke harde datums bij een fase horen, voor de tijdlijn op de kaart.
 * De mijlpaal van de fase is de datum waar de overdracht naartoe werkt; uitvoering heeft daarnaast de start van het casco.
 */
export const DATUM_BIJ_FASE: Partial<Record<Fase, (keyof ProjectDatums)[]>> = {
  haalbaarheid: ['datum_voorbereiding'],
  ontwikkeling: ['datum_inkoop'],
  uitvoering: ['datum_casco', 'datum_afbouw'],
  nazorg: ['datum_oplevering'],
}

/**
 * De prognose van vroeger: drie verwachte datums tijdens lead en haalbaarheid, vervallen met beslissing 55. De kolommen
 * staan nog in de database; de app leest en schrijft ze niet meer. Alleen het logboek gebruikt de namen, voor oude regels.
 */
export const PROGNOSEVELDEN: { veld: string, naam: string }[] = [
  { veld: 'prognose_casco', naam: 'Start casco' },
  { veld: 'prognose_afbouw', naam: 'Start afbouw' },
  { veld: 'prognose_oplevering', naam: 'Oplevering' },
]

/** Waar elke fase naartoe werkt: de mijlpaal in de standzin en de planning. */
export const MIJLPAAL: Record<Fase, { naam: string, veld: keyof ProjectDatums } | null> = {
  lead: null,
  haalbaarheid: { naam: 'start voorbereiding', veld: 'datum_voorbereiding' },
  ontwikkeling: { naam: 'inkoop gereed', veld: 'datum_inkoop' },
  uitvoering: { naam: 'start afbouw', veld: 'datum_afbouw' },
  nazorg: { naam: 'oplevering', veld: 'datum_oplevering' },
}

/**
 * Wat er bij elke overdracht klaar moet zijn (de procesflow van het prototype).
 * Elke eis leidt zijn stand af uit taken ('lijst:sleutel'); er is geen harde gate.
 */
export interface Eis { titel: string, taken: string[] }
export const EISEN: Record<Fase, { kop: string, items: Eis[] }> = reactive({
  lead: { kop: 'Overdracht', items: [
    { titel: 'Betaalde opdracht', taken: ['lead:betaalde_opdracht'] },
    { titel: 'Analyse risico\'s & kansen', taken: ['lead:risico'] },
  ] },
  haalbaarheid: { kop: 'Overdracht', items: [
    { titel: 'Duidelijke scope', taken: ['haalbaarheid:scope'] },
    { titel: 'Opdracht', taken: ['haalbaarheid:opdracht'] },
    { titel: 'VO', taken: ['haalbaarheid:vo_tekening'] },
    { titel: 'Stakeholderoverzicht', taken: ['haalbaarheid:stakeholders_vo'] },
    { titel: 'Financieel haalbaar', taken: ['haalbaarheid:fin_haalbaar'] },
  ] },
  ontwikkeling: { kop: 'Overdracht', items: [
    { titel: 'DO', taken: ['ontwikkeling:do_casco', 'ontwikkeling:do_installaties', 'ontwikkeling:do_afbouw'] },
    { titel: 'Vergunning', taken: ['ontwikkeling:vergunningsset'] },
    { titel: 'Opdracht casco aannemer', taken: ['ontwikkeling:casco_aanbesteding'] },
    { titel: 'Definitieve STIKO met onderleggers', taken: ['ontwikkeling:elementenbegroting'] },
  ] },
  uitvoering: { kop: 'Tijdens uitvoering', items: [
    { titel: 'Uitvoeringsset', taken: ['uitvoering:uitvoeringsset'] },
    { titel: 'Inkoop afbouw vóór start afbouw', taken: ['uitvoering:inkoop_afbouw'] },
    { titel: 'Documenten in SharePoint EXTERN', taken: ['uitvoering:sp_extern'] },
    { titel: 'Bewaking meer- en minderwerk', taken: ['uitvoering:meerminder'] },
  ] },
  nazorg: { kop: 'Nazorg', items: [
    { titel: 'Opleverpunten < 3 weken opgelost', taken: ['nazorg:opleverpunten'] },
    { titel: 'Financiële afhandeling < 6 weken', taken: ['nazorg:fin_afhandeling'] },
  ] },
})

export const SUBFASEN: { id: Subfase, naam: string }[] = reactive([
  { id: 'so', naam: 'SO' },
  { id: 'vo', naam: 'Ontwikkeling VO' },
])

/** Wie buddy kan zijn bij een project (uit het prototype). */
export const BUDDIES: string[] = reactive(['Michiel', 'Benno', 'Ad', 'Jeroen', 'Peter'])
/** Wie je inplant op Planning: de tekenaars en interieur (beslissing 56). Het MT vult de lijst onder Instellingen. */
export const PLANMENSEN: string[] = reactive([])
/** Hoeveel uur zij per week werken en welke dagdelen vast vrij zijn (beslissing 57). Wie er niet in staat: 40 uur. */
export const WERKWEKEN: Werkweek[] = reactive([])

/** De vaste disciplines in de uitvoering, elk met één leverancier (uit het prototype). */
export const DISCIPLINES: { id: Discipline, naam: string }[] = reactive([
  { id: 'casco', naam: 'Casco / hoofdaannemer' },
  { id: 'sloop', naam: 'Sloop' },
  { id: 'w', naam: 'Installaties W (werktuigbouwkundig)' },
  { id: 'e', naam: 'Installaties E (elektrotechnisch)' },
  { id: 'klimaat', naam: 'Klimaat / luchtbehandeling' },
  { id: 'lift', naam: 'Lift' },
  { id: 'zon', naam: 'Zonnepanelen' },
  { id: 'wanden', naam: 'Wanden & plafonds' },
  { id: 'vloeren', naam: 'Vloeren' },
  { id: 'kozijnen', naam: 'Kozijnen, deuren & glas' },
  { id: 'schilder', naam: 'Schilderwerk' },
  { id: 'sanitair', naam: 'Sanitair & tegelwerk' },
  { id: 'brand', naam: 'Brandwerende voorzieningen' },
  { id: 'terrein', naam: 'Terrein & riolering' },
  { id: 'overig', naam: 'Overig' },
])

export const SOORTEN: { id: Soort, naam: string }[] = reactive([
  { id: 'adv', naam: 'Alleen adviseur' },
  { id: 'ont', naam: 'Ontwerp & coördinatie' },
  { id: 'tk', naam: 'Turnkey afbouw' },
])
