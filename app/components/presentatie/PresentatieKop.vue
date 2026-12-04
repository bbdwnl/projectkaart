<script setup lang="ts">
// De kop van de presentatie: het logo, de zin van het overzicht, wat de kleuren betekenen, de klok en wanneer het
// scherm voor het laatst is bijgewerkt.
defineProps<{ zin: string, klok: boolean, bijgewerkt: Date | null, storing: Date | null }>()

const nu = ref(new Date())
let tikker: ReturnType<typeof setInterval> | undefined
onMounted(() => (tikker = setInterval(() => (nu.value = new Date()), 20_000)))
onBeforeUnmount(() => clearInterval(tikker))

const tijd = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const dag = computed(() => nu.value.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }))
const LEGENDA = [
  { licht: 'telaat', woord: 'Te laat' },
  { licht: 'letop', woord: 'Let op' },
  { licht: 'klaar', woord: 'Klaar' },
  { licht: 'open', woord: 'Open' },
]
</script>

<template>
  <header class="pr-kop">
    <BbdwLogo class="pr-logo" />
    <div class="pr-titel">
      <p class="pr-zin" role="heading" aria-level="1">{{ zin }}</p>
      <ul class="pr-legenda" aria-label="Wat de kleuren betekenen">
        <li v-for="l in LEGENDA" :key="l.licht"><i :data-licht="l.licht" aria-hidden="true" />{{ l.woord }}</li>
      </ul>
    </div>
    <div class="pr-tijd">
      <template v-if="klok">
        <span class="pr-klok">{{ tijd(nu) }}</span>
        <span class="pr-dag">{{ dag }}</span>
      </template>
      <span v-if="bijgewerkt" class="pr-bijgewerkt" :class="{ storing }">Bijgewerkt {{ tijd(bijgewerkt) }}</span>
    </div>
  </header>
</template>
