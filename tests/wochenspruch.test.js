'use strict';
/* Wochenspruch und Monats-Clip (Branch wochenspruch): Start ab 25.12.2026, nicht im Advent, Spruch einmal pro Woche und Person,
   Montagsspruch nur montags, Clips mit Wochentag nur an diesem Tag, Anzeige nur nach einem Einkauf.
   Die Logik wird mit vielen erfundenen Personen und Daten direkt in der App geprüft (window.KIOSK_JETZT / Datumsargument),
   die Anzeige danach mit echten Käufen in der Oberfläche. */
const { ktab, CFG, step, setGroup, expect, eq, newPage, toast, hideToast, idle, pickName, see, anzahl, anonApi, sql } = require('./lib');

module.exports = async function wochenspruch(browser) {
  setGroup('Wochenspruch und Clip');
  const lp = await newPage(browser);                                     // Logik (nur Ladeseite, niemand angemeldet)
  const S = (n, f) => step(n, f, lp);
  const IDS = Array.from({ length: 300 }, (_, i) => `person-${i}-${(i * 2654435761 % 4294967296).toString(16)}`);

  /* Hilfsfunktion im Browser: führt f(now) für jede Person aus; die gemerkte Person (kfav) wird gesetzt, Spruch/Clip-Merker leer. */
  const lauf = (fn, extra) => lp.evaluate(([src, ids, ex]) => {
    const f = new Function('ctx', 'return (' + src + ')(ctx)');
    return f({ ids, ex, setze: id => { LS.set('kfav', JSON.stringify({ id, n: 'x' })); LS.del('spruch'); LS.del('clip'); } });
  }, [fn.toString(), IDS, extra]);

  await S('Vorbereitung: Kiosk-Seite laden, Funktionen vorhanden', async () => {
    await lp.goto(`${CFG.url}?k=gibtesnicht`);
    const da = await lp.evaluate(() => [typeof wochenspruch, typeof monatsClip, typeof gimmickZeit, typeof SPRUCH_MO, typeof CLIP_TAGE, typeof CLIPS].join());
    eq(da, 'function,function,function,string,object,object', 'Funktionen und Listen der App');
  });

  /* ---------- Zeitfenster ---------- */
  await S('Nicht im Advent und nicht davor: 1. bis 24.12.2026 und frühere Tage liefern weder Spruch noch Clip', async () => {
    const r = await lauf(c => {
      const treffer = [];
      const tage = [new Date(2026, 10, 30, 10), new Date(2026, 5, 15, 10), new Date(2026, 11, 1, 10), new Date(2026, 11, 14, 10), new Date(2026, 11, 24, 23, 59)];
      for (const id of c.ids) { c.setze(id); for (const t of tage) { if (wochenspruch(t)) treffer.push(`Spruch ${id} ${t.toISOString()}`); c.setze(id); if (monatsClip(t)) treffer.push(`Clip ${id} ${t.toISOString()}`); c.setze(id); } }
      return treffer;
    });
    eq(r.length, 0, 'Treffer im gesperrten Zeitraum: ' + r.slice(0, 3).join(' | '));
  });
  await S('Ab 25.12.2026 (Freitag) bekommt jede Person einen Spruch; Clips sind ab ihrem Tag im Monat fällig', async () => {
    const r = await lauf(c => {
      let spruch = 0, clip = 0; const t = new Date(2026, 11, 25, 10);
      for (const id of c.ids) { c.setze(id); if (wochenspruch(t)) spruch++; c.setze(id); if (monatsClip(t)) clip++; }
      return { spruch, clip, n: c.ids.length };
    });
    eq(r.spruch, r.n, 'Personen mit Spruch am 25.12.');
    expect(r.clip > 0 && r.clip <= r.n, 'Clips am 25.12.: ' + r.clip);
  });

  /* ---------- Wochenspruch ---------- */
  await S('Verteilung: Die Wochentage der Personen (Montag bis Freitag) sind einigermaßen gleich verteilt', async () => {
    const r = await lauf(c => { const n = [0, 0, 0, 0, 0]; for (const id of c.ids) { c.setze(id); n[personZufall().h0 % 5]++; } return n; });
    expect(r.every(x => x >= 35 && x <= 85), 'Verteilung auf Mo bis Fr: ' + r.join(','));
  });
  await S('Spruch kommt frühestens am Tag der Person, wochenends wie ab dem Tag, nie zweimal pro Woche', async () => {
    const r = await lauf(c => {
      const fehler = []; const montag = new Date(2027, 0, 4, 10);   // KW 1/2027
      for (const id of c.ids) {
        c.setze(id); const tag = personZufall().h0 % 5;
        for (let d = 0; d < 7; d++) {
          const t = new Date(montag.getFullYear(), montag.getMonth(), montag.getDate() + d, 10);
          c.setze(id); const s = wochenspruch(t);
          if (d < tag && s) fehler.push(`${id}: Spruch am Tag ${d} vor dem eigenen Tag ${tag}`);
          if (d >= tag && !s) fehler.push(`${id}: kein Spruch am Tag ${d}, eigener Tag ${tag}`);
        }
        c.setze(id); const s = wochenspruch(new Date(2027, 0, 8, 10)); LS.set('spruch', s.woche);
        for (let d = 0; d < 7; d++) { if (wochenspruch(new Date(2027, 0, 4 + d, 10))) fehler.push(`${id}: zweiter Spruch in derselben Woche (Tag ${d})`); }
        if (!wochenspruch(new Date(2027, 0, 11, 10)) && (personZufall().h0 % 5) <= 0) fehler.push(`${id}: nächste Woche kein Spruch`);
      }
      return fehler;
    });
    eq(r.length, 0, 'Verstöße: ' + r.slice(0, 4).join(' | '));
  });
  await S('Der Spruch mit „Montag“ kommt nur montags und nur bei Personen mit Montag als Tag', async () => {
    const r = await lauf(c => {
      const fehler = []; let montagsTreffer = 0;
      for (const id of c.ids) {
        c.setze(id); const tag = personZufall().h0 % 5;
        for (let w = 0; w < 30; w++) for (let d = 0; d < 7; d++) {
          const t = new Date(2026, 11, 28 + w * 7 + d, 10); c.setze(id);
          const s = wochenspruch(t);
          if (s && s.t === SPRUCH_MO) { montagsTreffer++; if (d !== 0) fehler.push(`${id}: Montagsspruch an Tag ${d}`); if (tag !== 0) fehler.push(`${id}: Montagsspruch trotz Tag ${tag}`); }
        }
      }
      return { fehler, montagsTreffer };
    });
    eq(r.fehler.length, 0, 'Verstöße: ' + r.fehler.slice(0, 4).join(' | '));
    expect(r.montagsTreffer > 0, 'Der Montagsspruch kommt nie vor');
  });
  await S('Kein Spruch zweimal innerhalb von 10 Wochen, wenn die Person am eigenen Tag einkauft', async () => {
    const r = await lauf(c => {
      const fehler = [];
      for (const id of c.ids) {
        c.setze(id); const tag = personZufall().h0 % 5; const sehen = [];
        for (let w = 0; w < 10; w++) { c.setze(id); const s = wochenspruch(new Date(2026, 11, 28 + w * 7 + tag, 10)); sehen.push(s ? s.t : null); }
        if (sehen.includes(null) || new Set(sehen).size !== 10) fehler.push(`${id}: ${sehen.filter(x => x).length} von 10, ${new Set(sehen).size} verschieden`);
      }
      return fehler;
    });
    eq(r.length, 0, 'Wiederholungen: ' + r.slice(0, 3).join(' | '));
  });
  await S('Auch wer immer freitags kauft, bekommt in 10 Wochen keinen Spruch doppelt', async () => {
    const r = await lauf(c => {
      const fehler = [];
      for (const id of c.ids) {
        const sehen = [];
        for (let w = 0; w < 10; w++) { c.setze(id); const s = wochenspruch(new Date(2026, 11, 28 + w * 7 + 4, 10)); sehen.push(s ? s.t : null); }
        if (sehen.includes(null) || new Set(sehen).size !== 10) fehler.push(`${id}: ${new Set(sehen).size} verschiedene von 10`);
      }
      return fehler;
    });
    eq(r.length, 0, `${r.length} von 300 Personen sehen innerhalb von 10 Wochen einen Spruch doppelt: ` + r.slice(0, 3).join(' | '));
  });
  await S('Wochenindex vor dem Zählbeginn (z. B. 25.12.2026) ist abgesichert: es kommt ein Spruch aus der Liste', async () => {
    const r = await lauf(c => {
      const fehler = []; const alle = new Set([...SPRUECHE, SPRUCH_MO]);
      for (const id of c.ids) { c.setze(id); const s = wochenspruch(new Date(2026, 11, 25, 10)); if (!s || !alle.has(s.t)) fehler.push(id + ': ' + (s && s.t)); }
      return fehler;
    });
    eq(r.length, 0, 'ungültige Sprüche: ' + r.slice(0, 3).join(' | '));
  });

  /* ---------- Clip ---------- */
  await S('Clips mit Wochentag (CLIP_TAGE) laufen nur an diesem Tag; an anderen Tagen kommt ein anderer Clip', async () => {
    const r = await lauf(c => {
      const fehler = []; const gesehen = {}; let leer = 0;
      for (const id of c.ids) for (let m = 0; m < 6; m++) for (let tag = 1; tag <= 28; tag++) {
        const t = new Date(2027, m, tag, 10), heute = (t.getDay() + 6) % 7; c.setze(id);
        const k = monatsClip(t); if (!k) { if (tag >= 15) leer++; continue; }
        gesehen[k.name] = (gesehen[k.name] || 0) + 1;
        const erlaubt = CLIP_TAGE[k.name]; if (erlaubt && !erlaubt.includes(heute)) fehler.push(`${id}: ${k.name} am Wochentag ${heute}`);
      }
      return { fehler, gesehen, leer };
    });
    eq(r.fehler.length, 0, 'Clip am falschen Tag: ' + r.fehler.slice(0, 3).join(' | '));
    eq(r.leer, 0, 'Tage ab dem 15. eines Monats ohne Clip, obwohl fällig');
    expect(r.gesehen.kueche > 0, 'Der Clip „kueche“ (Montag) kommt auch montags nie vor');
    expect(Object.keys(r.gesehen).length >= 5, 'Zu wenig verschiedene Clips: ' + JSON.stringify(r.gesehen));
  });
  await S('Clip: einmal pro Monat und Person, im nächsten Monat wieder, nie vor dem eigenen Tag (1. bis 14.)', async () => {
    const r = await lauf(c => {
      const fehler = [];
      for (const id of c.ids) {
        c.setze(id); const ab = 1 + personZufall('clip').h0 % 14;
        if (ab > 1 && monatsClip(new Date(2027, 1, ab - 1, 10))) fehler.push(`${id}: Clip vor dem eigenen Tag ${ab}`);
        c.setze(id); const k = monatsClip(new Date(2027, 1, ab, 10)); if (!k) { fehler.push(`${id}: kein Clip am eigenen Tag ${ab}`); continue; }
        LS.set('clip', k.monat);
        if (monatsClip(new Date(2027, 1, 27, 10))) fehler.push(`${id}: zweiter Clip im selben Monat`);
        if (!monatsClip(new Date(2027, 2, 15, 10))) fehler.push(`${id}: kein Clip im nächsten Monat`);
      }
      return fehler;
    });
    eq(r.length, 0, 'Verstöße: ' + r.slice(0, 4).join(' | '));
  });
  await S('Clip: jede Person bekommt in jedem der nächsten 10 Monate (jeweils am 28.) einen Clip', async () => {
    const r = await lauf(c => {
      const fehler = [];
      for (const id of c.ids.slice(0, 100)) {
        const sehen = [];
        for (let m = 0; m < 10; m++) { c.setze(id); const t = new Date(2026, 11 + m, 28, 10); const k = monatsClip(t); sehen.push(k ? k.name : null); }
        if (sehen.includes(null)) fehler.push(`${id}: Monat ohne Clip`);
      }
      return fehler;
    });
    eq(r.length, 0, 'Verstöße: ' + r.slice(0, 3).join(' | '));
  });
  await lp.context().close();

  /* ---------- Anzeige nach einem Kauf (echte Oberfläche) ---------- */
  const admin = await newPage(browser);
  const SA = (n, f) => step(n, f, admin);
  const rpc = (fn, args) => admin.evaluate(async ([f, a]) => { const { data, error } = await SB.rpc(f, a); return error ? { error: error.message } : { data }; }, [fn, args]);
  const must = async (fn, args) => { const r = await rpc(fn, args); expect(!r.error, `${fn}: ${r.error}`); return r.data; };
  let code = null, api = null;
  const ID = {};
  const person = async (name, pin) => {
    ID[name] = await must('a_person', { p_vorname: name, p_pin: pin });
    const l = await (await api.post('/rest/v1/rpc/k_login', { data: { p_code: code, p_person: ID[name], p_pin: pin } })).json();
    expect(l.ok, 'Anmeldung ' + name);
    await api.post('/rest/v1/rpc/k_consent', { data: { p_token: l.token } });
  };
  const handy = async (name, pin, jetzt) => {
    const kp = await newPage(browser, { hasTouch: true, jetzt });
    await kp.goto(`${CFG.url}?k=${code}`);
    await pickName(kp, name);
    await kp.fill('#pin', pin); await kp.locator('#kpin button.pri').click();
    await see(kp, 'Schuldschein von ' + name); await idle(kp);
    return kp;
  };
  const kaufen = async (kp, name) => {
    await hideToast(kp); await ktab(kp, 'kiosk');
    await kp.locator('button.it.prow', { hasText: name }).first().click();
    await anzahl(kp, name, 1);
    await toast(kp, /angeschrieben/);
  };
  await SA('Vorbereitung (Anzeige): anmelden, Gita (Freitag 25.12.) und Hans (Advent) anlegen', async () => {
    await admin.goto(CFG.url + '#verwaltung');
    await admin.locator('#alog').waitFor();
    await admin.fill('#em', CFG.email); await admin.fill('#pw', CFG.pw);
    await admin.locator('#alog button.pri').click();
    await see(admin, 'KASSENSTAND');
    code = (await sql(`select value from settings where key = 'kiosk_code'`))[0].value;
    api = await anonApi();
    await person('Gita', '6161'); await person('Hans', '6262');
  });
  await SA('Im Advent: nach einem Kauf kommt weder Spruch noch Clip', async () => {
    const kp = await handy('Hans', '6262', '2026-12-14T12:00:00');
    await kaufen(kp, 'Wasser');
    await kp.waitForTimeout(2500);
    eq(await kp.locator('.gewinn').count(), 0, 'Gewinn-Fenster im Advent');
    await kp.context().close();
  });
  await SA('Ab 25.12.: erster Kauf zeigt den Wochenspruch (genau den berechneten), „Danke!“ schließt ihn; Spruch nur nach einem Kauf', async () => {
    const kp = await handy('Gita', '6161', '2026-12-25T12:00:00');
    await idle(kp); await kp.waitForTimeout(1500);
    eq(await kp.locator('.gewinn').count(), 0, 'Gewinn-Fenster vor dem Einkauf');
    const erwartet = await kp.evaluate(() => (wochenspruch() || {}).t);
    expect(erwartet, 'Kein Spruch fällig am 25.12.');
    await kaufen(kp, 'Wasser');
    await kp.locator('.gewinn .gw-spruch p').waitFor({ timeout: 15000 });
    eq((await kp.locator('.gewinn .gw-spruch p').innerText()).trim(), erwartet, 'Text des Spruchs');
    expect((await kp.locator('.gewinn').innerText()).includes('Dein Wochenspruch'), 'Überschrift „Dein Wochenspruch“');
    await kp.locator('.gewinn .gw-spruch button').click();
    await kp.locator('.gewinn').waitFor({ state: 'detached', timeout: 10000 });
    eq(await kp.evaluate(() => LS.get('spruch')), await kp.evaluate(() => isoWeek(jetzt()).join('-')), 'gemerkte Woche');
    await kp.context().close();
  });
  await SA('Zweiter Kauf am selben Tag: kein zweiter Spruch, dafür (höchstens eins pro Kauf) der Monats-Clip, nicht der Montags-Clip (heute ist Freitag)', async () => {
    const kp = await handy('Gita', '6161', '2026-12-25T12:30:00');
    await kp.evaluate(() => LS.set('spruch', isoWeek(jetzt()).join('-')));
    const clip = await kp.evaluate(() => (monatsClip() || {}).name);
    expect(clip && clip !== 'kueche', 'Clip heute: ' + clip);
    await kaufen(kp, 'Wasser');
    await kp.locator('.gewinn video').waitFor({ timeout: 15000 });
    eq(await kp.locator('.gewinn .gw-spruch').count(), 0, 'Spruch zusätzlich zum Clip');
    expect((await kp.locator('.gewinn video').getAttribute('src')).includes(`video/clips/${clip}.mp4`), 'Clip-Datei: ' + await kp.locator('.gewinn video').getAttribute('src'));
    await kp.locator('.gewinn').waitFor({ state: 'detached', timeout: 35000 });   // Datei fehlt im Test: Fehler beendet den Clip, spätestens der Notaus nach 30 s
    eq(await kp.evaluate(() => LS.get('clip')), '2026-12', 'gemerkter Monat');
    await kaufen(kp, 'Cola');
    await kp.waitForTimeout(2500);
    eq(await kp.locator('.gewinn').count(), 0, 'dritter Kauf: Gewinn-Fenster');
    await kp.context().close();
  });
  await SA('Ein Kauf, der nicht zustande kommt (Abbrechen im Mengen-Dialog), löst nichts aus', async () => {
    const kp = await handy('Hans', '6262', '2026-12-25T13:00:00');
    await hideToast(kp);
    await kp.locator('button.it.prow', { hasText: 'Cola' }).first().click();
    await anzahl(kp, 'Cola', 1, false);
    await kp.waitForTimeout(2000);
    eq(await kp.locator('.gewinn').count(), 0, 'Gewinn-Fenster nach Abbruch');
    await kp.context().close();
  });
  await SA('Keine Fehler in der Browser-Konsole (Wochenspruch und Clip); die fehlende Clip-Datei ist die einzige erwartete Meldung', async () => {
    const real = admin.problems.filter(p => !/favicon|nicht erlaubt|status of 4\d\d|403 bei/i.test(p));
    expect(real.length === 0, real.join(' · '));
    await api.dispose();
  });
  await admin.context().close();
};
