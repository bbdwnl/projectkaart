-- De geschiedenis van Planning (beslissing 65): sinds iedereen plant (beslissing 63) wil je kunnen terugvinden wie wat
-- wanneer inplande, wijzigde of weghaalde. De database schrijft elke wijziging zelf op, per blok met hoe het was en hoe
-- het werd; niemand kan er iets aan veranderen. Iedere medewerker leest, hoogstens twee maanden terug.

create table public.planning_logboek (
  id bigint generated always as identity primary key,
  -- Alles wat in één keer gebeurde (één transactie) hoort bij elkaar: tussenvoegen raakt bijvoorbeeld meer blokken.
  handeling bigint not null default txid_current(),
  op timestamptz not null default now(),
  door text not null,
  blok_id uuid not null,
  hoofd boolean,
  oud jsonb,
  nieuw jsonb,
  check (oud is not null or nieuw is not null)
);
create index planning_logboek_op on public.planning_logboek (op);
comment on table public.planning_logboek is 'Geschiedenis van Planning (beslissing 65), twee maanden. Alleen de trigger planning_log schrijft.';
comment on column public.planning_logboek.oud is 'Het blok zoals het was (leeg: nieuw), met de naam van het project van dat moment.';
comment on column public.planning_logboek.nieuw is 'Het blok zoals het werd (leeg: weggehaald).';
comment on column public.planning_logboek.hoofd is 'Of de gebruiker dit blok zelf aanraakte; onwaar: het schoof mee. Leeg: onbekend.';

-- Het blok voor in de geschiedenis. De naam van het project staat erbij, zodat een regel leesbaar blijft als het project
-- later anders heet of weg is.
create or replace function public.planning_foto(b public.planning) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('persoon', b.persoon, 'project_id', b.project_id,
    'project', (select naam from public.projecten where id = b.project_id),
    'van', b.van, 'van_uur', b.van_uur, 'uren', b.uren, 'notitie', b.notitie)
$$;
revoke execute on function public.planning_foto(public.planning) from public, anon, authenticated;

create or replace function public.planning_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  -- Wat planning_wijzigen meegaf: de blokken die de gebruiker zelf aanraakte.
  zelf text := nullif(current_setting('planning.hoofd', true), '');
  was jsonb := case when tg_op <> 'INSERT' then public.planning_foto(old) end;
  werd jsonb := case when tg_op <> 'DELETE' then public.planning_foto(new) end;
  blok uuid := case when tg_op = 'DELETE' then old.id else new.id end;
begin
  if was is not distinct from werd then return null; end if;
  insert into public.planning_logboek (door, blok_id, hoofd, oud, nieuw)
  values (public.wie(), blok, case when zelf is not null then blok::text = any(string_to_array(zelf, ',')) end, was, werd);
  delete from public.planning_logboek where op < now() - interval '2 months';
  return null;
end $$;
revoke execute on function public.planning_log() from public, anon, authenticated;

create trigger planning_log after insert or update or delete on public.planning
  for each row execute function public.planning_log();

alter table public.planning_logboek enable row level security;
revoke insert, update, delete, truncate on public.planning_logboek from anon, authenticated;
-- Ook als er een tijd niets gewijzigd (en dus niets opgeruimd) is, lees je niet verder terug dan twee maanden.
create policy planning_logboek_lezen on public.planning_logboek for select to authenticated
  using (public.is_medewerker() and op >= now() - interval '2 months');

-- Zoals in 20261215120000_planning_iedereen.sql, met hoofd: de blokken die de gebruiker zelf aanraakte (de rest schoof
-- mee). Alleen voor de geschiedenis. Niet verplicht: de app van voor deze beslissing geeft hem niet mee.
drop function public.planning_wijzigen(jsonb, uuid[]);
create function public.planning_wijzigen(bewaar jsonb, weg uuid[], hoofd uuid[] default null) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_medewerker() then
    raise exception 'Alleen medewerkers plannen.' using errcode = '42501';
  end if;
  perform set_config('planning.hoofd', coalesce(array_to_string(hoofd, ','), ''), true);
  delete from public.planning where id = any(coalesce(weg, '{}'));
  insert into public.planning (id, persoon, project_id, van, van_uur, uren, notitie)
  select id, persoon, project_id, van, van_uur, uren, notitie
  from jsonb_populate_recordset(null::public.planning, coalesce(bewaar, '[]'))
  on conflict (id) do update set persoon = excluded.persoon, project_id = excluded.project_id, van = excluded.van,
    van_uur = excluded.van_uur, uren = excluded.uren, notitie = excluded.notitie;
end $$;
revoke execute on function public.planning_wijzigen(jsonb, uuid[], uuid[]) from public, anon;
grant execute on function public.planning_wijzigen(jsonb, uuid[], uuid[]) to authenticated, service_role;
