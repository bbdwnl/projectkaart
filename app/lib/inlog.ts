// Inloggen met een link per mail: alleen adressen van het eigen domein, en een inlog blijft geldig zolang je de app
// gebruikt (na 30 dagen zonder gebruik log je opnieuw in).
// De database dwingt hetzelfde af (toegestane_domeinen() en inlogduur() in de migraties); dit is voor het scherm.

/** Zo lang mag je de app niet gebruiken voordat je inlog verloopt; gebruik verlengt hem. Gelijk aan inlogduur() in SQL. */
export const INLOGDUUR_DAGEN = 30

/** Zo vaak meldt de app hoogstens dat je hem gebruikt (ik_ben_actief() in de database). */
export const ACTIEF_MINUTEN = 15

/**
 * Inloggen met een link per mail, zoals Supabase het in amr zet: otp (onze mail met token_hash), magiclink en
 * email/signup (de standaardmail), invite. Niet password: zie is_medewerker() in de migratie alleen_inloglink.
 */
export const INLOG_METHODEN = ['otp', 'magiclink', 'email/signup', 'invite']

/** Is dit een adres op dit domein? Hoofdletters en spaties tellen niet. */
export function vanDomein(email: string, domein: string): boolean {
  const [naam, achter, ...rest] = email.trim().toLowerCase().split('@')
  return !!naam && !rest.length && achter === domein.toLowerCase()
}

/**
 * Wanneer deze sessie begon met een link per mail: de claim amr in het access token van Supabase. Die houdt het
 * moment van inloggen vast; een ververst token krijgt hetzelfde moment mee. Null als het token dat niet zegt, of als
 * er anders is ingelogd (met een wachtwoord): dat geeft geen toegang, net als in is_medewerker().
 */
export function inlogMoment(accessToken: string): Date | null {
  try {
    const deel = accessToken.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')
    const amr = JSON.parse(atob(deel)).amr as { method?: unknown, timestamp?: unknown }[] | undefined
    const momenten = (Array.isArray(amr) ? amr : [])
      .filter(a => typeof a.method === 'string' && INLOG_METHODEN.includes(a.method))
      .map(a => a.timestamp).filter((t): t is number => typeof t === 'number')
    return momenten.length ? new Date(Math.min(...momenten) * 1000) : null
  } catch {
    return null
  }
}

/**
 * De code uit de mail, zoals je hem typt of plakt: spaties en streepjes tellen niet. Supabase maakt hem 6 tot 10 cijfers
 * lang (Email OTP Length). Null als het er geen code van kan zijn.
 */
export function leesCode(tekst: string): string | null {
  const code = tekst.replace(/[\s-]/g, '')
  return /^\d{6,10}$/.test(code) ? code : null
}

/** Na zoveel verkeerde codes op rij vraag je een nieuwe link aan. Supabase remt het raden zelf ook af. */
export const MAX_FOUTE_CODES = 5

/** Tot wanneer een inlog geldt als hij sinds dit moment (inloggen of laatste gebruik) niet meer wordt gebruikt. */
export const verlooptOp = (moment: Date) => new Date(moment.getTime() + INLOGDUUR_DAGEN * 24 * 3600 * 1000)

/** Antwoordt de database niet, dan vraagt de app het na zoveel minuten opnieuw, in plaats van uit te loggen. */
export const GEEN_ANTWOORD_MINUTEN = 60
/**
 * Tot wanneer de inlog op dit apparaat geldt (ms), of null als hij verlopen is. gemeld: wat de database zei
 * (ik_ben_actief): een moment, null (verlopen), of undefined als zij niet antwoordde. Zonder antwoord rekent het scherm
 * vanaf het inloggen, maar het logt dan niet uit: een inlog die al langer dan 30 dagen in gebruik is (het scherm op de
 * afdeling) zou anders bij één haperende verbinding weg zijn. De database blijft de baas: zij laat niets zien als de
 * inlog echt verlopen is.
 */
export function geldigTot(gemeld: number | null | undefined, moment: Date, nu: number): number | null {
  if (gemeld === null) return null
  return gemeld ?? Math.max(verlooptOp(moment).getTime(), nu + GEEN_ANTWOORD_MINUTEN * 60_000)
}

/** De melding bij een adres dat niet mag: hij zegt niet welk domein wel mag. */
export const FOUT_ADRES = 'Foutief of onbekend e-mailadres.'

/** Na zoveel foute adressen op rij gaat het adresveld dicht, zonder melding. */
export const MAX_FOUTE_ADRESSEN = 5
export const BLOKKADE_MINUTEN = 5

/** Hoeveel foute adressen er op rij waren, en tot wanneer het veld dicht is (ms sinds 1970, 0 = open). */
export interface Pogingen { fout: number, tot: number }
export const GEEN_POGINGEN: Pogingen = { fout: 0, tot: 0 }

/** Een fout adres erbij. Bij de vijfde op rij: dicht voor vijf minuten, en daarna begint de telling opnieuw. */
export function naFoutAdres(p: Pogingen, nu: number): Pogingen {
  const fout = p.fout + 1
  return fout >= MAX_FOUTE_ADRESSEN ? { fout: 0, tot: nu + BLOKKADE_MINUTEN * 60_000 } : { fout, tot: p.tot }
}

/** Wat er bewaard stond; iets dat er niet uitziet als pogingen telt als geen. */
export function leesPogingen(tekst: string | null): Pogingen {
  try {
    const p = JSON.parse(tekst ?? '') as Partial<Pogingen>
    return Number.isFinite(p.fout) && Number.isFinite(p.tot) ? { fout: p.fout!, tot: p.tot! } : GEEN_POGINGEN
  } catch {
    return GEEN_POGINGEN
  }
}

/** Alleen een pad binnen de app, zodat een link je niet naar een andere site kan sturen. */
export const veiligPad = (pad: unknown) => (typeof pad === 'string' && pad.startsWith('/') && !pad.startsWith('//') && !pad.startsWith('/\\') ? pad : '/')

const TUSSENVOEGSELS = new Set(['van', 'de', 'der', 'den', 'het', 'ter', 'ten', 'te', 'in', 'op', 'v', 'vd'])

/** Een eerste voorstel voor iemands naam, uit het adres: jan.de.vries@ wordt Jan de Vries. Je past hem zelf aan. */
export function naamUitEmail(email: string): string {
  const delen = email.split('@')[0]!.split(/[._-]+/).filter(Boolean)
  return delen.map((d, i) => (i > 0 && i < delen.length - 1 && TUSSENVOEGSELS.has(d.toLowerCase())
    ? d.toLowerCase()
    : d[0]!.toUpperCase() + d.slice(1).toLowerCase() + (d.length === 1 ? '.' : ''))).join(' ')
}
