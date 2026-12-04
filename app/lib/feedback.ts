import type { Feedback } from './types'
import { veiligPad } from './inlog'

// Feedback onder Instellingen (beslissing 54): wat collega's met de knop Feedback stuurden, voor het MT.

export type FeedbackFilter = 'open' | 'afgehandeld' | 'alles'
export const pastFeedback = (f: Pick<Feedback, 'afgehandeld'>, filter: FeedbackFilter) => filter === 'alles' || (filter === 'afgehandeld') === f.afgehandeld

/** De browser en het apparaat in gewone woorden ("Chrome op Windows"), of leeg als het niet te herkennen is. */
export function browserNaam(ua: string | null | undefined): string {
  if (!ua) return ''
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\/|CriOS\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ''
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Macintosh|Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  return browser && os ? `${browser} op ${os}` : browser || os
}

/** Waar het op gezien is: de maat van het venster en de browser. */
export const apparaat = (f: Pick<Feedback, 'scherm_breedte' | 'scherm_hoogte' | 'browser'>) =>
  [f.scherm_breedte && f.scherm_hoogte ? `${f.scherm_breedte} × ${f.scherm_hoogte}` : '', browserNaam(f.browser)].filter(Boolean).join(' · ')

/** De pagina waar de feedback over gaat, als link binnen de app. Een adres buiten de app wordt de startpagina. */
export const paginaVan = (f: Pick<Feedback, 'pad'>) => veiligPad(f.pad)
