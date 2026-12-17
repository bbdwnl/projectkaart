<script setup lang="ts">
import type { Fase, Project } from '~/lib/types'
import { faseInfo, faseKleur, ROLLEN, rollenKort, SUBFASEN } from '~/lib/fasen'
import { verantwoordelijken } from '~/lib/overzicht'
import { aantalProjecten, begin, bezetting, PLANFASEN, planRegels, tijdas, type PlanRegel, type Segment } from '~/lib/planning'
import { fmt, vandaag } from '~/lib/datum'

// Het planningsoverzicht: per verantwoordelijke de projecten onder elkaar in de tijd, met bovenaan per maand hoeveel
// er lopen. In ontwikkeling staat een project bij de projectontwikkelaar en bij de projectleider; het telt één keer.
// Elke balk volgt de harde datums van het project, van haalbaarheid tot en met nazorg; met een filter op fase.
const props = defineProps<{
  projecten: Project[]
  /** Filter op fase: haalbaarheid, ontwikkeling, uitvoering en nazorg. */
  fasefilter?: boolean
}>()

const nu = vandaag()
const fase = ref<Fase | 'alle'>('alle')
const wie = ref('alle')

const alle = computed(() => planRegels(props.projecten))
// Alles wat bij het filteren op zijn plek moet blijven (de tijdas, de knoppen per persoon) rekent met alle
// regels, niet met wat er nu in beeld is. Zo verspringt er niets onder je muis.
const as = computed(() => tijdas(alle.value.filter(r => r.segmenten.length), nu))
/** Alleen wat nog in beeld komt: een project dat al voor de tijdas klaar was, valt weg. */
const inTijd = (r: PlanRegel) => r.segmenten.some(s => s.tot > as.value.van)
/** Wat door de fase komt; daaruit tellen de knoppen van de verantwoordelijke. */
const inBeeld = computed(() => alle.value.filter(r => fase.value === 'alle' || r.p.fase === fase.value))
const metDatums = computed(() => inBeeld.value.filter(inTijd))

/** Iedereen die er kan staan, ook met 0 in deze selectie: de knoppen blijven op hun plek. */
const mensen = computed(() => {
  const namen = new Set(alle.value.filter(inTijd).map(r => r.wie))
  if (wie.value !== 'alle') namen.add(wie.value)
  return [...namen]
    .sort((a, b) => Number(a === 'geen') - Number(b === 'geen') || a.localeCompare(b, 'nl'))
    .map(id => ({
      id, naam: id === 'geen' ? 'Zonder' : id,
      aantal: metDatums.value.filter(r => r.wie === id && !r.buddy).length,
      buddy: metDatums.value.filter(r => r.wie === id && r.buddy).length,
    }))
})
const fasen = computed(() => PLANFASEN.map(f => ({ id: f, naam: faseInfo(f).naam, kleur: faseKleur(f), aantal: aantalProjecten(alle.value.filter(r => r.p.fase === f && r.segmenten.length)) })))

const vanWie = (r: PlanRegel) => wie.value === 'alle' || r.wie === wie.value
const gekozen = computed(() => metDatums.value.filter(vanWie))
const zonderDatums = computed(() => [...new Set(inBeeld.value.filter(r => !r.segmenten.length && !r.buddy && vanWie(r)).map(r => r.p))])
const opStart = (a: PlanRegel, b: PlanRegel) => begin(a) - begin(b) || a.p.naam.localeCompare(b.p.naam, 'nl')
/** Bij iedereen: per persoon een groep; bij één persoon: alles onder elkaar, op start. */
const groepen = computed(() => {
  if (wie.value !== 'alle') return [{ id: wie.value, naam: '', regels: [...gekozen.value].sort(opStart) }]
  return mensen.value.filter(m => m.aantal + m.buddy).map(m => ({ id: m.id, naam: m.naam === 'Zonder' ? 'Nog niemand gekozen' : m.naam, regels: gekozen.value.filter(r => r.wie === m.id).sort(opStart) }))
})
const telling = (regels: PlanRegel[]) => {
  const eigen = regels.filter(r => !r.buddy).length
  const buddy = regels.length - eigen
  return [eigen && `${eigen} ${eigen === 1 ? 'project' : 'projecten'}`, buddy && `${buddy} als buddy`].filter(Boolean).join(' · ')
}

const maanden = computed(() => bezetting(gekozen.value, as.value.maanden))
const MAAND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const maandNaam = (d: Date) => (d.getMonth() === 0 ? `${MAAND[0]} ’${String(d.getFullYear()).slice(2)}` : MAAND[d.getMonth()]!)
const breedte = (d: Date) => as.value.pos(new Date(d.getFullYear(), d.getMonth() + 1, 1)) - as.value.pos(d)
const vandaagPos = computed(() => as.value.pos(nu))

/** De rol van deze persoon in dit project; bij een buddy wie er wel verantwoordelijk zijn. */
const rolTekst = (r: PlanRegel) => {
  const wie = verantwoordelijken(r.p)
  if (r.buddy) return `buddy, ${wie.map(v => `${ROLLEN[v.rol].kort} ${v.wie ?? 'nog niemand'}`).join(', ')}`
  return wie.filter(v => v.wie === r.wie).map(v => ROLLEN[v.rol].kort).join(' + ') || rollenKort(r.p.fase)
}
const onder = (r: PlanRegel) => [
  faseInfo(r.p.fase).naam + (r.p.subfase ? ` ${SUBFASEN.find(s => s.id === r.p.subfase)?.naam}` : ''),
  rolTekst(r),
  r.p.prio ? 'prio' : null,
].filter(Boolean).join(' · ')
const segTekst = (r: PlanRegel, s: Segment) => `${r.p.naam}, ${s.naam.toLowerCase()}: ${fmt(s.van)} tot ${fmt(s.tot)}`
</script>

<template>
  <div class="plan">
    <div class="filters projectfilters">
      <div class="filtergroep">
        <span class="label">Verantwoordelijke</span>
        <div class="seg" role="group" aria-label="Verantwoordelijke">
          <button type="button" :aria-pressed="wie === 'alle'" @click="wie = 'alle'">Iedereen <span class="n">{{ aantalProjecten(metDatums) }}</span></button>
          <button v-for="m in mensen" :key="m.id" type="button" :aria-pressed="wie === m.id" @click="wie = m.id">{{ m.naam }} <span class="n">{{ m.aantal }}{{ m.buddy ? ` +${m.buddy}` : '' }}</span></button>
        </div>
      </div>
      <div v-if="fasefilter" class="filtergroep">
        <span class="label">Fase</span>
        <div class="seg" role="group" aria-label="Fase">
          <button type="button" :aria-pressed="fase === 'alle'" @click="fase = 'alle'">Alle</button>
          <button v-for="f in fasen" :key="f.id" type="button" :aria-pressed="fase === f.id" @click="fase = f.id"><i class="fase-stip" :style="{ background: f.kleur }" aria-hidden="true"/>{{ f.naam }} <span class="n">{{ f.aantal }}</span></button>
        </div>
      </div>
    </div>

    <div class="plan-legenda">
      <span class="plan-legenda-laag">
        <b>Fase in de tijd</b>
        <span v-for="f in PLANFASEN" :key="f"><i class="fase-stip" :style="{ background: faseKleur(f) }" />{{ faseInfo(f).naam }}</span>
      </span>
      <span><i class="plan-legenda-open" />Nog geen opleverdatum</span>
      <span><i class="plan-legenda-buddy" />Als buddy (telt niet mee)</span>
      <span><i class="plan-legenda-prio" />Prio</span>
      <span><i class="plan-legenda-vandaag" />Vandaag</span>
    </div>

    <div v-if="metDatums.length" class="plan-scroll">
      <div class="plan-in">
        <div class="plan-rij plan-kop">
          <div class="plan-lbl"><small>{{ as.van.getFullYear() }}–{{ as.tot.getFullYear() }}</small></div>
          <div class="plan-spoor">
            <template v-for="m in as.maanden" :key="m.getTime()">
              <i class="plan-raster" :class="{ jaar: m.getMonth() === 0 }" :style="{ left: `${as.pos(m)}%` }" />
              <span class="plan-maand" :class="{ jaar: m.getMonth() === 0 }" :style="{ left: `${as.pos(m)}%` }">{{ maandNaam(m) }}</span>
            </template>
            <span class="plan-vandaag-tekst" :style="{ left: `${vandaagPos}%` }">Vandaag</span>
          </div>
        </div>
        <div class="plan-rij plan-last">
          <div class="plan-lbl"><b>Lopend per maand</b><small>{{ wie === 'alle' ? 'iedereen' : mensen.find(m => m.id === wie)?.naam }}</small></div>
          <div class="plan-spoor">
            <i v-for="m in as.maanden" :key="m.getTime()" class="plan-raster" :class="{ jaar: m.getMonth() === 0 }" :style="{ left: `${as.pos(m)}%` }" />
            <i class="plan-vandaag" :style="{ left: `${vandaagPos}%` }" />
            <div
              v-for="m in maanden" :key="m.maand.getTime()" class="plan-kolom"
              :style="{ left: `calc(${as.pos(m.maand)}% + 2px)`, width: `calc(${breedte(m.maand)}% - 4px)` }"
              :aria-label="`${MAAND[m.maand.getMonth()]} ${m.maand.getFullYear()}: ${m.lopend} lopend`"
              role="img"
            >
              <small v-if="m.lopend" class="plan-maand-getal">{{ m.lopend }}</small>
            </div>
          </div>
        </div>

        <template v-for="g in groepen" :key="g.id">
          <div v-if="g.naam" class="plan-groep">{{ g.naam }}<small>{{ telling(g.regels) }}</small></div>
          <div v-for="r in g.regels" :key="`${r.p.id}${r.buddy ? '-buddy' : ''}`" class="plan-rij" :class="{ buddy: r.buddy, prio: r.p.prio }">
            <div class="plan-lbl">
              <b class="plan-rij-kleur"><i class="fase-stip" :style="{ background: faseKleur(r.p.fase) }" aria-hidden="true"/><NuxtLink :to="`/projecten/${r.p.slug}#proces`">{{ r.p.naam }}</NuxtLink></b>
              <small>{{ onder(r) }}</small>
            </div>
            <div class="plan-spoor">
              <i v-for="m in as.maanden" :key="m.getTime()" class="plan-raster" :class="{ jaar: m.getMonth() === 0 }" :style="{ left: `${as.pos(m)}%` }" />
              <i class="plan-vandaag" :style="{ left: `${vandaagPos}%` }" />
              <i
                v-for="(s, i) in r.segmenten.filter(x => x.tot > as.van)" :key="i" class="plan-seg" :class="{ open: s.open }"
                :style="{ background: faseKleur(r.p.fase), opacity: 1 - i * 0.2, left: `${as.pos(s.van)}%`, width: `max(3px, calc(${as.pos(s.tot) - as.pos(s.van)}% - 2px))` }"
                role="img" :aria-label="segTekst(r, s)"
              />
            </div>
          </div>
        </template>
        <p v-if="zonderDatums.length" class="plan-zonder"><b>Zonder datums</b> (niet in de balk): {{ zonderDatums.map(p => p.naam).join(' · ') }}</p>
      </div>
    </div>
    <p v-else class="leeg-staat">Geen projecten met datums in deze selectie.{{ zonderDatums.length ? ` Zonder datums: ${zonderDatums.map(p => p.naam).join(', ')}.` : '' }}</p>
  </div>
</template>
