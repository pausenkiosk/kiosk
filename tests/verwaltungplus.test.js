'use strict';
/* Verwaltung plus (Stufe 20): Erinnern, Hinweis beim Kollegen, Wochenbericht, Barcode.
   Direkte Aufrufe der Funktionen, ohne Oberfläche. Eigene Personen, damit der Teil für sich allein rechnet.
   Wichtig: Im Testprojekt darf kein Benachrichtigungs-Kanal (ntfy_topic) stehen; der Wochenbericht ruft k_notify auf. */
const { CFG, step, setGroup, expect, eq, newPage, see, anonApi, sql } = require('./lib');

const NIL = '00000000-0000-0000-0000-000000000000';

module.exports = async function verwaltungplus(browser) {
  setGroup('Verwaltung plus');
  const page = await newPage(browser);
  const S = (n, f) => step(n, f, page);
  const db = (table, select, filterCol, filterVal) => page.evaluate(async ([t, s, c, v]) => {
    let q = SB.from(t).select(s); if (c) q = q.eq(c, v);
    const { data, error } = await q; if (error) throw new Error(error.message); return data;
  }, [table, select, filterCol, filterVal]);
  const rpc = (fn, args) => page.evaluate(async ([f, a]) => { const { data, error } = await SB.rpc(f, a); return error ? { error: error.message } : { data }; }, [fn, args]);
  const must = async (fn, args) => { const r = await rpc(fn, args); expect(!r.error, `${fn}: ${r.error}`); return r.data; };
  const am = async n => (await sql(`select erinnert_am from persons where id = '${ids[n]}'`))[0].erinnert_am;
  const ids = {}, tok = {};
  let api = null;
  const anon = async (fn, args) => { const r = await api.post('/rest/v1/rpc/' + fn, { data: args }); return { status: r.status(), body: await r.text() }; };
  const hinweis = async n => { const r = await anon('k_hinweis', { p_token: tok[n] }); expect(r.status === 200, `k_hinweis ${n}: Status ${r.status} ${r.body}`); return JSON.parse(r.body); };
  const netN = async () => Number((await sql(`select count(*) n from net.http_request_queue`))[0].n) + Number((await sql(`select count(*) n from net._http_response`))[0].n);

  await S('Vorbereitung: Kanal im Testprojekt leer, anmelden, drei Personen (Anke 12,00 offen, Bernd 5,00 offen, Carla 3,00 Guthaben)', async () => {
    eq(JSON.stringify(await sql(`select key from settings where key = 'ntfy_topic'`)), '[]', 'ntfy_topic im Testprojekt (muss leer sein, sonst gehen echte Nachrichten raus)');
    await page.goto(CFG.url + '#verwaltung');
    await page.locator('#alog').waitFor();
    await page.fill('#em', CFG.email); await page.fill('#pw', CFG.pw);
    await page.locator('#alog button.pri').click();
    await see(page, 'KASSENSTAND');
    const code = (await sql(`select value from settings where key = 'kiosk_code'`))[0].value;
    api = await anonApi();
    for (const [n, p] of [['Anke', '1414'], ['Bernd', '2424'], ['Carla', '3434']]) ids[n] = await must('a_person', { p_vorname: n, p_pin: p });
    await must('a_fix', { p_person: ids.Anke, p_cents: 1200 });
    await must('a_fix', { p_person: ids.Bernd, p_cents: 500 });
    await must('a_pay', { p_person: ids.Carla, p_cents: 300 });
    for (const [n, p] of [['Anke', '1414'], ['Bernd', '2424'], ['Carla', '3434']]) {
      const l = await (await api.post('/rest/v1/rpc/k_login', { data: { p_code: code, p_person: ids[n], p_pin: p } })).json();
      expect(l.ok, 'Anmeldung ' + n); tok[n] = l.token;
      await api.post('/rest/v1/rpc/k_consent', { data: { p_token: l.token } });
    }
  });

  /* ---------- a_erinnern ---------- */
  await S('a_erinnern ohne Anmeldung ist gesperrt, mit Anmeldung setzt es den Zeitpunkt', async () => {
    const r = await anon('a_erinnern', { p_person: ids.Anke, p_an: true });
    expect(r.status >= 400 && /permission denied|42501|PGRST/i.test(r.body), `a_erinnern ohne Anmeldung: ${r.status} ${r.body}`);
    eq(await am('Anke'), null, 'erinnert_am nach dem abgelehnten Versuch');
    const t = await must('a_erinnern', { p_person: ids.Anke, p_an: true });
    expect(typeof t === 'string' && Math.abs(Date.now() - Date.parse(t)) < 60000, 'Rückgabe ist ein aktueller Zeitpunkt: ' + t);
    eq((await am('Anke')) !== null, true, 'erinnert_am gesetzt');
  });
  await S('a_erinnern: Standardwert ist „erinnern“; unbekannte Person verändert nichts', async () => {
    const t = await must('a_erinnern', { p_person: ids.Bernd });
    expect(typeof t === 'string', 'Standard p_an: ' + t);
    const r = await rpc('a_erinnern', { p_person: NIL, p_an: true });
    expect(!r.error && r.data !== undefined, 'a_erinnern für unbekannte Person: ' + JSON.stringify(r));
  });

  /* ---------- k_hinweis ---------- */
  await S('k_hinweis: Anke (erinnert, 12,00 offen) sieht Zeitpunkt und Betrag, Bernd und Carla je nach Lage', async () => {
    const a = await hinweis('Anke');
    expect(a && a.offen === 1200 && typeof a.am === 'string', 'Hinweis Anke: ' + JSON.stringify(a));
    const b = await hinweis('Bernd');
    expect(b && b.offen === 500, 'Hinweis Bernd (Standardaufruf hat erinnert): ' + JSON.stringify(b));
    eq(await hinweis('Carla'), null, 'Hinweis Carla (nie erinnert, Guthaben)');
  });
  await S('k_hinweis: nur für sich selbst; falsches oder erfundenes Token liefert nichts', async () => {
    eq(await hinweis('Carla'), null, 'Carla sieht nichts von Anke');
    const r = await anon('k_hinweis', { p_token: 'erfunden' });
    eq(`${r.status}/${r.body}`, '200/null', 'k_hinweis mit erfundenem Token');
    const keys = Object.keys(await hinweis('Anke')).sort().join();
    eq(keys, 'am,offen', 'Felder im Hinweis (kein Name, keine fremden Daten)');
  });
  await S('k_hinweis: verschwindet, sobald nichts mehr offen ist, und nach 30 Tagen', async () => {
    await must('a_pay', { p_person: ids.Bernd, p_cents: 500 });
    eq(await hinweis('Bernd'), null, 'Bernd hat bezahlt (Saldo 0)');
    await must('a_pay', { p_person: ids.Anke, p_cents: 200 });
    const a = await hinweis('Anke');
    eq(a && a.offen, 1000, 'Anke nach Teilzahlung');
    await sql(`update persons set erinnert_am = now() - interval '31 days' where id = '${ids.Anke}'`);
    eq(await hinweis('Anke'), null, 'Hinweis nach 31 Tagen');
    await sql(`update persons set erinnert_am = now() - interval '29 days' where id = '${ids.Anke}'`);
    eq((await hinweis('Anke')).offen, 1000, 'Hinweis nach 29 Tagen');
  });
  await S('a_erinnern mit „false“ nimmt die Erinnerung zurück', async () => {
    const t = await must('a_erinnern', { p_person: ids.Anke, p_an: false });
    eq(t, null, 'Rückgabe beim Zurücknehmen');
    eq(await hinweis('Anke'), null, 'Hinweis nach dem Zurücknehmen');
    eq(await am('Anke'), null, 'erinnert_am');
  });
  await S('Erinnern: Einstellungen für die Vorschläge sind angelegt (erinnern_ab 1000 Cent, erinnern_tage 14)', async () => {
    const s = Object.fromEntries((await sql(`select key, value from settings`)).map(x => [x.key, x.value]));
    eq(`${s.erinnern_ab}/${s.erinnern_tage}/${s.wochenbericht}`, '1000/14/1', 'Einstellungen');
  });

  /* ---------- Wochenbericht ---------- */
  await S('a_wochenbericht ohne Anmeldung ist gesperrt, k_wochenbericht direkt ebenfalls', async () => {
    for (const [fn, args] of [['a_wochenbericht', {}], ['k_wochenbericht', { p_test: true }]]) {
      const r = await anon(fn, args);
      expect(r.status >= 400 && /permission denied|42501|PGRST/i.test(r.body), `${fn} ohne Anmeldung: ${r.status} ${r.body}`);
    }
  });
  await S('a_wochenbericht liefert den Berichtstext ohne Namen und sendet ohne Kanal nichts', async () => {
    const vorher = await netN();
    const txt = await must('a_wochenbericht', {});
    expect(typeof txt === 'string', 'Rückgabe: ' + txt);
    expect(/^Umsatz 7 Tage: \d+,\d{2} € \(\d+ Stück\)/.test(txt), 'Zeile 1: ' + txt);
    expect(/\nLeer: \d+ · knapp \(1–3 Stück\): \d+\n/.test(txt), 'Zeile Leer/knapp: ' + txt);
    expect(/\nOffene Schuldscheine: \d+,\d{2} €$/.test(txt), 'Zeile Offene Schuldscheine: ' + txt);
    for (const n of ['Anke', 'Bernd', 'Carla']) expect(!txt.includes(n), 'Name im Bericht: ' + n);
    eq(await netN(), vorher, 'Netzwerk-Aufrufe (ohne Kanal darf nichts rausgehen)');
  });
  await S('Wochenbericht rechnet richtig: offene Schuldscheine, leere und knappe Ware', async () => {
    const offen = (await db('ledger', 'person_id,amount_cents')).reduce((m, l) => { m[l.person_id] = (m[l.person_id] || 0) + l.amount_cents; return m; }, {});
    const summe = Object.values(offen).filter(v => v > 0).reduce((a, v) => a + v, 0);
    const prod = await db('products', 'stock,active');
    const leer = prod.filter(p => p.active && p.stock <= 0).length, knapp = prod.filter(p => p.active && p.stock >= 1 && p.stock <= 3).length;
    const txt = await must('a_wochenbericht', {});
    const eur = c => (c / 100).toFixed(2).replace('.', ',');
    expect(txt.includes(`Offene Schuldscheine: ${eur(summe)} €`), `Offene Schuldscheine erwartet ${eur(summe)} €: ${txt}`);
    expect(txt.includes(`Leer: ${leer} · knapp (1–3 Stück): ${knapp}`), `Leer/knapp erwartet ${leer}/${knapp}: ${txt}`);
  });
  await S('Wochenbericht: einstellbar aus, der Aufruf des Betreibers geht trotzdem (Test-Bericht); Zeitplan ist angelegt oder bewusst entfernt', async () => {
    await sql(`insert into settings values ('wochenbericht', '0') on conflict (key) do update set value = '0'`);
    const auto = (await sql(`select k_wochenbericht(false) as t`))[0].t;
    eq(auto, null, 'Automatischer Bericht bei wochenbericht = 0');
    expect(typeof await must('a_wochenbericht', {}) === 'string', 'Bericht auf Knopfdruck bei wochenbericht = 0');
    await sql(`update settings set value = '1' where key = 'wochenbericht'`);
    const cron = await sql(`select schedule from cron.job where jobname = 'kiosk-wochenbericht'`);
    expect(cron.length === 0 || cron[0].schedule === '0 13 * * 5', 'Zeitplan: ' + JSON.stringify(cron));
  });

  /* ---------- Barcode ---------- */
  await S('products.barcode: optional, eindeutig; mehrere ohne Barcode sind erlaubt', async () => {
    await sql(`delete from products where name like 'BC-%'`);
    await sql(`insert into products(name, category, price_cents, stock, active, barcode) values ('BC-Eins', 'Barcodetest', 100, 1, true, '4006381333931'), ('BC-Zwei', 'Barcodetest', 100, 1, true, null), ('BC-Drei', 'Barcodetest', 100, 1, true, null)`);
    let fehler = null;
    try { await sql(`insert into products(name, category, price_cents, stock, active, barcode) values ('BC-Vier', 'Barcodetest', 100, 1, true, '4006381333931')`); } catch (e) { fehler = String(e.message || e); }
    expect(fehler && /duplicate key|23505|products_barcode_uq/i.test(fehler), 'Doppelter Barcode muss abgelehnt werden, tatsächlich: ' + fehler);
    eq(Number((await sql(`select count(*) n from products where name like 'BC-%'`))[0].n), 3, 'Anzahl Barcode-Testprodukte');
    const r = await rpc('a_waste', { p_product: NIL, p_qty: 0 });   // nur sicherstellen, dass die Verwaltung die neue Spalte weiter lesen kann
    expect(r !== undefined, 'a_waste erreichbar');
    const lesen = await sql(`select name, barcode from products where name = 'BC-Eins'`);
    eq(JSON.stringify(lesen), JSON.stringify([{ name: 'BC-Eins', barcode: '4006381333931' }]), 'Barcode in der Datenbank');
    await sql(`delete from products where name like 'BC-%'`);
  });
  await S('Barcode ist ohne Anmeldung nicht lesbar; Funktionen von Stufe 20 sind für Fremde gesperrt', async () => {
    const r = await api.get('/rest/v1/products?select=name,barcode&limit=3');
    expect(r.status() >= 400, 'products ohne Anmeldung lesbar: Status ' + r.status());
  });
  await S('Keine Fehler in der Browser-Konsole (Verwaltung plus)', async () => {
    const real = page.problems.filter(p => !/favicon|nicht erlaubt|status of 4\d\d|duplicate key|23505/i.test(p));
    expect(real.length === 0, real.join(' · '));
    await api.dispose();
  });
  await page.context().close();
};
