-- Stufe 20: Verwaltung plus.
-- 1. Erinnerung an offene Beträge: Der Verwalter setzt persons.erinnert_am, der Kollege sieht in seiner App einen
--    freundlichen Hinweis, solange etwas offen ist. Andere Kollegen sehen davon nichts.
-- 2. Barcode je Produkt (optional, eindeutig).
-- 3. Wochenbericht freitags über ntfy (ohne Namen), abschaltbar über settings.wochenbericht = '0'.

alter table persons add column if not exists erinnert_am timestamptz;
grant select (erinnert_am) on persons to authenticated;
alter table products add column if not exists barcode text;
create unique index if not exists products_barcode_uq on products(barcode) where barcode is not null;

insert into settings values ('erinnern_ab', '1000') on conflict do nothing;   -- Cent
insert into settings values ('erinnern_tage', '14') on conflict do nothing;   -- Tage seit der letzten Zahlung
insert into settings values ('wochenbericht', '1') on conflict do nothing;

-- Verwalter: Erinnerung setzen (p_an = true) oder zurücknehmen.
create or replace function a_erinnern(p_person uuid, p_an boolean default true) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare t timestamptz := case when p_an then now() end;
begin
  if not is_admin() then raise exception 'nicht erlaubt'; end if;
  update persons set erinnert_am = t where id = p_person;
  return t;
end $$;

-- Kollege: Hinweis nur für sich selbst, nur solange etwas offen ist und höchstens 30 Tage lang.
create or replace function k_hinweis(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare pid uuid := k_person(p_token); am timestamptz; offen int;
begin
  if pid is null then return null; end if;
  select erinnert_am into am from persons where id = pid;
  if am is null or am < now() - interval '30 days' then return null; end if;
  select coalesce(sum(amount_cents), 0) into offen from ledger where person_id = pid;
  if offen <= 0 then return null; end if;
  return jsonb_build_object('am', am, 'offen', offen);
end $$;

-- Wochenbericht der letzten 7 Tage an den Betreiber (ntfy). Keine Namen.
create or replace function k_wochenbericht(p_test boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare umsatz int; stueck int; best text; leer int; knapp int; offen int; txt text;
begin
  if not p_test and coalesce((select value from settings where key = 'wochenbericht'), '1') = '0' then return null; end if;
  select coalesce(sum(cents), 0), coalesce(sum(qty), 0) into umsatz, stueck from sales where at >= now() - interval '7 days' and kind <> 'verlust';
  select p.name into best from sales s join products p on p.id = s.product_id
    where s.at >= now() - interval '7 days' and s.kind <> 'verlust' group by p.name order by sum(s.qty) desc limit 1;
  select count(*) filter (where stock <= 0), count(*) filter (where stock between 1 and 3) into leer, knapp from products where active;
  select coalesce(sum(x.s), 0) into offen from (select sum(amount_cents) s from ledger group by person_id having sum(amount_cents) > 0) x;
  txt := format('Umsatz 7 Tage: %s € (%s Stück)', replace(to_char(umsatz / 100.0, 'FM999990.00'), '.', ','), stueck)
    || coalesce(E'\nBestseller: ' || best, '')
    || format(E'\nLeer: %s · knapp (1–3 Stück): %s', leer, knapp)
    || format(E'\nOffene Schuldscheine: %s €', replace(to_char(offen / 100.0, 'FM999990.00'), '.', ','));
  perform k_notify('Kiosk: Wochenbericht', txt);
  return txt;
end $$;

create or replace function a_wochenbericht() returns text
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'nicht erlaubt'; end if;
  return k_wochenbericht(true);
end $$;

revoke execute on function a_erinnern(uuid, boolean), k_hinweis(text), k_wochenbericht(boolean), a_wochenbericht() from public;
grant execute on function k_hinweis(text) to anon, authenticated;
grant execute on function a_erinnern(uuid, boolean), a_wochenbericht() to authenticated;

-- Freitags 13 Uhr UTC (14 Uhr Winterzeit, 15 Uhr Sommerzeit).
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('kiosk-wochenbericht', '0 13 * * 5', 'select public.k_wochenbericht()');
exception when others then
  raise notice 'pg_cron nicht verfügbar: %', sqlerrm;
end $$;
