-- Planning (beslissing 57): wie zelf op Planning staat, zet bij zichzelf projecten in de open plekken; wat het MT plande,
-- blijft van het MT. van_mt zegt of het MT een blok het laatst maakte of wijzigde: zo'n blok kan alleen het MT nog
-- wijzigen. Wie je op Planning bent, volgt je voornaam, zoals de app je eigen rij markeert; alleen als niemand anders
-- met een account dezelfde voornaam heeft (wie zijn naam zelf kiest, neemt zo geen rij van een ander over).

alter table public.planning add column van_mt boolean not null default true;
comment on column public.planning.van_mt is 'Het MT maakte of wijzigde dit blok het laatst: dan kan alleen het MT het nog wijzigen. Vult de database in.';

-- Ben ik deze persoon op Planning? De naam staat precies zo in de lijst (Instellingen → Mensen → Planning), heeft
-- dezelfde voornaam (zonder hoofdletters) als mijn profiel, en geen ander profiel heeft die voornaam.
create or replace function public.planning_ik(persoon text) returns boolean
language sql stable security definer set search_path = public as $$
  with ik as (
    select lower((regexp_split_to_array(trim(naam), '\s+'))[1]) as voornaam
    from public.profielen
    where id = auth.uid() and nullif(trim(naam), '') is not null
  )
  select exists (
    select 1 from ik
    where ik.voornaam = lower((regexp_split_to_array(trim(persoon), '\s+'))[1])
      and exists (
        select 1 from public.instellingen i,
          jsonb_array_elements_text(case when jsonb_typeof(i.waarde -> 'planning') = 'array' then i.waarde -> 'planning' else '[]'::jsonb end) n
        where i.sleutel = 'mensen' and n = trim(persoon)
      )
      and not exists (
        select 1 from public.profielen q
        where q.id <> auth.uid() and nullif(trim(q.naam), '') is not null
          and lower((regexp_split_to_array(trim(q.naam), '\s+'))[1]) = ik.voornaam
      )
  )
$$;
revoke execute on function public.planning_ik(text) from public, anon;
grant execute on function public.planning_ik(text) to authenticated, service_role;

-- Een moment op de as van de app (moment in app/lib/inplannen.ts): werkdag × 8 + uur; maandag 1 januari 2024 is
-- werkdag 0 en het weekend telt niet.
create or replace function public.planning_moment(dag date, uur int) returns int
language sql immutable set search_path = public as $$
  select ((floor((dag - date '2024-01-01') / 7.0)::int * 5) + extract(isodow from dag)::int - 1) * 8 + uur
$$;
revoke execute on function public.planning_moment(date, int) from public, anon;
grant execute on function public.planning_moment(date, int) to authenticated, service_role;

-- Zoals in 20261209120000_planning.sql, en: wie het blok het laatst schreef. Wie niet in het MT zit, plant alleen in
-- de open plekken: het blok mag niets anders van die persoon raken. (Het MT mag tussendoor even overlappen: bij
-- tussenvoegen schuiven blokken één voor één op.) Het slot per persoon laat twee gelijktijdige opslagen na elkaar
-- kijken, zodat ze niet allebei dezelfde open plek pakken.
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
  if public.is_mt() then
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

-- Het MT plant alles. Een medewerker plant bij zichzelf, alleen projecten (afwezig zet het MT), en wijzigt of haalt
-- alleen weg wat hij zelf plande en het MT niet meer aanraakte.
drop policy planning_maken on public.planning;
drop policy planning_wijzigen on public.planning;
drop policy planning_weghalen on public.planning;
create policy planning_maken on public.planning for insert to authenticated
  with check (public.is_mt() or (public.is_medewerker() and project_id is not null and public.planning_ik(persoon)));
create policy planning_wijzigen on public.planning for update to authenticated
  using (public.is_mt() or (public.is_medewerker() and not van_mt and public.planning_ik(persoon)))
  with check (public.is_mt() or (public.is_medewerker() and project_id is not null and public.planning_ik(persoon)));
create policy planning_weghalen on public.planning for delete to authenticated
  using (public.is_mt() or (public.is_medewerker() and not van_mt and public.planning_ik(persoon)));

-- Een wijziging in één keer, nu ook voor medewerkers (de rechten hierboven bepalen wat mag). Weghalen wat je niet mag,
-- zou stil niets doen: dan een fout, zodat de app het scherm terugzet.
create or replace function public.planning_wijzigen(bewaar jsonb, weg uuid[]) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_medewerker() then
    raise exception 'Alleen medewerkers plannen.' using errcode = '42501';
  end if;
  if not public.is_mt() and exists (
    select 1 from public.planning where id = any(coalesce(weg, '{}')) and (van_mt or not public.planning_ik(persoon))
  ) then
    raise exception 'Wat het MT plande, kan alleen het MT wijzigen.' using errcode = '42501';
  end if;
  delete from public.planning where id = any(coalesce(weg, '{}'));
  insert into public.planning (id, persoon, project_id, van, van_uur, uren, notitie)
  select id, persoon, project_id, van, van_uur, uren, notitie
  from jsonb_populate_recordset(null::public.planning, coalesce(bewaar, '[]'))
  on conflict (id) do update set persoon = excluded.persoon, project_id = excluded.project_id, van = excluded.van,
    van_uur = excluded.van_uur, uren = excluded.uren, notitie = excluded.notitie;
end $$;
