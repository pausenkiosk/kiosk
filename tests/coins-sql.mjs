// Prüft db/stufe15.sql (Barkauf, Franco-Coins) in einer Postgres-Instanz im Speicher, ohne echte Datenbank.
// Start: in einem Ordner mit @electric-sql/pglite 0.2.17: node tests/coins-sql.mjs db/stufe15.sql
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const q = async s => (await db.query(s)).rows;
await db.exec(`
create role anon; create role authenticated;
create table heute (d date); insert into heute values ('2026-12-07');  -- Montag
create function today() returns date language sql as $$ select d from heute $$;
create table settings (key text primary key, value text);
insert into settings values ('advent_von','2026-12-01'),('advent_bis','2026-12-24');
create table persons (id uuid primary key default gen_random_uuid(), vorname text unique, consent_at timestamptz default now(), verlauf boolean default false, verlauf_gefragt boolean default true);
create table products (id uuid primary key default gen_random_uuid(), name text unique, category text default 'x', price_cents int, sale_cents int, cost_cents int, stock int, active boolean default true);
create table sales (id uuid primary key default gen_random_uuid(), product_id uuid, qty int, cents int, kind text, at timestamptz default now());
create table ledger (id uuid primary key default gen_random_uuid(), person_id uuid references persons(id) on delete cascade, day date, amount_cents int, kind text, sale_id uuid, ts timestamptz, item text);
create table tok (t text primary key, pid uuid);
create function k_person(p text) returns uuid language sql as 'select pid from tok where t = p';
create function k_cleanup() returns void language sql as 'select';
create function k_advent(pid uuid) returns jsonb language sql as $$ select '{"tag":7,"gewonnen":true}'::jsonb $$;
insert into persons(vorname) values ('Karl'), ('Anna');
insert into tok select lower(vorname), id from persons;
insert into products(name, price_cents, stock) values ('Cola', 100, 10), ('Twix', 50, 5), ('Knoppers', 30, 5);
`);
await db.exec(fs.readFileSync(process.argv[2], 'utf8'));
let fail = 0;
const check = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(ok ? 'ok  ' : 'FAIL', n, ok ? '' : JSON.stringify(got) + ' statt ' + JSON.stringify(want)); };
const one = async s => Object.values((await q(s))[0])[0];
const cola = await one(`select id from products where name='Cola'`);
const tag = d => q(`update heute set d = '${d}'`);

// Barkauf
const b = await one(`select k_buy_bar('karl', '${cola}', 2)`);
check('Barkauf ok mit Advent', [b.ok, b.cents, b.advent.gewonnen], [true, 200, true]);
check('Bestand sinkt', await one(`select stock from products where id='${cola}'`), 8);
check('Verkauf als bar', await one(`select kind from sales`), 'bar');
const st = await one(`select k_state('karl')`);
check('Saldo bleibt 0', st.saldo, 0);
check('Eintrag zeigt Betrag', [st.entries[0].kind, st.entries[0].cents, st.entries[0].undo], ['bar', 200, true]);
check('Rückgängig geht', (await one(`select k_undo('karl', '${st.entries[0].id}')`)).ok, true);
check('Bestand zurück', await one(`select stock from products where id='${cola}'`), 10);
check('Barkauf ohne Sitzung', (await one(`select k_buy_bar('x', '${cola}', 1)`)).ok, false);

// Coins: freiwillig
check('nicht dabei', (await one(`select k_fc('karl')`)).mitspielen, false);
check('abholen ohne Mitspielen', (await one(`select k_fc_claim('karl')`)).ok, false);
await q(`select k_fc_join('karl', true)`);
let f = await one(`select k_fc('karl')`);
check('Start 20 Coins', [f.mitspielen, f.coins, f.serie, f.heute], [true, 20, 0, false]);
check('Mo: +5', (await one(`select k_fc_claim('karl')`)).coins, 5);
check('zweimal am Tag geht nicht', (await one(`select k_fc_claim('karl')`)).err, 'schon');
await tag('2026-12-08'); check('Di: +10', (await one(`select k_fc_claim('karl')`)).coins, 10);
await tag('2026-12-09'); check('Mi: +15', (await one(`select k_fc_claim('karl')`)).coins, 15);
await tag('2026-12-10'); check('Do: +25', (await one(`select k_fc_claim('karl')`)).coins, 25);
await tag('2026-12-11'); check('Fr: Geschenk', (await one(`select k_fc_claim('karl')`)).geschenk, true);
await tag('2026-12-12'); check('Samstag: Wochenende', (await one(`select k_fc_claim('karl')`)).err, 'wochenende');
check('Serie hält übers Wochenende (Anzeige)', (await one(`select k_fc('karl')`)).serie, 5);
await tag('2026-12-14'); check('Montag nach Wochenende: Serie 6, wieder +5', [(await one(`select k_fc_claim('karl')`)).coins, (await one(`select k_fc('karl')`)).serie], [5, 6]);
await tag('2026-12-16'); check('Tag ausgelassen: Serie neu', (await one(`select k_fc_claim('karl')`)).serie, 1);
f = await one(`select k_fc('karl')`);
check('Coins 20+5+10+15+25+5+5', f.coins, 85);
check('Saisonpunkte', [f.xp, f.pass], [65, 1]);
check('Stufe 1: Sammelbild', f.items.filter(i => i.k === 'sticker').length, 1);

// Geschenk
check('Gratis-Geschenk zuerst', [(await one(`select k_fc_box('karl')`)).ok, (await one(`select k_fc('karl')`)).boxes], [true, 0]);
await q(`update fc_player set coins = 10`);
check('ohne Coins kein Geschenk', (await one(`select k_fc_box('karl')`)).err, 'coins');
await q(`update fc_player set coins = 5000`);
for (let i = 0; i < 300; i++) await q(`select k_fc_box('karl')`);
const kinds = (await q(`select distinct kind from fc_items where person_id = (select pid from tok where t='karl')`)).map(r => r.kind).sort();
check('alle Gewinnarten kommen vor', kinds, ['bon', 'effekt', 'sticker', 'titel']);
check('300 Geschenke kosten Coins', (await one(`select coins from fc_player`)) < 5000, true);

// Schuldenfrei-Bonus
check('schuldenfrei: +10', (await one(`select k_fc_quest('karl')`)).coins, 10);
check('nur einmal am Tag', (await one(`select k_fc_quest('karl')`)).err, 'schon');
await q(`select k_fc_join('anna', true)`);
await q(`insert into ledger(person_id, day, amount_cents, kind) select pid, today(), 300, 'kauf' from tok where t='anna'`);
check('mit Schulden kein Bonus', (await one(`select k_fc_quest('anna')`)).err, 'offen');

// Glücksrad
const w = await one(`select k_fc_wheel('anna')`);
check('Glücksrad dreht', [w.ok, w.feld >= 0 && w.feld < 8], [true, true]);
check('nur einmal pro Woche', (await one(`select k_fc_wheel('anna')`)).err, 'schon');
await tag('2026-12-21'); check('neue Woche: wieder', (await one(`select k_fc_wheel('anna')`)).ok, true);

// Tragen
const t = await one(`select value from fc_items where kind='titel' and person_id=(select pid from tok where t='karl') limit 1`);
check('eigenen Titel tragen', await one(`select k_fc_wear('karl', 'titel', '${t}')`), true);
check('fremden Titel nicht', await one(`select k_fc_wear('anna', 'titel', 'Snack-Legende')`), false);
check('Titel sichtbar', (await one(`select k_fc('karl')`)).titel, t);

// Saisonpass bis 10, nach der Saison keine Punkte mehr
await q(`select fc_gain((select pid from tok where t='karl'), 1000)`);
f = await one(`select k_fc('karl')`);
check('Pass max 10', f.pass, 10);
check('Stufe 10: Rentier-Legende', f.items.some(i => i.v === 'Rentier-Legende'), true);
await tag('2026-12-28'); f = await one(`select k_fc('karl')`);
check('nach Saison: keine Saison', [f.saison, f.xp], [false, 0]);

// Aussteigen löscht
check('aussteigen', await one(`select k_fc_join('karl', false)`), false);
check('Spielstand weg', [await one(`select count(*)::int from fc_player where person_id=(select pid from tok where t='karl')`), await one(`select count(*)::int from fc_items where person_id=(select pid from tok where t='karl')`)], [0, 0]);
check('anon darf k_fc_box', await one(`select has_function_privilege('anon', 'k_fc_box(text)', 'execute')`), true);
check('anon darf fc_gain nicht', await one(`select has_function_privilege('anon', 'fc_gain(uuid, int)', 'execute')`), false);
console.log(fail ? fail + ' Fehler' : 'alles ok'); process.exit(fail ? 1 : 0);
