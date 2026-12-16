<script setup lang="ts">
import type { Project } from '~/lib/types'
import { faseInfo, faseKleur, ROLLEN } from '~/lib/fasen'
import { SLAGINGSKANSEN } from '~/lib/leads'
import { fmtKort, gewichtVan, inktOp, KANSRANDEN, kansRand, kansTelt, MAANDEN, meesteTegelijk, overallAs, overallGroepen, termijnen, type OverallRegel } from '~/lib/overall'

// Overall Planning (beslissing 64): de afbouw van alle projecten op één tijdlijn, per fase onder elkaar, met een rode
// streep bij vandaag en de grenzen van KTP, MTP en LTP. Naar het voorbeeld van de lijst van de opdrachtgever. De rand om
// de balk is de slagingskans (beslissing 66); die pas je hier ook aan, zodat je alle projecten in één keer langsloopt.
const props = defineProps<{ projecten: Project[], nu: Date }>()
const emit = defineEmits<{ kans: [p: Project, slagingskans: number | null] }>()

const lijst = computed(() => overallGroepen(props.projecten))
const regels = computed(() => lijst.value.groepen.flatMap(g => g.regels))
const as = computed(() => overallAs(regels.value, props.nu))
const zones = computed(() => termijnen(as.value, props.nu))
/** Waar KTP overgaat in MTP, en MTP in LTP. */
const grenzen = computed(() => zones.value.slice(0, -1).map(z => as.value.pos(z.tot)))
const vandaagPos = computed(() => as.value.pos(props.nu))
const meeste = computed(() => meesteTegelijk(regels.value))
/** Hoeveel het er naar verwachting zijn: elk project telt mee naar zijn slagingskans. Alleen als er iets te wegen valt. */
const gewogen = computed(() => regels.value.some(r => gewichtVan(r.p) < 1) ? meesteTegelijk(regels.value, r => gewichtVan(r.p)) : null)
const metKans = computed(() => regels.value.filter(r => kansTelt(r.p)))
const onbekend = computed(() => metKans.value.filter(r => r.p.slagingskans === null).length)
const heeftOpen = computed(() => regels.value.some(r => r.afbouw.open))
/** Bij een lange tijdas passen niet alle maandnamen op een smal scherm; dan blijft de eerste van elk kwartaal staan. */
const lang = computed(() => as.value.maanden.length > 30)

const plek = (s: { van: Date, tot: Date }) => {
  const links = as.value.pos(s.van)
  return { left: `${links}%`, width: `max(3px, ${as.value.pos(s.tot) - links}%)` }
}
/** Ligt het helemaal buiten de tijdas, dan is er niets te tekenen; de datums staan wel bij de naam. */
const inBeeld = (s: { van: Date, tot: Date } | null) => !!s && s.tot > as.value.van && s.van < as.value.tot
/** Loopt de streep van vandaag door de eerste helft van de balk, dan staan de weken rechts: zo blijven ze te lezen. */
const wekenRechts = (r: OverallRegel) => r.afbouw.van <= props.nu && props.nu.getTime() < (r.afbouw.van.getTime() + r.afbouw.tot.getTime()) / 2
const kansTekst = (p: Project) => p.slagingskans === null ? 'onbekend' : `${p.slagingskans}%`
const balkTekst = (r: OverallRegel) => `${r.p.naam}, afbouw ${r.periode}${r.weken ? `, ${r.weken} weken` : ', nog geen bruikbare opleverdatum'}${kansTelt(r.p) ? `, slagingskans ${kansTekst(r.p)}` : ''}`
const eenDecimaal = (n: number) => n.toLocaleString('nl-NL', { maximumFractionDigits: 1 })
function kiesKans(p: Project, e: Event) {
  const v = (e.target as HTMLSelectElement).value
  emit('kans', p, v === '' ? null : Number(v))
}
</script>

<template>
  <div class="plan ov">
    <template v-if="regels.length">
      <p class="ov-telling klein">
        {{ regels.length }} {{ regels.length === 1 ? 'project' : 'projecten' }}<template v-if="meeste"> · hoogstens {{ meeste.aantal }} tegelijk in de afbouw (vanaf {{ fmtKort(meeste.vanaf) }})</template><template v-if="gewogen"> · gewogen naar slagingskans <b>{{ eenDecimaal(gewogen.aantal) }}</b> (vanaf {{ fmtKort(gewogen.vanaf) }})</template><template v-if="onbekend"> · bij {{ onbekend }} is de kans nog onbekend, {{ onbekend === 1 ? 'dat telt' : 'die tellen' }} vol mee</template>
      </p>
      <div class="plan-legenda">
        <span v-for="g in lijst.groepen" :key="g.fase"><i :style="{ background: faseKleur(g.fase) }" /><b>{{ g.kort }}</b> {{ faseInfo(g.fase).naam }}</span>
        <span><i class="ov-legenda-casco" />Casco</span>
        <span v-if="heeftOpen"><i class="ov-legenda-open" />Nog geen opleverdatum</span>
        <span><i class="ov-legenda-vandaag" />Vandaag</span>
        <span><i class="ov-legenda-grens" />KTP tot 3 maanden, MTP tot 9 maanden, daarna LTP</span>
      </div>
      <div v-if="metKans.length" class="plan-legenda ov-legenda-kans">
        <span><b>Slagingskans</b></span>
        <span v-for="k in KANSRANDEN" :key="k.id"><i :style="{ borderColor: k.kleur }" />{{ k.naam }}</span>
        <span>100% en uitvoering: geen rand</span>
      </div>

      <div class="plan-scroll">
        <div class="plan-in ov-in" :class="{ lang }">
          <div class="ov-kop">
            <div class="ov-kop-lbl"><span class="label">Project</span></div>
            <div class="ov-kop-spoor">
              <span class="ov-vandaag-tekst" :style="{ left: `${vandaagPos}%` }">{{ fmtKort(nu) }}</span>
              <span v-for="z in zones" :key="z.kort" class="ov-zone" :style="plek(z)" :title="`${z.naam}: ${fmtKort(z.van)} – ${fmtKort(z.tot)}`">{{ z.kort }}</span>
              <template v-for="(m, i) in as.maanden" :key="m.getTime()">
                <span v-if="i === 0 || m.getMonth() === 0" class="ov-jaar" :style="{ left: `${as.pos(m)}%` }">{{ i === 0 && m.getMonth() > 9 ? '' : m.getFullYear() }}</span>
                <span class="ov-maand" :class="{ kwartaal: m.getMonth() % 3 === 0 }" :style="{ left: `${as.pos(m)}%` }">{{ MAANDEN[m.getMonth()] }}</span>
              </template>
              <i v-for="g in grenzen" :key="g" class="ov-grens" :style="{ left: `${g}%` }" />
              <i class="ov-vandaag" :style="{ left: `${vandaagPos}%` }" />
            </div>
          </div>

          <div class="ov-vel">
            <!-- De lijnen staan één keer over alle rijen: de maanden en de grenzen onder de balken, vandaag erboven. -->
            <div class="ov-lijnen" aria-hidden="true">
              <i v-for="m in as.maanden" :key="m.getTime()" class="ov-raster" :class="{ jaar: m.getMonth() === 0 }" :style="{ left: `${as.pos(m)}%` }" />
              <i v-for="g in grenzen" :key="g" class="ov-grens" :style="{ left: `${g}%` }" />
            </div>
            <div class="ov-lijnen boven" aria-hidden="true"><i class="ov-vandaag" :style="{ left: `${vandaagPos}%` }" /></div>
            <section v-for="g in lijst.groepen" :key="g.fase" class="ov-groep" :aria-label="`${faseInfo(g.fase).naam}, ${g.regels.length} projecten`" :style="{ '--ov-kleur': faseKleur(g.fase), '--ov-inkt': inktOp(faseKleur(g.fase)) }">
              <div class="ov-rail" :title="faseInfo(g.fase).naam"><span>{{ g.kort }}</span></div>
              <div class="ov-rijen">
                <div v-for="r in g.regels" :key="r.p.id" class="ov-rij">
                  <div class="plan-lbl" :class="{ 'met-kans': kansTelt(r.p) }">
                    <NuxtLink :to="`/projecten/${r.p.slug}#proces`" :title="r.p.naam">{{ r.p.naam }}</NuxtLink>
                    <!-- De keuzelijst ligt onzichtbaar over het percentage: zo blijft het klein, en drukt het gewoon af. -->
                    <label v-if="kansTelt(r.p)" class="ov-kans n" :class="{ onbekend: r.p.slagingskans === null }" title="Slagingskans aanpassen">
                      <span aria-hidden="true">{{ r.p.slagingskans === null ? 'kans?' : `${r.p.slagingskans}%` }}</span>
                      <select :value="r.p.slagingskans ?? ''" :aria-label="`Slagingskans van ${r.p.naam}`" @change="kiesKans(r.p, $event)">
                        <option value="">onbekend</option>
                        <option v-for="k in SLAGINGSKANSEN" :key="k" :value="k">{{ k }}%</option>
                      </select>
                    </label>
                    <small class="n"><template v-if="r.p.nummer">{{ r.p.nummer }} · </template>{{ r.periode }}<span v-if="r.wie" :title="ROLLEN[r.wie.rol].naam"> · {{ r.wie.naam }}</span></small>
                  </div>
                  <div class="ov-spoor">
                    <i v-if="r.casco && inBeeld(r.casco)" class="ov-casco" :style="plek(r.casco)" role="img" :aria-label="`${r.p.naam}, casco vanaf ${fmtKort(r.casco.van)}`"><span>casco</span></i>
                    <i v-if="inBeeld(r.afbouw) && kansRand(r.p)" class="ov-rand" :class="{ open: r.afbouw.open }" :style="{ ...plek(r.afbouw), borderColor: kansRand(r.p)!.kleur }" aria-hidden="true" />
                    <i v-if="inBeeld(r.afbouw)" class="ov-balk" :class="{ open: r.afbouw.open, rechts: wekenRechts(r) }" :style="plek(r.afbouw)" role="img" :aria-label="balkTekst(r)" :title="balkTekst(r)"><span v-if="r.weken">{{ r.weken }} wk</span></i>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </template>
    <p v-else class="leeg-staat">Nog geen projecten met een start afbouw.</p>

    <p v-if="lijst.zonder.length" class="ov-zonder klein">
      <b>Zonder start afbouw</b> ({{ lijst.zonder.length }}, niet in de tijdlijn):
      <template v-for="(p, i) in lijst.zonder" :key="p.id">{{ i ? ' · ' : ' ' }}<NuxtLink :to="`/projecten/${p.slug}#proces`">{{ p.naam }}</NuxtLink></template>
    </p>
  </div>
</template>
