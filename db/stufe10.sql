-- ---------- Ausbaustufe 10: Produktverlauf für Kollegen (freiwillig, pro Person) ----------
-- Die Einwilligung verspricht: gespeichert wird nur Betrag und Tag, nicht das Produkt.
-- Wer es selbst einschaltet, bekommt ab dann zu jedem Kauf „2 × Cola“ im eigenen Verlauf.
-- Ausschalten löscht die gespeicherten Produktangaben dieser Person sofort.
alter table persons add column if not exists verlauf boolean not null default false;
alter table ledger add column if not exists item text;

create or replace function k_buy_one(pid uuid, p_product uuid, p_qty int) returns int
language plpgsql security definer set search_path = public as $$
declare pr products; sid uuid; c int;
begin
  select * into pr from products where id = p_product and active for update;
  if not found then return null; end if;
  c := coalesce(pr.sale_cents, pr.price_cents) * p_qty;
  insert into sales(product_id, qty, cents, kind) values (pr.id, p_qty, c, 'app') returning id into sid;
  insert into ledger(person_id, day, amount_cents, kind, sale_id, ts, item)
    values (pid, today(), c, 'kauf', sid, now(),
            case when (select verlauf from persons where id = pid) then p_qty || ' × ' || pr.name end);
  update products set stock = greatest(stock - p_qty, 0) where id = pr.id;
  return c;
end $$;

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
  update persons set verlauf = coalesce(p_on, false) where id = pid;
  if not coalesce(p_on, false) then update ledger set item = null where person_id = pid; end if;
  return coalesce(p_on, false);
end $$;
revoke execute on function k_verlauf(text, boolean) from public;
grant execute on function k_verlauf(text, boolean) to anon, authenticated;
