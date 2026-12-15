import type { Account, Naamkoppeling } from '~/lib/types'

/** Accounts op naam; zonder naam onderaan, op e-mailadres. */
export const opNaam = (ls: readonly Account[]) => [...ls].sort((a, b) => (!a.naam || !b.naam
  ? Number(!a.naam) - Number(!b.naam) || a.email.localeCompare(b.email)
  : a.naam.localeCompare(b.naam, 'nl')))

let onderweg: Promise<void> | null = null

/**
 * De accounts en van wie elke naam op de lijsten is (beslissing 61), gedeeld door de tabbladen Mensen en Accounts onder
 * Instellingen: wat je op het ene koppelt, ziet het andere meteen.
 */
export function useKoppelingen() {
  const bron = useBron()
  const accounts = useState<Account[]>('accounts', () => [])
  const koppelingen = useState<Naamkoppeling[]>('naamkoppelingen', () => [])
  const stand = useState<'leeg' | 'laden' | 'klaar' | 'fout'>('koppelstand', () => 'leeg')
  const fout = useState('koppelfout', () => '')
  const { gebruiker } = useGebruiker()

  /** Opnieuw ophalen; loopt er al een, dan wacht je daarop. */
  function laad() {
    onderweg ??= (async () => {
      stand.value = 'laden'
      try {
        const [a, k] = await Promise.all([bron.accounts(), bron.naamkoppelingen()])
        accounts.value = opNaam(a)
        koppelingen.value = k
        stand.value = 'klaar'
      } catch (e) {
        fout.value = foutTekst(e)
        stand.value = 'fout'
      } finally {
        onderweg = null
      }
    })()
    return onderweg
  }

  /** Een naam aan een account koppelen, of (null) de koppeling weghalen. Alleen het MT; bij een fout gooit hij. */
  async function koppel(naam: string, id: string | null) {
    await bron.koppelNaam(naam, id)
    koppelingen.value = [...koppelingen.value.filter(k => k.naam !== naam), ...(id ? [{ naam, profiel_id: id, gewijzigd_door: gebruiker.value?.naam }] : [])]
  }

  /** Na het verbeteren van een naam onder Accounts. */
  function vervang(a: Account) {
    accounts.value = opNaam(accounts.value.map(x => (x.id === a.id ? a : x)))
  }

  return { accounts, koppelingen, stand, fout, laad, koppel, vervang }
}
