-- Stufe 18: Reiter „Spiele“ mit Snake und Bestenliste.
-- Freiwillig: Ein Eintrag entsteht erst, wenn jemand „In die Bestenliste“ bestätigt; „Austragen“ löscht ihn.
-- Gespeichert wird nur der beste Punktestand (gesamt und für die laufende Woche), kein Spielverlauf.
create table if not exists spiel_rekord (
  person_id uuid not null references persons(id) on delete cascade,
  spiel text not null check (spiel in ('snake')),
  best int not null default 0,
  best_at timestamptz,
  woche date,
  best_woche int not null default 0,
  primary key (person_id, spiel));
alter table spiel_rekord enable row level security;

create or replace function k_spiel(p_token text, p_spiel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token); wk date := date_trunc('week', today())::date; me spiel_rekord;
begin
  if pid is null then return null; end if;
  select * into me from spiel_rekord where person_id = pid and spiel = p_spiel;
  return jsonb_build_object(
    'dabei', me.person_id is not null,
    'best', coalesce(me.best, 0),
    'woche_best', case when me.woche = wk then me.best_woche else 0 end,
    'gesamt', coalesce((select jsonb_agg(jsonb_build_object('n', x.vorname, 'p', x.best, 'ich', x.id = pid) order by x.best desc, x.best_at)
      from (select p.id, p.vorname, r.best, r.best_at from spiel_rekord r join persons p on p.id = r.person_id
            where r.spiel = p_spiel and r.best > 0 order by r.best desc, r.best_at limit 10) x), '[]'::jsonb),
    'woche', coalesce((select jsonb_agg(jsonb_build_object('n', x.vorname, 'p', x.best_woche, 'ich', x.id = pid) order by x.best_woche desc)
      from (select p.id, p.vorname, r.best_woche from spiel_rekord r join persons p on p.id = r.person_id
            where r.spiel = p_spiel and r.woche = wk and r.best_woche > 0 order by r.best_woche desc limit 10) x), '[]'::jsonb));
end $$;

-- Punkte melden. Wer noch nicht in der Bestenliste steht, wird nur mit p_beitreten = true eingetragen.
create or replace function k_spiel_punkte(p_token text, p_spiel text, p_punkte int, p_beitreten boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token); wk date := date_trunc('week', today())::date;
begin
  if pid is null or p_spiel not in ('snake') or p_punkte is null or p_punkte < 0 or p_punkte > 10000 then return jsonb_build_object('ok', false); end if;
  if not exists (select 1 from spiel_rekord where person_id = pid and spiel = p_spiel) then
    if not p_beitreten then return jsonb_build_object('ok', false, 'dabei', false); end if;
    insert into spiel_rekord(person_id, spiel) values (pid, p_spiel);
  end if;
  update spiel_rekord set
    best_at = case when p_punkte > best then now() else best_at end,
    best = greatest(best, p_punkte),
    best_woche = case when woche = wk then greatest(best_woche, p_punkte) else p_punkte end,
    woche = wk
  where person_id = pid and spiel = p_spiel;
  return k_spiel(p_token, p_spiel) || jsonb_build_object('ok', true);
end $$;

create or replace function k_spiel_raus(p_token text, p_spiel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token);
begin
  if pid is null then return null; end if;
  delete from spiel_rekord where person_id = pid and spiel = p_spiel;
  return k_spiel(p_token, p_spiel);
end $$;

revoke execute on function k_spiel(text, text), k_spiel_punkte(text, text, int, boolean), k_spiel_raus(text, text) from public;
grant execute on function k_spiel(text, text), k_spiel_punkte(text, text, int, boolean), k_spiel_raus(text, text) to anon, authenticated;
