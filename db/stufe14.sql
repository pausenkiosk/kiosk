-- ---------- Ausbaustufe 14: Adventskalender in Runden ----------
-- settings.advent_runde_ab (Datum): ab diesem Tag kann jeder wieder einmal gewinnen.
-- Ohne Eintrag gilt die alte Regel (höchstens zwei, der zweite erst ab der Mitte).

create or replace function k_advent(pid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare von date; bis date; wins int; pr products; mitte date; r numeric; gm text; runde date;
begin
  begin
  von := (select value::date from settings where key = 'advent_von');
  bis := (select value::date from settings where key = 'advent_bis');
  if von is null or today() < von or today() > bis then return null; end if;
  perform pg_advisory_xact_lock(hashtext('advent'));
  if exists (select 1 from advent_wins where day = today()) then return jsonb_build_object('tag', today() - von + 1, 'gewonnen', false); end if;
  if not coalesce((select advent from persons where id = pid), true) then return jsonb_build_object('tag', today() - von + 1, 'gewonnen', false); end if;
  runde := (select value::date from settings where key = 'advent_runde_ab');
  if runde is not null then
    -- neue Runde: jeder kann wieder einmal gewinnen, gezählt werden nur Gewinne seit Rundenbeginn
    select count(*) into wins from advent_wins where person_id = pid and day >= runde;
    if wins >= 1 then return jsonb_build_object('tag', today() - von + 1, 'gewonnen', false); end if;
  else
    select count(*) into wins from advent_wins where person_id = pid;
    mitte := von + ((bis - von) / 2);
    if wins >= 2 or (wins = 1 and today() < mitte) then return jsonb_build_object('tag', today() - von + 1, 'gewonnen', false); end if;
  end if;
  r := random();
  with g as (
    select e->>'match' m, (e->>'w')::numeric w
      from jsonb_array_elements(coalesce((select value::jsonb from settings where key = 'advent_pool'), '[]'::jsonb)) e
     where (e->>'w')::numeric > 0
       and exists (select 1 from products p where p.name ilike e->>'match' and p.stock > 0
                   and not exists (select 1 from purchase_items i where i.product_id = p.id and not i.mhd_done and i.mhd < today()))),
  c as (select m, sum(w) over (order by m) cw, sum(w) over () tw from g)
  select m into gm from c where cw >= r * tw order by cw limit 1;
  if gm is null then return jsonb_build_object('tag', today() - von + 1, 'gewonnen', false); end if;
  select p.* into pr from products p
   where p.name ilike gm and p.stock > 0
     and not exists (select 1 from purchase_items i where i.product_id = p.id and not i.mhd_done and i.mhd < today())
   order by (select min(i.mhd) from purchase_items i where i.product_id = p.id and not i.mhd_done) nulls last, p.name
   limit 1 for update;
  if not found then return jsonb_build_object('tag', today() - von + 1, 'gewonnen', false); end if;
  insert into advent_wins(day, person_id, product_id) values (today(), pid, pr.id);
  insert into sales(product_id, qty, cents, kind, at) values (pr.id, 1, coalesce(pr.cost_cents, pr.price_cents), 'verlust', now());
  update products set stock = stock - 1 where id = pr.id;
  insert into alerts(text) values ('Adventskalender: ' || (select vorname from persons where id = pid) || ' hat heute ' || pr.name || ' gewonnen');
  -- Mitteilung ans Handy ohne Namen; wer gewonnen hat, steht auf der Startseite der Verwaltung
  perform k_notify('Adventskalender: heute gewonnen', 'Gewinn: ' || pr.name || '. Wer gewonnen hat, steht auf der Startseite der Kiosk-App.');
  return jsonb_build_object('tag', today() - von + 1, 'gewonnen', true, 'produkt', pr.name);
  exception when others then
    return null;  -- z. B. fehlerhafte Gewinnliste: dann heute kein Gewinn, der Kauf bleibt gültig
  end;
end $$;
