// Prüft db/stufe13.sql: Person mit advent = false gewinnt nicht und verbraucht den Tagesgewinn nicht.
// Start: in einem Ordner mit @electric-sql/pglite 0.2.17: node tests/advent-chef-sql.mjs db/stufe13.sql
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const q = async s => (await db.query(s)).rows;
await db.exec(`
create function today() returns date language sql as $$ select '2026-12-03'::date $$;
create table settings (key text primary key, value text);
insert into settings values ('advent_von','2026-12-01'),('advent_bis','2026-12-24'),('advent_pool','[{"match":"Knoppers%","w":1}]');
create table persons (id uuid primary key default gen_random_uuid(), vorname text unique);
create table products (id uuid primary key default gen_random_uuid(), name text, stock int, cost_cents int, price_cents int);
create table purchase_items (product_id uuid, mhd date, mhd_done boolean default false);
create table advent_wins (day date primary key, person_id uuid, product_id uuid);
create table sales (product_id uuid, qty int, cents int, kind text, at timestamptz);
create table alerts (text text);
create function k_notify(a text, b text) returns void language sql as 'select';
insert into persons(vorname) values ('Franco'),('Karl'); insert into products(name, stock, cost_cents, price_cents) values ('Knoppers', 5, 30, 50);
`);
await db.exec(fs.readFileSync(process.argv[2], 'utf8'));
await q(`update persons set advent = false where vorname = 'Franco'`);
let fail = 0;
const check = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(ok ? 'ok  ' : 'FAIL', n, ok ? '' : JSON.stringify(got) + ' statt ' + JSON.stringify(want)); };
const adv = async n => (await q(`select k_advent((select id from persons where vorname = '${n}')) r`))[0].r;
check('Chef gewinnt nicht', (await adv('Franco')).gewonnen, false);
check('kein Gewinn verbraucht', (await q(`select count(*)::int n from advent_wins`))[0].n, 0);
check('Bestand unverändert', (await q(`select stock from products`))[0].stock, 5);
check('Kollege gewinnt danach', (await adv('Karl')).gewonnen, true);
console.log(fail ? fail + ' Fehler' : 'alles ok'); process.exit(fail ? 1 : 0);
