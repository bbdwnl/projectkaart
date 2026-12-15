<script setup lang="ts">
import type { Account } from '~/lib/types'
import { naamVoorPlanning } from '~/lib/accounts'

// De lijst Planning onder Mensen (beslissingen 56 en 61): wie je inplant, in de volgorde van de rijen. Je voegt iemand
// toe door zijn account te kiezen; de naam op Planning is dan standaard de naam van het account (je mag hem korter
// maken), en de koppeling waaraan hij zijn eigen rij herkent, wordt bij Opslaan meteen bewaard. Zonder account
// (nog nooit ingelogd) typ je alleen een naam en koppel je hem later onder Accounts. Hernoem je iemand, dan gaat zijn
// koppeling mee naar de nieuwe naam; wat al gepland stond, blijft onder de oude naam.
const namen = defineModel<string[]>({ required: true })
/** Wat bij Opslaan gekoppeld wordt: naam → account. */
const koppelen = defineModel<Record<string, string>>('koppelen', { required: true })
const { accounts, koppelingen, stand } = useKoppelingen()
const { toon } = useToast()
const accountId = ref('')
const nieuw = ref('')

const perId = computed(() => new Map(accounts.value.map(a => [a.id, a])))
const opgeslagen = (naam: string) => koppelingen.value.find(k => k.naam === naam)?.profiel_id
/** Van wie de naam na Opslaan is. */
const vanWie = (naam: string) => koppelen.value[naam] ?? opgeslagen(naam)
/** De naam op de lijst die al bij dit account hoort. */
const alOp = (id: string) => namen.value.find(n => vanWie(n) === id)
const wie = (a: Account) => a.naam ?? a.email

function wieTekst(naam: string) {
  if (stand.value !== 'klaar') return ''
  const nog = koppelen.value[naam]
  const a = perId.value.get(vanWie(naam) ?? '')
  if (nog && a) return `Wordt bij Opslaan gekoppeld aan ${wie(a)}`
  if (a) return `Account: ${wie(a)}${a.naam ? ` · ${a.email}` : ''}`
  return 'Nog geen account: koppel hem onder Accounts'
}

/** Een account gekozen: de naam wordt die van het account (of de naam waaraan hij al gekoppeld is). */
function kies() {
  const a = perId.value.get(accountId.value)
  nieuw.value = a ? naamVoorPlanning(a, koppelingen.value) : ''
}

function voegToe() {
  const n = nieuw.value.trim().replace(/\s+/g, ' ')
  if (!n) return
  if (namen.value.some(x => x.toLowerCase() === n.toLowerCase())) return toon(`${n} staat al op de lijst.`, 'fout')
  namen.value = [...namen.value, n]
  if (accountId.value && opgeslagen(n) !== accountId.value) koppelen.value = { ...koppelen.value, [n]: accountId.value }
  accountId.value = ''
  nieuw.value = ''
}
function hernoem(i: number, e: Event) {
  const invoer = e.target as HTMLInputElement
  const oud = namen.value[i]!
  const n = invoer.value.trim().replace(/\s+/g, ' ')
  if (!n || namen.value.some((x, j) => j !== i && x.toLowerCase() === n.toLowerCase())) {
    invoer.value = oud
    return
  }
  if (n === oud) return
  const id = vanWie(oud)
  namen.value = namen.value.map((x, j) => (j === i ? n : x))
  const { [oud]: _, ...rest } = koppelen.value
  koppelen.value = id && opgeslagen(n) !== id ? { ...rest, [n]: id } : rest
}
function schuif(i: number, d: -1 | 1) {
  const l = [...namen.value]
  ;[l[i], l[i + d]] = [l[i + d]!, l[i]!]
  namen.value = l
}
function weg(i: number) {
  const naam = namen.value[i]!
  namen.value = namen.value.filter((_, j) => j !== i)
  const { [naam]: _, ...rest } = koppelen.value
  koppelen.value = rest
}
</script>

<template>
  <div class="inst-lijst">
    <ol v-if="namen.length" class="inst-items">
      <li v-for="(n, i) in namen" :key="`${i}-${n}`">
        <span class="inst-planmens">
          <input class="veld" :value="n" :aria-label="`Planning: ${n}`" @change="e => hernoem(i, e)">
          <small v-if="wieTekst(n)" :class="{ 'accounts-letop': !vanWie(n) }">{{ wieTekst(n) }}</small>
        </span>
        <span class="inst-knopjes">
          <button type="button" class="ikoon" :disabled="i === 0" :aria-label="`${n} omhoog`" title="Omhoog" @click="schuif(i, -1)">↑</button>
          <button type="button" class="ikoon" :disabled="i === namen.length - 1" :aria-label="`${n} omlaag`" title="Omlaag" @click="schuif(i, 1)">↓</button>
          <button type="button" class="ikoon" :aria-label="`${n} weghalen`" title="Weghalen" @click="weg(i)">✕</button>
        </span>
      </li>
    </ol>
    <p v-else class="klein">Nog niemand.</p>
    <form class="inst-nieuw inst-nieuw-account" @submit.prevent="voegToe">
      <select v-model="accountId" class="veld" aria-label="Account van wie je toevoegt" @change="kies">
        <option value="">Kies een account…</option>
        <option v-for="a in accounts" :key="a.id" :value="a.id" :disabled="!!alOp(a.id)">
          {{ a.naam ?? 'Nog geen naam' }} · {{ a.email }}{{ alOp(a.id) ? ` (staat er al als ${alOp(a.id)})` : '' }}
        </option>
      </select>
      <input v-model="nieuw" class="veld" :placeholder="accountId ? 'Naam op Planning' : 'Of alleen een naam, zonder account'" aria-label="Naam op Planning">
      <button type="submit" class="knop klein" :disabled="!nieuw.trim()">Toevoegen</button>
    </form>
  </div>
</template>
