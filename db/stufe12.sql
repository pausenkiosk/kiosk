-- ---------- Ausbaustufe 12: Kollegen einmal fragen, ob der Produktverlauf an sein soll ----------
alter table persons add column if not exists verlauf_gefragt boolean not null default false;
update persons set verlauf_gefragt = true where verlauf;

create or replace function k_state(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token);
begin
  if pid is null then return null; end if;
  perform k_cleanup();
  return jsonb_build_object(
    'vorname', (select vorname from persons where id = pid),
    'consent', (select consent_at is not null from persons where id = pid),
    'verlauf', (select verlauf from persons where id = pid),
    'verlauf_gefragt', (select verlauf_gefragt from persons where id = pid),
    'saldo', coalesce((select sum(amount_cents) from ledger where person_id = pid), 0),
    'entries', coalesce((select jsonb_agg(e) from (
        select jsonb_build_object('id', id, 'day', day, 'cents', amount_cents, 'kind', kind, 'undo', ts is not null, 'item', item) e
        from ledger where person_id = pid order by day desc, ts desc nulls last limit 30) x), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'cat', category,
        'cents', coalesce(sale_cents, price_cents), 'normal', price_cents, 'sale', sale_cents is not null, 'stock', stock)
        order by category, name) from products where active), '[]'::jsonb));
end $$;

create or replace function k_verlauf(p_token text, p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token);
begin
  if pid is null then return null; end if;
  update persons set verlauf = coalesce(p_on, false), verlauf_gefragt = true where id = pid;
  if not coalesce(p_on, false) then update ledger set item = null where person_id = pid; end if;
  return coalesce(p_on, false);
end $$;
revoke execute on function k_verlauf(text, boolean) from public;
grant execute on function k_verlauf(text, boolean) to anon, authenticated;
