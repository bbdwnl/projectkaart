-- Koppelen (beslissing 61): elke naam op de lijsten Planning en Projectmanager (Instellingen → Mensen) hoort bij één
-- account, dat het MT kiest onder Instellingen → Accounts. Tot nu toe koppelde de voornaam: wie zich bij de eerste
-- inlog "N. Starmans" noemde, vond zijn rij "Nuria" niet terug. De naam op de lijst blijft wat hij is (de planning
-- hangt eraan); de koppeling zegt van wie hij is.
--
-- De rechten op Planning volgen nu alleen de koppeling, niet meer de voornaam (beslissingen 57 en 59). Wie zelf een
-- naam kiest, krijgt daarmee geen rij of projectmanagersrechten, en het MT verbetert een naam (beslissing 60) zonder
-- dat er op Planning iets verschuift. Wat nu op voornaam gekoppeld is, neemt deze migratie over (onderaan), zodat
-- niemand bij de uitrol iets kwijtraakt.

create table public.naamkoppelingen (
  naam text primary key check (naam = trim(naam) and length(naam) between 1 and 120),
  profiel_id uuid not null references public.profielen (id) on delete cascade,
  gewijzigd_door text,
  gewijzigd_op timestamptz not null default now()
);
comment on table public.naamkoppelingen is 'Van wie een naam op de lijsten Planning en Projectmanager is (Instellingen → Accounts, alleen het MT). Geeft de rechten op Planning: planning_ik() en planning_pm().';
create index naamkoppelingen_profiel on public.naamkoppelingen (profiel_id);

-- Wie en wanneer, zoals bij de instellingen: de database vult het in.
create trigger naamkoppelingen_bijwerken before insert or update on public.naamkoppelingen
  for each row execute function public.instelling_bijwerken();

alter table public.naamkoppelingen enable row level security;
create policy naamkoppelingen_lezen on public.naamkoppelingen for select to authenticated using (public.is_medewerker());
create policy naamkoppelingen_maken on public.naamkoppelingen for insert to authenticated with check (public.is_mt());
create policy naamkoppelingen_wijzigen on public.naamkoppelingen for update to authenticated using (public.is_mt()) with check (public.is_mt());
create policy naamkoppelingen_weghalen on public.naamkoppelingen for delete to authenticated using (public.is_mt());

-- Is deze rij op Planning van mij? De naam staat in de lijst Planning en het MT koppelde hem aan mijn account.
create or replace function public.planning_ik(persoon text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.naamkoppelingen k
    where k.naam = trim(persoon) and k.profiel_id = auth.uid()
      and exists (
        select 1 from public.instellingen i,
          jsonb_array_elements_text(case when jsonb_typeof(i.waarde -> 'planning') = 'array' then i.waarde -> 'planning' else '[]'::jsonb end) n
        where i.sleutel = 'mensen' and trim(n) = k.naam
      )
  )
$$;

-- Ben ik projectmanager? Een naam uit de lijst PM is aan mijn account gekoppeld. Staat er geen lijst PM in de
-- instellingen, dan de standaardlijst van de app (MENSEN.pm in app/lib/fasen.ts), want die toont de app dan ook.
create or replace function public.planning_pm() returns boolean
language sql stable security definer set search_path = public as $$
  with lijst as (
    select coalesce(
      (select i.waarde -> 'rollen' -> 'pm' from public.instellingen i
       where i.sleutel = 'mensen' and jsonb_typeof(i.waarde -> 'rollen' -> 'pm') = 'array'),
      '["Benno","Carlo","Dimitry","Michiel","Patrick"]'::jsonb
    ) as namen
  )
  select exists (
    select 1 from lijst, jsonb_array_elements_text(lijst.namen) n, public.naamkoppelingen k
    where k.naam = trim(n) and k.profiel_id = auth.uid()
  )
$$;

-- Overnemen wat nu op voornaam gekoppeld is: een naam van de lijsten hoort bij het account met dezelfde voornaam
-- (zonder op hoofdletters te letten), als geen ander account die voornaam heeft. Precies de oude regel.
-- begin overnemen
insert into public.naamkoppelingen (naam, profiel_id)
select l.naam, p.id
from (
  select trim(n) as naam from public.instellingen i,
    jsonb_array_elements_text(case when jsonb_typeof(i.waarde -> 'planning') = 'array' then i.waarde -> 'planning' else '[]'::jsonb end) n
  where i.sleutel = 'mensen'
  union
  select trim(n) from jsonb_array_elements_text(coalesce(
    (select i.waarde -> 'rollen' -> 'pm' from public.instellingen i
     where i.sleutel = 'mensen' and jsonb_typeof(i.waarde -> 'rollen' -> 'pm') = 'array'),
    '["Benno","Carlo","Dimitry","Michiel","Patrick"]'::jsonb)) n
) l
join public.profielen p on nullif(trim(p.naam), '') is not null
  and lower((regexp_split_to_array(trim(p.naam), '\s+'))[1]) = lower((regexp_split_to_array(l.naam, '\s+'))[1])
where length(l.naam) between 1 and 120
  and not exists (
    select 1 from public.profielen q
    where q.id <> p.id and nullif(trim(q.naam), '') is not null
      and lower((regexp_split_to_array(trim(q.naam), '\s+'))[1]) = lower((regexp_split_to_array(l.naam, '\s+'))[1])
  )
on conflict (naam) do nothing;
-- eind overnemen
