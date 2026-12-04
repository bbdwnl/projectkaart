<script setup lang="ts">
import type { Feedback } from '~/lib/types'
import { apparaat, paginaVan, pastFeedback, type FeedbackFilter } from '~/lib/feedback'
import { fmtMoment, vandaag } from '~/lib/datum'

// Feedback (beslissing 54): wat collega's met de knop Feedback rechtsonder stuurden. Alleen het MT ziet dit; de
// database laat anderen niets lezen. Open eerst, de nieuwste bovenaan; afgehandeld vink je hier af of terug.
const emit = defineEmits<{ open: [aantal: number] }>()
const bron = useBron()
const { toon } = useToast()
const nu = vandaag()
const stand = ref<'laden' | 'klaar' | 'fout'>('laden')
const fout = ref('')
const lijst = ref<Feedback[]>([])
const filter = ref<FeedbackFilter>('open')

async function laad() {
  stand.value = 'laden'
  try {
    lijst.value = await bron.feedback()
    stand.value = 'klaar'
  } catch (e) {
    fout.value = foutTekst(e)
    stand.value = 'fout'
  }
}
onMounted(laad)

const aantal = (f: FeedbackFilter) => lijst.value.filter(x => pastFeedback(x, f)).length
const zichtbaar = computed(() => lijst.value.filter(x => pastFeedback(x, filter.value)))
watch(() => aantal('open'), n => emit('open', n), { immediate: true })

/** Meteen op het scherm; bij een fout terug. */
async function zet(f: Feedback, afgehandeld: boolean) {
  const vervang = (nieuw: Feedback) => (lijst.value = lijst.value.map(x => (x.id === f.id ? nieuw : x)))
  vervang({ ...f, afgehandeld })
  try {
    vervang(await bron.zetFeedbackAfgehandeld(f.id, afgehandeld))
    toon(afgehandeld ? 'Afgehandeld' : 'Weer open')
  } catch (e) {
    vervang(f)
    toon(foutTekst(e), 'fout')
  }
}
</script>

<template>
  <section class="blok instellingen">
    <div class="blokkop">
      <div>
        <h2>Feedback</h2>
        <p class="klein">Wat collega's met de knop Feedback rechtsonder hebben gestuurd, de nieuwste bovenaan. Alleen het MT ziet dit. Is iets opgepakt, zet het dan op Afgehandeld.</p>
      </div>
      <button type="button" class="knop klein" :disabled="stand === 'laden'" @click="laad">Vernieuwen</button>
    </div>

    <div v-if="stand === 'laden'" class="laden" aria-busy="true"><span class="laden-regel" /><span class="laden-regel" /></div>
    <div v-else-if="stand === 'fout'" class="leeg-staat">{{ fout }} <button type="button" class="link" @click="laad">Probeer het opnieuw</button></div>
    <template v-else-if="lijst.length">
      <div class="filters">
        <div class="seg" role="group" aria-label="Welke feedback">
          <button type="button" :aria-pressed="filter === 'open'" @click="filter = 'open'">Open <span class="n">{{ aantal('open') }}</span></button>
          <button type="button" :aria-pressed="filter === 'afgehandeld'" @click="filter = 'afgehandeld'">Afgehandeld <span class="n">{{ aantal('afgehandeld') }}</span></button>
          <button type="button" :aria-pressed="filter === 'alles'" @click="filter = 'alles'">Alles <span class="n">{{ aantal('alles') }}</span></button>
        </div>
      </div>
      <TransitionGroup v-if="zichtbaar.length" tag="ol" name="rij" class="fb-lijst">
        <li v-for="f in zichtbaar" :key="f.id" :class="{ afgehandeld: f.afgehandeld }">
          <div class="fb-inhoud">
            <p class="fb-tekst">{{ f.tekst }}</p>
            <small>{{ f.door ?? 'Onbekend' }} · {{ fmtMoment(f.op, nu) }} · op <NuxtLink :to="paginaVan(f)" :title="`Naar ${f.pad}`">{{ f.pad }}</NuxtLink></small>
            <small v-if="f.element" class="fb-plek"><i class="feedback-stip" aria-hidden="true" />Plek gemarkeerd: {{ f.element }}</small>
            <small v-if="apparaat(f)">{{ apparaat(f) }}</small>
          </div>
          <span class="fb-acties">
            <button v-if="!f.afgehandeld" type="button" class="knop klein" @click="zet(f, true)">Afgehandeld</button>
            <button v-else type="button" class="link" @click="zet(f, false)">Weer open</button>
          </span>
        </li>
      </TransitionGroup>
      <div v-else class="leeg-staat">{{ filter === 'open' ? 'Niets open: alles is afgehandeld.' : 'Nog niets afgehandeld.' }}</div>
    </template>
    <div v-else class="leeg-staat">Nog geen feedback. Wat iemand met de knop Feedback stuurt, komt hier te staan.</div>
  </section>
</template>
