// Anmeldemaske der Kollegen mit erfundenen Daten prüfen: gemerkter Name, Suche, Liste.
// Alle Anfragen an Supabase werden hier beantwortet, die echte Datenbank wird nicht berührt.
// Start: im Projektordner `python3 -m http.server 8765`, dann `node tests/kollege-mock.js <Ordner für Bildschirmfotos>`
const { chromium } = require('playwright');
const VORNAMEN = ['Alex', 'Anna', 'Ben', 'Carla', 'Dana', 'Emil', 'Finn', 'Gina', 'Hanna', 'Ida', 'Jan', 'Karl', 'Lena', 'Mia', 'Noah', 'Ole', 'Paul', 'Rosa', 'Sam', 'Tom'];
const names = n => VORNAMEN.slice(0, n).map((v, i) => ({ id: 'id-' + i, vorname: v }));
const state = { vorname: 'Karl', consent: true, saldo: -1250, entries: [{ id: 'e1', day: '2026-11-24', cents: -2000, kind: 'zahlung', undo: false }, { id: 'e2', day: '2026-11-24', cents: 750, kind: 'kauf', undo: false }, { id: 'e3', day: '2026-12-09', cents: 120, kind: 'kauf', undo: false, tuer: true }], tuer_offen: true,
  products: [{ id: 'p1', name: 'Cola', cat: 'Getränke', cents: 100, normal: 100, sale: false, stock: 4 }, { id: 'p2', name: 'Fanta', cat: 'Getränke', cents: 100, normal: 100, sale: false, stock: 0 }] };

(async () => {
  const b = await chromium.launch();
  const FC0 = { mitspielen: true, coins: 270, preis: 250, boxes: 0, titel: null, bon: null, serie: 3, heute: false, werktag: true, quest: false, schuldenfrei: true, rad: true, saison: true, xp: 120, pass: 2,
    items: [{ k: 'sticker', v: 'Cola' }, { k: 'bon', v: 'blau' }, { k: 'titel', v: 'Wichtel' }], alle_sticker: ['Cola', 'Fanta', 'Twix', 'Knoppers'] };
  let fc = { mitspielen: false };
  let failed = 0; const buys = []; let delState = null; let lieferAn = true; let wins = []; let wnews = [];
  const out = process.argv[2] || '.';
  // Standard-Datum vor dem Weihnachtsgruß (23./24.12.) und vor den Gimmicks; null = echte bzw. per clock gesetzte Uhr
  const run = async (title, n, preset, fn, jetzt = '2026-12-20T10:00:00') => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(p => { for (const [k, v] of Object.entries(p)) localStorage.setItem(k, v); }, preset);
    if (jetzt) await ctx.addInitScript(j => { window.KIOSK_JETZT = j; }, jetzt);
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.route('**/kglxlmjhrzeaswqadfnn.supabase.co/**', r => {
      const u = r.request().url();
      if (u.includes('rpc/k_names')) return r.fulfill({ json: names(n) });
      if (u.includes('rpc/k_login')) return r.fulfill({ json: { ok: true, token: 'tok' } });
      if (u.includes('rpc/k_state')) return r.fulfill({ json: state });
      if (u.includes('rpc/k_wins')) return r.fulfill({ json: wins });
      if (u.includes('rpc/k_wish_news')) return r.fulfill({ json: wnews });
      if (u.includes('rpc/k_wish_seen')) { const id = JSON.parse(r.request().postData()).p_wish; buys.push('WSEEN ' + id); wnews = wnews.filter(w => w.id !== id); return r.fulfill({ json: null }); }
      if (u.includes('rpc/k_pickup')) { buys.push('PICKUP ' + r.request().postData()); wins = wins.map(w => ({ ...w, abgeholt: true })); return r.fulfill({ json: true }); }
      if (u.includes('rpc/k_verlauf')) { const on = JSON.parse(r.request().postData()).p_on; buys.push('VERLAUF ' + on); state.verlauf = on; state.verlauf_gefragt = true; if (!on) state.entries.forEach(e => { e.item = null; }); return r.fulfill({ json: on }); }
      if (u.includes('rpc/k_spiel_punkte')) { const b = JSON.parse(r.request().postData()); buys.push('SPIEL ' + b.p_punkte + ' ' + b.p_beitreten); return r.fulfill({ json: { ok: true, dabei: true, best: b.p_punkte, woche_best: b.p_punkte, woche: [{ n: 'Anna', p: 990 }, { n: 'Karl', p: b.p_punkte, ich: true }], gesamt: [{ n: 'Anna', p: 990 }, { n: 'Karl', p: b.p_punkte, ich: true }] } }); }
      if (u.includes('rpc/k_spiel')) return r.fulfill({ json: { dabei: false, best: 0, woche_best: 0, woche: [{ n: 'Anna', p: 990 }], gesamt: [{ n: 'Anna', p: 990 }, { n: 'Ben', p: 400 }] } });
      if (u.includes('rpc/k_clip')) return r.fulfill({ json: { mime: 'video/mp4', b64: require('fs').readFileSync(__dirname + '/clip-test.mp4').toString('base64') } });
      if (u.includes('rpc/k_buy_bar')) { buys.push('BAR ' + r.request().postData()); return r.fulfill({ json: { ok: true, cents: 200, advent: { tag: 9, gewonnen: false } } }); }
      if (u.includes('rpc/k_fc_join')) { const on = JSON.parse(r.request().postData()).p_on; buys.push('FCJOIN ' + on); fc = on ? { ...FC0 } : { mitspielen: false }; return r.fulfill({ json: on }); }
      if (u.includes('rpc/k_fc_claim')) { buys.push('FCCLAIM'); fc = { ...fc, heute: true, serie: fc.serie + 1, coins: fc.coins + 15 }; return r.fulfill({ json: { ok: true, serie: fc.serie, coins: 15 } }); }
      if (u.includes('rpc/k_fc_quest')) { buys.push('FCQUEST'); fc = { ...fc, quest: true, coins: fc.coins + 10 }; return r.fulfill({ json: { ok: true, coins: 10 } }); }
      if (u.includes('rpc/k_fc_box')) { buys.push('FCBOX'); fc = { ...fc, coins: fc.coins - 250, items: [...fc.items, { k: 'titel', v: 'Snack-Legende' }] }; return r.fulfill({ json: { ok: true, stufe: 'legendaer', text: 'Titel „Snack-Legende“' } }); }
      if (u.includes('rpc/k_fc_wheel')) { buys.push('FCRAD'); fc = { ...fc, rad: false, coins: fc.coins + 50 }; return r.fulfill({ json: { ok: true, feld: 7, text: 'Jackpot: +50 Coins' } }); }
      if (u.includes('rpc/k_fc_wear')) { const a = JSON.parse(r.request().postData()); buys.push('FCWEAR ' + a.p_value); fc = { ...fc, [a.p_kind]: a.p_value || null }; return r.fulfill({ json: true }); }
      if (u.includes('rpc/k_fc')) return r.fulfill({ json: fc });
      if (u.includes('rpc/k_buy')) { buys.push(r.request().postData()); return r.fulfill({ json: { ok: true } }); }
      if (u.includes('rpc/k_delivery')) return r.fulfill({ json: delState });
      if (u.includes('rpc/k_info')) return r.fulfill({ json: { liefer_aktiv: lieferAn } });
      if (u.includes('rpc/k_deliver')) { buys.push('DELIVER ' + r.request().postData()); return r.fulfill({ json: { ok: true, summe: 300, advent: { tag: 7, gewonnen: true, produkt: 'Knoppers' } } }); }
      if (u.includes('rpc/k_rate')) { buys.push('RATE ' + r.request().postData()); delState = { ...delState, rating: 4, tip: '10cent' }; return r.fulfill({ json: true }); }
      return r.fulfill({ json: null });
    });
    try { await fn(p, ctx); if (errs.length) throw new Error('Konsole: ' + errs.join(' | ')); console.log('ok  ', title); }
    catch (e) { failed++; console.log('FAIL', title, '|', e.message.split('\n')[0]); }
    await ctx.close();
  };
  const grid = p => p.$$eval('#kgrid button', bs => bs.map(x => x.textContent));
  const login = async p => { await p.fill('#pin', '1234'); await p.click('text=Anmelden'); await p.waitForSelector('.kkopf'); };

  await run('Wenige Namen: Liste ohne Suchfeld', 5, { kcode: 'c' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('text=Wer bist du?');
    if (await p.$('#kq')) throw new Error('Suchfeld bei 5 Namen');
    if ((await grid(p)).length !== 5) throw new Error('Liste');
  });
  await run('Viele Namen: Suche statt Liste', 20, { kcode: 'c' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('#kq');
    if ((await grid(p)).length) throw new Error('Liste ohne Eingabe sichtbar');
    await p.fill('#kq', 'k'); if (JSON.stringify(await grid(p)) !== '["Karl"]') throw new Error('Treffer k: ' + await grid(p));
    await p.fill('#kq', 'xy'); await p.waitForSelector('text=Kein Treffer.');
    await p.fill('#kq', 'A'); if ((await grid(p)).join() !== 'Alex,Anna') throw new Error('Treffer A');
    await p.screenshot({ path: out + '/k-suche.png' });
  });
  await run('Nach Anmeldung merkt sich das Handy den Namen', 20, { kcode: 'c' }, async (p, ctx) => {
    await p.goto('http://localhost:8765/'); await p.fill('#kq', 'Ka'); await p.click('#kgrid >> text=Karl'); await login(p);
    const fav = await p.evaluate(() => localStorage.getItem('kfav'));
    if (!fav || !fav.includes('Karl')) throw new Error('nicht gemerkt: ' + fav);
    await p.screenshot({ path: out + '/k-seite.png', fullPage: true });
    if (await p.$('button.it:has-text("Fanta")')) throw new Error('Produkt ohne Bestand sichtbar');
    if (!(await p.$('button.it:has-text("Cola")'))) throw new Error('Produkt mit Bestand fehlt');
    await p.click('#nav [data-t="konto"]');
    if (!(await p.$('text=Als App auf den Startbildschirm'))) throw new Error('Anleitung fehlt');
    await p.click('text=Als App auf den Startbildschirm'); await p.waitForSelector('text=Zum Home-Bildschirm');
    await p.click('text=PIN ändern'); await p.fill('#f_o', '1234'); await p.fill('#f_n', '5678'); await p.fill('#f_w', '5679'); await p.click('#mform button.pri');
    await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('nicht gleich'), null, { timeout: 5000 });
    const sal = await p.$eval('.big span.pos', x => x.textContent).catch(() => null);  // im Reiter Konto
    if (sal !== '12,50 €') throw new Error('Guthaben nicht grün: ' + sal);
    await p.click('text=Abmelden'); await p.waitForSelector('text=Weiter als Karl');
    if (await p.$('#kq')) throw new Error('Suchfeld trotz Favorit');
    await p.screenshot({ path: out + '/k-favorit.png' });
    await p.click('text=Andere Person'); await p.waitForSelector('#kq');
    await p.click('text=Zurück zu meinem Namen'); await p.waitForSelector('text=Weiter als Karl');
    await p.click('text=Weiter als Karl'); await p.waitForSelector('text=Hallo Karl');
  });
  await run('Vergessen entfernt den Namen', 20, { kcode: 'c', ktoken: 'tok', kfav: JSON.stringify({ id: 'id-11', n: 'Karl' }) }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
    await p.click('#nav [data-t="konto"]'); await p.click('[data-a="k-forget"]');
    if (await p.evaluate(() => localStorage.getItem('kfav'))) throw new Error('noch gespeichert');
  });
  await run('Gemerkter Name, der nicht mehr existiert, wird verworfen', 5, { kcode: 'c', kfav: JSON.stringify({ id: 'weg', n: 'Weg' }) }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('text=Wer bist du?');
    if (await p.$('text=Weiter als Weg')) throw new Error('alter Name angezeigt');
    if (await p.evaluate(() => localStorage.getItem('kfav'))) throw new Error('nicht verworfen');
  });
  await run('Anschreiben: Anzahl per Knopf, Buchen-Knopf frei', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
    await p.click('button.it:has-text("Cola")'); await p.waitForSelector('.qty');
    if (await p.$('#modal select')) throw new Error('noch Auswahlliste');
    await p.click('.qty [data-q="3"]'); await p.waitForSelector('#modal >> text=3,00 €');
    const q = await p.$('.qty').then(e => e.boundingBox()), ok = await p.$('[data-q="ok"]').then(e => e.boundingBox());
    if (q.y + q.height > ok.y) throw new Error('Anzahl überlappt den Buchen-Knopf');
    await p.screenshot({ path: (process.argv[2] || '.') + '/k-kauf.png' });
    const n = buys.length; await p.click('[data-q="ok"]'); await p.waitForSelector('#modal', { state: 'hidden' });
    await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('angeschrieben'), null, { timeout: 5000 });
    if (!buys.slice(n).some(x => x.includes('"p_qty":3'))) throw new Error('falsche Menge: ' + buys.slice(n));
    await p.click('button.it:has-text("Cola")'); await p.click('[data-q="x"]'); await p.waitForSelector('#modal', { state: 'hidden' });
    if (buys.length !== n + 1) throw new Error('Abbrechen hat gebucht');
  });
  await run('Kleines Handy: „bar“ erreichbar, Info-Knopf überlappt Liefern nicht', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    await p.setViewportSize({ width: 320, height: 568 });
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
    const cta = await p.$('.express-cta [data-a="k-cart"]');
    if (cta) {
      const a = await cta.boundingBox(), i = await p.$eval('.express-cta .ii', e => { const r = e.getBoundingClientRect(); return { x: r.x - 13, w: r.width + 26 }; });
      if (i.x < a.x + a.width) throw new Error('Tippfläche des i überlappt Liefern');
    }
    await p.click('button.it:has-text("Cola")'); await p.waitForSelector('[data-q="bar"]'); await p.waitForTimeout(600);
    const bar = await p.$eval('[data-q="bar"]', e => { const r = e.getBoundingClientRect(); return r.bottom; });
    if (bar > 568) throw new Error('bar unterhalb des Bildschirms: ' + bar);
    await p.screenshot({ path: (process.argv[2] || '.') + '/k-klein.png' });
    await p.click('[data-q="x"]');
  });
  await run('Nur Listenansicht mit Foto, Kategorien, Marke oben', 5, { kcode: 'c', ktoken: 'tok', kview: 'kacheln' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
    if (await p.$('.tile, [data-a="k-view"]')) throw new Error('Kacheln noch da');
    if (!(await p.$('.itw:has(button.it.prow:has-text("Cola")) .pfoto'))) throw new Error('kein Foto in der Liste');
    await p.click('.itw:has(button.it.prow:has-text("Cola")) [data-a="k-zoom"]'); await p.waitForSelector('#modal .pgross .pbild');
    if (!(await p.textContent('#modal')).includes('Cola')) throw new Error('Großansicht ohne Namen');
    if (await p.$('#modal [data-q]')) throw new Error('Foto antippen öffnet Kaufdialog');
    await p.click('#modal [data-a="m-close"]'); await p.waitForSelector('#modal', { state: 'hidden' });
    await p.click('.itw:has(button.it.prow:has-text("Cola")) [data-a="k-zoom"]'); await p.waitForSelector('#modal .pgross');
    await p.mouse.click(5, 400); await p.waitForSelector('#modal', { state: 'hidden' });
    if (!(await p.textContent('.kkopf')).includes('Francos Kiosk')) throw new Error('Name fehlt');
    const pl = await p.$eval('button.it.prow .plus', e => { const r = e.getBoundingClientRect(), s = e.querySelector('svg').getBoundingClientRect(); return Math.abs((r.x + r.width / 2) - (s.x + s.width / 2)) + Math.abs((r.y + r.height / 2) - (s.y + s.height / 2)); });
    if (pl > 1.5) throw new Error('Plus nicht mittig: ' + pl);
    const st = await p.$eval('.star', e => { const r = e.getBoundingClientRect(); return Math.abs(r.width - r.height); });
    if (st > 0.5) throw new Error('Stern nicht rund');
    await p.click('[data-a="k-kat"][data-v="Getränke"]'); await p.waitForSelector('[data-a="k-kat"].on:has-text("Getränke")');
  });
  await run('Kategorien: Energy unter Getränke, Reihenfolge Getränke, Süßes, Herzhaft', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    const extra = [{ id: 'q1', name: 'Zero Energy', cat: 'Energy', cents: 120, normal: 120, sale: false, stock: 2 }, { id: 'q2', name: 'Salami-Sticks', cat: 'Herzhaft', cents: 200, normal: 200, sale: false, stock: 2 },
      { id: 'q3', name: 'Golden Bridge Müsliriegel Erdnuss mit extra langem Namen', cat: 'Süßes', cents: 30, normal: 30, sale: false, stock: 2 }];
    state.products.push(...extra);
    try {
      await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
      const tabs = await p.$$eval('[data-a="k-kat"]', bs => bs.map(b => b.dataset.v));
      const soll = ['Alle', 'Getränke', 'Süßes', 'Herzhaft'];
      if (tabs.join() !== soll.join()) throw new Error('Reiter: ' + tabs.join());
      await p.click('[data-a="k-kat"][data-v="Getränke"]'); await p.waitForSelector('button.it.prow:has-text("Zero Energy")');
      if (await p.evaluate(() => document.documentElement.scrollWidth) > 390) throw new Error('Seite zu breit');
      await p.click('[data-a="k-kat"][data-v="Süßes"]'); await p.waitForTimeout(300);
      const r = await p.$$eval('button.it.prow .plus', xs => [...new Set(xs.map(x => Math.round(x.getBoundingClientRect().right)))]);
      if (r.length !== 1) throw new Error('Plus nicht bündig: ' + r.join());
    } finally { state.products.splice(-extra.length); }
  });
  await run('Antwort auf Wunsch: Karte oben, gibt es jetzt / leider nicht, „danke“ blendet aus', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    wnews = [{ id: 'w1', text: 'Vanilla Coke', ja: true, nachricht: 'Gute Nachricht: „Vanilla Coke“ gibt es jetzt im Kiosk.' }, { id: 'w2', text: 'Gummibärchen', ja: false, nachricht: null }];
    try {
      await p.goto('http://localhost:8765/'); await p.waitForSelector('.paper.wnews');
      const ks = await p.$$eval('.paper.wnews', xs => xs.map(x => x.className + ' | ' + x.textContent.replace(/\s+/g, ' ')));
      if (ks.length !== 2 || !/ja/.test(ks[0]) || !ks[0].includes('Dein Wunsch ist da') || !ks[0].includes('gibt es jetzt im Kiosk')) throw new Error('Karte 1: ' + ks[0]);
      if (!ks[1].includes('Zu deinem Wunsch') || !ks[1].includes('„Gummibärchen“ kann leider gerade nicht ins Sortiment')) throw new Error('Karte 2: ' + ks[1]);
      await p.click('.paper.wnews.ja [data-a="k-wseen"]'); await p.waitForFunction(() => document.querySelectorAll('.paper.wnews').length === 1);
      await p.waitForTimeout(300); if (!buys.includes('WSEEN w1')) throw new Error('gelesen nicht gemeldet');
      await p.reload(); await p.waitForSelector('.kkopf'); await p.waitForTimeout(500);
      if (await p.$$eval('.paper.wnews', xs => xs.length) !== 1) throw new Error('nach Neuladen falsch');
      await p.screenshot({ path: out + '/k-wunsch-antwort.png' });
    } finally { wnews = []; }
  });
  await run('Konto: zuletzt bezahlt, Erklärvideo, Einladungslink', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf'); await p.click('#nav [data-t="konto"]');
    const z = await p.$eval('.ln:has-text("Zuletzt bezahlt")', e => e.textContent.replace(/\s+/g, ' ').trim());
    if (!z.includes('24.11.') || !z.includes('20,00 €')) throw new Error('Zuletzt bezahlt: ' + z);
    if (!(await p.$('video.erklaer[src^="video/erste-schritte.mp4"]'))) throw new Error('Video fehlt');
    await p.waitForFunction(() => document.querySelector('video.erklaer').readyState >= 1, null, { timeout: 8000 });
    const d = await p.$eval('video.erklaer', v => v.duration); if (!(d > 30)) throw new Error('Video zu kurz: ' + d);
    if (!(await p.textContent('.linkbox')).includes('?k=c')) throw new Error('Einladungslink falsch');
    await p.screenshot({ path: out + '/k-konto.png', fullPage: true });
  });
  await run('Kiosk-Express: Lieferkorb, Mindestwert, Bestellung, Adventsgewinn', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
    await p.click('[data-a="k-cart"]'); await p.waitForSelector('#cartbar');
    await p.click('button.it:has-text("Cola")'); await p.click('.qty [data-q="2"]'); await p.click('[data-q="ok"]');
    await p.waitForSelector('#cartbar >> text=2,00 €');
    if (!(await p.$('#cartbar [data-a="k-cart-ok"][disabled]'))) throw new Error('Bestellen trotz unter 3 € möglich');
    await p.waitForSelector('#cartbar >> text=steht der Lieferant nicht auf');
    await p.click('button.it:has-text("Cola")'); await p.click('[data-q="ok"]');
    await p.waitForSelector('#cartbar [data-a="k-cart-ok"]:not([disabled])');
    await p.screenshot({ path: (process.argv[2] || '.') + '/k-express.png' });
    await p.click('[data-a="k-cart-ok"]'); await p.fill('#f_o', '2.14'); await p.click('#mform button.pri');
    await p.waitForSelector('text=Gewonnen!');
    if (!buys.some(x => x.startsWith('DELIVER') && x.includes('"qty":3') && x.includes('2.14'))) throw new Error('Bestellung falsch: ' + buys.join(' | '));
    if (await p.evaluate(() => localStorage.getItem('kbuero')) !== '2.14') throw new Error('Büro nicht gemerkt');
    await p.screenshot({ path: (process.argv[2] || '.') + '/k-advent.png' });
    await p.click('[data-a="m-close"]'); if (await p.$('#cartbar')) throw new Error('Lieferkorb bleibt offen');
  });
  lieferAn = false;
  await run('Kiosk-Express ausgeschaltet: Hinweis statt Knopf', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
    if (await p.$('[data-a="k-cart"]:not([disabled])')) throw new Error('Lieferknopf trotz Pause');
    if (!(await p.$('.express-off'))) throw new Error('kein Hinweis');
  });
  lieferAn = true;
  delState = { id: 'd1', status: 'geliefert', rating: null, tip: null, total_cents: 300 };
  await run('Kiosk-Express: Bewertung mit Trinkgeld', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('text=Wie war die Lieferung?');
    await p.click('[data-a="k-rate"][data-v="4"]'); await p.click('[data-a="k-tip"][data-v="10cent"]'); await p.click('[data-a="k-rate-ok"]');
    await p.waitForFunction(() => !document.querySelector('[data-a="k-rate-ok"]')); await p.click('#nav [data-t="buchungen"]');
    await p.waitForSelector('text=Danke für 4 von 5 Schokoriegeln');
    if (!buys.some(x => x.startsWith('RATE') && x.includes('"p_rating":4') && x.includes('10cent'))) throw new Error('Bewertung falsch');
  });
  state.verlauf = false; state.entries.push({ id: 'e3', day: '2026-11-30', cents: 200, kind: 'kauf', undo: false, item: '2 × Cola' });
  await run('Produktverlauf: anzeigen, einschalten, ausschalten', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    await p.goto('http://localhost:8765/'); await p.click('#nav [data-t="buchungen"]'); await p.waitForSelector('text=Produkte werden nicht gespeichert');
    const rows = await p.$$eval('.paper:has(h2:text-is("Deine Buchungen")) .brow .bt b', xs => xs.map(x => x.textContent.trim()));
    if (!rows.some(t => t.endsWith('2 × Cola')) || !rows.some(t => t.endsWith('Kauf'))) throw new Error('Einträge: ' + rows.join(' | '));
    await p.click('[data-a="k-verlauf"]'); await p.waitForSelector('text=Produkte werden gespeichert');
    if (!buys.includes('VERLAUF true')) throw new Error('nicht eingeschaltet');
    await p.screenshot({ path: out + '/k-verlauf.png', fullPage: true });
    await p.click('[data-a="k-verlauf"]'); await p.waitForSelector('text=Produktverlauf ausschalten?'); await p.click('[data-a="m-x"]');
    if (buys.includes('VERLAUF false')) throw new Error('trotz Abbruch ausgeschaltet');
    await p.click('[data-a="k-verlauf"]'); await p.click('#mform button.pri'); await p.waitForSelector('text=Produkte werden nicht gespeichert');
    if (!buys.includes('VERLAUF false')) throw new Error('nicht ausgeschaltet');
    if (await p.$('text=2 × Cola')) throw new Error('Produkt nach Ausschalten noch sichtbar');
  });
  await run('Einwilligung nennt den freiwilligen Produktverlauf', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    state.consent = false; await p.goto('http://localhost:8765/'); await p.waitForSelector('text=Welche Produkte du kaufst, nur wenn du das selbst einschaltest');
    await p.click('text=Genau nachlesen'); await p.waitForSelector('text=Freiwillig: Produkte im Verlauf'); state.consent = true;
  });
  await run('Adventsgewinn: Fenster 5 Sekunden, Liste, Abgeholt', 5, { kcode: 'c', ktoken: 'tok', kview: 'liste' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
    if (await p.$('text=Deine Adventsgewinne')) throw new Error('Liste ohne Gewinn sichtbar');
    await p.evaluate(() => adventPopup({ tag: 2, gewonnen: true, produkt: 'Knoppers' }));
    await p.waitForSelector('text=Gewonnen!');
    if (!(await p.$eval('#advok', b => b.disabled))) throw new Error('Knopf sofort aktiv');
    await p.waitForTimeout(3000); if (!(await p.$eval('#advok', b => b.disabled))) throw new Error('nach 3 s schon aktiv');
    await p.waitForFunction(() => !document.querySelector('#advok').disabled, null, { timeout: 4000 });
    await p.click('#advok'); await p.waitForSelector('#modal', { state: 'hidden' });
    wins = [{ day: '2026-12-02', produkt: 'Knoppers', abgeholt: false }]; await p.reload(); await p.click('#nav [data-t="buchungen"]');
    await p.waitForSelector('text=Deine Adventsgewinne'); await p.waitForSelector('text=02.12. Knoppers');
    await p.screenshot({ path: out + '/k-advent.png', fullPage: true });
    await p.click('[data-a="k-pickup"]'); await p.waitForSelector('text=abgeholt ✓');
    if (!buys.some(x => x.startsWith('PICKUP') && x.includes('2026-12-02'))) throw new Error('nicht gesendet');
  });
  await run('Produktverlauf: einmal fragen, Nein', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    state.verlauf = false; state.verlauf_gefragt = false; const n = buys.length;
    await p.goto('http://localhost:8765/'); await p.waitForSelector('text=Neu: Was hast du gekauft?');
    await p.screenshot({ path: out + '/k-vfrage.png' });
    await p.click('[data-a="k-vfrage"][data-on=""]'); await p.waitForSelector('text=bleibt aus');
    if (buys.slice(n).join() !== 'VERLAUF false') throw new Error('gesendet: ' + buys.slice(n).join());
    await p.reload(); await p.waitForSelector('.kkopf'); await p.waitForTimeout(500);
    if (await p.isVisible('text=Neu: Was hast du gekauft?')) throw new Error('fragt erneut');
  });
  await run('Produktverlauf: einmal fragen, Ja', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    state.verlauf = false; state.verlauf_gefragt = false; const n = buys.length;
    await p.goto('http://localhost:8765/'); await p.waitForSelector('text=Neu: Was hast du gekauft?');
    await p.click('[data-a="k-vfrage"][data-on="1"]'); await p.waitForSelector('#modal', { state: 'hidden' }); await p.click('#nav [data-t="buchungen"]'); await p.waitForSelector('text=Produkte werden gespeichert');
    if (buys.slice(n).join() !== 'VERLAUF true') throw new Error('gesendet: ' + buys.slice(n).join());
  });
  await run('Bar bezahlt: eigener Knopf, nichts auf den Schuldschein', 5, { kcode: 'c', ktoken: 'tok', kview: 'liste' }, async p => {
    const n = buys.length;
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
    await p.click('[data-a="k-buy"][data-id="p1"]'); await p.waitForSelector('[data-q="bar"]');
    await p.click('[data-q="2"]'); await p.waitForTimeout(400); await p.screenshot({ path: out + '/k-bar.png' }); await p.click('[data-q="bar"]');
    await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('in die Kasse'), null, { timeout: 5000 });
    if (!buys.slice(n).some(x => x.startsWith('BAR') && x.includes('"p_qty":2'))) throw new Error('gesendet: ' + buys.slice(n).join());
    if (buys.slice(n).some(x => x.includes('p_product') && !x.startsWith('BAR'))) throw new Error('auch angeschrieben');
  });
  await run('Advent: Türkauf mit Hinweis, Türchen statt Rückgängig, Weihnachtslook', 5, { kcode: 'c', ktoken: 'tok', kview: 'liste' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
    if (!await p.evaluate(() => document.documentElement.classList.contains('xmas') === (new Date().getMonth() === 11))) throw new Error('Weihnachtslook falsch');
    await p.click('#nav [data-t="buchungen"]'); await p.waitForSelector('text=Türchen geöffnet'); await p.click('#nav [data-t="kiosk"]');
    await p.click('[data-a="k-buy"][data-id="p1"]'); await p.waitForSelector('.tuer-hint');
    if (!(await p.textContent('.tuer-hint')).includes('nicht mehr rückgängig')) throw new Error('Hinweis fehlt');
    await p.waitForTimeout(400); await p.screenshot({ path: out + '/k-tuer.png' }); await p.click('[data-q="x"]');
    state.tuer_offen = false;
    await p.goto('http://localhost:8765/'); await p.click('[data-a="k-buy"][data-id="p1"]'); await p.waitForSelector('[data-q="bar"]');
    if (await p.$('.tuer-hint')) throw new Error('Hinweis trotz geöffneter Tür'); await p.click('[data-q="x"]'); state.tuer_offen = true;
  });
  await run('Favoriten: Stern heftet Produkt oben an , Coins nicht im Sortiment', 5, { kcode: 'c', ktoken: 'tok', kview: 'liste' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf');
    const n = buys.length;
    const last = await p.$$eval('button.it[data-a="k-buy"]', xs => xs[xs.length - 1].dataset.id);
    await p.click(`.star[data-id="${last}"]`); await p.waitForSelector('h2:has-text("Favoriten")');
    if (await p.$eval('button.it[data-a="k-buy"]', x => x.dataset.id) !== last) throw new Error('Favorit nicht oben');
    if (buys.length !== n) throw new Error('Stern hat etwas gekauft oder gesendet');
    await p.reload(); await p.waitForSelector('h2:has-text("Favoriten")');
    await p.$eval('h2:has-text("Favoriten")', h => h.scrollIntoView()); await p.waitForTimeout(400); await p.screenshot({ path: out + '/k-fav.png' });
    if (await p.$('#app h2:has-text("Franco-Coins")')) throw new Error('Coins stehen im Sortiment');
    await p.click(`.star[data-id="${last}"]`); await p.waitForFunction(() => !document.querySelector('.paper h2') || ![...document.querySelectorAll('h2')].some(h => /Favoriten/.test(h.textContent)));
  });
  await run('Spiele: Reiter, Snake bis Game over, Bestenliste eintragen', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    const n = buys.length;
    await p.goto('http://localhost:8765/'); await p.waitForSelector('#nav [data-t="spiele"]');
    await p.click('#nav [data-t="spiele"]'); await p.click('[data-a="k-sp"][data-v="snake"]'); await p.waitForSelector('#snake'); await p.waitForSelector('.rang li:has-text("Anna")');
    await p.waitForTimeout(300); await p.screenshot({ path: out + '/k-snake.png' });
    // Futter direkt vor die Schlange legen geht nicht von außen; also einfach starten und gegen die Wand fahren
    await p.click('[data-a="k-snake"][data-d="p"]');
    await p.waitForSelector('text=GAME OVER', { timeout: 8000 });
    if (buys.slice(n).length) throw new Error('ohne Punkte etwas gesendet: ' + buys.slice(n));
    await p.evaluate(() => kSpieleNach(120)); await p.click('[data-a="k-spiel-ja"]');
    await p.waitForSelector('.rang li.ich:has-text("120")');
    if (buys.slice(n).join() !== 'SPIEL 120 true') throw new Error(buys.slice(n).join());
    await p.screenshot({ path: out + '/k-snake2.png', fullPage: true });
    await p.click('#nav [data-t="kiosk"]'); await p.waitForSelector('.kkopf');
  });
  await run('Franco-Coins: Einladung, Nein danke, doch mitspielen', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    fc = { mitspielen: false }; const n = buys.length;
    await p.goto('http://localhost:8765/'); await p.click('#nav [data-t="spiele"]'); await p.waitForSelector('text=Neu: Franco-Coins');
    await p.click('[data-a="fc-no"]'); await p.waitForSelector('text=Doch mitspielen');
    if (buys.length !== n) throw new Error('Nein danke hat etwas gesendet');
    await p.click('[data-a="fc-join"]'); await p.waitForSelector('#fc .num');
    if (buys.slice(n).join() !== 'FCJOIN true') throw new Error(buys.slice(n).join());
  });
  await run('Franco-Coins: abholen, Aufgabe, Geschenk, Glücksrad, Album, Pass, Aussteigen', 5, { kcode: 'c', ktoken: 'tok' }, async p => {
    fc = { ...FC0 }; const n = buys.length;
    await p.goto('http://localhost:8765/'); await p.click('#nav [data-t="spiele"]'); await p.waitForSelector('#fc');
    await p.screenshot({ path: out + '/k-fc.png' });
    await p.click('[data-a="fc-claim"]'); await p.waitForSelector('text=Heute abgeholt');
    await p.click('[data-a="fc-quest"]'); await p.waitForSelector('text=+10 ✓');
    await p.click('[data-a="fc-box"]'); await p.waitForSelector('#lb'); await p.click('#lb'); await p.waitForSelector('text=Legendär');
    await p.screenshot({ path: out + '/k-fc-box.png' }); await p.click('[data-a="m-close"]');
    await p.waitForSelector('.fc-titel', { state: 'detached' }).catch(() => {});
    await p.click('#fc [data-a="fc-rad"]'); await p.click('#radgo'); await p.waitForSelector('text=Jackpot: +50 Coins', { timeout: 6000 });
    await p.screenshot({ path: out + '/k-fc-rad.png' }); await p.click('[data-a="m-close"]');
    await p.click('[data-a="fc-album"]'); await p.waitForSelector('text=Sammelalbum · 1/4');
    await p.click('[data-a="fc-wear"][data-v="Snack-Legende"]'); await p.waitForSelector('#app .fc-titel >> text=Snack-Legende');
    await p.click('[data-a="fc-wear"][data-v="blau"]'); await p.waitForSelector('#app.bon-blau');
    await p.waitForTimeout(400); await p.screenshot({ path: out + '/k-fc-album.png' }); await p.click('[data-a="m-close"]');
    await p.click('[data-a="fc-pass"]'); await p.waitForSelector('text=Stufe 2/10'); await p.waitForTimeout(400); await p.screenshot({ path: out + '/k-fc-pass.png' }); await p.click('[data-a="m-close"]');
    await p.click('[data-a="fc-album"]'); await p.click('[data-a="fc-leave"]'); await p.waitForSelector('text=Bei Franco-Coins aussteigen?'); await p.click('#mform button.pri');
    await p.waitForSelector('text=Doch mitspielen');
    const sent = buys.slice(n).join();
    for (const k of ['FCCLAIM', 'FCQUEST', 'FCBOX', 'FCRAD', 'FCWEAR Snack-Legende', 'FCWEAR blau', 'FCJOIN false']) if (!sent.includes(k)) throw new Error('fehlt ' + k + ': ' + sent);
  });
  await run('Wochenspruch und Clip: im Advent nicht, sonst nur nach einem Einkauf (Spruch wöchentlich, Clip monatlich)', 5, { kcode: 'c', ktoken: 'tok', kfav: JSON.stringify({ id: 'id-11', n: 'Karl' }) }, async p => {
    const kauf = async bar => { await p.click('button.it:has-text("Cola")'); await p.waitForSelector('.qty'); await p.click(bar ? '[data-q="bar"]' : '[data-q="ok"]');
      if (bar) { const ok = await p.waitForSelector('#advok:not([disabled])', { timeout: 9000 }); await ok.click(); } }; // Mock meldet Türchen; Pop-up erst danach
    const nichts = async () => { await p.waitForTimeout(4500); if (await p.$('.gewinn')) throw new Error('Pop-up ohne Anlass'); };
    await p.clock.setFixedTime(new Date(2026, 11, 18, 10));
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf'); await kauf(false); await nichts();
    await p.clock.setFixedTime(new Date(2027, 0, 22, 10)); // Freitag: Spruch und Clip fällig
    await p.reload(); await p.waitForSelector('.kkopf'); await p.click('.kkopf', { position: { x: 20, y: 20 } }); await p.waitForTimeout(800);
    if (await p.$('.gewinn')) throw new Error('Pop-up ohne Einkauf');
    await kauf(false); await p.waitForSelector('.gewinn .gw-spruch', { timeout: 10000 }); await p.waitForTimeout(1300);
    await p.screenshot({ path: out + '/k-spruch.png' });
    const an = await p.evaluate(() => getComputedStyle(document.querySelector('.gw-karte')).animationName + '|' + getComputedStyle(document.querySelector('.gw-band')).animationName);
    if (an !== 'gwsanft|none') throw new Error('Spruch wackelt: ' + an);
    const t1 = await p.textContent('.gw-spruch p');
    await p.click('.gw-spruch button'); await p.waitForTimeout(800);
    if (await p.$('.gewinn')) throw new Error('Spruch nicht zu oder Clip im selben Einkauf');
    await kauf(true); await p.waitForSelector('.gewinn video', { state: 'attached', timeout: 10000 });
    if (!(await p.textContent('.gw-band')).includes('Danke für deinen Einkauf')) throw new Error('Clip-Band');
    if (await p.evaluate(() => getComputedStyle(document.querySelector('.gewinn')).pointerEvents) !== 'none') throw new Error('Clip anklickbar');
    await p.waitForFunction(() => { const v = document.querySelector('.gewinn video'); return v && v.currentTime > 0.2 && !v.error; }, null, { timeout: 5000 }); // läuft wirklich (CSP media-src blob:)
    await p.click('.gw-x', { force: true }); await p.waitForSelector('.gewinn', { state: 'detached', timeout: 2000 }); // X beendet früher
    await p.reload(); await p.waitForSelector('.kkopf'); await kauf(false); await nichts(); // gleiche Woche, gleicher Monat
    await p.clock.setFixedTime(new Date(2027, 0, 29, 10));
    await p.reload(); await p.waitForSelector('.kkopf'); await kauf(true); await p.waitForSelector('.gw-spruch', { timeout: 10000 });
    if ((await p.textContent('.gw-spruch p')) === t1) throw new Error('gleicher Spruch wie letzte Woche');
    const fehler = await p.evaluate(() => { // Tagesbindung und Start am 25.12. über viele Personen und Tage
      const f = []; const alt = localStorage.getItem('kfav');
      for (let n = 0; n < 30; n++) { localStorage.setItem('kfav', JSON.stringify({ id: 'p' + n, n: 'X' }));
        for (let d = 0; d < 70; d++) { const now = new Date(2026, 11, 20 + d, 10), wt = (now.getDay() + 6) % 7;
          localStorage.removeItem('clip'); localStorage.removeItem('spruch');
          const c = monatsClip(now), sp = wochenspruch(now);
          if (now < new Date(2026, 11, 25) && (c || sp)) f.push('vor Start ' + now);
          if (c && CLIP_TAGE[c.name] && !CLIP_TAGE[c.name].includes(wt)) f.push(c.name + ' am Tag ' + wt);
          if (sp && sp.t === SPRUCH_MO && wt !== 0) f.push('Montagsspruch am Tag ' + wt);
          if (sp && !sp.t) f.push('leerer Spruch ' + now); } }
      localStorage.setItem('kfav', alt); return f.slice(0, 5); });
    if (fehler.length) throw new Error(fehler.join('; '));
  }, null);
  const KARL = { kcode: 'c', ktoken: 'tok', kfav: JSON.stringify({ id: 'id-11', n: 'Karl' }) };
  await run('Weihnachtsgruß am 23.12.: kommt beim Öffnen, Mundart wechseln, X schließt, danach nie wieder', 5, KARL, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.gewinn .wgruss', { timeout: 8000 });
    const tabs = await p.$$eval('.wg-tabs button', bs => bs.map(x => x.textContent));
    if (tabs.join() !== 'Sächsisch,Gen Alpha,Hessisch') throw new Error('Knöpfe: ' + tabs);
    if (!(await p.textContent('.gw-band')).includes('Frohe Weihnachten')) throw new Error('Band');
    await p.waitForSelector('.wg-tabs button[data-n="xmas-hessisch"]:not([disabled])');
    await p.click('.wg-tabs button[data-n="xmas-hessisch"]');
    await p.waitForFunction(() => { const v = document.querySelector('.wgruss video'); return v && !v.hidden && v.currentTime > 0.2 && !v.error; }, null, { timeout: 5000 });
    await p.waitForTimeout(500); await p.screenshot({ path: out + '/k-weihnachtsgruss.png' });
    const src1 = await p.$eval('.wgruss video', v => v.src);
    await p.click('.wg-tabs button[data-n="xmas-saechsisch"]', { force: true });
    await p.waitForFunction(s => { const v = document.querySelector('.wgruss video'); return v.src !== s && v.currentTime > 0.2; }, src1, { timeout: 5000 });
    if (!(await p.getAttribute('.wg-tabs button[data-n="xmas-saechsisch"]', 'class')).includes('pri')) throw new Error('Wahl nicht markiert');
    await p.click('.gw-x', { force: true }); await p.waitForSelector('.gewinn', { state: 'detached', timeout: 2000 });
    await p.reload(); await p.waitForSelector('.kkopf'); await p.waitForTimeout(1500);
    if (await p.$('.wgruss')) throw new Error('kommt ein zweites Mal');
  }, '2026-12-23T10:00:00');
  await run('Weihnachtsgruß am 24.12.: jedes Video einmal bis zum Ende, nach dem dritten geht er zu', 5, KARL, async p => {
    await p.goto('http://localhost:8765/');
    for (const [i, n] of ['xmas-genalpha', 'xmas-hessisch', 'xmas-saechsisch'].entries()) {
      await p.waitForSelector(`.wg-tabs button[data-n="${n}"]:not([disabled])`, { timeout: 8000 });
      await p.click(`.wg-tabs button[data-n="${n}"]`);
      if (i < 2) { // Testclip dauert 2 s; danach bleibt der Gruß offen, der Knopf ist abgehakt
        await p.waitForSelector(`.wg-tabs button[data-n="${n}"][disabled]`, { timeout: 8000 });
        if (!(await p.textContent(`.wg-tabs button[data-n="${n}"]`)).startsWith('✓')) throw new Error('nicht abgehakt');
        if (!(await p.isVisible('text=Noch eine andere Mundart?'))) throw new Error('Hinweis fehlt');
        if (!(await p.$('.gewinn'))) throw new Error('zu früh zu');
        if (i === 1) await p.screenshot({ path: out + '/k-weihnachtsgruss-2.png' });
      }
    }
    await p.waitForSelector('.gewinn', { state: 'detached', timeout: 8000 });
  }, '2026-12-24T09:00:00');
  await run('Weihnachtsgruß: Zurückgesetzte Person sieht ihn noch einmal, andere nicht', 5, { ...KARL, 'wgruss:Karl': '1' }, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf'); await p.waitForTimeout(1500);
    if (await p.$('.wgruss')) throw new Error('Karl sieht ihn trotz gesehen');
    if (await p.evaluate(() => namensPruef('Henry')) !== '4bjb3f' || !(await p.evaluate(() => WGRUSS_NOCHMAL.includes(namensPruef('henry'))))) throw new Error('Prüfwert');
    await p.evaluate(() => { WGRUSS_NOCHMAL.push(namensPruef('Karl')); weihnachtsgruss.da = false; weihnachtsgruss(); });
    await p.waitForSelector('.wgruss', { timeout: 3000 });
    if (await p.evaluate(() => localStorage.getItem('wgruss:Karl')) !== '2') throw new Error('nicht neu gemerkt');
    await p.evaluate(() => { document.querySelector('.gw-x').click(); weihnachtsgruss.da = false; }); await p.waitForSelector('.gewinn', { state: 'detached' });
    await p.evaluate(() => weihnachtsgruss()); await p.waitForTimeout(800);
    if (await p.$('.wgruss')) throw new Error('kommt nach dem Neu-Sehen ein drittes Mal');
  }, '2026-12-23T12:00:00');
  await run('Kein Weihnachtsgruß am 25.12.', 5, KARL, async p => {
    await p.goto('http://localhost:8765/'); await p.waitForSelector('.kkopf'); await p.waitForTimeout(1500);
    if (await p.$('.wgruss')) throw new Error('Gruß am 25.12.');
  }, '2026-12-25T10:00:00');
  await b.close();
  process.exit(failed ? 1 : 0);
})();
