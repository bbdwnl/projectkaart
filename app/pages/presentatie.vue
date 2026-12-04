<script setup lang="ts">
import type { Actie, Project, Taak, Uitzondering } from '~/lib/types'
import { kaartjesVan, KOLOMMEN } from '~/lib/overzicht'
import { vandaag } from '~/lib/datum'
import { maakVerversing } from '~/lib/verversing'
import { BORD_MATEN, BORD_MIN_BREED, bordMetMeer, bordRijen, bordRijHoogte, inPeriode, komendeMijlpalen, KOLOM_MATEN, MEER_HOOG, msTotHerladen, pasKolommen, periodeVan, SCHERM_FASEN, schermKaartjes, schermZin, topPerFase } from '~/lib/presentatie'
import { signalen } from '~/lib/signalen'
import { actiepunten } from '~/lib/actiepunten'

// Presentatiemodus (beslissing 53): het projectenoverzicht voor het scherm op de afdeling. Zonder balk en bediening,
// passend op het scherm, en het draait dagen achter elkaar: het ververst zichzelf, houdt de inlog in leven, rekent
// elke keer de dag opnieuw uit en laadt 's nachts opnieuw, zodat het na een nieuwe versie niet op de oude blijft staan.
// De opmaak staat los van de thema's (klassen met pr-, blok "presentatie" in main.css).
definePageMeta({ presentatie: true })
useHead({ title: 'Presentatie · Projectkaart' })
const bron = useBron()
const { actief } = useGebruiker()
const { instellingen } = usePresentatie()

const stand = ref<'laden' | 'klaar' | 'fout'>('laden')
const fout = ref('')
const projecten = ref<Project[]>([])
const taken = ref<Taak[]>([])
const catalogus = ref<Uitzondering[]>([])
const acties = ref<Actie[]>([])
/** De dag van de stand op het scherm: bij elke verversing opnieuw, zodat "te laat" ook na middernacht klopt. */
const nu = ref(vandaag())
const bijgewerkt = ref<Date | null>(null)
/** Sinds wanneer het ophalen niet lukt; de laatste stand blijft dan staan. */
const storing = ref<Date | null>(null)
/** Telt elke geslaagde verversing: de weergaven bewegen dan even. */
const tik = ref(0)

/** De pagina is verlaten: wat nog onderweg is (een verzoek, het wakker houden) doet daarna niets meer. */
let gestopt = false
// De verversing zelf staat in lib/verversing.ts (met tests): na een fout elke minuut opnieuw, een verzoek dat blijft
// hangen telt na een minuut als mislukt, en stoppen stopt ook een ronde die nog loopt.
const verversing = maakVerversing({
  haal: async () => {
    const [p, t, c, a] = await Promise.all([bron.projecten(), bron.taken(), bron.uitzonderingen(), bron.acties()])
    projecten.value = p
    taken.value = t
    catalogus.value = c
    acties.value = a
  },
  gelukt: () => {
    nu.value = vandaag()
    bijgewerkt.value = new Date()
    storing.value = null
    stand.value = 'klaar'
    tik.value++
    // De presentatie is gebruik: zo verlengt het scherm zelf de inlog van 30 dagen.
    actief()
  },
  mislukt: (e) => {
    nu.value = vandaag()
    if (stand.value === 'klaar') storing.value ??= new Date()
    else {
      fout.value = foutTekst(e)
      stand.value = 'fout'
    }
  },
  minuten: () => instellingen.value.ververs,
})
watch(() => instellingen.value.ververs, () => verversing.opnieuw())

/** Alle projecten van de fasen die aan staan (zonder afgehandelde nazorg). */
const alle = computed(() => schermKaartjes(
  kaartjesVan(projecten.value.filter(p => KOLOMMEN.includes(p.fase)), taken.value, catalogus.value, nu.value), instellingen.value,
))
/** Het datumfilter: alleen de projecten die in de periode lopen. Zonder periode alles. */
const periode = computed(() => periodeVan(instellingen.value, nu.value))
const kaartjes = computed(() => inPeriode(alle.value, periode.value, nu.value))
const zin = computed(() => schermZin(kaartjes.value, alle.value.length, periode.value))
/** Wat er van elke fase op het scherm staat: de dringendste (de top uit de instellingen); de rest als "en nog 3 meer". */
const opScherm = computed(() => topPerFase(kaartjes.value, instellingen.value.top))
const tijd = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

// ---------- De ruimte voor de weergave ----------
const podiumEl = ref<HTMLElement>()
const podium = reactive({ breedte: 0, hoogte: 0 })
/** De lettergrootte van de weergave (× 16px); de weergave rekent hem uit met wat er op het scherm moet passen. */
const schaal = ref(1)
let meter: ResizeObserver | undefined
watch(podiumEl, (el) => {
  meter?.disconnect()
  if (!el) return
  meter = new ResizeObserver(([m]) => Object.assign(podium, { breedte: m!.contentRect.width, hoogte: m!.contentRect.height }))
  meter.observe(el)
})

// ---------- Kolommen: de fasen die aan staan, en hoe groot de tegels kunnen zijn ----------
const fasenAan = computed(() => SCHERM_FASEN.filter(f => instellingen.value.fasen[f]))
const kolomIndeling = computed(() => {
  const m = KOLOM_MATEN[instellingen.value.details ? 'details' : 'basis']
  // Valt er in een fase iets buiten de top, dan komt daar een regel onder: die hoogte gaat van de tegels af.
  const metRegel = fasenAan.value.some(f => opScherm.value.meer[f])
  return pasKolommen(
    fasenAan.value.map(f => opScherm.value.getoond.filter(k => k.p.fase === f).length), podium.breedte, podium.hoogte,
    metRegel ? { ...m, kopHoog: m.kopHoog + MEER_HOOG } : m,
  )
})

// ---------- Vertrekbord: de regels, hoe groot ze kunnen zijn en of er pagina's nodig zijn ----------
const rijen = computed(() => bordRijen(opScherm.value.getoond, nu.value))
const meerOpBord = computed(() => fasenAan.value.reduce((a, f) => a + (opScherm.value.meer[f] ?? 0), 0))
/** "En nog 3 meer" is de laatste regel van het bord, of staat in de kop als er pagina's zijn (bordMetMeer). */
const bordIndeling = computed(() => bordMetMeer(rijen.value.length, meerOpBord.value, podium.breedte, podium.hoogte, BORD_MATEN, BORD_MIN_BREED[instellingen.value.details ? 'details' : 'basis']))
watchEffect(() => {
  schaal.value = instellingen.value.weergave === 'kolommen' ? kolomIndeling.value.schaal : bordIndeling.value.schaal
})

// ---------- Zijbalk: wat eraan komt en wat aandacht vraagt, van de projecten op het scherm ----------
const getoond = computed(() => kaartjes.value.map(k => k.p))
const mijlpalen = computed(() => komendeMijlpalen(kaartjes.value, nu.value))
const aandachtspunten = computed(() => signalen(getoond.value, nu.value))
/** De oudste deadline eerst: zo staan ze al in actiepunten(). */
const actiesTeLaat = computed(() => actiepunten(acties.value, getoond.value, nu.value).filter(x => x.stand === 'telaat'))

// ---------- De bediening: alleen als je de muis beweegt ----------
const bediening = ref(false)
const paneel = ref(false)
let verberg: ReturnType<typeof setTimeout> | undefined
function roer() {
  bediening.value = true
  clearTimeout(verberg)
  verberg = setTimeout(() => {
    if (!paneel.value) bediening.value = false
  }, 4000)
}
watch(paneel, open => !open && roer())

const isVolledig = ref(false)
const volledigGewijzigd = () => (isVolledig.value = !!document.fullscreenElement)
function wisselVolledig() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  else document.documentElement.requestFullscreen?.().catch(() => {})
}
function stop() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  navigateTo('/')
}
function toets(e: KeyboardEvent) {
  if (e.key !== 'Escape') return roer()
  if (paneel.value) paneel.value = false
  else stop()
}

// ---------- Dagen achter elkaar aan ----------
let herlaadKlok: ReturnType<typeof setTimeout> | undefined
/**
 * 's Nachts opnieuw laden, zodat een nieuwe versie van de app meekomt. Alleen als het scherm daarna weer kan opstarten:
 * de laatste verversing lukte en de server antwoordt. Anders staat er na het herladen een foutpagina van de browser,
 * en die herstelt zichzelf niet. Lukt het nu niet, dan over tien minuten opnieuw.
 */
async function herlaad() {
  let kan = stand.value === 'klaar' && !storing.value
  if (kan) {
    try { kan = (await fetch('/favicon.png', { method: 'HEAD', cache: 'no-store' })).ok } catch { kan = false }
  }
  if (gestopt) return
  if (kan) location.reload()
  else herlaadKlok = setTimeout(herlaad, 10 * 60_000)
}
let slot: WakeLockSentinel | null = null
/** Het scherm wakker houden waar de browser dat kan; na een wissel van tabblad opnieuw vragen. */
async function blijfWakker() {
  if (document.visibilityState !== 'visible') return
  try {
    const nieuw = await navigator.wakeLock?.request('screen') ?? null
    // Intussen de pagina verlaten: dan meteen weer loslaten.
    if (gestopt) nieuw?.release().catch(() => {})
    else slot = nieuw
  } catch { /* mag niet, of kan niet: dan niet */ }
}
onMounted(() => {
  verversing.start()
  herlaadKlok = setTimeout(herlaad, msTotHerladen(new Date()))
  blijfWakker()
  volledigGewijzigd()
  document.addEventListener('visibilitychange', blijfWakker)
  document.addEventListener('fullscreenchange', volledigGewijzigd)
  document.addEventListener('keydown', toets)
})
onBeforeUnmount(() => {
  gestopt = true
  verversing.stop()
  clearTimeout(herlaadKlok)
  clearTimeout(verberg)
  meter?.disconnect()
  slot?.release().catch(() => {})
  // Ook als je de pagina verlaat met de terugknop van de browser: niet in volledig scherm op een andere pagina blijven.
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  document.removeEventListener('visibilitychange', blijfWakker)
  document.removeEventListener('fullscreenchange', volledigGewijzigd)
  document.removeEventListener('keydown', toets)
})
</script>

<template>
  <main class="presentatie" :class="{ 'pr-actief': bediening }" :data-donker="instellingen.donker" :data-weergave="instellingen.weergave" @mousemove="roer" @touchstart.passive="roer">
    <p v-if="stand === 'laden'" class="pr-melding" aria-busy="true">Het overzicht laden…</p>
    <p v-else-if="stand === 'fout'" class="pr-melding" role="alert">
      Het overzicht kon niet laden. {{ fout }}
      <button type="button" class="pr-knop" @click="verversing.meteen()">Probeer het opnieuw</button>
    </p>
    <template v-else>
      <PresentatieKop :zin="zin" :klok="instellingen.klok" :bijgewerkt="bijgewerkt" :storing="storing" />
      <div class="pr-inhoud" :class="{ 'met-zijbalk': instellingen.zijbalk }">
        <div ref="podiumEl" class="pr-podium" :style="{ fontSize: `${schaal * 16}px` }">
          <PresentatieKolommen v-if="instellingen.weergave === 'kolommen'" :kaartjes="opScherm.getoond" :meer="opScherm.meer" :fasen="fasenAan" :indeling="kolomIndeling" :details="instellingen.details" :nu="nu" :tik="tik" />
          <PresentatieBord v-else :rijen="rijen" :meer="meerOpBord" :meer-als-regel="bordIndeling.meerAlsRegel" :indeling="bordIndeling" :rij-hoogte="bordRijHoogte(bordIndeling, podium.hoogte, BORD_MATEN)" :details="instellingen.details" :tik="tik" />
        </div>
        <PresentatieZijbalk v-if="instellingen.zijbalk" :mijlpalen="mijlpalen" :signalen="aandachtspunten" :acties="actiesTeLaat" :nu="nu" />
      </div>
      <p v-if="storing" class="pr-storing" role="status">Geen verbinding sinds {{ tijd(storing) }}</p>
    </template>
    <PresentatieBediening v-model:paneel="paneel" :volledig="isVolledig" @stop="stop" @volledig="wisselVolledig" />
  </main>
</template>
