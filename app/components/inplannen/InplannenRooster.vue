<script setup lang="ts">
import type { Blok, Project, Werkweek } from '~/lib/types'
import { faseKleur } from '~/lib/fasen'
import { banen, begin, bezetting, dagTekst, duur, einde, periode, UREN_PER_DAG, vrijeTijd, weekNr, werkdag } from '~/lib/inplannen'

// Het rooster van Planning, in de opmaak van het planningsoverzicht: per persoon een rij, de werkdagen naast elkaar
// (met een lijn tussen ochtend en middag), de blokken als kaartjes. Het rooster rekent een plek op het scherm om naar
// een persoon en een moment (plekBij); het slepen zelf doet de pagina. Vaste vrije dagdelen staan gearceerd in de rij;
// een blok dat je niet mag wijzigen (van het MT of een projectmanager, of van een ander) blijft staan en opent bij een klik.
export interface Rij { naam: string, oud: boolean, ik: boolean }
export interface Voorbeeld { persoon: string, start: number, uren: number, botst: boolean }
export type Gereedschap = 'verplaatsen' | 'knippen' | 'weghalen'

const props = defineProps<{
  rijen: Rij[]
  blokken: Blok[]
  projecten: Map<string, Project>
  /** De eerste werkdag in beeld (een maandag) en hoeveel werkdagen. */
  eerste: number
  dagen: number
  vandaag: Date
  gereedschap: Gereedschap
  /** Mag deze gebruiker hier plannen (MT, projectmanager of eigen rij; breed scherm)? */
  bewerken: boolean
  voorbeeld: Voorbeeld | null
  /** Het blok dat versleept of gerekt wordt: staat licht. */
  gesleept: string | null
  /** Er is een project gekozen: een klik op een lege plek plant het daar in. */
  kiezen: boolean
  /** Mag deze gebruiker dit blok wijzigen (verslepen, rekken, knippen, weghalen)? */
  mag: (b: Blok) => boolean
  /** De werkweek per persoon: uren per week en vaste vrije dagdelen. */
  werkweken: Map<string, Werkweek>
}>()
const emit = defineEmits<{
  pak: [e: PointerEvent, b: Blok, soort: 'blok' | 'rek']
  /** m: het moment onder de muis of vinger (niet afgerond). */
  klik: [b: Blok, m: number]
  leeg: [persoon: string, m: number]
}>()

const van = computed(() => props.eerste * UREN_PER_DAG)
const tot = computed(() => (props.eerste + props.dagen) * UREN_PER_DAG)
const pos = (m: number) => Math.max(0, Math.min(100, (m - van.value) / (tot.value - van.value) * 100))
const dagen = computed(() => Array.from({ length: props.dagen }, (_, i) => {
  const d = werkdag(props.eerste + i)
  return { d, i, maandag: d.getDay() === 1, vandaag: d.getTime() === props.vandaag.getTime(), week: weekNr(d) }
}))
const kopLabel = computed(() => {
  const w = [...new Set(dagen.value.map(d => d.week))]
  return w.length > 1 ? `Week ${w[0]}–${w.at(-1)}` : `Week ${w[0]}`
})

const RIJ = 36
const inBeeld = (b: Blok) => einde(b) > van.value && begin(b) < tot.value
const perRij = computed(() => new Map(props.rijen.map((r) => {
  const bs = props.blokken.filter(b => b.persoon === r.naam && inBeeld(b))
  const { baan, aantal } = banen(bs)
  const week = props.werkweken.get(r.naam)
  const vrij = week ? vrijeTijd(week.vrij, van.value, tot.value) : []
  return [r.naam, { bs, baan, aantal, vrij, ...bezetting(props.blokken, r.naam, van.value, tot.value, week) }]
})))
const hoogte = (naam: string) => `${12 + (perRij.value.get(naam)?.aantal ?? 1) * RIJ}px`

const naam = (b: Blok) => (b.project_id ? props.projecten.get(b.project_id)?.naam ?? 'Onbekend project' : 'Afwezig')
const kleur = (b: Blok) => {
  const p = b.project_id ? props.projecten.get(b.project_id) : null
  return p ? faseKleur(p.fase) : '#9a9a94'
}
const titel = (b: Blok) => [naam(b), b.persoon, periode(begin(b), einde(b)), duur(b.uren), b.notitie].filter(Boolean).join(' · ')
const stijl = (b: Blok, baan: number) => ({
  left: `${pos(begin(b))}%`, width: `calc(${pos(einde(b)) - pos(begin(b))}% - 3px)`, top: `${6 + baan * RIJ}px`, '--fase': kleur(b),
})

// ---------- van scherm naar moment ----------
const sporen = ref<HTMLElement[]>([])
/** Het moment (in uren, niet afgerond) bij een x op het scherm, gemeten op het eerste spoor. */
function momentBij(x: number): number | null {
  const s = sporen.value[0]
  if (!s) return null
  const r = s.getBoundingClientRect()
  return van.value + Math.max(0, Math.min(1, (x - r.left) / r.width)) * (tot.value - van.value - 0.001)
}
/** Persoon en moment onder de muis, of null buiten de rijen. */
function plekBij(x: number, y: number): { persoon: string, m: number } | null {
  for (const s of sporen.value) {
    const r = s.getBoundingClientRect()
    if (y >= r.top && y < r.bottom && x >= r.left - 8 && x <= r.right + 8) return { persoon: s.dataset.persoon!, m: momentBij(x)! }
  }
  return null
}
defineExpose({ plekBij, momentBij })

// ---------- knippen: een lijn volgt de muis op hele uren ----------
const knip = ref<{ id: string, m: number } | null>(null)
function knipLijn(e: PointerEvent, b: Blok) {
  const m = momentBij(e.clientX)
  if (props.gereedschap !== 'knippen' || m === null || b.uren < 2 || !props.mag(b)) return (knip.value = null)
  knip.value = { id: b.id, m: Math.max(begin(b) + 1, Math.min(einde(b) - 1, Math.round(m))) }
}

const pakbaar = (b: Blok) => props.bewerken && props.gereedschap === 'verplaatsen' && props.mag(b)
function neer(e: PointerEvent, b: Blok) {
  if (pakbaar(b)) emit('pak', e, b, 'blok')
}
function klik(e: MouseEvent, b: Blok) {
  // Verplaatsen met bewerken loopt via neer (de pagina ziet of het een klik of slepen was).
  if (pakbaar(b)) return
  emit('klik', b, momentBij(e.clientX) ?? begin(b))
}
function leeg(e: MouseEvent, persoon: string) {
  const m = momentBij(e.clientX)
  if (m !== null) emit('leeg', persoon, m)
}
</script>

<template>
  <div class="plan ip-rooster" :class="[`ip-${gereedschap}`, { 'ip-bewerk': bewerken, 'ip-kiezen': kiezen, 'ip-veel': dagen.length > 10 }]" :style="{ '--ip-dagen': dagen.length }">
    <div class="plan-scroll">
      <div class="plan-in ip-in">
        <div class="plan-rij plan-kop ip-kop">
          <div class="plan-lbl"><small>{{ kopLabel }}</small></div>
          <div class="plan-spoor ip-dagen">
            <div v-for="d in dagen" :key="d.i" class="ip-dag" :class="{ maandag: d.maandag, vandaag: d.vandaag }" :style="{ left: `${pos((eerste + d.i) * UREN_PER_DAG)}%`, width: `${100 / dagen.length}%` }">
              <span v-if="d.maandag || d.i === 0" class="ip-week">{{ dagen.length > 10 ? 'wk' : 'week' }} {{ d.week }}</span>
              <template v-if="dagen.length > 10"><b>{{ d.d.getDate() }}</b><small>{{ dagTekst(d.d).split(' ')[0] }}</small></template>
              <template v-else>
                <b>{{ dagTekst(d.d).split(' ').slice(0, 2).join(' ') }}</b>
                <small>{{ dagTekst(d.d).split(' ')[2] }}</small>
              </template>
            </div>
          </div>
        </div>

        <div v-for="r in rijen" :key="r.naam" class="plan-rij ip-rij" :class="{ ik: r.ik, oud: r.oud }">
          <div class="plan-lbl ip-lbl">
            <b>{{ r.naam }}<span v-if="r.ik" class="ip-jij">jij</span></b>
            <small v-if="r.oud">Niet meer in de lijst</small>
            <small v-else>{{ perRij.get(r.naam)!.gepland }} van {{ perRij.get(r.naam)!.beschikbaar }} uur<span class="ip-breed"> gepland</span></small>
            <i class="ip-meter" aria-hidden="true"><i :style="{ width: `${Math.min(100, perRij.get(r.naam)!.gepland / Math.max(1, perRij.get(r.naam)!.beschikbaar) * 100)}%` }" /></i>
          </div>
          <div
            ref="sporen" class="plan-spoor ip-spoor" :data-persoon="r.naam" :style="{ height: hoogte(r.naam) }"
            @click="leeg($event, r.naam)"
          >
            <i
              v-for="d in dagen" :key="d.i" class="ip-vak" :class="{ maandag: d.maandag, vandaag: d.vandaag }"
              :style="{ left: `${pos((eerste + d.i) * UREN_PER_DAG)}%`, width: `${100 / dagen.length}%` }"
            />
            <i
              v-for="[a, z] in perRij.get(r.naam)!.vrij" :key="a" class="ip-vrij" title="Vast vrij"
              :style="{ left: `${pos(a)}%`, width: `${pos(z) - pos(a)}%` }"
            />
            <div
              v-for="b in perRij.get(r.naam)!.bs" :key="b.id" class="ip-blok"
              :class="{ afwezig: !b.project_id, 'door-links': begin(b) < van, 'door-rechts': einde(b) > tot, licht: gesleept === b.id, vast: bewerken && !mag(b) }"
              :style="stijl(b, perRij.get(r.naam)!.baan.get(b.id) ?? 0)" :title="titel(b)"
              @pointerdown="neer($event, b)" @pointermove="knipLijn($event, b)" @pointerleave="knip = null" @click.stop="klik($event, b)"
            >
              <b>{{ b.project_id ? naam(b) : b.notitie || 'Afwezig' }}</b>
              <small>{{ b.uren }}u</small>
              <i v-if="knip?.id === b.id" class="ip-knip" :style="{ left: `${(knip.m - begin(b)) / b.uren * 100}%` }" aria-hidden="true" />
              <span v-if="pakbaar(b) && einde(b) <= tot" class="ip-rek" title="Sleep om korter of langer te maken" @pointerdown.stop="emit('pak', $event, b, 'rek')" @click.stop />
            </div>
            <div
              v-if="voorbeeld?.persoon === r.naam" class="ip-voorbeeld" :class="{ botst: voorbeeld.botst }"
              :style="{ left: `${pos(voorbeeld.start)}%`, width: `calc(${pos(voorbeeld.start + voorbeeld.uren) - pos(voorbeeld.start)}% - 3px)` }"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
