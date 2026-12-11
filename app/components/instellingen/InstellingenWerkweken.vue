<script setup lang="ts">
import type { Werkweek } from '~/lib/types'
import { DAGDELEN, UREN_PER_DAGDEEL, UREN_PER_WEEK, werkweekVan } from '~/lib/inplannen'

// Per persoon op Planning: hoeveel uur per week, en welke dagdelen vast vrij zijn (beslissing 57). Een vakje aanzetten
// past de uren aan (vrijdagmiddag vrij is 36 uur); daarna kun je de uren nog zelf veranderen, bijvoorbeeld voor
// iemand die 4 × 9 uur werkt. Wie op 40 uur zonder vrije dagdelen staat, komt niet in de lijst (dat is de standaard).
const weken = defineModel<Werkweek[]>({ required: true })
const props = defineProps<{ namen: string[] }>()
const DAGEN = ['ma', 'di', 'wo', 'do', 'vr']

const van = (naam: string) => werkweekVan(weken.value, naam)
function zet(naam: string, w: Pick<Werkweek, 'uren' | 'vrij'>) {
  const nieuw = props.namen.map(n => (n === naam ? { naam, ...w } : van(n)))
  weken.value = nieuw.filter(x => x.uren !== UREN_PER_WEEK || x.vrij.length)
}
function zetUren(naam: string, e: Event) {
  const invoer = e.target as HTMLInputElement
  const uren = Math.round(Number(invoer.value))
  if (!(uren >= 1 && uren <= UREN_PER_WEEK)) {
    invoer.value = String(van(naam).uren)
    return
  }
  zet(naam, { uren, vrij: van(naam).vrij })
}
function wissel(naam: string, i: number) {
  const oud = van(naam).vrij
  const vrij = oud.includes(i) ? oud.filter(x => x !== i) : [...oud, i].sort((a, b) => a - b)
  if (vrij.length >= DAGDELEN.length) return
  zet(naam, { uren: UREN_PER_WEEK - vrij.length * UREN_PER_DAGDEEL, vrij })
}
</script>

<template>
  <div class="inst-werkweken">
    <span class="label">Werkweek</span>
    <p v-if="!namen.length" class="klein">Zet eerst hierboven wie je inplant.</p>
    <div v-for="n in namen" :key="n" class="inst-werkweek">
      <b>{{ n }}</b>
      <label class="inst-uren">
        <input class="veld" type="number" min="1" :max="UREN_PER_WEEK" step="1" inputmode="numeric" :value="van(n).uren" :aria-label="`Uren per week van ${n}`" @change="e => zetUren(n, e)">
        uur per week
      </label>
      <div class="inst-dagdelen" role="group" :aria-label="`Vaste vrije dagdelen van ${n}`">
        <span v-for="(d, dag) in DAGEN" :key="d" class="inst-dag">
          <small>{{ d }}</small>
          <button
            v-for="deel in [0, 1]" :key="deel" type="button" :aria-pressed="van(n).vrij.includes(dag * 2 + deel)"
            :aria-label="`${DAGDELEN[dag * 2 + deel]} vrij`" :title="`${DAGDELEN[dag * 2 + deel]}: ${van(n).vrij.includes(dag * 2 + deel) ? 'vrij' : 'werkt'}`"
            @click="wissel(n, dag * 2 + deel)"
          />
        </span>
      </div>
    </div>
    <p v-if="namen.length" class="klein">Een vakje aan is een vast vrij dagdeel (links de ochtend, rechts de middag): daar plant de planning niets. De uren passen zich aan; je kunt ze daarna nog zelf veranderen.</p>
  </div>
</template>
