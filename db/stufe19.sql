-- Stufe 19: Kassensturz zählt nur Barverkäufe.
-- Einzahlungen auf Schuldscheine bekommt der Betreiber direkt, sie liegen nicht in der Kasse.
-- 6,60 € Wechselgeld bleiben immer in der Kasse und werden beim Kassensturz nicht mitgezählt.
insert into settings(key, value) values ('wechselgeld', '660') on conflict (key) do nothing;

create or replace function a_cash_box(p_cents int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not is_admin() or p_cents < 0 then raise exception 'nicht erlaubt'; end if;
  insert into cash_counts(day, cents, bar_cents) values (today(), p_cents, p_cents) returning id into cid;
  insert into journal(day, text, in_cents, kind, ref) values (today(), 'Barverkäufe', p_cents, 'bar', cid);
  return jsonb_build_object('paid', 0, 'bar', p_cents);
end $$;
