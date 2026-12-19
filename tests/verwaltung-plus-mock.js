// Verwaltung plus (stufe20) mit erfundenen Daten prüfen: Heute zu tun, Einkaufsliste, Preis-Vorschlag,
// Ladenhüter, Monatsabschluss, Wochenbericht, Barcode.
// Alle Anfragen an Supabase werden hier beantwortet, die echte Datenbank wird nicht berührt.
// Start: im Projektordner `python3 -m http.server 8765`, dann `node tests/verwaltung-plus-mock.js [Ordner für Bildschirmfotos]`
const { chromium } = require('playwright');
const fs = require('fs');
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ago = n => new Date(Date.now() - n * 864e5).toISOString();
const ym = day(0).slice(0, 7);
const data = {
  products: [
    { id: 'p1', name: 'Cola', category: 'Getränke', price_cents: 100, sale_cents: null, cost_cents: 60, stock: 1, active: true, created_at: '2026-01-01T00:00:00Z', barcode: null },
    { id: 'p2', name: 'Twix', category: 'Süßes', price_cents: 80, sale_cents: null, cost_cents: 45, stock: 2, active: true, created_at: '2026-01-01T00:00:00Z', barcode: null },
    { id: 'p3', name: 'Staubfänger-Riegel', category: 'Süßes', price_cents: 80, sale_cents: null, cost_cents: 40, stock: 5, active: true, created_at: '2026-01-01T00:00:00Z', barcode: null },
    { id: 'p4', name: 'Wasser', category: 'Getränke', price_cents: 50, sale_cents: null, cost_cents: 20, stock: 40, active: true, created_at: '2026-01-01T00:00:00Z', barcode: '4001234567890' }],
  sales: [{ product_id: 'p1', qty: 20, cents: 2000, kind: 'app', at: ago(5) }, { product_id: 'p2', qty: 6, cents: 480, kind: 'bar', at: ago(4) },
    { product_id: 'p4', qty: 4, cents: 200, kind: 'app', at: ago(2) }, { product_id: 'p2', qty: 1, cents: 45, kind: 'verlust', at: ago(1) }],
  journal: [{ id: 'j1', day: day(0), text: 'Einzahlung Muster', in_cents: 2000, out_cents: 0, kind: 'zahlung', ref: null, source: 'app' },
    { id: 'j2', day: day(0), text: 'Einkauf Rewe', in_cents: 0, out_cents: 1250, kind: 'einkauf', ref: 'pu1', source: 'app' },
    { id: 'j3', day: '2026-10-05', text: 'Barverkäufe', in_cents: 900, out_cents: 0, kind: 'bar', ref: null, source: 'app' }],
  ledger: [{ person_id: 'a', amount_cents: 2500, kind: 'kauf', day: day(-30) }, { person_id: 'a', amount_cents: -500, kind: 'zahlung', day: day(-40) },
    { person_id: 'b', amount_cents: 1500, kind: 'kauf', day: day(-2) }, { person_id: 'b', amount_cents: -100, kind: 'zahlung', day: day(-3) },
    { person_id: 'c', amount_cents: 300, kind: 'kauf', day: day(-50) }],
  persons: [{ id: 'a', vorname: 'Muster', consent_at: '2026-11-01', locked_until: null, active: true },
    { id: 'b', vorname: 'Beispiel', consent_at: '2026-11-01', locked_until: null, active: true },
    { id: 'c', vorname: 'Klein', consent_at: '2026-11-01', locked_until: null, active: true }],
  purchase_items: [], purchases: [{ id: 'pu1', day: day(0), store: 'Rewe', purchase_items: [{ product_id: 'p1', qty: 12, cents: 1250, lager: false }] }],
  lager: [], alerts: [], cash_counts: [{ day: day(-10), cents: 500, bar_cents: 500, at: ago(10) }],
  settings: [{ key: 'kiosk_code', value: 'abc123' }, { key: 'backup_at', value: day(-20) }, { key: 'ntfy_topic', value: 'kiosk-test' }, { key: 'wochenbericht', value: '1' }],
  wishes: [{ id: 'w1', text: 'Mehr Eistee', created_at: '2026-11-24T08:00:00Z', wish_votes: [{ count: 2 }] }],
  deliveries: [{ id: 'd1', person_id: 'b', office: '2.14', items: [{ name: 'Cola', qty: 1 }], total_cents: 100, status: 'neu', rating: null, tip: null, created_at: ago(0) }],
  advent_wins: [], requests: [], photo_jobs: []
};
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write', 'camera'] });
  await ctx.addInitScript(() => { try { localStorage.setItem('sb-kglxlmjhrzeaswqadfnn-auth-token', JSON.stringify({
    access_token: 'x', refresh_token: 'y', token_type: 'bearer', expires_in: 99999, expires_at: Math.floor(Date.now() / 1000) + 99999, user: { id: 'u', email: 't@example.invalid' } })); } catch {} });
  const p = await ctx.newPage();
  const errs = [], calls = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.route('**/kglxlmjhrzeaswqadfnn.supabase.co/**', r => {
    const u = new URL(r.request().url()), m = r.request().method(), t = u.pathname.split('/').pop(), body = r.request().postData() || '';
    if (m !== 'GET') calls.push(m + ' ' + u.pathname.replace('/rest/v1/', '') + u.search + ' ' + body.slice(0, 160));
    if (u.pathname.includes('/rpc/is_admin')) return r.fulfill({ json: true });
    if (u.pathname.includes('/rpc/a_wishes')) return r.fulfill({ json: data.wishes.filter(w => !w.done).map(w => ({ id: w.id, text: w.text, created_at: w.created_at, n: (w.wish_votes[0] || {}).count || 0 })) });
    if (u.pathname.includes('/rpc/a_cleanup')) return r.fulfill({ json: null });
    if (u.pathname.includes('/rpc/a_wish_answer')) return r.fulfill({ json: null });
    if (u.pathname.includes('/rpc/a_wochenbericht')) return r.fulfill({ json: 'Umsatz 7 Tage: 26,80 €' });
    if (t === 'products' && m === 'PATCH') { const id = (u.searchParams.get('id') || '').replace(/^eq\./, ''); Object.assign(data.products.find(x => x.id === id), JSON.parse(body)); return r.fulfill({ json: null }); }
    if (t === 'settings' && m === 'POST') { [].concat(JSON.parse(body)).forEach(x => { const s = data.settings.find(y => y.key === x.key); if (s) s.value = x.value; else data.settings.push(x); }); return r.fulfill({ json: null }); }
    if (t === 'purchase_items' && u.searchParams.get('lager') === 'eq.true') return r.fulfill({ json: data.lager });
    if (u.pathname.includes('/storage/v1/object/list')) return r.fulfill({ json: [] });
    if (u.pathname.includes('/auth/')) return r.fulfill({ json: {} });
    if (m === 'GET' && data[t]) return r.fulfill({ json: data[t] });
    return r.fulfill({ json: m === 'GET' ? [] : null });
  });
  const out = process.argv[2] || '.';
  let failed = 0;
  const step = async (n, f) => { try { await f(); console.log('ok  ', n); } catch (e) { failed++; console.log('FAIL', n, '|', e.message.split('\n')[0]); await p.screenshot({ path: out + '/FAIL-' + n.replace(/[^a-z0-9]+/gi, '_').slice(0, 40) + '.png' }).catch(() => {}); console.log('     Dialog:', (await p.textContent('#modal').catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)); } };
  const has = async (sel, ...ts) => { const x = await p.textContent(sel); for (const t of ts) if (!x.includes(t)) throw new Error('fehlt: ' + t + ' in ' + x.slice(0, 300)); };
  const closed = () => p.waitForSelector('#modal', { state: 'hidden' });
  const toastHas = t => p.waitForFunction(t => document.querySelector('#toast').textContent.includes(t), t, { timeout: 5000 });

  await p.goto('http://localhost:8765/#verwaltung');
  await p.waitForSelector('text=KASSENSTAND', { timeout: 8000 });
  await step('Heute zu tun: alle offenen Punkte', async () => {
    await has('.heute', 'Heute zu tun', '1 Lieferung offen', 'nachkaufen', '1 offener Wunsch', '1 Ladenhüter', 'Letzter Kassensturz vor 10 Tagen', 'Letzte Sicherung vor 20 Tagen');
    if ((await p.textContent('.heute')).includes('offen ')) throw new Error('Erinnerung an offene Beträge taucht auf');
    const first = await p.$eval('#app > .paper', e => e.classList.contains('heute')); if (!first) throw new Error('Karte nicht ganz oben');
    await p.click('.heute [data-a="a-jump"][data-id="sec-express"]'); await p.waitForTimeout(700);
    const top = await p.$eval('#sec-express', e => e.getBoundingClientRect().top); if (top < -5 || top > 300) throw new Error('nicht hingesprungen: ' + top);
  });
  await p.screenshot({ path: out + '/plus-heute.png', fullPage: true });
  await step('Heute zu tun: führt zur Einkaufsliste', async () => { await p.click('.heute [data-a="a-tab"][data-t="einkauf"]'); await p.waitForSelector('.ekl'); });
  await step('Einkaufsliste: Mengen, Summe, Haken bleiben', async () => {
    await has('.ekl', 'Einkaufsliste', '× Cola', '× Twix', 'Geschätzt');
    if ((await p.textContent('.ekl')).includes('Wasser')) throw new Error('Wasser (genug da) steht drauf');
    const rows = await p.$$eval('.ekl-row b', xs => xs.map(x => x.textContent)); if (!rows[0].includes('Cola')) throw new Error('Rot nicht zuerst: ' + rows.join(' | '));
    await p.check('[data-ekl="p1"]'); await p.waitForSelector('.ekl-row.done');
    await p.click('#nav >> text=Kasse'); await p.click('#nav >> text=Einkauf');
    if (!(await p.isChecked('[data-ekl="p1"]'))) throw new Error('Haken vergessen');
  });
  await step('Einkaufsliste: teilen kopiert die offenen Zeilen', async () => {
    await p.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
    await p.click('[data-a="a-ekl-share"]'); await toastHas('kopiert');
    const clip = await p.evaluate(() => navigator.clipboard.readText()); if (!clip.includes('Twix') || clip.includes('Cola')) throw new Error('Zwischenablage: ' + clip);
  });
  await step('Einkaufsliste: in Einkauf übernehmen', async () => {
    await p.click('[data-a="a-ekl-take"]'); await toastHas('1 Zeilen übernommen');
    const rows = await p.$$eval('#cart .cart', rs => rs.map(r => r.querySelector('select').value + ':' + r.querySelector('input').value));
    if (rows.length !== 1 || !rows[0].startsWith('p1:')) throw new Error('Zeilen: ' + rows.join(' | '));
  });
  await step('Preis-Vorschlag beim Einkauf und Übernehmen', async () => {
    await p.fill('#cart .cart:nth-child(1) input:nth-of-type(1)', '10'); await p.fill('#cart .cart:nth-child(1) input:nth-of-type(2)', '7,30');
    await p.waitForFunction(() => document.querySelector('#cart .ek').textContent.includes('Vorschlag 0,80'));
    await has('#cart .ek', 'EK 0,73', 'jetzt 1,00');
    await p.click('#cart [data-a="a-preis"]'); await p.waitForSelector('text=auf 0,80 € ändern'); await p.click('#mform button.pri'); await closed(); await toastHas('Preis geändert');
    if (!calls.some(c => c.startsWith('PATCH products') && c.includes('id=eq.p1') && c.includes('"price_cents":80'))) throw new Error('nicht gespeichert');
    await p.fill('#cart .cart:nth-child(1) input:nth-of-type(2)', '9,90');
    await p.waitForFunction(() => document.querySelector('#cart .ek').textContent.includes('Verkauf unter Einkauf'));
  });
  await p.screenshot({ path: out + '/plus-einkauf.png', fullPage: true });
  await step('Ladenhüter: Abverkauf vorschlagen', async () => {
    await p.click('#nav >> text=Regal'); await has('#app', 'Ladenhüter (1)', 'Staubfänger-Riegel');
    await p.click('[data-a="a-abverkauf"]'); await p.waitForSelector('text=Abverkauf: Staubfänger-Riegel'); await p.click('#mform button.pri'); await closed(); await toastHas('Abverkauf gestartet');
    if (!calls.some(c => c.startsWith('PATCH products') && c.includes('id=eq.p3') && c.includes('"sale_cents":50'))) throw new Error('nicht gespeichert');
  });
  await step('Barcode: Kamera-Fenster, Code eintippen, neues Produkt zuordnen', async () => {
    await p.click('[data-a="a-scan"]'); await p.waitForSelector('.scan video');
    await p.waitForTimeout(1200);
    await p.click('[data-a="a-scan-hand"]'); await p.fill('#f_c', '4009876543210'); await p.click('#mform button.pri');
    await p.waitForSelector('text=Welches Produkt ist das?'); await p.selectOption('#f_p', 'p2'); await p.click('#mform button.pri'); await toastHas('Twix hat jetzt einen Barcode');
    if (!calls.some(c => c.startsWith('PATCH products') && c.includes('id=eq.p2') && c.includes('4009876543210'))) throw new Error('nicht gespeichert');
  });
  await step('Barcode: bekannter Code öffnet das Produkt', async () => {
    await p.click('[data-a="a-scan"]'); await p.waitForSelector('.scan'); await p.click('[data-a="a-scan-hand"]'); await p.fill('#f_c', '4001234567890'); await p.click('#mform button.pri');
    await p.waitForSelector('text=Produkt bearbeiten'); if (await p.inputValue('#f_name') !== 'Wasser') throw new Error('falsches Produkt');
    if (await p.inputValue('#f_bc') !== '4001234567890') throw new Error('Barcode-Feld'); await p.click('[data-a="m-x"]'); await closed();
  });
  await step('Barcode: beim Zählen zählt jeder Scan 1 dazu', async () => {
    await p.click('[data-a="a-cnt"]'); await p.waitForSelector('[data-cnt="p4"]'); const vor = Number(await p.inputValue('[data-cnt="p4"]'));
    await p.click('[data-a="a-scan"]'); await p.waitForSelector('.scan'); await p.click('[data-a="a-scan-hand"]'); await p.fill('#f_c', '4001234567890'); await p.click('#mform button.pri');
    await p.waitForTimeout(300); const nach = Number(await p.inputValue('[data-cnt="p4"]')); if (nach !== vor + 1) throw new Error(vor + ' → ' + nach);
    if (await p.isVisible('.scan')) await p.click('[data-a="a-scan-x"]'); await p.click('[data-a="a-cnt-x"]');
  });
  await step('Monatsabschluss: Zahlen, CSV, Druck', async () => {
    await p.click('#nav >> text=Kasse'); await has('#app', 'Monatsabschluss', 'Einnahmen', 'Ergebnis');
    const txt = await p.textContent('#app'); if (!/Ergebnis\s*7,50 €/.test(txt)) throw new Error('Ergebnis falsch');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-a="a-csv"]')]);
    if (dl.suggestedFilename() !== `kiosk-abschluss-${ym}.csv`) throw new Error('Dateiname ' + dl.suggestedFilename());
    const csv = fs.readFileSync(await dl.path(), 'utf8'); if (!csv.startsWith('﻿"Datum";"Text"') || !csv.includes('"Einkauf Rewe";"0,00";"12,50"') || !csv.includes('"Ergebnis";"";"7,50"')) throw new Error('CSV: ' + csv.slice(0, 200));
    await p.selectOption('#amon', '2026-10'); await p.waitForFunction(() => /Ergebnis\s*9,00/.test(document.querySelector('#app').textContent));
    await p.evaluate(() => document.body.classList.add('druck-abschluss')); await p.emulateMedia({ media: 'print' });
    const vis = await p.isVisible('.abschluss-druck'), nav = await p.isVisible('#nav'); await p.emulateMedia({ media: 'screen' }); await p.evaluate(() => document.body.classList.remove('druck-abschluss'));
    if (!vis || nav) throw new Error('Druck: ' + vis + ' ' + nav);
    if (await p.isVisible('.abschluss-druck')) throw new Error('Druckblatt am Bildschirm sichtbar');
  });
  await p.screenshot({ path: out + '/plus-kasse.png', fullPage: true });
  await step('Leute: keine Erinnerungen an offene Beträge', async () => {
    await p.click('#nav >> text=Leute'); const x = await p.textContent('#app');
    if (/Länger offen|Erinnern|erinnert/.test(x)) throw new Error('Erinnerung sichtbar');
  });
  await step('Wunsch abhaken (Start): Gibt es jetzt, Text änderbar, Leider nicht, ohne Nachricht', async () => {
    await p.click('#nav >> text=Bon'); await p.click('.heute [data-a="a-jump"][data-id="sec-wish"]'); await p.click('#sec-wish [data-a="a-wish"][data-id="w1"]'); await p.waitForSelector('text=Wunsch abhaken');
    await has('#modal', '„Mehr Eistee“', '2 Kollegen bekommen');
    const ja = await p.inputValue('#f_t'); if (!ja.includes('„Mehr Eistee“ gibt es jetzt im Kiosk')) throw new Error('Vorlage ja: ' + ja);
    await p.selectOption('#f_w', 'nein'); const nein = await p.inputValue('#f_t'); if (!nein.includes('Leider kann ich das gerade nicht')) throw new Error('Vorlage nein: ' + nein);
    await p.fill('#f_t', 'Eigener Text'); await p.selectOption('#f_w', 'ja');
    if (await p.inputValue('#f_t') !== 'Eigener Text') throw new Error('eigener Text überschrieben');
    await p.click('#mform button.pri'); await closed(); await toastHas('Antwort verschickt');
    if (!calls.some(c => c.includes('a_wish_answer') && c.includes('"p_wish":"w1"') && c.includes('"p_ja":true') && c.includes('Eigener Text'))) throw new Error('nicht gesendet: ' + calls.slice(-3).join(' / '));
    await p.click('[data-a="a-wish"][data-id="w1"]'); await p.selectOption('#f_w', 'still'); await p.click('#mform button.pri'); await closed(); await toastHas('Wunsch erledigt');
    if (!calls.some(c => c.startsWith('PATCH wishes') && c.includes('"done":true'))) throw new Error('still nicht gespeichert');
  });
  await step('Wochenbericht: aus, an, testen', async () => {
    await p.click('#nav >> text=Leute');
    await has('#app', 'Wochenbericht', 'Freitags aufs Handy');
    await p.click('[data-a="a-wb"]'); await toastHas('Wochenbericht ist aus');
    if (!calls.some(c => c.includes('settings') && c.includes('wochenbericht') && c.includes('"0"'))) throw new Error('nicht gespeichert');
    await p.click('[data-a="a-wb-test"]'); await toastHas('Gesendet');
  });
  await p.screenshot({ path: out + '/plus-leute.png', fullPage: true });
  await step('Ohne stufe20 (alte Datenbank): keine neuen Karten, keine Fehler', async () => {
    const bcs = data.products.map(x => x.barcode), wb = data.settings.find(x => x.key === 'wochenbericht');
    data.products.forEach(x => delete x.barcode); data.settings = data.settings.filter(x => x !== wb);
    try {
    await p.reload(); await p.waitForSelector('text=KASSENSTAND');
    await p.click('#nav >> text=Leute'); if ((await p.textContent('#app')).includes('Freitags aufs Handy')) throw new Error('Wochenbericht trotz alter DB');
    await p.click('#nav >> text=Regal'); await p.click('[data-a="a-prod"] >> nth=0').catch(() => {}); await p.waitForTimeout(400);
    if (await p.$('#f_bc')) throw new Error('Barcode-Feld trotz alter DB');
    } finally { data.products.forEach((x, i) => { x.barcode = bcs[i]; }); data.settings.push(wb); }
  });
  console.log('Fehler in der Konsole:', errs);
  await b.close();
  process.exit(failed || errs.length ? 1 : 0);
})();
