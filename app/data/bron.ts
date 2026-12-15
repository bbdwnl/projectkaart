import type { Account, Naamkoppeling, Actie, ActieWijziging, Blok, BlokInvoer, IsoDatum, Feedback, NieuweFeedback, Adres, Discipline, DisciplineWijziging, ProjectDiscipline, Controlepunt, ControlepuntWijziging, Deellink, Dossierfoto, Plek, Tekening, Fase, Financien, Leverancier, LeverancierWijziging, NieuweLeverancier, NieuwProject, ProjectLeverancier, LogRegel, Opmerking, PlanLogRegel, Project, ProjectWijziging, Taak, TaakWijziging, Uitzondering, UitzonderingStatus } from '~/lib/types'
import type { ExternAntwoord } from '~/lib/deellink'

/** Waar de gegevens vandaan komen: Supabase (bron-supabase.ts). De schermen praten alleen met deze interface. */
export interface Bron {
  projecten(): Promise<Project[]>
  project(slug: string): Promise<Project | null>
  /** Alle taken, of die van één project. */
  taken(projectId?: string): Promise<Taak[]>
  uitzonderingen(): Promise<Uitzondering[]>
  /** null: geen gegevens, of geen rechten (alleen het MT ziet financiën). */
  financien(projectId: string): Promise<Financien | null>
  logboek(projectId: string, limiet?: number): Promise<LogRegel[]>
  bewaarProject(id: string, wijziging: ProjectWijziging): Promise<Project>
  /** Een nieuw project: een lead, of een lopend project in zijn fase. */
  nieuwProject(invoer: NieuwProject): Promise<Project>
  /** Maakt de taakregel aan als die er nog niet is. */
  bewaarStandaardtaak(projectId: string, lijst: Fase, sleutel: string, wijziging: TaakWijziging): Promise<Taak>
  bewaarTaak(taakId: string, wijziging: TaakWijziging): Promise<Taak>
  /** Een groep standaardtaken in één keer weghalen of terugzetten; maakt de regels aan die er nog niet zijn. */
  zetWeggehaald(projectId: string, lijst: Fase, sleutels: string[], weggehaald: boolean): Promise<Taak[]>
  voegUitzonderingToe(projectId: string, invoer: NieuweUitzondering): Promise<{ taak: Taak, uitzondering: Uitzondering }>
  verwijderTaak(taakId: string): Promise<void>
  /** De opmerkingen bij de taken van één project, oudste eerst. */
  opmerkingen(projectId: string): Promise<Opmerking[]>
  /** Wie en wanneer vult de bron in (de ingelogde gebruiker). */
  plaatsOpmerking(taakId: string, tekst: string): Promise<Opmerking>
  zetUitzonderingStatus(id: string, status: UitzonderingStatus): Promise<void>

  /** De tekeningen van één project, of van alle projecten. */
  tekeningen(projectId?: string): Promise<Tekening[]>
  uploadTekening(projectId: string, bestand: Blob, naam: string): Promise<Tekening>
  hernoemTekening(id: string, naam: string): Promise<Tekening>
  /** Lukt niet zolang er aandachtspunten op de tekening staan. */
  verwijderTekening(tekening: Tekening): Promise<void>
  /** Een adres waar de viewer de pdf kan ophalen (tijdelijk geldig). */
  tekeningUrl(tekening: Tekening): Promise<string>

  /** De leveranciers die op dit project werken; zonder project: alle leveranciers. */
  leveranciers(projectId?: string): Promise<Leverancier[]>
  /** De globale lijst: te kiezen op elk project. */
  globaleLeveranciers(): Promise<Leverancier[]>
  /** Welke leverancier op welk project werkt, over alle projecten. */
  koppelingen(): Promise<ProjectLeverancier[]>
  /** Maakt een leverancier en zet hem op dit project (of op geen, vanuit Instellingen); met globaal ook in de globale lijst. */
  nieuweLeverancier(projectId: string | null, invoer: NieuweLeverancier): Promise<Leverancier>
  /** Zet een leverancier uit de globale lijst op dit project. */
  koppelLeverancier(projectId: string, leverancierId: string): Promise<void>
  /** Haalt hem van dit project; een leverancier buiten de globale lijst die nergens meer staat, is daarna weg. Lukt niet zolang er aandachtspunten naar verwijzen. */
  ontkoppelLeverancier(projectId: string, leverancier: Leverancier): Promise<void>
  /** Naam, vak, of in/uit de globale lijst. */
  wijzigLeverancier(id: string, wijziging: LeverancierWijziging): Promise<Leverancier>
  /** Helemaal weg; lukt alleen als hij op geen enkel project staat. */
  verwijderLeverancier(id: string): Promise<void>
  /** Per discipline de leverancier en het contact van dit project. */
  disciplines(projectId: string): Promise<ProjectDiscipline[]>
  /** Leverancier en contact van één discipline; de leverancier moet op het project staan. */
  bewaarDiscipline(projectId: string, discipline: Discipline, wijziging: DisciplineWijziging): Promise<ProjectDiscipline>

  /** De keuzelijsten onder Instellingen: één rij per lijst. Ontbreekt een rij, dan geldt de standaard uit de code. */
  instellingen(): Promise<InstellingRij[]>
  /** Alleen het MT. Wie en wanneer vult de database in. */
  bewaarInstelling(sleutel: string, waarde: unknown): Promise<InstellingRij>
  /** Terug naar de standaard uit de code (alleen het MT). */
  wisInstelling(sleutel: string): Promise<void>

  /** Feedback uit de knop rechtsonder. Alleen het MT kan hem lezen, dus er komt niets terug. */
  stuurFeedback(invoer: NieuweFeedback): Promise<void>
  /** Alle feedback, de nieuwste eerst. Alleen het MT krijgt iets terug (RLS). */
  feedback(): Promise<Feedback[]>
  /** Afgehandeld, of weer open. Alleen het MT. */
  zetFeedbackAfgehandeld(id: string, afgehandeld: boolean): Promise<Feedback>

  /** De acties uit het overleg van één project, of van alle projecten; oudste eerst. */
  acties(projectId?: string): Promise<Actie[]>
  nieuweActie(projectId: string, wijziging?: ActieWijziging): Promise<Actie>
  bewaarActie(id: string, wijziging: ActieWijziging): Promise<Actie>
  verwijderActie(id: string): Promise<void>
  /** Planning: de blokken die de periode raken (van en tot als datum, tot en met). */
  planning(van: IsoDatum, tot: IsoDatum): Promise<Blok[]>
  /** Planning: blokken opslaan (nieuw of gewijzigd) en weghalen, in één keer. Iedere medewerker mag dat (beslissing 63). */
  wijzigPlanning(w: { bewaar: BlokInvoer[], weg: string[], hoofd: string[] }): Promise<void>
  /** Planning: wie wat wanneer wijzigde, hoogstens twee maanden terug (beslissing 65). */
  planningGeschiedenis(): Promise<PlanLogRegel[]>

  /** Accounts: wie met een eigen BBDW-adres heeft ingelogd, met naam, e-mailadres en rol (beslissing 60). */
  accounts(): Promise<Account[]>
  /** Accounts: de naam van een account verbeteren (alleen het MT; uniek, minstens twee tekens). */
  wijzigAccountnaam(id: string, naam: string): Promise<Account>
  /** Accounts: van wie elke naam op de lijst Planning is (beslissing 61). */
  naamkoppelingen(): Promise<Naamkoppeling[]>
  /** Accounts: een naam van de lijsten aan een account koppelen, of (null) de koppeling weghalen. Alleen het MT. */
  koppelNaam(naam: string, profielId: string | null): Promise<void>

  /** De e-mailadressen van actiehouders. */
  adressen(): Promise<Adres[]>
  bewaarAdres(naam: string, email: string | null): Promise<void>

  /**
   * Live bijwerken: roept bij aan als iemand anders iets wijzigt in deze tabellen (met projectId: alleen van dat
   * project). Geeft een functie terug om te stoppen.
   */
  luister(wat: Luister[], bij: () => void): () => void

  /** De aandachtspunten van één project, of van alle projecten. */
  controlepunten(projectId?: string): Promise<Controlepunt[]>
  /** Adressen waarop de browser de foto's kan tonen, per pad. Tijdelijk geldig. */
  fotoUrls(paden: string[]): Promise<Record<string, string>>
  voegControlepuntToe(projectId: string, invoer: NieuwControlepunt): Promise<Controlepunt>
  /** Opgelost of weer open, of een (andere) leverancier. */
  bewaarControlepunt(id: string, wijziging: ControlepuntWijziging): Promise<Controlepunt>
  verwijderControlepunt(punt: Controlepunt): Promise<void>

  /** Het fotodossier van één project, nieuwste eerst. */
  dossierfotos(projectId: string): Promise<Dossierfoto[]>
  /** Adressen waarop de browser de foto's uit het fotodossier kan tonen, per pad. Tijdelijk geldig. */
  dossierfotoUrls(paden: string[]): Promise<Record<string, string>>
  /** foto: al verkleind tot een jpg (utils/foto.ts). Een lege titel wordt null. */
  voegDossierfotoToe(projectId: string, invoer: { titel: string | null, foto: Blob }): Promise<Dossierfoto>
  bewaarDossierfoto(id: string, titel: string | null): Promise<Dossierfoto>
  verwijderDossierfoto(foto: Dossierfoto): Promise<void>

  /** De links voor leveranciers, nieuwste eerst. */
  deellinks(): Promise<Deellink[]>
  /** Een nieuwe link voor deze leverancier: een maand geldig, met een code van vijf cijfers. Alleen met open punten. */
  maakDeellink(leverancierId: string): Promise<Deellink>
  /** De link gaat meteen dicht. */
  trekDeellinkIn(id: string): Promise<Deellink>
  /** De pagina van de leverancier, zonder account: wat er open staat, alleen met de juiste code. */
  externeInhoud(token: string, code: string): Promise<ExternAntwoord>
  /** Een tijdelijk adres van een tekening op die pagina (met de juiste code). */
  externeTekeningUrl(token: string, code: string, tekeningId: string): Promise<string>
  /** De leverancier vinkt op zijn pagina een open punt af als opgelost, of draait dat terug. BbDW tekent daarna af. */
  meldGereed(token: string, code: string, puntId: string, gereed: boolean): Promise<void>
}

export interface InstellingRij { sleutel: string, waarde: unknown, gewijzigd_door: string | null, gewijzigd_op: string }

export interface Luister {
  tabel: 'projecten' | 'taken' | 'opmerkingen' | 'acties' | 'controlepunten' | 'project_leveranciers' | 'project_disciplines' | 'tekeningen' | 'dossierfotos' | 'instellingen' | 'planning'
  projectId?: string
}

export interface NieuwControlepunt {
  /** Optioneel: kan ook later in de lijst. */
  leverancierId: string | null
  notitie: string
  /** Al verkleind tot een jpg (utils/foto.ts). */
  foto: Blob
  /** Optioneel: de plek op een tekening. */
  plek?: Plek | null
}

export interface NieuweUitzondering {
  /** Een bestaande uit de catalogus, of een nieuwe titel. */
  uitzonderingId?: string
  nieuweTitel?: string
  fase: Fase
  deadline: string | null
}

export class BronFout extends Error {}
