import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { metPlek, moment } from '../app/lib/inplannen'
import { MENSEN } from '../app/lib/fasen'

// Draait de migraties en de seed op PGlite (Postgres in WASM), met een
// minimale nabootsing van wat Supabase levert (auth.users, auth.jwt, rollen, storage).
const AUTH_STUB = `
  create schema auth;
  create table auth.users (id uuid primary key, email text, encrypted_password text, raw_user_meta_data jsonb not null default '{}');
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  create role authenticated;
  create role anon;
  create role service_role bypassrls;
  grant usage on schema auth to authenticated, service_role;
  create schema storage;
  create table storage.buckets (id text primary key, name text not null, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, owner uuid);
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant all on storage.objects to authenticated;
`
const map = new URL('../supabase/', import.meta.url)
const migraties = readdirSync(new URL('migrations/', map)).sort().map(f => readFileSync(new URL(`migrations/${f}`, map), 'utf8'))

// Ingelogd met een link per mail: amr zegt wanneer (in seconden), zoals in het token van Supabase.
const ingelogd = (dagenGeleden = 0) => [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) - dagenGeleden * 24 * 3600 }]
const MICHIEL = { sub: '00000000-0000-0000-0000-000000000001', email: 'michiel@bbdw.nl', app_metadata: { provider: 'email' }, user_metadata: { full_name: 'Michiel' }, amr: ingelogd() }
const BENNO = { sub: '00000000-0000-0000-0000-000000000002', email: 'benno@bbdw.nl', app_metadata: { provider: 'email' }, user_metadata: { full_name: 'Benno van Bergen' }, amr: ingelogd() }
const VREEMD = { sub: '00000000-0000-0000-0000-000000000003', email: 'iemand@gmail.com', app_metadata: { provider: 'email' }, user_metadata: {}, amr: ingelogd() }
const VERLOPEN = { ...MICHIEL, amr: ingelogd(31) }
const ZONDER_MOMENT = { ...MICHIEL, amr: undefined }
// Iemand die vooraf met een eigen wachtwoord een account op het adres van een collega aanmaakte.
const WACHTWOORD = { ...MICHIEL, amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] }

let db: PGlite
let projectId: string

/** Voert sql uit als ingelogde gebruiker (rol authenticated, met deze claims), of in een andere rol. */
async function als<T = Record<string, unknown>>(claims: object, query: string, params: unknown[] = [], rol = 'authenticated') {
  await db.exec(`set role ${rol}; select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`)
  try {
    return (await db.query<T>(query, params)).rows
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`)
  }
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(AUTH_STUB)
  for (const m of migraties) await db.exec(m)
  await db.exec(readFileSync(new URL('seed.sql', map), 'utf8'))
  await db.exec(`grant usage on schema public to authenticated, anon; grant all on all tables in schema public to authenticated, anon, service_role;
    grant usage on schema public to service_role;
    revoke update on public.profielen from authenticated; grant update (naam) on public.profielen to authenticated;`)
  await db.query(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [MICHIEL.sub, MICHIEL.email, BENNO.sub, BENNO.email])
  // De naam die ze bij hun eerste inlog opgaven; Benno is MT.
  await db.query(`update public.profielen set naam = 'Michiel' where id = $1`, [MICHIEL.sub])
  await db.query(`update public.profielen set naam = 'Benno van Bergen', rol = 'mt' where id = $1`, [BENNO.sub])
  projectId = (await db.query<{ id: string }>(`select id from public.projecten where nummer = 'P20038'`)).rows[0]!.id
}, 60_000)

describe('seed', () => {
  it('zet de 27 lopende projecten erin, en opnieuw draaien verandert niets', async () => {
    await db.exec(readFileSync(new URL('seed.sql', map), 'utf8'))
    const [{ n }] = (await db.query<{ n: number }>(`select count(*)::int as n from public.projecten`)).rows as [{ n: number }]
    expect(n).toBe(27)
  })
})

describe('rechten', () => {
  it('laat alleen adressen van het BBDW-domein binnen, alleen via een link, en een inlog vervalt na 30 dagen zonder gebruik', async () => {
    expect(await als(MICHIEL, `select id from public.projecten`)).toHaveLength(27)
    expect(await als({ ...MICHIEL, amr: ingelogd(29.9) }, `select id from public.projecten`)).toHaveLength(27)
    expect(await als(VREEMD, `select id from public.projecten`)).toHaveLength(0)
    expect(await als(VERLOPEN, `select id from public.projecten`)).toHaveLength(0)
    expect(await als(ZONDER_MOMENT, `select id from public.projecten`)).toHaveLength(0)
    expect(await als(WACHTWOORD, `select id from public.projecten`)).toHaveLength(0)
    expect(await als({ ...MICHIEL, amr: [{ method: 'magiclink', timestamp: Math.floor(Date.now() / 1000) }] }, `select id from public.projecten`)).toHaveLength(27)
  })
  it('maakt geen account voor een adres buiten het BBDW-domein, en zegt daarbij niet welk domein wel mag', async () => {
    for (const poging of [
      db.query(`insert into auth.users (id, email) values (gen_random_uuid(), 'iemand@gmail.com')`),
      db.query(`update auth.users set email = 'michiel@gmail.com' where id = $1`, [MICHIEL.sub]),
    ]) {
      const fout = await poging.then(() => null, (e: Error) => e)
      expect(fout?.message).toMatch(/onbekend e-mailadres/)
      expect(fout?.message).not.toMatch(/bbdw/i)
    }
  })
  it('laat wie niet is ingelogd geen hulpfuncties aanroepen (zoals het domein), en die ziet ook niets', async () => {
    const ANON = { role: 'anon' }
    for (const f of ['toegestane_domeinen', 'inlogduur', 'is_medewerker', 'is_mt', 'wie', 'is_server', 'sessie_uit_token', 'copilot_stilte', 'copilot_hoogstens']) {
      await expect(als(ANON, `select public.${f}()`, [], 'anon'), f).rejects.toThrow(/permission denied/)
    }
    expect(await als(ANON, `select id from public.projecten`, [], 'anon')).toHaveLength(0)
    // Ingelogd blijven ze werken: RLS en de triggers gebruiken ze.
    expect(await als(MICHIEL, `select public.is_medewerker() as mag, public.is_mt() as mt, public.wie() as wie`)).toEqual([{ mag: true, mt: false, wie: 'Michiel' }])
    expect(await als(BENNO, `select public.toegestane_domeinen() as d`)).toEqual([{ d: ['bbdw.nl'] }])
  })
  it('zet de naam uit het profiel in het logboek, ook zonder naam in het token', async () => {
    const LINK = { sub: '00000000-0000-0000-0000-000000000005', email: 'jan.de.vries@bbdw.nl', app_metadata: { provider: 'email' }, user_metadata: {}, amr: ingelogd() }
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [LINK.sub, LINK.email])
    expect(await als(LINK, `select public.wie() as wie`)).toEqual([{ wie: 'jan.de.vries@bbdw.nl' }])
    await als(LINK, `update public.profielen set naam = 'Jan de Vries' where id = $1`, [LINK.sub])
    expect(await als(LINK, `select public.wie() as wie`)).toEqual([{ wie: 'Jan de Vries' }])
  })
  it('toont de financiën alleen aan het MT', async () => {
    await db.query(`insert into public.financien (project_id, opdracht_uren) values ($1, 78500)`, [projectId])
    expect(await als(MICHIEL, `select * from public.financien`)).toHaveLength(0)
    expect(await als(BENNO, `select * from public.financien`)).toHaveLength(1)
  })
  it('laat niemand zichzelf MT maken', async () => {
    await expect(als(MICHIEL, `update public.profielen set rol = 'mt' where id = '${MICHIEL.sub}'`)).rejects.toThrow()
  })
  it('laat niemand zelf in het logboek schrijven', async () => {
    await expect(als(MICHIEL, `insert into public.logboek (project_id, door, tabel, veld) values ('${projectId}', 'nep', 'taken', 'status')`)).rejects.toThrow()
  })
})

describe('aftekenen en logboek', () => {
  it('vult wie en wanneer in bij definitief en klantakkoord, en logt de wijziging', async () => {
    const [taak] = await als<{ id: string, afgetekend_door: string | null }>(MICHIEL,
      `insert into public.taken (project_id, lijst, sleutel, fase, status) values ($1, 'ontwikkeling', 'do_casco', 'ontwikkeling', 'loopt') returning id, afgetekend_door`, [projectId])
    expect(taak!.afgetekend_door).toBeNull()

    const [na] = await als<{ afgetekend_door: string, klantakkoord_door: string }>(BENNO,
      `update public.taken set status = 'definitief', klantakkoord = true, document_naam = 'P20038 – DO Casco – rev D.pdf' where id = $1 returning afgetekend_door, klantakkoord_door`, [taak!.id])
    expect(na).toMatchObject({ afgetekend_door: 'Benno van Bergen', klantakkoord_door: 'Benno van Bergen' })

    // nog een wijziging laat de aftekening staan, ook als de browser iets anders meestuurt
    const [later] = await als<{ afgetekend_door: string }>(MICHIEL,
      `update public.taken set eigenaar = 'Architect', afgetekend_door = 'Vervalst' where id = $1 returning afgetekend_door`, [taak!.id])
    expect(later!.afgetekend_door).toBe('Benno van Bergen')

    const log = await als<{ door: string, veld: string, oud: string | null, nieuw: string | null }>(MICHIEL,
      `select door, veld, oud, nieuw from public.logboek where taak_id = $1 order by id`, [taak!.id])
    expect(log.map(r => `${r.door}: ${r.veld} ${r.oud ?? '-'} -> ${r.nieuw ?? '-'}`)).toEqual([
      'Michiel: status - -> loopt',
      'Benno van Bergen: status loopt -> definitief',
      'Benno van Bergen: klantakkoord false -> true',
      'Benno van Bergen: document_naam - -> P20038 – DO Casco – rev D.pdf',
      'Michiel: eigenaar - -> Architect',
    ])
  })

  it('vult bij een opmerking project, wie en wanneer in, logt hem en laat hem daarna staan', async () => {
    const [taak] = await als<{ id: string }>(MICHIEL,
      `insert into public.taken (project_id, lijst, sleutel, fase) values ($1, 'ontwikkeling', 'demarcatie', 'ontwikkeling') returning id`, [projectId])
    const [o] = await als<{ id: string, project_id: string, door: string, op: string }>(MICHIEL,
      `insert into public.opmerkingen (taak_id, project_id, tekst, door, op) values ($1, gen_random_uuid(), 'Rev D is leidend', 'Vervalst', '2020-01-01') returning id, project_id, door, op`, [taak!.id])
    expect(o).toMatchObject({ project_id: projectId, door: 'Michiel' })
    expect(new Date(o!.op).getFullYear()).toBeGreaterThan(2020)

    const log = await als<{ door: string, veld: string, nieuw: string }>(MICHIEL, `select door, veld, nieuw from public.logboek where taak_id = $1`, [taak!.id])
    expect(log).toEqual([{ door: 'Michiel', veld: 'opmerking', nieuw: 'Rev D is leidend' }])

    expect(await als(MICHIEL, `update public.opmerkingen set tekst = 'Anders' where id = $1 returning id`, [o!.id])).toHaveLength(0)
    expect(await als(MICHIEL, `delete from public.opmerkingen where id = $1 returning id`, [o!.id])).toHaveLength(0)
    expect(await als(VREEMD, `select id from public.opmerkingen`)).toHaveLength(0)
    await expect(als(MICHIEL, `insert into public.opmerkingen (taak_id, tekst) values ($1, '   ')`, [taak!.id])).rejects.toThrow()
  })

  it('vult bij een actie wie en wanneer in, en wie hem gereed meldde', async () => {
    const [a] = await als<{ id: string, aangemaakt_door: string, gereed_door: string | null }>(MICHIEL,
      `insert into public.acties (project_id, tekst, actiehouder, aangemaakt_door, gereed_door) values ($1, 'Kozijnmaten controleren', 'Carlo', 'Vervalst', 'Vervalst') returning id, aangemaakt_door, gereed_door`, [projectId])
    expect(a).toMatchObject({ aangemaakt_door: 'Michiel', gereed_door: null })
    const [gereed] = await als<{ gereed_door: string, aangemaakt_door: string }>(BENNO, `update public.acties set gereed = true, aangemaakt_door = 'Ander' where id = $1 returning gereed_door, aangemaakt_door`, [a!.id])
    expect(gereed).toEqual({ gereed_door: 'Benno van Bergen', aangemaakt_door: 'Michiel' })
    const [open] = await als<{ gereed_door: string | null }>(MICHIEL, `update public.acties set gereed = false where id = $1 returning gereed_door`, [a!.id])
    expect(open!.gereed_door).toBeNull()
    expect(await als(VREEMD, `select id from public.acties`)).toHaveLength(0)
  })

  it('houdt per discipline een leverancier van het project bij, en laat de discipline leeg als hij van het project gaat', async () => {
    const [l] = await als<{ id: string }>(MICHIEL, `insert into public.leveranciers (naam) values ('Liften Zuid') returning id`)
    // Niet op het project: mag niet.
    await expect(als(MICHIEL, `insert into public.project_disciplines (project_id, discipline, leverancier_id) values ($1, 'lift', $2)`, [projectId, l!.id])).rejects.toThrow()
    await als(MICHIEL, `insert into public.project_leveranciers (project_id, leverancier_id) values ($1, $2)`, [projectId, l!.id])
    await als(MICHIEL, `insert into public.project_disciplines (project_id, discipline, leverancier_id, contact) values ($1, 'lift', $2, 'Kees · 06 1234 5678')`, [projectId, l!.id])
    await expect(als(MICHIEL, `insert into public.project_disciplines (project_id, discipline) values ($1, 'Liften!')`, [projectId])).rejects.toThrow()
    await als(MICHIEL, `delete from public.project_leveranciers where project_id = $1 and leverancier_id = $2`, [projectId, l!.id])
    const [d] = await als<{ leverancier_id: string | null, contact: string }>(MICHIEL, `select leverancier_id, contact from public.project_disciplines where project_id = $1 and discipline = 'lift'`, [projectId])
    expect(d).toEqual({ leverancier_id: null, contact: 'Kees · 06 1234 5678' })
  })

  it('verbergt een discipline die niet nodig is, alleen zonder leverancier', async () => {
    const [nieuw] = await als<{ verborgen: boolean }>(MICHIEL, `insert into public.project_disciplines (project_id, discipline) values ($1, 'zon') returning verborgen`, [projectId])
    expect(nieuw!.verborgen).toBe(false)
    const [weg] = await als<{ verborgen: boolean }>(MICHIEL, `update public.project_disciplines set verborgen = true where project_id = $1 and discipline = 'zon' returning verborgen`, [projectId])
    expect(weg!.verborgen).toBe(true)
    const [l] = await als<{ id: string }>(MICHIEL, `insert into public.leveranciers (naam) values ('Zon Oost') returning id`)
    await als(MICHIEL, `insert into public.project_leveranciers (project_id, leverancier_id) values ($1, $2)`, [projectId, l!.id])
    await expect(als(MICHIEL, `update public.project_disciplines set leverancier_id = $2 where project_id = $1 and discipline = 'zon'`, [projectId, l!.id])).rejects.toThrow()
  })

  it('bewaart e-mailadressen van actiehouders, alleen geldige', async () => {
    await als(MICHIEL, `insert into public.adressen (naam, email) values ('Carlo', 'carlo@bbdw.nl')`)
    await expect(als(MICHIEL, `insert into public.adressen (naam, email) values ('Hugo', 'geen-adres')`)).rejects.toThrow()
    expect(await als(VREEMD, `select naam from public.adressen`)).toHaveLength(0)
  })

  it('logt wachtkamer, subfase en buddy op het project', async () => {
    const [p] = await als<{ id: string }>(MICHIEL, `insert into public.projecten (slug, naam) values ('wachtend', 'Wachtend') returning id`)
    await als(MICHIEL, `update public.projecten set wachtkamer = true, buddy = 'Ad' where id = $1`, [p!.id])
    await expect(als(MICHIEL, `update public.projecten set subfase = 'X O' where id = $1`, [p!.id])).rejects.toThrow()
    const log = await als<{ veld: string, nieuw: string }>(MICHIEL, `select veld, nieuw from public.logboek where project_id = $1 order by id`, [p!.id])
    expect(log).toEqual([{ veld: 'wachtkamer', nieuw: 'true' }, { veld: 'buddy', nieuw: 'Ad' }])
  })

  it('logt afgehandeld op het project', async () => {
    const [p] = await als<{ id: string, afgehandeld: boolean }>(MICHIEL, `insert into public.projecten (slug, naam, fase) values ('klaar', 'Klaar', 'nazorg') returning id, afgehandeld`)
    expect(p!.afgehandeld).toBe(false)
    await als(MICHIEL, `update public.projecten set afgehandeld = true where id = $1`, [p!.id])
    const log = await als<{ veld: string, nieuw: string }>(MICHIEL, `select veld, nieuw from public.logboek where project_id = $1 order by id`, [p!.id])
    expect(log).toEqual([{ veld: 'afgehandeld', nieuw: 'true' }])
  })

  it('bewaart feedback van een medewerker, met wie en wanneer; alleen het MT leest hem', async () => {
    await als(MICHIEL, `insert into public.feedback (tekst, pad, plek_x, plek_y, element, door) values ('Knop staat scheef', '/projecten/vlijtseweg', 120, 840, 'button.knop "Opslaan"', 'Vervalst')`)
    await expect(als(MICHIEL, `insert into public.feedback (tekst, pad, plek_x) values ('Alleen x', '/', 10)`)).rejects.toThrow()
    await expect(als(MICHIEL, `insert into public.feedback (tekst, pad) values ('   ', '/')`)).rejects.toThrow()
    await expect(als(VREEMD, `insert into public.feedback (tekst, pad) values ('Van buiten', '/')`)).rejects.toThrow()
    expect(await als(MICHIEL, `select id from public.feedback`)).toHaveLength(0)
    const rijen = await als<{ door: string, plek_y: number, afgehandeld: boolean }>(BENNO, `select door, plek_y, afgehandeld from public.feedback`)
    expect(rijen).toEqual([{ door: 'Michiel', plek_y: 840, afgehandeld: false }])
  })

  it('bewaart instellingen: iedereen leest, alleen het MT schrijft, met wie en wanneer', async () => {
    await expect(als(MICHIEL, `insert into public.instellingen (sleutel, waarde) values ('mensen', '{}')`)).rejects.toThrow()
    const [r] = await als<{ gewijzigd_door: string }>(BENNO, `insert into public.instellingen (sleutel, waarde, gewijzigd_door) values ('mensen', '{"eigenaren":["Anna"]}', 'Vervalst') returning gewijzigd_door`)
    expect(r!.gewijzigd_door).toBe('Benno van Bergen')
    await expect(als(BENNO, `insert into public.instellingen (sleutel, waarde) values ('iets', '{}')`)).rejects.toThrow()
    // De taken die uit het pakket gingen (beslissing 41): ook alleen het MT.
    await expect(als(MICHIEL, `insert into public.instellingen (sleutel, waarde) values ('vervallen', '{}')`)).rejects.toThrow()
    await als(BENNO, `insert into public.instellingen (sleutel, waarde) values ('vervallen', '{}')`)
    expect(await als(MICHIEL, `select sleutel from public.instellingen order by sleutel`)).toEqual([{ sleutel: 'mensen' }, { sleutel: 'vervallen' }])
    await als(BENNO, `delete from public.instellingen where sleutel = 'vervallen'`)
    expect(await als(MICHIEL, `select sleutel from public.instellingen`)).toEqual([{ sleutel: 'mensen' }])
    expect(await als(MICHIEL, `delete from public.instellingen returning sleutel`)).toHaveLength(0)
    expect(await als(VREEMD, `select sleutel from public.instellingen`)).toHaveLength(0)
  })

  it('laat nieuwe soorten, subfasen en disciplines toe, als korte code', async () => {
    const [p] = await als<{ id: string }>(MICHIEL, `insert into public.projecten (slug, naam, soort, subfase) values ('nieuwe-soort', 'Nieuwe soort', '{tk,huur_2}', 'do') returning id`)
    await expect(als(MICHIEL, `update public.projecten set soort = '{"Met spatie"}' where id = $1`, [p!.id])).rejects.toThrow()
    await als(MICHIEL, `insert into public.project_disciplines (project_id, discipline, contact) values ($1, 'dak', 'Kees')`, [p!.id])
    await expect(als(MICHIEL, `insert into public.project_disciplines (project_id, discipline) values ($1, 'Dak!')`, [p!.id])).rejects.toThrow()
  })

  it('logt een uitzondering die erbij komt en weer weggaat', async () => {
    const [u] = await als<{ id: string, aangemaakt_door: string }>(MICHIEL,
      `insert into public.uitzonderingen (titel, fase) values ('Extra bodemonderzoek (PFAS)', 'ontwikkeling') returning id, aangemaakt_door`)
    expect(u!.aangemaakt_door).toBe('Michiel')
    await expect(als(MICHIEL, `insert into public.uitzonderingen (titel, fase) values ('extra bodemonderzoek (pfas) ', 'ontwikkeling')`)).rejects.toThrow()

    const [taak] = await als<{ id: string }>(MICHIEL,
      `insert into public.taken (project_id, uitzondering_id, fase, deadline) values ($1, $2, 'ontwikkeling', '2026-10-15') returning id`, [projectId, u!.id])
    await als(MICHIEL, `delete from public.taken where id = $1`, [taak!.id])
    const log = await als<{ veld: string }>(MICHIEL, `select veld from public.logboek where taak_id = $1 order by id`, [taak!.id])
    expect(log.map(r => r.veld)).toEqual(['toegevoegd', 'deadline', 'verwijderd'])
  })

  it('haalt een standaardtaak weg bij één project en zet hem terug, met wat er was ingevuld, en logt beide', async () => {
    const [t] = await als<{ id: string }>(MICHIEL,
      `insert into public.taken (project_id, lijst, sleutel, fase, status) values ($1, 'ontwikkeling', 'sloopplan', 'ontwikkeling', 'loopt') returning id`, [projectId])
    await als(MICHIEL, `insert into public.taken (project_id, lijst, sleutel, fase, weggehaald) values ($1, 'ontwikkeling', 'sloopplan', 'ontwikkeling', true), ($1, 'ontwikkeling', 'rioolplan', 'ontwikkeling', true)
      on conflict (project_id, lijst, sleutel) do update set weggehaald = excluded.weggehaald`, [projectId])
    const [weg] = await als<{ status: string, weggehaald: boolean }>(MICHIEL, `select status, weggehaald from public.taken where id = $1`, [t!.id])
    expect(weg).toEqual({ status: 'loopt', weggehaald: true })
    await als(MICHIEL, `update public.taken set weggehaald = false where id = $1`, [t!.id])
    const log = await als<{ veld: string, nieuw: string }>(MICHIEL, `select veld, nieuw from public.logboek where taak_id = $1 and veld = 'weggehaald' order by id`, [t!.id])
    expect(log).toEqual([{ veld: 'weggehaald', nieuw: 'true' }, { veld: 'weggehaald', nieuw: 'false' }])
    const riool = await als<{ veld: string }>(MICHIEL, `select l.veld from public.logboek l join public.taken t on t.id = l.taak_id where t.project_id = $1 and t.sleutel = 'rioolplan'`, [projectId])
    expect(riool.map(r => r.veld)).toEqual(['weggehaald'])
  })

  it('haalt een uitzondering niet weg met de vlag, maar echt', async () => {
    const [u] = await als<{ id: string }>(MICHIEL, `insert into public.uitzonderingen (titel, fase) values ('Asbestinventarisatie extra', 'ontwikkeling') returning id`)
    await expect(als(MICHIEL, `insert into public.taken (project_id, uitzondering_id, fase, weggehaald) values ($1, $2, 'ontwikkeling', true)`, [projectId, u!.id])).rejects.toThrow()
  })

  it('weigert een standaardtaak zonder lijst of met een fase die niet bij de lijst past', async () => {
    await expect(als(MICHIEL, `insert into public.taken (project_id, sleutel, fase) values ($1, 'demarcatie', 'ontwikkeling')`, [projectId])).rejects.toThrow()
    await expect(als(MICHIEL, `insert into public.taken (project_id, lijst, sleutel, fase) values ($1, 'ontwikkeling', 'demarcatie', 'uitvoering')`, [projectId])).rejects.toThrow()
  })

  it('laat alleen het MT de fase wisselen', async () => {
    await expect(als(MICHIEL, `update public.projecten set fase = 'uitvoering' where id = $1`, [projectId])).rejects.toThrow('Alleen het MT')
    // Dezelfde fase meesturen (zoals een formulier doet) is geen wissel.
    await als(MICHIEL, `update public.projecten set fase = fase where id = $1`, [projectId])
    const [nieuw] = await als<{ fase: string }>(MICHIEL, `insert into public.projecten (slug, naam, fase) values ('meteen-uitvoering', 'Meteen uitvoering', 'uitvoering') returning fase`)
    expect(nieuw!.fase).toBe('uitvoering')
  })

  it('logt een faseswitch op het project', async () => {
    await als(BENNO, `update public.projecten set fase = 'uitvoering', postcode = '7311 AB', plaats = 'Apeldoorn-Zuid' where id = $1`, [projectId])
    const log = await als<{ veld: string, nieuw: string }>(MICHIEL, `select veld, nieuw from public.logboek where tabel = 'projecten' and project_id = $1 order by id`, [projectId])
    expect(log).toEqual([{ veld: 'fase', nieuw: 'uitvoering' }, { veld: 'postcode', nieuw: '7311 AB' }, { veld: 'plaats', nieuw: 'Apeldoorn-Zuid' }])
  })

  it('kent één projectnummer, uniek', async () => {
    const kolommen = await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'projecten'`)
    expect(kolommen.rows.map(r => r.column_name)).not.toContain('afas_nummer')
    await expect(als(MICHIEL, `insert into public.projecten (slug, naam, nummer) values ('dubbel', 'Dubbel', 'P20038')`)).rejects.toThrow()
  })

  it('laat een medewerker een lead aanmaken en logt de slagingskans', async () => {
    const [lead] = await als<{ id: string, fase: string }>(MICHIEL,
      `insert into public.projecten (slug, naam, am, slagingskans) values ('zorgplein-noord', 'Zorgplein Noord', 'Jeroen', 50) returning id, fase`)
    expect(lead!.fase).toBe('lead')
    await als(MICHIEL, `update public.projecten set slagingskans = 75 where id = $1`, [lead!.id])
    await expect(als(MICHIEL, `update public.projecten set slagingskans = 60 where id = $1`, [lead!.id])).rejects.toThrow()
    const log = await als<{ veld: string, oud: string, nieuw: string }>(MICHIEL, `select veld, oud, nieuw from public.logboek where project_id = $1`, [lead!.id])
    expect(log).toEqual([{ veld: 'slagingskans', oud: '50', nieuw: '75' }])
  })
})

describe('controle', () => {
  let leverancier: string
  let punt: string
  const koppel = (pid: string, lid: string) => als(MICHIEL, `insert into public.project_leveranciers (project_id, leverancier_id) values ($1, $2)`, [pid, lid])

  it('kent een globale lijst zonder dubbele namen, en leveranciers voor één project', async () => {
    const [l] = await als<{ id: string }>(MICHIEL, `insert into public.leveranciers (naam, vak, globaal) values ('Klimaattechniek Oost', 'Installateur', true) returning id`)
    leverancier = l!.id
    await koppel(projectId, leverancier)
    await expect(koppel(projectId, leverancier)).rejects.toThrow()
    await expect(als(MICHIEL, `insert into public.leveranciers (naam, globaal) values (' klimaattechniek oost', true)`)).rejects.toThrow()
    // Alleen voor één project mag dezelfde naam wel.
    expect(await als(MICHIEL, `insert into public.leveranciers (naam) values ('Klimaattechniek Oost') returning id`)).toHaveLength(1)
    expect(await als(VREEMD, `select id from public.leveranciers`)).toHaveLength(0)
    expect(await als(VREEMD, `select project_id from public.project_leveranciers`)).toHaveLength(0)
  })

  it('vult wie het punt maakte en wie het oploste, en laat de foto en de maker vastliggen', async () => {
    const [p] = await als<{ id: string, aangemaakt_door: string }>(MICHIEL,
      `insert into public.controlepunten (project_id, leverancier_id, notitie, foto, aangemaakt_door) values ($1, $2, 'Kitnaad niet afgewerkt', $3, 'Vervalst') returning id, aangemaakt_door`,
      [projectId, leverancier, `${projectId}/a.jpg`])
    punt = p!.id
    expect(p!.aangemaakt_door).toBe('Michiel')

    const [op] = await als<{ opgelost_door: string, foto: string, aangemaakt_door: string }>(BENNO,
      `update public.controlepunten set opgelost = true, foto = 'elders/b.jpg', aangemaakt_door = 'Benno' where id = $1 returning opgelost_door, foto, aangemaakt_door`, [punt])
    expect(op).toEqual({ opgelost_door: 'Benno van Bergen', foto: `${projectId}/a.jpg`, aangemaakt_door: 'Michiel' })

    const [weer] = await als<{ opgelost_door: string | null, opgelost_op: string | null }>(MICHIEL,
      `update public.controlepunten set opgelost = false where id = $1 returning opgelost_door, opgelost_op`, [punt])
    expect(weer).toEqual({ opgelost_door: null, opgelost_op: null })
  })

  it('staat een punt zonder leverancier toe, en een leverancier kiezen achteraf, alleen een van het project', async () => {
    const [p] = await als<{ id: string, leverancier_id: string | null }>(MICHIEL,
      `insert into public.controlepunten (project_id, notitie, foto) values ($1, 'Plafondplaat gang beschadigd', $2) returning id, leverancier_id`,
      [projectId, `${projectId}/c.jpg`])
    expect(p!.leverancier_id).toBeNull()
    const [na] = await als<{ leverancier_id: string }>(MICHIEL, `update public.controlepunten set leverancier_id = $2 where id = $1 returning leverancier_id`, [p!.id, leverancier])
    expect(na!.leverancier_id).toBe(leverancier)
    const [los] = await als<{ id: string }>(MICHIEL, `insert into public.leveranciers (naam) values ('Liften Zuid') returning id`)
    await expect(als(MICHIEL, `update public.controlepunten set leverancier_id = $2 where id = $1`, [p!.id, los!.id])).rejects.toThrow()
    await als(MICHIEL, `delete from public.controlepunten where id = $1`, [p!.id])
  })

  it('weigert een punt zonder foto in de projectmap, zonder notitie, of met een leverancier van een ander project', async () => {
    const insert = `insert into public.controlepunten (project_id, leverancier_id, notitie, foto) values ($1, $2, $3, $4)`
    await expect(als(MICHIEL, insert, [projectId, leverancier, 'Notitie', 'ergens/a.jpg'])).rejects.toThrow()
    await expect(als(MICHIEL, insert, [projectId, leverancier, ' ', `${projectId}/a.jpg`])).rejects.toThrow()
    const [ander] = (await db.query<{ id: string }>(`select id from public.projecten where id <> $1 limit 1`, [projectId])).rows
    await expect(als(MICHIEL, insert, [ander!.id, leverancier, 'Notitie', `${ander!.id}/a.jpg`])).rejects.toThrow()
  })

  it('haalt een leverancier met aandachtspunten niet van het project, en een leverancier op een project niet weg', async () => {
    const ontkoppel = () => als(MICHIEL, `delete from public.project_leveranciers where project_id = $1 and leverancier_id = $2`, [projectId, leverancier])
    const verwijder = () => als(MICHIEL, `delete from public.leveranciers where id = $1`, [leverancier])
    await expect(ontkoppel()).rejects.toThrow()
    await als(MICHIEL, `delete from public.controlepunten where id = $1`, [punt])
    await expect(verwijder()).rejects.toThrow()
    await ontkoppel()
    // Op geen project meer: dan mag hij weg, ook uit de globale lijst.
    await verwijder()
    expect(await als(MICHIEL, `select id from public.leveranciers where id = $1`, [leverancier])).toHaveLength(0)
    expect(await als(VREEMD, `delete from public.leveranciers returning id`)).toHaveLength(0)
  })

  it('maakt een besloten bucket voor de foto\'s, alleen voor medewerkers', async () => {
    const [b] = (await db.query<{ public: boolean }>(`select public from storage.buckets where id = 'controle'`)).rows
    expect(b!.public).toBe(false)
    await als(MICHIEL, `insert into storage.objects (bucket_id, name) values ('controle', $1)`, [`${projectId}/a.jpg`])
    expect(await als(MICHIEL, `select name from storage.objects where bucket_id = 'controle'`)).toHaveLength(1)
    expect(await als(VREEMD, `select name from storage.objects where bucket_id = 'controle'`)).toHaveLength(0)
    await expect(als(VREEMD, `insert into storage.objects (bucket_id, name) values ('controle', 'x/b.jpg')`)).rejects.toThrow()
  })
})

describe('tekeningen', () => {
  it('bewaart een tekening per project, met wie hem toevoegde', async () => {
    const [t] = await als<{ id: string, aangemaakt_door: string }>(MICHIEL,
      `insert into public.tekeningen (project_id, naam, pad) values ($1, 'Plattegrond begane grond', $2) returning id, aangemaakt_door`, [projectId, `${projectId}/bg.pdf`])
    expect(t!.aangemaakt_door).toBe('Michiel')
    await expect(als(MICHIEL, `insert into public.tekeningen (project_id, naam, pad) values ($1, 'Elders', 'ander/pad.pdf')`, [projectId])).rejects.toThrow()
    expect(await als(VREEMD, `select id from public.tekeningen`)).toHaveLength(0)
  })

  it('legt een plek vast op een tekening van het eigen project, compleet of helemaal niet', async () => {
    const [t] = await als<{ id: string }>(MICHIEL, `select id from public.tekeningen where project_id = $1`, [projectId])
    const insert = `insert into public.controlepunten (project_id, notitie, foto, tekening_id, tekening_blad, tekening_x, tekening_y) values ($1, 'Kitnaad', $2, $3, $4, $5, $6) returning id`
    const [p] = await als<{ id: string }>(MICHIEL, insert, [projectId, `${projectId}/k.jpg`, t!.id, 1, 0.42, 0.61])
    await expect(als(MICHIEL, insert, [projectId, `${projectId}/k.jpg`, t!.id, 1, 1.2, 0.5])).rejects.toThrow()
    await expect(als(MICHIEL, insert, [projectId, `${projectId}/k.jpg`, t!.id, null, 0.4, 0.5])).rejects.toThrow()
    const [ander] = (await db.query<{ id: string }>(`select id from public.projecten where id <> $1 limit 1`, [projectId])).rows
    await expect(als(MICHIEL, insert, [ander!.id, `${ander!.id}/k.jpg`, t!.id, 1, 0.4, 0.5])).rejects.toThrow()
    // Plek verplaatsen en weghalen kan; de tekening zelf kan niet weg zolang er een punt op staat.
    await als(MICHIEL, `update public.controlepunten set tekening_x = 0.5, tekening_y = 0.5 where id = $1`, [p!.id])
    await expect(als(MICHIEL, `delete from public.tekeningen where id = $1`, [t!.id])).rejects.toThrow()
    await als(MICHIEL, `update public.controlepunten set tekening_id = null, tekening_blad = null, tekening_x = null, tekening_y = null where id = $1`, [p!.id])
    await als(MICHIEL, `delete from public.tekeningen where id = $1`, [t!.id])
    expect(await als(MICHIEL, `select id from public.tekeningen where id = $1`, [t!.id])).toHaveLength(0)
  })

  it('maakt een besloten bucket alleen voor pdf\'s', async () => {
    const [b] = (await db.query<{ public: boolean, allowed_mime_types: string[] }>(`select public, allowed_mime_types from storage.buckets where id = 'tekeningen'`)).rows
    expect(b).toEqual({ public: false, allowed_mime_types: ['application/pdf'] })
    await als(MICHIEL, `insert into storage.objects (bucket_id, name) values ('tekeningen', $1)`, [`${projectId}/bg.pdf`])
    expect(await als(VREEMD, `select name from storage.objects where bucket_id = 'tekeningen'`)).toHaveLength(0)
  })
})

describe('fotodossier', () => {
  it('vult wie de foto maakte, maakt een lege titel null en laat foto, project en maker vastliggen', async () => {
    const [f] = await als<{ id: string, titel: string | null, aangemaakt_door: string }>(MICHIEL,
      `insert into public.dossierfotos (project_id, titel, foto, aangemaakt_door) values ($1, '  ', $2, 'Vervalst') returning id, titel, aangemaakt_door`,
      [projectId, `${projectId}/d.jpg`])
    expect(f).toMatchObject({ titel: null, aangemaakt_door: 'Michiel' })
    const [na] = await als<{ titel: string, foto: string, aangemaakt_door: string }>(BENNO,
      `update public.dossierfotos set titel = ' Leidingwerk vloer 2 ', foto = 'elders/x.jpg', aangemaakt_door = 'Benno' where id = $1 returning titel, foto, aangemaakt_door`, [f!.id])
    expect(na).toEqual({ titel: 'Leidingwerk vloer 2', foto: `${projectId}/d.jpg`, aangemaakt_door: 'Michiel' })
    expect(await als(VREEMD, `select id from public.dossierfotos`)).toHaveLength(0)
    expect(await als(VREEMD, `delete from public.dossierfotos returning id`)).toHaveLength(0)
    await als(MICHIEL, `delete from public.dossierfotos where id = $1`, [f!.id])
  })

  it('weigert een foto buiten de map van het project', async () => {
    await expect(als(MICHIEL, `insert into public.dossierfotos (project_id, foto) values ($1, 'ergens/a.jpg')`, [projectId])).rejects.toThrow()
  })

  it('maakt een besloten bucket voor de foto\'s, alleen voor medewerkers', async () => {
    const [b] = (await db.query<{ public: boolean }>(`select public from storage.buckets where id = 'fotodossier'`)).rows
    expect(b!.public).toBe(false)
    await als(MICHIEL, `insert into storage.objects (bucket_id, name) values ('fotodossier', $1)`, [`${projectId}/d.jpg`])
    expect(await als(MICHIEL, `select name from storage.objects where bucket_id = 'fotodossier'`)).toHaveLength(1)
    expect(await als(VREEMD, `select name from storage.objects where bucket_id = 'fotodossier'`)).toHaveLength(0)
    await expect(als(VREEMD, `insert into storage.objects (bucket_id, name) values ('fotodossier', 'x/b.jpg')`)).rejects.toThrow()
  })
})

describe('planning', () => {
  beforeAll(async () => {
    // Michiel staat in de standaardlijst PM van de app; hier is hij gewoon medewerker (projectmanagers: beslissing 59).
    await db.query(`insert into public.instellingen (sleutel, waarde) values ('mensen', '{"rollen": {"pm": ["Dimitry"]}}')
      on conflict (sleutel) do update set waarde = public.instellingen.waarde || excluded.waarde`)
  })

  it('laat het MT plannen en iedere medewerker kijken, en vult wie en de laatste werkdag in', async () => {
    const [b] = await als<{ id: string, tot: string, persoon: string, notitie: string | null, gewijzigd_door: string }>(BENNO,
      `insert into public.planning (persoon, project_id, van, van_uur, uren, notitie, gewijzigd_door) values (' Tess ', $1, '2026-12-11', 4, 8, '  ', 'Vervalst')
       returning id, tot::text, persoon, notitie, gewijzigd_door`, [projectId])
    expect(b).toMatchObject({ tot: '2026-12-14', persoon: 'Tess', notitie: null, gewijzigd_door: 'Benno van Bergen' })
    expect(await als(BENNO, `update public.planning set van = '2026-12-09', van_uur = 0, uren = 40 where id = $1 returning tot::text`, [b!.id])).toEqual([{ tot: '2026-12-15' }])
    expect(await als(MICHIEL, `select id from public.planning`)).toHaveLength(1)
    await expect(als(MICHIEL, `insert into public.planning (persoon, van, uren) values ('Tess', '2026-12-07', 4)`)).rejects.toThrow()
    expect(await als(MICHIEL, `update public.planning set uren = 1 returning id`)).toHaveLength(0)
    expect(await als(MICHIEL, `delete from public.planning returning id`)).toHaveLength(0)
    expect(await als(VREEMD, `select id from public.planning`)).toHaveLength(0)
    await als(BENNO, `delete from public.planning where id = $1`, [b!.id])
  })

  it('rekent de laatste werkdag net zo uit als de app', async () => {
    for (const [dag, uur, uren] of [[7, 0, 1], [7, 7, 2], [9, 4, 13], [11, 0, 8], [11, 4, 5], [10, 3, 70], [8, 0, 200]] as const) {
      const b = metPlek({ id: 'x', persoon: 'Tess', project_id: null, notitie: null }, moment(new Date(2026, 11, dag), uur), uren)
      const [r] = await als<{ tot: string }>(BENNO, `insert into public.planning (persoon, van, van_uur, uren) values ('Tess', $1, $2, $3) returning tot::text`, [b.van, b.van_uur, b.uren])
      expect([b.van, uur, uren, r!.tot]).toEqual([b.van, uur, uren, b.tot])
    }
    await als(BENNO, `delete from public.planning`)
  })

  it('wijzigt in één keer via planning_wijzigen: nieuw, gewijzigd en weg samen, of niets', async () => {
    const A = '00000000-0000-4000-8000-00000000000a'
    const B = '00000000-0000-4000-8000-00000000000b'
    const rij = (id: string, van: string, uren: number, notitie: string | null = null) => ({ id, persoon: 'Tess', project_id: projectId, van, van_uur: 0, uren, notitie })
    const wijzig = (wie: object, bewaar: object[], weg: string[]) => als(wie, `select public.planning_wijzigen($1::jsonb, $2::uuid[])`, [JSON.stringify(bewaar), weg])
    const stand = () => als<{ id: string, van: string, uren: number, tot: string, notitie: string | null }>(BENNO, `select id, van::text, uren, tot::text, notitie from public.planning order by van`)

    await wijzig(BENNO, [rij(A, '2026-12-07', 8), rij(B, '2026-12-08', 4)], [])
    expect(await stand()).toMatchObject([{ id: A, uren: 8, tot: '2026-12-07' }, { id: B, uren: 4 }])
    // Bijwerken (op hetzelfde id) en weghalen in één aanroep.
    await wijzig(BENNO, [rij(A, '2026-12-11', 16, 'VO')], [B])
    expect(await stand()).toEqual([{ id: A, van: '2026-12-11', uren: 16, tot: '2026-12-14', notitie: 'VO' }])
    // Een fout in één rij (weekend): het weghalen gebeurt dan ook niet.
    await expect(wijzig(BENNO, [rij(B, '2026-12-12', 4)], [A])).rejects.toThrow()
    expect((await stand()).map(b => b.id)).toEqual([A])
    // Wie niet in het MT zit, krijgt een fout (en er verandert niets).
    await expect(wijzig(MICHIEL, [], [A])).rejects.toThrow(/alleen het MT/i)
    await expect(als({ role: 'anon' }, `select public.planning_wijzigen('[]'::jsonb, '{}'::uuid[])`, [], 'anon')).rejects.toThrow()
    expect((await stand()).map(b => b.id)).toEqual([A])
    await als(BENNO, `delete from public.planning`)
  })

  it('weigert een begin in het weekend, een blok zonder uren en een uur buiten de dag', async () => {
    await expect(als(BENNO, `insert into public.planning (persoon, van, uren) values ('Tess', '2026-12-12', 4)`)).rejects.toThrow()
    await expect(als(BENNO, `insert into public.planning (persoon, van, uren) values ('Tess', '2026-12-07', 0)`)).rejects.toThrow()
    await expect(als(BENNO, `insert into public.planning (persoon, van, van_uur, uren) values ('Tess', '2026-12-07', 8, 4)`)).rejects.toThrow()
  })
})

describe('planning: zelf plannen (beslissing 57)', () => {
  const EIGEN = '00000000-0000-4000-8000-0000000000e1'
  const MT_BLOK = '00000000-0000-4000-8000-0000000000e2'
  const rij = (id: string, persoon: string, van: string, uren: number, project: string | null = projectId) => ({ id, persoon, project_id: project, van, van_uur: 0, uren, notitie: null })
  const wijzig = (wie: object, bewaar: object[], weg: string[] = []) => als(wie, `select public.planning_wijzigen($1::jsonb, $2::uuid[])`, [JSON.stringify(bewaar), weg])
  const blok = (id: string) => als<{ van: string, uren: number, van_mt: boolean }>(BENNO, `select van::text, uren, van_mt from public.planning where id = $1`, [id]).then(r => r[0])

  beforeAll(async () => {
    // Wie op Planning staat, zet het MT onder Instellingen → Mensen → Planning; van wie de naam is, onder Accounts.
    await db.query(`insert into public.instellingen (sleutel, waarde) values ('mensen', '{"planning": ["Michiel", "Tess"]}')
      on conflict (sleutel) do update set waarde = public.instellingen.waarde || excluded.waarde`)
    await db.query(`insert into public.naamkoppelingen (naam, profiel_id) values ('Michiel', $1)`, [MICHIEL.sub])
  })

  it('rekent momenten net zo als de app', async () => {
    for (const [d, uur] of [[new Date(2026, 11, 7), 0], [new Date(2026, 11, 11), 5], [new Date(2024, 0, 1), 3], [new Date(2027, 2, 31), 7]] as const) {
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const [r] = await als<{ m: number }>(BENNO, `select public.planning_moment($1::date, $2) as m`, [iso, uur])
      expect(r!.m).toBe(moment(d, uur))
    }
  })

  it('laat een medewerker bij zichzelf een project in een open plek zetten, en houdt wat het MT plande van het MT', async () => {
    await wijzig(BENNO, [rij(MT_BLOK, 'Michiel', '2026-12-07', 8)])
    expect(await blok(MT_BLOK)).toMatchObject({ van_mt: true })
    // Een open plek: dinsdag. Het blok is van Michiel zelf.
    await wijzig(MICHIEL, [rij(EIGEN, 'Michiel', '2026-12-08', 8)])
    expect(await blok(EIGEN)).toMatchObject({ van: '2026-12-08', van_mt: false })
    // Over het blok van het MT heen kan niet, ook niet met een eigen blok dat verschuift.
    await expect(wijzig(MICHIEL, [rij('00000000-0000-4000-8000-0000000000e3', 'Michiel', '2026-12-07', 4)])).rejects.toThrow(/open plek/)
    await expect(wijzig(MICHIEL, [rij(EIGEN, 'Michiel', '2026-12-07', 8)])).rejects.toThrow(/open plek/)
    // Bij een ander, of afwezig (dat zet het MT): niet.
    await expect(wijzig(MICHIEL, [rij('00000000-0000-4000-8000-0000000000e4', 'Tess', '2026-12-09', 4)])).rejects.toThrow()
    await expect(wijzig(MICHIEL, [rij('00000000-0000-4000-8000-0000000000e5', 'Michiel', '2026-12-09', 4, null)])).rejects.toThrow()
    // Het blok van het MT wijzigen of weghalen: niet; het eigen blok verplaatsen: wel.
    await expect(wijzig(MICHIEL, [rij(MT_BLOK, 'Michiel', '2026-12-10', 8)])).rejects.toThrow()
    await expect(wijzig(MICHIEL, [], [MT_BLOK])).rejects.toThrow(/alleen het MT/i)
    expect(await als(MICHIEL, `update public.planning set uren = 2 where id = $1 returning id`, [MT_BLOK])).toHaveLength(0)
    await wijzig(MICHIEL, [rij(EIGEN, 'Michiel', '2026-12-10', 4)])
    expect(await blok(EIGEN)).toMatchObject({ van: '2026-12-10', uren: 4, van_mt: false })
    expect(await blok(MT_BLOK)).toMatchObject({ van: '2026-12-07', uren: 8 })
  })

  it('maakt een eigen blok van het MT zodra het MT het wijzigt, en laat het eigen blok weghalen', async () => {
    await wijzig(BENNO, [rij(EIGEN, 'Michiel', '2026-12-11', 4)])
    expect(await blok(EIGEN)).toMatchObject({ van_mt: true })
    await expect(wijzig(MICHIEL, [], [EIGEN])).rejects.toThrow(/alleen het MT/i)
    const ANDER = '00000000-0000-4000-8000-0000000000e6'
    await wijzig(MICHIEL, [rij(ANDER, 'Michiel', '2026-12-14', 8)])
    await wijzig(MICHIEL, [], [ANDER])
    expect(await blok(ANDER)).toBeUndefined()
    await als(BENNO, `delete from public.planning`)
  })

  it('plant alleen onder de naam uit de lijst die het MT aan je account koppelde, wat je naam ook is', async () => {
    const X = '00000000-0000-4000-8000-0000000000e9'
    const Y = '00000000-0000-4000-8000-0000000000ea'
    await wijzig(BENNO, [rij(MT_BLOK, 'Michiel', '2026-12-14', 8)])
    // Een andere schrijfwijze is een andere rij: daar kon het MT-blok niet botsen. Dat mag dus niet.
    await expect(wijzig(MICHIEL, [rij(X, 'michiel', '2026-12-14', 4)])).rejects.toThrow()
    await expect(wijzig(MICHIEL, [rij(X, 'Michiel X', '2026-12-14', 4)])).rejects.toThrow()
    await wijzig(MICHIEL, [rij(X, 'Michiel', '2026-12-15', 4)])
    // Iemand kiest zelf de naam Michiel Nep: die krijgt de rij niet, en Michiel plant gewoon door.
    const NEP = { sub: '00000000-0000-0000-0000-000000000009', email: 'nep@bbdw.nl', app_metadata: { provider: 'email' }, user_metadata: {}, amr: ingelogd() }
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [NEP.sub, NEP.email])
    await als(NEP, `update public.profielen set naam = 'Michiel Nep' where id = $1`, [NEP.sub])
    await expect(wijzig(NEP, [], [X])).rejects.toThrow(/alleen het MT/i)
    await expect(wijzig(NEP, [rij(Y, 'Michiel', '2026-12-16', 4)])).rejects.toThrow()
    await wijzig(MICHIEL, [rij(Y, 'Michiel', '2026-12-16', 4)])
    // Een andere naam voor het account verandert niets: de koppeling telt.
    await db.query(`update public.profielen set naam = 'M. Typo' where id = $1`, [MICHIEL.sub])
    await wijzig(MICHIEL, [rij(Y, 'Michiel', '2026-12-17', 4)])
    await db.query(`update public.profielen set naam = 'Michiel' where id = $1`, [MICHIEL.sub])
    // Zonder koppeling, of gekoppeld aan een ander: niet meer.
    await db.query(`update public.naamkoppelingen set profiel_id = $1 where naam = 'Michiel'`, [NEP.sub])
    await expect(wijzig(MICHIEL, [], [Y])).rejects.toThrow(/alleen het MT/i)
    await wijzig(NEP, [rij(Y, 'Michiel', '2026-12-18', 4)])
    await db.query(`delete from public.naamkoppelingen where naam = 'Michiel'`)
    await expect(wijzig(NEP, [], [Y])).rejects.toThrow(/alleen het MT/i)
    await expect(wijzig(MICHIEL, [], [Y])).rejects.toThrow(/alleen het MT/i)
    // Gekoppeld aan een naam die niet (meer) op de lijst Planning staat: niets.
    await db.query(`insert into public.naamkoppelingen (naam, profiel_id) values ('Michiel X', $1)`, [MICHIEL.sub])
    await expect(wijzig(MICHIEL, [rij('00000000-0000-4000-8000-0000000000eb', 'Michiel X', '2026-12-14', 4)])).rejects.toThrow()
    await db.query(`delete from public.naamkoppelingen where naam = 'Michiel X'`)
    await db.query(`insert into public.naamkoppelingen (naam, profiel_id) values ('Michiel', $1)`, [MICHIEL.sub])
    await wijzig(MICHIEL, [], [X, Y])
    expect(await blok(X)).toBeUndefined()
    // De hulpfunctie is niet voor wie niet ingelogd is.
    await expect(als({ role: 'anon' }, `select public.planning_moment('2026-12-14', 0)`, [], 'anon')).rejects.toThrow()
    await als(BENNO, `delete from public.planning`)
  })

  it('laat een eigen blok verplaatsen dat in stukken om het MT heen valt, ook over zijn oude plek', async () => {
    // Zoals plaats() het doorgeeft: eerst het blok zelf (dat zijn oude plek vrijmaakt), dan het nieuwe stuk.
    const X = '00000000-0000-4000-8000-0000000000e7'
    const STUK = '00000000-0000-4000-8000-0000000000e8'
    await wijzig(BENNO, [rij(MT_BLOK, 'Michiel', '2026-12-14', 4)])
    await wijzig(MICHIEL, [rij(X, 'Michiel', '2026-12-15', 8)])
    await wijzig(MICHIEL, [{ ...rij(X, 'Michiel', '2026-12-14', 4), van_uur: 4 }, rij(STUK, 'Michiel', '2026-12-15', 4)])
    expect(await blok(X)).toMatchObject({ van: '2026-12-14', uren: 4, van_mt: false })
    expect(await blok(STUK)).toMatchObject({ van: '2026-12-15', uren: 4, van_mt: false })
    await als(BENNO, `delete from public.planning`)
  })
})

describe('planning: projectmanagers plannen zoals het MT (beslissing 59)', () => {
  const DIMITRY = { sub: '00000000-0000-0000-0000-000000000010', email: 'dimitry@bbdw.nl', app_metadata: { provider: 'email' }, user_metadata: {}, amr: ingelogd() }
  const PM_BLOK = '00000000-0000-4000-8000-0000000000f1'
  const MT_BLOK = '00000000-0000-4000-8000-0000000000f2'
  const EIGEN = '00000000-0000-4000-8000-0000000000f3'
  const rij = (id: string, persoon: string, van: string, uren: number, project: string | null = projectId) => ({ id, persoon, project_id: project, van, van_uur: 0, uren, notitie: null })
  const wijzig = (wie: object, bewaar: object[], weg: string[] = []) => als(wie, `select public.planning_wijzigen($1::jsonb, $2::uuid[])`, [JSON.stringify(bewaar), weg])
  const blok = (id: string) => als<{ persoon: string, van: string, uren: number, van_mt: boolean }>(BENNO, `select persoon, van::text, uren, van_mt from public.planning where id = $1`, [id]).then(r => r[0])
  /** De lijst PM onder Instellingen → Mensen; Michiel en Tess hebben een rij. */
  const zetPm = (pm: string[]) => db.query(`insert into public.instellingen (sleutel, waarde) values ('mensen', $1)
    on conflict (sleutel) do update set waarde = excluded.waarde`, [JSON.stringify({ planning: ['Michiel', 'Tess'], rollen: { pm } })])

  beforeAll(async () => {
    // Dimitry is projectmanager: geen rij op Planning, niet in het MT.
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [DIMITRY.sub, DIMITRY.email])
    await db.query(`update public.profielen set naam = 'Dimitry' where id = $1`, [DIMITRY.sub])
    await db.query(`insert into public.naamkoppelingen (naam, profiel_id) values ('Dimitry', $1)`, [DIMITRY.sub])
    await zetPm(['Benno', 'Dimitry'])
  })

  it('laat een projectmanager in elke rij plannen, ook afwezig en over ander werk heen; de persoon op de rij kan het niet aanpassen', async () => {
    await wijzig(DIMITRY, [rij(PM_BLOK, 'Michiel', '2026-12-07', 8)])
    expect(await blok(PM_BLOK)).toMatchObject({ persoon: 'Michiel', van_mt: true })
    // Afwezig, en even overlappen (bij tussenvoegen schuiven blokken één voor één op): net als het MT.
    await wijzig(DIMITRY, [rij('00000000-0000-4000-8000-0000000000f4', 'Tess', '2026-12-07', 8, null)])
    await wijzig(DIMITRY, [rij('00000000-0000-4000-8000-0000000000f5', 'Tess', '2026-12-07', 4)])
    // Michiel wijzigt het blok van Dimitry niet, haalt het niet weg en plant er niet overheen.
    await expect(wijzig(MICHIEL, [], [PM_BLOK])).rejects.toThrow(/alleen het MT of een projectmanager/i)
    await expect(wijzig(MICHIEL, [rij(PM_BLOK, 'Michiel', '2026-12-08', 8)])).rejects.toThrow()
    expect(await als(MICHIEL, `update public.planning set uren = 2 where id = $1 returning id`, [PM_BLOK])).toHaveLength(0)
    await expect(wijzig(MICHIEL, [rij(EIGEN, 'Michiel', '2026-12-07', 4)])).rejects.toThrow(/open plek/)
    expect(await blok(PM_BLOK)).toMatchObject({ van: '2026-12-07', uren: 8 })
    await als(BENNO, `delete from public.planning`)
  })

  it('laat een projectmanager wijzigen wat het MT of de persoon zelf plande, en het MT wat een projectmanager plande', async () => {
    await wijzig(BENNO, [rij(MT_BLOK, 'Tess', '2026-12-14', 8)])
    await wijzig(MICHIEL, [rij(EIGEN, 'Michiel', '2026-12-15', 4)])
    expect(await blok(EIGEN)).toMatchObject({ van_mt: false })
    // Wat Michiel zelf plande en Dimitry verschuift, is daarna van de projectmanager: Michiel wijzigt het niet meer.
    await wijzig(DIMITRY, [rij(EIGEN, 'Michiel', '2026-12-17', 4)])
    expect(await blok(EIGEN)).toMatchObject({ van: '2026-12-17', van_mt: true })
    await expect(wijzig(MICHIEL, [rij(EIGEN, 'Michiel', '2026-12-18', 4)])).rejects.toThrow()
    await wijzig(DIMITRY, [rij(MT_BLOK, 'Michiel', '2026-12-16', 4), rij(PM_BLOK, 'Tess', '2026-12-14', 8)], [EIGEN])
    expect(await blok(MT_BLOK)).toMatchObject({ persoon: 'Michiel', van: '2026-12-16', uren: 4, van_mt: true })
    expect(await blok(EIGEN)).toBeUndefined()
    await wijzig(BENNO, [], [PM_BLOK])
    expect(await blok(PM_BLOK)).toBeUndefined()
    await als(BENNO, `delete from public.planning`)
  })

  it('herkent een projectmanager aan de koppeling van een naam in de lijst PM, niet aan de naam van het account', async () => {
    const id = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`
    const overal = (wie: object) => als<{ ja: boolean }>(wie, `select public.plant_overal() as ja`).then(r => r[0]!.ja)
    expect([await overal(BENNO), await overal(DIMITRY), await overal(MICHIEL)]).toEqual([true, true, false])
    // Niet in de lijst, of een lege lijst: niet.
    await zetPm(['Benno'])
    await expect(wijzig(DIMITRY, [rij(id(2), 'Tess', '2026-12-08', 4)])).rejects.toThrow()
    await zetPm([])
    await expect(wijzig(DIMITRY, [rij(id(2), 'Tess', '2026-12-08', 4)])).rejects.toThrow()
    // Een tweede Dimitry met een account verandert niets; een andere naam voor het account ook niet.
    await zetPm(['Dimitry'])
    const ANDER = { sub: '00000000-0000-0000-0000-000000000011', email: 'dimitry.b@bbdw.nl', app_metadata: { provider: 'email' }, user_metadata: {}, amr: ingelogd() }
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [ANDER.sub, ANDER.email])
    await als(ANDER, `update public.profielen set naam = 'Dimitry Bakker' where id = $1`, [ANDER.sub])
    await db.query(`update public.profielen set naam = 'D. Jansen' where id = $1`, [DIMITRY.sub])
    expect([await overal(DIMITRY), await overal(ANDER)]).toEqual([true, false])
    await wijzig(DIMITRY, [rij(id(1), 'Tess', '2026-12-07', 4)])
    await expect(wijzig(ANDER, [rij(id(2), 'Tess', '2026-12-08', 4)])).rejects.toThrow()
    // Koppelt het MT de naam aan het andere account, dan plant dat als projectmanager.
    await db.query(`update public.naamkoppelingen set profiel_id = $1 where naam = 'Dimitry'`, [ANDER.sub])
    expect([await overal(DIMITRY), await overal(ANDER)]).toEqual([false, true])
    await db.query(`update public.naamkoppelingen set profiel_id = $1 where naam = 'Dimitry'`, [DIMITRY.sub])
    await db.query(`update public.profielen set naam = 'Dimitry' where id = $1`, [DIMITRY.sub])
    // Zonder lijst PM in de instellingen geldt de standaardlijst van de app, met Michiel erin (gekoppeld aan Michiel).
    await db.query(`update public.instellingen set waarde = waarde - 'rollen' where sleutel = 'mensen'`)
    await wijzig(MICHIEL, [rij(id(3), 'Tess', '2026-12-09', 4)])
    expect(await blok(id(3))).toMatchObject({ van_mt: true })
    // Niet ingelogd: niets.
    await expect(als({ role: 'anon' }, `select public.plant_overal()`, [], 'anon')).rejects.toThrow()
    await als(BENNO, `delete from public.planning`)
    await zetPm(['Benno', 'Dimitry'])
  })

  it('heeft dezelfde standaardlijst PM als de app', async () => {
    const [r] = await als<{ def: string }>(BENNO, `select pg_get_functiondef('public.planning_pm()'::regprocedure) as def`)
    expect(r!.def).toContain(`'${JSON.stringify(MENSEN.pm)}'::jsonb`)
  })
})

describe('accounts: het MT verbetert namen (beslissing 60)', () => {
  const naam = (sub: string) => db.query<{ naam: string | null }>(`select naam from public.profielen where id = $1`, [sub]).then(r => r.rows[0]!.naam)

  it('laat het MT de naam van een ander verbeteren, uniek en niet leeg; verder niets', async () => {
    // Iedere medewerker leest wie er een account heeft, met het e-mailadres (zo was het al).
    expect(await als(MICHIEL, `select email from public.profielen where id = $1`, [BENNO.sub])).toEqual([{ email: BENNO.email }])
    // Het MT verbetert een typefout; spaties worden netjes.
    expect(await als(BENNO, `update public.profielen set naam = '  Michiel   Typo ' where id = $1 returning naam`, [MICHIEL.sub])).toEqual([{ naam: 'Michiel Typo' }])
    // Een naam die een ander al heeft (ook met andere hoofdletters), of geen naam: niet.
    await expect(als(BENNO, `update public.profielen set naam = 'benno van bergen' where id = $1`, [MICHIEL.sub])).rejects.toThrow(/al iemand anders/)
    await expect(als(BENNO, `update public.profielen set naam = null where id = $1`, [MICHIEL.sub])).rejects.toThrow()
    await expect(als(BENNO, `update public.profielen set naam = ' ' where id = $1`, [MICHIEL.sub])).rejects.toThrow()
    // Alleen de naam: de rol en het e-mailadres niet.
    await expect(als(BENNO, `update public.profielen set rol = 'mt' where id = $1`, [MICHIEL.sub])).rejects.toThrow()
    await expect(als(BENNO, `update public.profielen set email = 'x@bbdw.nl' where id = $1`, [MICHIEL.sub])).rejects.toThrow()
    // Wie niet in het MT zit, wijzigt geen andere naam, en de eigen naam ook niet meer.
    expect(await als(MICHIEL, `update public.profielen set naam = 'Benno' where id = $1 returning id`, [BENNO.sub])).toHaveLength(0)
    expect(await als(MICHIEL, `update public.profielen set naam = 'Michiel' where id = $1 returning id`, [MICHIEL.sub])).toHaveLength(0)
    expect(await naam(BENNO.sub)).toBe('Benno van Bergen')
    await als(BENNO, `update public.profielen set naam = 'Michiel' where id = $1`, [MICHIEL.sub])
    expect(await naam(MICHIEL.sub)).toBe('Michiel')
  })

  it('laat het MT de eigen naam niet wijzigen of leegmaken, en geen naam kiezen voor wie er nog geen opgaf', async () => {
    // De eigen naam: niet (anders teken je even onder andermans naam af en zet je hem terug); een ander van het MT wel.
    expect(await als(BENNO, `update public.profielen set naam = 'Michiel X' where id = $1 returning id`, [BENNO.sub])).toHaveLength(0)
    expect(await als(BENNO, `update public.profielen set naam = null where id = $1 returning id`, [BENNO.sub])).toHaveLength(0)
    expect(await als(BENNO, `update public.profielen set naam = '  ' where id = $1 returning id`, [BENNO.sub])).toHaveLength(0)
    expect(await naam(BENNO.sub)).toBe('Benno van Bergen')
    // Nog geen naam (nooit verder gekomen dan de inloglink): die kiest de persoon zelf, één keer.
    const NIEUW = { sub: '00000000-0000-0000-0000-000000000012', email: 'nieuw@bbdw.nl', app_metadata: { provider: 'email' }, user_metadata: {}, amr: ingelogd() }
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [NIEUW.sub, NIEUW.email])
    expect(await als(BENNO, `update public.profielen set naam = 'Gekozen door het MT' where id = $1 returning id`, [NIEUW.sub])).toHaveLength(0)
    expect(await als(NIEUW, `update public.profielen set naam = 'Nieuwe Collega' where id = $1 returning naam`, [NIEUW.sub])).toEqual([{ naam: 'Nieuwe Collega' }])
    expect(await als(NIEUW, `update public.profielen set naam = 'Anders' where id = $1 returning id`, [NIEUW.sub])).toHaveLength(0)
  })
})

describe('naamkoppelingen: wie is wie op Planning (beslissing 61)', () => {
  const NUR = { sub: '00000000-0000-0000-0000-000000000013', email: 'n.starmans@bbdw.nl', app_metadata: { provider: 'email' }, user_metadata: {}, amr: ingelogd() }
  const koppelingen = () => db.query<{ naam: string, profiel_id: string }>(`select naam, profiel_id from public.naamkoppelingen order by naam`).then(r => r.rows)

  beforeAll(async () => {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [NUR.sub, NUR.email])
    await db.query(`update public.profielen set naam = 'N. Starmans' where id = $1`, [NUR.sub])
  })

  it('laat alleen het MT koppelen, en iedere medewerker lezen', async () => {
    await expect(als(MICHIEL, `insert into public.naamkoppelingen (naam, profiel_id) values ('Nuria', $1)`, [NUR.sub])).rejects.toThrow()
    expect(await als(MICHIEL, `update public.naamkoppelingen set profiel_id = $1 where naam = 'Michiel' returning naam`, [NUR.sub])).toHaveLength(0)
    expect(await als(MICHIEL, `delete from public.naamkoppelingen returning naam`)).toHaveLength(0)
    const [r] = await als<{ gewijzigd_door: string }>(BENNO, `insert into public.naamkoppelingen (naam, profiel_id, gewijzigd_door) values ('Nuria', $1, 'Vervalst') returning gewijzigd_door`, [NUR.sub])
    expect(r!.gewijzigd_door).toBe('Benno van Bergen')
    expect(await als(MICHIEL, `select profiel_id from public.naamkoppelingen where naam = 'Nuria'`)).toEqual([{ profiel_id: NUR.sub }])
    expect(await als(VREEMD, `select naam from public.naamkoppelingen`)).toHaveLength(0)
    expect(await als({ role: 'anon' }, `select naam from public.naamkoppelingen`, [], 'anon')).toHaveLength(0)
    // Een naam met spaties eromheen, of een account dat niet bestaat: niet.
    await expect(als(BENNO, `insert into public.naamkoppelingen (naam, profiel_id) values (' Tess ', $1)`, [NUR.sub])).rejects.toThrow()
    await expect(als(BENNO, `insert into public.naamkoppelingen (naam, profiel_id) values ('Tess', '00000000-0000-0000-0000-0000000000ff')`)).rejects.toThrow()
    // Nuria plant nu in haar eigen rij, als die op de lijst staat.
    await db.query(`update public.instellingen set waarde = jsonb_set(waarde, '{planning}', '["Michiel", "Tess", "Nuria"]') where sleutel = 'mensen'`)
    const [ik] = await als<{ ja: boolean }>(NUR, `select public.planning_ik('Nuria') as ja`)
    expect(ik!.ja).toBe(true)
    await als(BENNO, `delete from public.naamkoppelingen where naam = 'Nuria'`)
  })

  it('neemt bij de uitrol over wat op voornaam gekoppeld was, zonder iets te overschrijven', async () => {
    const migratie = readFileSync(new URL('migrations/20261214150000_naamkoppelingen.sql', map), 'utf8')
    const overnemen = migratie.slice(migratie.indexOf('-- begin overnemen'), migratie.indexOf('-- eind overnemen'))
    const vooraf = await koppelingen()
    const mensen = (await db.query<{ waarde: object }>(`select waarde from public.instellingen where sleutel = 'mensen'`)).rows[0]!.waarde
    const ander = (await db.query<{ id: string }>(`select id from public.profielen where email = 'dimitry.b@bbdw.nl'`)).rows[0]!.id
    const dimitry = (await db.query<{ id: string }>(`select id from public.profielen where email = 'dimitry@bbdw.nl'`)).rows[0]!.id
    try {
      await db.query(`delete from public.naamkoppelingen`)
      await db.query(`update public.instellingen set waarde = $1 where sleutel = 'mensen'`, [JSON.stringify({ planning: ['Michiel', 'Nuria', ' Tess'], rollen: { pm: ['Benno', 'Dimitry', 'michiel'] } })])
      // Twee accounts heten Dimitry: die naam koppelt niet. Nuria heet N. Starmans: ook niet (dat doet het MT).
      await db.query(`update public.profielen set naam = 'Dimitry Bakker' where id = $1`, [ander])
      await db.query(`update public.profielen set naam = 'Nep' where email = 'nep@bbdw.nl'`)
      // Wat al gekoppeld is, blijft staan.
      await db.query(`insert into public.naamkoppelingen (naam, profiel_id) values ('michiel', $1)`, [NUR.sub])
      await db.exec(overnemen)
      expect(await koppelingen()).toEqual([
        { naam: 'Benno', profiel_id: BENNO.sub },
        { naam: 'Michiel', profiel_id: MICHIEL.sub },
        { naam: 'michiel', profiel_id: NUR.sub },
      ])
      // Zonder lijst PM: de standaardlijst van de app. Opnieuw draaien verandert niets.
      await db.query(`update public.instellingen set waarde = '{"planning": []}' where sleutel = 'mensen'`)
      await db.query(`update public.profielen set naam = 'Bakker' where id = $1`, [ander])
      await db.exec(overnemen)
      expect((await koppelingen()).map(k => k.naam)).toEqual(['Benno', 'Dimitry', 'Michiel', 'michiel'])
      expect((await koppelingen()).find(k => k.naam === 'Dimitry')!.profiel_id).toBe(dimitry)
    } finally {
      await db.query(`delete from public.naamkoppelingen`)
      for (const k of vooraf) await db.query(`insert into public.naamkoppelingen (naam, profiel_id) values ($1, $2)`, [k.naam, k.profiel_id])
      await db.query(`update public.instellingen set waarde = $1 where sleutel = 'mensen'`, [JSON.stringify(mensen)])
    }
  })

  it('haalt de koppeling weg met het account', async () => {
    await db.query(`insert into public.naamkoppelingen (naam, profiel_id) values ('Nuria', $1)`, [NUR.sub])
    await db.query(`delete from auth.users where id = $1`, [NUR.sub])
    expect((await koppelingen()).map(k => k.naam)).not.toContain('Nuria')
  })
})

describe('deellinks', () => {
  const SERVER = { role: 'service_role' }
  const ANONIEM = { role: 'anon' }
  let leverancier: string
  let punt: string
  const maak = () => als<{ id: string, token: string, code: string, maand: boolean, aangemaakt_door: string }>(MICHIEL,
    `insert into public.deellinks (leverancier_id) values ($1) returning id, token, code, geldig_tot = aangemaakt_op + interval '1 month' as maand, aangemaakt_door`, [leverancier])
  const link = (id: string) => db.query<{ gesloten_reden: string | null, gesloten_door: string | null, gesloten_op: string | null, foute_pogingen: number, bekeken_op: string | null }>(
    `select gesloten_reden, gesloten_door, gesloten_op, foute_pogingen, bekeken_op from public.deellinks where id = $1`, [id]).then(r => r.rows[0]!)

  it('maakt een link alleen voor een leverancier met open punten', async () => {
    const [l] = await als<{ id: string }>(MICHIEL, `insert into public.leveranciers (naam, globaal) values ('Elektro Hendriks', true) returning id`)
    leverancier = l!.id
    await als(MICHIEL, `insert into public.project_leveranciers (project_id, leverancier_id) values ($1, $2)`, [projectId, leverancier])
    await expect(maak()).rejects.toThrow(/geen open aandachtspunten/)
    const [p] = await als<{ id: string }>(MICHIEL,
      `insert into public.controlepunten (project_id, leverancier_id, notitie, foto) values ($1, $2, 'Wandcontactdoos bij de balie zit los', $3) returning id`,
      [projectId, leverancier, `${projectId}/w.jpg`])
    punt = p!.id
  })

  it('zet token, code (alleen 2 tot 9) en een maand geldig zelf, wat de browser ook meestuurt', async () => {
    const [d] = await als<{ token: string, code: string, maand: boolean, aangemaakt_door: string }>(MICHIEL,
      `insert into public.deellinks (leverancier_id, token, code, geldig_tot) values ($1, $2, '22222', now() + interval '1 year')
       returning token, code, geldig_tot = aangemaakt_op + interval '1 month' as maand, aangemaakt_door`, [leverancier, 'a'.repeat(64)])
    expect(d!.token).toMatch(/^[0-9a-f]{64}$/)
    expect(d!.token).not.toBe('a'.repeat(64))
    expect(d!).toMatchObject({ maand: true, aangemaakt_door: 'Michiel' })
    const codes = []
    for (let i = 0; i < 40; i++) codes.push((await maak())[0]!.code)
    expect(codes.every(c => /^[2-9]{5}$/.test(c))).toBe(true)
    expect(new Set(codes.join(''))).toEqual(new Set('23456789'))
  })

  it('is alleen voor medewerkers te lezen, niet voor anonieme bezoekers of andere accounts', async () => {
    expect((await als(MICHIEL, `select id from public.deellinks`)).length).toBeGreaterThan(0)
    expect(await als(VREEMD, `select id from public.deellinks`)).toHaveLength(0)
    expect(await als(ANONIEM, `select id from public.deellinks`, [], 'anon')).toHaveLength(0)
    await expect(als(ANONIEM, `insert into public.deellinks (leverancier_id) values ($1)`, [leverancier], 'anon')).rejects.toThrow()
    await expect(als(MICHIEL, `delete from public.deellinks returning id`)).resolves.toHaveLength(0)
  })

  it('laat de code, de einddatum en wat de server bijhoudt niet aanpassen door medewerkers', async () => {
    const [d] = await maak()
    await als(MICHIEL, `update public.deellinks set code = '22222', geldig_tot = now() + interval '1 year', foute_pogingen = 0, bekeken_op = now() where id = $1`, [d!.id])
    const [na] = await als<{ code: string, maand: boolean }>(MICHIEL, `select code, geldig_tot = aangemaakt_op + interval '1 month' as maand from public.deellinks where id = $1`, [d!.id])
    expect(na).toEqual({ code: d!.code, maand: true })
    expect(await link(d!.id)).toMatchObject({ bekeken_op: null, foute_pogingen: 0 })
    // De server wel: een verkeerde code, en daarna bekeken.
    await als(SERVER, `update public.deellinks set foute_pogingen = 3 where id = $1`, [d!.id], 'service_role')
    expect((await link(d!.id)).foute_pogingen).toBe(3)
    await als(SERVER, `update public.deellinks set foute_pogingen = 0, bekeken_op = now() where id = $1`, [d!.id], 'service_role')
    const bekeken = await link(d!.id)
    expect(bekeken.foute_pogingen).toBe(0)
    expect(bekeken.bekeken_op).not.toBeNull()
  })

  it('trekt een link in, met wie en wanneer; dicht blijft dicht', async () => {
    const [d] = await maak()
    await als(BENNO, `update public.deellinks set gesloten_reden = 'ingetrokken', gesloten_door = 'Iemand anders' where id = $1`, [d!.id])
    expect(await link(d!.id)).toMatchObject({ gesloten_reden: 'ingetrokken', gesloten_door: 'Benno van Bergen' })
    await als(MICHIEL, `update public.deellinks set gesloten_reden = null, gesloten_op = null where id = $1`, [d!.id])
    expect((await link(d!.id)).gesloten_reden).toBe('ingetrokken')
  })

  it('gaat dicht zodra het laatste open punt van de leverancier is opgelost, en gaat niet vanzelf weer open', async () => {
    const [d] = await maak()
    await als(BENNO, `update public.controlepunten set opgelost = true where id = $1`, [punt])
    expect(await link(d!.id)).toMatchObject({ gesloten_reden: 'opgelost', gesloten_door: 'Benno van Bergen' })
    // De eerder ingetrokken link houdt zijn reden.
    expect((await als<{ gesloten_reden: string }>(MICHIEL, `select gesloten_reden from public.deellinks where gesloten_reden = 'ingetrokken'`)).length).toBeGreaterThan(0)
    await als(MICHIEL, `update public.controlepunten set opgelost = false where id = $1`, [punt])
    expect((await link(d!.id)).gesloten_reden).toBe('opgelost')
    expect(await als(MICHIEL, `select id from public.deellinks where gesloten_reden is null`)).toHaveLength(0)
  })

  it('sluit ook als het laatste punt naar een andere leverancier gaat of wordt weggehaald', async () => {
    const [d] = await maak()
    await als(MICHIEL, `update public.controlepunten set leverancier_id = null where id = $1`, [punt])
    expect((await link(d!.id)).gesloten_reden).toBe('opgelost')
    await als(MICHIEL, `update public.controlepunten set leverancier_id = $2 where id = $1`, [punt, leverancier])
    const [d2] = await maak()
    await als(MICHIEL, `delete from public.controlepunten where id = $1`, [punt])
    expect((await link(d2!.id)).gesloten_reden).toBe('opgelost')
  })
})

describe('proefversie', () => {
  it('is weg: geen tabel meer voor kopieën van deellinks', async () => {
    expect((await db.query(`select to_regclass('public.proef_deellinks') as t`)).rows).toEqual([{ t: null }])
  })
})

describe('opgelost melden (leverancier) en aftekenen (BbDW)', () => {
  const SERVER = { role: 'service_role' }
  let lev: string
  let punt: string
  let link: string
  const stand = (id: string) => db.query<{ opgelost: boolean, gereed_op: string | null, gereed_door: string | null, afgekeurd_door: string | null, afgekeurd_reden: string | null, opgelost_door: string | null }>(
    `select opgelost, gereed_op, gereed_door, afgekeurd_door, afgekeurd_reden, opgelost_door from public.controlepunten where id = $1`, [id]).then(r => r.rows[0]!)
  const linkReden = () => db.query<{ gesloten_reden: string | null }>(`select gesloten_reden from public.deellinks where id = $1`, [link]).then(r => r.rows[0]!.gesloten_reden)
  const meld = (gereed_door: string | null) => als(SERVER, `update public.controlepunten set gereed_door = $2 where id = $1`, [punt, gereed_door], 'service_role')

  it('laat alleen de leverancier (via de server) opgelost melden', async () => {
    const [l] = await als<{ id: string }>(MICHIEL, `insert into public.leveranciers (naam, globaal) values ('Schildersbedrijf Jansen', true) returning id`)
    lev = l!.id
    await als(MICHIEL, `insert into public.project_leveranciers (project_id, leverancier_id) values ($1, $2)`, [projectId, lev])
    const [p] = await als<{ id: string, gereed_op: string | null }>(MICHIEL,
      `insert into public.controlepunten (project_id, leverancier_id, notitie, foto, gereed_op, gereed_door) values ($1, $2, 'Verf op het glas', $3, now(), 'Nep') returning id, gereed_op`,
      [projectId, lev, `${projectId}/v.jpg`])
    punt = p!.id
    expect(p!.gereed_op).toBeNull()
    link = (await als<{ id: string }>(MICHIEL, `insert into public.deellinks (leverancier_id) values ($1) returning id`, [lev]))[0]!.id
    // Een medewerker kan niet namens de leverancier melden.
    await als(MICHIEL, `update public.controlepunten set gereed_op = now(), gereed_door = 'Schildersbedrijf Jansen' where id = $1`, [punt])
    expect((await stand(punt)).gereed_op).toBeNull()
    await meld('Schildersbedrijf Jansen')
    expect(await stand(punt)).toMatchObject({ opgelost: false, gereed_door: 'Schildersbedrijf Jansen' })
    expect((await stand(punt)).gereed_op).not.toBeNull()
    // Terugdraaien kan de leverancier zelf.
    await meld(null)
    expect((await stand(punt)).gereed_op).toBeNull()
  })

  it('afkeuren: weer open voor de leverancier, met wie en de reden', async () => {
    await meld('Schildersbedrijf Jansen')
    await als(BENNO, `update public.controlepunten set gereed_op = null, afgekeurd_reden = '  Nog strepen op het glas  ', afgekeurd_door = 'Nep' where id = $1`, [punt])
    expect(await stand(punt)).toMatchObject({ opgelost: false, gereed_op: null, gereed_door: null, afgekeurd_door: 'Benno van Bergen', afgekeurd_reden: 'Nog strepen op het glas' })
    expect(await linkReden()).toBeNull()
  })

  it('pas na het aftekenen is het punt opgelost en gaat de link dicht', async () => {
    await meld('Schildersbedrijf Jansen')
    expect(await linkReden()).toBeNull()
    await als(MICHIEL, `update public.controlepunten set opgelost = true where id = $1`, [punt])
    expect(await stand(punt)).toMatchObject({ opgelost: true, opgelost_door: 'Michiel', gereed_door: 'Schildersbedrijf Jansen' })
    expect(await linkReden()).toBe('opgelost')
    // Na het aftekenen kan de leverancier niets meer veranderen.
    await meld(null)
    expect((await stand(punt)).gereed_door).toBe('Schildersbedrijf Jansen')
  })

  it('weer open: de melding en de oude afkeuring vervallen', async () => {
    await als(MICHIEL, `update public.controlepunten set opgelost = false where id = $1`, [punt])
    expect(await stand(punt)).toMatchObject({ opgelost: false, gereed_op: null, gereed_door: null, afgekeurd_reden: null })
  })
})

describe('beveiliging', () => {
  const SERVER = { role: 'service_role' }
  // Anna zette bij het aanmaken van haar account een andere naam in het token.
  const ANNA = { sub: '00000000-0000-0000-0000-00000000000a', email: 'anna@bbdw.nl', app_metadata: { provider: 'email' }, user_metadata: { full_name: 'Benno van Bergen' }, amr: ingelogd() }
  const BART = { sub: '00000000-0000-0000-0000-00000000000b', email: 'bart@bbdw.nl', app_metadata: { provider: 'email' }, user_metadata: {}, amr: ingelogd() }

  it('bewaart geen wachtwoord, ook niet als Supabase er een zet', async () => {
    await db.query(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ($1, $2, '$2a$vooraf', '{"full_name":"Benno van Bergen"}'), ($3, $4, null, '{}')`,
      [ANNA.sub, ANNA.email, BART.sub, BART.email])
    const wachtwoord = () => db.query<{ encrypted_password: string }>(`select encrypted_password from auth.users where id = $1`, [ANNA.sub]).then(r => r.rows[0]!.encrypted_password)
    expect(await wachtwoord()).toBe('')
    await db.query(`update auth.users set encrypted_password = '$2a$later' where id = $1`, [ANNA.sub])
    expect(await wachtwoord()).toBe('')
  })

  it('neemt de naam niet uit het token, en laat hem één keer kiezen, niet die van een ander', async () => {
    expect(await als(ANNA, `select public.wie() as wie`)).toEqual([{ wie: 'anna@bbdw.nl' }])
    await als(ANNA, `update public.profielen set naam = '  Anna   de Wit ' where id = $1`, [ANNA.sub])
    expect(await als(ANNA, `select public.wie() as wie`)).toEqual([{ wie: 'Anna de Wit' }])
    // Daarna niet meer zelf: niet even onder een andere naam aftekenen.
    expect(await als(ANNA, `update public.profielen set naam = 'Benno van Bergen' where id = $1 returning id`, [ANNA.sub])).toHaveLength(0)
    await expect(als(BART, `update public.profielen set naam = 'anna de wit' where id = $1`, [BART.sub])).rejects.toMatchObject({ code: '23505' })
    await expect(als(BART, `update public.profielen set naam = 'B' where id = $1`, [BART.sub])).rejects.toThrow()
    expect(await als({ ...BART, amr: ingelogd(31) }, `update public.profielen set naam = 'Bart' where id = $1 returning id`, [BART.sub])).toHaveLength(0)
  })

  it('laat op het project alleen links naar http(s) toe', async () => {
    await expect(als(MICHIEL, `update public.projecten set sharepoint_url = 'javascript:alert(1)' where id = $1`, [projectId])).rejects.toThrow()
    await expect(als(MICHIEL, `update public.projecten set extern_url = 'data:text/html,x' where id = $1`, [projectId])).rejects.toThrow()
    expect(await als(MICHIEL, `update public.projecten set notitieblok_url = 'https://bbdw.sharepoint.com/sites/P20038' where id = $1 returning id`, [projectId])).toHaveLength(1)
  })

  it('controleert de code van een deellink en telt in één keer; na tien verkeerde dicht', async () => {
    const [l] = await als<{ id: string }>(MICHIEL, `insert into public.leveranciers (naam, globaal) values ('Glaszetter Noord', true) returning id`)
    await als(MICHIEL, `insert into public.project_leveranciers (project_id, leverancier_id) values ($1, $2)`, [projectId, l!.id])
    await als(MICHIEL, `insert into public.controlepunten (project_id, leverancier_id, notitie, foto) values ($1, $2, 'Ruit gekrast', $3)`, [projectId, l!.id, `${projectId}/g.jpg`])
    const maak = async () => (await als<{ token: string, code: string }>(MICHIEL, `insert into public.deellinks (leverancier_id) values ($1) returning token, code`, [l!.id]))[0]!
    type Na = { klopt: boolean, foute_pogingen: number, gesloten_reden: string | null }
    const poging = async (token: string, code: string) => (await als<{ na: Na | null }>(SERVER, `select public.deellink_code($1, $2) as na`, [token, code], 'service_role'))[0]!.na
    const fout = (code: string) => (code === '22222' ? '33333' : '22222')

    const d = await maak()
    for (let i = 0; i < 9; i++) await poging(d.token, fout(d.code))
    expect(await poging(d.token, fout(d.code))).toMatchObject({ klopt: false, foute_pogingen: 10, gesloten_reden: 'geblokkeerd' })
    expect(await poging(d.token, d.code)).toMatchObject({ klopt: false, gesloten_reden: 'geblokkeerd' })

    const e = await maak()
    await poging(e.token, fout(e.code))
    expect(await poging(e.token, e.code)).toMatchObject({ klopt: true, foute_pogingen: 0, gesloten_reden: null })
    expect(await poging('0'.repeat(64), '22222')).toBeNull()
    // Alleen de server: een medewerker of anonieme bezoeker kan niet raden via de database.
    await expect(als(MICHIEL, `select public.deellink_code($1, $2)`, [e.token, e.code])).rejects.toThrow()
    await expect(als({ role: 'anon' }, `select public.deellink_code($1, $2)`, [e.token, e.code], 'anon')).rejects.toThrow()
  })

  it('geeft elke functie een vaste search_path', async () => {
    const zonder = await db.query<{ proname: string }>(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`)
    expect(zonder.rows.map(r => r.proname)).toEqual([])
  })
})

describe('copilot (oauth)', () => {
  const SERVER = { role: 'service_role' }
  const hash = (n: number) => n.toString(16).padStart(64, '0')
  const CLIENT = `pkc_${'a'.repeat(43)}`
  const koppel = (n: number, extra = '') => db.query<{ id: string, geldig_tot: string, aangemaakt_op: string }>(
    `insert into public.copilot_koppelingen (gebruiker_id, client_id, sessie, toegang, toegang_hash, toegang_tot, ververs_hash${extra ? ', geldig_tot' : ''})
     values ($1, $2, 'v1.a.b.c', 'v1.d.e.f', $3, now() + interval '1 hour', $4${extra ? `, ${extra}` : ''}) returning id, geldig_tot, aangemaakt_op`,
    [MICHIEL.sub, CLIENT, hash(n), hash(n + 1000)])

  beforeAll(async () => {
    await db.query(`insert into public.oauth_clients (id, naam, redirect_uris) values ($1, 'Copilot Studio', array['https://global.consent.azure-apim.net/redirect/x'])`, [CLIENT])
    // Benno (MT) keurt het goed; zonder komt er geen code (zie hieronder).
    await db.query(`update public.oauth_clients set goedgekeurd_op = now(), goedgekeurd_door = $2 where id = $1`, [CLIENT, BENNO.sub])
  })

  it('zijn voor de browser niet te lezen of te maken, ook niet de eigen', async () => {
    await koppel(1)
    for (const t of ['oauth_clients', 'oauth_codes', 'copilot_koppelingen']) {
      expect(await als(MICHIEL, `select * from public.${t}`), t).toHaveLength(0)
    }
    await expect(als(MICHIEL, `insert into public.oauth_clients (id, naam, redirect_uris) values ($1, 'x', array['https://vscode.dev/redirect'])`, [`pkc_${'b'.repeat(43)}`])).rejects.toThrow()
    await expect(als(MICHIEL, `insert into public.oauth_codes (hash, client_id, gebruiker_id, redirect_uri, code_challenge, verloopt_op) values ($1, $2, $3, 'x', $4, now())`,
      [hash(7), CLIENT, MICHIEL.sub, 'c'.repeat(43)])).rejects.toThrow()
    expect(await als(SERVER, `select id from public.copilot_koppelingen`, [], 'service_role')).toHaveLength(1)
  })

  it('een code geldt vijf minuten, wat de server ook meestuurt', async () => {
    const [c] = (await db.query<{ aangemaakt_op: string, verloopt_op: string }>(
      `insert into public.oauth_codes (hash, client_id, gebruiker_id, redirect_uri, code_challenge, verloopt_op) values ($1, $2, $3, 'https://global.consent.azure-apim.net/redirect/x', $4, now() + interval '1 year') returning aangemaakt_op, verloopt_op`,
      [hash(8), CLIENT, MICHIEL.sub, 'c'.repeat(43)])).rows
    expect((Date.parse(c!.verloopt_op) - Date.parse(c!.aangemaakt_op)) / 60_000).toBeCloseTo(5, 5)
  })

  it('een programma krijgt pas een code als iemand van het MT het goedkeurde; een registratie komt nooit al goedgekeurd binnen', async () => {
    const NIEUW = `pkc_${'d'.repeat(43)}`
    const [c] = (await db.query<{ goedgekeurd_op: string | null }>(
      `insert into public.oauth_clients (id, naam, redirect_uris, goedgekeurd_op, goedgekeurd_door) values ($1, 'Nep', array['https://global.consent.azure-apim.net/redirect/y'], now(), $2) returning goedgekeurd_op`,
      [NIEUW, BENNO.sub])).rows
    expect(c!.goedgekeurd_op).toBeNull()
    const code = () => db.query(`insert into public.oauth_codes (hash, client_id, gebruiker_id, redirect_uri, code_challenge, verloopt_op) values ($1, $2, $3, 'https://global.consent.azure-apim.net/redirect/y', $4, now())`,
      [hash(9), NIEUW, MICHIEL.sub, 'c'.repeat(43)])
    await expect(code()).rejects.toThrow(/goedgekeurd/)
    // Michiel is geen MT, en zonder wie ook niet.
    await expect(db.query(`update public.oauth_clients set goedgekeurd_op = now(), goedgekeurd_door = $2 where id = $1`, [NIEUW, MICHIEL.sub])).rejects.toThrow(/MT/)
    await expect(db.query(`update public.oauth_clients set goedgekeurd_op = now() where id = $1`, [NIEUW])).rejects.toThrow(/MT/)
    await db.query(`update public.oauth_clients set goedgekeurd_op = '2000-01-01', goedgekeurd_door = $2 where id = $1`, [NIEUW, BENNO.sub])
    const [na] = (await db.query<{ goedgekeurd_op: string }>(`select goedgekeurd_op from public.oauth_clients where id = $1`, [NIEUW])).rows
    expect(Date.now() - Date.parse(na!.goedgekeurd_op)).toBeLessThan(60_000) // het moment komt van de database
    await code()
  })

  it('wat zich meldt en na een week niet is goedgekeurd, verdwijnt; met een koppeling of goedkeuring blijft het', async () => {
    const OUD = `pkc_${'e'.repeat(43)}`
    const OUD_MET_KOPPELING = `pkc_${'f'.repeat(43)}`
    for (const id of [OUD, OUD_MET_KOPPELING]) await db.query(`insert into public.oauth_clients (id, naam, redirect_uris) values ($1, 'Oud', array['https://vscode.dev/redirect'])`, [id])
    await db.query(`update public.oauth_clients set aangemaakt_op = now() - interval '8 days' where id in ($1, $2, $3)`, [OUD, OUD_MET_KOPPELING, CLIENT])
    await db.query(`insert into public.copilot_koppelingen (gebruiker_id, client_id, sessie, toegang, toegang_hash, toegang_tot, ververs_hash) values ($1, $2, 'v1.a.b.c', 'v1.d.e.f', $3, now() + interval '1 hour', $4)`,
      [BENNO.sub, OUD_MET_KOPPELING, hash(30), hash(1030)])
    await db.query(`insert into public.oauth_clients (id, naam, redirect_uris) values ($1, 'Nieuw', array['https://vscode.dev/redirect'])`, [`pkc_${'g'.repeat(43)}`])
    const over = (await db.query<{ id: string }>(`select id from public.oauth_clients where id in ($1, $2, $3)`, [OUD, OUD_MET_KOPPELING, CLIENT])).rows.map(r => r.id)
    expect(over.sort()).toEqual([CLIENT, OUD_MET_KOPPELING].sort())
  })

  const dagenTot = (iso: string) => (Date.parse(iso) - Date.now()) / 864e5
  /** Tijden zetten zonder de trigger, alsof de koppeling al langer bestaat. */
  const zetTijden = async (id: string, set: string) => {
    await db.exec(`alter table public.copilot_koppelingen disable trigger copilot_koppelingen_bijwerken`)
    await db.query(`update public.copilot_koppelingen set ${set} where id = $1`, [id])
    await db.exec(`alter table public.copilot_koppelingen enable trigger copilot_koppelingen_bijwerken`)
  }
  const geldigTot = async (id: string) => (await db.query<{ geldig_tot: string }>(`select geldig_tot from public.copilot_koppelingen where id = $1`, [id])).rows[0]!.geldig_tot

  it('een koppeling geldt 30 dagen na toestaan, en dat is niet met de hand op te rekken', async () => {
    const [k] = (await koppel(2, `now() + interval '1 year'`)).rows
    expect((Date.parse(k!.geldig_tot) - Date.parse(k!.aangemaakt_op)) / 864e5).toBeCloseTo(30, 5)
    await db.query(`update public.copilot_koppelingen set geldig_tot = now() + interval '1 year', gebruiker_id = $2 where id = $1`, [k!.id, BENNO.sub])
    const [na] = (await db.query<{ geldig_tot: string, gebruiker_id: string }>(`select geldig_tot, gebruiker_id from public.copilot_koppelingen where id = $1`, [k!.id])).rows
    expect(na).toMatchObject({ geldig_tot: k!.geldig_tot, gebruiker_id: MICHIEL.sub })
  })

  it('gebruik schuift het einde op naar 30 dagen later, maar nooit voorbij een jaar na toestaan', async () => {
    const [k] = (await koppel(5)).rows
    await zetTijden(k!.id, `aangemaakt_op = now() - interval '200 days', laatst_gebruikt_op = now() - interval '20 days', geldig_tot = now() + interval '10 days'`)
    await db.query(`update public.copilot_koppelingen set laatst_gebruikt_op = now() where id = $1`, [k!.id])
    expect(dagenTot(await geldigTot(k!.id))).toBeCloseTo(30, 1)
    await zetTijden(k!.id, `aangemaakt_op = now() - interval '360 days'`)
    await db.query(`update public.copilot_koppelingen set laatst_gebruikt_op = '2100-01-01' where id = $1`, [k!.id])
    expect(dagenTot(await geldigTot(k!.id))).toBeCloseTo(30, 1) // al later dan een jaar na toestaan: niet korter, niet langer
    await zetTijden(k!.id, `geldig_tot = now() + interval '1 day'`)
    await db.query(`update public.copilot_koppelingen set laatst_gebruikt_op = now() where id = $1`, [k!.id])
    expect(dagenTot(await geldigTot(k!.id))).toBeCloseTo(5, 1) // een jaar na toestaan is over vijf dagen
  })

  it('verlopen blijft verlopen, ook als hij daarna nog gebruikt wordt', async () => {
    const [k] = (await koppel(6)).rows
    await zetTijden(k!.id, `geldig_tot = now() - interval '1 day'`)
    await db.query(`update public.copilot_koppelingen set laatst_gebruikt_op = now() where id = $1`, [k!.id])
    expect(dagenTot(await geldigTot(k!.id))).toBeLessThan(0)
  })

  it('laat de sessie van een geldige koppeling toe, ook na de week van een inlog; alleen van dezelfde persoon', async () => {
    const [k] = (await koppel(7)).rows
    const sessie = '11111111-2222-4333-8444-555555555555'
    await db.query(`update public.copilot_koppelingen set sessie_id = $2 where id = $1`, [k!.id, sessie])
    const oud = { ...MICHIEL, amr: ingelogd(40), session_id: sessie }
    const alle = (await als(MICHIEL, `select id from public.projecten`)).length
    expect(alle).toBeGreaterThan(0)
    expect(await als(oud, `select id from public.projecten`)).toHaveLength(alle)
    expect(await als({ ...oud, session_id: undefined }, `select id from public.projecten`)).toHaveLength(0)
    expect(await als({ ...oud, session_id: '99999999-2222-4333-8444-555555555555' }, `select id from public.projecten`)).toHaveLength(0)
    expect(await als({ ...BENNO, amr: ingelogd(40), session_id: sessie }, `select id from public.projecten`)).toHaveLength(0)
    expect(await als({ ...oud, session_id: 'geen-uuid' }, `select id from public.projecten`)).toHaveLength(0)
    await zetTijden(k!.id, `geldig_tot = now() - interval '1 minute'`)
    expect(await als(oud, `select id from public.projecten`)).toHaveLength(0)
    await zetTijden(k!.id, `geldig_tot = now() + interval '1 day'`)
    await db.query(`update public.copilot_koppelingen set ingetrokken_op = now() where id = $1`, [k!.id])
    expect(await als(oud, `select id from public.projecten`)).toHaveLength(0)
  })

  it('verliest sessie en tokens bij intrekken, en ingetrokken blijft ingetrokken', async () => {
    const [k] = (await koppel(3)).rows
    await db.query(`update public.copilot_koppelingen set ingetrokken_op = now() where id = $1`, [k!.id])
    await db.query(`update public.copilot_koppelingen set ingetrokken_op = null, sessie = 'v1.x.y.z', toegang_hash = $2 where id = $1`, [k!.id, hash(4)])
    const [na] = (await db.query<Record<string, string | null>>(`select sessie, toegang, toegang_hash, ververs_hash, ingetrokken_op from public.copilot_koppelingen where id = $1`, [k!.id])).rows
    expect(na).toMatchObject({ sessie: null, toegang: null, toegang_hash: null, ververs_hash: null })
    expect(na!.ingetrokken_op).not.toBeNull()
  })

  it('hoogstens tien geldige koppelingen per persoon', async () => {
    await db.query(`delete from public.copilot_koppelingen`)
    for (let i = 10; i < 20; i++) await koppel(i)
    await expect(koppel(20)).rejects.toThrow(/tien/)
    await db.query(`update public.copilot_koppelingen set ingetrokken_op = now() where toegang_hash = $1`, [hash(10)])
    await expect(koppel(20)).resolves.toBeTruthy()
  })
})

describe('inlog verlengt bij gebruik', () => {
  const sessie = (n: number) => `aaaaaaaa-bbbb-4ccc-8ddd-${String(n).padStart(12, '0')}`
  const actief = (claims: object) => als<{ tot: string | null }>(claims, `select public.ik_ben_actief() as tot`)
  const projecten = async (claims: object) => (await als(claims, `select id from public.projecten`)).length
  const laatst = (sid: string, dagen: number) => db.query(`update public.sessies set laatst_op = now() - make_interval(days => $2) where sessie_id = $1`, [sid, dagen])

  it('gebruik binnen 30 dagen houdt een oude inlog geldig, en verlengt hem naar 30 dagen na nu', async () => {
    const alle = await projecten(MICHIEL)
    const nieuw = { ...MICHIEL, amr: ingelogd(20), session_id: sessie(1) }
    const [{ tot }] = (await actief(nieuw)) as [{ tot: string }]
    expect((Date.parse(tot) - Date.now()) / 864e5).toBeCloseTo(30, 1)
    await laatst(sessie(1), 5)
    const oud = { ...nieuw, amr: ingelogd(100) }
    expect(await projecten(oud)).toBe(alle) // honderd dagen geleden ingelogd, vijf dagen geleden gebruikt
    await laatst(sessie(1), 31)
    expect(await projecten(oud)).toBe(0) // 31 dagen niet gebruikt
  })

  it('een verlopen inlog kan zichzelf niet meer verlengen', async () => {
    const oud = { ...MICHIEL, amr: ingelogd(40), session_id: sessie(2) }
    expect(await actief(oud)).toEqual([{ tot: null }])
    expect((await db.query(`select 1 from public.sessies where sessie_id = $1`, [sessie(2)])).rows).toHaveLength(0)
    expect(await projecten(oud)).toBe(0)
  })

  it('een sessie hoort bij één persoon, en zonder link of code telt gebruik niet', async () => {
    await actief({ ...MICHIEL, amr: ingelogd(1), session_id: sessie(3) })
    expect(await projecten({ ...BENNO, amr: ingelogd(40), session_id: sessie(3) })).toBe(0) // andermans sessie
    expect(await projecten({ ...MICHIEL, amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - 40 * 864e2 }], session_id: sessie(3) })).toBe(0)
    expect(await projecten({ ...MICHIEL, amr: undefined, session_id: sessie(3) })).toBe(0)
  })

  it('is voor de browser verder niet te lezen of te wijzigen', async () => {
    expect(await als(MICHIEL, `select * from public.sessies`)).toHaveLength(0)
    await expect(als(MICHIEL, `insert into public.sessies (sessie_id, gebruiker_id) values ($1, $2)`, [sessie(4), MICHIEL.sub])).rejects.toThrow()
    await expect(als(MICHIEL, `update public.sessies set laatst_op = now() + interval '1 year'`)).resolves.toBeDefined()
    expect((await db.query<{ n: number }>(`select count(*)::int as n from public.sessies where laatst_op > now() + interval '1 day'`)).rows[0]!.n).toBe(0)
    await expect(als({ role: 'anon' }, `select public.ik_ben_actief()`, [], 'anon')).rejects.toThrow()
  })
})
