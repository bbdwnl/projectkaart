<script setup lang="ts">
import type { Blok, Naamkoppeling, Project } from '~/lib/types'
import { MENSEN, PLANMENSEN, WERKWEKEN } from '~/lib/fasen'
import { naarDatum, naarIso, plusDagen, vandaag } from '~/lib/datum'
import { namenVan } from '~/lib/accounts'
import { begin, beginTekst, bezetting, botst, dagTekst, duur, einde, knip, maandagVan, maandTekst, maandVan, metPlek, metWijziging, moment, omkeren, plaats, ruimte, UREN_PER_DAG, UREN_PER_DAGDEEL, vrijeBlokken, vrijeTijd, werkdag, werkdagNr, werkweekVan, type Stuk, type Wijziging } from '~/lib/inplannen'
import type { Gereedschap, Rij, Voorbeeld } from '~/components/inplannen/InplannenRooster.vue'
import type { Open } from '~/components/inplannen/InplannenVenster.vue'

// Planning (beslissing 56): wie van de tekenaars en interieur wanneer aan welk project werkt. Het MT sleept een project
// naar iemand en kiest in het venster hoeveel; in het rooster versleep, rek, knip en haal je blokken weg. Elke
// wijziging staat meteen op het scherm, gaat dan naar de database, en is terug te draaien (Ongedaan maken, ⌘Z).
// Iedereen kijkt mee; wat een ander wijzigt, verschijnt vanzelf.
//
// Beslissing 57: iedereen heeft een werkweek (uren, vaste vrije dagdelen; onder Instellingen) en de planning gaat om
// de vrije dagdelen heen zoals om afwezig. Wie zelf in de planning staat, zet bij zichzelf projecten in de open
// plekken en wijzigt alleen wat hij zelf plande; wat het MT plande, blijft van het MT. Naast weken ook een maand.
//
// Beslissing 59: de projectmanagers (de lijst PM onder Instellingen → Mensen) plannen precies zoals het MT.
useHead({ title: 'Planning · Projectkaart' })
const bron = useBron()
const { gebruiker } = useGebruiker()
const { toon } = useToast()
const route = useRoute()
const router = useRouter()
const nu = vandaag()

const stand = ref<'laden' | 'klaar' | 'fout'>('laden')
const fout = ref('')
const projecten = ref<Project[]>([])
const blokken = ref<Blok[]>([])
/** Wat de database zegt over plant_overal(), bij elke keer laden; null als dat niet lukte. */
const overalVolgensDb = ref<boolean | null>(null)
/** Van wie de namen op de lijsten zijn (het MT koppelt ze onder Instellingen → Accounts, beslissing 61). */
const koppelingen = ref<Naamkoppeling[]>([])
const perId = computed(() => new Map(projecten.value.map(p => [p.id, p])))

// ---------- de periode, in de adresbalk: 1 of 2 weken, of de maand ----------
type Weergave = '1' | '2' | 'maand'
const WEERGAVEN: { id: Weergave, naam: string }[] = [{ id: '1', naam: '1 week' }, { id: '2', naam: '2 weken' }, { id: 'maand', naam: 'Maand' }]
const weergave = computed<Weergave>({
  get: () => WEERGAVEN.find(w => w.id === route.query.weken)?.id ?? '2',
  set: w => zetQuery({ weken: w === '2' ? undefined : w }),
})
const maand = computed(() => weergave.value === 'maand')
/** De dag waar het om draait (week= in de adresbalk), anders vandaag: de week of de maand waarin die valt. */
const anker = computed(() => naarDatum(typeof route.query.week === 'string' ? route.query.week : null) ?? nu)
const eerste = computed(() => (maand.value ? maandVan(anker.value).eerste : maandagVan(werkdagNr(anker.value))))
const dagen = computed(() => (maand.value ? maandVan(anker.value).dagen : Number(weergave.value) * 5))
const ditIsNu = computed(() => (maand.value
  ? anker.value.getFullYear() === nu.getFullYear() && anker.value.getMonth() === nu.getMonth()
  : eerste.value === maandagVan(werkdagNr(nu))))
const eenheid = computed(() => (maand.value ? 'Maand' : 'Week'))
function verschuif(stap: -1 | 1) {
  const d = maand.value ? new Date(anker.value.getFullYear(), anker.value.getMonth() + stap, 1) : werkdag(eerste.value + stap * 5)
  zetQuery({ week: naarIso(d) })
}
function zetQuery(q: Record<string, string | undefined>) {
  const nieuw = { ...route.query, ...q }
  for (const k of Object.keys(nieuw)) if (nieuw[k] === undefined) delete nieuw[k]
  router.replace({ query: nieuw })
}
const van = computed(() => eerste.value * UREN_PER_DAG)
const tot = computed(() => (eerste.value + dagen.value) * UREN_PER_DAG)

// ---------- laden en live ----------
/**
 * De dagen waarvan we de blokken ophalen: vanaf de eerste dag in beeld tot een jaar verder (tussenvoegen kan werk ver
 * buiten beeld opschuiven).
 */
const geladen = computed(() => ({ van: naarIso(werkdag(eerste.value)), tot: naarIso(plusDagen(werkdag(eerste.value + dagen.value), 366)) }))
/**
 * Wijzigingen die nog worden opgeslagen, of net klaar zijn (klaar = tijdstip). Een herlaadbeurt die begon voordat een
 * wijziging klaar was, ziet die misschien nog niet: die legt hem er daarom zelf overheen, zodat niets even verdwijnt.
 */
const onderweg: { w: Wijziging, klaar: number | null }[] = []
let laadNr = 0
/** stil: de pagina blijft staan (verversen). meld: lukt het niet, dan een melding in plaats van stilte. */
async function laad(stil = false, meld = false) {
  const nr = ++laadNr
  if (!stil) stand.value = 'laden'
  const start = performance.now()
  try {
    const [p, opgehaald, o, k] = await Promise.all([
      bron.projecten(), bron.planning(geladen.value.van, geladen.value.tot), bron.plantOveral().catch(() => null),
      bron.naamkoppelingen().catch(() => null),
    ])
    if (nr !== laadNr) return
    overalVolgensDb.value = o
    if (k) koppelingen.value = k
    let b = opgehaald
    for (const o of onderweg) if (o.klaar === null || o.klaar > start) b = metWijziging(b, o.w)
    for (let i = onderweg.length - 1; i >= 0; i--) if (onderweg[i]!.klaar !== null && onderweg[i]!.klaar! <= start) onderweg.splice(i, 1)
    projecten.value = p
    blokken.value = b
    stand.value = 'klaar'
  } catch (e) {
    if (nr !== laadNr) return
    if (!stil) {
      fout.value = foutTekst(e)
      stand.value = 'fout'
    } else if (meld) toon(`Bijwerken lukte niet: ${foutTekst(e)}`, 'fout')
  }
}
watch([eerste, dagen], () => laad(stand.value === 'klaar', true), { immediate: true })
useLive(() => (stand.value === 'klaar' ? [{ tabel: 'planning' }, { tabel: 'projecten' }] : null), () => laad(true))

// ---------- wie ----------
const breed = ref(true)
let schermbreedte: MediaQueryList | null = null
const opBreedte = (e: MediaQueryListEvent) => (breed.value = e.matches)
onMounted(() => {
  schermbreedte = window.matchMedia('(min-width: 900px)')
  breed.value = schermbreedte.matches
  schermbreedte.addEventListener('change', opBreedte)
})
onBeforeUnmount(() => schermbreedte?.removeEventListener('change', opBreedte))
const isMt = computed(() => !!gebruiker.value?.isMt)
/** De namen op de lijsten die aan mij gekoppeld zijn: mijn rij op Planning, en of ik projectmanager ben. */
const mijnNamen = computed(() => namenVan(koppelingen.value, gebruiker.value?.id))
/**
 * Plant overal, zoals het MT: het MT en de projectmanagers (beslissing 59). De database beslist (plant_overal()); zonder
 * antwoord de schatting van de app, met dezelfde koppelingen.
 */
const overal = computed(() => overalVolgensDb.value ?? (isMt.value || MENSEN.pm.some(n => mijnNamen.value.has(n.trim()))))
const ikBen = (naam: string) => mijnNamen.value.has(naam.trim())
const rijen = computed<Rij[]>(() => {
  const namen = [...PLANMENSEN]
  for (const b of blokken.value) {
    if (!namen.includes(b.persoon) && b.persoon && begin(b) < tot.value && begin(b) + b.uren > van.value) namen.push(b.persoon)
  }
  return namen.map((n) => {
    const oud = !PLANMENSEN.includes(n)
    // Alleen een naam op de lijst is van iemand, zoals planning_ik() in de database.
    return { naam: n, oud, ik: !oud && ikBen(n) }
  })
})
/** Mijn rij, als ik zelf in de planning sta: daar plan ik zelf (beslissing 57). */
const ikNaam = computed(() => rijen.value.find(r => r.ik && !r.oud)?.naam ?? null)
/** Plannen kunnen het MT en de projectmanagers overal, en wie in de planning staat bij zichzelf; op een breed scherm. */
const bewerken = computed(() => breed.value && (overal.value || !!ikNaam.value))
const magBij = (persoon: string) => overal.value || persoon === ikNaam.value
/** Een blok wijzigen: het MT en de projectmanagers alles, ik alleen wat ik zelf plande en zij niet meer aanraakten. */
const mag = (b: Pick<Blok, 'persoon' | 'van_mt' | 'vrij'>) => !b.vrij && (overal.value || (b.persoon === ikNaam.value && !b.van_mt))

// ---------- de werkweken: uren en vaste vrije dagdelen ----------
const werkweek = (naam: string) => werkweekVan(WERKWEKEN, naam)
/** Per persoon de vaste vrije tijd, van het eerste geladen blok (of de eerste dag in beeld) tot zo ver als er blokken geladen zijn. */
const vrijeTijdPer = computed(() => {
  const vanGeladen = blokken.value.reduce((m, b) => Math.min(m, begin(b)), van.value)
  const totGeladen = moment(naarDatum(geladen.value.tot)!) + UREN_PER_DAG
  return new Map<string, Stuk[]>(rijen.value.map(r => [r.naam, vrijeTijd(werkweek(r.naam).vrij, vanGeladen, totGeladen)]))
})
/** De blokken met de vrije tijd erbij (als afwezig): daar rekenen invullen, tussenvoegen en rekken mee. */
const metVrij = computed(() => [...blokken.value, ...[...vrijeTijdPer.value].flatMap(([n, st]) => vrijeBlokken(n, st))])
const werkwekenPer = computed(() => new Map(rijen.value.map(r => [r.naam, werkweek(r.naam)])))

const zin = computed(() => {
  const t = rijen.value.filter(r => !r.oud).map(r => bezetting(blokken.value, r.naam, van.value, tot.value, werkweek(r.naam)))
  const gepland = t.reduce((s, x) => s + x.gepland, 0)
  const vrij = t.reduce((s, x) => s + Math.max(0, x.beschikbaar - x.gepland), 0)
  const wanneer = maand.value
    ? maandTekst(anker.value).replace(/^./, c => c.toUpperCase())
    : `${dagTekst(werkdag(eerste.value))} t/m ${dagTekst(werkdag(eerste.value + dagen.value - 1))}`
  return `${wanneer}: ${gepland} uur gepland, ${vrij} uur nog vrij.`
})

// ---------- wijzigen en ongedaan maken ----------
/** Een stap om terug te draaien: de omkering van wat er gebeurde. */
interface Stap { w: Wijziging, wat: string }
const terug = ref<Stap[]>([])
/** Opslaan gebeurt één voor één, in de volgorde waarin je het deed. */
let wachtrij: Promise<unknown> = Promise.resolve()
/**
 * Voert een wijziging uit: meteen op het scherm en in de lijst om terug te draaien, daarna naar de database. Lukt dat
 * niet, dan gaat het scherm terug en verdwijnt de stap weer. `ongedaan` is de stap die je terugdraait: lukt dat niet,
 * dan komt hij terug in de lijst.
 */
function voerUit(w: Wijziging, wat: string, ongedaan?: Stap) {
  if (!w.bewaar.length && !w.weg.length) return
  const stap: Stap = { w: omkeren(blokken.value, w), wat }
  blokken.value = metWijziging(blokken.value, w)
  if (ongedaan) toon(`Ongedaan gemaakt: ${wat}`)
  else {
    terug.value = [...terug.value.slice(-29), stap]
    toon(wat, 'ok', undefined, { naam: 'Ongedaan maken', doe: maakOngedaan })
  }
  const o: { w: Wijziging, klaar: number | null } = { w, klaar: null }
  onderweg.push(o)
  const opslaan = wachtrij.then(() => bron.wijzigPlanning(w))
  wachtrij = opslaan.catch(() => {})
  opslaan.then(
    () => { o.klaar = performance.now() },
    (e) => {
      onderweg.splice(onderweg.indexOf(o), 1)
      blokken.value = metWijziging(blokken.value, stap.w)
      terug.value = ongedaan ? [...terug.value, ongedaan] : terug.value.filter(s => s !== stap)
      toon(foutTekst(e), 'fout')
      laad(true)
    },
  )
}
function maakOngedaan() {
  const laatste = terug.value.at(-1)
  if (!laatste) return
  terug.value = terug.value.slice(0, -1)
  // Heeft het MT of een projectmanager intussen iets van deze stap gewijzigd, dan is hij niet meer van mij om terug te draaien.
  const nu = new Map(blokken.value.map(b => [b.id, b]))
  if ([...laatste.w.weg, ...laatste.w.bewaar.map(b => b.id)].some(id => nu.has(id) && !mag(nu.get(id)!))) {
    return toon('Dat kan niet meer ongedaan: het MT of een projectmanager heeft het intussen gewijzigd.')
  }
  voerUit(laatste.w, laatste.wat, laatste)
}
const naamVan = (b: Pick<Blok, 'project_id'>) => (b.project_id ? perId.value.get(b.project_id)?.naam ?? 'Onbekend project' : 'Afwezig')

// ---------- gereedschap ----------
const gereedschap = ref<Gereedschap>('verplaatsen')
const GEREEDSCHAP: { id: Gereedschap, naam: string, tip: string }[] = [
  { id: 'verplaatsen', naam: 'Verplaatsen', tip: 'Sleep een blok naar een ander moment of iemand anders; de rechterkant maakt het korter of langer. Klik voor meer.' },
  { id: 'knippen', naam: 'Knippen', tip: 'Klik op een blok waar het in tweeën moet.' },
  { id: 'weghalen', naam: 'Weghalen', tip: 'Klik op een blok om het weg te halen.' },
]
const tip = computed(() => {
  if (gekozen.value) return `Tik op een plek in ${overal.value ? 'een rij' : 'je eigen rij'} om ${gekozen.value === 'afwezig' ? 'afwezig' : perId.value.get(gekozen.value)?.naam} in te plannen.`
  if (overal.value) return GEREEDSCHAP.find(g => g.id === gereedschap.value)!.tip
  return {
    verplaatsen: 'Sleep een project naar je eigen rij: het komt in de open plekken. Je eigen blokken versleep je; wat het MT of een projectmanager plande, blijft staan.',
    knippen: 'Klik op een eigen blok waar het in tweeën moet.',
    weghalen: 'Klik op een eigen blok om het weg te halen.',
  }[gereedschap.value]
})

// ---------- slepen ----------
/** bij: waar je het blok pakte (moment); greep: hoeveel uur na het begin van het blok. */
type Sleep =
  | { soort: 'nieuw', sleutel: string }
  | { soort: 'blok', blok: Blok, greep: number, bij: number }
  | { soort: 'rek', blok: Blok, bij: number }
const rooster = ref<{ plekBij: (x: number, y: number) => { persoon: string, m: number } | null, momentBij: (x: number) => number | null }>()
const sleep = shallowRef<Sleep | null>(null)
const actief = ref(false)
const muis = ref({ x: 0, y: 0 })
const doel = ref<{ persoon: string, start: number } | null>(null)
const rek = ref(0)
let vanaf = { x: 0, y: 0 }
/** Na slepen volgt nog een klik op de rij: die telt niet. */
let netGesleept = 0
/** Het project dat oplicht (tikken in plaats van slepen). */
const gekozen = ref<string | null>(null)

// ---------- waar de projecten staan: rechts als lijst (standaard), boven, of uit (per apparaat, in een cookie) ----------
type Plek = 'boven' | 'rechts' | 'uit'
const PLEKKEN: { id: Plek, naam: string, tip: string }[] = [
  { id: 'boven', naam: 'Boven', tip: 'De projecten boven het rooster' },
  { id: 'rechts', naam: 'Rechts', tip: 'De projecten rechts als lijst; links alleen de weken' },
  { id: 'uit', naam: 'Uit', tip: 'Geen projecten: alleen de planning' },
]
const plekCookie = useCookie<string>('projectkaart_planning_projecten', { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/', default: () => 'rechts' })
const plek = ref<Plek>(PLEKKEN.find(x => x.id === plekCookie.value)?.id ?? 'rechts')
watch(plek, (p) => {
  plekCookie.value = p
  if (p === 'uit') gekozen.value = null
})
const vorigeUren = useState<{ aantal: number, eenheid: 'uren' | 'dagdelen' | 'dagen' }>('planning-aantal', () => ({ aantal: 1, eenheid: 'dagen' }))
const voorbeeldUren = computed(() => vorigeUren.value.aantal * { uren: 1, dagdelen: UREN_PER_DAGDEEL, dagen: UREN_PER_DAG }[vorigeUren.value.eenheid])

function pak(e: PointerEvent, s: Sleep) {
  if (!bewerken.value || e.button !== 0) return
  e.preventDefault()
  vanaf = { x: e.clientX, y: e.clientY }
  muis.value = { ...vanaf }
  sleep.value = s
  actief.value = false
  doel.value = null
  if (s.soort === 'rek') rek.value = s.blok.uren
  window.addEventListener('pointermove', beweeg)
  window.addEventListener('pointerup', los)
  window.addEventListener('pointercancel', stop)
}
/** Met het toetsenbord: het project licht op (of weer uit). */
function kies(sleutel: string) {
  gekozen.value = gekozen.value === sleutel ? null : sleutel
}
function pakProject(e: PointerEvent, sleutel: string) {
  pak(e, { soort: 'nieuw', sleutel })
}
function pakBlok(e: PointerEvent, b: Blok, soort: 'blok' | 'rek') {
  const bij = rooster.value?.momentBij(e.clientX) ?? begin(b)
  pak(e, soort === 'rek' ? { soort, blok: b, bij } : { soort, blok: b, bij, greep: Math.floor(bij) - begin(b) })
}
function beweeg(e: PointerEvent) {
  const s = sleep.value
  if (!s) return
  if (!actief.value && Math.hypot(e.clientX - vanaf.x, e.clientY - vanaf.y) < 4) return
  actief.value = true
  document.documentElement.classList.add('ip-sleept')
  muis.value = { x: e.clientX, y: e.clientY }
  if (s.soort === 'rek') {
    const m = rooster.value?.momentBij(e.clientX)
    if (m !== null && m !== undefined) rek.value = Math.max(1, Math.min(ruimte(metVrij.value, s.blok), Math.round(m) - begin(s.blok)))
    return
  }
  const p = rooster.value?.plekBij(e.clientX, e.clientY)
  doel.value = p && magBij(p.persoon) ? { persoon: p.persoon, start: s.soort === 'nieuw' ? Math.floor(p.m / UREN_PER_DAGDEEL) * UREN_PER_DAGDEEL : Math.floor(p.m) - s.greep } : null
}
function stop() {
  window.removeEventListener('pointermove', beweeg)
  window.removeEventListener('pointerup', los)
  window.removeEventListener('pointercancel', stop)
  document.documentElement.classList.remove('ip-sleept')
  sleep.value = null
  actief.value = false
  doel.value = null
}
function los() {
  const s = sleep.value
  const d = doel.value
  const gesleept = actief.value
  const uren = rek.value
  stop()
  if (!s) return
  if (gesleept) netGesleept = Date.now()
  if (s.soort === 'nieuw') {
    if (!gesleept) gekozen.value = gekozen.value === s.sleutel ? null : s.sleutel
    else if (d) open.value = { soort: 'nieuw', project_id: s.sleutel === 'afwezig' ? null : s.sleutel, persoon: d.persoon, start: d.start }
    return
  }
  if (!gesleept) return tikOpBlok(s.blok, s.bij)
  if (s.soort === 'rek') {
    if (uren !== s.blok.uren) voerUit({ bewaar: [metPlek(s.blok, begin(s.blok), uren)], weg: [] }, `${naamVan(s.blok)}: ${duur(uren)}`)
    return
  }
  if (!d || (d.persoon === s.blok.persoon && d.start === begin(s.blok))) return
  const p = { id: s.blok.id, persoon: d.persoon, project_id: s.blok.project_id, notitie: s.blok.notitie, vanaf: d.start, uren: s.blok.uren }
  if (botst(metVrij.value, p)) open.value = { soort: 'blok', blok: s.blok, persoon: d.persoon, start: d.start }
  else voerUit(plaats(metVrij.value, p, 'invullen', () => crypto.randomUUID()), `${naamVan(s.blok)} verplaatst naar ${beginTekst(d.start)}${d.persoon === s.blok.persoon ? '' : `, ${d.persoon}`}`)
}
onBeforeUnmount(stop)

const voorbeeld = computed<Voorbeeld | null>(() => {
  const s = sleep.value
  if (!s || !actief.value) return null
  if (s.soort === 'rek') return { persoon: s.blok.persoon, start: begin(s.blok), uren: rek.value, botst: false }
  const d = doel.value
  if (!d) return null
  const uren = s.soort === 'nieuw' ? voorbeeldUren.value : s.blok.uren
  return { ...d, uren, botst: botst(metVrij.value, { id: s.soort === 'blok' ? s.blok.id : undefined, persoon: d.persoon, vanaf: d.start, uren }) }
})
const spook = computed(() => {
  const s = sleep.value
  if (!s || !actief.value) return null
  if (s.soort === 'rek') return `${duur(rek.value)}`
  const titel = s.soort === 'nieuw' ? (s.sleutel === 'afwezig' ? 'Afwezig' : perId.value.get(s.sleutel)?.naam ?? '') : naamVan(s.blok)
  return doel.value ? `${titel} · ${doel.value.persoon}, ${beginTekst(doel.value.start)}` : titel
})

// ---------- klikken ----------
/** Een project is gekozen: het venster om het hier in te plannen (vanaf het begin van het dagdeel). */
function planHier(persoon: string, m: number) {
  if (!gekozen.value) return
  if (!magBij(persoon)) return toon('Je plant alleen in je eigen rij.')
  open.value = { soort: 'nieuw', project_id: gekozen.value === 'afwezig' ? null : gekozen.value, persoon, start: Math.floor(m / UREN_PER_DAGDEEL) * UREN_PER_DAGDEEL }
}
/** Tikken op een blok zonder te slepen: met een gekozen project plan je daar in, anders opent het blok. */
function tikOpBlok(b: Blok, m: number) {
  if (gekozen.value) planHier(b.persoon, m)
  else open.value = { soort: 'blok', blok: b }
}
function klikBlok(b: Blok, m: number) {
  if (!bewerken.value) {
    open.value = { soort: 'blok', blok: b }
    return
  }
  if (gekozen.value) planHier(b.persoon, m)
  else if (!mag(b)) open.value = { soort: 'blok', blok: b }
  else if (gereedschap.value === 'knippen') {
    if (b.uren < 2) return toon('Een blok van één uur kun je niet knippen.')
    // Op het hele uur het dichtst bij, en nooit op de rand (zoals de lijn die met de muis meegaat).
    const op = Math.max(begin(b) + 1, Math.min(einde(b) - 1, Math.round(m)))
    voerUit(knip(b, op, () => crypto.randomUUID()), `${naamVan(b)} geknipt op ${beginTekst(op)}`)
  } else if (gereedschap.value === 'weghalen') {
    voerUit({ bewaar: [], weg: [b.id] }, `${naamVan(b)} weggehaald`)
  }
}
function klikLeeg(persoon: string, m: number) {
  if (!bewerken.value || Date.now() - netGesleept < 300) return
  planHier(persoon, m)
}

// ---------- het venster ----------
const open = ref<Open | null>(null)
/** Het venster laat wijzigen bij iets nieuws, of bij een blok dat ik mag wijzigen; anders alleen de gegevens. */
const vensterBewerken = computed(() => bewerken.value && (open.value?.soort === 'nieuw' || (!!open.value && mag(open.value.blok))))
function klaar(w: Wijziging, wat: string) {
  open.value = null
  gekozen.value = null
  voerUit(w, wat)
}

// ---------- toetsen ----------
function toets(e: KeyboardEvent) {
  if (open.value || (e.target as HTMLElement)?.closest?.('input, textarea, select')) return
  if (e.key === 'Escape') {
    if (sleep.value) stop()
    else if (gekozen.value) gekozen.value = null
    else gereedschap.value = 'verplaatsen'
  } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && bewerken.value) {
    e.preventDefault()
    maakOngedaan()
  }
}
onMounted(() => window.addEventListener('keydown', toets))
onBeforeUnmount(() => window.removeEventListener('keydown', toets))
</script>

<template>
  <main class="wrap ip-pagina">
    <header class="paginakop">
      <h1 class="verborgen">Planning</h1>
      <p v-if="stand === 'klaar'" class="zin ip-zin-kop">{{ zin }}</p>
    </header>

    <div v-if="stand === 'laden'" class="laden" aria-busy="true"><span class="laden-regel" /><span class="laden-regel" /></div>
    <div v-else-if="stand === 'fout'" class="leeg-staat">{{ fout }} <button type="button" class="link" @click="laad()">Probeer het opnieuw</button></div>
    <div v-else class="ip-werk" :class="bewerken ? `ip-${plek}` : ''">
      <InplannenProjecten
        v-if="bewerken" v-show="plek !== 'uit'" :projecten="projecten" :blokken="blokken" :van="van" :tot="tot" :gekozen="gekozen"
        :staand="plek === 'rechts'" :afwezig="overal" @pak="pakProject" @kies="kies"
      />

      <div class="ip-balk">
        <template v-if="bewerken">
          <div class="seg ip-gereedschap" role="group" aria-label="Gereedschap">
            <button v-for="g in GEREEDSCHAP" :key="g.id" type="button" :aria-pressed="gereedschap === g.id" :title="g.tip" @click="gereedschap = g.id">
              <svg v-if="g.id === 'verplaatsen'" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
              <svg v-else-if="g.id === 'knippen'" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="6" cy="6" r="3" fill="none" stroke="currentColor" stroke-width="2" /><circle cx="6" cy="18" r="3" fill="none" stroke="currentColor" stroke-width="2" /><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
              <svg v-else viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
              {{ g.naam }}
            </button>
          </div>
          <button type="button" class="knop klein" :disabled="!terug.length" :title="terug.length ? `Ongedaan maken: ${terug.at(-1)!.wat} (⌘Z)` : 'Nog niets om ongedaan te maken'" @click="maakOngedaan">
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            Ongedaan maken
          </button>
          <div class="ip-plek">
            <span class="label">Projecten</span>
            <div class="seg" role="group" aria-label="Waar de projecten staan">
              <button v-for="x in PLEKKEN" :key="x.id" type="button" :aria-pressed="plek === x.id" :title="x.tip" @click="plek = x.id">{{ x.naam }}</button>
            </div>
          </div>
        </template>
        <div class="ip-navigatie">
          <button type="button" class="knop klein" :aria-label="`${eenheid} eerder`" :title="`${eenheid} eerder`" @click="verschuif(-1)">‹</button>
          <button type="button" class="knop klein" :disabled="ditIsNu" @click="zetQuery({ week: undefined })">{{ maand ? 'Deze maand' : 'Deze week' }}</button>
          <button type="button" class="knop klein" :aria-label="`${eenheid} later`" :title="`${eenheid} later`" @click="verschuif(1)">›</button>
          <div class="seg" role="group" aria-label="Hoeveel in beeld">
            <button v-for="w in WEERGAVEN" :key="w.id" type="button" :aria-pressed="weergave === w.id" @click="weergave = w.id">{{ w.naam }}</button>
          </div>
        </div>
      </div>
      <p class="ip-tip klein">
        <template v-if="bewerken">{{ tip }}</template>
        <template v-else-if="overal || ikNaam">Inplannen kan op een groter scherm.</template>
        <template v-else>Het MT en de projectmanagers plannen. Hier zie je wie wanneer aan welk project werkt; klik op een blok voor meer.</template>
      </p>

      <div v-if="!rijen.length" class="leeg-staat">
        Nog niemand om in te plannen.
        <template v-if="isMt">Zet onder <NuxtLink to="/instellingen?weergave=mensen">Instellingen → Mensen</NuxtLink> bij Planning wie je inplant.</template>
        <template v-else>Het MT zet onder Instellingen wie er ingepland wordt.</template>
      </div>
      <InplannenRooster
        v-else ref="rooster" :rijen="rijen" :blokken="blokken" :projecten="perId" :eerste="eerste" :dagen="dagen" :vandaag="nu"
        :gereedschap="gereedschap" :bewerken="bewerken" :voorbeeld="voorbeeld" :gesleept="actief && sleep && sleep.soort !== 'nieuw' ? sleep.blok.id : null"
        :kiezen="bewerken && !!gekozen" :mag="mag" :werkweken="werkwekenPer" @pak="pakBlok" @klik="klikBlok" @leeg="klikLeeg"
      />
    </div>

    <div v-if="spook" class="ip-spook" :style="{ left: `${muis.x + 14}px`, top: `${muis.y + 14}px` }" aria-hidden="true">{{ spook }}</div>
    <InplannenVenster
      :open="open" :blokken="metVrij" :projecten="perId" :mensen="overal ? rijen.map(r => r.naam) : ikNaam ? [ikNaam] : []" :bewerken="vensterBewerken"
      :overal="overal" :bereik="geladen" @klaar="klaar" @sluit="open = null"
    />
  </main>
</template>
