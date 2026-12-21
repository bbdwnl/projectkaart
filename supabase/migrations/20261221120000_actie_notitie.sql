-- Een notitie bij een actie uit het overleg (beslissing 68): hoe het ermee staat, of wat je erbij wilt onthouden.
-- Hoogstens één per actie en niet verplicht; geen notitie is leeg (null), nooit een lege tekst. De rechten zijn die van
-- de actie zelf: iedere medewerker leest en wijzigt.
alter table public.acties
  add column notitie text check (notitie is null or (notitie ~ '[^[:space:]]' and length(notitie) <= 2000));
comment on column public.acties.notitie is 'Notitie bij de actie, niet verplicht (beslissing 68).';
