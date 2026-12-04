<script setup lang="ts">
import { SCHERM_FASEN, TOP_KEUZES, VERVERS_KEUZES, VOORINSTELLINGEN, type SchermFase } from '~/lib/presentatie'
import { faseInfo } from '~/lib/fasen'

// De bediening van de presentatie: verschijnt als je de muis beweegt. De drie voorinstellingen, en daaronder de
// instellingen om bij te stellen. Alles staat per apparaat in een cookie (usePresentatie).
defineProps<{ volledig: boolean }>()
const emit = defineEmits<{ stop: [], volledig: [] }>()
const paneel = defineModel<boolean>('paneel', { required: true })
const { instellingen, voorinstelling, kies } = usePresentatie()

const WEERGAVEN = [{ id: 'kolommen', naam: 'Kolommen' }, { id: 'vertrekbord', naam: 'Vertrekbord' }] as const
const SCHAKELAARS = [
  { id: 'details', naam: 'Meer per project', uitleg: 'Plaats, mensen, aantallen en de volgende mijlpaal' },
  { id: 'zijbalk', naam: 'Zijbalk', uitleg: 'Komende mijlpalen, aandachtspunten en acties te laat' },
  { id: 'donker', naam: 'Donker', uitleg: 'Lichte letters op een donkere ondergrond' },
  { id: 'klok', naam: 'Klok', uitleg: 'De tijd en de datum rechtsboven' },
] as const
const PERIODEN = [
  { id: 'alles', naam: 'Alles' }, { id: '30', naam: 'Komende 30 dagen' }, { id: '90', naam: 'Komende 90 dagen' },
  { id: '182', naam: 'Komend half jaar' }, { id: '365', naam: 'Komend jaar' }, { id: 'eigen', naam: 'Eigen periode' },
] as const
/** De laatste fase die aan staat kan niet uit: een scherm zonder fasen is leeg. */
const enigeFase = (f: SchermFase) => instellingen.value.fasen[f] && SCHERM_FASEN.filter(x => instellingen.value.fasen[x]).length === 1
</script>

<template>
  <div class="pr-bediening">
    <div class="pr-balk" role="toolbar" aria-label="Presentatie">
      <div class="pr-keuze" role="group" aria-label="Voorinstelling">
        <button v-for="v in VOORINSTELLINGEN" :key="v.id" type="button" :aria-pressed="voorinstelling === v.id" :title="v.uitleg" @click="kies(v.id)">{{ v.naam }}</button>
      </div>
      <span v-if="voorinstelling === 'aangepast'" class="pr-aangepast">Aangepast</span>
      <button type="button" class="pr-knop" :aria-expanded="paneel" aria-controls="pr-paneel" @click="paneel = !paneel">Instellingen</button>
      <button type="button" class="pr-knop" @click="emit('volledig')">{{ volledig ? 'Venster' : 'Volledig scherm' }}</button>
      <button type="button" class="pr-knop pr-stop" @click="emit('stop')">Stoppen</button>
    </div>

    <form v-if="paneel" id="pr-paneel" class="pr-paneel" aria-label="Instellingen van de presentatie" @submit.prevent>
      <div class="pr-rij">
        <span class="pr-naam">Weergave</span>
        <div class="pr-keuze" role="group" aria-label="Weergave">
          <button v-for="w in WEERGAVEN" :key="w.id" type="button" :aria-pressed="instellingen.weergave === w.id" @click="instellingen.weergave = w.id">{{ w.naam }}</button>
        </div>
      </div>
      <div v-for="s in SCHAKELAARS" :key="s.id" class="pr-rij">
        <span class="pr-naam">{{ s.naam }}<small>{{ s.uitleg }}</small></span>
        <button type="button" class="pr-schakel" role="switch" :aria-checked="instellingen[s.id]" :aria-label="s.naam" @click="instellingen[s.id] = !instellingen[s.id]"><i /></button>
      </div>
      <div class="pr-rij">
        <span class="pr-naam">Verversen<small>Hoe vaak het scherm de gegevens ophaalt</small></span>
        <div class="pr-keuze" role="group" aria-label="Verversen">
          <button v-for="m in VERVERS_KEUZES" :key="m" type="button" :aria-pressed="instellingen.ververs === m" @click="instellingen.ververs = m">{{ m }} min</button>
        </div>
      </div>
      <div class="pr-rij">
        <span class="pr-naam">Top per fase<small>De dringendste eerst; de rest staat als "en nog 3 meer"</small></span>
        <div class="pr-keuze" role="group" aria-label="Top per fase">
          <button v-for="t in TOP_KEUZES" :key="t" type="button" :aria-pressed="instellingen.top === t" @click="instellingen.top = t">{{ t || 'Alles' }}</button>
        </div>
      </div>
      <div class="pr-rij">
        <span class="pr-naam">Periode<small>Alleen projecten die dan lopen: van hun eerste datum tot de oplevering</small></span>
        <select v-model="instellingen.periode" class="pr-veld" aria-label="Periode">
          <option v-for="p in PERIODEN" :key="p.id" :value="p.id">{{ p.naam }}</option>
        </select>
      </div>
      <div v-if="instellingen.periode === 'eigen'" class="pr-rij pr-datums">
        <label>Van<input v-model="instellingen.van" type="date" class="pr-veld" :max="instellingen.tot || undefined"></label>
        <label>Tot en met<input v-model="instellingen.tot" type="date" class="pr-veld" :min="instellingen.van || undefined"></label>
      </div>
      <div class="pr-rij pr-fasen">
        <span class="pr-naam">Fasen</span>
        <div class="pr-vinkjes">
          <label v-for="f in SCHERM_FASEN" :key="f"><input v-model="instellingen.fasen[f]" type="checkbox" :disabled="enigeFase(f)">{{ faseInfo(f).naam }}</label>
        </div>
      </div>
      <p class="pr-uitleg">De instellingen blijven op dit apparaat bewaard. Escape sluit dit venster; nog een keer Escape stopt de presentatie.</p>
    </form>
  </div>
</template>
