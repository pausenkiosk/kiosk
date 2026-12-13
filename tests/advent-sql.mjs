// Prüft db/stufe11.sql (Adventsgewinne, Abgeholt) in einer Postgres-Instanz im Speicher, ohne echte Datenbank.
// Start: in einem Ordner mit @electric-sql/pglite 0.2.17: node tests/advent-sql.mjs db/stufe11.sql
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const q = async s => (await db.query(s)).rows;
await db.exec(`
create role anon; create role authenticated;
create table persons (id uuid primary key default gen_random_uuid(), vorname text unique);
create table products (id uuid primary key default gen_random_uuid(), name text unique);
create table advent_wins (day date primary key, person_id uuid references persons(id) on delete set null, product_id uuid references products(id) on delete set null, at timestamptz not null default now());
create table tok (t text primary key, pid uuid);
create function k_person(p text) returns uuid language sql as 'select pid from tok where t = p';
insert into persons(vorname) values ('Karl'), ('Anna'); insert into products(name) values ('Knoppers');
insert into tok select 'karl', id from persons where vorname = 'Karl'; insert into tok select 'anna', id from persons where vorname = 'Anna';
insert into advent_wins(day, person_id, product_id) select '2026-12-01', (select id from persons where vorname = 'Karl'), id from products;
insert into advent_wins(day, person_id, product_id) select '2026-12-02', (select id from persons where vorname = 'Anna'), id from products;
`);
await db.exec(fs.readFileSync(process.argv[2], 'utf8'));
let fail = 0;
const check = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(ok ? 'ok  ' : 'FAIL', n, ok ? '' : JSON.stringify(got) + ' statt ' + JSON.stringify(want)); };
check('Karl sieht nur eigenen Gewinn', (await q(`select k_wins('karl') w`))[0].w, [{ day: '2026-12-01', produkt: 'Knoppers', abgeholt: false }]);
check('ungültige Sitzung', (await q(`select k_wins('x') w`))[0].w, null);
check('fremden Gewinn abholen geht nicht', (await q(`select k_pickup('karl', '2026-12-02') r`))[0].r, false);
check('eigenen abholen', (await q(`select k_pickup('karl', '2026-12-01') r`))[0].r, true);
check('zweimal ändert nichts', (await q(`select k_pickup('karl', '2026-12-01') r`))[0].r, false);
check('abgeholt sichtbar', (await q(`select k_wins('karl') w`))[0].w[0].abgeholt, true);
check('Anna unberührt', (await q(`select abgeholt_at is null n from advent_wins where day = '2026-12-02'`))[0].n, true);
check('anon darf', (await q(`select has_function_privilege('anon', 'k_pickup(text, date)', 'execute') a`))[0].a, true);
console.log(fail ? fail + ' Fehler' : 'alles ok'); process.exit(fail ? 1 : 0);
