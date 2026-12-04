import { volgendePoging } from './presentatie'

// De verversing van de presentatie: een scherm dat dagen aan staat haalt om de zoveel minuten de gegevens op.
// Los van het scherm, zodat het te testen is: wat er gebeurt bij een fout, bij een verzoek dat blijft hangen, en bij
// stoppen terwijl er nog een ronde loopt.

export interface VerversOpties {
  /** Haalt de gegevens op en zet ze klaar; gooit als het niet lukt. */
  haal: () => Promise<void>
  gelukt: () => void
  mislukt: (fout: unknown) => void
  /** Om de hoeveel minuten; wordt bij elke ronde opnieuw gevraagd (de instelling kan veranderen). */
  minuten: () => number
  /** Na zoveel milliseconden geldt een ronde als mislukt: een verzoek dat blijft hangen houdt het scherm niet op. */
  tijdslimiet?: number
}

export interface Verversing {
  /** De eerste ronde, meteen. */
  start: () => void
  /** Stopt voorgoed: geen wekker meer, en een ronde die nog loopt meldt niets meer. */
  stop: () => void
  /** Nu een ronde, buiten de wekker om (de knop "Probeer het opnieuw"). */
  meteen: () => void
  /** Het aantal minuten is veranderd: de wekker opnieuw zetten. Na een fout blijft het een minuut. */
  opnieuw: () => void
}

export function maakVerversing(o: VerversOpties): Verversing {
  const limiet = o.tijdslimiet ?? 60_000
  let wekker: ReturnType<typeof setTimeout> | undefined
  let gestopt = false
  let bezig = false
  let laatsteGelukt = true

  const zetWekker = () => {
    clearTimeout(wekker)
    wekker = setTimeout(ronde, volgendePoging(laatsteGelukt, o.minuten()))
  }

  async function ronde() {
    if (gestopt || bezig) return
    bezig = true
    clearTimeout(wekker)
    let grens: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        o.haal(),
        new Promise<never>((_, mis) => { grens = setTimeout(() => mis(new Error('Het ophalen duurde te lang.')), limiet) }),
      ])
      // Gestopt terwijl het ophalen liep (de pagina is verlaten): niets melden en geen nieuwe wekker.
      if (gestopt) return
      laatsteGelukt = true
      o.gelukt()
    } catch (e) {
      if (gestopt) return
      laatsteGelukt = false
      o.mislukt(e)
    } finally {
      clearTimeout(grens)
      bezig = false
    }
    zetWekker()
  }

  return {
    start: () => void ronde(),
    stop: () => {
      gestopt = true
      clearTimeout(wekker)
    },
    meteen: () => void ronde(),
    opnieuw: () => {
      if (!gestopt && !bezig) zetWekker()
    },
  }
}
