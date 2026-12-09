-- ---------- Ausbaustufe 17: Adventstür nicht mehr per „Rückgängig“ austricksen ----------
-- Bisher: kaufen, Gewinn sehen (oder Niete), Kauf zurücknehmen. Jetzt öffnet nur der erste Kauf des Tages die Tür,
-- und genau dieser Kauf lässt sich danach nicht mehr selbst zurücknehmen (der Betreiber kann weiterhin korrigieren).
alter table ledger add column if not exists advent boolean not null default false;

-- Öffnet heute noch eine Tür? (Saison läuft, Person nimmt teil, heute noch kein Türkauf)
create or replace function k_tuer_offen(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select today() between (select value::date from settings where key = 'advent_von') and (select value::date from settings where key = 'advent_bis')
     and coalesce((select advent from persons where id = pid), true)
     and not exists (select 1 from ledger where person_id = pid and day = today() and advent)
$$;

-- Tür öffnen für den Kauf mit sale p_sale: markiert die Buchung, dann Ziehung
create or replace function k_tuer(pid uuid, p_sale uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(k_tuer_offen(pid), false) then return null; end if;
  update ledger set advent = true where person_id = pid and sale_id = p_sale;
  return k_advent(pid);
end $$;
revoke execute on function k_tuer_offen(uuid), k_tuer(uuid, uuid) from public, anon, authenticated;

create or replace function k_buy(p_token text, p_product uuid, p_qty int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token); c int; sid uuid;
begin
  if pid is null then return jsonb_build_object('ok', false, 'err', 'sitzung'); end if;
  perform k_cleanup();
  if not exists (select 1 from persons where id = pid and consent_at is not null) then
    return jsonb_build_object('ok', false, 'err', 'einwilligung'); end if;
  if p_qty < 1 or p_qty > 10 then return jsonb_build_object('ok', false, 'err', 'menge'); end if;
  c := k_buy_one(pid, p_product, p_qty);
  if c is null then return jsonb_build_object('ok', false, 'err', 'produkt'); end if;
  select sale_id into sid from ledger where person_id = pid and kind = 'kauf' and ts = now() order by ts desc limit 1;
  return jsonb_build_object('ok', true, 'advent', k_tuer(pid, sid));
end $$;

create or replace function k_buy_bar(p_token text, p_product uuid, p_qty int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token); pr products; sid uuid; c int;
begin
  if pid is null then return jsonb_build_object('ok', false, 'err', 'sitzung'); end if;
  perform k_cleanup();
  if not exists (select 1 from persons where id = pid and consent_at is not null) then
    return jsonb_build_object('ok', false, 'err', 'einwilligung'); end if;
  if p_qty < 1 or p_qty > 10 then return jsonb_build_object('ok', false, 'err', 'menge'); end if;
  select * into pr from products where id = p_product and active for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'produkt'); end if;
  c := coalesce(pr.sale_cents, pr.price_cents) * p_qty;
  insert into sales(product_id, qty, cents, kind) values (pr.id, p_qty, c, 'bar') returning id into sid;
  insert into ledger(person_id, day, amount_cents, kind, sale_id, ts, item)
    values (pid, today(), 0, 'bar', sid, now(),
            case when (select verlauf from persons where id = pid) then p_qty || ' × ' || pr.name end);
  update products set stock = greatest(stock - p_qty, 0) where id = pr.id;
  return jsonb_build_object('ok', true, 'cents', c, 'advent', k_tuer(pid, sid));
end $$;

create or replace function k_undo(p_token text, p_entry uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token); l ledger; s sales;
begin
  select * into l from ledger where id = p_entry and person_id = pid and kind in ('kauf', 'bar') and not advent
    and ts > now() - interval '1 minute' and sale_id is not null for update;
  if not found then return jsonb_build_object('ok', false); end if;
  delete from sales where id = l.sale_id returning * into s;
  if found then update products set stock = stock + s.qty where id = s.product_id; end if;
  delete from ledger where id = l.id;
  return jsonb_build_object('ok', true);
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
    'verlauf_gefragt', (select verlauf_gefragt from persons where id = pid),
    'tuer_offen', k_tuer_offen(pid),
    'saldo', coalesce((select sum(amount_cents) from ledger where person_id = pid), 0),
    'entries', coalesce((select jsonb_agg(e) from (
        select jsonb_build_object('id', l.id, 'day', l.day, 'kind', l.kind, 'undo', l.ts > now() - interval '1 minute' and not l.advent, 'tuer', l.advent, 'item', l.item,
          'cents', case when l.kind = 'bar' then coalesce((select s.cents from sales s where s.id = l.sale_id), 0) else l.amount_cents end) e
        from ledger l where l.person_id = pid order by l.day desc, l.ts desc nulls last limit 30) x), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'cat', category,
        'cents', coalesce(sale_cents, price_cents), 'normal', price_cents, 'sale', sale_cents is not null, 'stock', stock)
        order by category, name) from products where active), '[]'::jsonb));
end $$;

-- Zurücknehmen nur noch 1 Minute; die Zuordnung Kauf–Produkt wird entsprechend früher gelöscht.
create or replace function k_cleanup() returns void language sql security definer set search_path = public as
$$ update ledger set sale_id = null, ts = null where ts < now() - interval '1 minute';
   delete from sessions where expires < now();
   update deliveries set office = null, items = null where status in ('neu', 'unterwegs') and created_at < now() - interval '2 days';
   delete from deliveries where created_at < now() - interval '30 days';
   delete from advent_wins where day < current_date - 60; $$;
