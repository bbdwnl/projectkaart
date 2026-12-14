<script setup lang="ts">
import type { Account, Naamkoppeling } from '~/lib/types'
import { MENSEN, PLANMENSEN } from '~/lib/fasen'
import { koppelrijen, lijstnamen, opPlanning, opPlanningVan, voorstellen } from '~/lib/accounts'

// Accounts (beslissingen 60 en 61): wie met een eigen BBDW-adres heeft ingelogd, met de naam die hij de eerste keer
// opgaf. Bovenaan koppelt het MT elke naam op de lijsten Planning en Projectmanager (onder Mensen) aan het account van
// die persoon: die koppeling geeft de rechten op Planning, de naam van het account niet. Onderaan verbetert het MT een
// typefout in de naam van een ander; het e-mailadres is het inlogadres en staat vast. Alleen het MT ziet dit tabblad.
// Niet te wijzigen (de database bewaakt het): je eigen naam (die verbetert een ander van het MT), en een account zonder
// naam (die kiest de persoon zelf bij de eerste inlog).
const bron = useBron()
const { toon } = useToast()
const { gebruiker } = useGebruiker()
const stand = ref<'laden' | 'klaar' | 'fout'>('laden')
const fout = ref('')
const lijst = ref<Account[]>([])
const koppelingen = ref<Naamkoppeling[]>([])

const opNaam = (ls: Account[]) => [...ls].sort((a, b) => (!a.naam || !b.naam
  ? Number(!a.naam) - Number(!b.naam) || a.email.localeCompare(b.email)
  : a.naam.localeCompare(b.naam, 'nl')))

async function laad() {
  stand.value = 'laden'
  try {
    const [a, k] = await Promise.all([bron.accounts(), bron.naamkoppelingen()])
    lijst.value = opNaam(a)
    koppelingen.value = k
    stand.value = 'klaar'
  } catch (e) {
    fout.value = foutTekst(e)
    stand.value = 'fout'
  }
}
onMounted(laad)

// ---------- wie is wie op Planning ----------
const lijsten = computed(() => ({ planning: PLANMENSEN, pm: MENSEN.pm }))
const namen = computed(() => lijstnamen(lijsten.value))
/** De namen op de lijsten, en daaronder wat nog gekoppeld is aan een naam die van de lijsten is gehaald. */
const rijen = computed(() => koppelrijen(lijsten.value, koppelingen.value))
const vanNaam = computed(() => new Map(koppelingen.value.map(k => [k.naam, k.profiel_id])))
/** Bij de uitrol overgenomen op voornaam (de database vulde 'systeem' in): het MT kijkt die na. */
const overgenomen = (naam: string) => koppelingen.value.some(k => k.naam === naam && k.gewijzigd_door === 'systeem')
const perId = computed(() => new Map(lijst.value.map(a => [a.id, a])))
const voorstel = computed(() => voorstellen(namen.value.map(n => n.naam), lijst.value, koppelingen.value))
const wie = (a: Account) => a.naam ?? a.email
/** De naam die nu wordt opgeslagen: die keuzelijst wacht even. */
const bezig = ref<string | null>(null)

async function koppel(naam: string, id: string | null) {
  bezig.value = naam
  try {
    await bron.koppelNaam(naam, id)
    koppelingen.value = [...koppelingen.value.filter(k => k.naam !== naam), ...(id ? [{ naam, profiel_id: id, gewijzigd_door: gebruiker.value?.naam }] : [])]
  } finally {
    bezig.value = null
  }
}
/** Meteen bij het kiezen. Lukt het niet, dan staat de oude keuze er weer. */
async function kies(naam: string, e: Event) {
  const keuze = e.target as HTMLSelectElement
  const id = keuze.value || null
  try {
    await koppel(naam, id)
    toon(id ? `${naam} is gekoppeld aan ${wie(perId.value.get(id)!)}` : `${naam} is niet meer gekoppeld`)
  } catch (err) {
    keuze.value = vanNaam.value.get(naam) ?? ''
    toon(foutTekst(err), 'fout')
  }
}
async function neem(naam: string, a: Account) {
  try {
    await koppel(naam, a.id)
    toon(`${naam} is gekoppeld aan ${wie(a)}`)
  } catch (err) {
    toon(foutTekst(err), 'fout')
  }
}
async function neemAlles() {
  let n = 0
  try {
    for (const [naam, a] of [...voorstel.value]) {
      await koppel(naam, a.id)
      n++
    }
    toon(`${n} ${n === 1 ? 'naam' : 'namen'} gekoppeld`)
  } catch (err) {
    toon(`${n ? `${n} gekoppeld, daarna: ` : ''}${foutTekst(err)}`, 'fout')
  }
}

// ---------- namen van de accounts ----------
const ikZelf = (a: Account) => a.email === gebruiker.value?.email
/** Waarom een naam hier niet te wijzigen is, of null. */
const vast = (a: Account) => (ikZelf(a)
  ? 'Je eigen naam verbetert een ander van het MT.'
  : !a.naam ? 'Kiest zijn naam zelf bij de eerste inlog.' : null)

/** Meteen bij het verlaten van het veld (of Enter). Bij een fout komt de oude naam terug. */
async function wijzig(a: Account, e: Event) {
  const invoer = e.target as HTMLInputElement
  const naam = invoer.value.trim().replace(/\s+/g, ' ')
  if (naam === (a.naam ?? '')) {
    invoer.value = a.naam ?? ''
    return
  }
  if (naam.length < 2 || naam.length > 80) {
    invoer.value = a.naam ?? ''
    return toon('Een naam heeft twee tot tachtig tekens.', 'fout')
  }
  try {
    const nieuw = await bron.wijzigAccountnaam(a.id, naam)
    lijst.value = opNaam(lijst.value.map(x => (x.id === a.id ? nieuw : x)))
    toon(`${a.naam} heet nu ${nieuw.naam}`)
  } catch (err) {
    invoer.value = a.naam ?? ''
    toon(foutTekst(err), 'fout')
  }
}
</script>

<template>
  <section class="blok instellingen">
    <div class="blokkop">
      <div>
        <h2>Wie is wie op Planning</h2>
        <p class="klein">Koppel elke naam op de lijsten Planning en Projectmanager (onder Mensen) aan het account van die persoon. Daarmee plant hij in zijn eigen rij, of als projectmanager overal. De naam van het account hoeft niet gelijk te zijn: N. Starmans kan de rij Nuria hebben.</p>
      </div>
      <button type="button" class="knop klein" :disabled="stand === 'laden'" @click="laad">Vernieuwen</button>
    </div>

    <div v-if="stand === 'laden'" class="laden" aria-busy="true"><span class="laden-regel" /><span class="laden-regel" /></div>
    <div v-else-if="stand === 'fout'" class="leeg-staat">{{ fout }} <button type="button" class="link" @click="laad">Probeer het opnieuw</button></div>
    <template v-else>
      <div v-if="voorstel.size > 1" class="koppel-voorstellen">
        <button type="button" class="knop klein" :disabled="!!bezig" @click="neemAlles">Neem de {{ voorstel.size }} voorstellen over</button>
        <span class="klein">Op voornaam, e-mailadres of voorletter. Kijk ze eerst even na.</span>
      </div>
      <p v-if="!rijen.length" class="leeg-staat">Er staan nog geen namen op de lijsten Planning en Projectmanager (onder Mensen).</p>
      <div v-else class="lijst koppel-lijst">
        <div class="kolkop"><span>Naam op de lijst</span><span>Lijst</span><span>Account</span></div>
        <div v-for="n in rijen" :key="n.naam" class="rij">
          <div class="rij-hoofd">
            <b>{{ n.naam }}</b>
            <span class="koppel-waar">{{ n.waar.length ? n.waar.join(' en ') : 'Op geen lijst meer' }}</span>
            <span class="koppel-keuze">
              <select
                class="veld" :value="vanNaam.get(n.naam) ?? ''" :disabled="bezig === n.naam" :aria-label="`Account van ${n.naam}`"
                @change="e => kies(n.naam, e)"
              >
                <option value="">{{ n.waar.length ? 'Nog niet gekoppeld' : 'Weghalen' }}</option>
                <option v-for="a in lijst" :key="a.id" :value="a.id">{{ a.naam ?? 'Nog geen naam' }} · {{ a.email }}</option>
              </select>
              <button v-if="voorstel.get(n.naam)" type="button" class="knop klein" :disabled="!!bezig" @click="neem(n.naam, voorstel.get(n.naam)!)">
                Koppel aan {{ wie(voorstel.get(n.naam)!) }}
              </button>
              <small v-if="!n.waar.length" class="accounts-letop koppel-noot">Geeft geen rechten zolang de naam op geen lijst staat; komt hij terug, dan geldt de koppeling weer.</small>
              <small v-else-if="overgenomen(n.naam)" class="accounts-letop koppel-noot">Overgenomen op voornaam bij de overstap: kijk na of dit klopt, en kies anders het goede account.</small>
            </span>
          </div>
        </div>
      </div>
    </template>

    <div v-if="stand === 'klaar'" class="blokkop accounts-deel">
      <div>
        <h2>Accounts</h2>
        <p class="klein">Iedereen die met een eigen BBDW-adres heeft ingelogd, met de naam die hij de eerste keer zelf opgaf. Staat er een typefout in een naam, verbeter hem hier; de persoon ziet de nieuwe naam zodra hij de app opnieuw laadt. Het e-mailadres is het inlogadres en verandert niet.</p>
      </div>
    </div>
    <div v-if="stand === 'klaar'" class="lijst accounts-lijst">
      <div class="kolkop"><span>Naam</span><span>E-mailadres</span><span>Op Planning</span></div>
      <div v-for="a in lijst" :key="a.id" class="rij">
        <div class="rij-hoofd">
          <input
            class="veld" :value="a.naam ?? ''" placeholder="Nog geen naam" maxlength="80" :disabled="!!vast(a)" :title="vast(a) ?? undefined"
            :aria-label="`Naam van ${a.email}`" @change="e => wijzig(a, e)" @keydown.enter="e => (e.target as HTMLInputElement).blur()"
          >
          <span class="accounts-mail">{{ a.email }}</span>
          <span class="accounts-planning">
            {{ opPlanning(a, opPlanningVan(a.id, koppelingen, lijsten)) }}
            <small v-if="!a.naam" class="accounts-letop">Nog geen naam opgegeven: kiest hem zelf bij de eerste inlog. Kent niemand dit adres, dan vroeg iemand er alleen een inloglink voor aan.</small>
          </span>
        </div>
      </div>
    </div>
  </section>
</template>
