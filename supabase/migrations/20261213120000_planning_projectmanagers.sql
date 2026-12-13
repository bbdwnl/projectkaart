-- Planning (beslissing 59): de projectmanagers plannen precies zoals het MT, in elke rij, ook tussenvoegen en
-- afwezig, en ze wijzigen elk blok. Wat zij plannen, kan degene op die rij niet aanpassen. Wie een rij heeft, vult
-- zoals in beslissing 57 de open plekken in de eigen rij.
--
-- Wie projectmanager is, volgt de lijst PM onder Instellingen → Mensen, op voornaam, zoals de rijen in
-- planning_ik(): alleen als niemand anders met een account die voornaam heeft. Zo neemt wie zijn naam zelf kiest de
-- plaats niet in van een projectmanager die al een account heeft. Heeft een projectmanager uit de lijst nog geen
-- account, dan kan een nieuwe collega met dezelfde voornaam wel als projectmanager plannen: houd de lijst dus bij
-- (README, stap 11).

comment on column public.planning.van_mt is 'Het MT of een projectmanager maakte of wijzigde dit blok het laatst: dan kan alleen het MT of een projectmanager het nog wijzigen. Vult de database in.';

-- Ben ik projectmanager? Mijn voornaam (zonder hoofdletters) is die van een naam in de lijst PM, en geen ander profiel
-- heeft die voornaam. Staat er geen lijst PM in de instellingen, dan de standaardlijst van de app (MENSEN.pm in
-- app/lib/fasen.ts), want die toont de app dan ook.
create or replace function public.planning_pm() returns boolean
language sql stable security definer set search_path = public as $$
  with ik as (
    select lower((regexp_split_to_array(trim(naam), '\s+'))[1]) as voornaam
    from public.profielen
    where id = auth.uid() and nullif(trim(naam), '') is not null
  ),
  lijst as (
    select coalesce(
      (select i.waarde -> 'rollen' -> 'pm' from public.instellingen i
       where i.sleutel = 'mensen' and jsonb_typeof(i.waarde -> 'rollen' -> 'pm') = 'array'),
      '["Benno","Carlo","Dimitry","Michiel","Patrick"]'::jsonb
    ) as namen
  )
  select exists (
    select 1 from ik, lijst, jsonb_array_elements_text(lijst.namen) n
    where nullif(trim(n), '') is not null
      and lower((regexp_split_to_array(trim(n), '\s+'))[1]) = ik.voornaam
      and not exists (
        select 1 from public.profielen q
        where q.id <> auth.uid() and nullif(trim(q.naam), '') is not null
          and lower((regexp_split_to_array(trim(q.naam), '\s+'))[1]) = ik.voornaam
      )
  )
$$;
revoke execute on function public.planning_pm() from public, anon;
grant execute on function public.planning_pm() to authenticated, service_role;

-- Plan ik overal, zoals het MT? Het MT, en een medewerker die projectmanager is.
create or replace function public.plant_overal() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_mt() or (public.is_medewerker() and public.planning_pm())
$$;
revoke execute on function public.plant_overal() from public, anon;
grant execute on function public.plant_overal() to authenticated, service_role;

-- Zoals in 20261211120000_planning_zelf.sql, met plant_overal() in plaats van is_mt().
create or replace function public.planning_bijwerken() returns trigger
language plpgsql set search_path = public as $$
declare
  n int;
  s int;
begin
  new.persoon := trim(new.persoon);
  new.notitie := nullif(trim(new.notitie), '');
  n := greatest(new.van_uur + new.uren - 1, 0) / 8;
  new.tot := new.van + (n / 5) * 7 + (n % 5)
    + case when extract(isodow from new.van)::int + (n % 5) > 5 then 2 else 0 end;
  new.gewijzigd_door := public.wie();
  new.gewijzigd_op := now();
  if public.plant_overal() then
    new.van_mt := true;
  elsif auth.uid() is not null then
    new.van_mt := false;
    perform pg_advisory_xact_lock(hashtext('planning ' || new.persoon));
    s := public.planning_moment(new.van, new.van_uur);
    if exists (
      select 1 from public.planning p
      where p.persoon = new.persoon and p.id <> new.id
        and public.planning_moment(p.van, p.van_uur) < s + new.uren
        and public.planning_moment(p.van, p.van_uur) + p.uren > s
    ) then
      raise exception 'Daar staat al iets in de planning. Kies een open plek.';
    end if;
  end if;
  return new;
end $$;

-- Het MT en de projectmanagers plannen alles. Een medewerker plant bij zichzelf, alleen projecten, en wijzigt of
-- haalt alleen weg wat hij zelf plande en het MT of een projectmanager niet meer aanraakte.
drop policy planning_maken on public.planning;
drop policy planning_wijzigen on public.planning;
drop policy planning_weghalen on public.planning;
create policy planning_maken on public.planning for insert to authenticated
  with check (public.plant_overal() or (public.is_medewerker() and project_id is not null and public.planning_ik(persoon)));
create policy planning_wijzigen on public.planning for update to authenticated
  using (public.plant_overal() or (public.is_medewerker() and not van_mt and public.planning_ik(persoon)))
  with check (public.plant_overal() or (public.is_medewerker() and project_id is not null and public.planning_ik(persoon)));
create policy planning_weghalen on public.planning for delete to authenticated
  using (public.plant_overal() or (public.is_medewerker() and not van_mt and public.planning_ik(persoon)));

-- Zoals in 20261211120000_planning_zelf.sql, met plant_overal() in plaats van is_mt().
create or replace function public.planning_wijzigen(bewaar jsonb, weg uuid[]) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_medewerker() then
    raise exception 'Alleen medewerkers plannen.' using errcode = '42501';
  end if;
  if not public.plant_overal() and exists (
    select 1 from public.planning where id = any(coalesce(weg, '{}')) and (van_mt or not public.planning_ik(persoon))
  ) then
    raise exception 'Wat het MT of een projectmanager plande, kan alleen het MT of een projectmanager wijzigen.' using errcode = '42501';
  end if;
  delete from public.planning where id = any(coalesce(weg, '{}'));
  insert into public.planning (id, persoon, project_id, van, van_uur, uren, notitie)
  select id, persoon, project_id, van, van_uur, uren, notitie
  from jsonb_populate_recordset(null::public.planning, coalesce(bewaar, '[]'))
  on conflict (id) do update set persoon = excluded.persoon, project_id = excluded.project_id, van = excluded.van,
    van_uur = excluded.van_uur, uren = excluded.uren, notitie = excluded.notitie;
end $$;
