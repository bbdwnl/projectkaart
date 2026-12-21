import type { InjectionKey } from 'vue'
import type { NieuwControlepunt, NieuweUitzondering } from '~/data/bron'
import type { Actie, ActieWijziging, Discipline, DisciplineWijziging, ProjectDiscipline, Controlepunt, ControlepuntWijziging, Dossierfoto, Plek, Tekening, Fase, Financien, Leverancier, NieuweLeverancier, Licht, LogRegel, Opmerking, Project, ProjectWijziging, Taak, TaakWijziging, Uitzondering } from '~/lib/types'
import { FASEN } from '~/lib/fasen'
import { OPEN_LICHTEN, standZin, takenVan, telling, volgendeMijlpaal, weggehaaldVan, type TaakRegel, type WeggehaaldeTaak } from '~/lib/stoplicht'
import { aantalPerUitzondering, bereiktFase } from '~/lib/uitzonderingen'
import { leegTaak } from '~/lib/taak'
import { vandaag } from '~/lib/datum'
import { GEEN_PLEK } from '~/lib/types'
import { nummerPerProject } from '~/lib/controle'

export type Filter = 'open' | 'klaar' | 'alles' | 'telaat' | 'letop'

/** Past een stand in het filter? Open = te laat, let op en open. */
export const pastInFilter = (l: Licht, f: Filter) => f === 'alles' || (f === 'open' ? OPEN_LICHTEN.includes(l) : f === l)

const kopie = <T>(o: T): T => JSON.parse(JSON.stringify(o))

function maakKaart(slug: string) {
  const bron = useBron()
  const { toon } = useToast()
  const nu = vandaag()

  const project = ref<Project | null>(null)
  const taken = ref<Taak[]>([])
  /** De opmerkingen bij de taken, oudste eerst. */
  const opmerkingen = ref<Opmerking[]>([])
  const catalogus = ref<Uitzondering[]>([])
  const gebruik = ref(new Map<string, number>())
  const projecten = ref<Pick<Project, 'id' | 'fase'>[]>([])
  const financien = ref<Financien | null>(null)
  const logboek = ref<LogRegel[]>([])
  /** De leveranciers op dit project, en de globale lijst om uit te kiezen. */
  const leveranciers = ref<Leverancier[]>([])
  const globaleLeveranciers = ref<Leverancier[]>([])
  const controlepunten = ref<Controlepunt[]>([])
  const dossierfotos = ref<Dossierfoto[]>([])
  /** Per discipline de leverancier en het contact. */
  const disciplines = ref<ProjectDiscipline[]>([])
  /** De actielijst van het overleg, oudste eerst. */
  const acties = ref<Actie[]>([])
  const tekeningen = ref<Tekening[]>([])
  const stand = ref<'laden' | 'klaar' | 'niet-gevonden' | 'fout'>('laden')
  const fout = ref('')
  // Blijft staan als je van tabblad wisselt.
  const tabFase = ref<Fase>('lead')
  const filter = ref<Filter>('open')
  /** De taak waar net naartoe is gesprongen: die komt in beeld en licht even op. */
  const nadruk = ref<string | null>(null)

  /** stil: opnieuw laden zonder laadscherm (live bijwerken); dan blijft het tabblad van de fase staan. */
  async function laad(stil = false) {
    if (!stil) stand.value = 'laden'
    try {
      const p = await bron.project(slug)
      if (!p) {
        if (!stil) stand.value = 'niet-gevonden'
        return
      }
      const [t, c, f, l, alle, ps, lev, glob, cp, tek, opm, dis, act, df] = await Promise.all([
        bron.taken(p.id), bron.uitzonderingen(), bron.financien(p.id), bron.logboek(p.id), bron.taken(), bron.projecten(),
        bron.leveranciers(p.id), bron.globaleLeveranciers(), bron.controlepunten(p.id), bron.tekeningen(p.id), bron.opmerkingen(p.id),
        // Het fotodossier mag de kaart niet breken (bijvoorbeeld als de migratie er nog niet op staat): dan leeg.
        bron.disciplines(p.id), bron.acties(p.id), bron.dossierfotos(p.id).catch(() => [] as Dossierfoto[]),
      ])
      project.value = p
      taken.value = t
      opmerkingen.value = opm
      disciplines.value = dis
      acties.value = act
      catalogus.value = c
      financien.value = f
      logboek.value = l
      leveranciers.value = lev
      globaleLeveranciers.value = glob
      controlepunten.value = cp
      dossierfotos.value = df
      tekeningen.value = tek
      gebruik.value = aantalPerUitzondering(alle)
      projecten.value = ps.map(x => ({ id: x.id, fase: x.fase }))
      if (!stil) tabFase.value = p.fase
      stand.value = 'klaar'
    } catch (e) {
      if (stil) return
      fout.value = foutTekst(e)
      stand.value = 'fout'
    }
  }

  // Live: wat een ander op deze kaart wijzigt, verschijnt vanzelf.
  useLive(() => {
    const id = project.value?.id
    return id
      ? (['projecten', 'taken', 'opmerkingen', 'acties', 'controlepunten', 'project_leveranciers', 'project_disciplines', 'tekeningen', 'dossierfotos'] as const).map(tabel => ({ tabel, projectId: id }))
      : null
  }, () => laad(true))

  const regelsPerFase = computed(() => {
    const p = project.value
    if (!p) return null
    return Object.fromEntries(FASEN.map(f => [f.id, takenVan(f.id, p, taken.value, catalogus.value, nu)])) as Record<Fase, TaakRegel[]>
  })
  /** Per fase de standaardtaken die bij dit project zijn weggehaald (om terug te zetten). */
  const weggehaald = computed(() => {
    const p = project.value
    if (!p) return null
    return Object.fromEntries(FASEN.map(f => [f.id, weggehaaldVan(f.id, p, taken.value)])) as Record<Fase, WeggehaaldeTaak[]>
  })
  const huidig = computed(() => (project.value && regelsPerFase.value?.[project.value.fase]) || [])
  const lichten = computed(() => telling(huidig.value))
  const zin = computed(() => project.value ? standZin(project.value, huidig.value) : [])
  const mijlpaal = computed(() => project.value ? volgendeMijlpaal(project.value, nu) : null)
  const bereikt = (fase: Fase) => bereiktFase(projecten.value, fase)
  const vindRegel = (id: string) => regelsPerFase.value ? Object.values(regelsPerFase.value).flat().find(r => r.id === id) : undefined

  /** Spring naar een taak: juiste fase, een filter waarin hij past, uitgeklapt. */
  function gaNaar(id: string) {
    const r = vindRegel(id)
    if (!r) return
    tabFase.value = r.fase
    if (!pastInFilter(r.b.licht, filter.value)) filter.value = 'alles'
    nadruk.value = id
  }

  async function verversLog() {
    if (project.value) logboek.value = await bron.logboek(project.value.id).catch(() => logboek.value)
  }

  /** Wijzigt een taak meteen op het scherm en slaat hem op; bij een fout gaat alles terug. */
  async function wijzigTaak(regel: TaakRegel, w: TaakWijziging): Promise<boolean> {
    const p = project.value
    if (!p) return false
    const vorige = kopie(taken.value)
    const oudLicht = regel.b.licht
    const tijdelijk = `tijdelijk:${regel.id}`
    const bestaand = regel.taak && taken.value.find(t => t.id === regel.taak!.id)
    if (bestaand) Object.assign(bestaand, w)
    else if (regel.standaard) taken.value.push(leegTaak({ id: tijdelijk, project_id: p.id, fase: regel.fase, lijst: regel.fase, sleutel: regel.standaard.sleutel, ...w }))
    try {
      const opgeslagen = regel.taak
        ? await bron.bewaarTaak(regel.taak.id, w)
        : await bron.bewaarStandaardtaak(p.id, regel.fase, regel.standaard!.sleutel, w)
      const i = taken.value.findIndex(t => t.id === opgeslagen.id || t.id === tijdelijk)
      if (i >= 0) taken.value[i] = opgeslagen
      else taken.value.push(opgeslagen)
      const nieuw = vindRegel(regel.id)
      toon(nieuw && nieuw.b.licht !== oudLicht ? `Opgeslagen · ${regel.titel}: ${nieuw.b.woord.toLowerCase()}` : 'Opgeslagen · in het logboek')
      verversLog()
      return true
    } catch (e) {
      taken.value = vorige
      toon(foutTekst(e), 'fout')
      return false
    }
  }

  /**
   * Standaardtaken bij dit project weghalen (niet nodig) of terugzetten; één taak of een hele groep in één keer.
   * Meteen op het scherm; bij een fout gaat alles terug. Status, document en opmerkingen blijven bewaard.
   */
  async function zetWeggehaald(fase: Fase, sleutels: string[], weg: boolean, naam: string): Promise<boolean> {
    const p = project.value
    if (!p || !sleutels.length) return false
    const vorige = kopie(taken.value)
    for (const sleutel of sleutels) {
      const t = taken.value.find(x => x.lijst === fase && x.sleutel === sleutel)
      if (t) t.weggehaald = weg
      else taken.value.push(leegTaak({ id: `tijdelijk:${fase}:${sleutel}`, project_id: p.id, fase, lijst: fase, sleutel, weggehaald: weg }))
    }
    try {
      const opgeslagen = await bron.zetWeggehaald(p.id, fase, sleutels, weg)
      const nieuw = new Map(opgeslagen.map(t => [`${t.lijst}:${t.sleutel}`, t]))
      taken.value = taken.value.map(t => (t.lijst && t.sleutel && nieuw.get(`${t.lijst}:${t.sleutel}`)) || t)
      toon(weg ? `${naam} weggehaald bij dit project · terug te zetten onderaan de takenlijst` : `${naam} staat weer bij dit project`, 'ok', weg ? 4000 : undefined)
      verversLog()
      return true
    } catch (e) {
      taken.value = vorige
      toon(foutTekst(e), 'fout')
      return false
    }
  }

  const opmerkingenVan = (taakId: string | undefined) => (taakId ? opmerkingen.value.filter(o => o.taak_id === taakId) : [])
  /** Een opmerking bij een taak. Een standaardtaak die nog geen regel in de database heeft, krijgt die eerst. */
  async function plaatsOpmerking(regel: TaakRegel, tekst: string): Promise<boolean> {
    const p = project.value
    if (!p || !tekst.trim()) return false
    try {
      let taakId = regel.taak?.id
      if (!taakId) {
        const t = await bron.bewaarStandaardtaak(p.id, regel.fase, regel.standaard!.sleutel, {})
        if (!taken.value.some(x => x.id === t.id)) taken.value.push(t)
        taakId = t.id
      }
      opmerkingen.value = [...opmerkingen.value, await bron.plaatsOpmerking(taakId, tekst.trim())]
      toon('Opmerking geplaatst · in het logboek')
      verversLog()
      return true
    } catch (e) {
      toon(foutTekst(e), 'fout')
      return false
    }
  }

  // ---------- leveranciers per discipline ----------
  const disciplineVan = (d: Discipline) => disciplines.value.find(x => x.discipline === d)
  /** Een leverancier voor een discipline; staat hij nog niet op het project, dan komt hij er eerst bij. */
  async function kiesDiscipline(d: Discipline, leverancierId: string | null): Promise<boolean> {
    const p = project.value
    if (!p) return false
    if (leverancierId && !leveranciers.value.some(l => l.id === leverancierId)) {
      const l = globaleLeveranciers.value.find(x => x.id === leverancierId)
      if (!l || !(await koppelLeverancier(l))) return false
    }
    return bewaarDiscipline(d, { leverancier_id: leverancierId })
  }
  async function bewaarDiscipline(d: Discipline, w: DisciplineWijziging, melding = 'Opgeslagen'): Promise<boolean> {
    const p = project.value
    if (!p) return false
    try {
      const nieuw = await bron.bewaarDiscipline(p.id, d, w)
      disciplines.value = [...disciplines.value.filter(x => x.discipline !== d), nieuw]
      toon(melding)
      return true
    } catch (e) {
      toon(foutTekst(e), 'fout')
      return false
    }
  }

  // ---------- actielijst van het overleg ----------
  const openActies = computed(() => acties.value.filter(a => !a.gereed))
  async function nieuweActie(): Promise<Actie | null> {
    if (!project.value) return null
    try {
      const a = await bron.nieuweActie(project.value.id)
      acties.value = [...acties.value, a]
      return a
    } catch (e) {
      toon(foutTekst(e), 'fout')
      return null
    }
  }
  /** Meteen op het scherm; bij een fout terug. */
  async function wijzigActie(a: Actie, w: ActieWijziging): Promise<boolean> {
    const vorige = kopie(acties.value)
    acties.value = acties.value.map(x => (x.id === a.id ? { ...x, ...w } : x))
    try {
      const nieuw = await bron.bewaarActie(a.id, w)
      acties.value = acties.value.map(x => (x.id === a.id ? nieuw : x))
      toon(w.gereed === true ? 'Actie gereed' : w.gereed === false ? 'Actie weer open' : w.notitie === null ? 'Notitie weggehaald' : 'Opgeslagen')
      return true
    } catch (e) {
      acties.value = vorige
      toon(foutTekst(e), 'fout')
      return false
    }
  }
  async function verwijderActie(a: Actie) {
    const vorige = kopie(acties.value)
    acties.value = acties.value.filter(x => x.id !== a.id)
    try {
      await bron.verwijderActie(a.id)
      toon('Actie weggehaald')
    } catch (e) {
      acties.value = vorige
      toon(foutTekst(e), 'fout')
    }
  }

  async function wijzigProject(w: ProjectWijziging, melding = 'Opgeslagen · in het logboek'): Promise<boolean> {
    const p = project.value
    if (!p) return false
    const vorige = kopie(p)
    Object.assign(p, w)
    try {
      project.value = await bron.bewaarProject(p.id, w)
      if (w.fase) tabFase.value = w.fase
      toon(melding)
      verversLog()
      return true
    } catch (e) {
      project.value = vorige
      toon(foutTekst(e), 'fout')
      return false
    }
  }

  async function voegUitzonderingToe(invoer: NieuweUitzondering): Promise<Taak | null> {
    const p = project.value
    if (!p) return null
    try {
      const { taak, uitzondering } = await bron.voegUitzonderingToe(p.id, invoer)
      if (!catalogus.value.some(u => u.id === uitzondering.id)) catalogus.value.push(uitzondering)
      taken.value.push(taak)
      gebruik.value = new Map(gebruik.value).set(uitzondering.id, (gebruik.value.get(uitzondering.id) ?? 0) + 1)
      toon(`Uitzondering toegevoegd · komt nu voor in ${gebruik.value.get(uitzondering.id)} ${gebruik.value.get(uitzondering.id) === 1 ? 'project' : 'projecten'}`)
      verversLog()
      return taak
    } catch (e) {
      toon(foutTekst(e), 'fout')
      return null
    }
  }

  async function verwijderUitzondering(regel: TaakRegel) {
    if (!regel.taak) return
    const vorige = kopie(taken.value)
    taken.value = taken.value.filter(t => t.id !== regel.taak!.id)
    try {
      await bron.verwijderTaak(regel.taak.id)
      const id = regel.taak.uitzondering_id
      if (id) gebruik.value = new Map(gebruik.value).set(id, Math.max(0, (gebruik.value.get(id) ?? 1) - 1))
      toon('Uitzondering weggehaald · in het logboek')
      verversLog()
    } catch (e) {
      taken.value = vorige
      toon(foutTekst(e), 'fout')
    }
  }

  // ---------- Controle: leveranciers en aandachtspunten ----------
  const openPunten = computed(() => controlepunten.value.filter(p => !p.opgelost).length)
  /** Het nummer van een punt op de tekening en in de lijst: in volgorde van melden, vast per project. */
  const nummers = computed(() => nummerPerProject(controlepunten.value))

  /** Een pdf uploaden als tekening van dit project; de naam is de bestandsnaam zonder .pdf. */
  async function uploadTekening(bestand: File): Promise<Tekening | null> {
    if (!project.value) return null
    if (bestand.type !== 'application/pdf' && !/\.pdf$/i.test(bestand.name)) {
      toon('Kies een pdf.', 'fout')
      return null
    }
    try {
      const t = await bron.uploadTekening(project.value.id, bestand, bestand.name.replace(/\.pdf$/i, '').trim() || 'Tekening')
      tekeningen.value = [...tekeningen.value, t]
      toon(`${t.naam} staat bij de tekeningen`)
      return t
    } catch (e) {
      toon(foutTekst(e), 'fout')
      return null
    }
  }
  async function hernoemTekening(t: Tekening, naam: string) {
    try {
      const nieuw = await bron.hernoemTekening(t.id, naam)
      tekeningen.value = tekeningen.value.map(x => (x.id === t.id ? nieuw : x))
      toon('Opgeslagen')
    } catch (e) {
      toon(foutTekst(e), 'fout')
    }
  }
  async function verwijderTekening(t: Tekening) {
    try {
      await bron.verwijderTekening(t)
      tekeningen.value = tekeningen.value.filter(x => x.id !== t.id)
      toon(`${t.naam} weggehaald`)
    } catch (e) {
      toon(foutTekst(e), 'fout')
    }
  }

  const opNaam = (ls: Leverancier[]) => [...ls].sort((a, b) => a.naam.localeCompare(b.naam, 'nl'))
  const vervangIn = (ls: Leverancier[], l: Leverancier) => ls.map(x => (x.id === l.id ? l : x))

  /** Een nieuwe leverancier op dit project; met globaal ook in de globale lijst. */
  async function nieuweLeverancier(invoer: NieuweLeverancier): Promise<boolean> {
    if (!project.value) return false
    if (leveranciers.value.some(l => l.naam.trim().toLowerCase() === invoer.naam.trim().toLowerCase())) {
      toon(`${invoer.naam} staat al bij dit project.`, 'fout')
      return false
    }
    try {
      const l = await bron.nieuweLeverancier(project.value.id, invoer)
      leveranciers.value = opNaam([...leveranciers.value, l])
      if (l.globaal) globaleLeveranciers.value = opNaam([...globaleLeveranciers.value, l])
      toon(l.globaal ? `${l.naam} staat bij dit project en in de globale lijst` : `${l.naam} staat bij dit project`)
      return true
    } catch (e) {
      toon(foutTekst(e), 'fout')
      return false
    }
  }

  /** Een leverancier uit de globale lijst op dit project zetten. */
  async function koppelLeverancier(l: Leverancier): Promise<boolean> {
    if (!project.value) return false
    try {
      await bron.koppelLeverancier(project.value.id, l.id)
      leveranciers.value = opNaam([...leveranciers.value, l])
      toon(`${l.naam} staat bij dit project`)
      return true
    } catch (e) {
      toon(foutTekst(e), 'fout')
      return false
    }
  }

  async function ontkoppelLeverancier(l: Leverancier) {
    if (!project.value) return
    try {
      await bron.ontkoppelLeverancier(project.value.id, l)
      leveranciers.value = leveranciers.value.filter(x => x.id !== l.id)
      toon(l.globaal ? `${l.naam} weggehaald bij dit project · staat nog in de globale lijst` : `${l.naam} weggehaald`)
    } catch (e) {
      toon(foutTekst(e), 'fout')
    }
  }

  async function maakGlobaal(l: Leverancier) {
    try {
      const nieuw = await bron.wijzigLeverancier(l.id, { globaal: true })
      leveranciers.value = vervangIn(leveranciers.value, nieuw)
      globaleLeveranciers.value = opNaam([...globaleLeveranciers.value, nieuw])
      toon(`${l.naam} staat nu in de globale lijst`)
    } catch (e) {
      toon(foutTekst(e), 'fout')
    }
  }

  async function voegControlepuntToe(invoer: NieuwControlepunt): Promise<boolean> {
    if (!project.value) return false
    try {
      controlepunten.value = [await bron.voegControlepuntToe(project.value.id, invoer), ...controlepunten.value]
      toon('Aandachtspunt toegevoegd')
      return true
    } catch (e) {
      toon(foutTekst(e), 'fout')
      return false
    }
  }

  /** Meteen op het scherm; bij een fout terug. */
  async function wijzigPunt(punt: Controlepunt, w: ControlepuntWijziging, melding: string) {
    const vorige = kopie(punt)
    const i = controlepunten.value.findIndex(p => p.id === punt.id)
    if (i < 0) return
    controlepunten.value[i] = { ...punt, ...w }
    try {
      controlepunten.value[i] = await bron.bewaarControlepunt(punt.id, w)
      toon(melding)
    } catch (e) {
      controlepunten.value[i] = vorige
      toon(foutTekst(e), 'fout')
    }
  }
  const zetOpgelost = (punt: Controlepunt, opgelost: boolean) =>
    wijzigPunt(punt, { opgelost }, opgelost ? (punt.gereed_op ? 'Afgetekend' : 'Opgelost') : 'Weer open')
  /** De leverancier meldde het opgelost, maar het klopt niet: weer open voor hem, met de reden. */
  const keurAf = (punt: Controlepunt, reden: string) => wijzigPunt(punt, { gereed_op: null, afgekeurd_reden: reden }, 'Afgekeurd')
  const zetPlek = (punt: Controlepunt, plek: Plek | null) =>
    wijzigPunt(punt, plek ?? GEEN_PLEK, plek ? 'Plek op de tekening vastgelegd' : 'Plek weggehaald')
  const kiesLeverancier = (punt: Controlepunt, id: string | null) =>
    wijzigPunt(punt, { leverancier_id: id }, id ? `Leverancier: ${leveranciers.value.find(l => l.id === id)?.naam ?? 'gekozen'}` : 'Leverancier weggehaald')

  async function verwijderControlepunt(punt: Controlepunt) {
    try {
      await bron.verwijderControlepunt(punt)
      controlepunten.value = controlepunten.value.filter(p => p.id !== punt.id)
      toon('Aandachtspunt weggehaald')
    } catch (e) {
      toon(foutTekst(e), 'fout')
    }
  }

  // ---------- fotodossier ----------
  async function voegDossierfotoToe(foto: Blob, titel: string): Promise<boolean> {
    if (!project.value) return false
    try {
      dossierfotos.value = [await bron.voegDossierfotoToe(project.value.id, { foto, titel: titel.trim() || null }), ...dossierfotos.value]
      toon('Foto opgeslagen in het fotodossier')
      return true
    } catch (e) {
      toon(foutTekst(e), 'fout')
      return false
    }
  }

  async function wijzigDossiertitel(foto: Dossierfoto, titel: string) {
    const nieuw = titel.trim() || null
    if (nieuw === foto.titel) return
    // Meteen op het scherm; bij een fout terug.
    const zet = (f: Dossierfoto) => (dossierfotos.value = dossierfotos.value.map(x => (x.id === foto.id ? f : x)))
    zet({ ...foto, titel: nieuw })
    try {
      zet(await bron.bewaarDossierfoto(foto.id, nieuw))
      toon(nieuw ? 'Titel opgeslagen' : 'Titel weggehaald')
    } catch (e) {
      zet(foto)
      toon(foutTekst(e), 'fout')
    }
  }

  async function verwijderDossierfoto(foto: Dossierfoto) {
    try {
      await bron.verwijderDossierfoto(foto)
      dossierfotos.value = dossierfotos.value.filter(f => f.id !== foto.id)
      toon('Foto weggehaald')
    } catch (e) {
      toon(foutTekst(e), 'fout')
    }
  }

  return {
    project, taken, catalogus, gebruik, financien, logboek, leveranciers, globaleLeveranciers, controlepunten, stand, fout, nu, tabFase, filter, nadruk,
    regelsPerFase, weggehaald, zetWeggehaald, huidig, lichten, zin, mijlpaal, bereikt, openPunten,
    laad, gaNaar, wijzigTaak, wijzigProject, voegUitzonderingToe, verwijderUitzondering, opmerkingenVan, plaatsOpmerking,
    disciplines, disciplineVan, kiesDiscipline, bewaarDiscipline, acties, openActies, nieuweActie, wijzigActie, verwijderActie,
    nieuweLeverancier, koppelLeverancier, ontkoppelLeverancier, maakGlobaal, voegControlepuntToe, zetOpgelost, keurAf, kiesLeverancier, verwijderControlepunt,
    tekeningen, nummers, uploadTekening, hernoemTekening, verwijderTekening, zetPlek,
    dossierfotos, voegDossierfotoToe, wijzigDossiertitel, verwijderDossierfoto,
  }
}

export type Kaart = ReturnType<typeof maakKaart>
const SLEUTEL: InjectionKey<Kaart> = Symbol('projectkaart')

/** Op de pagina: maakt de kaart en geeft hem door aan alle onderdelen. */
export function useProjectkaart(slug: string): Kaart {
  const kaart = maakKaart(slug)
  provide(SLEUTEL, kaart)
  return kaart
}

/** In een onderdeel van de kaart. */
export function useKaart(): Kaart {
  const kaart = inject(SLEUTEL)
  if (!kaart) throw new Error('useKaart() werkt alleen binnen een projectkaart.')
  return kaart
}
