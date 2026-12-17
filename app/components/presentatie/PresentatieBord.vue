<script setup lang="ts">
import type { BordIndeling, BordRij } from '~/lib/presentatie'
import { faseInfo, faseKleur, ROLLEN } from '~/lib/fasen'
import { dagenKort } from '~/lib/overzicht'
import { fmt } from '~/lib/datum'

// De weergave Vertrekbord (voorinstelling Creatief): één regel per project, op volgorde van de eerstvolgende mijlpaal,
// zoals het bord op een station. Bij het verversen en bij een andere pagina klappen de regels één voor één om.
// De pagina rekent uit hoe groot de regels kunnen zijn en of er pagina's nodig zijn (pasBord); dit onderdeel tekent.
/** rijHoogte: de hoogte van een regel in pixels bij schaal 1 (bordRijHoogte). meer: hoeveel projecten buiten de top vallen. */
// meerAlsRegel: "en nog 3 meer" is de laatste regel van het bord; anders (pagina's) staat het in de kop (bordMetMeer).
const props = defineProps<{ rijen: BordRij[], meer: number, meerAlsRegel: boolean, indeling: BordIndeling, rijHoogte: number, details: boolean, tik: number }>()
/** De regels van het bord, met als laatste "en nog 3 meer" (null) als dat een regel is. */
const regels = computed<(BordRij | null)[]>(() => (props.meer && props.meerAlsRegel ? [...props.rijen, null] : props.rijen))

/** Passen niet alle regels leesbaar op het scherm, dan elke twintig seconden de volgende pagina. */
const pagina = ref(0)
let wissel: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  wissel = setInterval(() => {
    if (props.indeling.paginas > 1) pagina.value = (pagina.value + 1) % props.indeling.paginas
  }, 20_000)
})
onBeforeUnmount(() => clearInterval(wissel))
watch(() => props.indeling.paginas, (n) => {
  if (pagina.value >= n) pagina.value = 0
})
const zichtbaar = computed(() => (props.indeling.paginas > 1
  ? regels.value.slice(pagina.value * props.indeling.perPagina, (pagina.value + 1) * props.indeling.perPagina)
  : regels.value))
/** De regels van deze pagina per paneel: het eerste paneel vol, dan het volgende. */
const panelen = computed(() => Array.from({ length: props.indeling.panelen }, (_, i) => zichtbaar.value.slice(i * props.indeling.perPaneel, (i + 1) * props.indeling.perPaneel)))
/** Achter de naam, klein: de plaats en het projectnummer. */
const erbij = (r: BordRij) => [r.k.p.plaats, r.k.p.nummer].filter(Boolean).join(' · ')
</script>

<template>
  <div class="pr-bord" :class="{ details }" :style="{ '--pr-panelen': indeling.panelen, '--pr-rij': `${rijHoogte / 16}em` }" aria-label="Projecten op volgorde van de eerstvolgende mijlpaal">
    <div v-for="(paneel, n) in panelen" :key="n" class="pr-paneel-bord" role="table">
      <div class="pr-bord-kop" role="row">
        <span role="columnheader">Datum</span>
        <span role="columnheader">Project</span>
        <span role="columnheader">Mijlpaal<template v-if="details"> · fase</template></span>
        <span v-if="details" role="columnheader">Wie</span>
        <span role="columnheader" class="pr-bord-stand">Stand<b v-if="n === panelen.length - 1 && (indeling.paginas > 1 || (meer && !meerAlsRegel))" class="pr-pagina"><template v-if="meer && !meerAlsRegel">en nog {{ meer }} meer</template><template v-if="indeling.paginas > 1"><template v-if="meer && !meerAlsRegel"> · </template>{{ pagina + 1 }} / {{ indeling.paginas }}</template></b></span>
      </div>
      <template v-for="(r, i) in paneel" :key="`${tik}-${pagina}-${r?.k.p.id ?? 'meer'}`">
        <div v-if="r" class="pr-bord-rij" role="row" :style="{ '--pr-i': n * indeling.perPaneel + i }">
          <span class="pr-b-datum" role="cell" :class="{ voorbij: r.mijlpaal && r.mijlpaal.dagen < 0 }">
            <b>{{ r.mijlpaal ? fmt(r.mijlpaal.datum) : '—' }}</b>
            <small v-if="r.mijlpaal">{{ dagenKort(r.mijlpaal.dagen) }}</small>
          </span>
          <span class="pr-b-project" role="cell"><b>{{ r.k.p.naam }}</b><small v-if="details && erbij(r)">{{ erbij(r) }}</small></span>
          <span class="pr-b-mijlpaal" role="cell">
            <b>{{ r.mijlpaal?.naam ?? 'nog geen datum' }}</b>
            <small v-if="details"><i :style="{ background: faseKleur(r.k.p.fase) }" aria-hidden="true" />{{ faseInfo(r.k.p.fase).naam }}</small>
          </span>
          <span v-if="details" class="pr-b-wie" role="cell"><template v-for="v in r.k.wie" :key="v.rol"><small>{{ ROLLEN[v.rol].kort }}</small> {{ v.wie ?? '—' }}&ensp;</template></span>
          <span class="pr-b-stand" role="cell"><b :data-licht="r.stand.licht">{{ r.stand.tekst }}</b></span>
        </div>
        <p v-else class="pr-bord-rij pr-bord-meer" :style="{ '--pr-i': n * indeling.perPaneel + i }">en nog {{ meer }} meer</p>
      </template>
    </div>
    <p v-if="!rijen.length" class="pr-geen">Geen projecten</p>
  </div>
</template>
