'use strict';
/* Wünsche beantworten (Stufe 21): a_wish_answer (nur Verwalter), k_wish_news / k_wish_seen (nur eigene Wünsche, 30 Tage, einmal),
   Datenschutz (der Verwalter sieht nicht, wer sich etwas gewünscht hat), Dialog in der Verwaltung, Karte beim Kollegen, 320 px. */
const { ktab, CFG, step, setGroup, expect, eq, newPage, toast, hideToast, idle, pickName, see, anonApi, sql } = require('./lib');

module.exports = async function wunschantwort(browser) {
  setGroup('Wunsch beantworten');
  const page = await newPage(browser);     // Verwalter
  const S = (n, f) => step(n, f, page);
  const db = (table, select, filterCol, filterVal) => page.evaluate(async ([t, s, c, v]) => {
    let q = SB.from(t).select(s); if (c !== undefined && c !== null) q = q.eq(c, v);
    const { data, error } = await q; if (error) throw new Error(error.message); return data;
  }, [table, select, filterCol, filterVal]);
  const rpc = (fn, args) => page.evaluate(async ([f, a]) => { const { data, error } = await SB.rpc(f, a); return error ? { error: error.message } : { data }; }, [fn, args]);
  const must = async (fn, args) => { const r = await rpc(fn, args); expect(!r.error, `${fn}: ${r.error}`); return r.data; };
  const tab = async t => { await idle(page); await page.locator(`#nav [data-t="${t}"]`).click(); await page.locator(`#nav [data-t="${t}"].on`).waitFor(); };
  let code = null, api = null; const tok = {}, ids = {};
  const anon = async (fn, args) => { const r = await api.post('/rest/v1/rpc/' + fn, { data: args }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* Text */ } return { status: r.status(), body: t, json: j }; };
  const wish = async (who, text) => { const r = await anon('k_wish', { p_token: tok[who], p_text: text }); expect(r.status < 300, `k_wish ${who}: ${r.status} ${r.body}`); };
  const wid = async text => (await sql(`select id from wishes where text = '${text.replace(/'/g, "''")}'`))[0].id;
  const news = async who => { const r = await anon('k_wish_news', { p_token: tok[who] }); expect(r.status === 200, `k_wish_news ${who}: ${r.status} ${r.body}`); return r.json; };
  const kp = await newPage(browser, { hasTouch: true });   // Handy einer Kollegin
  const login = async (name, pin) => {
    await kp.goto(CFG.url); await kp.evaluate(() => localStorage.clear());   // jede Person frisch anmelden (sonst bleibt die vorige Sitzung offen)
    await kp.goto(`${CFG.url}?k=${code}`);
    await pickName(kp, name);
    await kp.fill('#pin', pin); await kp.locator('#kpin button.pri').click();
    await kp.waitForFunction(() => /Kurz vorab|Schuldschein von/.test(document.querySelector('#app').textContent));
    if (await kp.locator('[data-a="k-consent"]').count()) await kp.locator('[data-a="k-consent"]').click();
    await see(kp, 'Schuldschein von ' + name);
    await idle(kp);
  };

  await S('Vorbereitung: anmelden, alte Wünsche weg, Pia, Rolf, Sina und Tom anlegen; Pia und Rolf wünschen dasselbe, Sina etwas anderes, Tom nichts', async () => {
    await page.goto(CFG.url + '#verwaltung');
    await page.locator('#alog').waitFor();
    await page.fill('#em', CFG.email); await page.fill('#pw', CFG.pw);
    await page.locator('#alog button.pri').click();
    await see(page, 'KASSENSTAND');
    code = (await sql(`select value from settings where key = 'kiosk_code'`))[0].value;
    await sql(`delete from wishes`);
    api = await anonApi();
    for (const [n, p] of [['Pia', '5151'], ['Rolf', '5252'], ['Sina', '5353'], ['Tom', '5454']]) {
      ids[n] = await must('a_person', { p_vorname: n, p_pin: p });
      const l = await (await api.post('/rest/v1/rpc/k_login', { data: { p_code: code, p_person: ids[n], p_pin: p } })).json();
      expect(l.ok, `Anmeldung ${n}: ` + JSON.stringify(l)); tok[n] = l.token;
      await api.post('/rest/v1/rpc/k_consent', { data: { p_token: l.token } });
    }
    await wish('Pia', 'Vanille Eistee'); await wish('Rolf', 'Vanille Eistee'); await wish('Sina', 'Gummibärchen Sauer');
    eq(Number((await sql(`select count(*) n from wishes`))[0].n), 2, 'Anzahl Wünsche');
    eq(Number((await sql(`select count(*) n from wish_votes`))[0].n), 3, 'Anzahl Stimmen');
  });

  /* ---------- Funktionen ---------- */
  await S('Vor der Antwort: niemand hat Neuigkeiten; falsches oder erfundenes Token liefert []', async () => {
    for (const n of ['Pia', 'Rolf', 'Sina', 'Tom']) eq(JSON.stringify(await news(n)), '[]', 'Neuigkeiten ' + n);
    const r = await anon('k_wish_news', { p_token: 'erfunden' });
    eq(`${r.status}/${r.body}`, '200/[]', 'k_wish_news mit erfundenem Token');
  });
  await S('a_wish_answer ohne Anmeldung ist gesperrt und ändert nichts', async () => {
    const w = await wid('Vanille Eistee');
    const r = await anon('a_wish_answer', { p_wish: w, p_ja: true, p_text: 'Eindringling' });
    expect(r.status >= 400 && /permission denied|42501|PGRST/i.test(r.body), `a_wish_answer ohne Anmeldung: ${r.status} ${r.body}`);
    const x = (await sql(`select done, antwort, antwort_text from wishes where id = '${w}'`))[0];
    eq(JSON.stringify(x), JSON.stringify({ done: false, antwort: null, antwort_text: null }), 'Wunsch nach dem abgelehnten Versuch');
  });
  await S('a_wish_answer als Verwalter: „ja“ mit Text, Wunsch ist erledigt, Zeitpunkt gesetzt', async () => {
    const w = await wid('Vanille Eistee');
    await must('a_wish_answer', { p_wish: w, p_ja: true, p_text: 'Es gibt jetzt Vanille Eistee!' });
    const x = (await sql(`select done, antwort, antwort_text, antwort_at from wishes where id = '${w}'`))[0];
    expect(x.done === true && x.antwort === 'ja' && x.antwort_text === 'Es gibt jetzt Vanille Eistee!' && Math.abs(Date.now() - Date.parse(x.antwort_at)) < 120000, 'Wunsch nach Antwort: ' + JSON.stringify(x));
  });
  await S('Beide, die sich das gewünscht haben, sehen die Antwort; Sina, Tom und ein falsches Token nicht', async () => {
    for (const n of ['Pia', 'Rolf']) {
      const a = await news(n);
      eq(a.length, 1, 'Antworten ' + n);
      eq(JSON.stringify(Object.keys(a[0]).sort()), JSON.stringify(['id', 'ja', 'nachricht', 'text']), 'Felder (keine Namen oder fremde Daten) ' + n);
      eq(`${a[0].text}/${a[0].ja}/${a[0].nachricht}`, 'Vanille Eistee/true/Es gibt jetzt Vanille Eistee!', 'Inhalt ' + n);
    }
    eq(JSON.stringify(await news('Sina')), '[]', 'Sina (anderer Wunsch)');
    eq(JSON.stringify(await news('Tom')), '[]', 'Tom (kein Wunsch)');
  });
  await S('k_wish_seen: nur bei dieser Person ist die Antwort weg; wiederholt, mit fremdem oder falschem Token: kein Fehler, keine Wirkung', async () => {
    const w = await wid('Vanille Eistee');
    let r = await anon('k_wish_seen', { p_token: tok.Pia, p_wish: w });
    expect(r.status < 300, `k_wish_seen: ${r.status} ${r.body}`);
    eq(JSON.stringify(await news('Pia')), '[]', 'Pia nach „gelesen“');
    eq((await news('Rolf')).length, 1, 'Rolf (hat noch nicht gelesen)');
    r = await anon('k_wish_seen', { p_token: tok.Pia, p_wish: w }); expect(r.status < 300, 'zweiter Aufruf: ' + r.status);
    r = await anon('k_wish_seen', { p_token: tok.Tom, p_wish: w }); expect(r.status < 300, 'Tom ohne Wunsch: ' + r.status);
    r = await anon('k_wish_seen', { p_token: 'erfunden', p_wish: w }); expect(r.status < 300, 'erfundenes Token: ' + r.status);
    eq((await news('Rolf')).length, 1, 'Rolf nach den fremden Aufrufen');
    eq(Number((await sql(`select count(*) n from wish_votes where gelesen`))[0].n), 1, 'gelesene Stimmen insgesamt');
  });
  await S('Antwort „nein“: leerer oder nur aus Leerzeichen bestehender Text wird nicht gespeichert, lange Texte auf 400 Zeichen gekürzt', async () => {
    const w = await wid('Gummibärchen Sauer');
    await must('a_wish_answer', { p_wish: w, p_ja: false, p_text: '   ' });
    let x = (await sql(`select antwort, antwort_text from wishes where id = '${w}'`))[0];
    eq(JSON.stringify(x), JSON.stringify({ antwort: 'nein', antwort_text: null }), 'leerer Text');
    const n = await news('Sina');
    expect(n.length === 1 && n[0].ja === false && n[0].nachricht === null, 'Neuigkeit Sina: ' + JSON.stringify(n));
    await must('a_wish_answer', { p_wish: w, p_ja: false, p_text: 'x'.repeat(500) });
    x = (await sql(`select length(antwort_text) l from wishes where id = '${w}'`))[0];
    eq(Number(x.l), 400, 'Länge des Textes');
  });
  await S('Nur Antworten der letzten 30 Tage zählen', async () => {
    const w = await wid('Gummibärchen Sauer');
    await sql(`update wishes set antwort_at = now() - interval '31 days' where id = '${w}'`);
    eq(JSON.stringify(await news('Sina')), '[]', 'nach 31 Tagen');
    await sql(`update wishes set antwort_at = now() - interval '29 days' where id = '${w}'`);
    eq((await news('Sina')).length, 1, 'nach 29 Tagen');
    await sql(`update wishes set antwort_at = now() where id = '${w}'`);
  });

  /* ---------- Datenschutz ---------- */
  await S('Datenschutz: Der Verwalter kann über die Tabellen nicht lesen, wer sich etwas gewünscht hat (wish_votes.person_id)', async () => {
    const r = await rpc('k_wish_news', { p_token: tok.Pia });   // nur um sicherzugehen, dass die Verwaltung dieselbe Verbindung nutzt
    expect(!r.error, 'Verbindung der Verwaltung: ' + r.error);
    const lese = await page.evaluate(async () => { const { data, error } = await SB.from('wish_votes').select('person_id,wish_id'); return error ? { error: error.message } : { n: data.length, personen: data.filter(x => x.person_id).length }; });
    expect(lese.error || lese.personen === 0, `Der Verwalter kann ${lese.personen} von ${lese.n} Stimmen einer Person zuordnen (wish_votes.person_id ist über die Tabelle lesbar)`);
  });
  await S('Datenschutz: wish_votes ist auch für den Verwalter gesperrt, a_wishes liefert nur Anzahl je offenem Wunsch', async () => {
    for (const op of ['select', 'insert', 'update', 'delete']) {
      const r = await page.evaluate(async o => {
        const q = SB.from('wish_votes');
        const { error } = o === 'select' ? await q.select('wish_id') : o === 'insert' ? await q.insert({ wish_id: '00000000-0000-0000-0000-000000000000', person_id: '00000000-0000-0000-0000-000000000000' })
          : o === 'update' ? await q.update({ gelesen: true }).eq('gelesen', false) : await q.delete().eq('gelesen', true);
        return error ? error.message : null;
      }, op);
      expect(r && /permission denied|42501/i.test(r), `wish_votes ${op} als Verwalter: ${r}`);
    }
    await wish('Pia', 'Offener Testwunsch'); await wish('Rolf', 'Offener Testwunsch'); await wish('Sina', 'Offener Testwunsch');
    const a = await must('a_wishes', {});
    expect(Array.isArray(a) && a.every(w => JSON.stringify(Object.keys(w).sort()) === JSON.stringify(['created_at', 'id', 'n', 'text'])), 'Felder von a_wishes: ' + JSON.stringify(a));
    const offen = a.find(w => w.text === 'Offener Testwunsch');
    eq(offen && offen.n, 3, 'Stimmen für den offenen Wunsch');
    expect(!a.some(w => w.text === 'Vanille Eistee'), 'beantworteter Wunsch steht noch in der offenen Liste');
    const r = await anon('a_wishes', {});
    expect(r.status >= 400 && /permission denied|42501|PGRST/i.test(r.body), `a_wishes ohne Anmeldung: ${r.status} ${r.body}`);
  });
  await S('Datenschutz: ohne Anmeldung sind wishes und wish_votes nicht lesbar', async () => {
    for (const t of ['wishes', 'wish_votes']) {
      const r = await api.get(`/rest/v1/${t}?select=*&limit=3`);
      expect(r.status() >= 400, `${t} ohne Anmeldung lesbar: Status ${r.status()}`);
    }
  });

  /* ---------- Oberfläche der Verwaltung ---------- */
  await S('Verwaltung, Regal, Wünsche: „Antworten“ öffnet den Dialog; Nachricht ist vorausgefüllt, wechselt mit der Auswahl und lässt sich ändern', async () => {
    await sql(`delete from wishes`);
    await wish('Pia', 'Vanille Eistee'); await wish('Rolf', 'Vanille Eistee'); await wish('Sina', 'Gummibärchen Sauer'); await wish('Tom', 'Erdnussflips');
    await page.reload(); await page.locator('#nav:not([hidden])').waitFor(); await tab('regal');
    const paper = page.locator('#app .paper', { hasText: 'Wünsche der Kollegen' });
    const zeile = t => paper.locator('.it', { hasText: t });
    eq(await zeile('Vanille Eistee').locator('[data-a="a-wish"]').innerText(), 'Antworten', 'Knopf');
    await zeile('Vanille Eistee').locator('[data-a="a-wish"]').click();
    const m = page.locator('#modal:not([hidden])');
    await m.locator('h2', { hasText: 'Wunsch beantworten' }).waitFor();
    const intro = (await m.innerText()).replace(/\s+/g, ' ');
    expect(intro.includes('„Vanille Eistee“') && intro.includes('2 Kollegen bekommen die Antwort in der App, ohne dass du siehst, wer.'), 'Einleitung: ' + intro);
    eq(await m.locator('#f_w').inputValue(), 'ja', 'Vorauswahl');
    eq((await m.locator('#f_w option').allInnerTexts()).join(' | '), 'Gibt es jetzt im Kiosk | Leider nicht | Ohne Nachricht erledigen', 'Auswahl');
    expect((await m.locator('#f_t').inputValue()).includes('Gute Nachricht: „Vanille Eistee“ gibt es jetzt im Kiosk.'), 'Vorgabetext „ja“: ' + await m.locator('#f_t').inputValue());
    await m.locator('#f_w').selectOption('nein');
    expect((await m.locator('#f_t').inputValue()).includes('Leider kann ich das gerade nicht ins Sortiment aufnehmen'), 'Vorgabetext „nein“: ' + await m.locator('#f_t').inputValue());
    await m.locator('#f_w').selectOption('ja');
    await m.locator('#f_t').fill('Ab morgen im Kühlschrank!');
    await m.locator('button.pri').click();
    await toast(page, /^Antwort verschickt\.$/);
    await idle(page);
    const x = (await sql(`select done, antwort, antwort_text from wishes where text = 'Vanille Eistee'`))[0];
    eq(JSON.stringify(x), JSON.stringify({ done: true, antwort: 'ja', antwort_text: 'Ab morgen im Kühlschrank!' }), 'Wunsch in der Datenbank');
    eq(await paper.locator('.it', { hasText: 'Vanille Eistee' }).count(), 0, 'beantworteter Wunsch steht noch in der Liste');
  });
  await S('Verwaltung: „Leider nicht“ mit Vorgabetext, „Ohne Nachricht erledigen“ schickt nichts', async () => {
    const paper = page.locator('#app .paper', { hasText: 'Wünsche der Kollegen' });
    const m = page.locator('#modal:not([hidden])');
    await paper.locator('.it', { hasText: 'Gummibärchen Sauer' }).locator('[data-a="a-wish"]').click();
    await m.locator('h2', { hasText: 'Wunsch beantworten' }).waitFor();
    expect((await m.innerText()).includes('1 Kollege bekommt die Antwort'), 'Einleitung bei einer Stimme: ' + (await m.innerText()).replace(/\s+/g, ' '));
    await m.locator('#f_w').selectOption('nein');
    await m.locator('button.pri').click();
    await toast(page, /^Antwort verschickt\.$/); await idle(page);
    const a = (await sql(`select antwort, antwort_text from wishes where text = 'Gummibärchen Sauer'`))[0];
    expect(a.antwort === 'nein' && a.antwort_text.startsWith('Danke für deinen Wunsch „Gummibärchen Sauer“!'), 'Vorgabetext gespeichert: ' + JSON.stringify(a));
    await hideToast(page);
    await paper.locator('.it', { hasText: 'Erdnussflips' }).locator('[data-a="a-wish"]').click();
    await m.locator('h2', { hasText: 'Wunsch beantworten' }).waitFor();
    await m.locator('#f_w').selectOption('still');
    await m.locator('button.pri').click();
    await toast(page, /^Wunsch erledigt\.$/); await idle(page);
    const b = (await sql(`select done, antwort, antwort_text from wishes where text = 'Erdnussflips'`))[0];
    eq(JSON.stringify(b), JSON.stringify({ done: true, antwort: null, antwort_text: null }), 'Wunsch ohne Nachricht');
    eq(JSON.stringify(await news('Tom')), '[]', 'Tom bekommt bei „ohne Nachricht“ nichts');
  });
  await S('Verwaltung: Abbrechen im Dialog ändert nichts', async () => {
    await sql(`delete from wishes where text = 'Abbruchtest'`);
    await wish('Pia', 'Abbruchtest');
    await page.reload(); await page.locator('#nav:not([hidden])').waitFor(); await tab('regal');
    const paper = page.locator('#app .paper', { hasText: 'Wünsche der Kollegen' });
    await paper.locator('.it', { hasText: 'Abbruchtest' }).locator('[data-a="a-wish"]').click();
    await page.locator('#modal:not([hidden]) h2', { hasText: 'Wunsch beantworten' }).waitFor();
    await page.locator('#modal [data-a="m-x"]').click();
    await idle(page);
    eq(JSON.stringify((await sql(`select done, antwort from wishes where text = 'Abbruchtest'`))[0]), JSON.stringify({ done: false, antwort: null }), 'Wunsch nach Abbruch');
  });

  /* ---------- Oberfläche der Kollegen ---------- */
  await S('Kollegen-Ansicht: Pia sieht oben im Sortiment die Karte „Dein Wunsch ist da“ mit der Nachricht, „Super, danke“ blendet sie dauerhaft aus', async () => {
    await login('Pia', '5151');
    const karte = kp.locator('#app .paper.wnews');
    eq(await karte.count(), 1, 'Anzahl Karten');
    const t = (await karte.innerText()).replace(/\s+/g, ' ');
    expect(/Dein Wunsch ist da/i.test(t) && t.includes('Ab morgen im Kühlschrank!') && /Super, danke/i.test(t), 'Karte: ' + t);
    const reihenfolge = await kp.evaluate(() => { const k = document.querySelector('#app .wnews'), s = document.querySelector('#app .sorti'); return !!(k && s && (k.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING)); });
    expect(reihenfolge, 'Die Karte steht nicht oberhalb des Sortiments');
    await karte.locator('[data-a="k-wseen"]').click();
    await karte.waitFor({ state: 'detached' });
    await idle(kp);   // erst wenn „gelesen“ gespeichert ist, neu laden
    await kp.reload(); await see(kp, 'Schuldschein von Pia'); await idle(kp);
    eq(await kp.locator('#app .paper.wnews').count(), 0, 'Karte nach dem Neuladen');
    eq(JSON.stringify(await news('Pia')), '[]', 'Datenbank: Pia hat gelesen');
  });
  await S('Kollegen-Ansicht: Rolf (selber Wunsch) sieht die Karte noch; Sina sieht „Zu deinem Wunsch“ mit „Okay, danke“; Tom sieht nichts', async () => {
    await login('Rolf', '5252');
    eq(await kp.locator('#app .paper.wnews.ja').count(), 1, 'Karte „ja“ bei Rolf');
    await login('Sina', '5353');
    const karte = kp.locator('#app .paper.wnews.nein');
    eq(await karte.count(), 1, 'Karte „nein“ bei Sina');
    const t = (await karte.innerText()).replace(/\s+/g, ' ');
    expect(/Zu deinem Wunsch/i.test(t) && /Okay, danke/i.test(t) && t.includes('Danke für deinen Wunsch „Gummibärchen Sauer“!'), 'Karte: ' + t);
    await login('Tom', '5454');
    eq(await kp.locator('#app .paper.wnews').count(), 0, 'Karte bei Tom');
  });
  await S('Kollegen-Ansicht: Text aus der Nachricht wird als Text gezeigt, nicht als Seiteninhalt', async () => {
    const w = await wid('Gummibärchen Sauer');
    await must('a_wish_answer', { p_wish: w, p_ja: false, p_text: '<img src=x onerror="window.__x=1"><b>fett</b>' });
    await sql(`update wish_votes set gelesen = false where wish_id = '${w}'`);
    await login('Sina', '5353');
    eq(await kp.locator('#app .paper.wnews img').count(), 0, 'eingeschleustes Bild');
    eq(await kp.evaluate(() => window.__x || null), null, 'eingeschleuster Code ausgeführt');
    expect((await kp.locator('#app .paper.wnews').innerText()).includes('<img src=x'), 'Nachricht steht nicht als Text da');
  });
  for (const [w, h] of [[390, 844], [320, 568]]) {
    await S(`Kollegen-Ansicht ${w} × ${h}: Karte passt ohne seitliches Scrollen, Knopf „danke“ ist mindestens 44 px hoch und antippbar`, async () => {
      await kp.setViewportSize({ width: w, height: h });
      await sql(`update wish_votes set gelesen = false where wish_id in (select id from wishes where antwort is not null)`);
      await login('Sina', '5353');
      const m = await kp.evaluate(() => {
        const k = document.querySelector('#app .wnews'), b = k && k.querySelector('[data-a="k-wseen"]');
        if (!k || !b) return null;
        b.scrollIntoView({ block: 'center' });
        const r = k.getBoundingClientRect(), br = b.getBoundingClientRect(), top = document.elementFromPoint((br.left + br.right) / 2, (br.top + br.bottom) / 2);
        return { breit: document.documentElement.scrollWidth - document.documentElement.clientWidth, links: r.left, rechts: r.right, w: innerWidth, h: br.height, oben: !!top && (top === b || b.contains(top)) };
      });
      expect(m, 'Karte fehlt');
      expect(m.breit <= 0 && m.links >= 0 && m.rechts <= m.w + 1, 'Karte ragt heraus: ' + JSON.stringify(m));
      expect(m.h >= 44 && m.oben, 'Knopf zu klein oder verdeckt: ' + JSON.stringify(m));
      await kp.locator('#app .wnews [data-a="k-wseen"]').click();
      await kp.locator('#app .wnews').waitFor({ state: 'detached' });
      await idle(kp);
    });
  }
  await S('Keine Fehler in der Browser-Konsole (Wunsch beantworten)', async () => {
    const real = [...page.problems, ...kp.problems].filter(p => !/favicon|nicht erlaubt|status of 4\d\d|403 bei/i.test(p));
    expect(real.length === 0, real.join(' · '));
    await api.dispose();
  });
  await kp.context().close();
  await page.context().close();
};
