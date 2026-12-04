<script setup lang="ts">
import type { Kaartje } from '~/lib/overzicht'
import { faseInfo, faseKleur, ROLLEN } from '~/lib/fasen'
import { KOLOM_MATEN, type KolomIndeling, type SchermFase } from '~/lib/presentatie'

// De weergave Kolommen: per fase een blok met de projecten als tegels, het dringendste eerst. De pagina rekent uit
// hoeveel tegels er onder elkaar passen en hoeveel kolommen elke fase krijgt (pasKolommen); dit onderdeel tekent.
const props = defineProps<{ kaartjes: Kaartje[], fasen: SchermFase[], indeling: KolomIndeling, details: boolean, nu: Date, tik: number }>()

const blokken = computed(() => props.fasen.map((f, i) => ({
  fase: f, naam: faseInfo(f).naam, kleur: faseKleur(f), rol: ROLLEN[faseInfo(f).rol].kort,
  kaartjes: props.kaartjes.filter(k => k.p.fase === f), kolommen: props.indeling.kolommen[i] ?? 1,
})))
/** Elke fase zo breed als zijn kolommen tegels, zodat alle tegels even breed zijn. De maten in em horen bij KOLOM_MATEN. */
const maten = computed(() => KOLOM_MATEN[props.details ? 'details' : 'basis'])
const som = computed(() => blokken.value.reduce((a, b) => a + b.kolommen, 0))
const breedte = (kolommen: number) => {
  const tussen = maten.value.tussen / 16
  const alleRuimte = (som.value - blokken.value.length) * tussen + (blokken.value.length - 1) * maten.value.faseTussen / 16
  return `calc((100% - ${alleRuimte}em) * ${kolommen} / ${som.value} + ${(kolommen - 1) * tussen}em)`
}
</script>

<template>
  <div class="pr-fasen" :style="{ '--pr-rijen': indeling.rijen }">
    <section v-for="b in blokken" :key="b.fase" class="pr-fase" :class="{ leeg: !b.kaartjes.length }" :style="{ width: breedte(b.kolommen), '--pr-kolommen': b.kolommen }" :aria-label="b.naam">
      <p class="pr-fase-kop" role="heading" aria-level="2">
        <i :style="{ background: b.kleur }" aria-hidden="true" />
        <span class="pr-fase-naam">{{ b.naam }}</span>
        <span class="pr-fase-aantal">{{ b.kaartjes.length }}</span>
        <span class="pr-fase-rol">{{ b.rol }}</span>
      </p>
      <div v-if="b.kaartjes.length" class="pr-tegels">
        <PresentatieTegel v-for="(k, i) in b.kaartjes" :key="`${tik}-${k.p.id}`" :k="k" :details="details" :nu="nu" :style="{ '--pr-i': Math.min(i, 24) }" />
      </div>
      <p v-else class="pr-geen">Geen projecten</p>
    </section>
  </div>
</template>
