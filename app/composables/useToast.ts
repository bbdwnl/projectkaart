/** Een knop in de melding, zoals Ongedaan maken. */
export interface MeldingActie { naam: string, doe: () => void }
export interface Melding { tekst: string, soort: 'ok' | 'fout', id: number, actie?: MeldingActie }

let timer: ReturnType<typeof setTimeout> | undefined

export function useToast() {
  const melding = useState<Melding | null>('toast', () => null)
  /**
   * Een langere tekst krijgt meer tijd: geef dan zelf het aantal milliseconden mee. Met een actie staat er een knop in
   * de melding (die blijft dan langer staan).
   */
  function toon(tekst: string, soort: Melding['soort'] = 'ok', duur?: number, actie?: MeldingActie) {
    melding.value = { tekst, soort, id: Date.now(), actie }
    clearTimeout(timer)
    timer = setTimeout(() => (melding.value = null), duur ?? (soort === 'fout' ? 5000 : actie ? 6000 : 2400))
  }
  /** De knop in de melding: doet het en sluit de melding. */
  function kies() {
    const a = melding.value?.actie
    clearTimeout(timer)
    melding.value = null
    a?.doe()
  }
  return { melding, toon, kies }
}
