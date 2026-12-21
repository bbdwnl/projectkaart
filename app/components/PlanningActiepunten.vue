<script setup lang="ts">
import { houdersVan, pastActie, type ActieFilter, type ActieStand, type Actiepunt } from '~/lib/actiepunten'
import { dagen, dagenTussen, fmt, fmtMoment, naarDatum } from '~/lib/datum'

// Actiepunten (beslissing 52): de acties uit het overleg van alle projecten, op Projecten naast de Aandachtspunten.
// Open eerst, het dringendste bovenaan. Gereed vink je hier af of terug en een notitie zet je eronder (beslissing 68); de
// rest wijzig je op de kaart onder Acties.
const props = defineProps<{ lijst: Actiepunt[], nu: Date, bewaarNotitie: (x: Actiepunt, notitie: string | null) => Promise<boolean> }>()
const emit = defineEmits<{ gereed: [x: Actiepunt, gereed: boolean] }>()
const filter = ref<ActieFilter>('open')
const houder = ref('alle')

const houders = computed(() => houdersVan(props.lijst))
const zonderHouder = computed(() => props.lijst.some(x => !x.a.actiehouder))
const zichtbaar = computed(() => props.lijst.filter(x => pastActie(x, filter.value, houder.value)))
const aantal = (f: ActieFilter) => props.lijst.filter(x => pastActie(x, f, houder.value)).length
const teLaat = computed(() => props.lijst.filter(x => x.stand === 'telaat' && pastActie(x, 'open', houder.value)).length)
const selectie = computed(() => houder.value === 'alle' ? '' : houder.value === 'geen' ? ' zonder actiehouder' : ` voor ${houder.value}`)

const STAND: Record<ActieStand, { licht: 'telaat' | 'open' | 'klaar', woord: string }> = {
  telaat: { licht: 'telaat', woord: 'Te laat' },
  open: { licht: 'open', woord: 'Open' },
  gereed: { licht: 'klaar', woord: 'Gereed' },
}
function wanneer(x: Actiepunt): string {
  if (x.stand === 'gereed') return x.a.gereed_op ? `gereed ${x.a.gereed_door ? `door ${x.a.gereed_door} ` : ''}· ${fmtMoment(x.a.gereed_op, props.nu)}` : 'gereed'
  const d = naarDatum(x.a.deadline)
  if (!d) return 'geen deadline'
  return x.stand === 'telaat' ? `${dagen(dagenTussen(d, props.nu))} te laat (${fmt(d)})` : `deadline ${fmt(d)}`
}
</script>

<template>
  <section class="actiepunten" aria-label="Actiepunten van alle projecten">
    <p class="klein">
      De acties uit het overleg van alle projecten, het dringendste bovenaan.
      {{ aantal('open') }} open<template v-if="teLaat">, <b class="te-laat">{{ teLaat }} te laat</b></template>{{ selectie }}.
      Gereed vink je hier af en een notitie zet je eronder; wat, wie en wanneer wijzig je op de kaart onder Acties.
    </p>
    <div class="filters">
      <div class="seg" role="group" aria-label="Welke acties">
        <button type="button" :aria-pressed="filter === 'open'" @click="filter = 'open'">Open <span class="n">{{ aantal('open') }}</span></button>
        <button type="button" :aria-pressed="filter === 'gereed'" @click="filter = 'gereed'">Gereed <span class="n">{{ aantal('gereed') }}</span></button>
        <button type="button" :aria-pressed="filter === 'alles'" @click="filter = 'alles'">Alles <span class="n">{{ aantal('alles') }}</span></button>
      </div>
      <select v-model="houder" class="veld pil" aria-label="Actiehouder">
        <option value="alle">Alle actiehouders</option>
        <option v-for="n in houders" :key="n" :value="n">{{ n }}</option>
        <option v-if="zonderHouder || houder === 'geen'" value="geen">Zonder actiehouder</option>
      </select>
    </div>
    <TransitionGroup v-if="zichtbaar.length" tag="ul" name="rij" class="actiepunten-lijst">
      <li v-for="x in zichtbaar" :key="x.a.id" :class="x.stand">
        <StatusTab :licht="STAND[x.stand].licht" :woord="STAND[x.stand].woord" />
        <div class="actiepunt">
          <span class="actiepunt-wat">{{ x.a.tekst }}</span>
          <small>
            <NuxtLink :to="`/projecten/${x.p.slug}#acties`">{{ x.p.naam }} · actie {{ x.nr }}</NuxtLink>
            · {{ x.a.actiehouder ?? 'geen actiehouder' }} · <span class="actiepunt-wanneer" :class="{ 'te-laat': x.stand === 'telaat' }">{{ wanneer(x) }}</span>
          </small>
          <ActieNotitie :notitie="x.a.notitie" :bij="`${x.p.naam}, actie ${x.nr}`" :bewaar="n => bewaarNotitie(x, n)" />
        </div>
        <label class="akkoord" :title="x.a.gereed ? 'Weer open' : 'Gereed'">
          <input type="checkbox" :checked="x.a.gereed" :aria-label="`${x.p.naam}, actie ${x.nr} gereed`" @change="e => emit('gereed', x, (e.target as HTMLInputElement).checked)">
        </label>
      </li>
    </TransitionGroup>
    <p v-else class="leeg-staat">
      {{ !lijst.length ? 'Nog geen acties. Acties zet je per project op de kaart onder Acties.' : filter === 'open' ? 'Niets open' : filter === 'gereed' ? 'Niets gereed' : 'Niets' }}<template v-if="lijst.length">{{ selectie }}.</template>
    </p>
  </section>
</template>
