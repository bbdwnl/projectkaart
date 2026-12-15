<script setup lang="ts">
import { fmtMoment, vandaag } from '~/lib/datum'
import { DAADTEKST, handelingen, type Handeling } from '~/lib/planlog'

// De geschiedenis van Planning (beslissing 65): wie wat wanneer inplande, wijzigde of weghaalde, hoogstens twee maanden
// terug. Eén regel per handeling, de nieuwste bovenaan; wat er meeschoof, klap je eronder uit. Iedereen mag dit zien. Wat
// een ander wijzigt terwijl het venster openstaat, komt er vanzelf bij.
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ sluit: [] }>()
const bron = useBron()
const nu = vandaag()

const venster = ref<HTMLDialogElement>()
const sluitKnop = ref<HTMLButtonElement>()
const stand = ref<'laden' | 'klaar' | 'fout'>('laden')
const fout = ref('')
const alle = shallowRef<Handeling[]>([])
const zoek = ref('')
const alleenWeg = ref(false)
/** Hoeveel regels er staan; met Meer tonen komen er telkens zoveel bij. */
const PER = 50
const aantal = ref(PER)

let laadNr = 0
async function laad(stil = false) {
  const nr = ++laadNr
  if (!stil) stand.value = 'laden'
  try {
    const regels = await bron.planningGeschiedenis()
    if (nr !== laadNr) return
    alle.value = handelingen(regels)
    stand.value = 'klaar'
  } catch (e) {
    if (nr !== laadNr || stil) return
    fout.value = foutTekst(e)
    stand.value = 'fout'
  }
}
watch(() => props.open, async (o) => {
  if (!o) return venster.value?.open && venster.value.close()
  zoek.value = ''
  alleenWeg.value = false
  laad()
  await nextTick()
  if (!venster.value?.open) venster.value?.showModal()
  // Niet in het zoekveld: op de telefoon klapt dan het toetsenbord uit.
  sluitKnop.value?.focus()
})
useLive(() => (props.open ? [{ tabel: 'planning' }] : null), () => laad(true))

const gevonden = computed(() => {
  const woorden = zoek.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return alle.value.filter(h => (!alleenWeg.value || h.daad === 'weggehaald') && woorden.every(w => h.zoek.includes(w)))
})
watch([zoek, alleenWeg, () => props.open], () => (aantal.value = PER))
</script>

<template>
  <dialog ref="venster" class="datumvenster ip-geschiedenis" aria-labelledby="ip-geschiedenis-titel" @close="emit('sluit')" @click.self="emit('sluit')">
    <div v-if="open" class="datumvenster-in">
      <header class="datumvenster-kop">
        <div>
          <h2 id="ip-geschiedenis-titel">Geschiedenis</h2>
          <p class="klein">Wie wat wanneer wijzigde op Planning, tot twee maanden terug.</p>
        </div>
        <button ref="sluitKnop" type="button" class="sluit-knop" aria-label="Sluiten" @click="emit('sluit')">
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2l12 12M14 2L2 14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
        </button>
      </header>

      <div v-if="stand === 'laden'" class="laden" aria-busy="true"><span class="laden-regel" /><span class="laden-regel" /></div>
      <div v-else-if="stand === 'fout'" class="leeg-staat">{{ fout }} <button type="button" class="link" @click="laad()">Probeer het opnieuw</button></div>
      <p v-else-if="!alle.length" class="leeg-staat">Nog niets gewijzigd. Elke wijziging op Planning komt hier te staan.</p>
      <template v-else>
        <div class="ip-geschiedenis-filter">
          <input v-model="zoek" class="veld" type="search" placeholder="Zoek op naam of project" aria-label="Zoek in de geschiedenis op naam of project">
          <div class="seg" role="group" aria-label="Welke wijzigingen">
            <button type="button" :aria-pressed="!alleenWeg" @click="alleenWeg = false">Alles</button>
            <button type="button" :aria-pressed="alleenWeg" @click="alleenWeg = true">Weggehaald</button>
          </div>
        </div>
        <ol v-if="gevonden.length" class="log">
          <li v-for="h in gevonden.slice(0, aantal)" :key="h.id" :class="{ weg: h.daad === 'weggehaald' }">
            <time :datetime="h.op">{{ fmtMoment(h.op, nu) }}</time>
            <b>{{ h.door }}</b> {{ DAADTEKST[h.daad][0] }} <b>{{ h.wat }}</b> {{ DAADTEKST[h.daad][1] }}
            <small>{{ h.waar }}</small>
            <details v-if="h.mee.length">
              <summary>{{ h.mee.length === 1 ? 'Nog 1 wijziging' : `Nog ${h.mee.length} wijzigingen` }} in het andere werk</summary>
              <ul><li v-for="(m, i) in h.mee" :key="i">{{ m }}</li></ul>
            </details>
          </li>
        </ol>
        <p v-else class="leeg-staat">Niets gevonden{{ zoek.trim() ? ` met "${zoek.trim()}"` : '' }}{{ alleenWeg ? ' bij wat is weggehaald' : '' }}.</p>
        <button v-if="gevonden.length > aantal" type="button" class="knop klein ip-geschiedenis-meer" @click="aantal += PER">Meer tonen ({{ gevonden.length - aantal }})</button>
      </template>
    </div>
  </dialog>
</template>
