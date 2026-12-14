-- Instellingen → Accounts (beslissing 60): het MT ziet wie er een account heeft (naam en e-mailadres) en verbetert een
-- naam met een typefout. Die naam koppelt een account op voornaam aan de lijsten Planning en Projectmanager
-- (beslissingen 57 en 59): een typefout kost iemand zijn plek op Planning.
--
-- Alleen de naam: de grant op profielen laat authenticated alleen de kolom naam wijzigen, dus rol en e-mailadres
-- blijven buiten bereik. naam_uniek blijft gelden (uniek zonder op hoofdletters te letten).
--
-- Drie grenzen:
-- - Niet de eigen naam. Die staat vast sinds 20261028130000_beveiliging.sql, zodat niemand even onder andermans naam
--   aftekent en hem dan terugzet; een typefout in je eigen naam verbetert een ander van het MT.
-- - Niet leeg maken: dan zou de app de persoon bij de volgende inlog opnieuw om een naam vragen.
-- - Niet voor wie nog geen naam heeft: die kiest hem zelf bij de eerste inlog (zo'n profiel kan ook van een verkeerd
--   getypt adres zijn waar alleen een inloglink naartoe ging).
create policy profielen_naam_mt on public.profielen for update to authenticated
  using (public.is_mt() and id <> auth.uid() and naam is not null)
  with check (public.is_mt() and id <> auth.uid() and naam is not null);
