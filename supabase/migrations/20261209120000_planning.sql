-- Planning (beslissing 56): wie van de tekenaars en interieur wanneer aan welk project werkt. Een blok begint op een
-- werkdag en een werkuur (0 = 8:00, 4 = 13:00) en duurt een aantal werkuren; het loopt door over werkdagen (8 uur per
-- dag) en slaat het weekend over. Zonder project is het afwezig. tot is de laatste werkdag van het blok: die rekent de
-- database uit, zodat de app een periode kan opvragen. Iedere medewerker kijkt, het MT plant.

create table public.planning (
  id uuid primary key default gen_random_uuid(),
  persoon text not null check (length(persoon) between 1 and 80),
  project_id uuid references public.projecten (id) on delete cascade,
  van date not null check (extract(isodow from van) between 1 and 5),
  van_uur smallint not null default 0 check (van_uur between 0 and 7),
  uren integer not null check (uren between 1 and 2000),
  tot date not null,
  notitie text check (notitie is null or length(notitie) between 1 and 200),
  gewijzigd_door text,
  gewijzigd_op timestamptz not null default now()
);
create index planning_periode on public.planning (tot, van);
comment on table public.planning is 'Planning (beslissing 56): per persoon blokken werk aan een project, of afwezig (project_id null).';
comment on column public.planning.van_uur is 'Het werkuur waarin het blok begint: 0–3 ochtend (8:00–12:00), 4–7 middag (13:00–17:00).';
comment on column public.planning.uren is 'Werkuren; een dag is 8 uur, een dagdeel 4.';
comment on column public.planning.tot is 'De laatste werkdag van het blok; vult de database in.';

-- Wie en wanneer, en de laatste werkdag: zoveel werkdagen na van als het blok over de dagen heen loopt (het weekend
-- telt niet). Dezelfde rekensom als metPlek in app/lib/inplannen.ts.
create or replace function public.planning_bijwerken() returns trigger
language plpgsql set search_path = public as $$
declare
  n int;
begin
  new.persoon := trim(new.persoon);
  new.notitie := nullif(trim(new.notitie), '');
  n := greatest(new.van_uur + new.uren - 1, 0) / 8;
  new.tot := new.van + (n / 5) * 7 + (n % 5)
    + case when extract(isodow from new.van)::int + (n % 5) > 5 then 2 else 0 end;
  new.gewijzigd_door := public.wie();
  new.gewijzigd_op := now();
  return new;
end $$;

create trigger planning_bijwerken before insert or update on public.planning
  for each row execute function public.planning_bijwerken();

alter table public.planning enable row level security;
create policy planning_lezen on public.planning for select to authenticated using (public.is_medewerker());
create policy planning_maken on public.planning for insert to authenticated with check (public.is_mt());
create policy planning_wijzigen on public.planning for update to authenticated using (public.is_mt()) with check (public.is_mt());
create policy planning_weghalen on public.planning for delete to authenticated using (public.is_mt());

-- Een wijziging in één keer: weghalen en bewaren (nieuw of gewijzigd) samen. Lukt een deel niet, dan gebeurt er niets;
-- zo staat er nooit een half verschoven planning. Met de rechten van wie het vraagt, en alleen voor het MT.
create or replace function public.planning_wijzigen(bewaar jsonb, weg uuid[]) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_mt() then
    raise exception 'Alleen het MT plant.' using errcode = '42501';
  end if;
  delete from public.planning where id = any(coalesce(weg, '{}'));
  insert into public.planning (id, persoon, project_id, van, van_uur, uren, notitie)
  select id, persoon, project_id, van, van_uur, uren, notitie
  from jsonb_populate_recordset(null::public.planning, coalesce(bewaar, '[]'))
  on conflict (id) do update set persoon = excluded.persoon, project_id = excluded.project_id, van = excluded.van,
    van_uur = excluded.van_uur, uren = excluded.uren, notitie = excluded.notitie;
end $$;
revoke execute on function public.planning_wijzigen(jsonb, uuid[]) from public, anon;
grant execute on function public.planning_wijzigen(jsonb, uuid[]) to authenticated, service_role;

-- Live bijwerken. Alleen waar de publicatie bestaat (niet in de tests op PGlite).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.planning;
  end if;
end $$;
