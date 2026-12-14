<script setup lang="ts">
import type { Account } from '~/lib/types'
import { MENSEN, PLANMENSEN } from '~/lib/fasen'
import { koppelingen, opPlanning, zonderAccount } from '~/lib/accounts'

// Accounts (beslissing 60): wie met een eigen BBDW-adres heeft ingelogd, met de naam die hij de eerste keer opgaf. Op
// de voornaam koppelt de app iemand aan de lijsten Planning en Projectmanager (onder Mensen). Het MT verbetert hier een
// typefout in de naam van een ander; het e-mailadres is het inlogadres en staat vast. Alleen het MT ziet dit tabblad.
// Niet te wijzigen (de database bewaakt het): je eigen naam (die verbetert een ander van het MT), en een account zonder
// naam (die kiest de persoon zelf bij de eerste inlog).
const bron = useBron()
const { toon } = useToast()
const { gebruiker } = useGebruiker()
const stand = ref<'laden' | 'klaar' | 'fout'>('laden')
const fout = ref('')
const lijst = ref<Account[]>([])

const opNaam = (ls: Account[]) => [...ls].sort((a, b) => (!a.naam || !b.naam
  ? Number(!a.naam) - Number(!b.naam) || a.email.localeCompare(b.email)
  : a.naam.localeCompare(b.naam, 'nl')))

async function laad() {
  stand.value = 'laden'
  try {
    lijst.value = opNaam(await bron.accounts())
    stand.value = 'klaar'
  } catch (e) {
    fout.value = foutTekst(e)
    stand.value = 'fout'
  }
}
onMounted(laad)

const lijsten = computed(() => ({ planning: PLANMENSEN, pm: MENSEN.pm }))
const per = computed(() => koppelingen(lijst.value, lijsten.value))
const zonder = computed(() => zonderAccount(lijst.value, lijsten.value))
const zonderTekst = computed(() => zonder.value.map(z => `${z.naam} (${z.waar.join(' en ')})`).join(', '))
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
        <h2>Accounts</h2>
        <p class="klein">Iedereen die met een eigen BBDW-adres heeft ingelogd, met de naam die hij de eerste keer zelf opgaf. Op de voornaam koppelt de app iemand aan de lijsten Planning en Projectmanager onder Mensen. Staat er een typefout in een naam, verbeter hem hier; de persoon ziet de nieuwe naam zodra hij de app opnieuw laadt. Het e-mailadres is het inlogadres en verandert niet.</p>
      </div>
      <button type="button" class="knop klein" :disabled="stand === 'laden'" @click="laad">Vernieuwen</button>
    </div>

    <div v-if="stand === 'laden'" class="laden" aria-busy="true"><span class="laden-regel" /><span class="laden-regel" /></div>
    <div v-else-if="stand === 'fout'" class="leeg-staat">{{ fout }} <button type="button" class="link" @click="laad">Probeer het opnieuw</button></div>
    <template v-else>
      <div class="lijst accounts-lijst">
        <div class="kolkop"><span>Naam</span><span>E-mailadres</span><span>Op Planning</span></div>
        <div v-for="a in lijst" :key="a.id" class="rij">
          <div class="rij-hoofd">
            <input
              class="veld" :value="a.naam ?? ''" placeholder="Nog geen naam" maxlength="80" :disabled="!!vast(a)" :title="vast(a) ?? undefined"
              :aria-label="`Naam van ${a.email}`" @change="e => wijzig(a, e)" @keydown.enter="e => (e.target as HTMLInputElement).blur()"
            >
            <span class="accounts-mail">{{ a.email }}</span>
            <span class="accounts-planning">
              {{ opPlanning(a, per.get(a.id)!) }}
              <small v-if="per.get(a.id)!.dubbel.length" class="accounts-letop">Voornaam ook bij {{ per.get(a.id)!.dubbel.join(', ') }}: de app koppelt die voornaam daarom aan geen van beiden (Planning en Projectmanager).</small>
              <small v-else-if="!a.naam" class="accounts-letop">Nog geen naam opgegeven: kiest hem zelf bij de eerste inlog. Kent niemand dit adres, dan vroeg iemand er alleen een inloglink voor aan.</small>
            </span>
          </div>
        </div>
      </div>
      <p v-if="zonder.length" class="klein accounts-zonder">
        <b>Op de lijsten onder Mensen, maar zonder account met die voornaam:</b> {{ zonderTekst }}. Nog nooit ingelogd, of de naam is anders gespeld dan hierboven: verbeter dan de naam hier of in de lijst onder Mensen.
      </p>
    </template>
  </section>
</template>
