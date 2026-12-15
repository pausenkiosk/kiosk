-- Stufe 21: Antwort auf Wünsche.
-- Der Betreiber antwortet auf einen Wunsch mit „Gibt es jetzt“ oder „Leider nicht“ und einem vorgefertigten,
-- änderbaren Text. Alle, die sich das gewünscht haben, sehen die Antwort einmal in ihrer App.
-- Der Betreiber sieht weiterhin nicht, wer sich etwas gewünscht hat.

alter table wishes add column if not exists antwort text check (antwort in ('ja', 'nein'));
alter table wishes add column if not exists antwort_text text;
alter table wishes add column if not exists antwort_at timestamptz;
alter table wish_votes add column if not exists gelesen boolean not null default false;

-- Verwalter: antworten (p_ja true = gibt es jetzt, false = leider nicht). Der Wunsch ist danach erledigt.
create or replace function a_wish_answer(p_wish uuid, p_ja boolean, p_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'nicht erlaubt'; end if;
  update wishes set done = true, antwort = case when p_ja then 'ja' else 'nein' end,
    antwort_text = left(nullif(trim(p_text), ''), 400), antwort_at = now()
    where id = p_wish;
end $$;

-- Kollege: ungelesene Antworten auf eigene Wünsche der letzten 30 Tage.
create or replace function k_wish_news(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'text', w.text, 'ja', w.antwort = 'ja', 'nachricht', w.antwort_text)
    order by w.antwort_at), '[]'::jsonb)
  from wishes w join wish_votes v on v.wish_id = w.id
  where v.person_id = k_person(p_token) and not v.gelesen and w.antwort is not null and w.antwort_at > now() - interval '30 days';
$$;

-- Kollege: Antwort gelesen.
create or replace function k_wish_seen(p_token text, p_wish uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token);
begin
  if pid is null then return; end if;
  update wish_votes set gelesen = true where wish_id = p_wish and person_id = pid;
end $$;

revoke execute on function a_wish_answer(uuid, boolean, text), k_wish_news(text), k_wish_seen(text, uuid) from public;
grant execute on function a_wish_answer(uuid, boolean, text) to authenticated;
grant execute on function k_wish_news(text), k_wish_seen(text, uuid) to anon, authenticated;

-- Wer sich etwas gewünscht hat, bleibt auch technisch verborgen: Die Verwaltung liest wish_votes nicht mehr direkt,
-- sondern bekommt über a_wishes nur die Anzahl der Stimmen je offenem Wunsch.
drop policy if exists adm on wish_votes;
revoke all on wish_votes from anon, authenticated;

create or replace function a_wishes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'nicht erlaubt'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'text', w.text, 'created_at', w.created_at,
    'n', (select count(*) from wish_votes v where v.wish_id = w.id)) order by w.created_at)
    from wishes w where not w.done), '[]'::jsonb);
end $$;
revoke execute on function a_wishes() from public;
grant execute on function a_wishes() to authenticated;
