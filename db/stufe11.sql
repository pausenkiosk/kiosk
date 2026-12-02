-- ---------- Ausbaustufe 11: Adventsgewinne im eigenen Bereich, „Abgeholt“ bestätigen ----------
-- Der Bestand wird wie bisher schon beim Gewinn um 1 verringert (Verlust zum Einkaufspreis).
-- abgeholt_at zeigt dem Betreiber nur, dass der Gewinn mitgenommen wurde.
alter table advent_wins add column if not exists abgeholt_at timestamptz;

create or replace function k_wins(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when k_person(p_token) is null then null else coalesce((
    select jsonb_agg(jsonb_build_object('day', w.day, 'produkt', coalesce(p.name, 'Gewinn'), 'abgeholt', w.abgeholt_at is not null) order by w.day desc)
      from advent_wins w left join products p on p.id = w.product_id
     where w.person_id = k_person(p_token)), '[]'::jsonb) end
$$;

create or replace function k_pickup(p_token text, p_day date) returns boolean
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token);
begin
  if pid is null then return false; end if;
  update advent_wins set abgeholt_at = now() where day = p_day and person_id = pid and abgeholt_at is null;
  return found;
end $$;

revoke execute on function k_wins(text), k_pickup(text, date) from public;
grant execute on function k_wins(text), k_pickup(text, date) to anon, authenticated;
