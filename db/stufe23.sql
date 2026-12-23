-- Ausbaustufe 23: Tage, an denen jeder gewinnt (Adventskalender).
-- settings.advent_alle_tag (Datum): an diesem Tag gewinnt jeder, der etwas kauft, einmal.
-- settings.advent_alle_reihe (JSON-Liste von Namensmustern): Gewinne in dieser Reihenfolge, solange Bestand da ist.
-- Wer den Adventskalender abgeschaltet hat, bleibt draußen. Sonst gelten an dem Tag keine Runden-Grenzen.
alter table advent_wins drop constraint if exists advent_wins_pkey;
create unique index if not exists advent_wins_tag_person on advent_wins(day, person_id);

create or replace function k_advent(pid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare von date; bis date; wins int; pr products; mitte date; r numeric; gm text; runde date; tag int;
begin
  begin
  von := (select value::date from settings where key = 'advent_von');
  bis := (select value::date from settings where key = 'advent_bis');
  if von is null or today() < von or today() > bis then return null; end if;
  tag := today() - von + 1;
  perform pg_advisory_xact_lock(hashtext('advent'));
  if not coalesce((select advent from persons where id = pid), true) then return jsonb_build_object('tag', tag, 'gewonnen', false); end if;
  if today() = (select value::date from settings where key = 'advent_alle_tag') then
    -- Tag für alle: jeder einmal, Gewinn nach der Reihe der Muster, je Muster die Sorte mit dem meisten Bestand
    if exists (select 1 from advent_wins where day = today() and person_id = pid) then return jsonb_build_object('tag', tag, 'gewonnen', false); end if;
    select p.* into pr from products p
      join jsonb_array_elements_text(coalesce((select value::jsonb from settings where key = 'advent_alle_reihe'), '[]'::jsonb)) with ordinality m(muster, n)
        on p.name ilike m.muster
     where p.stock > 0 and p.active
       and not exists (select 1 from purchase_items i where i.product_id = p.id and not i.mhd_done and i.mhd < today())
     order by m.n, p.stock desc, p.name
     limit 1 for update of p;
    if not found then return jsonb_build_object('tag', tag, 'gewonnen', false); end if;
  else
    if exists (select 1 from advent_wins where day = today()) then return jsonb_build_object('tag', tag, 'gewonnen', false); end if;
    runde := (select value::date from settings where key = 'advent_runde_ab');
    if runde is not null then
      -- neue Runde: jeder kann wieder einmal gewinnen, gezählt werden nur Gewinne seit Rundenbeginn
      select count(*) into wins from advent_wins where person_id = pid and day >= runde;
      if wins >= 1 then return jsonb_build_object('tag', tag, 'gewonnen', false); end if;
    else
      select count(*) into wins from advent_wins where person_id = pid;
      mitte := von + ((bis - von) / 2);
      if wins >= 2 or (wins = 1 and today() < mitte) then return jsonb_build_object('tag', tag, 'gewonnen', false); end if;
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
    if gm is null then return jsonb_build_object('tag', tag, 'gewonnen', false); end if;
    select p.* into pr from products p
     where p.name ilike gm and p.stock > 0
       and not exists (select 1 from purchase_items i where i.product_id = p.id and not i.mhd_done and i.mhd < today())
     order by (select min(i.mhd) from purchase_items i where i.product_id = p.id and not i.mhd_done) nulls last, p.name
     limit 1 for update;
    if not found then return jsonb_build_object('tag', tag, 'gewonnen', false); end if;
  end if;
  insert into advent_wins(day, person_id, product_id) values (today(), pid, pr.id);
  insert into sales(product_id, qty, cents, kind, at) values (pr.id, 1, coalesce(pr.cost_cents, pr.price_cents), 'verlust', now());
  update products set stock = stock - 1 where id = pr.id;
  insert into alerts(text) values ('Adventskalender: ' || (select vorname from persons where id = pid) || ' hat heute ' || pr.name || ' gewonnen');
  -- Mitteilung ans Handy ohne Namen; wer gewonnen hat, steht auf der Startseite der Verwaltung
  perform k_notify('Adventskalender: heute gewonnen', 'Gewinn: ' || pr.name || '. Wer gewonnen hat, steht auf der Startseite der Kiosk-App.');
  return jsonb_build_object('tag', tag, 'gewonnen', true, 'produkt', pr.name);
  exception when others then
    return null;  -- z. B. fehlerhafte Gewinnliste: dann heute kein Gewinn, der Kauf bleibt gültig
  end;
end $$;

insert into settings(key, value) values ('advent_alle_tag', '2026-12-23'), ('advent_alle_reihe', '["Knoppers", "Corny Big%"]')
  on conflict (key) do update set value = excluded.value;
