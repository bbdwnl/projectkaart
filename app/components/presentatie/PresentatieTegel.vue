<script setup lang="ts">
import { balkTekst, dagenKort, kaartjeInfo, type Kaartje } from '~/lib/overzicht'
import { rollenKort } from '~/lib/fasen'
import { fmt } from '~/lib/datum'
import { standTekst } from '~/lib/presentatie'

// Een project op het scherm: nummer, naam, de stand in woorden en de kleurenbalk van de taken. Met details ook de
// plaats, de mensen, de aantallen en de volgende mijlpaal. De hoogte ligt vast (KOLOM_MATEN in lib/presentatie.ts).
const props = defineProps<{ k: Kaartje, details: boolean, nu: Date }>()
const stand = computed(() => standTekst(props.k.t))
const info = computed(() => (props.details ? kaartjeInfo(props.k, props.nu) : null))
/** Nummer en plaats; een project zonder nummer begint niet met een losse punt. */
const kop = computed(() => [props.k.p.nummer, info.value?.waar].filter(Boolean).join(' · '))
</script>

<template>
  <article class="pr-tegel" :class="{ details }" :data-licht="stand.licht">
    <p class="pr-tegel-kop">
      <span class="pr-nummer">{{ kop }}</span>
      <span class="pr-stand">{{ stand.tekst }}</span>
    </p>
    <p class="pr-naam-project" :title="k.p.naam">{{ k.p.naam }}</p>
    <span class="pr-takenbalk" role="img" :aria-label="balkTekst(k.t)">
      <i data-licht="telaat" :style="{ flexGrow: k.t.telaat }" /><i data-licht="letop" :style="{ flexGrow: k.t.letop }" />
      <i data-licht="klaar" :style="{ flexGrow: k.t.klaar }" /><i data-licht="open" :style="{ flexGrow: k.t.open }" />
    </span>
    <template v-if="info">
      <p class="pr-regel pr-cijfers">
        <span class="pr-aantallen">
          <b v-if="k.t.telaat" data-licht="telaat">{{ k.t.telaat }} te laat</b>
          <b v-if="k.t.letop" data-licht="letop">{{ k.t.letop }} let op</b>
          <b>{{ k.t.klaar }}/{{ info.totaal }} klaar</b>
        </span>
        <span class="pr-mensen">
          <template v-if="info.mensen.length"><template v-for="m in info.mensen" :key="m.rol"><small>{{ m.rol }}</small> {{ m.naam }}&ensp;</template></template>
          <i v-else>{{ rollenKort(k.p.fase) }} nog niet gekozen</i>
        </span>
      </p>
      <p class="pr-regel">
        <span v-if="info.mijlpaal">{{ info.mijlpaal.naam }} <b>{{ fmt(info.mijlpaal.datum) }}</b> · {{ dagenKort(info.mijlpaal.dagen) }}</span>
        <span v-else><i>Nog geen datum</i></span>
      </p>
    </template>
  </article>
</template>
