// Prüft db/stufe10.sql (Produktverlauf) in einer Postgres-Instanz im Speicher, ohne echte Datenbank.
// Start: in einem Ordner mit @electric-sql/pglite 0.2.17: node tests/verlauf-sql.mjs db/stufe10.sql
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const q = async s => (await db.query(s)).rows;
await db.exec(`
create role anon; create role authenticated;
create function today() returns date language sql as 'select current_date';
create table persons (id uuid primary key default gen_random_uuid(), vorname text unique, pin_hash text default 'x', consent_at timestamptz default now(), active boolean default true);
create table products (id uuid primary key default gen_random_uuid(), name text unique, category text default 'x', price_cents int default 0, sale_cents int, cost_cents int, stock int not null default 0, active boolean default true);
create table sales (id uuid primary key default gen_random_uuid(), product_id uuid, qty int, cents int, kind text, at timestamptz default now());
create table ledger (id uuid primary key default gen_random_uuid(), person_id uuid references persons(id) on delete cascade, day date not null, amount_cents int not null, kind text not null, sale_id uuid, ts timestamptz);
create table tok (t text primary key, pid uuid);
create function k_person(p text) returns uuid language sql as 'select pid from tok where t = p';
create function k_cleanup() returns void language sql as 'select';
insert into persons(vorname) values ('Karl'), ('Anna');
insert into tok select 'karl', id from persons where vorname = 'Karl';
insert into tok select 'anna', id from persons where vorname = 'Anna';
insert into products(name, price_cents, stock) values ('Cola', 100, 10);
insert into ledger(person_id, day, amount_cents, kind) select id, current_date - 3, 80, 'kauf' from persons where vorname = 'Karl';
`);
await db.exec(fs.readFileSync(process.argv[2], 'utf8'));
let fail = 0;
const check = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(ok ? 'ok  ' : 'FAIL', n, ok ? '' : JSON.stringify(got) + ' statt ' + JSON.stringify(want)); };
const pid = async n => (await q(`select id from persons where vorname = '${n}'`))[0].id;
const cola = (await q(`select id from products`))[0].id;
const items = async t => (await q(`select k_state('${t}') s`))[0].s.entries.map(e => e.item);

check('Standard: aus', (await q(`select k_state('karl') s`))[0].s.verlauf, false);
await q(`select k_buy_one('${await pid('Karl')}', '${cola}', 2)`);
check('ohne Einschalten kein Produkt gespeichert', await items('karl'), [null, null]);
check('eingeschaltet', (await q(`select k_verlauf('karl', true) r`))[0].r, true);
await q(`select k_buy_one('${await pid('Karl')}', '${cola}', 3)`);
check('neuer Kauf mit Produkt, alte bleiben leer', (await items('karl')).filter(Boolean), ['3 × Cola']);
await q(`select k_buy_one('${await pid('Anna')}', '${cola}', 1)`);
check('andere Person unberührt', await items('anna'), [null]);
check('Anna sieht nichts von Karl', (await q(`select k_state('anna') s`))[0].s.entries.length, 1);
check('ausgeschaltet', (await q(`select k_verlauf('karl', false) r`))[0].r, false);
check('Ausschalten löscht Produkte', (await q(`select count(*)::int n from ledger where item is not null`))[0].n, 0);
check('Beträge bleiben', (await q(`select sum(amount_cents)::int s from ledger l join persons p on p.id = l.person_id where vorname = 'Karl'`))[0].s, 580);
check('ungültige Sitzung', (await q(`select k_verlauf('falsch', true) r`))[0].r, null);
check('anon darf k_verlauf', (await q(`select has_function_privilege('anon', 'k_verlauf(text, boolean)', 'execute') r`))[0].r, true);
console.log(fail ? fail + ' Fehler' : 'alles ok'); process.exit(fail ? 1 : 0);
