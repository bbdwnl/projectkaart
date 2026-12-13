<script setup lang="ts">
import type { Blok, Fase, Project } from '~/lib/types'
import { FASEN, faseKleur } from '~/lib/fasen'
import { begin, einde } from '~/lib/inplannen'

// De projecten om in te plannen op Planning, te zoeken, te filteren op fase en te sorteren: boven het rooster als
// blokjes, of rechts ernaast als lijst (staand). Een project sleep je naar iemand (de pagina doet het slepen); tik je erop
// zonder te slepen, dan licht het op en tik je daarna op een plek. Vooraan Afwezig (voor het MT en de projectmanagers), voor vakantie en vrije dagen.
const props = defineProps<{
  projecten: Project[]
  /** De blokken in beeld: hoeveel uur elk project daarin heeft, en wat het laatst is ingepland. */
  blokken: Blok[]
  van: number
  tot: number
  /** Het opgelichte project ('afwezig' of een id), of null. */
  gekozen: string | null
  /** Rechts naast het rooster: een smalle lijst, met fase en sorteren als keuzelijst. */
  staand?: boolean
  /** Afwezig vooraan (alleen het MT en de projectmanagers zetten afwezigheid). */
  afwezig?: boolean
}>()
const emit = defineEmits<{ pak: [e: PointerEvent, sleutel: string], kies: [sleutel: string] }>()

const zoek = ref('')
const fase = ref<Fase | 'alle'>('alle')
const SORTERINGEN = [
  { id: 'fase', naam: 'Fase' },
  { id: 'naam', naam: 'Naam' },
  { id: 'nummer', naam: 'Nummer' },
  { id: 'recent', naam: 'Laatst ingepland' },
] as const
const sortering = ref<(typeof SORTERINGEN)[number]['id']>('fase')

const lopend = computed(() => props.projecten.filter(p => !p.afgehandeld))
const uren = computed(() => {
  const m = new Map<string, number>()
  for (const b of props.blokken) {
    if (!b.project_id) continue
    const n = Math.max(0, Math.min(einde(b), props.tot) - Math.max(begin(b), props.van))
    if (n) m.set(b.project_id, (m.get(b.project_id) ?? 0) + n)
  }
  return m
})
const laatst = computed(() => {
  const m = new Map<string, string>()
  for (const b of props.blokken) if (b.project_id && (b.gewijzigd_op ?? '') > (m.get(b.project_id) ?? '')) m.set(b.project_id, b.gewijzigd_op!)
  return m
})
const fasen = computed(() => FASEN.map(f => ({ id: f.id, naam: f.naam, aantal: lopend.value.filter(p => p.fase === f.id).length })).filter(f => f.aantal))

const lijst = computed(() => {
  const z = zoek.value.trim().toLowerCase()
  const fi = (f: Fase) => FASEN.findIndex(x => x.id === f)
  const opNaam = (a: Project, b: Project) => a.naam.localeCompare(b.naam, 'nl')
  const volgorde: Record<typeof sortering.value, (a: Project, b: Project) => number> = {
    fase: (a, b) => fi(a.fase) - fi(b.fase) || opNaam(a, b),
    naam: opNaam,
    nummer: (a, b) => (a.nummer ?? '~').localeCompare(b.nummer ?? '~', 'nl', { numeric: true }) || opNaam(a, b),
    recent: (a, b) => (laatst.value.get(b.id) ?? '').localeCompare(laatst.value.get(a.id) ?? '') || opNaam(a, b),
  }
  return lopend.value
    .filter(p => fase.value === 'alle' || p.fase === fase.value)
    .filter(p => !z || [p.naam, p.nummer, p.plaats].some(x => x?.toLowerCase().includes(z)))
    .sort(volgorde[sortering.value])
})

/** Met het toetsenbord (Enter of spatie) kies je het project; met de muis doet de pagina het slepen of tikken. */
const toets = (e: MouseEvent, sleutel: string) => { if (e.detail === 0) emit('kies', sleutel) }
</script>

<template>
  <section class="ip-projecten" :class="{ staand }" aria-label="Projecten om in te plannen">
    <div class="ip-projecten-kop">
      <div class="ip-projecten-titel">
        <span class="label">Projecten</span>
        <small>{{ staand ? 'Sleep naar iemand, of tik en kies een plek.' : 'Sleep een project naar iemand, of tik erop en daarna op een plek.' }}</small>
      </div>
      <div class="ip-projecten-filters">
        <input v-model="zoek" class="veld ip-zoek" type="search" :placeholder="staand ? 'Zoek een project' : 'Zoek op naam, nummer of plaats'" aria-label="Zoek een project op naam, nummer of plaats">
        <label v-if="staand" class="ip-sorteer"><span class="label">Fase</span>
          <select v-model="fase" class="veld">
            <option value="alle">Alle ({{ lopend.length }})</option>
            <option v-for="f in fasen" :key="f.id" :value="f.id">{{ f.naam }} ({{ f.aantal }})</option>
          </select>
        </label>
        <div v-else class="seg" role="group" aria-label="Fase">
          <button type="button" :aria-pressed="fase === 'alle'" @click="fase = 'alle'">Alle</button>
          <button v-for="f in fasen" :key="f.id" type="button" :aria-pressed="fase === f.id" @click="fase = f.id"><i class="fase-stip" :style="{ background: faseKleur(f.id) }" aria-hidden="true" />{{ f.naam }} <span class="n">{{ f.aantal }}</span></button>
        </div>
        <label class="ip-sorteer"><span class="label">Sorteer</span>
          <select v-model="sortering" class="veld">
            <option v-for="s in SORTERINGEN" :key="s.id" :value="s.id">{{ s.naam }}</option>
          </select>
        </label>
      </div>
    </div>
    <div class="ip-chips">
      <button
        v-if="afwezig" type="button" class="ip-project afwezig" :class="{ gekozen: gekozen === 'afwezig' }" :aria-pressed="gekozen === 'afwezig'"
        title="Vakantie, vrij of ziek: telt niet als beschikbare tijd" @pointerdown="emit('pak', $event, 'afwezig')" @click="toets($event, 'afwezig')"
      >
        <b>Afwezig</b>
      </button>
      <button
        v-for="p in lijst" :key="p.id" type="button" class="ip-project" :class="{ gekozen: gekozen === p.id }" :aria-pressed="gekozen === p.id"
        :style="{ '--fase': faseKleur(p.fase) }" :title="`${p.nummer ? `${p.nummer} · ` : ''}${p.naam}${p.plaats ? `, ${p.plaats}` : ''}${uren.get(p.id) ? ` · ${uren.get(p.id)} uur gepland in deze weken` : ''}`"
        @pointerdown="emit('pak', $event, p.id)" @click="toets($event, p.id)"
      >
        <i class="fase-stip" aria-hidden="true" />
        <small v-if="p.nummer">{{ p.nummer }}</small>
        <b>{{ p.naam }}</b>
        <span v-if="uren.get(p.id)" class="n">{{ uren.get(p.id) }}u</span>
      </button>
      <p v-if="!lijst.length" class="ip-geen">Geen project gevonden{{ zoek ? ` met "${zoek}"` : '' }}.</p>
    </div>
  </section>
</template>
