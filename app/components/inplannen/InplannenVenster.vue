<script setup lang="ts">
import type { Blok, IsoDatum, Project } from '~/lib/types'
import { faseKleur } from '~/lib/fasen'
import { naarDatum, naarIso } from '~/lib/datum'
import { begin, beginTekst, BEGINTIJD, botst, dagTekst, duur, einde, MAX_UREN, moment, periode, plaats, plek, UREN_PER_DAG, UREN_PER_DAGDEEL, WERKSOORTEN, type Manier, type Wijziging } from '~/lib/inplannen'

// Het venster van Planning. Nieuw: hoeveel (uren, dagdelen of dagen), wie, wanneer en wat. Een bestaand blok: hetzelfde,
// met Weghalen en Naar de kaart. Staat er op dat moment al werk dat kan opschuiven, dan kies je hier tussen invullen en
// tussenvoegen, met eronder wat er dan gebeurt (alleen het MT en de projectmanagers: wie zelf plant, vult alleen de
// open plekken). Wie niet plant, ziet alleen de gegevens.
export type Open =
  | { soort: 'nieuw', project_id: string | null, persoon: string, start: number }
  | { soort: 'blok', blok: Blok, persoon?: string, start?: number }

const props = defineProps<{
  open: Open | null
  blokken: Blok[]
  projecten: Map<string, Project>
  mensen: string[]
  bewerken: boolean
  /** Het MT of een projectmanager plant: dan kan die ook tussenvoegen (anderen schuiven op). */
  overal: boolean
  /** De dagen waarvan de pagina de blokken heeft: alleen daarbinnen ziet het venster wat er al staat. */
  bereik: { van: IsoDatum, tot: IsoDatum }
}>()
const emit = defineEmits<{ klaar: [w: Wijziging, wat: string], sluit: [] }>()

type Eenheid = 'uren' | 'dagdelen' | 'dagen'
const FACTOR: Record<Eenheid, number> = { uren: 1, dagdelen: UREN_PER_DAGDEEL, dagen: UREN_PER_DAG }
/** Het aantal van de vorige keer (zolang de app open is). */
const vorige = useState<{ aantal: number, eenheid: Eenheid }>('planning-aantal', () => ({ aantal: 1, eenheid: 'dagen' }))
const SNEL: { naam: string, aantal: number, eenheid: Eenheid }[] = [
  { naam: '1 dagdeel', aantal: 1, eenheid: 'dagdelen' },
  { naam: '1 dag', aantal: 1, eenheid: 'dagen' },
  { naam: '2 dagen', aantal: 2, eenheid: 'dagen' },
  { naam: '3 dagen', aantal: 3, eenheid: 'dagen' },
  { naam: '1 week', aantal: 5, eenheid: 'dagen' },
]

const venster = ref<HTMLDialogElement>()
const aantalVeld = ref<HTMLInputElement>()
const sluitKnop = ref<HTMLButtonElement>()
const persoon = ref('')
const datum = ref('')
const uur = ref(0)
const aantal = ref(1)
const eenheid = ref<Eenheid>('dagen')
const notitie = ref('')
/** Bij Wat staat Anders: je typt het zelf. Zo blijft ook staan wat er al getypt was. */
const anders = ref(false)
const manier = ref<Manier>('invullen')

const blok = computed(() => (props.open?.soort === 'blok' ? props.open.blok : null))
const projectId = computed(() => (props.open?.soort === 'nieuw' ? props.open.project_id : blok.value?.project_id ?? null))
const project = computed(() => (projectId.value ? props.projecten.get(projectId.value) ?? null : null))
const naam = computed(() => (projectId.value ? project.value?.naam ?? 'Onbekend project' : 'Afwezig'))
const oppervlakte = computed(() => (project.value?.m2 ? `${project.value.m2.toLocaleString('nl-NL')} m²` : null))
/** De keuze bij Wat: een van de werksoorten, leeg, of 'anders'. */
const werksoort = computed({
  get: () => (anders.value ? 'anders' : notitie.value),
  set: (v: string) => {
    anders.value = v === 'anders'
    notitie.value = anders.value ? '' : v
  },
})
const mensen = computed(() => (persoon.value && !props.mensen.includes(persoon.value) ? [...props.mensen, persoon.value] : props.mensen))

/** Een duur in de grootste eenheid die precies past. */
function zetDuur(uren: number) {
  eenheid.value = uren % UREN_PER_DAG === 0 ? 'dagen' : uren % UREN_PER_DAGDEEL === 0 ? 'dagdelen' : 'uren'
  aantal.value = uren / FACTOR[eenheid.value]
}

watch(() => props.open, async (o) => {
  if (!o) return venster.value?.open && venster.value.close()
  const start = o.soort === 'nieuw' ? o.start : o.start ?? begin(o.blok)
  const p = plek(start)
  persoon.value = o.soort === 'nieuw' ? o.persoon : o.persoon ?? o.blok.persoon
  datum.value = naarIso(p.dag)
  uur.value = p.uur
  notitie.value = o.soort === 'blok' ? o.blok.notitie ?? '' : ''
  anders.value = !!notitie.value && !WERKSOORTEN.includes(notitie.value)
  manier.value = 'invullen'
  if (o.soort === 'blok') zetDuur(o.blok.uren)
  else {
    aantal.value = vorige.value.aantal
    eenheid.value = vorige.value.eenheid
  }
  await nextTick()
  if (!venster.value?.open) venster.value?.showModal()
  if (props.bewerken) aantalVeld.value?.select()
  else sluitKnop.value?.focus()
})

const uren = computed(() => Math.round((Number(aantal.value) || 0) * FACTOR[eenheid.value]))
/** Een blok dat vóór de weken in beeld begint, mag op zijn eigen dag blijven. */
const vroegste = computed(() => (blok.value && blok.value.van < props.bereik.van ? blok.value.van : props.bereik.van))
const buiten = computed(() => !!naarDatum(datum.value) && (datum.value < vroegste.value || datum.value > props.bereik.tot))
const geldig = computed(() => uren.value >= 1 && uren.value <= MAX_UREN && !!naarDatum(datum.value) && !buiten.value && !!persoon.value)
const dag = computed(() => naarDatum(datum.value))
const weekend = computed(() => !!dag.value && (dag.value.getDay() === 0 || dag.value.getDay() === 6))
const vanaf = computed(() => (dag.value ? moment(dag.value, uur.value) : 0))
const plaatsing = computed(() => ({
  id: blok.value?.id, persoon: persoon.value, project_id: projectId.value, notitie: notitie.value.trim() || null, vanaf: vanaf.value, uren: uren.value,
}))
const bezet = computed(() => geldig.value && botst(props.blokken, plaatsing.value))
let teller = 0
const proefId = () => `proef-${++teller}`
const invullen = computed(() => (geldig.value ? plaats(props.blokken, plaatsing.value, 'invullen', proefId) : null))
const tussen = computed(() => (geldig.value && bezet.value ? plaats(props.blokken, plaatsing.value, 'tussenvoegen', proefId) : null))
/** Alleen een keuze als tussenvoegen echt iets opschuift (afwezigheid en vrije tijd schuiven nooit), en alleen voor het MT en de projectmanagers. */
const keuze = computed(() => props.overal && (tussen.value?.opgeschoven ?? 0) > 0)
const bezetTekst = computed(() => ((tussen.value?.opgeschoven ?? 0) > 0 ? 'Daar staat al werk: het komt in de eerste vrije uren. ' : `${persoon.value} is dan afwezig of vrij. `))
const ongewijzigd = computed(() => !!blok.value && blok.value.persoon === persoon.value && begin(blok.value) === vanaf.value
  && blok.value.uren === uren.value && (blok.value.notitie ?? '') === notitie.value.trim())

const zinInvullen = computed(() => {
  const v = invullen.value
  if (!v) return ''
  const n = v.stukken.length
  return `${periode(v.stukken[0]![0], v.stukken.at(-1)![1])}${n > 1 ? `, in ${n} stukken om het andere werk heen` : ''}`
})
const zinTussen = computed(() => {
  const v = tussen.value
  if (!v) return ''
  const n = v.opgeschoven
  return `Begint ${beginTekst(v.stukken[0]![0])}. ${n === 1 ? '1 blok schuift' : `${n} blokken schuiven`} op, tot ${dagTekst(plek(v.laatste - 1).dag)}.`
})

function snel(s: (typeof SNEL)[number]) {
  aantal.value = s.aantal
  eenheid.value = s.eenheid
}
function stap(d: -1 | 1) {
  aantal.value = Math.max(1, (Number(aantal.value) || 0) + d)
}

function bewaar() {
  if (!geldig.value || !props.open) return
  if (ongewijzigd.value) return emit('sluit')
  if (props.open.soort === 'nieuw') vorige.value = { aantal: Number(aantal.value), eenheid: eenheid.value }
  const w = plaats(props.blokken, plaatsing.value, keuze.value ? manier.value : 'invullen', () => crypto.randomUUID())
  const wat = props.open.soort === 'nieuw' ? `${naam.value} ingepland bij ${persoon.value}` : `${naam.value} gewijzigd`
  emit('klaar', { bewaar: w.bewaar, weg: w.weg }, wat)
}
function weg() {
  if (blok.value) emit('klaar', { bewaar: [], weg: [blok.value.id] }, `${naam.value} weggehaald`)
}
</script>

<template>
  <dialog ref="venster" class="datumvenster ip-venster" aria-labelledby="ip-venster-titel" @close="emit('sluit')" @click.self="emit('sluit')">
    <form v-if="open" class="datumvenster-in" @submit.prevent="bewaar">
      <header class="datumvenster-kop">
        <div>
          <span class="label ip-venster-label">
            <template v-if="project"><i class="fase-stip" :style="{ background: faseKleur(project.fase) }" aria-hidden="true" />{{ project.nummer ?? project.plaats ?? '' }}</template>
            <template v-else-if="!projectId">Vakantie, vrij of ziek</template>
          </span>
          <h2 id="ip-venster-titel">{{ open.soort === 'nieuw' ? `${naam} inplannen` : naam }}</h2>
        </div>
        <button ref="sluitKnop" type="button" class="sluit-knop" aria-label="Sluiten" @click="emit('sluit')">
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2l12 12M14 2L2 14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
        </button>
      </header>

      <template v-if="bewerken">
        <div class="datumvenster-veld">
          <span class="label">Hoeveel</span>
          <div class="ip-aantal">
            <button type="button" class="knop klein" aria-label="Minder" @click="stap(-1)">−</button>
            <input ref="aantalVeld" v-model.number="aantal" class="veld" type="number" min="1" step="1" inputmode="numeric" aria-label="Aantal">
            <button type="button" class="knop klein" aria-label="Meer" @click="stap(1)">+</button>
            <div class="seg" role="group" aria-label="Eenheid">
              <button v-for="e in (['uren', 'dagdelen', 'dagen'] as const)" :key="e" type="button" :aria-pressed="eenheid === e" @click="eenheid = e">{{ e }}</button>
            </div>
          </div>
          <div class="datumvenster-snel">
            <button v-for="s in SNEL" :key="s.naam" type="button" class="knop" :class="{ zwart: aantal === s.aantal && eenheid === s.eenheid }" @click="snel(s)">{{ s.naam }}</button>
          </div>
        </div>

        <div class="ip-velden">
          <label class="datumvenster-veld"><span class="label">Wie</span>
            <select v-model="persoon" class="veld"><option v-for="m in mensen" :key="m" :value="m">{{ m }}</option></select>
          </label>
          <label class="datumvenster-veld"><span class="label">Begint</span>
            <input v-model="datum" class="veld" type="date" required :min="vroegste" :max="bereik.tot">
          </label>
          <label class="datumvenster-veld"><span class="label">Om</span>
            <select v-model.number="uur" class="veld">
              <optgroup label="Ochtend"><option v-for="i in [0, 1, 2, 3]" :key="i" :value="i">{{ BEGINTIJD[i] }}</option></optgroup>
              <optgroup label="Middag"><option v-for="i in [4, 5, 6, 7]" :key="i" :value="i">{{ BEGINTIJD[i] }}</option></optgroup>
            </select>
          </label>
        </div>
        <p v-if="buiten" class="klein ip-let-op">Kies een dag vanaf {{ dagTekst(naarDatum(vroegste)!) }}. Eerder? Ga dan eerst naar die week.</p>
        <p v-else-if="weekend" class="klein ip-let-op">Dat is een weekenddag: het begint maandag 8:00.</p>

        <div v-if="projectId" class="ip-wat">
          <label class="datumvenster-veld"><span class="label">Wat (optioneel)</span>
            <select v-model="werksoort" class="veld">
              <option value="">Kies wat je doet</option>
              <option v-for="s in WERKSOORTEN" :key="s" :value="s">{{ s }}</option>
              <option value="anders">Anders…</option>
            </select>
          </label>
          <div v-if="project" class="datumvenster-veld"><span class="label">Oppervlakte</span>
            <span class="ip-m2" :class="{ leeg: !oppervlakte }">{{ oppervlakte ?? 'Niet ingevuld' }}</span>
          </div>
          <input v-if="anders" v-model="notitie" class="veld" maxlength="200" aria-label="Wat anders" placeholder="Typ wat je doet">
        </div>
        <label v-else class="datumvenster-veld"><span class="label">Waarom (optioneel)</span>
          <input v-model="notitie" class="veld" maxlength="200" placeholder="Bijvoorbeeld vakantie">
        </label>

        <fieldset v-if="keuze" class="ip-manier">
          <legend class="label">{{ persoon }} heeft dan al werk</legend>
          <label :class="{ gekozen: manier === 'invullen' }">
            <input v-model="manier" type="radio" value="invullen">
            <span><b>Invullen</b>: de eerste vrije uren vanaf dat moment; wat er staat blijft liggen.<small>{{ zinInvullen }}</small></span>
          </label>
          <label :class="{ gekozen: manier === 'tussenvoegen' }">
            <input v-model="manier" type="radio" value="tussenvoegen">
            <span><b>Tussenvoegen</b>: het begint precies daar, en wat in de weg staat schuift op.<small>{{ zinTussen }}</small></span>
          </label>
        </fieldset>
        <p v-else-if="geldig" class="ip-zin"><template v-if="bezet">{{ bezetTekst }}</template>{{ duur(uren) }}: {{ zinInvullen }}</p>

        <div class="datumvenster-knoppen">
          <button type="submit" class="knop zwart" :disabled="!geldig">{{ open.soort === 'nieuw' ? 'Inplannen' : 'Opslaan' }}</button>
          <button v-if="blok" type="button" class="knop" @click="weg">Weghalen</button>
          <button type="button" class="knop" @click="emit('sluit')">Annuleren</button>
          <NuxtLink v-if="project" class="link" :to="`/projecten/${project.slug}`">Naar de kaart</NuxtLink>
        </div>
      </template>

      <template v-else-if="blok">
        <dl class="velden ip-gegevens">
          <dt>Wie</dt><dd>{{ blok.persoon }}</dd>
          <dt>Wanneer</dt><dd>{{ periode(begin(blok), einde(blok)) }}</dd>
          <dt>Hoeveel</dt><dd>{{ duur(blok.uren) }}</dd>
          <template v-if="blok.notitie"><dt>{{ projectId ? 'Wat' : 'Waarom' }}</dt><dd>{{ blok.notitie }}</dd></template>
          <template v-if="project"><dt>Oppervlakte</dt><dd>{{ oppervlakte ?? 'Niet ingevuld' }}</dd></template>
          <template v-if="blok.gewijzigd_door"><dt>Ingepland door</dt><dd>{{ blok.gewijzigd_door }}</dd></template>
        </dl>
        <div class="datumvenster-knoppen">
          <NuxtLink v-if="project" class="knop zwart" :to="`/projecten/${project.slug}`">Naar de kaart</NuxtLink>
          <button type="button" class="knop" @click="emit('sluit')">Sluiten</button>
        </div>
      </template>
    </form>
  </dialog>
</template>
