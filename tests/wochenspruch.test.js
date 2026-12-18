'use strict';
/* Wochenspruch und Monats-Clip (Branch wochenspruch): Start ab 25.12.2026, nicht im Advent, Spruch einmal pro Woche und Person,
   Montagsspruch nur montags, Clips mit Wochentag nur an diesem Tag, Anzeige nur nach einem Einkauf.
   Die Logik wird mit vielen erfundenen Personen und Daten direkt in der App geprüft (window.KIOSK_JETZT / Datumsargument),
   die Anzeige danach mit echten Käufen in der Oberfläche. */
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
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
  await S('Bekannt und gewollt: Wer nie am eigenen Tag kauft, sieht in der Woche des Montagsspruchs einen Wiederholer, aber nur bei Montags-Personen und mit mindestens 5 Wochen Abstand', async () => {
    const r = await lauf(c => {
      const fehler = []; let wiederholer = 0;
      for (const id of c.ids) {
        c.setze(id); const tag = personZufall().h0 % 5; const sehen = [];
        for (let w = 0; w < 10; w++) { c.setze(id); const s = wochenspruch(new Date(2026, 11, 28 + w * 7 + 4, 10)); sehen.push(s ? s.t : null); }
        if (sehen.includes(null)) { fehler.push(`${id}: Woche ohne Spruch`); continue; }
        const doppelt = sehen.filter((t, i) => sehen.indexOf(t) !== i);
        if (!doppelt.length) continue;
        wiederholer++;
        if (tag !== 0) fehler.push(`${id}: Wiederholung bei Tag ${tag} (nur Montags-Personen erwartet)`);
        for (const t of doppelt) { const a = sehen.indexOf(t), b = sehen.lastIndexOf(t); if (b - a < 5) fehler.push(`${id}: Abstand ${b - a} Wochen`); }
      }
      return { fehler, wiederholer };
    });
    eq(r.fehler.length, 0, 'Verstöße: ' + r.fehler.slice(0, 3).join(' | '));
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
    expect(r.gesehen['gesicht-b'] > 0, 'Der Clip „gesicht-b“ (Freitag) kommt auch freitags nie vor');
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
    await person('Gita', '6161'); await person('Hans', '6262'); await person('Jan', '6363');
  });
  let tokJan = null, laenge = 0;
  const clipsEinspielen = async () => {
    const datei = path.join(os.tmpdir(), `lang-${process.pid}.webm`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=5', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=22050', '-t', '25', '-c:v', 'libvpx', '-b:v', '50k', '-c:a', 'libvorbis', '-b:a', '16k', datei]);
    const b64 = fs.readFileSync(datei).toString('base64'); fs.unlinkSync(datei);
    const namen = await admin.evaluate(() => CLIPS);
    await sql(`delete from medien.clips`);
    await sql(`insert into medien.clips(name, mime, data) values ('${namen[0]}', 'video/webm', decode('${b64}', 'base64'))`);
    await sql(`insert into medien.clips(name, mime, data) select n, mime, data from medien.clips c, unnest(array[${namen.slice(1).map(n => `'${n}'`).join(',')}]) n where c.name = '${namen[0]}'`);
    laenge = Number((await sql(`select length(data) l from medien.clips where name = '${namen[0]}'`))[0].l);
    eq(Number((await sql(`select count(*) n from medien.clips`))[0].n), namen.length, 'Anzahl Clips in medien.clips');
  };
  await SA('Vorbereitung (Clips): ein 25 Sekunden langes Testvideo (WebM, Chromium kann kein H.264) unter allen Clip-Namen in medien.clips ablegen', async () => {
    await clipsEinspielen();
    const l = await (await api.post('/rest/v1/rpc/k_login', { data: { p_code: code, p_person: ID.Jan, p_pin: '6363' } })).json(); tokJan = l.token;
  });
  await SA('k_clip: ohne gültige Sitzung nichts; mit Sitzung der Clip als {mime, b64} in der richtigen Größe; unbekannter oder schräger Name liefert null', async () => {
    const k = async (tok, name) => { const r = await api.post('/rest/v1/rpc/k_clip', { data: { p_token: tok, p_name: name } }); return { status: r.status(), j: await r.json().catch(() => 'kein JSON') }; };
    for (const t of ['erfunden', '']) { const r = await k(t, 'kueche'); eq(`${r.status}/${JSON.stringify(r.j)}`, '200/null', `k_clip mit Token „${t}“`); }
    const ok = await k(tokJan, 'kueche');
    expect(ok.status === 200 && ok.j && ok.j.mime === 'video/webm' && Buffer.from(ok.j.b64, 'base64').length === laenge, 'k_clip mit Sitzung: ' + JSON.stringify(ok).slice(0, 120));
    for (const n of ['gibtesnicht', "x' or '1'='1", '../../etc/passwd', 'KUECHE']) { const r = await k(tokJan, n); eq(`${r.status}/${JSON.stringify(r.j)}`, '200/null', `k_clip mit Name „${n}“`); }
  });
  await SA('Clips sind privat: Schema medien ist weder ohne Anmeldung noch als Verwalter über die API erreichbar', async () => {
    const r = await api.get('/rest/v1/clips?select=name', { headers: { 'Accept-Profile': 'medien' } });
    expect(r.status() >= 400, `medien.clips ohne Anmeldung lesbar: Status ${r.status()}`);
    const v = await admin.evaluate(async () => { const { data, error } = await SB.schema('medien').from('clips').select('name'); return error ? error.message : 'lesbar: ' + data.length; });
    expect(/schema|permission|denied|not exposed|PGRST106|42501/i.test(v), 'medien.clips als Verwalter: ' + v);
    const f = await api.post('/rest/v1/rpc/k_clip', { data: { p_token: 'x', p_name: 'kueche' }, headers: { 'Content-Profile': 'medien' } });
    expect(f.status() >= 400 || (await f.text()) === 'null', 'k_clip über das Schema medien: ' + f.status());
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
    const urls = []; kp.on('request', r => urls.push(r.url()));
    await kp.evaluate(() => LS.set('spruch', isoWeek(jetzt()).join('-')));
    const clip = await kp.evaluate(() => (monatsClip() || {}).name);
    expect(clip && clip !== 'kueche', 'Clip heute: ' + clip);
    await kaufen(kp, 'Wasser');
    await kp.locator('.gewinn video').waitFor({ timeout: 15000 });
    eq(await kp.locator('.gewinn .gw-spruch').count(), 0, 'Spruch zusätzlich zum Clip');
    expect((await kp.locator('.gewinn video').getAttribute('src')).startsWith('blob:'), 'Clip kommt nicht als Blob, sondern: ' + await kp.locator('.gewinn video').getAttribute('src'));
    expect(!urls.some(u => /\.mp4|\.webm|\/storage\//.test(u)), 'Direkter Link auf eine Videodatei: ' + urls.filter(u => /\.mp4|\.webm|\/storage\//.test(u)).join(' '));
    await kp.evaluate(() => { const v = document.querySelector('.gewinn video'); window.__clip = { ereignisse: [], t0: Date.now() }; ['loadedmetadata', 'playing', 'pause', 'ended', 'error', 'stalled'].forEach(e => v.addEventListener(e, () => window.__clip.ereignisse.push(`${e}@${Math.round((Date.now() - window.__clip.t0) / 100) / 10}s t=${Math.round(v.currentTime * 10) / 10} err=${v.error && v.error.code}`))); });
    await kp.evaluate(() => { const v = document.querySelector('.gewinn video'); const L = window.__ev = []; const t0 = Date.now(); const m = t => L.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${t} t=${v.currentTime.toFixed(1)}`);
      ['loadstart', 'loadedmetadata', 'canplay', 'playing', 'pause', 'ended', 'error', 'abort', 'emptied', 'stalled', 'waiting', 'seeking'].forEach(e => v.addEventListener(e, () => m(e + (e === 'error' ? ' code=' + (v.error && v.error.code) : ''))));
      const pa = v.pause.bind(v); v.pause = () => { m('pause() aus: ' + (new Error().stack.split('\n')[2] || '').trim().slice(0, 80) + ' fehler=' + (v.error && v.error.code + ':' + v.error.message) + ' netz=' + v.networkState + ' rs=' + v.readyState + ' typ=' + v.canPlayType('video/webm; codecs="vp8, vorbis"') + ' src=' + v.src.slice(0, 12)); pa(); }; m('Start rs=' + v.readyState + ' paused=' + v.paused); });
    // Der Clip dauert 25 s: er darf nicht nach 20 s abbrechen und endet danach von selbst (spätestens Dauer + 4 s)
    const start = Date.now(), verlauf = [];
    while (Date.now() - start < 40000) {
      const z = await kp.evaluate(() => { const v = document.querySelector('.gewinn video'); return v ? { t: Math.round(v.currentTime * 10) / 10, p: v.paused, e: v.ended, d: Math.round(v.duration * 10) / 10 } : null; });
      if (!z) break;
      verlauf.push(`${Math.round((Date.now() - start) / 1000)}s:${z.t}${z.p ? 'P' : ''}${z.e ? 'E' : ''}`);
      await kp.waitForTimeout(1000);
    }
    const dauer = (Date.now() - start) / 1000;
    const ev = await kp.evaluate(() => window.__ev);
    expect(dauer >= 23 && dauer <= 32, `Clip war ${dauer.toFixed(1)} s zu sehen, erwartet 25 s (nicht nach 20 s abgebrochen): ${verlauf.join(' ')} | Ereignisse: ${(ev || []).join('; ')}`);
    await kp.locator('.gewinn').waitFor({ state: 'detached', timeout: 15000 });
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
  await SA('Das „×“ beendet den Clip sofort; der Monat bleibt als gesehen gemerkt', async () => {
    const kp = await handy('Hans', '6262', '2026-12-25T13:30:00');
    await kp.evaluate(() => LS.set('spruch', isoWeek(jetzt()).join('-')));
    await kaufen(kp, 'Wasser');
    await kp.locator('.gewinn video').waitFor({ timeout: 15000 });
    const x = kp.locator('.gewinn .gw-x');
    eq(await x.count(), 1, 'Knopf „×“');
    const b = await x.boundingBox(); expect(b && b.width >= 32 && b.height >= 32, 'Größe des Knopfs: ' + JSON.stringify(b));
    // Wie lange wackelt das × beim Erscheinen? (Der Clip-Rahmen ploppt wackelnd auf; ein bewegtes × ist schwer zu treffen.)
    const t1 = Date.now(); let gleich = 0, letzte = '';
    while (Date.now() - t1 < 8000 && gleich < 5) { const bb = JSON.stringify(await x.boundingBox()); gleich = bb === letzte ? gleich + 1 : 0; letzte = bb; await kp.waitForTimeout(100); }
    const ruhe = (Date.now() - t1) / 1000;
    expect(ruhe <= 6, `Das × bewegt sich noch ${ruhe.toFixed(1)} s nach dem Erscheinen des Clips (schwer zu treffen)`);
    const t0 = Date.now();
    await x.click({ force: true });
    await kp.locator('.gewinn').waitFor({ state: 'detached', timeout: 5000 });
    expect(Date.now() - t0 < 4000, 'Der Clip endet nicht sofort');
    eq(await kp.evaluate(() => LS.get('clip')), '2026-12', 'gemerkter Monat');
    await kp.context().close();
  });
  await SA('Fehlt der Clip in der Datenbank, läuft der Einkauf normal weiter und nichts bleibt hängen', async () => {
    await sql(`delete from medien.clips`);   // vor der Anmeldung: die App lädt den fälligen Clip sonst schon im Voraus
    try {
      const kp = await handy('Gita', '6161', '2027-01-15T12:00:00');   // neuer Monat, neue Woche: Spruch und Clip wären fällig
      await kp.evaluate(() => LS.set('spruch', isoWeek(jetzt()).join('-')));
      expect(await kp.evaluate(() => (monatsClip() || {}).name), 'Kein Clip fällig am 15.01.2027');
      await kaufen(kp, 'Wasser');
      await kp.waitForTimeout(3500);
      eq(await kp.locator('.gewinn').count(), 0, 'Gewinn-Fenster trotz fehlendem Clip');
      expect(!(await kp.locator('#toast').innerText()).includes('nicht geklappt'), 'Fehlermeldung beim Einkauf');
      await kp.context().close();
    } finally { await clipsEinspielen(); }
  });
  await SA('Keine Fehler in der Browser-Konsole (Wochenspruch und Clip); die fehlende Clip-Datei ist die einzige erwartete Meldung', async () => {
    const real = admin.problems.filter(p => !/favicon|nicht erlaubt|status of 4\d\d|403 bei/i.test(p));
    expect(real.length === 0, real.join(' · '));
    await api.dispose();
  });
  await admin.context().close();
};
