-- ---------- Ausbaustufe 15: Barkauf in der App und Franco-Coins ----------

-- ===== Barkauf =====
-- Wer bar in die Kasse legt, bucht den Kauf trotzdem in der App: Bestand stimmt, Adventskalender läuft mit,
-- der Schuldschein bleibt unberührt (Eintrag mit 0 €, Art 'bar'). Im Kassenabgleich zählt er wie ein Barverkauf.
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
  return jsonb_build_object('ok', true, 'cents', c, 'advent', k_advent(pid));
end $$;
revoke execute on function k_buy_bar(text, uuid, int) from public;
grant execute on function k_buy_bar(text, uuid, int) to anon, authenticated;

-- Rückgängig (5 Minuten) jetzt auch für Barkäufe
create or replace function k_undo(p_token text, p_entry uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token); l ledger; s sales;
begin
  select * into l from ledger where id = p_entry and person_id = pid and kind in ('kauf', 'bar')
    and ts > now() - interval '5 minutes' and sale_id is not null for update;
  if not found then return jsonb_build_object('ok', false); end if;
  delete from sales where id = l.sale_id returning * into s;
  if found then update products set stock = stock + s.qty where id = s.product_id; end if;
  delete from ledger where id = l.id;
  return jsonb_build_object('ok', true);
end $$;

-- k_state: Barkäufe zeigen ihren Betrag (aus sales), zählen aber nicht zum Saldo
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
        select jsonb_build_object('id', l.id, 'day', l.day, 'kind', l.kind, 'undo', l.ts is not null, 'item', l.item,
          'cents', case when l.kind = 'bar' then coalesce((select s.cents from sales s where s.id = l.sale_id), 0) else l.amount_cents end) e
        from ledger l where l.person_id = pid order by l.day desc, l.ts desc nulls last limit 30) x), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'cat', category,
        'cents', coalesce(sale_cents, price_cents), 'normal', price_cents, 'sale', sale_cents is not null, 'stock', stock)
        order by category, name) from products where active), '[]'::jsonb));
end $$;

-- ===== Franco-Coins =====
-- Freiwillig: nur wer „Mitspielen“ tippt, bekommt einen Spielstand. Aussteigen löscht ihn sofort.
-- Coins haben keinen Geldwert und gibt es nie fürs Kaufen, nur fürs Reinschauen, Schuldenfrei-Sein und Glück.
-- Gespeichert wird nur der aktuelle Stand (kein Protokoll, an welchen Tagen jemand da war).
-- Kein Zugriff für die Verwaltung (RLS ohne Regel), nur über die k_fc-Funktionen mit der eigenen Sitzung.
create table if not exists fc_player (
  person_id uuid primary key references persons(id) on delete cascade,
  coins int not null default 0,
  serie int not null default 0,
  last date,                -- letzter Tag mit abgeholter Belohnung (nur der letzte, kein Verlauf)
  boxes int not null default 0,   -- Gratis-Geschenke
  xp int not null default 0,      -- Saisonpass-Punkte der laufenden Saison
  saison text,
  pass_lvl int not null default 0,
  wheel_week text,          -- ISO-Woche des letzten Glücksrads
  quest_day date,           -- Tag des letzten Schuldenfrei-Bonus
  titel text,
  bon text
);
create table if not exists fc_items (
  person_id uuid not null references persons(id) on delete cascade,
  kind text not null,       -- sticker | titel | bon | effekt
  value text not null,
  primary key (person_id, kind, value)
);
alter table fc_player enable row level security;
alter table fc_items enable row level security;

create or replace function fc_saison() returns text language sql stable set search_path = public as $$
  select case when today() between (select value::date from settings where key = 'advent_von')
                               and (select value::date from settings where key = 'advent_bis')
              then 'advent-' || extract(year from today())::int end
$$;

-- Gegenstand geben; doppelt = 10 Coins Trost. Gibt true zurück, wenn neu.
create or replace function fc_give(pid uuid, p_kind text, p_value text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into fc_items values (pid, p_kind, p_value) on conflict do nothing;
  if found then return true; end if;
  update fc_player set coins = coins + 10 where person_id = pid;
  return false;
end $$;

create or replace function fc_sticker(pid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare n text;
begin
  select name into n from products where active order by random() limit 1;
  if n is null then return null; end if;
  perform fc_give(pid, 'sticker', n);
  return n;
end $$;

-- Coins gutschreiben; zählt in der Saison auch für den Saisonpass (alle 50 Punkte eine Stufe, bis 10).
create or replace function fc_gain(pid uuid, n int) returns void
language plpgsql security definer set search_path = public as $$
declare s text := fc_saison(); f fc_player; lv int;
begin
  update fc_player set coins = coins + n where person_id = pid;
  if s is null then return; end if;
  update fc_player set xp = case when saison is distinct from s then n else xp + n end,
                       pass_lvl = case when saison is distinct from s then 0 else pass_lvl end, saison = s
   where person_id = pid returning * into f;
  lv := least(f.xp / 50, 10);
  while f.pass_lvl < lv loop
    f.pass_lvl := f.pass_lvl + 1;
    case f.pass_lvl
      when 1 then perform fc_sticker(pid);
      when 2 then perform fc_give(pid, 'titel', 'Wichtel');
      when 3 then update fc_player set coins = coins + 20 where person_id = pid;
      when 4 then perform fc_give(pid, 'bon', 'tanne');
      when 5 then update fc_player set boxes = boxes + 1 where person_id = pid;
      when 6 then perform fc_sticker(pid);
      when 7 then perform fc_give(pid, 'effekt', 'schnee');
      when 8 then perform fc_give(pid, 'titel', 'Weihnachtself');
      when 9 then update fc_player set boxes = boxes + 1 where person_id = pid;
      else perform fc_give(pid, 'titel', 'Rentier-Legende'); perform fc_give(pid, 'bon', 'gold');
    end case;
  end loop;
  update fc_player set pass_lvl = f.pass_lvl where person_id = pid;
end $$;

create or replace function k_fc(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token); f fc_player; prev date; saldo int;
begin
  if pid is null then return null; end if;
  select * into f from fc_player where person_id = pid;
  if not found then return jsonb_build_object('mitspielen', false); end if;
  prev := case extract(isodow from today()) when 1 then today() - 3 when 7 then today() - 2 when 6 then today() - 1 else today() - 1 end;
  saldo := coalesce((select sum(amount_cents) from ledger where person_id = pid), 0);
  return jsonb_build_object('mitspielen', true, 'coins', f.coins, 'boxes', f.boxes, 'titel', f.titel, 'bon', f.bon,
    'serie', case when f.last = today() or f.last = prev then f.serie else 0 end,
    'heute', coalesce(f.last = today(), false), 'werktag', extract(isodow from today()) < 6,
    'quest', coalesce(f.quest_day = today(), false), 'schuldenfrei', saldo <= 0,
    'rad', f.wheel_week is distinct from to_char(today(), 'IYYY-IW'),
    'saison', fc_saison() is not null,
    'xp', case when f.saison = fc_saison() then f.xp else 0 end,
    'pass', case when f.saison = fc_saison() then f.pass_lvl else 0 end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('k', kind, 'v', value) order by kind, value) from fc_items where person_id = pid), '[]'::jsonb),
    'alle_sticker', coalesce((select jsonb_agg(name order by category, name) from products where active), '[]'::jsonb));
end $$;

create or replace function k_fc_join(p_token text, p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token);
begin
  if pid is null then return null; end if;
  if coalesce(p_on, false) then
    insert into fc_player(person_id, coins) values (pid, 20) on conflict do nothing;  -- 20 Startcoins
  else
    delete from fc_items where person_id = pid; delete from fc_player where person_id = pid;
  end if;
  return coalesce(p_on, false);
end $$;

-- Täglich (Mo–Fr) einmal abholen. Werktags-Serie: 5, 10, 15, 25 Coins, am 5. Tag ein Gratis-Geschenk.
create or replace function k_fc_claim(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token); f fc_player; prev date; tier int; n int;
begin
  if pid is null then return null; end if;
  select * into f from fc_player where person_id = pid for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'nicht_dabei'); end if;
  if extract(isodow from today()) >= 6 then return jsonb_build_object('ok', false, 'err', 'wochenende'); end if;
  if f.last = today() then return jsonb_build_object('ok', false, 'err', 'schon'); end if;
  prev := case extract(isodow from today()) when 1 then today() - 3 else today() - 1 end;
  f.serie := case when f.last = prev then f.serie + 1 else 1 end;
  tier := ((f.serie - 1) % 5) + 1;
  update fc_player set serie = f.serie, last = today() where person_id = pid;
  if tier = 5 then
    update fc_player set boxes = boxes + 1 where person_id = pid;
    perform fc_gain(pid, 0);
    return jsonb_build_object('ok', true, 'serie', f.serie, 'geschenk', true);
  end if;
  n := (array[5, 10, 15, 25])[tier];
  perform fc_gain(pid, n);
  return jsonb_build_object('ok', true, 'serie', f.serie, 'coins', n);
end $$;

-- Tagesaufgabe: Schuldschein ausgeglichen oder Guthaben = 10 Coins, einmal pro Tag
create or replace function k_fc_quest(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token);
begin
  if pid is null then return null; end if;
  if coalesce((select sum(amount_cents) from ledger where person_id = pid), 0) > 0 then return jsonb_build_object('ok', false, 'err', 'offen'); end if;
  update fc_player set quest_day = today() where person_id = pid and quest_day is distinct from today();
  if not found then return jsonb_build_object('ok', false, 'err', 'schon'); end if;
  perform fc_gain(pid, 10);
  return jsonb_build_object('ok', true, 'coins', 10);
end $$;

-- Geschenk öffnen: zuerst Gratis-Geschenke, sonst 50 Coins
create or replace function k_fc_box(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token); f fc_player; r numeric := random() * 100; neu boolean; res jsonb;
begin
  if pid is null then return null; end if;
  select * into f from fc_player where person_id = pid for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'nicht_dabei'); end if;
  if f.boxes > 0 then update fc_player set boxes = boxes - 1 where person_id = pid;
  elsif f.coins >= 50 then update fc_player set coins = coins - 50 where person_id = pid;
  else return jsonb_build_object('ok', false, 'err', 'coins'); end if;
  if r < 40 then
    perform fc_gain(pid, 15); res := jsonb_build_object('stufe', 'gewoehnlich', 'text', '+15 Coins');
  elsif r < 65 then
    res := jsonb_build_object('stufe', 'gewoehnlich', 'text', 'Sammelbild: ' || coalesce(fc_sticker(pid), '–'));
  elsif r < 83 then
    res := jsonb_build_object('v', (array['blau', 'rose', 'mint'])[1 + floor(random() * 3)::int]);
    neu := fc_give(pid, 'bon', res->>'v');
    res := jsonb_build_object('stufe', 'selten', 'text', 'Kassenbon-Farbe ' || initcap(res->>'v'));
  elsif r < 93 then
    neu := fc_give(pid, 'effekt', 'konfetti'); res := jsonb_build_object('stufe', 'episch', 'text', 'Konfetti bei jedem Kauf');
  elsif r < 99 then
    res := jsonb_build_object('v', (array['Pausenprofi', 'Koffeinkönig', 'Riegelritter'])[1 + floor(random() * 3)::int]);
    neu := fc_give(pid, 'titel', res->>'v');
    res := jsonb_build_object('stufe', 'episch', 'text', 'Titel „' || (res->>'v') || '“');
  else
    neu := fc_give(pid, 'titel', 'Snack-Legende'); res := jsonb_build_object('stufe', 'legendaer', 'text', 'Titel „Snack-Legende“');
  end if;
  if neu = false then res := res || jsonb_build_object('doppelt', true); end if;
  return jsonb_build_object('ok', true) || res;
end $$;

-- Glücksrad: einmal pro Kalenderwoche gratis. 8 Felder.
create or replace function k_fc_wheel(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token); i int := floor(random() * 8)::int; txt text; s text;
begin
  if pid is null then return null; end if;
  update fc_player set wheel_week = to_char(today(), 'IYYY-IW') where person_id = pid and wheel_week is distinct from to_char(today(), 'IYYY-IW');
  if not found then return jsonb_build_object('ok', false, 'err', 'schon'); end if;
  case i
    when 0 then perform fc_gain(pid, 5); txt := '+5 Coins';
    when 1 then perform fc_gain(pid, 10); txt := '+10 Coins';
    when 2 then s := fc_sticker(pid); txt := 'Sammelbild: ' || coalesce(s, '–');
    when 3 then perform fc_gain(pid, 20); txt := '+20 Coins';
    when 4 then update fc_player set boxes = boxes + 1 where person_id = pid; txt := 'Ein Gratis-Geschenk';
    when 5 then perform fc_gain(pid, 10); txt := '+10 Coins';
    when 6 then s := fc_sticker(pid); txt := 'Sammelbild: ' || coalesce(s, '–');
    else perform fc_gain(pid, 50); txt := 'Jackpot: +50 Coins';
  end case;
  return jsonb_build_object('ok', true, 'feld', i, 'text', txt);
end $$;

-- Titel oder Bon-Farbe tragen (nur, was man besitzt; leer = ablegen)
create or replace function k_fc_wear(p_token text, p_kind text, p_value text) returns boolean
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token);
begin
  if pid is null or p_kind not in ('titel', 'bon') then return false; end if;
  if nullif(p_value, '') is not null and not exists (select 1 from fc_items where person_id = pid and kind = p_kind and value = p_value) then return false; end if;
  if p_kind = 'titel' then update fc_player set titel = nullif(p_value, '') where person_id = pid;
  else update fc_player set bon = nullif(p_value, '') where person_id = pid; end if;
  return found;
end $$;

revoke execute on function fc_saison(), fc_give(uuid, text, text), fc_sticker(uuid), fc_gain(uuid, int) from public, anon, authenticated;
revoke execute on function k_fc(text), k_fc_join(text, boolean), k_fc_claim(text), k_fc_quest(text), k_fc_box(text), k_fc_wheel(text), k_fc_wear(text, text, text) from public;
grant execute on function k_fc(text), k_fc_join(text, boolean), k_fc_claim(text), k_fc_quest(text), k_fc_box(text), k_fc_wheel(text), k_fc_wear(text, text, text) to anon, authenticated;
