-- Planning (beslissing 63): iedereen plant. Iedere medewerker zet in elke rij projecten en afwezig, en verschuift,
-- knipt en haalt elk blok weg, ook wat het MT of een projectmanager plande. Zo haalt een tekenaar zelf weg wat af is.
-- Dit vervangt de regels van beslissingen 57 en 59 (alleen open plekken in de eigen rij; wat het MT of een
-- projectmanager plande, staat vast). Wie een blok het laatst wijzigde, staat in het blok.

-- De app van voor deze beslissing vraagt dit bij elk laden: zo plant iedereen zodra deze migratie gedraaid is, ook
-- voordat de nieuwe app er staat en in tabbladen die nog openstaan. De nieuwe app vraagt het niet meer.
create or replace function public.plant_overal() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_medewerker()
$$;

drop policy planning_maken on public.planning;
drop policy planning_wijzigen on public.planning;
drop policy planning_weghalen on public.planning;
create policy planning_maken on public.planning for insert to authenticated with check (public.is_medewerker());
create policy planning_wijzigen on public.planning for update to authenticated using (public.is_medewerker()) with check (public.is_medewerker());
create policy planning_weghalen on public.planning for delete to authenticated using (public.is_medewerker());

-- Weer zoals in 20261209120000_planning.sql: wie en wanneer, en de laatste werkdag. Blokken mogen elkaar raken (bij
-- tussenvoegen schuiven ze één voor één op), zoals dat voor het MT al was.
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

-- Een wijziging in één keer (weghalen en bewaren samen, of niets), voor iedere medewerker.
create or replace function public.planning_wijzigen(bewaar jsonb, weg uuid[]) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_medewerker() then
    raise exception 'Alleen medewerkers plannen.' using errcode = '42501';
  end if;
  delete from public.planning where id = any(coalesce(weg, '{}'));
  insert into public.planning (id, persoon, project_id, van, van_uur, uren, notitie)
  select id, persoon, project_id, van, van_uur, uren, notitie
  from jsonb_populate_recordset(null::public.planning, coalesce(bewaar, '[]'))
  on conflict (id) do update set persoon = excluded.persoon, project_id = excluded.project_id, van = excluded.van,
    van_uur = excluded.van_uur, uren = excluded.uren, notitie = excluded.notitie;
end $$;

-- Alleen nodig voor de oude regels.
drop function public.planning_ik(text);
drop function public.planning_pm();
drop function public.planning_moment(date, int);

comment on column public.planning.van_mt is 'Niet meer in gebruik sinds beslissing 63 (iedereen plant). Was: het MT of een projectmanager wijzigde dit blok het laatst.';
comment on table public.naamkoppelingen is 'Van wie een naam op de lijst Planning is (Instellingen → Accounts, alleen het MT). De app herkent zo je eigen rij; het geeft geen rechten (beslissing 63).';
