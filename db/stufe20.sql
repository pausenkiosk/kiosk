-- Stufe 20: Verwaltung plus.
-- 1. Barcode je Produkt (optional, eindeutig).
-- 2. Wochenbericht freitags über ntfy (ohne Namen), abschaltbar über settings.wochenbericht = '0'.

-- Erinnerungen an offene Beträge sind nicht gewollt: Reste aus einem frühen Entwurf entfernen (falls vorhanden).
drop function if exists a_erinnern(uuid, boolean);
drop function if exists k_hinweis(text);
alter table persons drop column if exists erinnert_am;
delete from settings where key in ('erinnern_ab', 'erinnern_tage');

alter table products add column if not exists barcode text;
create unique index if not exists products_barcode_uq on products(barcode) where barcode is not null;

insert into settings values ('wochenbericht', '1') on conflict do nothing;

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

revoke execute on function k_wochenbericht(boolean), a_wochenbericht() from public;
grant execute on function a_wochenbericht() to authenticated;

-- Freitags 13 Uhr UTC (14 Uhr Winterzeit, 15 Uhr Sommerzeit).
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('kiosk-wochenbericht', '0 13 * * 5', 'select public.k_wochenbericht()');
exception when others then
  raise notice 'pg_cron nicht verfügbar: %', sqlerrm;
end $$;
