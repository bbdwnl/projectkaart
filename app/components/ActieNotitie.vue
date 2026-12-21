<script setup lang="ts">
// De notitie bij een actie uit het overleg (beslissing 68), onder de actie zelf. Niet elke actie heeft er een: eerst
// staat er alleen een knop, het veld komt pas als je die kiest. Klik ernaast of Opslaan bewaart, Escape laat alles
// zoals het was, een leeg veld haalt de notitie weg.
const props = defineProps<{
  notitie: string | null
  /** Waar de notitie bij hoort, voor wie de knoppen hoort in plaats van ziet. */
  bij: string
  /** Bewaart de notitie (null: weg) en zegt of het gelukt is; zo niet, dan blijft staan wat je typte. */
  bewaar: (notitie: string | null) => Promise<boolean>
}>()

const open = ref(false)
const bezig = ref(false)
const concept = ref('')
const veld = ref<HTMLTextAreaElement>()
const knop = ref<HTMLButtonElement>()

async function begin() {
  concept.value = props.notitie ?? ''
  open.value = true
  await nextTick()
  veld.value?.focus()
  veld.value?.setSelectionRange(concept.value.length, concept.value.length)
}
/** Terug naar de knop, met de focus erop als je met het toetsenbord werkt. */
async function sluit(focus = false) {
  open.value = false
  if (!focus) return
  await nextTick()
  knop.value?.focus()
}
async function slaOp(focus = false) {
  if (!open.value || bezig.value) return
  const nieuw = concept.value.trim() || null
  if (nieuw === props.notitie) return sluit(focus)
  bezig.value = true
  const gelukt = await props.bewaar(nieuw)
  bezig.value = false
  if (gelukt) sluit(focus)
}
/** Naar een ander venster (om iets te kopiëren) is niet klaar: dan houdt het veld de focus van de pagina. */
function verlaat() {
  if (document.activeElement !== veld.value) slaOp()
}
</script>

<template>
  <div class="actie-notitie">
    <div v-if="open" class="actie-notitie-veld">
      <textarea
        ref="veld" v-model="concept" class="veld" rows="2" maxlength="2000" placeholder="Hoe staat het ermee?" :readonly="bezig" :aria-label="`Notitie bij ${bij}`"
        @blur="verlaat" @keydown.esc.stop.prevent="sluit(true)" @keydown.enter.meta.prevent="slaOp(true)" @keydown.enter.ctrl.prevent="slaOp(true)"
      />
      <!-- mousedown.prevent: het veld houdt de focus, zodat Annuleren niet eerst opslaat. -->
      <div class="actie-notitie-knoppen" @mousedown.prevent>
        <button type="button" class="knop klein zwart" :disabled="bezig" title="Of Ctrl+Enter" @click="slaOp(true)">{{ bezig ? 'Bezig…' : 'Opslaan' }}</button>
        <button type="button" class="link" :disabled="bezig" @click="sluit(true)">Annuleren</button>
      </div>
    </div>
    <template v-else-if="notitie">
      <p>{{ notitie }}</p>
      <button ref="knop" type="button" class="actie-notitie-knop" :aria-label="`Notitie wijzigen bij ${bij}`" @click="begin">Notitie wijzigen</button>
    </template>
    <button v-else ref="knop" type="button" class="actie-notitie-knop" :aria-label="`Notitie toevoegen bij ${bij}`" @click="begin">+ Notitie toevoegen</button>
  </div>
</template>
