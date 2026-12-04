<script setup lang="ts">
import type { SchermMijlpaal } from '~/lib/presentatie'
import { SOORTEN, type Signaal } from '~/lib/signalen'
import type { Actiepunt } from '~/lib/actiepunten'
import { dagenKort } from '~/lib/overzicht'
import { dagen, dagenTussen, naarDatum } from '~/lib/datum'

// De zijbalk van de presentatie (Extra info): wat eraan komt en wat aandacht vraagt. Drie blokken van gelijke hoogte.
// Elk blok toont de regels die er helemaal in passen, met "+ 3 meer" eronder: op een scherm aan de muur scrolt niets.
const props = defineProps<{ mijlpalen: SchermMijlpaal[], signalen: Signaal[], acties: Actiepunt[], nu: Date }>()

const dagMaand = (d: Date) => `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}`
const teLaat = (x: Actiepunt) => `${dagen(dagenTussen(naarDatum(x.a.deadline)!, props.nu))} te laat`
/** De projecten bij een aandachtspunt, als de tekst ze niet al noemt (zoals op het tabblad Aandachtspunten). */
const erbij = (s: Signaal) => (s.projecten.length > 1 || !s.tekst.startsWith(s.projecten[0]?.naam ?? '\0') ? s.projecten.map(p => p.naam).join(' · ') : '')

// ---------- Wat past ----------
const BLOKKEN = ['mijlpalen', 'signalen', 'acties'] as const
type Blok = typeof BLOKKEN[number]
const lijsten = ref<Partial<Record<Blok, HTMLElement>>>({})
const wortel = ref<HTMLElement>()
/** Per blok hoeveel regels er getoond worden; eerst alles tekenen, dan meten wat er helemaal in past. */
const toon = reactive<Record<Blok, number>>({ mijlpalen: Infinity, signalen: Infinity, acties: Infinity })
const totaal = computed<Record<Blok, number>>(() => ({ mijlpalen: props.mijlpalen.length, signalen: props.signalen.length, acties: props.acties.length }))
const meer = (b: Blok) => Math.max(0, totaal.value[b] - toon[b])

let bezig = false
async function meet() {
  if (bezig) return
  bezig = true
  for (const b of BLOKKEN) toon[b] = Infinity
  await nextTick()
  for (const b of BLOKKEN) {
    const el = lijsten.value[b]
    if (!el) continue
    const onder = el.getBoundingClientRect().bottom + 0.5
    toon[b] = [...el.children].filter(li => li.getBoundingClientRect().bottom <= onder).length
  }
  await nextTick()
  bezig = false
}
let meter: ResizeObserver | undefined
onMounted(() => {
  meter = new ResizeObserver(() => meet())
  if (wortel.value) meter.observe(wortel.value)
})
onBeforeUnmount(() => meter?.disconnect())
watch(() => [props.mijlpalen, props.signalen, props.acties], meet, { flush: 'post' })
</script>

<template>
  <aside ref="wortel" class="pr-zijbalk" aria-label="Wat eraan komt en wat aandacht vraagt">
    <section class="pr-blok">
      <p class="pr-blok-kop" role="heading" aria-level="2">Komende mijlpalen <span>{{ mijlpalen.length }}</span></p>
      <ul :ref="el => { lijsten.mijlpalen = el as HTMLElement }" class="pr-lijst">
        <li v-for="(m, i) in mijlpalen" v-show="i < toon.mijlpalen" :key="`${i}-${m.project}-${m.naam}`" class="pr-mijlpaal">
          <b class="pr-datum">{{ dagMaand(m.datum) }}</b>
          <span class="pr-wat"><b>{{ m.project }}</b><small>{{ m.naam }}</small></span>
          <span class="pr-wanneer">{{ dagenKort(m.dagen) }}</span>
        </li>
      </ul>
      <p class="pr-blok-voet">{{ mijlpalen.length ? (meer('mijlpalen') ? `+ ${meer('mijlpalen')} meer` : '') : 'Niets in de komende 35 dagen' }}</p>
    </section>
    <section class="pr-blok">
      <p class="pr-blok-kop" role="heading" aria-level="2">Aandachtspunten <span>{{ signalen.length }}</span></p>
      <ul :ref="el => { lijsten.signalen = el as HTMLElement }" class="pr-lijst">
        <li v-for="(s, i) in signalen" v-show="i < toon.signalen" :key="i" class="pr-signaal">
          <span class="pr-soort" :data-licht="SOORTEN[s.soort].licht">{{ SOORTEN[s.soort].woord }}</span>
          <span class="pr-wat"><b>{{ s.tekst }}</b><small v-if="erbij(s)">{{ erbij(s) }}</small></span>
        </li>
      </ul>
      <p class="pr-blok-voet">{{ signalen.length ? (meer('signalen') ? `+ ${meer('signalen')} meer` : '') : 'Niets opvallends in de planning' }}</p>
    </section>
    <section class="pr-blok">
      <p class="pr-blok-kop" role="heading" aria-level="2">Acties te laat <span>{{ acties.length }}</span></p>
      <ul :ref="el => { lijsten.acties = el as HTMLElement }" class="pr-lijst">
        <li v-for="(x, i) in acties" v-show="i < toon.acties" :key="x.a.id" class="pr-actie">
          <span class="pr-wat"><b>{{ x.a.tekst }}</b><small>{{ x.p.naam }} · {{ x.a.actiehouder ?? 'geen actiehouder' }} · <em>{{ teLaat(x) }}</em></small></span>
        </li>
      </ul>
      <p class="pr-blok-voet">{{ acties.length ? (meer('acties') ? `+ ${meer('acties')} meer` : '') : 'Geen acties te laat' }}</p>
    </section>
  </aside>
</template>
