<script setup lang="ts">
import type { Actie, Fase, Project, Rol, Taak, Uitzondering } from '~/lib/types'
import { FASEN, faseInfo, faseKleur, MENSEN, ROLLEN, rollenKort } from '~/lib/fasen'
import { maakSlug } from '~/lib/leads'
import { isAfgehandeld, kaartjesVan, KOLOMMEN, namenVan, overzichtZin, pastPersoon, pastWie, personen, SORTEERDATUM, sorteerKaartjes, SORTERINGEN, vindt, type Kaartje } from '~/lib/overzicht'
import { vandaag } from '~/lib/datum'
import { signalen, SOORTEN } from '~/lib/signalen'
import { actiepunten, type Actiepunt } from '~/lib/actiepunten'

// De lopende projecten in vier kolommen: haalbaarheid, ontwikkeling, uitvoering en nazorg. Per kolom het dringendste
// bovenaan; met de knoppen boven de kolommen zie je er één over de hele breedte. Daarnaast een planningsoverzicht (de
// projecten in de tijd, op hun harde datums), te filteren op fase, de Overall Planning (de afbouw van alle projecten
// met KTP, MTP en LTP, beslissing 64), wat in de planning opvalt, en de actiepunten uit het overleg van alle projecten
// (beslissing 52). Leads staan
// onder Acquisitie. Afgehandelde nazorg staat er alleen als je die laat zien, apart onderaan de kolom Nazorg.
useHead({ title: 'Projecten · Projectkaart' })
const bron = useBron()
const { toon } = useToast()
const nu = vandaag()
const stand = ref<'laden' | 'klaar' | 'fout'>('laden')
const fout = ref('')
const projecten = ref<Project[]>([])
const taken = ref<Taak[]>([])
const catalogus = ref<Uitzondering[]>([])
const alleActies = ref<Actie[]>([])
const zoek = ref('')
const { sortering, wie, pl, oz, prio, afgehandeld } = useOverzichtKeuze('/')
const weergave = useTabblad<'kolommen' | 'planning' | 'overall' | 'aandachtspunten' | 'actiepunten'>('kolommen', ['kolommen', 'planning', 'overall', 'aandachtspunten', 'actiepunten'])
/** Wat opvalt in de planning, het ernstigste eerst; de pil op het tabblad krijgt de kleur daarvan. */
const punten = computed(() => signalen(projecten.value, nu))
/** De acties van alle projecten; de pil op het tabblad telt wat open staat, in baksteen als er iets te laat is. */
const actieLijst = computed(() => actiepunten(alleActies.value, projecten.value, nu))
const pilActies = computed(() => {
  const open = actieLijst.value.filter(x => x.stand !== 'gereed')
  return open.length ? { licht: open.some(x => x.stand === 'telaat') ? 'telaat' as const : 'open' as const, tekst: String(open.length) } : null
})
const tabs = computed(() => [
  { id: 'kolommen' as const, naam: 'Overzicht' },
  { id: 'planning' as const, naam: 'Planningsoverzicht' },
  { id: 'overall' as const, naam: 'Overall Planning' },
  { id: 'aandachtspunten' as const, naam: 'Aandachtspunten', pil: punten.value.length ? { licht: SOORTEN[punten.value[0]!.soort].licht, tekst: String(punten.value.length) } : null },
  { id: 'actiepunten' as const, naam: 'Actiepunten', pil: pilActies.value },
])

/** Gereed of weer open, meteen op het scherm; bij een fout terug. */
async function zetGereed(x: Actiepunt, gereed: boolean) {
  const vorige = x.a
  const zet = (a: Actie) => (alleActies.value = alleActies.value.map(y => (y.id === a.id ? a : y)))
  zet({ ...vorige, gereed })
  try {
    zet(await bron.bewaarActie(vorige.id, { gereed }))
    toon(gereed ? `${x.p.naam}, actie ${x.nr}: gereed` : `${x.p.naam}, actie ${x.nr}: weer open`)
  } catch (e) {
    zet(vorige)
    toon(foutTekst(e), 'fout')
  }
}
/** De notitie bij een actie (beslissing 68), null: weg. Lukt het niet, dan blijft het veld open met wat je typte. */
async function bewaarNotitie(x: Actiepunt, notitie: string | null): Promise<boolean> {
  try {
    const a = await bron.bewaarActie(x.a.id, { notitie })
    alleActies.value = alleActies.value.map(y => (y.id === a.id ? a : y))
    toon(`${x.p.naam}, actie ${x.nr}: notitie ${notitie ? 'opgeslagen' : 'weggehaald'}`)
    return true
  } catch (e) {
    toon(foutTekst(e), 'fout')
    return false
  }
}
/** De slagingskans vanuit de Overall Planning, meteen op het scherm; bij een fout terug. */
async function zetKans(p: Project, slagingskans: number | null) {
  const vorige = p.slagingskans
  const zet = (w: Partial<Project>) => (projecten.value = projecten.value.map(x => (x.id === p.id ? { ...x, ...w } : x)))
  zet({ slagingskans })
  try {
    zet(await bron.bewaarProject(p.id, { slagingskans }))
    toon(`${p.naam}: slagingskans ${slagingskans === null ? 'onbekend' : `${slagingskans}%`} · in het logboek`)
  } catch (e) {
    zet({ slagingskans: vorige })
    toon(foutTekst(e), 'fout')
  }
}
const datumBij = (p: Project) => {
  const d = SORTEERDATUM[sortering.value]
  return d ? { naam: d.naam, waarde: p[d.veld] } : null
}

async function laad(stil = false) {
  if (!stil) stand.value = 'laden'
  try {
    ;[projecten.value, taken.value, catalogus.value, alleActies.value] = await Promise.all([bron.projecten(), bron.taken(), bron.uitzonderingen(), bron.acties()])
    stand.value = 'klaar'
  } catch (e) {
    if (stil) return
    fout.value = foutTekst(e)
    stand.value = 'fout'
  }
}
onMounted(() => laad())
// Live: wat een ander wijzigt, verschijnt vanzelf.
useLive(() => [{ tabel: 'projecten' }, { tabel: 'taken' }, { tabel: 'acties' }], () => laad(true))

const kaartjes = computed(() => sorteerKaartjes(kaartjesVan(projecten.value.filter(p => KOLOMMEN.includes(p.fase)), taken.value, catalogus.value, nu), sortering.value))
/** Past een kaartje door alle filters, behalve het genoemde: zo zegt het getal bij een keuze wat je krijgt. */
const past = (k: Kaartje, zonder?: 'wie' | 'pl' | 'oz' | 'prio' | 'af') => vindt(k, zoek.value)
  && (zonder === 'wie' || pastWie(k, wie.value))
  && (zonder === 'pl' || pastPersoon(k.p.pm, pl.value))
  && (zonder === 'oz' || pastPersoon(k.p.opzichter, oz.value))
  && (zonder === 'prio' || !prio.value || k.p.prio)
  && (zonder === 'af' || afgehandeld.value || !isAfgehandeld(k.p))
/** Wat door de andere filters komt; daaruit tellen de knoppen van de verantwoordelijke. */
const gezocht = computed(() => kaartjes.value.filter(k => past(k, 'wie')))
const mensen = computed(() => personen(gezocht.value, wie.value))
const projectleiders = computed(() => namenVan(kaartjes.value.filter(k => past(k, 'pl')), 'pm', pl.value))
const opzichters = computed(() => namenVan(kaartjes.value.filter(k => past(k, 'oz')), 'opzichter', oz.value))
const aantalPrio = computed(() => kaartjes.value.filter(k => past(k, 'prio') && k.p.prio).length)
const aantalAfgehandeld = computed(() => kaartjes.value.filter(k => past(k, 'af') && isAfgehandeld(k.p)).length)
/** De lopende projecten: zonder afgehandelde nazorg. */
const lopend = computed(() => kaartjes.value.filter(k => !isAfgehandeld(k.p)))
const gefilterd = computed(() => !!zoek.value.trim() || wie.value !== 'alle' || pl.value !== 'alle' || oz.value !== 'alle' || prio.value)
const kolommen = computed(() => {
  const fasen = kolom.value === 'alle' ? KOLOMMEN : [kolom.value]
  return fasen.map((f) => {
    const inFase = lopend.value.filter(k => k.p.fase === f)
    const gevonden = gezocht.value.filter(k => k.p.fase === f && pastWie(k, wie.value))
    return {
      fase: f, naam: faseInfo(f).naam, kleur: faseKleur(f), rol: rollenKort(f), totaal: inFase.length,
      kaartjes: gevonden.filter(k => !isAfgehandeld(k.p)), afgehandeld: gevonden.filter(k => isAfgehandeld(k.p)),
    }
  })
})
const zin = computed(() => overzichtZin(lopend.value))

// Nieuw project: begint als lead; een lopend project zet je meteen in zijn fase. De rest vul je op de kaart in.
const nieuwOpen = ref(false)
const mailOpen = ref(false)
const bezig = ref(false)
const nieuw = reactive({ naam: '', nummer: '', fase: 'lead' as Fase, wie: { am: '', po: '', pm: '', opzichter: '' } as Record<Rol, string> })
/** De kolom die over de hele breedte staat, of 'alle' voor alle kolommen naast elkaar. Bewaard in een cookie. */
const { kolom, zet, herstel } = useOverzichtWeergave()
/** Sorteren en Filters: één paneel tegelijk open; dicht met Escape of een klik ernaast. */
const paneel = ref<'sorteer' | 'filter' | null>(null)
const acties = ref<HTMLElement>()
const wissel = (p: 'sorteer' | 'filter') => (paneel.value = paneel.value === p ? null : p)
function klikErnaast(e: MouseEvent) {
  if (acties.value && !acties.value.contains(e.target as Node)) paneel.value = null
}
function toets(e: KeyboardEvent) {
  if (e.key === 'Escape') paneel.value = null
}
onMounted(() => {
  document.addEventListener('click', klikErnaast)
  document.addEventListener('keydown', toets)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', klikErnaast)
  document.removeEventListener('keydown', toets)
})
/** Hoeveel filters aan staan: op de knop, want het paneel zelf is meestal dicht. */
const aantalFilters = computed(() => [wie.value !== 'alle', pl.value !== 'alle', oz.value !== 'alle', prio.value, afgehandeld.value].filter(Boolean).length)
/** Wie er in de gekozen fase verantwoordelijk zijn; alleen die rollen vul je in en gaan mee. */
const nieuwRollen = computed(() => faseInfo(nieuw.fase).rollen)
async function maakProject() {
  const naam = nieuw.naam.trim()
  if (naam.length < 2) return toon('Geef het project een naam van minstens twee letters.', 'fout')
  bezig.value = true
  try {
    const p = await bron.nieuwProject({
      slug: maakSlug(naam, projecten.value.map(x => x.slug)),
      naam,
      fase: nieuw.fase,
      nummer: nieuw.nummer.trim() || null,
      ...Object.fromEntries(nieuwRollen.value.map(r => [r, nieuw.wie[r] || null])),
    })
    toon('Project aangemaakt. Vul de details verder in, of ga naar Proces & Planning voor de deadlines.', 'ok', 6000)
    await navigateTo(`/projecten/${p.slug}#details`)
  } catch (e) {
    toon(foutTekst(e), 'fout')
  } finally {
    bezig.value = false
  }
}
</script>

<template>
  <main class="wrap">
    <header class="paginakop kop-met-knop">
      <div>
        <h1 class="verborgen">Projecten</h1>
        <p v-if="stand === 'klaar'" class="zin">{{ zin }}</p>
      </div>
      <div class="kop-knoppen">
        <button type="button" class="knop" :aria-expanded="mailOpen" aria-controls="mail-actiehouders" @click="mailOpen = !mailOpen">Mail actiehouders</button>
        <button type="button" class="knop zwart" :aria-expanded="nieuwOpen" aria-controls="nieuw-project" @click="nieuwOpen = !nieuwOpen">Nieuw project</button>
      </div>
    </header>

    <Transition name="blok">
      <MailActiehouders v-if="mailOpen && stand === 'klaar'" :projecten="projecten" @sluit="mailOpen = false" />
    </Transition>

    <Transition name="blok">
      <form v-if="nieuwOpen" id="nieuw-project" class="kaart nieuw-formulier" @submit.prevent="maakProject">
        <span class="tab nu">Nieuw project</span>
        <label><span class="label">Projectnaam</span><input v-model="nieuw.naam" class="veld" required minlength="2" placeholder="Bijvoorbeeld Gezondheidscentrum De Brink"></label>
        <label><span class="label">Projectnummer</span><input v-model="nieuw.nummer" class="veld" placeholder="Uit AFAS, als het er al is"></label>
        <label><span class="label">Fase</span>
          <select v-model="nieuw.fase" class="veld"><option v-for="f in FASEN" :key="f.id" :value="f.id">{{ f.naam }}</option></select>
        </label>
        <label v-for="r in nieuwRollen" :key="r"><span class="label">{{ ROLLEN[r].naam }}</span>
          <select v-model="nieuw.wie[r]" class="veld"><option value="">nog niet gekozen</option><option v-for="m in MENSEN[r]" :key="m" :value="m">{{ m }}</option></select>
        </label>
        <div class="knoppen">
          <button type="submit" class="knop zwart" :disabled="bezig">{{ bezig ? 'Bezig…' : 'Opslaan' }}</button>
          <button type="button" class="link" @click="nieuwOpen = false">Annuleren</button>
        </div>
      </form>
    </Transition>

    <PaginaTabs v-model="weergave" :tabs="tabs" label="Weergave van de projecten" />
    <div v-if="stand === 'laden'" class="laden" aria-busy="true"><span class="laden-regel" /><span class="laden-regel" /></div>
    <div v-else-if="stand === 'fout'" class="leeg-staat">{{ fout }} <button type="button" class="link" @click="laad()">Probeer het opnieuw</button></div>
    <PlanningOverzicht v-else-if="weergave === 'planning'" :projecten="projecten" fasefilter />
    <PlanningOverall v-else-if="weergave === 'overall'" :projecten="projecten" :nu="nu" @kans="zetKans" />
    <PlanningSignalen v-else-if="weergave === 'aandachtspunten'" :lijst="punten" />
    <PlanningActiepunten v-else-if="weergave === 'actiepunten'" :lijst="actieLijst" :nu="nu" :bewaar-notitie="bewaarNotitie" @gereed="zetGereed" />
    <template v-else>
      <div class="filters projectfilters">
        <input v-model="zoek" class="veld zoekveld" type="search" placeholder="Zoek naam, nummer, plaats of persoon" aria-label="Zoek een project">
        <div ref="acties" class="filter-acties">
          <div class="seg gridview-knoppen" role="group" aria-label="Eén kolom over de hele breedte">
            <span class="grid-icoon-kop" aria-hidden="true">
              <svg viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="12" height="12" stroke="currentColor" stroke-width="1.2" rx="1" /><line x1="5" y1="1" x2="5" y2="13" stroke="currentColor" stroke-width="1.2" /><line x1="9" y1="1" x2="9" y2="13" stroke="currentColor" stroke-width="1.2" /><line x1="1" y1="5" x2="13" y2="5" stroke="currentColor" stroke-width="1.2" /><line x1="1" y1="9" x2="13" y2="9" stroke="currentColor" stroke-width="1.2" /></svg>
            </span>
            <button v-for="f in KOLOMMEN" :key="f" type="button" :aria-pressed="kolom === f" @click="kolom === f ? herstel() : zet(f)">{{ faseInfo(f).naam }}</button>
            <button v-if="kolom !== 'alle'" type="button" :aria-pressed="false" @click="herstel">Alle kolommen</button>
          </div>
          <button type="button" class="knop" :aria-expanded="paneel === 'sorteer'" @click="wissel('sorteer')">Sorteren</button>
          <button type="button" class="knop" :aria-expanded="paneel === 'filter'" @click="wissel('filter')">Filters<span v-if="aantalFilters" class="n"> · {{ aantalFilters }}</span></button>
          <div v-if="paneel === 'sorteer'" class="popup">
            <div class="filtergroep">
              <span class="label">Sorteer</span>
              <div class="seg" role="group" aria-label="Sorteer">
                <button v-for="s in SORTERINGEN" :key="s.id" type="button" :aria-pressed="sortering === s.id" @click="sortering = s.id">{{ s.naam }}</button>
              </div>
            </div>
          </div>
          <div v-if="paneel === 'filter'" class="popup">
            <div class="filtergroep">
              <span class="label">Verantwoordelijke</span>
              <div class="seg" role="group" aria-label="Verantwoordelijke">
                <button type="button" :aria-pressed="wie === 'alle'" @click="wie = 'alle'">Iedereen <span class="n">{{ gezocht.length }}</span></button>
                <button v-for="m in mensen" :key="m.id" type="button" :aria-pressed="wie === m.id" @click="wie = m.id">{{ m.id === 'geen' ? 'Zonder' : m.id }} <span class="n">{{ m.aantal }}</span></button>
              </div>
            </div>
            <div class="filtergroep">
              <label class="filterkeuze"><span class="label">{{ ROLLEN.pm.naam }}</span>
                <select v-model="pl" class="veld pil">
                  <option value="alle">Iedereen</option>
                  <option v-for="n in projectleiders" :key="n.id" :value="n.id">{{ n.id === 'geen' ? 'Nog niemand' : n.id }} ({{ n.aantal }})</option>
                </select>
              </label>
              <label class="filterkeuze"><span class="label">Opzichter</span>
                <select v-model="oz" class="veld pil">
                  <option value="alle">Iedereen</option>
                  <option v-for="n in opzichters" :key="n.id" :value="n.id">{{ n.id === 'geen' ? 'Nog niemand' : n.id }} ({{ n.aantal }})</option>
                </select>
              </label>
              <label class="schakel"><input v-model="prio" type="checkbox"><span />Alleen prio <small class="n">{{ aantalPrio }}</small></label>
              <label class="schakel" title="Nazorg die helemaal klaar is"><input v-model="afgehandeld" type="checkbox"><span />Toon afgehandeld <small class="n">{{ aantalAfgehandeld }}</small></label>
            </div>
          </div>
        </div>
      </div>
      <div class="kolommen" :class="{ 'gridview': kolom !== 'alle' }">
        <section v-for="k in kolommen" :key="k.fase" class="kolom" :aria-labelledby="`kolom-${k.fase}`">
          <header class="kolom-kop">
            <h2 :id="`kolom-${k.fase}`"><i class="fase-stip" :style="{ background: k.kleur }" aria-hidden="true" />{{ k.naam }}</h2>
            <span class="klein n">{{ gefilterd ? `${k.kaartjes.length} van ${k.totaal}` : k.totaal }} · {{ k.rol }}</span>
          </header>
          <div class="kolom-lijst">
            <ProjectKaartje v-for="(kaartje, i) in k.kaartjes" :key="kaartje.p.id" :k="kaartje" :volgorde="i" :datum="datumBij(kaartje.p)" />
            <template v-if="k.afgehandeld.length">
              <p class="kolom-scheiding" role="separator">Afgehandeld · {{ k.afgehandeld.length }}</p>
              <ProjectKaartje v-for="(kaartje, i) in k.afgehandeld" :key="kaartje.p.id" :k="kaartje" :volgorde="k.kaartjes.length + i" :datum="datumBij(kaartje.p)" />
            </template>
          </div>
          <p v-if="!k.kaartjes.length && !k.afgehandeld.length" class="leeg-staat klein">{{ gefilterd ? 'Niets in deze selectie.' : `Geen projecten in ${k.naam.toLowerCase()}.` }}</p>
        </section>
      </div>
    </template>
  </main>
</template>
