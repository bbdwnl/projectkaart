<script setup lang="ts">
import { perDag, tijdVan } from '~/lib/fotodossier'
import { fmtMoment } from '~/lib/datum'

// Fotodossier (beslissing 50): hoe iets eruitzag, per dag. Zoals Controle, maar alleen een foto en een optionele titel.
const emit = defineEmits<{ foto: [bestand: File] }>()
const { dossierfotos, nu, wijzigDossiertitel, verwijderDossierfoto } = useKaart()
const bron = useBron()
const { bevestig } = useBevestig()
const urls = ref<Record<string, string>>({})
const dagen = computed(() => perDag(dossierfotos.value, nu))

// Adressen van de foto's (een uur geldig). Verloopt er een, dan opnieuw ophalen.
async function haalFotos(paden: string[]) {
  if (!paden.length) return
  try {
    urls.value = { ...urls.value, ...await bron.dossierfotoUrls(paden) }
  } catch { /* zonder foto; de titel blijft leesbaar */ }
}
watch(() => dossierfotos.value.map(f => f.foto), paden => haalFotos(paden.filter(p => !urls.value[p])), { immediate: true })
const verlopen = new Set<string>()
function fotoFout(pad: string) {
  if (verlopen.has(pad)) return
  verlopen.add(pad)
  haalFotos([pad])
}

// Groot bekijken: eerst de foto met de hele titel; het titelveld komt pas als je de titel wilt wijzigen (op de
// telefoon springt het toetsenbord dan niet meteen open). Via het id, zodat het venster meeloopt met live wijzigingen.
const grootId = ref<string | null>(null)
const groot = computed(() => dossierfotos.value.find(f => f.id === grootId.value) ?? null)
const titel = ref('')
const bewerken = ref(false)
const titelVeld = ref<HTMLInputElement>()
const sluitKnop = ref<HTMLButtonElement>()
const venster = ref<HTMLDialogElement>()
/** Wat er als laatste is verstuurd: Enter, wegklikken en sluiten slaan zo samen één keer op. */
let verstuurd: string | null | undefined
function toonFoto(id: string) {
  grootId.value = id
  bewerken.value = false
  verstuurd = undefined
  nextTick(() => venster.value?.showModal())
}
function bewerkTitel() {
  titel.value = groot.value?.titel ?? ''
  bewerken.value = true
  nextTick(() => titelVeld.value?.focus())
}
function bewaarTitel() {
  const f = groot.value
  const nieuw = titel.value.trim() || null
  if (!f || !bewerken.value || nieuw === (verstuurd === undefined ? f.titel : verstuurd)) return
  verstuurd = nieuw
  wijzigDossiertitel(f, nieuw ?? '')
}
/** Enter of sluiten: opslaan en het veld weer dicht. Bij wegklikken blijft het staan, zodat de knoppen niet verspringen onder je vinger. */
function klaarMetTitel() {
  bewaarTitel()
  bewerken.value = false
}
/** Enter in het titelveld: het veld verdwijnt, dus de focus gaat naar Sluiten in plaats van uit het venster. */
function titelKlaar() {
  klaarMetTitel()
  nextTick(() => sluitKnop.value?.focus())
}
function sluit() {
  klaarMetTitel()
  grootId.value = null
}
async function weg() {
  const f = groot.value
  if (!f) return
  venster.value?.close()
  if (await bevestig({ titel: 'Foto weghalen?', tekst: 'De foto gaat uit het fotodossier van dit project.', ja: 'Weghalen', gevaar: true })) await verwijderDossierfoto(f)
}

const kop = computed(() => {
  const n = dossierfotos.value.length
  return n ? `${n} ${n === 1 ? 'foto' : "foto's"} in het fotodossier` : 'Nog geen foto\'s'
})
</script>

<template>
  <div id="paneel-fotodossier" class="paneel" role="tabpanel" aria-labelledby="tab-fotodossier">
    <section class="blok fotodossier">
      <div class="blokkop">
        <div>
          <h2>{{ kop }}</h2>
          <p class="klein">Leg vast hoe het eruitzag: leidingen voor het dichtmaken, de bouwplaats, de oplevering. Een titel is niet verplicht.</p>
        </div>
        <FotodossierKnop class="knop zwart" @gekozen="b => emit('foto', b)">Foto toevoegen</FotodossierKnop>
      </div>

      <template v-if="dagen.length">
        <section v-for="d in dagen" :key="d.dag" class="dossier-dag">
          <h3 class="label">{{ d.dag }}</h3>
          <TransitionGroup tag="ul" name="rij" class="dossier-raster">
            <li v-for="f in d.fotos" :key="f.id">
              <button type="button" class="dossier-foto" :aria-label="`Foto bekijken: ${f.titel ?? 'zonder titel'}`" @click="toonFoto(f.id)">
                <span class="dossier-duim"><img v-if="urls[f.foto]" :src="urls[f.foto]" alt="" loading="lazy" @error="fotoFout(f.foto)"></span>
                <span class="dossier-onderschrift">
                  <span class="dossier-titeltekst" :class="{ leeg: !f.titel }">{{ f.titel ?? 'Zonder titel' }}</span>
                  <small>{{ f.aangemaakt_door ?? 'Onbekend' }} · {{ tijdVan(f.aangemaakt_op) }}</small>
                </span>
              </button>
            </li>
          </TransitionGroup>
        </section>
      </template>
      <div v-else class="leeg-staat">Hier komen de foto's van dit project. Begin met Foto toevoegen; op de telefoon maak je er meteen een met de cameraknop rechtsonder.</div>
    </section>

    <dialog ref="venster" class="fotovenster dossier-groot" @close="sluit" @click.self="venster?.close()">
      <figure v-if="groot">
        <img v-if="urls[groot.foto]" :src="urls[groot.foto]" :alt="groot.titel ?? 'Foto uit het fotodossier'">
        <figcaption>
          <span v-if="groot.titel && !bewerken" class="dossier-groot-titel">{{ groot.titel }}</span>
          <small>{{ groot.aangemaakt_door ?? 'Onbekend' }} · {{ fmtMoment(groot.aangemaakt_op, nu) }}</small>
        </figcaption>
      </figure>
      <form v-if="groot" class="dossier-bewerk" @submit.prevent="titelKlaar">
        <label v-if="bewerken" class="dossier-titel"><span class="label">Titel (optioneel)</span>
          <input ref="titelVeld" v-model="titel" class="veld" maxlength="200" enterkeyhint="done" placeholder="Zonder titel" @change="bewaarTitel">
        </label>
        <div class="knoppen">
          <button ref="sluitKnop" type="button" class="knop" autofocus @click="venster?.close()">Sluiten</button>
          <span class="dossier-acties">
            <button v-if="!bewerken" type="button" class="link" @click="bewerkTitel">{{ groot.titel ? 'Titel wijzigen' : 'Titel toevoegen' }}</button>
            <button type="button" class="link" @click="weg">Weghalen</button>
          </span>
        </div>
      </form>
    </dialog>
  </div>
</template>
