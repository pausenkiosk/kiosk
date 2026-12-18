-- Stufe 22: Clips nach dem Einkauf.
-- Die kurzen Videos liegen privat in der Datenbank (eigenes Schema „medien“, nicht über die API erreichbar,
-- nicht im Repository). Nur angemeldete Kollegen mit gültiger Sitzung bekommen einen Clip, und zwar als Daten,
-- nicht als Link. Die Dateien selbst lädt der Betreiber hoch, sie stehen nicht in dieser Datei.

create schema if not exists medien;
revoke all on schema medien from public, anon, authenticated;
create table if not exists medien.clips (
  name text primary key check (name ~ '^[a-z0-9-]{1,40}$'),
  mime text not null default 'video/mp4',
  data bytea not null
);
revoke all on medien.clips from public, anon, authenticated;

create or replace function k_clip(p_token text, p_name text) returns json
language plpgsql stable security definer set search_path = public, extensions as $$
declare c record;
begin
  if k_person(p_token) is null then return null; end if;
  select mime, replace(encode(data, 'base64'), E'\n', '') as b64 into c from medien.clips where name = p_name;
  if not found then return null; end if;
  return json_build_object('mime', c.mime, 'b64', c.b64);
end $$;
revoke all on function k_clip(text, text) from public;
grant execute on function k_clip(text, text) to anon, authenticated;
