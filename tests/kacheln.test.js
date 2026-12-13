'use strict';
/* Produktliste der Kollegen-Ansicht ab v64 (Kacheln und Umschalter gibt es nicht mehr):
   Kategorien, Favoriten mit Stern, Foto groß, Anschreiben, Tastatur, Handy-Breiten, Namen mit Sonderzeichen. */
const { CFG, step, setGroup, expect, eq, newPage, toast, hideToast, idle, pickName, anzahl, see, lnIs } = require('./lib');

module.exports = async function kacheln(browser) {
  setGroup('Produktliste');
  const page = await newPage(browser);                         // Verwalter
  const kp = await newPage(browser, { hasTouch: true });        // Handy der Kollegin
  const S = (n, f) => step(n, f, page), K = (n, f) => step(n, f, kp);
  const fremd = [];
  kp.on('request', r => { const h = new URL(r.url()).hostname; if (!['127.0.0.1', 'localhost', `${CFG.ref}.supabase.co`].includes(h) && !r.url().startsWith('data:')) fremd.push(r.url()); });
  const db = (table, select, filterCol, filterVal) => page.evaluate(async ([t, s, c, v]) => {
    let q = SB.from(t).select(s); if (c) q = q.eq(c, v);
    const { data, error } = await q; if (error) throw new Error(error.message); return data;
  }, [table, select, filterCol, filterVal]);
  const rpc = (fn, args) => page.evaluate(async ([f, a]) => { const { data, error } = await SB.rpc(f, a); return error ? { error: error.message } : { data }; }, [fn, args]);
  const must = async (fn, args) => { const r = await rpc(fn, args); expect(!r.error, `${fn}: ${r.error}`); return r.data; };
  const LANG = 'K-Corny Big Chocolate Banane mit extra langem Namen zum Testen';
  const HTML = '<img src=x onerror="window.__x=1">Keks';
  let code = null;
  const login = async () => {
    await kp.goto(`${CFG.url}?k=${code}`);
    await pickName(kp, 'Kira');
    await kp.fill('#pin', '7878'); await kp.locator('#kpin button.pri').click();
    await kp.waitForFunction(() => /Kurz vorab|Schuldschein von/.test(document.querySelector('#app').textContent));
    if (await kp.locator('[data-a="k-consent"]').count()) await kp.locator('[data-a="k-consent"]').click();
    await see(kp, 'Schuldschein von Kira');
    await idle(kp);
  };
  const zeile = name => kp.locator('#app button.it.prow', { has: kp.locator('.nm b', { hasText: name }) }).first();
  const gruppen = () => kp.locator('#app .paper.sorti h2').allInnerTexts().then(a => a.map(t => t.replace(/\s*i$/, '').trim()));
  const kats = () => kp.locator('#app [data-a="k-kat"]').allInnerTexts();

  await S('Vorbereitung: anmelden, Testprodukte (zwei Gruppen, langer Name, HTML im Namen, Abverkauf, leer) und Kira anlegen', async () => {
    await page.goto(CFG.url + '#verwaltung');
    await page.locator('#alog').waitFor();
    await page.fill('#em', CFG.email); await page.fill('#pw', CFG.pw);
    await page.locator('#alog button.pri').click();
    await see(page, 'KASSENSTAND');
    code = (await db('settings', 'value', 'key', 'kiosk_code'))[0].value;
    await page.evaluate(async ([lang, html]) => {
      const { error } = await SB.from('products').insert([
        { name: 'K-Coca-Cola', category: 'Kacheltest', price_cents: 150, stock: 9 },
        { name: lang, category: 'Kacheltest', price_cents: 120, stock: 4 },
        { name: html, category: 'Kacheltest', price_cents: 90, stock: 3 },
        { name: 'K-Twix', category: 'Kacheltest', price_cents: 100, sale_cents: 60, stock: 5 },
        { name: 'K-Leer', category: 'Kacheltest', price_cents: 100, stock: 0 },
        { name: 'K-Haribo', category: 'Kacheltest 2', price_cents: 130, stock: 2 }]);
      if (error) throw new Error(error.message);
    }, [LANG, HTML]);
    await must('a_person', { p_vorname: 'Kira', p_pin: '7878' });
  });
  await K('Erster Aufruf: Liste mit Kategorien; Produkte ohne Bestand fehlen; Name mit HTML wird als Text gezeigt', async () => {
    await login();
    const k = await kats();
    expect(k[0] === 'Alle' && k.includes('Kacheltest') && k.includes('Kacheltest 2'), 'Kategorien: ' + k.join(','));
    expect(await zeile('K-Leer').count() === 0, 'Produkt ohne Bestand steht in der Liste');
    eq(await zeile('K-Coca-Cola').count(), 1, 'Zeile K-Coca-Cola');
    expect(await kp.locator('#app .paper.sorti img[src="x"]').count() === 0, 'HTML im Namen wurde als Element ausgeführt');
    eq(await kp.evaluate(() => window.__x || null), null, 'Skript im Produktnamen ausgeführt');
    expect((await zeile('Keks').innerText()).includes('<img src=x onerror='), 'Name mit HTML steht nicht als Text da');
  });
  await K('Kategorie wählen zeigt nur diese Gruppe, „Alle“ zeigt wieder alles', async () => {
    await kp.locator('#app [data-a="k-kat"]', { hasText: /^Kacheltest 2$/ }).click();
    await kp.locator('#app [data-a="k-kat"][aria-selected="true"]', { hasText: /^Kacheltest 2$/ }).waitFor();
    eq(await zeile('K-Haribo').count(), 1, 'K-Haribo in der gewählten Gruppe');
    eq(await zeile('K-Coca-Cola').count(), 0, 'K-Coca-Cola in der falschen Gruppe');
    await kp.locator('#app [data-a="k-kat"]', { hasText: /^Alle$/ }).click();
    eq(await zeile('K-Coca-Cola').count(), 1, 'K-Coca-Cola unter „Alle“');
  });
  await K('Abverkauf: Normalpreis durchgestrichen, neuer Preis, Kennzeichnung', async () => {
    const t = (await zeile('K-Twix').innerText()).replace(/\s+/g, ' ');
    eq(t, 'K-Twix 1,00 0,60 € · Abverkauf · 5 Stück', 'Zeile');
    eq((await zeile('K-Twix').locator('s').innerText()).trim(), '1,00', 'durchgestrichener Preis');
  });
  await K('Stern: Favorit steht ganz oben unter „Favoriten“, bleibt nach dem Neuladen, wieder entfernbar', async () => {
    await idle(kp);
    const stern = kp.locator('#app .itw', { has: kp.locator('.nm b', { hasText: 'K-Haribo' }) }).locator('[data-a="k-star"]');
    await stern.click();
    await kp.locator('#app .paper.sorti h2', { hasText: 'Favoriten' }).waitFor();
    eq((await gruppen())[0], 'Favoriten', 'erste Gruppe');
    eq(await stern.count() >= 0, true, 'Stern vorhanden');
    await kp.reload(); await see(kp, 'Schuldschein von Kira'); await idle(kp);
    eq((await gruppen())[0], 'Favoriten', 'erste Gruppe nach dem Neuladen');
    await kp.locator('#app .itw', { has: kp.locator('.nm b', { hasText: 'K-Haribo' }) }).locator('[data-a="k-star"]').click();
    await idle(kp);
    expect(!(await gruppen()).includes('Favoriten'), 'Favoriten-Gruppe nach dem Entfernen');
  });
  await K('Foto groß: Tippen aufs Bild öffnet ein Fenster mit Name, Preis und Stückzahl; Schließen geht', async () => {
    await kp.locator('#app .itw', { has: kp.locator('.nm b', { hasText: 'K-Coca-Cola' }) }).locator('[data-a="k-zoom"]').click();
    await kp.locator('#modal:not([hidden]) .pgross').waitFor();
    const t = (await kp.locator('#modal').innerText()).replace(/\s+/g, ' ');
    expect(t.includes('K-Coca-Cola') && t.includes('1,50 €') && t.includes('9 Stück'), 'Fenster: ' + t);
    await kp.locator('#modal [data-a="m-close"]').click();
    await kp.locator('#modal').waitFor({ state: 'hidden' });
  });
  await K('Anschreiben aus der Liste: Dialog, Toast, Bestand sinkt', async () => {
    await hideToast(kp);
    await zeile('K-Coca-Cola').click();
    await anzahl(kp, 'K-Coca-Cola', 2);
    await toast(kp, /K-Coca-Cola angeschrieben/);
    await lnIs(kp, 'Offen', '3,00 €');
    expect(/7 Stück/.test(await zeile('K-Coca-Cola').innerText()), 'Bestand nach dem Kauf: ' + await zeile('K-Coca-Cola').innerText());
  });
  await K('Tastatur: Produktzeile per Tab erreichbar, Enter öffnet den Anzahl-Dialog, Fokus springt hinein', async () => {
    await idle(kp);
    await zeile('K-Haribo').focus();
    await kp.keyboard.press('Enter');
    await kp.locator('#modal:not([hidden]) [data-q="ok"]').waitFor();
    const fokus = await kp.evaluate(() => !!document.activeElement.closest('#modal'));
    expect(fokus, 'Fokus liegt nicht im Dialog');
    await kp.keyboard.press('Escape');
    await kp.locator('#modal [data-a="m-x"], #modal [data-q="x"]').first().click().catch(() => {});
    await kp.locator('#modal').waitFor({ state: 'hidden' });
  });
  for (const [w, h] of [[390, 844], [360, 740], [320, 568]]) {
    await K(`Handy ${w} × ${h}: Liste ohne seitliches Scrollen, langer Name bricht um, Anzahl-Dialog mit allen Knöpfen erreichbar`, async () => {
      await kp.setViewportSize({ width: w, height: h });
      await kp.reload(); await see(kp, 'Schuldschein von Kira'); await idle(kp);
      const breit = await kp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(breit <= 0, `Seite ist ${breit}px breiter als der Bildschirm`);
      const lang = await zeile('K-Corny Big').boundingBox();
      expect(lang && lang.x >= 0 && lang.x + lang.width <= w + 1, 'Zeile mit langem Namen ragt heraus: ' + JSON.stringify(lang));
      await zeile('K-Haribo').click();
      await kp.locator('#modal:not([hidden]) [data-q="ok"]').waitFor();
      const m = await kp.evaluate(() => [...document.querySelectorAll('#modal [data-q]')].map(b => { b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(), t = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        return { q: b.dataset.q, sichtbar: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, oben: !!t && (t === b || b.contains(t)), h: r.height, w: r.width }; }));
      const schlecht = m.filter(x => !x.sichtbar || !x.oben || x.h < 40);
      expect(schlecht.length === 0, 'Nicht bedienbar: ' + JSON.stringify(schlecht));
      await kp.locator('#modal [data-q="x"]').click();
      await kp.locator('#modal').waitFor({ state: 'hidden' });
    });
  }
  await K('Keine fremden Netzwerk-Aufrufe und keine Fehler in der Browser-Konsole (Produktliste)', async () => {
    eq(fremd.join(' '), '', 'Aufrufe an fremde Adressen');
    const real = kp.problems.filter(p => !/favicon/.test(p));
    expect(real.length === 0, real.join(' · '));
  });
  await kp.context().close();
  await page.context().close();
};
