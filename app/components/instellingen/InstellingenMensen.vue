<script setup lang="ts">
import { ROLLEN } from '~/lib/fasen'
import { ROL_IDS } from '~/lib/instellingen'

// Wie welke rol kan hebben (de keuzes in de chip op de kaart, bij een nieuw project en onder Details), wie eigenaar
// van een taak of actiehouder kan zijn, wie buddy kan zijn, en wie je inplant onder Planning (plannen zelf mag iedereen,
// beslissing 63). Van wie een naam op Planning is, koppelt het MT hier bij het toevoegen of onder Accounts (beslissing 61).
const { koppel, koppelingen, laad } = useKoppelingen()
/** Wie onder Planning met een account is toegevoegd of hernoemd: die koppelingen worden bij Opslaan bewaard (beslissing 61). */
const koppelen = ref<Record<string, string>>({})
const { concept, gewijzigd, bezig, isMt, opgeslagen, opslaan, standaardTerug, herstel } = useInstellingBewerken('mensen', {
  // Eerst koppelen, dan de lijst: lukt het koppelen niet, dan wordt er niets opgeslagen.
  voorOpslaan: async (nieuw) => {
    const op = new Set([...nieuw.planning, ...Object.values(nieuw.rollen).flat()].map(n => n.trim()))
    const wie = new Set<string>()
    for (const [naam, id] of Object.entries(koppelen.value)) {
      if (!op.has(naam)) continue
      await koppel(naam, id)
      wie.add(id)
    }
    // Een oude naam van dezelfde persoon (hernoemd) die op geen lijst meer staat: die koppeling mag weg.
    for (const k of koppelingen.value.filter(k => wie.has(k.profiel_id) && !op.has(k.naam))) await koppel(k.naam, null)
    koppelen.value = {}
  },
})
onMounted(laad)
function terug() {
  herstel()
  koppelen.value = {}
}
</script>

<template>
  <section class="blok instellingen">
    <div class="blokkop">
      <div>
        <h2>Mensen</h2>
        <p class="klein">Wie je per rol kunt kiezen. Haal je iemand weg, dan blijft hij staan op de projecten waar hij al op stond.</p>
      </div>
    </div>
    <fieldset class="kaal inst-raster" :disabled="!isMt">
      <div v-for="r in ROL_IDS" :key="r" class="kaart inst-kaart">
        <span class="tab">{{ ROLLEN[r].naam }}</span>
        <InstellingenNamen v-model="concept.rollen[r]" :label="ROLLEN[r].naam" />
      </div>
      <div class="kaart inst-kaart">
        <span class="tab">Eigenaar en actiehouder</span>
        <p class="klein">Bij een taak en bij een actie uit het overleg. De mensen van het project staan er altijd bij.</p>
        <InstellingenNamen v-model="concept.eigenaren" label="Eigenaar" voorbeeld="Naam of rol, bijvoorbeeld Architect" />
      </div>
      <div class="kaart inst-kaart">
        <span class="tab">Buddy</span>
        <p class="klein">Kijkt mee op een project; telt niet mee in het planningsoverzicht.</p>
        <InstellingenNamen v-model="concept.buddies" label="Buddy" />
      </div>
      <div class="kaart inst-kaart">
        <span class="tab">Planning</span>
        <p class="klein">Wie je inplant onder Planning: de tekenaars en interieur, in deze volgorde. Kies bij toevoegen het account van de persoon: die ziet op Planning dan JIJ bij de eigen rij staan. De naam op Planning is die van het account; maak hem korter als je wilt. Hernoem je iemand, dan blijft wat er al gepland stond onder de oude naam.</p>
        <InstellingenPlanmensen v-model="concept.planning" v-model:koppelen="koppelen" />
        <InstellingenWerkweken v-model="concept.werkweken" :namen="concept.planning" />
      </div>
    </fieldset>
    <InstellingenOpslaan :gewijzigd="gewijzigd" :bezig="bezig" :is-mt="isMt" :opgeslagen="opgeslagen" @opslaan="opslaan" @herstel="terug" @standaard="standaardTerug" />
  </section>
</template>
