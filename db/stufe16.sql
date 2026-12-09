-- ---------- Ausbaustufe 16: Tagesaufgabe „Schuldschein im Rahmen“ mit Grenze ----------
-- Die +10 Coins gibt es, solange der Schuldschein unter der Grenze liegt (Standard 5 €, settings.fc_grenze in Cent).
-- persons.fc_grenze überschreibt das für einzelne Personen. Die Grenze sieht nur die Person selbst.
alter table persons add column if not exists fc_grenze int;
insert into settings values ('fc_grenze', '500') on conflict do nothing;

create or replace function fc_grenze(pid uuid) returns int language sql stable security definer set search_path = public as $$
  select coalesce((select fc_grenze from persons where id = pid), (select value::int from settings where key = 'fc_grenze'), 500)
$$;
revoke execute on function fc_grenze(uuid) from public, anon, authenticated;

create or replace function k_fc_quest(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid := k_person(p_token);
begin
  if pid is null then return null; end if;
  if coalesce((select sum(amount_cents) from ledger where person_id = pid), 0) >= fc_grenze(pid) then return jsonb_build_object('ok', false, 'err', 'offen'); end if;
  update fc_player set quest_day = today() where person_id = pid and quest_day is distinct from today();
  if not found then return jsonb_build_object('ok', false, 'err', 'schon'); end if;
  perform fc_gain(pid, 10);
  return jsonb_build_object('ok', true, 'coins', 10, 'saldo', coalesce((select sum(amount_cents) from ledger where person_id = pid), 0));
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
    'quest', coalesce(f.quest_day = today(), false), 'schuldenfrei', saldo < fc_grenze(pid), 'grenze', fc_grenze(pid),
    'rad', f.wheel_week is distinct from to_char(today(), 'IYYY-IW'),
    'saison', fc_saison() is not null,
    'xp', case when f.saison = fc_saison() then f.xp else 0 end,
    'pass', case when f.saison = fc_saison() then f.pass_lvl else 0 end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('k', kind, 'v', value) order by kind, value) from fc_items where person_id = pid), '[]'::jsonb),
    'alle_sticker', coalesce((select jsonb_agg(name order by category, name) from products where active), '[]'::jsonb));
end $$;
