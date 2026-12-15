import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import type { Bron, InstellingRij, Luister, NieuwControlepunt, NieuweUitzondering } from './bron'
import { BronFout } from './bron'
import type { Account, Actie, Naamkoppeling, Adres, Blok, ProjectDiscipline, Controlepunt, Deellink, Dossierfoto, Feedback, Financien, Leverancier, LogRegel, Opmerking, PlanLogRegel, Project, ProjectLeverancier, Taak, Tekening, Uitzondering } from '~/lib/types'
import { fotoPad } from '~/lib/controle'
import type { ExternAntwoord } from '~/lib/deellink'

function uitkomst<T>(res: { data: T | null, error: PostgrestError | null }, wat: string): T {
  if (res.error) {
    if (res.error.code === '42501' || res.error.code === 'PGRST301') throw new BronFout(`Je hebt geen rechten om ${wat}.`)
    throw new BronFout(`${wat[0]!.toUpperCase()}${wat.slice(1)} is niet gelukt. ${res.error.message}`)
  }
  if (res.data === null) throw new BronFout(`${wat[0]!.toUpperCase()}${wat.slice(1)} is niet gelukt: niets gevonden.`)
  return res.data
}

const UNIEK = '23505'
const IN_GEBRUIK = '23503'
const ZELF_GEMELD = 'P0001' // raise exception in een trigger: de melding is voor de gebruiker
const FOTOS = 'controle'
const TEKENINGEN = 'tekeningen'
const DOSSIER = 'fotodossier'

/** De pagina van de leverancier praat met de server (server/api/punten), niet met de database. */
async function viaServer<T>(pad: string, body: { code: string } & Record<string, unknown>): Promise<T> {
  try {
    // Zonder de getypeerde routes van Nitro: die worden te diep sinds deze bron ook op de server draait (Copilot).
    const haal = $fetch as unknown as (pad: string, opties: { method: 'POST', body: object }) => Promise<T>
    return await haal(pad, { method: 'POST', body })
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode
    throw new BronFout(status === 503
      ? 'Delen met leveranciers is nog niet ingesteld op de server.'
      : status === 403 ? 'Deze link is niet (meer) open.'
        : status === 404 ? 'Dit hoort niet (meer) bij deze link.' : 'De gegevens zijn nu niet bereikbaar. Probeer het straks opnieuw.')
  }
}

/** De echte bron: Supabase in Frankfurt. Wat iemand mag, regelt RLS in de database. */
export function maakSupabaseBron(sb: SupabaseClient): Bron {
  return {
    async projecten() {
      return uitkomst(await sb.from('projecten').select('*').order('naam'), 'projecten laden') as Project[]
    },
    async project(slug) {
      const res = await sb.from('projecten').select('*').eq('slug', slug).maybeSingle()
      if (res.error) uitkomst(res, 'het project laden')
      return res.data as Project | null
    },
    async taken(projectId) {
      let q = sb.from('taken').select('*').order('aangemaakt_op')
      if (projectId) q = q.eq('project_id', projectId)
      return uitkomst(await q, 'taken laden') as Taak[]
    },
    async uitzonderingen() {
      return uitkomst(await sb.from('uitzonderingen').select('*').order('titel'), 'de uitzonderingen laden') as Uitzondering[]
    },
    async financien(projectId) {
      const res = await sb.from('financien').select('*').eq('project_id', projectId).maybeSingle()
      return res.error ? null : res.data as Financien | null
    },
    async logboek(projectId, limiet = 40) {
      return uitkomst(await sb.from('logboek').select('*').eq('project_id', projectId).order('op', { ascending: false }).limit(limiet), 'het logboek laden')
        .map(r => ({ ...r, id: String(r.id) })) as LogRegel[]
    },

    async bewaarProject(id, wijziging) {
      const res = await sb.from('projecten').update(wijziging).eq('id', id).select().single()
      if (res.error?.code === UNIEK && res.error.message.includes('nummer')) throw new BronFout(`Er is al een project met projectnummer ${wijziging.nummer}.`)
      if (res.error?.code === ZELF_GEMELD) throw new BronFout(res.error.message)
      return uitkomst(res, 'opslaan') as Project
    },
    async nieuwProject(invoer) {
      const res = await sb.from('projecten').insert(invoer).select().single()
      if (res.error?.code === UNIEK) {
        throw new BronFout(res.error.message.includes('nummer')
          ? `Er is al een project met projectnummer ${invoer.nummer}.`
          : 'Er bestaat al een project met deze naam. Kies een andere naam.')
      }
      return uitkomst(res, 'het project opslaan') as Project
    },
    async bewaarStandaardtaak(projectId, lijst, sleutel, wijziging) {
      return uitkomst(await sb.from('taken')
        .upsert({ project_id: projectId, lijst, sleutel, fase: lijst, ...wijziging }, { onConflict: 'project_id,lijst,sleutel' })
        .select().single(), 'opslaan') as Taak
    },
    async bewaarTaak(taakId, wijziging) {
      return uitkomst(await sb.from('taken').update(wijziging).eq('id', taakId).select().single(), 'opslaan') as Taak
    },
    async zetWeggehaald(projectId, lijst, sleutels, weggehaald) {
      if (!sleutels.length) return []
      return uitkomst(await sb.from('taken')
        .upsert(sleutels.map(sleutel => ({ project_id: projectId, lijst, sleutel, fase: lijst, weggehaald })), { onConflict: 'project_id,lijst,sleutel' })
        .select(), 'opslaan') as Taak[]
    },

    async voegUitzonderingToe(projectId, invoer: NieuweUitzondering) {
      let uitzondering: Uitzondering
      if (invoer.uitzonderingId) {
        uitzondering = uitkomst(await sb.from('uitzonderingen').select('*').eq('id', invoer.uitzonderingId).single(), 'de uitzondering laden') as Uitzondering
      } else {
        const titel = (invoer.nieuweTitel ?? '').trim()
        if (titel.length < 2) throw new BronFout('Typ een omschrijving van minstens twee letters.')
        const res = await sb.from('uitzonderingen').insert({ titel, fase: invoer.fase }).select().single()
        if (res.error?.code === UNIEK) {
          // Bestaat al, met andere hoofdletters of spaties: gebruik die.
          const zoek = titel.replace(/[\\%_]/g, m => `\\${m}`)
          uitzondering = uitkomst(await sb.from('uitzonderingen').select('*').ilike('titel', zoek).limit(1).single(), 'de uitzondering laden') as Uitzondering
        } else {
          uitzondering = uitkomst(res, 'de uitzondering toevoegen') as Uitzondering
        }
      }
      const res = await sb.from('taken').insert({ project_id: projectId, uitzondering_id: uitzondering.id, fase: invoer.fase, deadline: invoer.deadline }).select().single()
      if (res.error?.code === UNIEK) throw new BronFout('Deze uitzondering staat al in dit project.')
      return { taak: uitkomst(res, 'de uitzondering toevoegen') as Taak, uitzondering }
    },

    async verwijderTaak(taakId) {
      const res = await sb.from('taken').delete().eq('id', taakId)
      if (res.error) uitkomst(res, 'verwijderen')
    },
    async opmerkingen(projectId) {
      return uitkomst(await sb.from('opmerkingen').select('*').eq('project_id', projectId).order('op'), 'de opmerkingen laden') as Opmerking[]
    },
    async plaatsOpmerking(taakId, tekst) {
      return uitkomst(await sb.from('opmerkingen').insert({ taak_id: taakId, tekst }).select().single(), 'de opmerking plaatsen') as Opmerking
    },
    async zetUitzonderingStatus(id, status) {
      uitkomst(await sb.from('uitzonderingen').update({ status }).eq('id', id).select().single(), 'de catalogus bijwerken')
    },

    async tekeningen(projectId) {
      let q = sb.from('tekeningen').select('*').order('aangemaakt_op')
      if (projectId) q = q.eq('project_id', projectId)
      return uitkomst(await q, 'de tekeningen laden') as Tekening[]
    },
    async uploadTekening(projectId, bestand, naam) {
      const pad = `${projectId}/${crypto.randomUUID()}.pdf`
      const upload = await sb.storage.from(TEKENINGEN).upload(pad, bestand, { contentType: 'application/pdf', upsert: false })
      if (upload.error) throw new BronFout(`De tekening uploaden is niet gelukt. ${upload.error.message}`)
      const res = await sb.from('tekeningen').insert({ project_id: projectId, naam, pad }).select().single()
      if (res.error) await sb.storage.from(TEKENINGEN).remove([pad])
      return uitkomst(res, 'de tekening opslaan') as Tekening
    },
    async hernoemTekening(id, naam) {
      return uitkomst(await sb.from('tekeningen').update({ naam }).eq('id', id).select().single(), 'de naam opslaan') as Tekening
    },
    async verwijderTekening(tekening) {
      const res = await sb.from('tekeningen').delete().eq('id', tekening.id)
      if (res.error?.code === IN_GEBRUIK) throw new BronFout('Er staan aandachtspunten op deze tekening. Haal eerst hun plek weg of kies een andere tekening.')
      if (res.error) throw new BronFout(`De tekening weghalen is niet gelukt. ${res.error.message}`)
      await sb.storage.from(TEKENINGEN).remove([tekening.pad]) // lukt dit niet, dan blijft alleen een los bestand achter
    },
    async tekeningUrl(tekening) {
      const res = await sb.storage.from(TEKENINGEN).createSignedUrl(tekening.pad, 60 * 60)
      if (res.error || !res.data) throw new BronFout(`De tekening openen is niet gelukt. ${res.error?.message ?? ''}`)
      return res.data.signedUrl
    },

    async leveranciers(projectId) {
      if (!projectId) return uitkomst(await sb.from('leveranciers').select('*').order('naam'), 'de leveranciers laden') as Leverancier[]
      const rijen = uitkomst(await sb.from('project_leveranciers').select('leverancier:leveranciers(*)').eq('project_id', projectId), 'de leveranciers laden')
      return (rijen as unknown as { leverancier: Leverancier }[]).map(r => r.leverancier).sort((a, b) => a.naam.localeCompare(b.naam, 'nl'))
    },
    async globaleLeveranciers() {
      return uitkomst(await sb.from('leveranciers').select('*').eq('globaal', true).order('naam'), 'de globale lijst laden') as Leverancier[]
    },
    async koppelingen() {
      return uitkomst(await sb.from('project_leveranciers').select('project_id, leverancier_id'), 'de leveranciers laden') as ProjectLeverancier[]
    },
    async nieuweLeverancier(projectId, invoer) {
      const res = await sb.from('leveranciers').insert(invoer).select().single()
      if (res.error?.code === UNIEK) throw new BronFout(`${invoer.naam} staat al in de globale lijst. Kies hem daar.`)
      const l = uitkomst(res, 'de leverancier toevoegen') as Leverancier
      if (!projectId) return l
      const koppeling = await sb.from('project_leveranciers').insert({ project_id: projectId, leverancier_id: l.id })
      if (koppeling.error) {
        if (!l.globaal) await sb.from('leveranciers').delete().eq('id', l.id)
        throw new BronFout(`De leverancier toevoegen is niet gelukt. ${koppeling.error.message}`)
      }
      return l
    },
    async koppelLeverancier(projectId, leverancierId) {
      const res = await sb.from('project_leveranciers').insert({ project_id: projectId, leverancier_id: leverancierId })
      if (res.error?.code === UNIEK) throw new BronFout('Deze leverancier staat al bij dit project.')
      if (res.error) throw new BronFout(`De leverancier toevoegen is niet gelukt. ${res.error.message}`)
    },
    async ontkoppelLeverancier(projectId, leverancier) {
      const res = await sb.from('project_leveranciers').delete().eq('project_id', projectId).eq('leverancier_id', leverancier.id)
      if (res.error?.code === IN_GEBRUIK) throw new BronFout('Deze leverancier heeft aandachtspunten onder Controle. Haal die eerst weg, of kies er een andere leverancier bij.')
      if (res.error) throw new BronFout(`De leverancier weghalen is niet gelukt. ${res.error.message}`)
      // Niet in de globale lijst en op geen project meer: dan hoeft hij nergens meer te staan.
      if (!leverancier.globaal) {
        const rest = await sb.from('project_leveranciers').select('project_id', { count: 'exact', head: true }).eq('leverancier_id', leverancier.id)
        if (!rest.error && rest.count === 0) await sb.from('leveranciers').delete().eq('id', leverancier.id)
      }
    },
    async wijzigLeverancier(id, wijziging) {
      const res = await sb.from('leveranciers').update(wijziging).eq('id', id).select().single()
      if (res.error?.code === UNIEK) throw new BronFout('Er staat al een leverancier met deze naam in de globale lijst.')
      return uitkomst(res, 'de leverancier opslaan') as Leverancier
    },
    async verwijderLeverancier(id) {
      const res = await sb.from('leveranciers').delete().eq('id', id)
      if (res.error?.code === IN_GEBRUIK) throw new BronFout('Deze leverancier staat nog op een project. Haal hem alleen uit de globale lijst, of eerst van die projecten af.')
      if (res.error) throw new BronFout(`De leverancier weghalen is niet gelukt. ${res.error.message}`)
    },
    async disciplines(projectId) {
      return uitkomst(await sb.from('project_disciplines').select('*').eq('project_id', projectId), 'de disciplines laden') as ProjectDiscipline[]
    },
    async bewaarDiscipline(projectId, discipline, wijziging) {
      return uitkomst(await sb.from('project_disciplines').upsert({ project_id: projectId, discipline, ...wijziging }, { onConflict: 'project_id,discipline' })
        .select().single(), 'opslaan') as ProjectDiscipline
    },

    async instellingen() {
      return uitkomst(await sb.from('instellingen').select('*'), 'de instellingen laden') as InstellingRij[]
    },
    async bewaarInstelling(sleutel, waarde) {
      return uitkomst(await sb.from('instellingen').upsert({ sleutel, waarde }, { onConflict: 'sleutel' }).select().single(), 'de instellingen opslaan') as InstellingRij
    },
    async wisInstelling(sleutel) {
      const res = await sb.from('instellingen').delete().eq('sleutel', sleutel)
      if (res.error) uitkomst(res, 'de standaard terugzetten')
    },

    async stuurFeedback(invoer) {
      // Zonder select: alleen het MT mag feedback lezen, ook die van zichzelf.
      const res = await sb.from('feedback').insert(invoer)
      if (res.error) uitkomst(res, 'de feedback versturen')
    },
    async feedback() {
      return uitkomst(await sb.from('feedback').select('*').order('op', { ascending: false }), 'de feedback laden') as Feedback[]
    },
    async zetFeedbackAfgehandeld(id, afgehandeld) {
      return uitkomst(await sb.from('feedback').update({ afgehandeld }).eq('id', id).select().single(), 'opslaan') as Feedback
    },

    async acties(projectId) {
      let q = sb.from('acties').select('*').order('aangemaakt_op')
      if (projectId) q = q.eq('project_id', projectId)
      return uitkomst(await q, 'de acties laden') as Actie[]
    },
    async nieuweActie(projectId, wijziging = {}) {
      return uitkomst(await sb.from('acties').insert({ project_id: projectId, ...wijziging }).select().single(), 'de actie toevoegen') as Actie
    },
    async bewaarActie(id, wijziging) {
      return uitkomst(await sb.from('acties').update(wijziging).eq('id', id).select().single(), 'opslaan') as Actie
    },
    async verwijderActie(id) {
      const res = await sb.from('acties').delete().eq('id', id)
      if (res.error) uitkomst(res, 'de actie weghalen')
    },
    async planning(van, tot) {
      // In stukken van 1000: zoveel geeft de database per keer.
      const uit: Blok[] = []
      for (let i = 0; ; i += 1000) {
        const deel = uitkomst(await sb.from('planning').select('*').gte('tot', van).lte('van', tot)
          .order('van').order('id').range(i, i + 999), 'de planning laden') as Blok[]
        uit.push(...deel)
        if (deel.length < 1000) return uit
      }
    },
    async wijzigPlanning({ bewaar, weg, hoofd }) {
      // In één keer (planning_wijzigen): lukt een deel niet, dan blijft alles zoals het was.
      const velden = bewaar.map(({ id, persoon, project_id, van, van_uur, uren, notitie }) => ({ id, persoon, project_id, van, van_uur, uren, notitie }))
      const res = await sb.rpc('planning_wijzigen', { bewaar: velden, weg, hoofd })
      if (res.error) uitkomst(res, 'de planning opslaan')
    },
    async planningGeschiedenis() {
      // De nieuwste eerst, in stukken van 1000; verder vanaf de laatste id, want er kan intussen iets bijkomen.
      const uit: PlanLogRegel[] = []
      for (;;) {
        let q = sb.from('planning_logboek').select('id, handeling, op, door, blok_id, hoofd, oud, nieuw').order('id', { ascending: false }).limit(1000)
        if (uit.length) q = q.lt('id', uit.at(-1)!.id)
        const deel = uitkomst(await q, 'de geschiedenis laden') as PlanLogRegel[]
        uit.push(...deel)
        if (deel.length < 1000) return uit
      }
    },
    async accounts() {
      return uitkomst(await sb.from('profielen').select('id, email, naam, rol').order('naam', { nullsFirst: false }).order('email'), 'de accounts laden') as Account[]
    },
    async wijzigAccountnaam(id, naam) {
      const res = await sb.from('profielen').update({ naam }).eq('id', id).select('id, email, naam, rol')
      // 23505: een ander account heeft die naam al (naam_uniek in de migraties).
      if (res.error?.code === UNIEK) throw new BronFout(`${naam.trim()} is al de naam van een ander account. Zet er bijvoorbeeld een achternaam of voorletter bij.`)
      const [rij] = uitkomst(res, 'de naam wijzigen') as Account[]
      if (!rij) throw new BronFout('Je hebt geen rechten om de naam te wijzigen.')
      return rij
    },
    async naamkoppelingen() {
      return uitkomst(await sb.from('naamkoppelingen').select('naam, profiel_id, gewijzigd_door').order('naam'), 'de koppelingen laden') as Naamkoppeling[]
    },
    async koppelNaam(naam, profielId) {
      if (!profielId) {
        const weg = uitkomst(await sb.from('naamkoppelingen').delete().eq('naam', naam).select('naam'), 'de koppeling weghalen') as unknown[]
        // Niets weggehaald: geen rechten (de database filtert stil), of een ander was je voor.
        if (!weg.length) throw new BronFout('De koppeling is niet weggehaald. Alleen het MT kan koppelen; vernieuw de lijst.')
        return
      }
      const [rij] = uitkomst(await sb.from('naamkoppelingen').upsert({ naam, profiel_id: profielId }, { onConflict: 'naam' }).select('naam'), 'koppelen') as { naam: string }[]
      if (!rij) throw new BronFout('Je hebt geen rechten om te koppelen.')
    },
    async adressen() {
      return uitkomst(await sb.from('adressen').select('naam, email').order('naam'), 'de e-mailadressen laden') as Adres[]
    },
    async bewaarAdres(naam, email) {
      const res = await sb.from('adressen').upsert({ naam, email, gewijzigd_op: new Date().toISOString() }, { onConflict: 'naam' })
      if (res.error?.code === '23514') throw new BronFout(`${email} is geen geldig e-mailadres.`)
      if (res.error) uitkomst(res, 'het e-mailadres bewaren')
    },

    luister(wat: Luister[], bij: () => void) {
      const kanaal = sb.channel(`live-${Math.random().toString(36).slice(2)}`)
      for (const w of wat) {
        const filter = w.projectId ? `${w.tabel === 'projecten' ? 'id' : 'project_id'}=eq.${w.projectId}` : undefined
        kanaal.on('postgres_changes', { event: '*', schema: 'public', table: w.tabel, ...(filter ? { filter } : {}) }, () => bij())
      }
      kanaal.subscribe()
      return () => { sb.removeChannel(kanaal) }
    },

    async controlepunten(projectId) {
      let q = sb.from('controlepunten').select('*').order('aangemaakt_op', { ascending: false })
      if (projectId) q = q.eq('project_id', projectId)
      return uitkomst(await q, 'de aandachtspunten laden') as Controlepunt[]
    },
    async fotoUrls(paden) {
      if (!paden.length) return {}
      const res = await sb.storage.from(FOTOS).createSignedUrls(paden, 60 * 60)
      if (res.error) throw new BronFout(`De foto's laden is niet gelukt. ${res.error.message}`)
      const urls: Record<string, string> = {}
      for (const f of res.data) if (f.path && f.signedUrl) urls[f.path] = f.signedUrl
      return urls
    },
    async voegControlepuntToe(projectId, invoer: NieuwControlepunt) {
      const pad = fotoPad(projectId, crypto.randomUUID())
      const upload = await sb.storage.from(FOTOS).upload(pad, invoer.foto, { contentType: 'image/jpeg', upsert: false })
      if (upload.error) throw new BronFout(`De foto opslaan is niet gelukt. ${upload.error.message}`)
      const res = await sb.from('controlepunten')
        .insert({ project_id: projectId, leverancier_id: invoer.leverancierId, notitie: invoer.notitie, foto: pad, ...invoer.plek }).select().single()
      if (res.error) await sb.storage.from(FOTOS).remove([pad])
      return uitkomst(res, 'het aandachtspunt opslaan') as Controlepunt
    },
    async bewaarControlepunt(id, wijziging) {
      return uitkomst(await sb.from('controlepunten').update(wijziging).eq('id', id).select().single(), 'opslaan') as Controlepunt
    },
    async verwijderControlepunt(punt) {
      const res = await sb.from('controlepunten').delete().eq('id', punt.id)
      if (res.error) uitkomst(res, 'het aandachtspunt weghalen')
      await sb.storage.from(FOTOS).remove([punt.foto]) // lukt dit niet, dan blijft alleen een losse foto achter
    },

    async dossierfotos(projectId) {
      return uitkomst(await sb.from('dossierfotos').select('*').eq('project_id', projectId).order('aangemaakt_op', { ascending: false }), 'het fotodossier laden') as Dossierfoto[]
    },
    async dossierfotoUrls(paden) {
      if (!paden.length) return {}
      const res = await sb.storage.from(DOSSIER).createSignedUrls(paden, 60 * 60)
      if (res.error) throw new BronFout(`De foto's laden is niet gelukt. ${res.error.message}`)
      const urls: Record<string, string> = {}
      for (const f of res.data) if (f.path && f.signedUrl) urls[f.path] = f.signedUrl
      return urls
    },
    async voegDossierfotoToe(projectId, invoer) {
      const pad = fotoPad(projectId, crypto.randomUUID())
      const upload = await sb.storage.from(DOSSIER).upload(pad, invoer.foto, { contentType: 'image/jpeg', upsert: false })
      if (upload.error) throw new BronFout(`De foto opslaan is niet gelukt. ${upload.error.message}`)
      const res = await sb.from('dossierfotos').insert({ project_id: projectId, titel: invoer.titel, foto: pad }).select().single()
      if (res.error) await sb.storage.from(DOSSIER).remove([pad])
      return uitkomst(res, 'de foto opslaan') as Dossierfoto
    },
    async bewaarDossierfoto(id, titel) {
      return uitkomst(await sb.from('dossierfotos').update({ titel }).eq('id', id).select().single(), 'de titel opslaan') as Dossierfoto
    },
    async verwijderDossierfoto(foto) {
      const res = await sb.from('dossierfotos').delete().eq('id', foto.id)
      if (res.error) uitkomst(res, 'de foto weghalen')
      await sb.storage.from(DOSSIER).remove([foto.foto]) // lukt dit niet, dan blijft alleen een los bestand achter
    },

    async deellinks() {
      return uitkomst(await sb.from('deellinks').select('*').order('aangemaakt_op', { ascending: false }), 'de links laden') as Deellink[]
    },
    async maakDeellink(leverancierId) {
      // Token, code en einddatum vult de database in.
      const res = await sb.from('deellinks').insert({ leverancier_id: leverancierId }).select().single()
      if (res.error?.code === ZELF_GEMELD) throw new BronFout(res.error.message)
      return uitkomst(res, 'de link maken') as Deellink
    },
    async trekDeellinkIn(id) {
      return uitkomst(await sb.from('deellinks').update({ gesloten_reden: 'ingetrokken' }).eq('id', id).select().single(), 'de link intrekken') as Deellink
    },
    async externeInhoud(token, code) {
      return viaServer<ExternAntwoord>(`/api/punten/${encodeURIComponent(token)}`, { code })
    },
    async externeTekeningUrl(token, code, tekeningId) {
      return (await viaServer<{ url: string }>(`/api/punten/${encodeURIComponent(token)}/tekening/${encodeURIComponent(tekeningId)}`, { code })).url
    },
    async meldGereed(token, code, punt, gereed) {
      await viaServer(`/api/punten/${encodeURIComponent(token)}/gereed`, { code, punt, gereed })
    },
  }
}
