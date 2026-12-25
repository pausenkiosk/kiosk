'use strict';
/* Kiosk-App. Zwei Ansichten in einer Seite:
   Kollegen kommen über den QR-Code (?k=CODE) und buchen per PIN-Sitzung über k_*-Funktionen.
   Der Verwalter meldet sich mit E-Mail und Passwort an und arbeitet direkt auf den Tabellen (RLS: is_admin). */
/* Keine Anfrage wartet ewig: Abbruch nach 15 Sekunden. Foto-Upload und Video-Clip brauchen länger. */
const netzFetch = (url, opt = {}) => {
  const ab = new AbortController(), lang = opt.body instanceof FormData ? 120000 : String(url).includes('/rpc/k_clip') ? 60000 : 15000;
  setTimeout(() => ab.abort(), lang);
  return fetch(url, { ...opt, signal: ab.signal });
};
const SB = supabase.createClient('https://kglxlmjhrzeaswqadfnn.supabase.co', 'sb_publishable_Zj28xObvtK0zHlTFL2HpMA_cEVmW5b1', { global: { fetch: netzFetch } });
const $ = s => document.querySelector(s);
const app = $('#app'), nav = $('#nav'), modal = $('#modal'), toastEl = $('#toast');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = c => (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Betrag mit kleineren Cent: 12<small>,50 €</small> (Text bleibt „12,50 €“)
const money = c => { const t = eur(c), i = t.lastIndexOf(','); return `${t.slice(0, i)}<span class="ct">${t.slice(i)} €</span>`; };
const cents = s => {
  s = String(s ?? '').trim().replace(/[€\s]/g, '').replace(/[−–]/g, '-');
  if (!s) return null;
  // Punkt vor genau drei Ziffern trennt Tausender („1.000“ = 1000 €). Mehrdeutiges wird abgelehnt.
  if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d{0,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?(\d+([.,]\d{0,2})?|[.,]\d{1,2})$/.test(s)) s = s.replace(',', '.');
  else return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
const pad = n => String(n).padStart(2, '0');
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dshort = s => { const d = pd(s); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`; };
const LS = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ohne Speicher weiter */ } },
  del: k => { try { localStorage.removeItem(k); } catch { /* egal */ } }
};
const ln = (a, b, cls = '') => `<div class="ln ${cls}"><span>${a}</span><span>${b}</span></div>`;
/* Weihnachtslook vom 1. Dezember bis einschließlich 1. Januar, automatisch. */
const XMAS = (d => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() === 1))(new Date());
document.documentElement.classList.toggle('xmas', XMAS);
const head = sub => `<p class="ctr"><img class="hlogo" src="img/logo.png" alt="Francos Kiosk" width="160" height="165">${sub ? `<span class="sub">${sub}</span>` : ''}${XMAS ? '<span class="xgruss">Frohe Weihnachten</span>' : ''}</p><hr>`;
const rpc = async (fn, args) => { const { data, error } = await SB.rpc(fn, args); if (error) throw error; return data; };
const ok = r => { if (r.error) throw r.error; return r.data; };
/* Hat die Datenbank selbst den Fehler gemeldet, ist sicher nichts gebucht. Sonst (Zeit um, Netz weg) ist es offen. */
const vomServer = e => /^(PGRST\d+|[0-9A-Z]{5})$/.test((e && e.code) || '');
const netzFehler = e => !vomServer(e) && /abort|failed to fetch|load failed|network|fetcherror/i.test(`${e && e.name} ${e && e.message}`);
const KEINE_ANTWORT = 'Der Kiosk antwortet gerade nicht. Bitte Verbindung prüfen und noch einmal versuchen.';
let gebucht = false, veraltet = false; // gebucht: in dieser Aktion schon gespeichert · veraltet: Anzeige nach unklarer Buchung neu laden
const buche = async anfrage => {
  try { const r = await anfrage; gebucht = typeof r === 'string' ? r === 'ok' : !(r && r.ok === false); return r; }
  catch (e) { if (!vomServer(e)) e.unklar = true; throw e; }
};
const frisch = async laden => {
  try { await laden(); veraltet = false; } catch (e) { console.warn(e); toast('Die Anzeige ist nicht aktuell: Der Kiosk antwortet noch nicht.', 6000); }
};

const INFO = {"k_saldo": "Dein Schuldschein ist wie ein kleines Konto. Was du anschreibst, kommt dazu. Gibst du dem Betreiber Geld, wird es abgezogen. Gibst du mehr, als offen ist, hast du Guthaben, von dem deine nächsten Einkäufe abgehen.", "k_buy": "Produkt antippen und Anzahl wählen. „Anschreiben“: Der Betrag landet auf deinem Schuldschein. „Bar bezahlt“: Du legst das Geld in die Kasse, der Schuldschein bleibt unberührt, der Adventskalender läuft trotzdem mit. Angezeigt wird, was laut App im Regal liegt. Fehlt etwas, das du vor dir siehst, sag dem Betreiber Bescheid oder zahle bar.", "k_fc": "Franco-Coins ist ein freiwilliges Spiel ohne Geldwert. Coins gibt es jeden Arbeitstag fürs Reinschauen (Serie: 5, 10, 15, 25, am 5. Tag ein Geschenk), für einen Schuldschein unter 5 € (Tagesaufgabe) und im Glücksrad, nie fürs Kaufen. Ein Geschenk kostet 250 Coins und enthält Coins, Sammelbilder, Bon-Farben, Effekte oder Titel. Gespeichert wird nur dein aktueller Spielstand, kein Verlauf; der Betreiber sieht ihn nicht. Aussteigen (im Album) löscht alles.", "k_wins": "Hier stehen deine Gewinne aus dem Adventskalender mit Tag und Produkt. Nimm den Gewinn am Kiosk mit und tippe dann auf „Abgeholt“, damit der Betreiber Bescheid weiß.", "k_verlauf": "Freiwillig: Eingeschaltet steht bei jedem neuen Kauf, was du gekauft hast, zum Beispiel „2 × Cola“. Ältere Käufe bleiben „Kauf“, weil dazu nichts gespeichert wurde. Der Betreiber kann diese Angaben technisch einsehen. Ausschalten löscht sie sofort.", "k_entries": "Hier stehen deine letzten 30 Buchungen mit Datum. Einen Kauf kannst du 1 Minute lang zurücknehmen, falls du dich vertippt hast. Ausnahme im Advent: Der erste Kauf des Tages öffnet dein Türchen und lässt sich nicht zurücknehmen, das steht vorher im Kaufdialog. Danach hilft der Betreiber.", "k_wish": "Dein Wunsch geht ohne deinen Namen an den Betreiber. Wünschen mehrere dasselbe, wird es zusammengezählt. Antwortet der Betreiber, siehst du einmal eine kurze Nachricht in der App, ob es das Produkt jetzt gibt oder leider nicht.", "kasse": "Kassenstand: alle Einnahmen minus alle Ausgaben seit Beginn, auch die Einkäufe, die du aus eigener Tasche bezahlt hast. Ein Minus heißt: Der Kiosk schuldet dir noch Geld.", "fehl": "Abgleich Ware/Kasse: Was laut Zählung ohne Buchung aus dem Regal verschwunden ist, hätte bar bezahlt werden müssen; dazu kommen die Käufe, die Kollegen in der App als „Bar bezahlt“ gebucht haben. Die App vergleicht diesen Warenwert mit den Barverkäufen des letzten Kassensturzes. „fehlen“ heißt: weniger Geld als Ware, „mehr in der Kasse“: mehr Geld als Ware. Das geht nur, wenn du zwischen zwei Kassenstürzen unter Regal gezählt hast, am besten direkt vor dem Kassensturz.", "ampel": "Die Ampel richtet sich danach, wie lange der Bestand noch reicht: Bestand geteilt durch den Verkauf pro Woche der letzten 4 Wochen. Ein Ladenhüter mit 4 Stück kann grün sein, ein Renner mit 10 Stück rot.", "mhd": "Haltbarkeit: Gelb ab 30 Tagen vor Ablauf, damit noch Zeit für einen Abverkaufspreis bleibt. Rot bei weniger als 14 Tagen und wenn es abgelaufen ist.", "claude": "Was du hier schreibst, liest Claude werktags um 10:13 und 14:13 Uhr. Daten und Fragen erledigt Claude direkt, Änderungen an der App gehen an die Programmierung. Schuldscheine, Löschen und Sicherheit nur nach Rückfrage.", "backup": "Lädt alle Kiosk-Daten als Datei auf dein Gerät: Produkte, Buchungen, Schuldscheine, Zählungen, Wünsche und offene Aufträge, ohne PINs, ohne QR-Code und ohne Fotos. Zusätzlich legt Claude jeden Freitag eine Sicherung in dein Google Drive.", "zaehlen": "Trag ein, was wirklich im Regal liegt. Was seit der letzten Zählung ohne Buchung fehlt, zählt als Barverkauf oder Schwund und fließt in den Fehlbetrag. Am besten direkt vor einem Kassensturz zählen.", "fotos": "Fotos vom Regal oder von einzelnen Produkten mit Haltbarkeitsdatum, bis zu 60 auf einmal. Claude zählt bzw. liest die Daten und legt einen Vorschlag ab, den du mit „Prüfen“ bestätigst.", "wuensche": "Wünsche der Kollegen, ohne Namen. Die Zahl zeigt, wie viele dasselbe wollen. „Antworten“: Gibt es jetzt im Kiosk oder leider nicht, mit einer vorgefertigten Nachricht, die du ändern kannst. Alle, die sich das gewünscht haben, sehen sie einmal in ihrer App; wer das ist, siehst du nicht. „Ohne Nachricht erledigen“ nimmt den Wunsch nur aus der Liste.", "einkauf": "Kassenbon fotografieren, Screenshot einer Bestellung hochladen oder einfach ansagen, was du wo gekauft hast. Claude macht daraus einen Vorschlag; gebucht wird erst, wenn du ihn prüfst und speicherst.", "kassensturz": "Kassensturz geht, wann immer du willst, ohne festen Rhythmus: Kasse leeren, Geld zählen, Betrag eintragen. Der eingetragene Betrag zählt komplett als Barverkauf.", "storno": "Storno nimmt eine eigene Eingabe zurück: Buchung von Hand, Einkauf (samt Bestand) oder den letzten Kassensturz. Einzahlungen korrigierst du unter Leute.", "schuldscheine": "Rot mit Minus: Schulden. Grün: Guthaben. Einzahlung: Geld, das du bekommen hast; über den offenen Betrag hinaus wird es Guthaben. Auszahlung: Guthaben bar zurückgeben. Lampe grün: hat zugestimmt, leer: noch nicht angemeldet oder nicht zugestimmt, rot: gerade gesperrt.", "rangliste": "Umsatz pro Person aus Käufen per Schuldschein, ohne Einzahlungen. Welche Produkte jemand kauft, wird nicht gespeichert.", "qr": "Über diesen Code melden sich Kollegen an. Ein neuer Code macht den alten sofort ungültig; wer angemeldet ist, bleibt es. Ab 30 Tagen erinnert die Startseite.", "next3": "Die drei Produkte, deren Haltbarkeitsdatum als Nächstes erreicht wird, egal wie weit es noch hin ist. Bereits Abgelaufenes steht weiter oben in Rot.", "k_express": "Kiosk-Express, der vermutlich kürzeste Lieferdienst der Welt: Ab 3 € bringt der Betreiber deine Bestellung persönlich an deinen Schreibtisch. Liefergebiet: nur unsere Etage. Fuhrpark: zwei Beine. Treppen, Aufzüge und andere Stockwerke sind nicht im Tarif enthalten. Bezahlt wird über deinen Schuldschein, die Lieferzeit ist frei erfunden, Beschwerden bitte in Schokoriegeln. Es ist ein Spaßangebot: Wenn der Lieferant gerade in einer Besprechung sitzt, kommt er danach.", "express": "Offene Lieferungen mit Vorname, Büro und Produkten. „Geliefert“ und „Storno“ löschen Büro und Produkte. Storno nimmt die Lieferung vollständig zurück: Kauf, Verkauf und Rangliste wie vorher, die Ware wieder im Bestand. Mit dem Schalter oben auf der Startseite schaltest du den Lieferdienst aus, etwa wenn du nicht im Büro bist; Kollegen sehen dann einen Hinweis statt des Knopfs.", "advent": "Adventskalender: höchstens ein Gewinn pro Tag, pro Runde höchstens einer pro Person. Mit „Neue Runde starten“ kann jeder wieder einmal gewinnen, auch wer schon gewonnen hat. Du selbst nimmst nicht teil. Gewonnen wird aus einer festen Liste: zu 40 % Knoppers und zu 35 % Corny Big Banane, sonst Peanut Bits, Corny Erdbeere, Golden Bridge oder Milk & Crisp, jeweils das, was zuerst abläuft. Gibt es an einem Tag keinen Kauf, verfällt der Gewinn. Er wird als Verlust gebucht und am Kiosk abgeholt; der Bestand ist damit schon ausgebucht. Grün = Gewinner hat „Abgeholt“ getippt, gelb = noch nicht.", "ntfy": "Benachrichtigung über die kostenlose App ntfy. Gesendet werden nur „neue Lieferung“, Büro und Anzahl der Posten, ohne Namen. Wer den Kanalnamen kennt, kann mitlesen; gib ihn nicht weiter.", "preise": "EK = Einkaufspreis je Stück, VK = aktueller Verkaufspreis (bei Abverkauf der reduzierte), Spanne = VK minus EK, % = Spanne im Verhältnis zum VK. Warenwert = Bestand mal Einkaufspreis, also was im Regal steckt. Den Einkaufspreis änderst du unter Regal beim Produkt; ein gebuchter Einkauf setzt ihn automatisch.", "verlauf": "Einkäufe: jeder in der App gebuchte Einkauf mit Datum, Laden und Posten. Rein und raus: pro Monat, wie viele Stück gekauft (rein), verkauft per App oder laut Zählung (raus) und entsorgt oder verschenkt (weg) wurden. Verkäufe werden für die letzten drei Monate angezeigt. Ältere Einkäufe aus der Excel-Liste stehen nur als Betrag unter Kasse.", "k_spiele": "Spiele sind freiwillig und haben nichts mit deinem Schuldschein zu tun. In die Bestenliste kommst du nur, wenn du nach einem Spiel „Eintragen“ tippst; dann sehen alle Kollegen deinen Vornamen und deinen besten Punktestand (gesamt und diese Woche). Gespeichert wird nur dieser Bestwert, kein Spielverlauf. „Austragen“ löscht ihn sofort. Coins gibt es dafür nicht.", "lager": "Lager ist Ware, die bezahlt ist, aber noch nicht im Regal steht. Die Ausgabe ist schon gebucht, die Kollegen sehen die Ware aber noch nicht. Mit „Ins Regal“ kommt sie in den Bestand, ganz oder teilweise, ohne neue Ausgabe. Das Haltbarkeitsdatum wird schon überwacht."};
const ii = k => `<button type="button" class="ii noprint" data-a="info" data-k="${k}" aria-label="Erklärung">i</button>`;
let toastT;
function toast(msg, ms = 3200) {
  toastEl.textContent = msg; toastEl.hidden = false;
  toastEl.classList.toggle('top', !modal.hidden || !!$('#cartbar'));
  clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, ms);
}

/* Eingabedialog: liefert ein Objekt mit den Feldwerten oder null bei Abbruch. */
let modalDone = null;
function ask(title, fields, okLabel = 'Speichern', intro = '') {
  modal.innerHTML = `<form class="paper" id="mform"><h2>${esc(title)}</h2>${intro}` + fields.map(f => {
    const id = 'f_' + f.k;
    if (f.type === 'select') return `<label for="${id}">${esc(f.label)}</label><select id="${id}">` +
      f.options.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(f.value ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join('') + '</select>';
    if (f.type === 'area') return `<label for="${id}">${esc(f.label)}</label><textarea id="${id}" rows="6">${esc(f.value ?? '')}</textarea>`;
    return `<label for="${id}">${esc(f.label)}</label><input id="${id}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}"` +
      `${f.mode ? ` inputmode="${f.mode}"` : ''}${f.max ? ` maxlength="${f.max}"` : ''}${f.ac ? ` autocomplete="${f.ac}"` : ' autocomplete="off"'}>`;
  }).join('') + `<div class="row"><button type="button" class="btn" data-a="m-x">Abbrechen</button><button class="btn pri">${esc(okLabel)}</button></div></form>`;
  modal.hidden = false;
  const first = modal.querySelector('input,select,textarea'); if (first) first.focus();
  return new Promise(res => {
    modalDone = v => { modal.hidden = true; modal.innerHTML = ''; modalDone = null; res(v); };
    $('#mform').addEventListener('submit', e => {
      e.preventDefault();
      const out = {}; fields.forEach(f => { out[f.k] = $('#f_' + f.k).value; });
      modalDone(out);
    });
  });
}

/* ---------------- Kollegen ---------------- */
const K = { code: null, token: null, names: null, sel: null, st: null, all: false, q: '', cart: null, del: null, rate: 0, tip: '', view: 'liste', sp: 'coins', tab: 'kiosk', spiel: null, pend: 0, rang: 'woche' };
const starKey = () => 'kstar:' + ((favGet() || {}).id || '');
const starGet = () => { try { const v = JSON.parse(LS.get(starKey()) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const favGet = () => { try { const f = JSON.parse(LS.get('kfav') || 'null'); return f && f.id ? f : null; } catch { return null; } };

const CONSENT_SHORT = 'Mit dem Schuldschein schreibst du im Kiosk an, statt Kleingeld zu suchen, und siehst jederzeit, was noch offen ist. ' +
  'Gespeichert werden nur dein Vorname sowie Betrag und Tag deiner Buchungen. Welche Produkte du kaufst, nur wenn du das selbst einschaltest. ' +
  'Mitmachen ist freiwillig, bar bezahlen geht weiterhin.';
const CONSENT_LONG = `<details><summary>Genau nachlesen</summary>
<p><b>Was gespeichert wird</b></p><ul><li>dein Vorname</li><li>deine PIN, verschlüsselt und für niemanden lesbar</li>
<li>pro Buchung der Betrag und der Tag</li><li>deine Zahlungen und dein offener Betrag</li></ul>
<p><b>Was nicht gespeichert wird</b></p><p>Welche Produkte du kaufst und zu welcher Uhrzeit. Verkäufe werden für die Nachbestellung gezählt, aber ohne Bezug zu dir.</p>
<p><b>Freiwillig: Produkte im Verlauf</b></p><p>Unter „Deine Buchungen“ kannst du einschalten, dass zu jedem Kauf auch das Produkt gespeichert wird, damit du deinen Verlauf selbst prüfen kannst. Das gilt ab dem Einschalten. Der Betreiber kann diese Angaben technisch einsehen. Ausschalten löscht sie sofort.</p>
<p><b>Wer es sieht</b></p><p>Du siehst deinen eigenen Schuldschein. Der Betreiber des Kiosks sieht deinen Vornamen, deinen offenen Betrag und wie viel du insgesamt anschreibst. Andere Kollegen und der Arbeitgeber sehen nichts.</p>
<p><b>Wo es liegt</b></p><p>Auf Servern des Dienstleisters Supabase in Frankfurt.</p>
<p><b>Deine Rechte</b></p><p>Du kannst jederzeit Auskunft verlangen und deine Zustimmung zurücknehmen. Sobald dein Schuldschein ausgeglichen ist, werden deine Daten auf Wunsch gelöscht. Sprich dazu den Betreiber an.</p></details>`;

async function kBoot() {
  nav.hidden = true;
  K.token = LS.get('ktoken');
  if (K.token) {
    K.st = await rpc('k_state', { p_token: K.token });
    if (!K.st) { K.token = null; LS.del('ktoken'); } else await kDel();
  }
  if (!K.token) {
    K.names = await rpc('k_names', { p_code: K.code });
    if (K.names === null) { LS.del('kcode'); return landing('Dieser QR-Code ist nicht mehr gültig. Bitte den aktuellen Code am Kiosk scannen.'); }
  }
  kRender();
}

const ICO = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  bon: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  pad: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v4M5 13h4M16 12h.01M18 14h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  liste: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  kacheln: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'
};
const ico = (k, w = 24) => `<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICO[k]}</svg>`;
function kNav() {
  nav.hidden = !!K.cart;
  nav.innerHTML = [['kiosk', 'Sortiment', 'grid'], ['buchungen', 'Bestellungen', 'bon'], ['spiele', 'Spiele', 'pad'], ['konto', 'Konto', 'user']].map(([k, l, i]) =>
    `<button data-a="k-tab" data-t="${k}" class="${K.tab === k ? 'on' : ''}" aria-pressed="${K.tab === k}"><i>${ico(i)}</i><span>${l}</span></button>`).join('');
}
const RANG = (l, leer) => l.length ? `<ol class="rang">${l.map((x, i) => `<li class="${x.ich ? 'ich' : ''}"><span>${i + 1}.</span><span>${esc(x.n)}${i === 0 ? ' 👑' : ''}</span><span>${x.p}</span></li>`).join('')}</ol>` : `<p class="small mut">${leer}</p>`;
function kSpieleListe() {
  const el = $('#rangliste'); if (!el) return;
  const s = K.spiel;
  el.innerHTML = !s ? '<p class="small mut">Lädt …</p>' : `<h2>Bestenliste ${ii('k_spiele')}</h2>
    <div class="seg" role="group" aria-label="Zeitraum">${[['woche', 'Diese Woche'], ['gesamt', 'Allzeit']].map(([v, l]) => `<button type="button" data-a="k-rang" data-v="${v}" class="${K.rang === v ? 'on' : ''}" aria-pressed="${K.rang === v}">${l}</button>`).join('')}</div>
    ${RANG(s[K.rang || 'woche'] || [], K.rang === 'gesamt' ? 'Noch keine Einträge.' : 'Diese Woche hat noch niemand gespielt. Deine Chance!')}
    ${s.dabei ? `<p class="small mut">Dein Rekord: <b>${s.best}</b> · diese Woche: <b>${s.woche_best}</b></p><div class="row"><button class="btn sm" data-a="k-spiel-raus">Aus der Bestenliste austragen</button></div>`
      : '<p class="small mut">Du stehst nicht in der Bestenliste. Nach einem Spiel kannst du dich mit deinem Vornamen eintragen.</p>'}`;
}
function kSpieleNach(score) {
  const el = $('#snake-ende'); if (!el) return;
  const s = K.spiel || {};
  if (!score) { el.innerHTML = '<p class="small">Game over. Antippen oder Richtung wählen für ein neues Spiel.</p>'; return; }
  if (s.dabei) {
    const rek = score > (s.best || 0), wo = score > (s.woche_best || 0);
    el.innerHTML = `<p><b>${score} Punkte.</b> ${rek ? '🏆 Neuer persönlicher Rekord!' : wo ? 'Neuer Wochenbestwert!' : `Dein Rekord: ${s.best}.`}</p>`;
    rpc('k_spiel_punkte', { p_token: K.token, p_spiel: 'snake', p_punkte: score, p_beitreten: false }).then(r => { if (r && r.ok) { K.spiel = r; kSpieleListe(); } }).catch(() => toast('Punkte konnten nicht gespeichert werden.'));
    if (rek) fx(`<div class="fx-confbox">${fxKonfetti(30)}</div>`, 1800);
  } else {
    K.pend = score;
    el.innerHTML = `<p><b>${score} Punkte.</b> In die Bestenliste mit deinem Vornamen?</p>
      <div class="row"><button class="btn sm" data-a="k-spiel-nein">Nein danke</button><button class="btn sm pri" data-a="k-spiel-ja">Eintragen</button></div>`;
  }
}
// Markenzeile oben: Logo und Name (Logo-Datei folgt, bis dahin ein schlichtes Zeichen)
const kioskLink = () => location.origin + location.pathname + '?k=' + encodeURIComponent(K.code || '');
// Kopfkarte: Logo und Name groß, Schuldschein-Zeile, Gruß, Trennlinie, Saldo, Hinweis
// Wochenspruch: ab 25.12.2026, nicht vom 1. bis 24.12., bekommt jeder einmal pro Woche einen Spruch.
// Wochentag und Reihenfolge hängen fest an der Person, so ist es verteilt und jede Woche ein anderer,
// bis alle durch sind. Der Montagsspruch kommt nur montags und nur bei Leuten, deren Tag der Montag ist.
const SPRUCH_MO = 'Auch Montage sind nur Dienstage mit Anlaufschwierigkeiten.';
const SPRUECHE = ['Nervennahrung aus dem Kiosk hilft, aber du bist der eigentliche Grund, dass es läuft.',
  'Du bist wertvoller, als dein Posteingang vermuten lässt.',
  'Ein Glückskeks hat gesagt: Du bist großartig. Der muss es wissen.',
  'Atme tief durch, du rockst das.',
  'Du hast schon schwierigere Tage gemeistert. Das hier schaffst du locker.',
  'Du musst nicht alles heute schaffen. Nur das, was dir guttut.',
  'Weiter so! Und falls du es heute noch nicht gehört hast: Gut gemacht!',
  'Du bist der Grund, warum der Tag hier ein bisschen besser läuft.',
  'Deine Arbeit macht einen Unterschied, auch wenn es niemand laut sagt.',
  'Hinter jedem guten Team steht jemand, der still dafür sorgt, dass es läuft. Danke dafür.'];
const SPRUCH_AB = Date.UTC(2026, 11, 28); // Zählbeginn der Wochen (Montag nach Weihnachten)
// Gimmicks (Spruch, Clip) laufen nicht im Advent und erst ab dem 25.12.2026. KIOSK_JETZT setzt nur die Vorschau.
const jetzt = () => window.KIOSK_JETZT ? new Date(window.KIOSK_JETZT) : new Date();
const gimmickZeit = now => !((now.getMonth() === 11 && now.getDate() <= 24) || now < new Date(2026, 11, 25));
// Fester Zufall je Person: gleiche Person, gleiche Reihenfolge; salt trennt Spruch und Clip.
function personZufall(salt = '') {
  const seed = String((favGet() || {}).id || (K.st && K.st.vorname) || '');
  if (!seed) return null;
  let h = 2166136261; for (const c of seed + salt) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const h0 = h >>> 0;
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  const mische = a => { const xs = a.slice(); for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; };
  return { h0, rnd, mische };
}
function wochenspruch(now = jetzt()) {
  const z = personZufall();
  if (!z || !gimmickZeit(now)) return null;
  const tag = z.h0 % 5, heute = (now.getDay() + 6) % 7; // 0 = Montag
  const xs = z.mische(SPRUECHE), rnd = z.rnd;
  if (tag === 0) xs.splice(Math.floor(rnd() * (xs.length + 1)), 0, SPRUCH_MO);
  const mo = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() - heute), w = Math.round((mo - SPRUCH_AB) / (7 * 864e5));
  const woche = isoWeek(now).join('-');
  if (heute < tag || LS.get('spruch') === woche) return null;
  const an = i => xs[((i % xs.length) + xs.length) % xs.length];
  let t = an(w);
  if (t === SPRUCH_MO && heute !== 0) t = an(w + Math.floor(xs.length / 2));
  return { t, woche };
}
// Clip: einmal im Monat je Person ein kurzes Video mit Ton, beim ersten Einkauf ab einem festen Tag (1. bis 14.).
// Läuft durch und verschwindet; nicht anklickbar, keine Steuerleiste.
const CLIPS = ['kueche', 'buehne-a', 'buehne-b', 'zapfen', 'tanz', 'gesicht-a', 'gesicht-b', 'club', 'tutu'];
// Clips, in denen ein Wochentag vorkommt, laufen nur an diesem Tag (0 = Montag … 4 = Freitag).
const CLIP_TAGE = { kueche: [0], 'gesicht-b': [4] };
function monatsClip(now = jetzt()) {
  const z = personZufall('clip');
  if (!z || !gimmickZeit(now) || !CLIPS.length) return null;
  const monat = iso(now).slice(0, 7);
  if (now.getDate() < 1 + z.h0 % 14 || LS.get('clip') === monat) return null;
  const xs = z.mische(CLIPS), m = (now.getFullYear() - 2026) * 12 + now.getMonth() - 11, heute = (now.getDay() + 6) % 7;
  // Der Clip des Monats; passt sein Wochentag heute nicht, der nächste in der Reihe, der heute passt.
  for (let k = 0; k < xs.length; k++) {
    const name = xs[(((m + k) % xs.length) + xs.length) % xs.length], tage = CLIP_TAGE[name];
    if (!tage || tage.includes(heute)) return { name, monat };
  }
  return null;
}
// Gewinn-Auftritt für Spruch und Clip: Fanfare, Konfetti, Strahlen. Der Clip ploppt wackelnd auf, der Spruch bleibt ruhig lesbar.
function tonWecken() {
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
  const c = jubel.c || (jubel.c = new A()); if (c.state === 'suspended') c.resume();
  return c;
}
function jubel() {
  try {
    const c = tonWecken(); if (!c) return;
    const t0 = c.currentTime + 0.03;
    const ton = (f, s, len, typ, vol) => { const o = c.createOscillator(), g = c.createGain(); o.type = typ; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + s); g.gain.linearRampToValueAtTime(vol, t0 + s + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + s + len);
      o.connect(g); g.connect(c.destination); o.start(t0 + s); o.stop(t0 + s + len + 0.05); };
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => ton(f, i * 0.09, 0.18, 'triangle', 0.2));
    [1046.5, 1318.5, 1568].forEach(f => ton(f, 0.4, 0.7, 'triangle', 0.12));
    for (let k = 0; k < 10; k++) ton(2200 + ((k * 677) % 2400), 0.5 + k * 0.05, 0.12, 'sine', 0.05);
  } catch { /* ohne Ton weiter */ }
}
const konfettiRegen = (n, bis) => Array.from({ length: n }, (_, i) => `<i class="fx-conf" style="left:${(i * 37 + 11) % 100}%;background:hsl(${i * 47 % 360} 85% 55%);animation-delay:${((i * 0.137) % 1) * bis}s;animation-duration:${1.6 + (i % 5) * 0.25}s;width:${6 + i % 4}px;height:${9 + i % 5}px"></i>`).join('');
function gewinn(band, inhalt, klickbar, ruhig) {
  document.querySelectorAll('.gewinn').forEach(x => x.remove());
  const box = document.createElement('div'); box.className = 'gewinn' + (klickbar ? ' klick' : '') + (ruhig ? ' ruhig' : '');
  box.innerHTML = `<div class="fx-confbox">${FX_RUHIG ? '' : konfettiRegen(60, 2.2)}</div><div class="gw-rays"></div><div class="gw-karte"><div class="gw-band">${band}</div></div>`;
  box.querySelector('.gw-karte').appendChild(inhalt);
  document.body.appendChild(box); jubel();
  requestAnimationFrame(() => box.classList.add('da'));
  let zu = false;
  const weg = () => new Promise(res => { if (zu) return res(); zu = true; box.classList.add('weg'); setTimeout(() => { box.remove(); res(); }, 650); });
  return { box, weg };
}
// Clips liegen privat in Supabase und kommen nur mit gültiger Sitzung, als Daten statt als Link.
const clipUrl = {};
function clipLaden(name) {
  return clipLaden[name] || (clipLaden[name] = rpc('k_clip', { p_token: K.token, p_name: name }).then(r => {
    if (!r || !r.b64) throw new Error('kein Clip');
    const bin = atob(r.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return (clipUrl[name] = URL.createObjectURL(new Blob([u8], { type: r.mime || 'video/mp4' })));
  }).catch(e => { delete clipLaden[name]; throw e; }));
}
// Video im Tipp selbst kurz starten und anhalten: dann darf es später mit Ton laufen (iPhone).
// Ist der Clip noch nicht geladen, kommt er nach; dann notfalls ohne Ton.
function clipVideo(name) {
  const v = document.createElement('video');
  v.playsInline = true; v.setAttribute('playsinline', ''); v.disablePictureInPicture = true;
  v.setAttribute('disablepictureinpicture', ''); v.setAttribute('controlslist', 'nodownload nofullscreen noplaybackrate'); v.preload = 'auto';
  v.oncontextmenu = e => e.preventDefault();
  if (clipUrl[name]) { v.src = clipUrl[name]; v.play().then(() => { if (!v.dataset.los) { v.pause(); v.currentTime = 0; } }).catch(() => { v.muted = true; }); }
  v.bereit = clipLaden(name).then(u => { if (!v.src) v.src = u; });
  return v;
}
// Clip läuft von selbst, ist nicht anklickbar und verschwindet am Ende ohne OK; das X beendet ihn früher.
function clipZeigen(name, v = clipVideo(name)) {
  return v.bereit.then(() => new Promise(fertig => {
    const g = gewinn('🎉 Danke für deinen Einkauf! 🎉', v, false);
    const x = document.createElement('button'); x.type = 'button'; x.className = 'gw-x'; x.setAttribute('aria-label', 'Clip schließen'); x.textContent = '×';
    g.box.querySelector('.gw-karte').appendChild(x); // oben rechts an der Videoecke, neben dem Band
    let lief = false; v.addEventListener('playing', () => { if (v.dataset.los) lief = true; });
    const ende = () => { clearTimeout(v._t); v.pause(); g.weg().then(() => fertig(lief)); };
    x.onclick = ende; v.onended = ende; v.onerror = () => { lief = true; ende(); }; // kaputte Datei: Monat trotzdem abhaken, sonst blitzt es bei jedem Kauf
    const notaus = s => { clearTimeout(v._t); v._t = setTimeout(ende, s * 1000); }; // falls „ended“ nie kommt
    notaus(30); v.onloadedmetadata = () => isFinite(v.duration) && notaus(v.duration + 4); if (v.readyState >= 1) v.onloadedmetadata();
    setTimeout(() => { v.dataset.los = '1'; v.currentTime = 0; v.play().catch(() => { v.muted = true; v.play().catch(ende); }); }, FX_RUHIG ? 0 : 700);
  }), () => false); // Clip nicht ladbar: still überspringen (ergibt false)
}
function spruchZeigen(s) {
  return new Promise(fertig => {
    const d = document.createElement('div'); d.className = 'gw-spruch';
    d.innerHTML = `<p>${esc(s.t)}</p><button type="button" class="btn pri">Danke!</button>`;
    const g = gewinn('✨ Dein Wochenspruch ✨', d, true, true);
    d.querySelector('button').onclick = () => g.weg().then(fertig);
  });
}
// Weihnachtsgruß vom Betreiber, nur am 23. und 24.12.2026: kommt beim Öffnen einmal, Mundart wählbar,
// jedes Video läuft einmal bis zum Ende, danach ist sein Knopf aus; nach dem letzten schließt er sich, X beendet ihn früher.
// Danach ist er weg, ein Wiederholen gibt es nicht. Videos liegen privat in Supabase.
const WGRUSS = [['xmas-saechsisch', 'Sächsisch'], ['xmas-genalpha', 'Gen Alpha'], ['xmas-hessisch', 'Hessisch']];
const namensPruef = s => [...s.toLowerCase()].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5381).toString(36);
const WGRUSS_NOCHMAL = ['4bjb3f'];
const wgrussZeit = (n = jetzt()) => n.getFullYear() === 2026 && n.getMonth() === 11 && (n.getDate() === 23 || n.getDate() === 24);
function weihnachtsgruss() {
  const wer = 'wgruss:' + K.st.vorname, alt = LS.get(wer);
  // '1' = gesehen mit v75 (nur ein Video möglich); wer in WGRUSS_NOCHMAL steht, bekommt ihn einmal neu. Namen nur als Prüfwert.
  if (weihnachtsgruss.da || !wgrussZeit() || (alt && !(alt === '1' && WGRUSS_NOCHMAL.includes(namensPruef(K.st.vorname))))) return;
  weihnachtsgruss.da = true; LS.set(wer, '2'); // einmal geöffnet heißt gesehen, auch wenn sofort geschlossen
  const d = document.createElement('div'); d.className = 'wgruss';
  d.innerHTML = `<p class="wg-txt">Ein Weihnachtsgruß von Franco. Such dir die Mundart aus:</p>
    <div class="wg-tabs">${WGRUSS.map(([n, t]) => `<button type="button" class="btn sm" data-n="${n}" disabled>${t}</button>`).join('')}</div>`;
  const v = document.createElement('video');
  v.playsInline = true; v.setAttribute('playsinline', ''); v.disablePictureInPicture = true; v.setAttribute('disablepictureinpicture', '');
  v.setAttribute('controlslist', 'nodownload nofullscreen noplaybackrate'); v.preload = 'auto'; v.hidden = true;
  v.oncontextmenu = e => e.preventDefault();
  d.insertBefore(v, d.querySelector('.wg-tabs'));
  const g = gewinn('🎄 Frohe Weihnachten! 🎄', d, true, true);
  const x = document.createElement('button'); x.type = 'button'; x.className = 'gw-x'; x.setAttribute('aria-label', 'Gruß schließen'); x.textContent = '×';
  g.box.querySelector('.gw-karte').appendChild(x);
  let zu = false;
  const ende = () => { if (zu) return; zu = true; clearTimeout(v._t); v.pause(); g.weg().then(() => v.removeAttribute('src')); };
  let lauf = null; // Knopf des laufenden Videos
  const durch = () => { // laufendes Video ist zu Ende: abhaken, nach dem letzten zu
    clearTimeout(v._t); if (!lauf) return;
    const b = lauf; lauf = null; b.disabled = true; b.dataset.fertig = '1'; b.classList.remove('pri'); b.textContent = '✓ ' + b.textContent;
    if ([...d.querySelectorAll('.wg-tabs button')].every(o => o.dataset.fertig)) return ende(); // nicht ladbare zählen als fertig
    v.pause(); v.hidden = true; const t = d.querySelector('.wg-txt'); t.textContent = 'Noch eine andere Mundart?'; t.hidden = false;
  };
  x.onclick = ende; v.onended = durch;
  v.onloadedmetadata = () => { clearTimeout(v._t); if (isFinite(v.duration)) v._t = setTimeout(durch, (v.duration + 6) * 1000); }; // falls „ended“ nie kommt
  d.querySelectorAll('.wg-tabs button').forEach(b => {
    clipLaden(b.dataset.n).then(() => { if (!b.dataset.fertig) b.disabled = false; }).catch(() => { b.dataset.fertig = '1'; b.textContent += ' (nicht da)'; });
    b.onclick = () => { // im Tipp starten, dann läuft es auch auf dem iPhone mit Ton
      if (zu || b.disabled || !clipUrl[b.dataset.n]) return;
      lauf = b;
      d.querySelectorAll('.wg-tabs button').forEach(o => o.classList.toggle('pri', o === b));
      d.querySelector('.wg-txt').hidden = true; v.hidden = false;
      v.src = clipUrl[b.dataset.n]; v.currentTime = 0;
      v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    };
  });
}
// Nur nach einem echten Einkauf (bar, angeschrieben oder Lieferung): Spruch einmal pro Woche, Clip einmal pro Monat.
// vorbereiten() läuft noch im Tipp auf „Kaufen“ (sonst kein Ton), nachKauf() nach der Bestätigung.
let gimmickBereit = null;
function gimmickVorbereiten() {
  const s = wochenspruch(), c = s ? null : monatsClip(); // pro Einkauf höchstens eins; der Clip kommt dann beim nächsten
  gimmickBereit = s || c ? { s, c, v: c ? clipVideo(c.name) : null } : null;
  if (gimmickBereit) try { tonWecken(); } catch { /* ohne Ton */ }
}
async function gimmickNachKauf(ok) {
  const g = gimmickBereit; gimmickBereit = null;
  if (!g || !ok) { if (g && g.v) { g.v.pause(); g.v.removeAttribute('src'); } return; }
  while (!modal.hidden) await new Promise(r => setTimeout(r, 300)); // erst nach Adventstürchen und Co.
  if (g.s) { LS.set('spruch', g.s.woche); await spruchZeigen(g.s); }
  if (g.c && await clipZeigen(g.c.name, g.v)) LS.set('clip', g.c.monat); // nur gemerkt, wenn er wirklich lief
}
// Antwort des Betreibers auf eigene Wünsche, einmal anzeigen.
const wishNews = () => (K.wnews || []).map(w => `<div class="paper wnews ${w.ja ? 'ja' : 'nein'}"><h2>${w.ja ? 'Dein Wunsch ist da' : 'Zu deinem Wunsch'}</h2>
  <p>${esc(w.nachricht || (w.ja ? `„${w.text}“ gibt es jetzt im Kiosk.` : `„${w.text}“ kann leider gerade nicht ins Sortiment.`))}</p>
  <div class="row"><button type="button" class="btn${w.ja ? ' pri' : ''}" data-a="k-wseen" data-id="${esc(w.id)}">${w.ja ? 'Super, danke' : 'Okay, danke'}</button></div></div>`).join('');
function kKopf(hinweis, extra = '') {
  const s = K.st, f = K.fc && K.fc.mitspielen ? K.fc : null;
  const saldo = `<span class="${s.saldo > 0 ? 'neg' : s.saldo < 0 ? 'pos' : ''}">${s.saldo > 0 ? '−' : ''}${money(Math.abs(s.saldo))}</span>`;
  return `<div class="paper kkopf"><div class="kbrand"><span class="mlogo" aria-hidden="true"><img src="img/logo-gesicht.png" alt=""></span><span class="logo">Francos Kiosk</span></div>
    <span class="sub">Schuldschein von ${esc(s.vorname)}${f && f.titel ? ` <span class="fc-titel">${esc(f.titel)}</span>` : ''}</span>${XMAS ? '<span class="xgruss">Frohe Weihnachten</span>' : ''}<hr>
    ${ln((s.saldo < 0 ? 'Dein Guthaben' : 'Offen') + ' ' + ii('k_saldo'), saldo, 'big')}
    ${hinweis ? `<p class="small mut">${s.saldo < 0 ? 'Einkäufe werden von deinem Guthaben abgezogen. Ist es aufgebraucht, schreibst du wie gewohnt an.' : 'Bezahlen oder Guthaben aufladen: Betrag dem Betreiber geben, er trägt ihn ein.'}</p>` : ''}${extra ? `<hr>${extra}` : ''}</div>`;
}
const LOGO = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 9l2-5h14l2 5"/><path d="M3 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/></svg>';
const marke = () => `<div class="marke"><span class="mlogo" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 9l2-5h14l2 5"/><path d="M3 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/></svg></span><span class="mname">Francos Kiosk</span></div>`;
function kSpiele() {
  const f = K.fc && K.fc.mitspielen ? K.fc : null;
  app.className = f && f.bon ? 'bon-' + f.bon : '';
  const reiter = `<div class="seg spiel-seg" role="group" aria-label="Spiel">${[['coins', 'Franco-Coins'], ['snake', 'Snake']].map(([v, l]) => `<button type="button" data-a="k-sp" data-v="${v}" class="${K.sp === v ? 'on' : ''}" aria-pressed="${K.sp === v}">${l}</button>`).join('')}</div>`;
  const kopfS = `${kKopf(false)}${reiter}`;
  if (K.sp !== 'snake') { Snake.unmount(); app.innerHTML = kopfS + (fcCard() || '<div class="paper"><p class="mut">Lädt …</p></div>'); return; }
  app.innerHTML = `${kopfS}<div class="paper">
      <h2>Snake</h2>
      <div class="snake-gehaeuse"><div class="snake-kopf"><span id="snake-pkt">0000</span><span id="snake-st">START</span></div>
        <div class="snake-lcd"><canvas id="snake" aria-label="Snake-Spielfeld"></canvas></div>
        <div class="dpad" role="group" aria-label="Steuerung">
          <button type="button" class="up" data-a="k-snake" data-d="0,-1" aria-label="hoch">▲</button>
          <button type="button" class="le" data-a="k-snake" data-d="-1,0" aria-label="links">◀</button>
          <button type="button" class="mi" data-a="k-snake" data-d="p" aria-label="Start oder Pause">⏯</button>
          <button type="button" class="ri" data-a="k-snake" data-d="1,0" aria-label="rechts">▶</button>
          <button type="button" class="dn" data-a="k-snake" data-d="0,1" aria-label="runter">▼</button></div></div>
      <div id="snake-ende"><p class="small mut">Wischen oder Pfeile antippen. Nicht gegen die Wand oder in dich selbst! Jedes Futter: 10 Punkte, ab und zu ein Bonus.</p></div></div>
    <div class="paper" id="rangliste"></div>`;
  window.scrollTo(0, 0);
  Snake.mount($('#snake'), {
    info: g => { const p = $('#snake-pkt'), st = $('#snake-st'); if (p) p.textContent = String(g.score).padStart(4, '0'); if (st) st.textContent = { bereit: 'START', 'läuft': 'LÄNGE ' + g.body.length, pause: 'PAUSE', aus: 'GAME OVER' }[g.state]; },
    over: kSpieleNach
  });
  kSpieleListe();
  if (!K.spiel) rpc('k_spiel', { p_token: K.token, p_spiel: 'snake' }).then(r => { K.spiel = r; kSpieleListe(); }).catch(() => {});
}
function kRender() {
  if (K.token && K.st && K.st.consent) { const c = monatsClip(); if (c) clipLaden(c.name).catch(() => {}); } // vorladen, damit er beim Kauf mit Ton startet
  if (K.token && K.st && K.st.consent) weihnachtsgruss();
  if (!K.token) {
    if (!K.sel) {
      const fav = favGet(), favOk = fav && K.names.some(n => n.id === fav.id);
      if (fav && !favOk) LS.del('kfav');
      const btn = n => `<button class="btn" data-a="k-sel" data-id="${n.id}" data-n="${esc(n.vorname)}">${esc(n.vorname)}</button>`;
      if (favOk && !K.all) {
        app.innerHTML = `<div class="paper">${head('')}<h2>Willkommen zurück</h2>
          <div class="stack"><button class="btn pri" data-a="k-sel" data-id="${fav.id}" data-n="${esc(fav.n)}">Weiter als ${esc(fav.n)}</button></div>
          <hr><div class="row"><button class="btn sm" data-a="k-all">Andere Person</button></div></div>`;
        return;
      }
      const q = K.q.trim().toLowerCase(), many = K.names.length > 12;
      const hits = K.names.filter(n => !q || n.vorname.toLowerCase().startsWith(q));
      app.innerHTML = `<div class="paper">${head('')}<h2>Wer bist du?</h2>` +
        (K.names.length ? (many ? `<label for="kq">Vorname eintippen</label><input id="kq" autocomplete="off" autocapitalize="words" value="${esc(K.q)}">` : '') +
          `<div class="namegrid" id="kgrid">${many && !q ? '' : hits.map(btn).join('') || '<p class="mut">Kein Treffer.</p>'}</div>`
          : '<p>Es ist noch niemand eingetragen. Sprich den Betreiber an.</p>') +
        (favOk ? '<div class="row"><button class="btn sm" data-a="k-fav">Zurück zu meinem Namen</button></div>' : '') +
        '<hr><p class="small mut">Du stehst nicht in der Liste? Dann zahlst du bar oder lässt dich vom Betreiber eintragen. Nach der Anmeldung merkt sich dein Handy deinen Namen.</p></div>';
      const kq = $('#kq');
      if (kq) {
        kq.addEventListener('input', () => {
          K.q = kq.value; const v = K.q.trim().toLowerCase();
          $('#kgrid').innerHTML = v ? (K.names.filter(n => n.vorname.toLowerCase().startsWith(v)).map(btn).join('') || '<p class="mut">Kein Treffer.</p>') : '';
        });
        if (!favOk) kq.focus();
      }
    } else {
      app.innerHTML = `<div class="paper">${head('')}<h2>Hallo ${esc(K.sel.n)}</h2>
        <form id="kpin"><label for="pin">Deine 4-stellige PIN</label>
        <input id="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off">
        <div class="row"><button type="button" class="btn" data-a="k-back">Zurück</button><button class="btn pri">Anmelden</button></div></form>
        <p class="small mut">Nach 3 falschen Versuchen ist die Anmeldung 1 Stunde gesperrt.</p></div>`;
      $('#pin').focus();
      const pin = $('#pin'), los = $('#kpin .btn.pri');
      los.disabled = true;
      pin.addEventListener('input', () => { los.disabled = pinLaeuft || !/^\d{4}$/.test(pin.value); });
      $('#kpin').addEventListener('submit', kLogin);
    }
    return;
  }
  const s = K.st;
  if (!s.consent) {
    app.innerHTML = `<div class="paper">${head('')}<h2>Kurz vorab, ${esc(s.vorname)}</h2><p>${CONSENT_SHORT}</p>${CONSENT_LONG}
      <div class="stack"><button class="btn pri" data-a="k-consent">Einverstanden, Schuldschein nutzen</button>
      <button class="btn" data-a="k-logout">Lieber nicht</button></div></div>`;
    return;
  }
  kNav();
  if (K.tab === 'spiele') return kSpiele();
  Snake.unmount();
  const stars = starGet(), inStock = s.products.filter(p => p.stock > 0);
  const favs = inStock.filter(p => stars.includes(p.id));
  const cats = {};
  if (favs.length) cats['Favoriten'] = favs;
  const gruppe = c => c === 'Energy' ? 'Getränke' : c, RANG = ['Getränke', 'Süßes', 'Herzhaft'], rang = c => RANG.includes(c) ? RANG.indexOf(c) : 99;
  inStock.filter(p => !stars.includes(p.id)).sort((a, b) => rang(gruppe(a.cat)) - rang(gruppe(b.cat)) || gruppe(a.cat).localeCompare(gruppe(b.cat)) || a.name.localeCompare(b.name, 'de')).forEach(p => { const g = gruppe(p.cat); (cats[g] = cats[g] || []).push(p); });
  const star = p => { const on = stars.includes(p.id); return `<button type="button" class="star${on ? ' on' : ''}" data-a="k-star" data-id="${p.id}" aria-pressed="${on}" aria-label="${esc(p.name)} ${on ? 'aus den Favoriten nehmen' : 'als Favorit oben anheften'}"><svg width="20" height="20" viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg></button>`; };
  const kats = Object.keys(cats), kat = kats.includes(K.kat) ? K.kat : 'Alle', zeig = kat === 'Alle' ? kats : [kat];
  const prod =
    zeig.map(c => `<h2>${esc(c)}</h2>` + cats[c].map(p =>
    `<div class="itw prw"><button type="button" class="pfoto pzoom" data-a="k-zoom" data-id="${p.id}" aria-label="${esc(p.name)} groß anzeigen">${productIcon(p)}</button><button class="it prow" data-a="k-buy" data-id="${p.id}"><span class="nm"><b>${esc(p.name)}</b>` +
    `<span>${p.sale ? `<s>${eur(p.normal)}</s> <b class="neg">${eur(p.cents)} €</b> · Abverkauf` : eur(p.cents) + ' €'} · ${p.stock} Stück</span></span><span class="plus" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span></button>${star(p)}</div>`).join('')).join('');
  const fc = K.fc && K.fc.mitspielen ? K.fc : null;
  app.className = fc && fc.bon ? 'bon-' + fc.bon : '';
  document.documentElement.classList.toggle('fx-schnee', !!(fc && fc.items.some(i => i.k === 'effekt' && i.v === 'schnee')));
  const saldo = `<span class="${s.saldo > 0 ? 'neg' : s.saldo < 0 ? 'pos' : ''}">${s.saldo > 0 ? '−' : ''}${money(Math.abs(s.saldo))}</span>`;
  const titel = fc && fc.titel ? ` <span class="fc-titel">${esc(fc.titel)}</span>` : '';
  const kopf = () => kKopf(K.tab === 'kiosk');
  const expressCard = `${K.del ? `<div class="paper express"><h2>Kiosk-Express ${ii('k_express')}</h2>
      <div class="steps">${['neu', 'unterwegs', 'geliefert'].map((st, i) => `<span class="${['neu', 'unterwegs', 'geliefert'].indexOf(K.del.status) >= i ? 'on' : ''}">${['Bestellt', 'Unterwegs', 'Geliefert'][i]}</span>`).join('')}</div>
      <p>${pick(DEL_TXT[K.del.status] || DEL_TXT.neu, K.del.id + K.del.status)}</p>
      ${K.del.status === 'geliefert' && !K.del.rating ? `<p class="small">Wie war die Lieferung?</p>
        <div class="rate" role="group" aria-label="Bewertung">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-a="k-rate" data-v="${i}" aria-label="${i} von 5" aria-pressed="${i <= K.rate}">${bar(i <= K.rate)}</button>`).join('')}</div>
        <p class="small">Trinkgeld:</p><div class="seg">${[['laecheln', 'ein Lächeln'], ['danke', 'ein Danke'], ['10cent', '10 Cent']].map(([v, l]) => `<button type="button" data-a="k-tip" data-v="${v}" class="${K.tip === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="row"><button class="btn pri" data-a="k-rate-ok"${K.rate ? '' : ' disabled'}>Bewerten</button></div>`
      : K.del.rating ? `<p class="small mut">Danke für ${K.del.rating} von 5 Schokoriegeln!${K.del.tip === '10cent' ? ' Die 10 Cent Trinkgeld stehen auf deinem Schuldschein.' : ''}</p>` : ''}</div>` : ''}`;
  if (K.tab === 'buchungen') {
    app.innerHTML = `${kopf()}${expressCard}
    ${(K.wins || []).length ? `<div class="paper"><h2>Deine Adventsgewinne ${ii('k_wins')}</h2>${K.wins.map(w => `<div class="it"><i class="lamp ${w.abgeholt ? 'g' : 'y'}"></i><span>${dshort(w.day)} ${esc(w.produkt)}</span><span></span><span>${w.abgeholt ? '<span class="small">abgeholt ✓</span>' : `<button class="btn sm grn" data-a="k-pickup" data-d="${w.day}">Abgeholt</button>`}</span></div>`).join('')}</div>` : ''}
    <div class="paper"><h2>Deine Buchungen ${ii('k_entries')}</h2>${s.entries.length ? s.entries.map(e => {
      const art = e.kind === 'zahlung' ? 'Einzahlung' : e.kind === 'trinkgeld' ? 'Trinkgeld' : e.kind === 'auszahlung' ? 'Auszahlung' : e.kind === 'korrektur' ? (e.cents > 0 ? 'Übertrag Schulden' : 'Übertrag Guthaben') : (e.item ? esc(e.item) : 'Kauf');
      const info = [dshort(e.day), e.kind === 'bar' ? 'bar bezahlt' : '', e.tuer ? 'Türchen geöffnet' : ''].filter(Boolean).join(' · ');
      return `<div class="it brow"><span class="bt"><b>${art}</b><span class="bd">${info}</span>${e.undo ? `<button class="btn sm undo" data-a="k-undo" data-id="${e.id}">Rückgängig</button>` : ''}</span>` +
        `<span class="bb ${e.cents < 0 ? 'pos' : e.kind === 'bar' ? 'mut' : ''}">${eur(Math.abs(e.cents))} €</span></div>`; }).join('')
      : '<p class="mut">Noch nichts gebucht.</p>'}</div>
    ${s.verlauf === undefined ? '' : `<div class="paper verlauf-sw"><h2>Produktverlauf ${ii('k_verlauf')}</h2>
      <div class="vrow"><span><i class="lamp ${s.verlauf ? 'g' : 'o'}"></i> Produkte werden ${s.verlauf ? '<b>gespeichert</b>' : 'nicht gespeichert'}</span>
      <button class="btn sm" data-a="k-verlauf" data-on="${s.verlauf ? '' : '1'}">${s.verlauf ? 'Ausschalten' : 'Einschalten'}</button></div></div>`}`;
  } else if (K.tab === 'konto') {
    app.innerHTML = `${kKopf(true, (() => { const z = s.entries.find(e => e.kind === 'zahlung'); return ln('Zuletzt bezahlt', z ? `${dshort(z.day)} · <span class="pos">${money(Math.abs(z.cents))}</span>` : '–') + (z ? '' : '<p class="small mut">Unter deinen letzten 30 Buchungen ist keine Zahlung.</p>'); })())}
    <div class="paper"><h2>Erste Schritte</h2><p class="small mut">Kurzes Video ohne Ton: anmelden, anschreiben, liefern lassen, Favoriten.</p>
      <video class="erklaer" controls playsinline preload="metadata" poster="video/erste-schritte.jpg?v=2" src="video/erste-schritte.mp4?v=2">Dein Browser kann das Video nicht abspielen.</video></div>
    <div class="paper"><h2>Kollegen einladen</h2><p class="small mut">Mit diesem Link kommen Kollegen direkt zur Anmeldung. Bitte nur im Büro weitergeben: Wer den Link hat, sieht die Liste der Vornamen.</p>
      <p class="small brk linkbox">${esc(kioskLink())}</p>
      <div class="row"><button class="btn pri" data-a="k-copy">Einladungslink kopieren</button></div></div>
    <div class="paper"><h2>Wunsch ${ii('k_wish')}</h2><p class="small mut">Was fehlt dir im Kiosk? Dein Wunsch geht ohne Namen an den Betreiber. Seine Antwort siehst du hier in der App.</p>
      <div class="row"><button class="btn" data-a="k-wish">Wunsch abgeben</button></div></div>
    <div class="paper"><div class="row"><button class="btn" data-a="k-pin">PIN ändern</button><button class="btn" data-a="k-logout">Abmelden</button></div>
      <p class="small mut">${favGet() ? 'Dein Handy merkt sich deinen Namen für die nächste Anmeldung. <button class="linkbtn" data-a="k-forget">Vergessen</button>' : 'Dein Handy merkt sich deinen Namen nicht. Bei der nächsten Anmeldung wird er wieder gemerkt.'}</p>
      <details class="small"><summary>Als App auf den Startbildschirm</summary>
<p><b>iPhone:</b> Diese Seite in Safari öffnen, unten auf Teilen tippen (Quadrat mit Pfeil nach oben), „Zum Home-Bildschirm“ wählen und bestätigen. Beim ersten Öffnen des neuen Symbols einmal neu anmelden.</p>
<p><b>Android:</b> Diese Seite in Chrome öffnen, oben rechts auf die drei Punkte tippen, „Zum Startbildschirm hinzufügen“ oder „App installieren“ wählen und bestätigen.</p>
<p class="mut">Das Symbol öffnet den Kiosk wie eine App. Installiert wird nichts.</p></details></div>`;
  } else {
    const pause = K.info && K.info.liefer_aktiv === false, offen = K.del && K.del.status !== 'geliefert', zeigEx = K.del && (offen || !K.del.rating);
    app.innerHTML = `${kopf()}${wishNews()}${zeigEx ? expressCard : ''}
    <div class="paper sorti"><div class="seg modus" role="group" aria-label="Art der Bestellung">
        <button type="button" data-a="k-cart-x" class="${K.cart ? '' : 'on'}" aria-pressed="${!K.cart}">Selbst holen</button>
        <button type="button" data-a="k-cart" class="${K.cart ? 'on' : ''}" aria-pressed="${!!K.cart}"${pause || offen ? ' disabled' : ''}>Liefern lassen</button></div>
      <p class="small mut${pause && !K.cart ? ' express-off' : ''}">${K.cart ? 'Produkte in den Lieferkorb legen, unten bestellen. Ab 3 € frei Haus, nur unsere Etage. ' + ii('k_express') : pause ? pick(EXPRESS_PAUSE, iso(new Date())) : offen ? 'Deine Lieferung ist unterwegs, siehe oben.' : 'Produkt antippen und anschreiben oder bar zahlen. Mit dem Stern heftest du Favoriten an. ' + ii('k_buy')}</p>
      <div class="katrow"><div class="kats" role="tablist" aria-label="Kategorien">${['Alle', ...kats].map(c => `<button type="button" role="tab" data-a="k-kat" data-v="${esc(c)}" aria-selected="${kat === c}" class="${kat === c ? 'on' : ''}">${esc(c)}</button>`).join('')}</div>
        </div>
      ${prod || '<p>Gerade ist nichts im Regal eingetragen.</p>'}</div>`;
  }
  cartBar();
  if (!K.vAsked && s.verlauf_gefragt === false && !s.verlauf && modal.hidden) {
    K.vAsked = true;
    modal.innerHTML = `<div class="paper"><h2>Neu: Was hast du gekauft?</h2>
      <p>Auf Wunsch steht in „Deine Buchungen“ bei jedem neuen Kauf das Produkt, zum Beispiel „2 × Cola“ statt nur „Kauf“. So kannst du deinen Verlauf selbst prüfen.</p>
      <p class="small mut">Freiwillig. Gilt ab jetzt, ältere Käufe bleiben „Kauf“. Der Betreiber kann die Angaben technisch einsehen. Du kannst es jederzeit unter „Deine Buchungen“ wieder ausschalten; dann werden die Produktangaben gelöscht.</p>
      <div class="row"><button class="btn" data-a="k-vfrage" data-on="">Nein, danke</button><button class="btn pri" data-a="k-vfrage" data-on="1">Ja, einschalten</button></div></div>`;
    modal.hidden = false;
  }
}

let pinLaeuft = false;
async function kLogin(e) {
  e.preventDefault();
  const feld = $('#pin'), los = $('#kpin .btn.pri'), wer = K.sel, pin = feld.value;
  if (pinLaeuft) return;
  if (!/^\d{4}$/.test(pin)) return toast('Die PIN braucht genau 4 Ziffern.');
  pinLaeuft = true; los.disabled = true;
  try {
    const r = await rpc('k_login', { p_code: K.code, p_person: wer.id, p_pin: pin });
    if (r.ok) { K.token = r.token; LS.set('ktoken', r.token); LS.set('kfav', JSON.stringify({ id: wer.id, n: wer.n })); K.sel = null; K.all = false; K.q = ''; return await kBoot(); }
    if (r.err === 'pin') toast(`Falsche PIN. Noch ${r.rest} Versuch${r.rest === 1 ? '' : 'e'}.`);
    else if (r.err === 'gesperrt') toast('Gesperrt bis ' + new Date(r.bis).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr.');
    else toast('Anmeldung nicht möglich.');
    feld.value = '';
  } catch (err) {
    console.error(err); toast(netzFehler(err) ? KEINE_ANTWORT : 'Anmeldung nicht möglich.', 6000);
    los.disabled = false;
  } finally { pinLaeuft = false; }
}
const kDel = async () => {
  const fs = ['k_delivery', 'k_info', 'k_wins', 'k_wish_news', 'k_fc'];
  const [del, info, wins, wnews, fc] = (await Promise.allSettled(fs.map(f => rpc(f, { p_token: K.token })))).map(x => x.status === 'fulfilled' ? x.value : undefined);
  K.del = del ?? null; K.info = info || {}; K.wins = wins || []; K.wnews = wnews || []; K.fc = fc ?? null;
};
const EXPRESS_PAUSE = ['Der Kiosk-Express hat heute frei. Der Lieferant ist ausgeflogen, der Fuhrpark (zwei Beine) steht in der Garage.',
  'Kiosk-Express heute geschlossen: Der Lieferant ist nicht im Haus. Selbstabholung am Kiosk geht natürlich trotzdem.',
  'Heute keine Lieferung. Der Lieferant ist im Außendienst, auf dem Sofa oder in einer sehr langen Besprechung.'];
const kReload = async () => { K.st = await rpc('k_state', { p_token: K.token }); if (!K.st) { LS.del('ktoken'); K.token = null; return kBoot(); } await kDel(); kRender(); };

/* Lieferdienst: Sprüche für Status und Lieferzeit */
const DEL_TXT = {
  neu: ['Bestellung eingegangen. Der Lieferant schnürt die Schuhe.', 'Bestellung eingegangen. Der Lieferant sucht seinen Schlüssel.', 'Bestellung eingegangen. Der Lieferant dehnt sich kurz.'],
  unterwegs: ['Unterwegs! Kaffeepause nicht ausgeschlossen.', 'Unterwegs! Gerade an der Kaffeemaschine vorbei, ohne anzuhalten.', 'Unterwegs! Vorsicht, Flurverkehr.'],
  geliefert: ['Geliefert. Guten Appetit!']
};
const pick = (arr, seed) => arr[Math.abs([...String(seed)].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)) % arr.length];
const ADVENT_NIETE = ['Heute leider nur Lebkuchenduft.', 'Heute steckt nur ein Tannenzweig drin.', 'Heute gibt es ein warmes Lächeln, sonst nichts.', 'Der Wichtel hatte heute frei.', 'Heute nur Glitzer. Morgen vielleicht mehr.'];
const bar = on => `<svg viewBox="0 0 40 20" aria-hidden="true"><g transform="rotate(-12 20 10)"><rect x="4" y="5" width="32" height="10" rx="2" fill="${on ? '#5b3a29' : '#e4e1da'}" stroke="#1b1b1b" stroke-width="1.5"/><rect x="12" y="6.5" width="16" height="7" rx="1" fill="${on ? '#d4a017' : '#f7f6f1'}"/></g></svg>`;
function adventPopup(a) {
  if (!a) return;
  const today = iso(new Date());
  if (!a.gewonnen) { if (LS.get('kadvent') === today) return; LS.set('kadvent', today); }
  modal.innerHTML = `<div class="paper advent${a.gewonnen ? ' win' : ''}">${a.gewonnen ? `<div class="fx-confbox">${fxKonfetti(26)}</div><div class="adv-door"><div class="adv-behind"><div class="adv-bar"></div></div><div class="adv-flap">${a.tag}</div></div>` : `<p class="ctr"><span class="tuer">${a.tag}</span></p>`}
    <h2 class="ctr">Adventskalender, Türchen ${a.tag}</h2>
    ${a.gewonnen ? `<p class="ctr big adv-won">GEWONNEN!</p><p class="ctr">Nimm dir am Kiosk <b>ein ${esc(a.produkt)}</b> kostenlos mit. Frohe Adventszeit!</p>
      <p class="ctr small mut">Dein Gewinn steht auch auf deiner Seite unter „Deine Adventsgewinne“. Tippe dort auf „Abgeholt“, wenn du ihn mitgenommen hast.</p>`
      : `<p class="ctr">${pick(ADVENT_NIETE, today)} Morgen öffnet sich das nächste Türchen.</p>`}
    <div class="row"><button class="btn pri" data-a="m-close" id="advok" disabled>${a.gewonnen ? 'Danke!' : 'OK'} (5)</button></div></div>`;
  modal.hidden = false;
  const lbl = a.gewonnen ? 'Danke!' : 'OK'; let n = 5;
  const tick = setInterval(() => { const b = $('#advok'); if (!b) return clearInterval(tick); n--; if (n > 0) b.textContent = `${lbl} (${n})`; else { b.textContent = lbl; b.disabled = false; clearInterval(tick); } }, 1000);
}
function pickQty(p, okLabel, barLabel, hint) {
  return new Promise(res => {
    let n = 1;
    const draw = () => {
      modal.innerHTML = `<div class="paper"><h2>${esc(p.name)}</h2><p class="small mut">Wie viele? Je ${eur(p.cents)} €</p>
        <div class="qty">${[1, 2, 3, 4, 5].map(i => `<button type="button" class="btn${i === n ? ' pri' : ''}" data-q="${i}" aria-pressed="${i === n}">${i}</button>`).join('')}</div>
        ${ln('Zusammen', money(n * p.cents), 'big')}
        ${hint ? `<p class="small tuer-hint">${hint}</p>` : ''}
        <div class="row kauf"><button type="button" class="btn pri" data-q="ok">${okLabel}</button>${barLabel ? `<button type="button" class="btn bar-btn" data-q="bar">${barLabel}</button>` : ''}</div>
        <button type="button" class="btn ghost" data-q="x">Abbrechen</button>
        ${barLabel ? '<p class="small mut">Bar: Geld in die Kasse legen. Nichts kommt auf den Schuldschein, der Adventskalender läuft trotzdem mit.</p>' : ''}</div>`;
    };
    const back = document.activeElement;
    const close = v => { modal.onclick = null; document.removeEventListener('keydown', key); modal.hidden = true; modal.innerHTML = ''; if (back && back.focus) back.focus(); res(v); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); close(0); } };
    draw(); modal.hidden = false; modal.querySelector('[data-q="ok"]').focus();
    document.addEventListener('keydown', key);
    modal.onclick = e => {
      const b = e.target.closest('[data-q]'); if (!b) return;
      e.stopPropagation();
      if (navigator.vibrate && !FX_RUHIG) try { navigator.vibrate(8); } catch {} // Antippen spürbar (Android)
      const q = b.dataset.q;
      if (q === 'x' || q === 'ok') close(q === 'ok' ? n : 0);
      else if (q === 'bar') close(-n);
      else { n = Number(q); draw(); modal.querySelector(`[data-q="${n}"]`).focus(); }
    };
  });
}
function cartSum() { return Object.entries(K.cart || {}).reduce((a, [id, n]) => { const p = K.st.products.find(x => x.id === id); return a + (p ? p.cents * n : 0); }, 0); }
function cartBar() {
  let el = $('#cartbar');
  document.body.classList.toggle('hascart', !!K.cart);
  if (K.cart) nav.hidden = true; else if (K.token && K.st && K.st.consent && !$('#alog')) nav.hidden = false;
  if (!K.cart) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'cartbar'; document.body.appendChild(el); }
  const sum = cartSum(), min = 300, n = Object.values(K.cart).reduce((a, b) => a + b, 0);
  el.innerHTML = `<div class="prog"><i style="width:${Math.min(100, sum / min * 100)}%"></i></div><div><b>Lieferkorb: ${n} Artikel · ${eur(sum)} €</b><br><span class="small">${!n ? 'Produkte antippen. Liefergebiet: unser Flur. Treppen sind nicht im Tarif enthalten.' : sum < min ? `Für ${eur(sum)} € steht der Lieferant nicht auf. Noch ${eur(min - sum)} € bis frei Haus.` : 'Frei Haus! Lieferzeit ca. 4–11 Minuten, je nach Flurverkehr und Kaffeemaschinen-Stau.'}</span></div>
    <div class="row"><button class="btn" data-a="k-cart-x">Abbrechen</button><button class="btn pri" data-a="k-cart-ok"${sum < min ? ' disabled' : ''}>${sum < min ? 'Noch ' + eur(min - sum) + ' € bis Lieferung' : 'Liefern lassen · ' + eur(sum) + ' €'}</button></div>`;
}

/* Animationen (Kauf, Coins, Stempel, Saisonpass). Antippen beendet sie sofort; bei „Bewegung reduzieren“ nur kurz das Endbild. */
const FX_RUHIG = matchMedia('(prefers-reduced-motion: reduce)').matches;
function fx(html, ms) {
  return new Promise(res => {
    const el = document.createElement('div'); el.className = 'fx'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = `<div class="fx-stage go">${html}</div>`;
    let done = false; const end = () => { if (done) return; done = true; el.remove(); res(); };
    el.addEventListener('click', end); document.body.appendChild(el); setTimeout(end, FX_RUHIG ? 900 : ms);
  });
}
const fxKonfetti = n => Array.from({ length: n }, (_, i) => `<i class="fx-conf" style="left:${(i * 37) % 100}%;background:hsl(${i * 47 % 360} 80% 55%);animation-delay:${(i % 9) * .07}s"></i>`).join('');
const fxBon = (zeile, summe, bar) => fx(`<div class="fx-slot"></div><div class="fx-receipt"><b><span>KIOSK</span><span>${dshort(iso(new Date()))}</span></b>${esc(zeile)}<b><span>SUMME</span><span>${eur(summe)} €</span></b>
  <div class="fx-stamp${bar ? ' grn' : ''}">${bar ? 'BAR BEZAHLT' : 'ANGESCHRIEBEN'}</div></div>`, 1900);
const fxCoins = n => fx(`<div class="fx-counter"><span class="coin">F</span><span>+${n}</span></div>${[-70, -35, 0, 35, 70].map((x, i) => `<div class="fx-fly" style="--x:${x}px;animation-delay:${i * .09}s"><span class="coin">F</span></div>`).join('')}`, 1600);
const fxStempel = (txt, unter) => fx(`<div class="fx-slip"><div class="ln"><span>Schuldschein</span><span>${unter}</span></div><div class="ln"><span>Aufgabe</span><span>+10 Coins</span></div><div class="fx-paid"><span>${txt}</span></div></div>`, 1700);
const fxStufe = (lv, txt) => fx(`<div class="fx-lvl"><div class="fx-track"><i></i></div><svg class="fx-star" viewBox="0 0 100 100"><path d="M50 5l13 30 32 3-24 21 7 32-28-17-28 17 7-32L5 38l32-3z" fill="#f3d37a" stroke="#8a6d0f" stroke-width="4" stroke-linejoin="round"/></svg><div class="fx-lvltxt">STUFE ${lv}</div><div class="small">${esc(txt)}</div></div>${fxKonfetti(18)}`, 2300);
/* Franco-Coins: freiwilliges Spiel. Coins gibt es fürs Reinschauen, Schuldenfrei-Sein und Glück, nie fürs Kaufen. */
const COIN = '<span class="coin" aria-hidden="true">F</span>';
const FC_STUFEN = [5, 10, 15, 25, 'box'];
const FC_RAD = ['+5', '+10', 'Bild', '+20', '🎁', '+10', 'Bild', '+50'];
const FC_PASS = ['Sammelbild', 'Titel „Wichtel“', '+20 Coins', 'Bon-Farbe Tanne', 'Gratis-Geschenk', 'Sammelbild', 'Schneefall in deiner App', 'Titel „Weihnachtself“', 'Gratis-Geschenk', 'Titel „Rentier-Legende“ + goldener Bon'];
const FC_BON = { blau: 'Mitternachtsblau', rose: 'Rosé', mint: 'Mint', tanne: 'Tanne', gold: 'Gold' };
const FC_STUFE_TXT = { gewoehnlich: 'Gewöhnlich', selten: 'Selten', episch: 'Episch', legendaer: 'Legendär' };
function fcCard() {
  const f = K.fc;
  if (!f) return '';
  if (!f.mitspielen) {
    if (LS.get('kfcno')) return `<div class="paper fc fc-mini"><div class="ln"><span>${COIN} Franco-Coins</span><span><button class="btn sm" data-a="fc-join">Doch mitspielen</button></span></div></div>`;
    return `<div class="paper fc"><h2>Neu: Franco-Coins ${ii('k_fc')}</h2>
      <p>Jeden Arbeitstag reinschauen und Coins sammeln, Geschenke öffnen, einmal pro Woche das Glücksrad drehen, Sammelbilder sammeln und im Saisonpass aufsteigen.</p>
      <p class="small mut">Freiwillig. Coins haben keinen Geldwert und gibt es nie fürs Kaufen. Gespeichert wird nur dein Spielstand, sehen kannst nur du ihn. Aussteigen löscht ihn.</p>
      <div class="row"><button class="btn gold" data-a="fc-join">Mitspielen <span style="white-space:nowrap">+20 ${COIN}</span></button><button class="btn" data-a="fc-no">Nein danke</button></div></div>`;
  }
  const pos = f.heute ? ((f.serie - 1) % 5) + 1 : f.serie % 5; // erledigte Felder im aktuellen 5er-Block
  const next = FC_STUFEN[pos % 5];
  const days = FC_STUFEN.map((st, i) => `<div class="d ${i < pos ? 'done' : ''} ${i === pos && !f.heute && f.werktag ? 'now' : ''} ${st === 'box' ? 'box' : ''}">Tag ${i + 1}<b>${st === 'box' ? '🎁' : '+' + st}</b>${i < pos ? '✓' : '&nbsp;'}</div>`).join('');
  const nSt = f.items.filter(i => i.k === 'sticker').length;
  const task = (done, txt, btn) => `<div class="it"><span>${done ? '✓' : '☐'}</span><span class="${done ? 'mut' : ''}">${txt}</span><span>${btn || ''}</span></div>`;
  return `<div class="paper fc" id="fc"><h2>Franco-Coins ${ii('k_fc')}</h2>
    <div class="bal"><span>${COIN} <span class="num">${f.coins}</span></span>
      ${f.heute ? '<span class="small mut ctr">Heute abgeholt ✓<br>Nächsten Arbeitstag wieder!</span>' : !f.werktag ? '<span class="small mut">Wochenende: frei.<br>Die Serie wartet.</span>'
        : `<button class="btn gold" data-a="fc-claim">Heute ${next === 'box' ? '🎁 abholen' : '+' + next + ' abholen'}</button>`}</div>
    <p class="small mut">Serie: ${f.serie} ${f.serie === 1 ? 'Arbeitstag' : 'Arbeitstage'} am Stück. Wer einen Arbeitstag auslässt, fängt wieder bei Tag 1 an.</p>
    <div class="days">${days}</div>
    <div class="fcbtns">
      <button class="btn" data-a="fc-box"${f.boxes || f.coins >= (f.preis || 250) ? '' : ' disabled'}>🎁 Geschenk<small>${f.boxes ? f.boxes + ' gratis' : (f.preis || 250) + ' Coins'}</small></button>
      <button class="btn" data-a="fc-rad"${f.rad ? '' : ' disabled'}>🎡 Glücksrad<small>${f.rad ? '1× diese Woche' : 'nächste Woche'}</small></button>
      <button class="btn" data-a="fc-album">📒 Album<small>${nSt}/${f.alle_sticker.length}</small></button>
      ${f.saison ? `<button class="btn" data-a="fc-pass">⭐ Saisonpass<small>Stufe ${f.pass}/10</small></button>` : ''}
    </div>
    <h2>Aufgaben</h2><div class="quests">
      ${task(f.heute, 'Heute reinschauen')}
      ${task(f.quest, `Schuldschein unter ${eur(f.grenze || 500)} €`, f.quest ? '+10 ✓' : f.schuldenfrei ? `<button class="btn sm gold" data-a="fc-quest">+10 abholen</button>` : '<span class="small mut">erst begleichen</span>')}
      ${task(!f.rad, 'Glücksrad diese Woche', f.rad ? `<button class="btn sm" data-a="fc-rad">Drehen</button>` : '')}
    </div></div>`;
}
function fcFx() {
  if (!(K.fc && K.fc.mitspielen && K.fc.items.some(i => i.k === 'effekt' && i.v === 'konfetti'))) return;
  const box = document.createElement('div'); box.className = 'konfetti'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = Array.from({ length: 40 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:hsl(${i * 37 % 360} 80% 55%);animation-delay:${Math.random() * .4}s"></i>`).join('');
  document.body.appendChild(box); setTimeout(() => box.remove(), 2200);
}
function fcModal(html) { modal.innerHTML = `<div class="paper">${html}</div>`; modal.hidden = false; }
async function fcReload() {
  const vor = K.fc && K.fc.mitspielen ? K.fc.pass : null;
  try { K.fc = await rpc('k_fc', { p_token: K.token }); } catch { /* bleibt */ }
  kRender();
  if (vor !== null && K.fc && K.fc.mitspielen && K.fc.pass > vor) await fxStufe(K.fc.pass, 'Saisonpass: ' + FC_PASS[K.fc.pass - 1]);
}
function fcReveal(r) {
  fcModal(`<div class="lootbox" id="lb"><div class="kiste">🎁</div><p>Tippe auf das Geschenk!</p></div>`);
  $('#lb').onclick = () => {
    const lb = $('#lb'); if (!lb || lb.classList.contains('auf')) return;
    lb.classList.add('auf');
    setTimeout(() => {
      lb.classList.add('st-' + r.stufe);
      lb.innerHTML = `<div class="fx-rays"></div><div class="kiste">✨</div><span class="selten ${r.stufe}">${FC_STUFE_TXT[r.stufe] || ''}</span><div class="preis">${esc(r.text)}</div>
        ${r.doppelt ? '<p class="small mut">Hattest du schon: dafür +10 Coins.</p>' : ''}<button class="btn pri" data-a="m-close">Super!</button>`;
    }, 650);
  };
}

const kActs = {
  'k-star': el => {
    const id = el.dataset.id, st = starGet(), on = st.includes(id);
    LS.set(starKey(), JSON.stringify(on ? st.filter(x => x !== id) : [...st, id]));
    const p = K.st.products.find(x => x.id === id);
    toast(on ? `${p ? p.name : 'Produkt'} ist kein Favorit mehr.` : `${p ? p.name : 'Produkt'} steht jetzt oben bei den Favoriten.`);
    kRender();
  },
  'k-tab': el => { rein(); K.tab = el.dataset.t; if (K.tab === 'spiele') K.spiel = null; kRender(); window.scrollTo(0, 0); if (veraltet) frisch(kReload); },
  'k-snake': el => { const d = el.dataset.d; if (d === 'p') { Snake.state === 'läuft' ? Snake.pause() : Snake.state === 'pause' ? Snake.resume() : Snake.turn(1, 0); return; } Snake.turn(...d.split(',').map(Number)); },
  'k-rang': el => { K.rang = el.dataset.v; kSpieleListe(); },
  'k-spiel-ja': async () => { const r = await rpc('k_spiel_punkte', { p_token: K.token, p_spiel: 'snake', p_punkte: K.pend, p_beitreten: true }); K.spiel = r; K.pend = 0; $('#snake-ende').innerHTML = '<p class="small">Eingetragen! Ab jetzt zählt jedes Spiel automatisch.</p>'; kSpieleListe(); },
  'k-spiel-nein': () => { K.pend = 0; $('#snake-ende').innerHTML = '<p class="small mut">Kein Eintrag. Antippen oder Richtung wählen für ein neues Spiel.</p>'; },
  'k-spiel-raus': async () => { if (!confirm('Aus der Bestenliste austragen? Dein Rekord wird gelöscht.')) return; K.spiel = await rpc('k_spiel_raus', { p_token: K.token, p_spiel: 'snake' }); kSpieleListe(); toast('Ausgetragen.'); },
  'fc-join': async () => { await rpc('k_fc_join', { p_token: K.token, p_on: true }); LS.del('kfcno'); toast('Willkommen! 20 Coins zum Start.'); await fcReload(); },
  'fc-no': () => { LS.set('kfcno', '1'); kRender(); },
  'fc-leave': async () => {
    if (!(await ask('Bei Franco-Coins aussteigen?', [], 'Aussteigen', '<p class="small">Dein Spielstand mit Coins, Serie, Sammelbildern und Titeln wird sofort gelöscht.</p>'))) return;
    await rpc('k_fc_join', { p_token: K.token, p_on: false }); LS.set('kfcno', '1'); modal.hidden = true; toast('Ausgestiegen, Spielstand gelöscht.'); await fcReload();
  },
  'fc-claim': async () => {
    const r = await rpc('k_fc_claim', { p_token: K.token });
    if (!r || !r.ok) { toast(r && r.err === 'wochenende' ? 'Am Wochenende ist frei.' : 'Heute schon abgeholt.'); return fcReload(); }
    if (r.geschenk) { await fx(`<div class="fx-rays"></div><div class="fx-gift"><div class="fx-boxb"></div><div class="fx-lid"></div></div><div class="fx-prize">Tag ${r.serie}: Gratis-Geschenk!</div>`, 2000); toast('Öffne es mit „Geschenk“.'); }
    else { await fxCoins(r.coins); toast(`Serie: ${r.serie} ${r.serie === 1 ? 'Arbeitstag' : 'Arbeitstage'}`); }
    await fcReload();
  },
  'fc-quest': async () => {
    const r = await rpc('k_fc_quest', { p_token: K.token });
    if (r && r.ok) await fxStempel(r.saldo <= 0 ? 'BEZAHLT' : 'IM RAHMEN', r.saldo <= 0 ? 'ausgeglichen' : 'unter ' + eur(K.fc.grenze || 500) + ' €');
    else toast('Geht gerade nicht.');
    await fcReload();
  },
  'fc-box': async () => {
    const r = await rpc('k_fc_box', { p_token: K.token });
    if (!r || !r.ok) return toast(`Dafür brauchst du ${(K.fc && K.fc.preis) || 250} Coins.`);
    await fcReload(); fcReveal(r);
  },
  'fc-rad': async () => {
    fcModal(`<h2>Glücksrad</h2><div class="rad-wrap"><div class="rad" id="rad">${FC_RAD.map((t, i) => `<span style="transform:rotate(${i * 45 + 22.5}deg) translateY(-92px) rotate(${-(i * 45 + 22.5)}deg)">${t}</span>`).join('')}</div><i class="rad-zeiger"></i></div>
      <p class="ctr" id="radtxt">Einmal pro Woche gratis.</p><div class="row"><button class="btn" data-a="m-close">Später</button><button class="btn gold" id="radgo">Drehen!</button></div>`);
    $('#radgo').onclick = async ev => {
      ev.stopPropagation(); ev.target.disabled = true;
      let r;
      try { r = await rpc('k_fc_wheel', { p_token: K.token }); }
      catch (err) { console.error(err); $('#radtxt').textContent = KEINE_ANTWORT; ev.target.disabled = false; return; }
      if (!r || !r.ok) { $('#radtxt').textContent = 'Diese Woche schon gedreht.'; return; }
      $('#rad').style.transform = `rotate(${360 * 5 + 360 - (r.feld * 45 + 22.5)}deg)`;
      setTimeout(async () => { $('#radtxt').innerHTML = `<b>${esc(r.text)}</b>`; ev.target.outerHTML = '<button class="btn pri" data-a="m-close">Super!</button>'; await fcReload(); }, 3200);
    };
  },
  'fc-album': () => {
    const f = K.fc, has = new Set(f.items.filter(i => i.k === 'sticker').map(i => i.v));
    const own = k => f.items.filter(i => i.k === k).map(i => i.v);
    fcModal(`<h2>Sammelalbum · ${has.size}/${f.alle_sticker.length}</h2>
      <p class="small mut">Sammelbilder gibt es in Geschenken, im Glücksrad und im Saisonpass, nicht beim Kaufen. Doppelte werden zu 10 Coins.</p>
      <div class="album">${f.alle_sticker.map(n => `<div class="stk ${has.has(n) ? 'hat' : ''}">${has.has(n) ? productIcon({ name: n }) : '<span class="q">?</span>'}<small>${has.has(n) ? esc(n) : '???'}</small></div>`).join('')}</div>
      <hr><h2>Dein Schrank</h2>
      <p class="small">Titel: ${own('titel').length ? own('titel').map(t => `<button class="btn sm${f.titel === t ? ' pri' : ''}" data-a="fc-wear" data-k="titel" data-v="${esc(t)}">${esc(t)}</button>`).join(' ') : '<span class="mut">noch keiner</span>'}</p>
      <p class="small">Bon-Farbe: <button class="btn sm${!f.bon ? ' pri' : ''}" data-a="fc-wear" data-k="bon" data-v="">Weiß</button> ${own('bon').map(b => `<button class="btn sm${f.bon === b ? ' pri' : ''}" data-a="fc-wear" data-k="bon" data-v="${esc(b)}">${FC_BON[b] || esc(b)}</button>`).join(' ')}</p>
      <p class="small">Effekte: ${own('effekt').map(e => e === 'konfetti' ? 'Konfetti bei jedem Kauf' : e === 'schnee' ? 'Schneefall' : esc(e)).join(', ') || '<span class="mut">noch keine</span>'}</p>
      <div class="row"><button class="btn sm" data-a="fc-leave">Aussteigen</button><button class="btn pri" data-a="m-close">Schließen</button></div>`);
  },
  'fc-wear': async el => {
    await rpc('k_fc_wear', { p_token: K.token, p_kind: el.dataset.k, p_value: el.dataset.v });
    await fcReload(); kActs['fc-album']();
  },
  'fc-pass': () => {
    const f = K.fc, inLv = f.xp % 50;
    fcModal(`<h2>Saisonpass Advent · Stufe ${f.pass}/10</h2>
      <p class="small mut">Jede Coin, die du in der Adventszeit bekommst, zählt auch als Saisonpunkt. Alle 50 Punkte eine Stufe, die Belohnung kommt sofort. Läuft bis zum 24.12.</p>
      ${f.pass < 10 ? `<div class="ln"><span>Bis Stufe ${f.pass + 1}</span><span>${inLv}/50</span></div><div class="fcbar"><i style="width:${inLv * 2}%"></i></div>` : '<p><b>Alle Stufen geschafft!</b></p>'}
      <div class="pass">${FC_PASS.map((t, i) => `<div class="it"><span>${i < f.pass ? '✓' : i + 1}</span><span class="${i < f.pass ? '' : 'mut'}">${t}</span><span class="small mut">${(i + 1) * 50}</span></div>`).join('')}</div>
      <div class="row"><button class="btn pri" data-a="m-close">Schließen</button></div>`);
  },
  'k-sel': el => { K.sel = { id: el.dataset.id, n: el.dataset.n }; kRender(); },
  'k-back': () => { K.sel = null; kRender(); },
  'k-copy': async () => { try { await navigator.clipboard.writeText(kioskLink()); toast('Einladungslink kopiert.'); } catch { toast('Kopieren nicht möglich, bitte den Link oben markieren.'); } },
  'k-sp': el => { K.sp = el.dataset.v; rein(); kRender(); },
  'k-kat': el => { K.kat = el.dataset.v; rein(); kRender(); },
  'k-view': el => { K.view = el.dataset.v; LS.set('kview', K.view); kRender(); },
  'k-all': () => { K.all = true; K.q = ''; kRender(); },
  'k-fav': () => { K.all = false; kRender(); },
  'k-forget': () => { LS.del('kfav'); toast('Dein Handy hat deinen Namen vergessen.'); kRender(); },
  'k-consent': async () => { await rpc('k_consent', { p_token: K.token }); await kReload(); },
  'k-logout': async () => { K.cart = null; K.tab = 'kiosk'; K.spiel = null; Snake.unmount(); cartBar(); await rpc('k_logout', { p_token: K.token }); LS.del('ktoken'); K.token = null; K.st = null; await kBoot(); },
  'k-zoom': el => {
    const p = K.st.products.find(x => x.id === el.dataset.id); if (!p) return;
    modal.innerHTML = `<div class="paper pgross"><div class="pbild">${productIcon(p)}</div><h2>${esc(p.name)}</h2><p class="mut">${eur(p.cents)} € · ${p.stock} Stück</p>
      <button type="button" class="btn ghost" data-a="m-close">Schließen</button></div>`;
    modal.hidden = false; modal.querySelector('.btn').focus();
    modal.onclick = e => { if (e.target === modal) { modal.onclick = null; modal.hidden = true; modal.innerHTML = ''; } };
  },
  'k-buy': async el => {
    const p = K.st.products.find(x => x.id === el.dataset.id);
    const q0 = await pickQty(p, K.cart ? 'In den Lieferkorb' : 'Anschreiben', K.cart ? '' : 'Bar bezahlt', !K.cart && K.st.tuer_offen ? '🎄 Dieser Kauf öffnet dein Adventstürchen. Danach lässt er sich nicht mehr rückgängig machen.' : '');
    if (!q0) return;
    if (!K.cart) gimmickVorbereiten();
    if (q0 < 0) {
      const r = await buche(rpc('k_buy_bar', { p_token: K.token, p_product: p.id, p_qty: -q0 }));
      toast(r.ok ? `Bar gebucht: bitte ${eur(r.cents)} € in die Kasse legen.` : 'Buchung nicht möglich.');
      await kReload();
      if (r.ok) { fcFx(); await fxBon(`${-q0} × ${p.name}`, r.cents, true); adventPopup(r.advent); }
      gimmickNachKauf(r.ok);
      return;
    }
    const qty = q0;
    if (K.cart) { K.cart[p.id] = Math.min(10, (K.cart[p.id] || 0) + qty); toast(`${qty} × ${p.name} im Lieferkorb.`); return cartBar(); }
    const r = await buche(rpc('k_buy', { p_token: K.token, p_product: p.id, p_qty: qty }));
    toast(r.ok ? `${p.name} angeschrieben. 1 Minute lang rückgängig möglich.` : 'Buchung nicht möglich.');
    await kReload();
    if (r.ok) { fcFx(); await fxBon(`${qty} × ${p.name}`, qty * p.cents, false); adventPopup(r.advent); }
    gimmickNachKauf(r.ok);
  },
  'k-cart': () => { K.cart = {}; kRender(); window.scrollTo(0, 0); },
  'k-cart-x': () => { K.cart = null; kRender(); },
  'k-cart-ok': async () => {
    const items = Object.entries(K.cart).map(([id, qty]) => ({ id, qty }));
    const v = await ask('Liefern lassen', [{ k: 'o', label: 'Wohin? Büro auf unserer Etage', value: LS.get('kbuero') || '', max: 40 }], 'Jetzt bestellen',
      `<p class="small"><b>Liefergebiet:</b> nur unsere Etage, Schreibtisch zu Schreibtisch. Andere Stockwerke, Keller, Dachterrasse und Homeoffice liegen leider außerhalb der Reichweite unseres Fuhrparks (zwei Beine, keine Treppenlust).</p>
      <p class="small mut">${items.length} Posten für ${eur(cartSum())} € werden sofort angeschrieben. Der Betreiber sieht Vornamen, Büro und Produkte, bis geliefert ist; danach werden Büro und Produkte gelöscht.</p>`);
    if (!v || !v.o.trim()) return;
    LS.set('kbuero', v.o.trim());
    gimmickVorbereiten();
    const r = await buche(rpc('k_deliver', { p_token: K.token, p_items: items, p_office: v.o.trim() }));
    if (!r.ok) gimmickNachKauf(false);
    if (!r.ok) { if (r.err === 'pause') { K.cart = null; await kReload(); } return toast(r.err === 'mindest' ? 'Unter 3 € liefert der Kiosk-Express nicht.' : r.err === 'offen' ? 'Du hast schon eine offene Lieferung.' : r.err === 'pause' ? 'Gerade eben hat der Kiosk-Express Feierabend gemacht. Nichts wurde gebucht.' : 'Bestellung nicht möglich.'); }
    K.cart = null; toast('Bestellt! Der Kiosk-Express ist informiert.');
    await kReload(); window.scrollTo(0, 0);
    adventPopup(r.advent); gimmickNachKauf(true);
  },
  'k-rate': el => { K.rate = Number(el.dataset.v); kRender(); },
  'k-tip': el => { K.tip = el.dataset.v; kRender(); },
  'k-rate-ok': async () => {
    await buche(rpc('k_rate', { p_token: K.token, p_id: K.del.id, p_rating: K.rate, p_tip: K.tip || '' }));
    K.rate = 0; K.tip = ''; await kReload();
  },
  'k-verlauf': async el => {
    const on = !!el.dataset.on;
    if (!on && !(await ask('Produktverlauf ausschalten?', [], 'Ausschalten', '<p class="small">Die gespeicherten Produkte in deinem Verlauf werden gelöscht. Beträge und Tage bleiben.</p>'))) return;
    await rpc('k_verlauf', { p_token: K.token, p_on: on }); toast(on ? 'Ab jetzt steht bei jedem Kauf das Produkt.' : 'Ausgeschaltet, Produktangaben gelöscht.'); await kReload();
  },
  'k-vfrage': async el => {
    const on = !!el.dataset.on; modal.hidden = true; modal.innerHTML = '';
    await rpc('k_verlauf', { p_token: K.token, p_on: on }); toast(on ? 'Eingeschaltet. Ab jetzt steht bei jedem Kauf das Produkt.' : 'Alles klar, bleibt aus. Einschalten geht jederzeit unter „Deine Buchungen“.'); await kReload();
  },
  'k-wseen': async el => { K.wnews = (K.wnews || []).filter(w => w.id !== el.dataset.id); kRender(); try { await rpc('k_wish_seen', { p_token: K.token, p_wish: el.dataset.id }); } catch (e) { console.warn(e); } },
  'k-pickup': async el => { await rpc('k_pickup', { p_token: K.token, p_day: el.dataset.d }); toast('Danke! Guten Appetit.'); await kReload(); },
  'k-undo': async el => { const r = await buche(rpc('k_undo', { p_token: K.token, p_entry: el.dataset.id })); toast(r.ok ? 'Buchung zurückgenommen.' : 'Zu spät, bitte den Betreiber ansprechen.'); await kReload(); },
  'k-wish': async () => {
    const v = await ask('Wunsch abgeben', [{ k: 't', label: 'Welches Produkt soll es im Kiosk geben?', max: 60 }], 'Abschicken');
    if (!v || v.t.trim().length < 2) return;
    await rpc('k_wish', { p_token: K.token, p_text: v.t.trim() }); toast('Danke, dein Wunsch ist angekommen.');
  },
  'k-pin': async () => {
    const v = await ask('PIN ändern', [{ k: 'o', label: 'Alte PIN', type: 'password', mode: 'numeric', max: 4 }, { k: 'n', label: 'Neue PIN (4 Ziffern)', type: 'password', mode: 'numeric', max: 4 },
      { k: 'w', label: 'Neue PIN wiederholen', type: 'password', mode: 'numeric', max: 4 }]);
    if (!v) return;
    if (v.n !== v.w) return toast('Nicht geändert: Die beiden neuen PINs sind nicht gleich.');
    toast(await rpc('k_pin', { p_token: K.token, p_old: v.o, p_new: v.n }) ? 'PIN geändert.' : 'Nicht geändert: alte PIN falsch oder neue PIN keine 4 Ziffern.');
  }
};

/* ---------------- Verwalter ---------------- */
const A = { tab: 'bon', d: null, counting: false, span: 'month', job: null, draft: null, vmon: null, vall: false };
const TABS = [['bon', 'Bon'], ['regal', 'Regal'], ['einkauf', 'Einkauf'], ['kasse', 'Kasse'], ['leute', 'Leute']];

async function aBoot(session) {
  if (!session) return aLoginScreen();
  if (!(await rpc('is_admin'))) {
    app.innerHTML = `<div class="paper">${head('Verwaltung einrichten')}<p>Du bist angemeldet, aber noch nicht als Verwalter eingetragen. Gib einmalig den Einrichtungscode ein.</p>
      <form id="claim"><label for="sc">Einrichtungscode</label><input id="sc" autocomplete="off"><div class="row"><button type="button" class="btn" data-a="a-out">Abmelden</button><button class="btn pri">Freischalten</button></div></form></div>`;
    $('#claim').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        if (await rpc('a_claim', { p_code: $('#sc').value.trim() })) { toast('Verwaltung freigeschaltet.'); await aBoot(session); } else toast('Code falsch oder Verwaltung bereits vergeben.');
      } catch (err) { console.error(err); toast(netzFehler(err) ? KEINE_ANTWORT : 'Das hat nicht geklappt.', 6000); }
    });
    return;
  }
  await aLoad(); aRender(); sweepPhotos();
}

function aLoginScreen() {
  nav.hidden = true;
  app.innerHTML = `<div class="paper">${head('Verwaltung')}<form id="alog"><label for="em">E-Mail</label><input id="em" type="email" autocomplete="username">
    <label for="pw">Passwort (mindestens 10 Zeichen)</label><input id="pw" type="password" autocomplete="current-password">
    <div class="stack"><button class="btn pri">Anmelden</button><button type="button" class="btn" data-a="a-signup">Erstes Mal: Konto anlegen</button></div></form></div>`;
  $('#alog').addEventListener('submit', async e => {
    e.preventDefault();
    const { data, error } = await SB.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#pw').value });
    if (error) return toast(error.message === 'Email not confirmed' ? 'Bitte zuerst den Link in der Bestätigungs-Mail öffnen.' : netzFehler(error) ? KEINE_ANTWORT : 'Anmeldung fehlgeschlagen.');
    aBoot(data.session);
  });
}

/* Die Schnittstelle liefert höchstens 1000 Zeilen je Abfrage: seitenweise nachladen, sonst stimmen Summen nicht. */
async function pages(mk) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = ok(await mk().range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return { data: out };
  }
}
async function aLoad() {
  try { await rpc('a_cleanup'); } catch (e) { console.warn(e); }
  const since = new Date(Date.now() - 90 * 864e5).toISOString();
  const r = await Promise.all([
    SB.from('products').select('*').order('category').order('name'),
    pages(() => SB.from('sales').select('product_id,qty,cents,kind,at').gte('at', since).order('at').order('id')),
    pages(() => SB.from('journal').select('id,day,text,in_cents,out_cents,kind,ref,source').order('at', { ascending: false }).order('id')),
    pages(() => SB.from('ledger').select('person_id,amount_cents,kind,day').order('id')),
    SB.from('persons').select('id,vorname,consent_at,locked_until,active').order('vorname'),
    SB.from('purchase_items').select('id,qty,mhd,product_id,lager').eq('mhd_done', false).not('mhd', 'is', null).order('mhd'),
    SB.from('alerts').select('id,at,text').eq('seen', false).order('at', { ascending: false }),
    SB.from('cash_counts').select('day,cents,bar_cents,at').order('at', { ascending: false }).limit(2),
    SB.rpc('a_wishes'),
    SB.from('settings').select('key,value'),
    SB.from('requests').select('id,at,text,status,answer').order('at', { ascending: false }).limit(6),
    SB.from('photo_jobs').select('id,at,paths,status,result,note,kind,text').neq('status', 'fertig').order('at', { ascending: false }),
    SB.from('deliveries').select('id,person_id,office,items,total_cents,status,rating,tip,created_at').order('created_at', { ascending: false }).limit(30),
    SB.from('advent_wins').select('day,person_id,product_id,abgeholt_at').order('day'),
    SB.from('purchase_items').select('id,qty,cents,mhd,product_id').eq('lager', true).order('mhd', { nullsFirst: false }),
    SB.from('purchases').select('id,day,store,purchase_items(product_id,qty,cents,lager)').order('day', { ascending: false }).limit(60)
  ]).then(a => a.map(r => r.error && /deliveries|advent_wins|lager|purchase/.test(r.error.message || '') ? [] : ok(r)));
  const set = Object.fromEntries(r[9].map(x => [x.key, x.value]));
  A.d = { products: r[0], sales: r[1], journal: r[2], ledger: r[3], persons: r[4], mhd: mhdMitBestand(r[5], r[0]), alerts: r[6], cash: r[7], wishes: r[8], set, requests: r[10], dels: r[12] || [], advent: r[13] || [], lager: r[14] || [], purchases: r[15] || [], jobs: r[11].filter(j => j.kind !== 'einkauf'), drafts: r[11].filter(j => j.kind === 'einkauf'),
    rot: Number(set.rot || 1), gelb: Number(set.gelb || 2) };
  const now = Date.now(), d28 = now - 28 * 864e5;
  A.d.plus = 'wochenbericht' in set;
  A.d.products.forEach(p => {
    const units = A.d.sales.filter(s => s.product_id === p.id && s.kind !== 'verlust' && new Date(s.at) >= d28).reduce((a, s) => a + s.qty, 0);
    p.ladenhueter = p.active && p.stock > 0 && units === 0 && now - new Date(p.created_at) >= 28 * 864e5;
    const weeks = Math.min(4, Math.max(1, (now - new Date(p.created_at)) / (7 * 864e5)));
    p.perWeek = units / weeks;
    p.reach = p.perWeek > 0 ? p.stock / p.perWeek : Infinity;
    p.lamp = p.stock <= 0 ? 'r' : p.reach < A.d.rot ? 'r' : p.reach < A.d.gelb ? 'y' : 'g';
    p.reachTxt = p.stock <= 0 ? 'leer' : p.reach === Infinity ? 'kein Verkauf' : p.reach < 1 ? `${Math.max(1, Math.round(p.reach * 7))} Tage` : `${p.reach.toFixed(1).replace('.', ',')} Wo.`;
  });
}
async function sweepPhotos() {
  try {
    const used = new Set((ok(await SB.from('photo_jobs').select('paths'))).flatMap(j => j.paths || [])), old = Date.now() - 36e5, gone = [];
    for (const dir of ['foto', 'einkauf', 'regal']) {
      const { data } = await SB.storage.from('fotos').list(dir, { limit: 1000 });
      (data || []).forEach(f => { const path = dir + '/' + f.name; if (f.created_at && new Date(f.created_at) < old && !used.has(path)) gone.push(path); });
    }
    if (gone.length) await SB.storage.from('fotos').remove(gone);
  } catch (e) { console.warn(e); }
}
const pname = id => (A.d.products.find(p => p.id === id) || {}).name || '?';

function aRender() {
  nav.hidden = false;
  nav.innerHTML = TABS.map(([k, l]) => `<button data-a="a-tab" data-t="${k}" class="${A.tab === k ? 'on' : ''}">${l}</button>`).join('');
  app.innerHTML = ({ bon: vBon, regal: vRegal, einkauf: vEinkauf, kasse: vKasse, leute: vLeute })[A.tab]();
  if (A.tab === 'einkauf') document.querySelectorAll('#cart .cart').forEach(preisHinweis);
}

/* ---------- Verwaltung plus: Heute zu tun, Einkaufsliste, Preis, Abschluss, Ladenhüter, Barcode ---------- */
Object.assign(INFO, {
  heute: 'Alles, was gerade ansteht, auf einen Blick. Ein Tipp auf den Knopf führt direkt hin. Ist nichts offen, steht hier „Alles erledigt“.',
  einkaufsliste: 'Aus der Ampel: Produkte, die rot oder gelb sind, mit einer Menge, die etwa bis zur grünen Ampel und eine Woche darüber reicht. Im Laden abhaken; „In Einkauf übernehmen“ trägt die abgehakten Zeilen unten ein, du ergänzt nur noch die Preise. Die Haken bleiben nur auf diesem Gerät.',
  preis: 'Einkaufspreis je Stück aus der Zeile. Der Vorschlag ist der Einkaufspreis, auf 10 Cent aufgerundet, weil der Kiosk zum Selbstkostenpreis verkauft. „Übernehmen“ setzt den Verkaufspreis sofort.',
  abschluss: 'Einnahmen, Ausgaben, Verkäufe, Schwund und Einkäufe eines Monats. „Als Tabelle“ lädt eine CSV-Datei (öffnet in Excel oder Numbers), „Drucken oder PDF“ öffnet den Druckdialog; dort kannst du als PDF sichern.',
  ladenhueter: 'Aktive Produkte mit Bestand, die sich seit 4 Wochen nicht verkauft haben. Der Vorschlag ist ein Abverkaufspreis von etwa 30 % weniger, aber nicht unter dem Einkaufspreis.',
  wochenbericht: 'Jeden Freitag gegen 14 Uhr kommt über ntfy eine kurze Nachricht: Umsatz der letzten 7 Tage, Bestseller, was leer oder knapp ist, Summe der offenen Schuldscheine. Ohne Namen.',
  barcode: 'Produkt mit der Handykamera scannen. Ist der Code schon bekannt, öffnet sich das Produkt (beim Zählen wird 1 Stück dazugezählt). Ist er neu, wählst du einmal das passende Produkt aus.'
});
// Haltbarkeit nur für Ware, die es noch gibt: im Regal (Bestand > 0) oder im Lager. Ausverkauftes blendet aus.
const mhdMitBestand = (ms, ps) => { const st = Object.fromEntries(ps.map(p => [p.id, p.stock])); return ms.filter(m => m.lager || st[m.product_id] > 0); };
const daysSince = x => x ? Math.floor((Date.now() - pd(x)) / 864e5) : Infinity;
const mhdLeft = m => Math.ceil((pd(m.mhd) - Date.now()) / 864e5);
const monat = (ym, o = { month: 'long', year: 'numeric' }) => pd(ym + '-01').toLocaleDateString('de-DE', o);
const ziel10 = c => Math.ceil(c / 10) * 10;
function eklItems() {
  const d = A.d, wochen = Math.max(d.gelb + 1, 2);
  return d.products.filter(p => p.active && (p.lamp === 'r' || p.lamp === 'y')).map(p => {
    const q = p.perWeek > 0 ? Math.max(1, Math.ceil(p.perWeek * wochen - Math.max(p.stock, 0))) : Math.max(1, 6 - Math.max(p.stock, 0));
    return { p, q, c: p.cost_cents ? q * p.cost_cents : null };
  }).sort((a, b) => (a.p.lamp === 'r' ? 0 : 1) - (b.p.lamp === 'r' ? 0 : 1) || a.p.name.localeCompare(b.p.name, 'de'));
}
const eklHaken = () => { try { return JSON.parse(LS.get('ekl') || '{}'); } catch { return {}; } };
function heuteListe() {
  const d = A.d, t = new Date(), t0 = iso(t), out = [];
  const add = (l, txt, a, attr, b = 'Zeigen') => out.push({ l, txt, a, attr, b });
  const dels = d.dels.filter(x => x.status === 'neu' || x.status === 'unterwegs').length;
  if (dels) add('r', `${dels} ${dels === 1 ? 'Lieferung' : 'Lieferungen'} offen`, 'a-jump', 'data-id="sec-express"');
  const gew = d.advent.filter(w => !w.abgeholt_at && w.day <= t0).length;
  if (gew) add('y', `${gew} Adventsgewinn${gew === 1 ? '' : 'e'} noch nicht abgeholt`, 'a-jump', 'data-id="sec-advent"');
  if (d.alerts.length) add('r', `${d.alerts.length} Hinweis${d.alerts.length === 1 ? '' : 'e'} zu Anmeldungen oder Fehlern`, 'a-jump', 'data-id="sec-alerts"');
  const red = d.products.filter(p => p.active && p.lamp === 'r').length;
  if (red) add('r', `${red} Produkt${red === 1 ? '' : 'e'} nachkaufen`, 'a-tab', 'data-t="einkauf"', 'Einkaufsliste');
  const mhd = d.mhd.filter(m => mhdLeft(m) < 14).length;
  if (mhd) add('r', `${mhd}× Haltbarkeit läuft in 14 Tagen ab`, 'a-jump', 'data-id="sec-mhd"');
  const vor = d.jobs.filter(j => j.status === 'vorschlag').length + d.drafts.filter(j => j.status === 'vorschlag').length;
  if (vor) add('g', `${vor} Vorschlag${vor === 1 ? '' : 'e'} von Claude zum Prüfen`, 'a-tab', `data-t="${d.drafts.some(j => j.status === 'vorschlag') ? 'einkauf' : 'regal'}"`);
  if (d.wishes.length) add('y', `${d.wishes.length} offene${d.wishes.length === 1 ? 'r Wunsch' : ' Wünsche'} der Kollegen`, 'a-jump', 'data-id="sec-wish"', 'Abhaken');
  const lh = d.products.filter(p => p.ladenhueter).length;
  if (lh) add('y', `${lh} Ladenhüter seit 4 Wochen`, 'a-tab', 'data-t="regal"');
  const kd = d.cash.length ? daysSince(d.cash[0].at.slice(0, 10)) : Infinity;
  if (kd > 7) add('y', kd === Infinity ? 'Noch kein Kassensturz gemacht' : `Letzter Kassensturz vor ${kd} Tagen`, 'a-tab', 'data-t="kasse"', 'Zur Kasse');
  const bd = daysSince(d.set.backup_at);
  if (bd > 14) add('y', bd === Infinity ? 'Noch keine Sicherung heruntergeladen' : `Letzte Sicherung vor ${bd} Tagen`, 'a-jump', 'data-id="sec-backup"');
  return out;
}
// Offene Wünsche stehen auf der Startseite direkt unter „Heute zu tun“, bis jeder beantwortet oder abgehakt ist.
function vWuensche() {
  const ws = A.d.wishes.slice().sort((a, b) => b.n - a.n);
  if (!ws.length) return '';
  return `<div class="paper wunsch-oben" id="sec-wish"><h2>Wünsche der Kollegen ${ii('wuensche')}</h2>${ws.map(w =>
    `<div class="it"><i class="lamp y"></i><span>${esc(w.text)}</span><span class="mut">${w.n}×</span><span><button class="btn sm pri" data-a="a-wish" data-id="${w.id}" data-n="${w.n}">Abhaken</button></span></div>`).join('')}
    <p class="small mut">Bleibt hier oben, bis du jeden Wunsch abhakst: mit „Gibt es jetzt“, „Leider nicht“ oder ohne Nachricht. Gleiche Wünsche werden zusammengezählt, Namen siehst du nicht.</p></div>`;
}
function vHeute() {
  const xs = heuteListe();
  return `<div class="paper heute"><h2>Heute zu tun ${ii('heute')}</h2>${xs.length ? xs.map(x => `<div class="it"><i class="lamp ${x.l}"></i><span>${x.txt}</span><span></span><span><button class="btn sm" data-a="${x.a}" ${x.attr}>${x.b}</button></span></div>`).join('')
    : '<p class="ok-leer">Alles erledigt. Schönen Tag!</p>'}</div>`;
}
function vEinkaufsliste() {
  const xs = eklItems(), h = eklHaken(), sum = xs.reduce((a, x) => a + (x.c || 0), 0), ohne = xs.filter(x => !x.c).length;
  if (!xs.length) return `<div class="paper"><h2>Einkaufsliste ${ii('einkaufsliste')}</h2><p class="mut">Gerade muss nichts nachgekauft werden.</p></div>`;
  return `<div class="paper ekl"><h2>Einkaufsliste ${ii('einkaufsliste')}</h2>
    ${xs.map(x => `<label class="it ekl-row${h[x.p.id] ? ' done' : ''}"><input type="checkbox" data-ekl="${x.p.id}"${h[x.p.id] ? ' checked' : ''}><span><b>${x.q} × ${esc(x.p.name)}</b><br><span class="small mut">${x.p.stock} Stück da · ${x.p.reachTxt}</span></span><span class="mut">${x.c ? '≈ ' + eur(x.c) + ' €' : ''}</span></label>`).join('')}
    ${ln('Geschätzt', '≈ ' + eur(sum) + ' €' + (ohne ? ` <span class="small mut">(${ohne} ohne Einkaufspreis)</span>` : ''))}
    <div class="row"><button class="btn" data-a="a-ekl-share">Liste teilen</button><button class="btn" data-a="a-ekl-take">In Einkauf übernehmen</button></div>
    ${Object.keys(h).length ? '<div class="row"><button class="btn sm ghost" data-a="a-ekl-reset">Haken entfernen</button></div>' : ''}</div>`;
}
// Vorgefertigte Antworten auf Wünsche (im Dialog änderbar).
let WTXT = null;
const wishText = t => ({
  ja: `Gute Nachricht: „${t}“ gibt es jetzt im Kiosk. Danke für deinen Tipp, lass es dir schmecken!`,
  nein: `Danke für deinen Wunsch „${t}“! Leider kann ich das gerade nicht ins Sortiment aufnehmen. Ich behalte es im Hinterkopf, und wenn dir noch etwas einfällt, wünsch dir gern weiter etwas.`
});
document.addEventListener('change', e => {
  if (e.target.id !== 'f_w' || !WTXT) return;
  const t = $('#f_t'); if (!t) return;
  if (!t.value.trim() || t.value === WTXT.ja || t.value === WTXT.nein) t.value = WTXT[e.target.value] || '';
  t.disabled = e.target.value === 'still';
});
function vLadenhueter() {
  const xs = A.d.products.filter(p => p.ladenhueter);
  if (!xs.length) return '';
  const vorschlag = p => Math.max(p.cost_cents || 0, Math.floor((p.price_cents * 0.7) / 10) * 10);
  return `<div class="paper"><h2>Ladenhüter (${xs.length}) ${ii('ladenhueter')}</h2>${xs.map(p => { const v = vorschlag(p);
    return `<div class="it"><i class="lamp y"></i><span>${esc(p.name)}<br><span class="small mut">${p.stock} Stück · seit 4 Wochen nichts verkauft${p.sale_cents != null ? ' · im Abverkauf ' + eur(p.sale_cents) + ' €' : v < p.price_cents ? ' · Vorschlag ' + eur(v) + ' €' : ''}</span></span><span></span>
      <span>${p.sale_cents == null && v < p.price_cents ? `<button class="btn sm" data-a="a-abverkauf" data-id="${p.id}" data-c="${v}">Abverkauf</button>` : ''}</span></div>`; }).join('')}</div>`;
}
function abschlussDaten(m) {
  const d = A.d, inM = x => x && x.slice(0, 7) === m;
  const j = d.journal.filter(x => inM(x.day)).slice().sort((a, b) => a.day < b.day ? -1 : 1);
  const s = d.sales.filter(x => inM(iso(new Date(x.at))));
  const art = k => s.filter(x => x.kind === k).reduce((a, x) => a + x.cents, 0);
  const pu = d.purchases.filter(x => inM(x.day));
  return { j, ein: j.reduce((a, x) => a + x.in_cents, 0), aus: j.reduce((a, x) => a + x.out_cents, 0), app: art('app'), bar: art('bar'), zaehl: art('zaehlung'), weg: art('verlust'),
    stueck: s.filter(x => x.kind !== 'verlust').reduce((a, x) => a + x.qty, 0), einkaeufe: pu.length,
    ware: d.products.filter(p => p.active).reduce((a, p) => a + Math.max(p.stock, 0) * (p.cost_cents || 0), 0) };
}
function vAbschluss() {
  const d = A.d, ms = [...new Set(d.journal.map(x => x.day.slice(0, 7)))].sort().reverse().slice(0, 12);
  const now = iso(new Date()).slice(0, 7); if (!ms.includes(now)) ms.unshift(now);
  const m = ms.includes(A.amon) ? A.amon : ms[0], x = abschlussDaten(m), name = monat(m);
  const body = ln('Einnahmen', eur(x.ein) + ' €') + ln('Ausgaben', '−' + eur(x.aus) + ' €') + ln('Ergebnis', eur(x.ein - x.aus) + ' €', 'big' + (x.ein - x.aus < 0 ? ' neg' : '')) +
    `<hr>${ln('Verkauft (Stück)', String(x.stueck))}${ln('Angeschrieben', eur(x.app) + ' €')}${ln('Bar in der App', eur(x.bar) + ' €')}${ln('Bar laut Zählung', eur(x.zaehl) + ' €')}${ln('Schwund', eur(x.weg) + ' €')}${ln('Einkäufe', String(x.einkaeufe))}` +
    ln('Warenwert heute (Einkaufspreis)', eur(x.ware) + ' €');
  return `<div class="paper"><h2>Monatsabschluss ${ii('abschluss')}</h2>
    <label for="amon">Monat</label><select id="amon" data-amon>${ms.map(v => `<option value="${v}"${v === m ? ' selected' : ''}>${monat(v)}</option>`).join('')}</select>
    ${body}<div class="row"><button class="btn" data-a="a-csv" data-m="${m}">Als Tabelle (CSV)</button><button class="btn" data-a="a-abschluss-druck">Drucken oder PDF</button></div></div>
    <div class="paper sheet printonly abschluss-druck">${head('Monatsabschluss ' + name)}${body}<hr><h2>Buchungen</h2>${x.j.map(r => ln(`${dshort(r.day)} ${esc(r.text)}`, r.in_cents ? eur(r.in_cents) : '−' + eur(r.out_cents))).join('') || '<p>Keine Buchungen.</p>'}</div>`;
}
function vWochenbericht() {
  if (!A.d.plus || !A.d.set.ntfy_topic) return '';
  const on = A.d.set.wochenbericht !== '0';
  return `<div class="paper"><h2>Wochenbericht ${ii('wochenbericht')}</h2><div class="it"><i class="lamp ${on ? 'g' : 'o'}"></i><span>Freitags aufs Handy</span><span><b>${on ? 'an' : 'aus'}</b></span><span></span></div>
    <div class="row"><button class="btn${on ? '' : ' pri'}" data-a="a-wb" data-v="${on ? '0' : '1'}">${on ? 'Ausschalten' : 'Einschalten'}</button><button class="btn" data-a="a-wb-test">Jetzt einen schicken</button></div></div>`;
}
function preisHinweis(row) {
  const sel = row.querySelector('select'), [q, c] = row.querySelectorAll('input'), out = row.querySelector('.ek');
  if (!out) return;
  const p = A.d.products.find(x => x.id === sel.value), n = Number(q.value), ges = cents(c.value);
  const set = h => { if (out.innerHTML !== h) out.innerHTML = h; };
  if (!p || !(n > 0) || !(ges > 0)) return set('');
  const st = Math.round(ges / n), v = ziel10(st), vk = p.price_cents;
  set(`EK ${eur(st)} € je Stück · Vorschlag ${eur(v)} €${vk ? ` (jetzt ${eur(vk)} €)` : ''}${vk && vk < st ? ' · <b class="neg">Verkauf unter Einkauf</b>' : ''}` +
    (vk !== v ? ` <button type="button" class="btn sm" data-a="a-preis" data-id="${p.id}" data-c="${v}">Übernehmen</button>` : ' ✓'));
}

function vBon() {
  const d = A.d, t = new Date(), ym = iso(t).slice(0, 7);
  const sum = (f, k) => d.journal.filter(f).reduce((a, j) => a + j[k], 0);
  const stand = sum(() => true, 'in_cents') - sum(() => true, 'out_cents');
  const saldi = {}; d.ledger.forEach(l => { saldi[l.person_id] = (saldi[l.person_id] || 0) + l.amount_cents; });
  const offen = Object.values(saldi).filter(v => v > 0).reduce((a, v) => a + v, 0);
  const guthaben = -Object.values(saldi).filter(v => v < 0).reduce((a, v) => a + v, 0);
  let fehl = '<span class="mut">vor dem Kassensturz zählen</span>';
  if (d.cash.length >= 2) { // erst ab dem zweiten Kassensturz gibt es einen Anfangspunkt
    const to = new Date(d.cash[0].at).getTime(), from = new Date(d.cash[1].at).getTime();
    const z = d.sales.filter(s => (s.kind === 'zaehlung' || s.kind === 'bar') && new Date(s.at) < to && new Date(s.at) >= from);
    if (z.some(s => s.kind === 'zaehlung')) {
      const diff = z.reduce((a, s) => a + s.cents, 0) - (d.cash[0].bar_cents ?? d.cash[0].cents);
      fehl = diff > 0 ? `<span class="neg">fehlen ${eur(diff)}</span>` : diff < 0 ? `mehr in der Kasse ${eur(-diff)}` : 'stimmt';
    }
  }
  const act = d.products.filter(p => p.active);
  const list = (ps, f) => ps.map(p => `<div class="it"><i class="lamp ${p.lamp}"></i><span>${esc(p.name)}</span><span>${p.stock} St</span><span>${f(p)}</span></div>`).join('');
  const red = act.filter(p => p.lamp === 'r'), yel = act.filter(p => p.lamp === 'y');
  const left = mhdLeft;
  const urgent = d.mhd.filter(m => left(m) < 14), soon = d.mhd.filter(m => left(m) >= 14 && left(m) <= 30);
  const mrow = (m, c) => `<div class="it"><i class="lamp ${c}"></i><span>${esc(pname(m.product_id))}${m.lager ? ' <span class="mut">(Lager)</span>' : ''}</span><span>${m.qty ? m.qty + ' St' : ''}</span><span>${dshort(m.mhd)} · ${left(m) < 0 ? 'abgelaufen' : left(m) + ' T'}</span></div>`;
  const cheap = act.filter(p => p.cost_cents && p.price_cents < p.cost_cents);
  const wk = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][t.getDay()];
  return `${vHeute()}${vWuensche()}<div class="paper">${head(`${wk} ${t.toLocaleDateString('de-DE')} · KW ${isoWeek(t)[1]}`)}
    ${ln('Einnahmen gesamt', eur(sum(() => true, 'in_cents')))}
    ${ln('Ausgaben gesamt', '−' + eur(sum(() => true, 'out_cents')))}
    ${ln('KASSENSTAND ' + ii('kasse'), eur(stand), 'big' + (stand < 0 ? ' neg' : ''))}
    <p class="small mut">Seit Beginn des Kiosks. Monate, Wochen und einzelne Buchungen unter Kasse.</p>
    <hr>${(() => { const on = d.set.liefer_aktiv !== '0';
      return `<div class="it express-sw ${on ? 'on' : 'off'}"><i class="lamp ${on ? 'g' : 'r'}"></i><span><b>Kiosk-Express</b> ${on ? 'liefert heute' : 'hat heute frei'}</span><span></span><span><button class="btn sm${on ? '' : ' pri'}" data-a="a-express" data-v="${on ? '0' : '1'}">${on ? 'Ausschalten' : 'Einschalten'}</button></span></div>`; })()}
    ${ln('Offene Schuldscheine', eur(offen))}
    ${guthaben ? ln('Guthaben der Kollegen', eur(guthaben)) : ''}
    ${ln('Abgleich Ware/Kasse ' + ii('fehl'), fehl)}
    ${d.lager.length ? ln('Ware im Lager ' + ii('lager'), `<button class="btn sm" data-a="a-go" data-t="regal">${d.lager.reduce((a, i) => a + i.qty, 0)} St · ${eur(d.lager.reduce((a, i) => a + i.cents, 0))} €</button>`) : ''}
    ${(() => { const open = d.dels.filter(x => x.status === 'neu' || x.status === 'unterwegs'); const vn = id => (d.persons.find(p => p.id === id) || {}).vorname || '?';
      return open.length ? `<hr><h2 class="neg" id="sec-express">Kiosk-Express (${open.length}) ${ii('express')}</h2>` + open.map(x => `<div class="it pers"><i class="lamp ${x.status === 'neu' ? 'r' : 'y'}"></i>
        <span><b>${esc(vn(x.person_id))}</b> · Büro ${esc(x.office || '?')}<br><span class="small">${(x.items || []).map(i => `${i.qty} × ${esc(i.name)}`).join(', ')} · ${eur(x.total_cents)} €</span></span><span class="small">${x.status === 'neu' ? 'neu' : 'unterwegs'}</span>
        <span class="acts">${x.status === 'neu' ? `<button class="btn sm" data-a="a-del" data-id="${x.id}" data-s="unterwegs">Unterwegs</button>` : ''}<button class="btn sm" data-a="a-del" data-id="${x.id}" data-s="geliefert">Geliefert</button><button class="btn sm" data-a="a-del" data-id="${x.id}" data-s="storniert">Storno</button></span></div>`).join('') : ''; })()}
    ${(() => { const von = d.set.advent_von, bis = d.set.advent_bis, t0 = iso(t); if (!von || t0 < von || t0 > bis) return '';
      const w = d.advent.filter(x => x.day === t0), vn = id => (d.persons.find(p => p.id === id) || {}).vorname || '–';
      return `<hr><h2 id="sec-advent">Adventskalender ${ii('advent')}</h2>${ln('Heute', w.length ? w.map(x => esc(vn(x.person_id)) + ' gewinnt ' + esc(pname(x.product_id))).join('<br>') : 'noch kein Gewinn')}${ln('Gewinne bisher', String(d.advent.length))}${(() => { const ra = d.set.advent_runde_ab, nr = d.advent.filter(x => ra && x.day >= ra).length; return ra ? ln('Neue Runde seit ' + dshort(ra), nr + ' Gewinn' + (nr === 1 ? '' : 'e')) : ''; })()}<div class="row"><button class="btn sm" data-a="a-runde">Neue Runde starten</button></div>${d.advent.slice().reverse().map(x => `<div class="it"><i class="lamp ${x.abgeholt_at ? 'g' : 'y'}"></i><span>${dshort(x.day)} ${esc(vn(x.person_id))} · ${esc(pname(x.product_id))}</span><span></span><span>${x.abgeholt_at ? '<span class="small">abgeholt</span>' : `<button class="btn sm grn" data-a="a-pickup" data-d="${x.day}" data-p="${x.person_id || ''}">Abgeholt</button>`}</span></div>`).join('')}`; })()}
    ${d.alerts.length ? '<hr><h2 class="neg" id="sec-alerts">Hinweise</h2>' + d.alerts.map(a => `<div class="it"><i class="lamp r"></i><span>${esc(a.text)} <span class="mut">(${new Date(a.at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })})</span></span><span></span><span><button class="btn sm" data-a="a-seen" data-id="${a.id}">OK</button></span></div>`).join('') : ''}
    ${(() => { const a = d.set.kiosk_code_at ? daysSince(d.set.kiosk_code_at) : 0;
      return a >= 30 ? `<hr><h2>QR-Code erneuern</h2><p class="small">Der QR-Code am Kiosk ist ${a} Tage alt. Unter Leute einen neuen erzeugen und den Aushang neu drucken.</p><div class="row"><button class="btn sm" data-a="a-tab" data-t="leute">Zu Leute</button></div>` : ''; })()}
    <hr><h2>Nachbestellen (${red.length}) ${ii('ampel')}</h2>${list(red, p => p.reachTxt) || '<p class="mut">Nichts.</p>'}
    ${(() => { const next3 = d.mhd.filter(m => left(m) >= 0).slice(0, 3);
      return next3.length ? `<hr><h2>Läuft als Nächstes ab ${ii('next3')}</h2>` + next3.map(m => `<div class="it"><i class="lamp ${left(m) < 14 ? 'r' : left(m) <= 30 ? 'y' : 'g'}"></i><span>${esc(pname(m.product_id))}${m.lager ? ' <span class="mut">(Lager)</span>' : ''}</span><span>${m.qty ? m.qty + ' St' : ''}</span><span>${pd(m.mhd).toLocaleDateString('de-DE')}</span></div>`).join('') : ''; })()}
    ${yel.length ? `<hr><h2>Wird knapp (${yel.length})</h2>${list(yel, p => p.reachTxt)}` : ''}
    ${urgent.length ? `<hr><h2 class="neg" id="sec-mhd">Läuft in 14 Tagen ab (${urgent.length}) ${ii('mhd')}</h2>` + urgent.map(m => mrow(m, 'r')).join('') : ''}
    ${soon.length ? `<hr><h2>Läuft in 30 Tagen ab (${soon.length}) ${ii('mhd')}</h2><p class="small mut">Zeit für einen Abverkaufspreis, falls noch viel da ist.</p>` + soon.map(m => mrow(m, 'y')).join('') : ''}
    ${cheap.length ? `<hr><h2>Unter Einkaufspreis (${cheap.length})</h2>` + cheap.map(p => `<div class="it"><i class="lamp y"></i><span>${esc(p.name)}</span><span>VK ${eur(p.price_cents)}</span><span>EK ${eur(p.cost_cents)}</span></div>`).join('') : ''}
    <hr>${ln('Im grünen Bereich', act.filter(p => p.lamp === 'g').length + ' Artikel')}
    ${act.length ? '' : '<p class="small mut">Noch kein Produkt ist aktiv. Trage unter Regal Preise ein und schalte Produkte frei.</p>'}
    </div>
    <div class="paper"><div class="row"><button class="btn pri" data-a="a-go" data-t="regal">Zählen</button><button class="btn" data-a="a-go" data-t="einkauf">Einkauf</button><button class="btn" data-a="a-go" data-t="leute">Einzahlung</button></div></div>
    <div class="paper"><h2>An Claude ${ii('claude')}</h2><p class="small mut">Verbesserung, Fehler oder Auftrag eintippen oder über das Mikrofon der Tastatur diktieren. Claude liest das beim nächsten Durchlauf.</p>
      ${d.requests.map(q => `<div class="it"><i class="lamp ${q.status === 'erledigt' ? 'g' : q.status === 'rueckfrage' ? 'r' : 'y'}"></i><span>${esc(q.text)}${q.answer ? `<br><span class="mut">Claude: ${esc(q.answer)}</span>` : ''}</span><span></span><span class="mut">${dshort(q.at.slice(0, 10))}</span></div>`).join('')}
      <div class="row"><button class="btn pri" data-a="a-req">Nachricht an Claude</button></div></div>
    <div class="paper" id="sec-backup"><h2>Sicherung ${ii('backup')}</h2>${(() => { const b = d.set.backup_at, age = b ? daysSince(b) : null;
      return `<p class="small ${age === null || age > 14 ? 'neg' : 'mut'}">${age === null ? 'Du hast noch keine Sicherung heruntergeladen.' : `Letzte heruntergeladene Sicherung: ${dshort(b)} (${age === 0 ? 'heute' : age === 1 ? 'gestern' : 'vor ' + age + ' Tagen'}).`}${age === null || age > 14 ? ' Bitte jetzt sichern.' : ''}</p>`; })()}
      <p class="small mut">Speichert alle Kiosk-Daten als Datei auf dein Gerät, ohne PINs und ohne Kiosk-Code. Die Datei enthält Vornamen und Schuldenstände, also nicht weitergeben.</p>
      <div class="row"><button class="btn" data-a="a-backup">Sicherung herunterladen</button></div></div>`;
}

function vRegal() {
  const d = A.d, prop = A.job && A.job.result ? Object.fromEntries(A.job.result.map(x => [x.id, x.qty])) : {};
  const rows = d.products.filter(p => A.counting ? p.active : true).map(p => A.counting
    ? `<div class="it"><i class="lamp ${p.lamp}"></i><span>${esc(p.name)}</span><span class="mut">soll ${p.stock}${p.id in prop ? ' · Foto ' + prop[p.id] : ''}</span><span><input class="cnt" type="number" inputmode="numeric" min="0" data-cnt="${p.id}" value="${p.id in prop ? prop[p.id] : p.stock}" aria-label="Gezählt ${esc(p.name)}"></span></div>`
    : `<button class="it" data-a="a-prod" data-id="${p.id}"><i class="lamp ${p.active ? p.lamp : 'o'}"></i><span>${esc(p.name)}${p.active ? '' : ' <span class="mut">(aus)</span>'}${p.sale_cents != null ? ' <b class="neg">%</b>' : ''}</span><span>${p.stock} St · ${p.reachTxt}</span><span>${eur(p.price_cents)}</span></button>`).join('');
  const lager = A.counting || !d.lager.length ? '' : `<div class="paper"><h2>Lager ${ii('lager')}</h2><p class="small mut">Bezahlt, aber noch nicht im Regal. Die Kollegen sehen diese Ware erst nach „Ins Regal“.</p>
    ${d.lager.map(i => `<div class="it"><i class="lamp o"></i><span>${esc(pname(i.product_id))} · ${i.qty} St${i.mhd ? `<br><span class="small mut">MHD ${pd(i.mhd).toLocaleDateString('de-DE')}</span>` : ''}</span><span></span><span><button class="btn sm pri" data-a="a-shelve" data-id="${i.id}" data-q="${i.qty}" data-p="${i.product_id}">Ins Regal</button></span></div>`).join('')}</div>`;
  return lager + `<div class="paper"><h2>${A.counting ? 'Bestand zählen ' + ii('zaehlen') : 'Regal ' + ii('fotos')}</h2>
    <p class="small mut">${A.counting ? 'Trage ein, was wirklich im Regal steht. Die Differenz zum Soll zählt als Barverkauf oder Schwund.' + (A.job ? ' Die Felder sind mit dem Vorschlag aus dem Foto gefüllt' + (A.job.note ? ': ' + esc(A.job.note) : '.') : '') : 'Antippen zum Bearbeiten. Reichweite = Bestand ÷ Wochenverkauf der letzten 4 Wochen.'}</p>
    ${rows}
    <div class="row">${A.counting ? '<button class="btn" data-a="a-cnt-x">Abbrechen</button><button class="btn" data-a="a-scan">Scannen</button><button class="btn pri" data-a="a-cnt-ok">Zählung speichern</button>'
      : '<button class="btn pri" data-a="a-cnt">Zählen</button><button class="btn" data-a="a-cnt1">Einzeln zählen</button><button class="btn" data-a="a-foto">Fotos</button><button class="btn" data-a="a-scan">Scannen</button><button class="btn" data-a="a-prod" data-id="">Neues Produkt</button><button class="btn" data-a="a-print">Preisliste drucken</button>'}</div>
    ${A.counting ? '' : '<input type="file" id="foto" accept="image/*" multiple hidden>' + d.jobs.map(j => `<div class="it"><i class="lamp ${j.status === 'vorschlag' ? 'g' : 'y'}"></i><span>Foto vom ${dshort(j.at.slice(0, 10))}: ${j.status === 'vorschlag' ? 'Vorschlag liegt vor' : 'wartet auf Auswertung'}</span><span></span><span>${j.status === 'vorschlag' ? `<button class="btn sm" data-a="a-job" data-id="${j.id}">Prüfen</button>` : `<button class="btn sm" data-a="a-jobdel" data-id="${j.id}">Löschen</button>`}</span></div>`).join('')}</div>
    ${A.counting ? '' : `<div class="paper sheet printonly">${head('Preisliste · Stand ' + new Date().toLocaleDateString('de-DE'))}${(() => { const g = {}; d.products.filter(p => p.active).forEach(p => { (g[p.category] = g[p.category] || []).push(p); });
      return Object.keys(g).map(c => `<h2>${esc(c)}</h2>` + g[c].map(p => ln(esc(p.name), (p.sale_cents != null ? `<s>${eur(p.price_cents)}</s> ` : '') + eur(p.sale_cents ?? p.price_cents) + ' €')).join('')).join(''); })()}<hr><p class="small">Anschreiben per QR-Code oder bar in die Kasse.</p></div>
    ${vLadenhueter()}
    <div class="paper"><h2>Ampel ${ii('ampel')}</h2>${ln('Rot unter', String(d.rot).replace('.', ',') + ' Wochen')}${ln('Gelb unter', String(d.gelb).replace('.', ',') + ' Wochen')}
      <div class="row"><button class="btn" data-a="a-amp">Schwellen ändern</button></div></div>`}`;
}

const prodOpts = () => A.d.products.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
const cartRow = (it = {}) => `<div class="cart"><select aria-label="Produkt"><option value="">Produkt …</option>${A.d.products.map(p => `<option value="${p.id}"${p.id === it.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
  <input type="number" inputmode="numeric" min="1" placeholder="Stk" aria-label="Stück" value="${it.qty || ''}"><input inputmode="decimal" placeholder="€ ges." aria-label="Preis gesamt in Euro" value="${it.cents != null ? eur(it.cents) : ''}">
  <input type="date" aria-label="Mindesthaltbarkeit" value="${esc(it.mhd || '')}"><p class="small ek" aria-live="polite"></p></div>`;

function vEinkauf() {
  const d = A.d, t = new Date(), dr = A.draft && A.draft.result ? A.draft.result : null;
  return `${vEinkaufsliste()}<div class="paper"><h2>Einkauf per Foto oder Ansage ${ii('einkauf')}</h2>
    <p class="small mut">Kassenbon fotografieren, Screenshot einer Bestellung hochladen oder einfach ansagen, was du wo gekauft hast. Claude macht daraus einen Vorschlag, den du hier nur noch prüfst.</p>
    <input type="file" id="bonfoto" accept="image/*" multiple hidden>
    <div class="row"><button class="btn pri" data-a="a-bon">Bon oder Screenshot</button><button class="btn pri" data-a="a-say">Einkauf ansagen</button></div>
    ${d.drafts.map(j => `<div class="it"><i class="lamp ${j.status === 'vorschlag' ? 'g' : 'y'}"></i><span>${dshort(j.at.slice(0, 10))} ${j.paths.length ? j.paths.length + ' Foto' + (j.paths.length === 1 ? '' : 's') : 'Ansage'}: ${j.status === 'vorschlag' ? 'Vorschlag liegt vor' : 'wartet auf Auswertung'}</span><span></span><span>${j.status === 'vorschlag' ? `<button class="btn sm" data-a="a-draft" data-id="${j.id}">Prüfen</button>` : `<button class="btn sm" data-a="a-draftdel" data-id="${j.id}">Löschen</button>`}</span></div>`).join('')}</div>
    <div class="paper"><h2>${dr ? 'Vorschlag prüfen' : 'Einkauf von Hand'}</h2>
    ${dr ? `<p class="small">Bitte Produkte, Stückzahlen und Preise prüfen und das Haltbarkeitsdatum ergänzen.${A.draft.note ? ' Hinweis von Claude: ' + esc(A.draft.note) : ''}</p>` : ''}
    <label for="eday">Datum</label><input id="eday" type="date" value="${esc(dr && dr.day ? dr.day : iso(t))}">
    <label for="estore">Laden</label><input id="estore" placeholder="z. B. Rewe" autocomplete="off" value="${esc(dr && dr.store ? dr.store : '')}">
    <p class="small mut">Je Zeile: Produkt, Stückzahl, Gesamtpreis, darunter das Haltbarkeitsdatum (optional).</p>
    <div id="cart">${A.eklTake ? A.eklTake.map(cartRow).join('') : dr && dr.items && dr.items.length ? dr.items.map(cartRow).join('') : cartRow() + cartRow()}</div>
    <label class="chk"><input type="checkbox" id="elager"${dr && dr.lager ? ' checked' : ''}> Noch nicht im Regal, erst ins Lager ${ii('lager')}</label>
    <div class="row"><button class="btn" data-a="a-cart">Zeile dazu</button><button class="btn pri" data-a="a-buy">Einkauf speichern</button></div></div>
    <div class="paper"><h2>Haltbarkeit ${ii('mhd')}</h2>${d.mhd.length ? d.mhd.map(m => { const days = mhdLeft(m); return `<div class="it"><i class="lamp ${days < 14 ? 'r' : days <= 30 ? 'y' : 'g'}"></i><span>${esc(pname(m.product_id))}${m.qty ? ' · ' + m.qty + ' St' : ''}${m.lager ? ' <span class="mut">(Lager)</span>' : ''}</span><span>${dshort(m.mhd)} (${days < 0 ? 'abgelaufen' : days + ' T'})</span>
      <span><button class="btn sm more" data-a="a-mhd" data-id="${m.id}" data-p="${m.product_id}" data-q="${m.qty}" data-l="${m.lager ? 1 : ''}">…</button></span></div>`; }).join('') : '<p class="mut">Keine offenen Haltbarkeitsdaten.</p>'}</div>
    ${vVerlauf()}`;
}

function vVerlauf() {
  const d = A.d, ps = d.purchases, full = x => pd(x).toLocaleDateString('de-DE');
  const months = [0, 1, 2].map(i => { const t = new Date(); t.setDate(1); t.setMonth(t.getMonth() - i); return iso(t).slice(0, 7); });
  const m = months.includes(A.vmon) ? A.vmon : months[0], rows = {};
  const add = (pid, k, n) => { (rows[pid] = rows[pid] || { rein: 0, raus: 0, weg: 0 })[k] += n; };
  ps.filter(pu => pu.day.slice(0, 7) === m).forEach(pu => pu.purchase_items.forEach(i => add(i.product_id, 'rein', i.qty)));
  d.sales.filter(x => iso(new Date(x.at)).slice(0, 7) === m).forEach(x => add(x.product_id, x.kind === 'verlust' ? 'weg' : 'raus', x.qty));
  const ids = Object.keys(rows).sort((a, b) => pname(a).localeCompare(pname(b))), tot = k => ids.reduce((a, id) => a + rows[id][k], 0);
  const shown = A.vall ? ps : ps.slice(0, 8);
  return `<div class="paper"><h2>Verlauf ${ii('verlauf')}</h2>
    <h3>Einkäufe</h3>${shown.length ? shown.map(pu => `<div class="it"><i></i><span><b>${full(pu.day)} · ${esc(pu.store || 'ohne Laden')}</b><br><span class="small">${pu.purchase_items.map(i => `${i.qty} × ${esc(pname(i.product_id))}${i.lager ? ' <span class="mut">(Lager)</span>' : ''}`).join(', ')}</span></span><span></span><span>${eur(pu.purchase_items.reduce((a, i) => a + i.cents, 0))} €</span></div>`).join('') : '<p class="mut">Noch keine Einkäufe in der App gebucht.</p>'}
    ${ps.length > 8 ? `<div class="row"><button class="btn sm" data-a="a-vall">${A.vall ? 'Weniger zeigen' : 'Alle ' + ps.length + ' zeigen'}</button></div>` : ''}
    <h3>Rein und raus je Monat</h3>
    <div class="seg">${months.map(x => `<button data-a="a-vmon" data-m="${x}" class="${x === m ? 'on' : ''}">${monat(x, { month: 'long' })}</button>`).join('')}</div>
    ${ids.length ? `<div class="tscroll"><table><tr><th>Produkt</th><th>rein</th><th>raus</th><th>weg</th></tr>${ids.map(id => `<tr><td>${esc(pname(id))}</td><td>${rows[id].rein || ''}</td><td>${rows[id].raus || ''}</td><td>${rows[id].weg || ''}</td></tr>`).join('')}
      <tr><th>Summe</th><th>${tot('rein')}</th><th>${tot('raus')}</th><th>${tot('weg')}</th></tr></table></div>` : '<p class="mut">In diesem Monat nichts gekauft oder verkauft.</p>'}</div>`;
}

function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), dn = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dn);
  const y = t.getUTCFullYear();
  return [y, Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7)];
}
function buckets(span) {
  const m = new Map(), MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  A.d.journal.forEach(j => {
    const dt = pd(j.day); let key, label;
    if (span === 'week') { const [y, w] = isoWeek(dt); key = `${y}-${pad(w)}`; label = 'KW' + w; }
    else if (span === 'month') { key = j.day.slice(0, 7); label = MON[dt.getMonth()]; }
    else { key = j.day.slice(0, 4); label = key; }
    const b = m.get(key) || { key, label, i: 0, o: 0 };
    b.i += j.in_cents; b.o += j.out_cents; m.set(key, b);
  });
  return [...m.values()].sort((a, b) => a.key < b.key ? -1 : 1).slice(-12);
}
function chart(bs) {
  if (!bs.length) return '<p class="mut">Noch keine Buchungen.</p>';
  const W = 300, base = 96, top = 12, max = Math.max(...bs.map(b => Math.max(b.i, b.o)), 1), bw = W / bs.length, w = Math.min(11, bw * .36);
  const hh = v => (base - top) * v / max;
  return `<svg class="chart" viewBox="0 0 ${W} 112" role="img" aria-label="Einnahmen und Ausgaben"><text x="0" y="8">max ${eur(max)} €</text>
    <line x1="0" x2="${W}" y1="${base}" y2="${base}"/>${bs.map((b, n) => { const x = n * bw + bw / 2; return `<rect class="in" x="${(x - w - .5).toFixed(1)}" y="${(base - hh(b.i)).toFixed(1)}" width="${w.toFixed(1)}" height="${hh(b.i).toFixed(1)}"/>` +
      `<rect class="out" x="${(x + .5).toFixed(1)}" y="${(base - hh(b.o)).toFixed(1)}" width="${w.toFixed(1)}" height="${hh(b.o).toFixed(1)}"/><text x="${x.toFixed(1)}" y="108" text-anchor="middle">${esc(b.label)}</text>`; }).join('')}</svg>`;
}

function vKasse() {
  const d = A.d, bs = buckets(A.span);
  const sales = d.products.map(p => ({ n: p.name, u: d.sales.filter(s => s.product_id === p.id && s.kind !== 'verlust' && new Date(s.at) >= Date.now() - 28 * 864e5).reduce((a, s) => a + s.qty, 0) })).filter(x => x.u > 0).sort((a, b) => b.u - a.u);
  return `<div class="paper"><h2>Einnahmen und Ausgaben ${ii('kassensturz')}</h2>
    <div class="seg">${[['week', 'Woche'], ['month', 'Monat'], ['year', 'Jahr']].map(([k, l]) => `<button data-a="a-span" data-s="${k}" class="${A.span === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${chart(bs)}<p class="small mut">Schwarz: Einnahmen · Rot: Ausgaben</p>
    <table><tr><th>Zeitraum</th><th>Ein</th><th>Aus</th><th>Saldo</th></tr>${bs.slice().reverse().map(b => `<tr><td>${esc(A.span === 'year' ? b.label : b.label + ' ' + b.key.slice(2, 4))}</td><td>${eur(b.i)}</td><td>${eur(b.o)}</td><td class="${b.i - b.o < 0 ? 'neg' : ''}">${eur(b.i - b.o)}</td></tr>`).join('')}</table>
    <div class="row"><button class="btn pri" data-a="a-cash">Kassensturz</button><button class="btn" data-a="a-jour">Buchung von Hand</button></div></div>
    ${vAbschluss()}
    ${(() => { const ps = d.products.filter(p => p.active).slice().sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
      const wert = ps.reduce((a, p) => a + (p.cost_cents || 0) * Math.max(p.stock, 0), 0), offen = ps.filter(p => p.cost_cents == null).length;
      const vk = p => p.sale_cents ?? p.price_cents;
      return `<div class="paper"><h2>Ein- und Verkaufspreise ${ii('preise')}</h2><div class="tscroll"><table><tr><th>Produkt</th><th>EK</th><th>VK</th><th>Spanne</th><th>%</th></tr>${ps.map(p => {
        const sp = p.cost_cents == null ? null : vk(p) - p.cost_cents;
        return `<tr><td>${esc(p.name)}${p.sale_cents != null ? ' <span class="neg">(Abv.)</span>' : ''}</td><td>${p.cost_cents == null ? '–' : eur(p.cost_cents)}</td><td>${eur(vk(p))}</td><td class="${sp != null && sp < 0 ? 'neg' : ''}">${sp == null ? '–' : eur(sp)}</td><td>${sp == null || !vk(p) ? '–' : Math.round(100 * sp / vk(p))}</td></tr>`; }).join('')}</table></div>
        ${ln('Warenwert im Regal (Einkauf)', eur(wert) + ' €')}${d.lager.length ? ln('Warenwert im Lager (Einkauf)', eur(d.lager.reduce((a, i) => a + i.cents, 0)) + ' €') : ''}${offen ? `<p class="small mut">Bei ${offen} Produkt${offen === 1 ? '' : 'en'} fehlt der Einkaufspreis; tippe es unter Regal an, um ihn einzutragen.</p>` : ''}</div>`; })()}
    <div class="paper"><h2>Verkauf letzte 4 Wochen</h2>${sales.length ? sales.map(x => ln(esc(x.n), x.u + ' St')).join('') : '<p class="mut">Noch keine Verkaufsdaten. Sie entstehen durch QR-Buchungen und Zählungen.</p>'}</div>
    <div class="paper"><h2>Letzte Buchungen ${ii('storno')}</h2>${d.journal.slice(0, 25).map(j => `<div class="it"><i></i><span>${dshort(j.day)} ${esc(j.text)}</span><span>${(j.kind || j.source) === 'hand' || ((j.kind === 'bar' || j.kind === 'einkauf') && j.ref) ? `<button class="btn sm" data-a="a-storno" data-id="${j.id}">Storno</button>` : ''}</span><span class="${j.out_cents ? 'neg' : ''}">${j.out_cents ? '−' + eur(j.out_cents) : eur(j.in_cents)}</span></div>`).join('')}</div>`;
}

function vLeute() {
  const d = A.d, d30 = iso(new Date(Date.now() - 30 * 864e5));
  const ps = d.persons.map(p => {
    const l = d.ledger.filter(x => x.person_id === p.id);
    return { ...p, saldo: l.reduce((a, x) => a + x.amount_cents, 0), u30: l.filter(x => x.kind === 'kauf' && x.day >= d30).reduce((a, x) => a + x.amount_cents, 0), all: l.filter(x => x.kind === 'kauf').reduce((a, x) => a + x.amount_cents, 0) };
  });
  const url = location.origin + location.pathname + '?k=' + (d.set.kiosk_code || '');
  let qr = '';
  try { const q = qrcode(0, 'M'); q.addData(url); q.make(); qr = `<img src="${q.createDataURL(12, 4)}" alt="QR-Code für den Kiosk">`; } catch { qr = ''; }
  return `<div class="paper"><h2>Schuldscheine ${ii('schuldscheine')}</h2>${ps.length ? ps.slice().sort((a, b) => b.saldo - a.saldo).map(p =>
    `<div class="it pers"><i class="lamp ${p.locked_until && new Date(p.locked_until) > new Date() ? 'r' : p.consent_at ? 'g' : 'o'}"></i><span>${esc(p.vorname)}</span><span class="${p.saldo > 0 ? 'neg' : p.saldo < 0 ? 'pos' : 'mut'}">${p.saldo > 0 ? '−' : ''}${eur(Math.abs(p.saldo))}</span>
     <span class="acts"><button class="btn sm" data-a="a-pay" data-id="${p.id}">Einzahlung</button>${p.saldo < 0 ? ` <button class="btn sm" data-a="a-payout" data-id="${p.id}">Auszahlung</button>` : ''} <button class="btn sm" data-a="a-more" data-id="${p.id}">…</button></span></div>`).join('') : '<p class="mut">Noch niemand eingetragen.</p>'}
    <p class="small mut">Grün: hat zugestimmt · leer: noch nicht angemeldet · rot: gerade gesperrt</p>
    <div class="row"><button class="btn pri" data-a="a-person">Person eintragen</button><button class="btn" data-a="a-persons">Mehrere als Liste</button></div></div>
    <div class="paper"><h2>Benachrichtigung ${ii('ntfy')}</h2>
      ${d.set.ntfy_topic ? `<p class="small">Kanal: <b class="brk">${esc(d.set.ntfy_topic)}</b></p><p class="small mut">In der App „ntfy“ (App Store bzw. Google Play) auf „+“ tippen, diesen Kanal eintragen, Server ntfy.sh lassen. Dann kommt bei jeder Lieferung eine Nachricht, nur mit Büro und Anzahl der Posten.</p>
        <div class="row"><button class="btn sm" data-a="a-copy" data-u="${esc(d.set.ntfy_topic)}">Kanal kopieren</button><button class="btn sm" data-a="a-ntfy">Neuen Kanal</button></div>`
        : '<p class="small mut">Noch keine Benachrichtigung eingerichtet. Ohne sie siehst du Lieferungen nur auf der Startseite.</p><div class="row"><button class="btn" data-a="a-ntfy">Einrichten</button></div>'}</div>
    ${vWochenbericht()}<div class="paper"><h2>Rangliste Umsatz ${ii('rangliste')}</h2><table><tr><th>Vorname</th><th>30 Tage</th><th>Gesamt</th></tr>${ps.slice().sort((a, b) => b.u30 - a.u30 || b.all - a.all).map(p => `<tr><td>${esc(p.vorname)}</td><td>${eur(p.u30)}</td><td>${eur(p.all)}</td></tr>`).join('')}</table></div>
    <div class="paper poster sheet"><h2 class="noprint">QR-Code für den Kiosk ${ii('qr')}</h2><p class="small mut noprint">Aushängen oder auf einen NFC-Chip schreiben. Nur wer diesen Code hat, sieht die Namensliste. Zum Speichern lange auf den Code drücken und „In Fotos sichern“ wählen.</p>
      <div class="printonly"><p class="ctr"><img class="hlogo" src="img/logo.png" alt="Francos Kiosk" width="160" height="165"></p><p class="ctr">Anschreiben mit dem Handy</p></div>
      <div class="qr">${qr}</div>
      <div class="printonly"><p>1. Code mit der Kamera scannen</p><p>2. Vornamen antippen, PIN eingeben</p><p>3. Produkt antippen und anschreiben</p><p>Bar bezahlen geht weiterhin. Mitmachen ist freiwillig.</p></div>
      <p class="small brk noprint">${esc(url)}</p><details class="small noprint"><summary>Als App auf den Startbildschirm</summary> <p><b>iPhone:</b> Den Kiosk-Link oben in Safari öffnen (oder den QR-Code mit der Kamera scannen), unten auf Teilen tippen (Quadrat mit Pfeil nach oben), „Zum Home-Bildschirm“ wählen und bestätigen. Beim ersten Öffnen des neuen Symbols einmal neu anmelden.</p> <p><b>Android:</b> Den Kiosk-Link in Chrome öffnen, oben rechts auf die drei Punkte tippen, „Zum Startbildschirm hinzufügen“ oder „App installieren“ wählen und bestätigen.</p> <p class="mut">Das Symbol öffnet den Kiosk wie eine App. Installiert wird nichts.</p></details><div class="row noprint"><button class="btn pri" data-a="a-print">Aushang drucken</button><button class="btn" data-a="a-newcode">Neuen QR-Code erzeugen</button><button class="btn" data-a="a-copy" data-u="${esc(url)}">Link kopieren</button><button class="btn" data-a="a-out">Abmelden</button></div></div>`;
}

/* Barcode: BarcodeDetector, wo vorhanden (Android/Chrome), sonst ZXing (iPhone). Kamera nur, solange das Fenster offen ist. */
let zxLoad = null, SCAN = null;
const zxing = () => zxLoad || (zxLoad = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/zxing.min.js?v=1'; s.onload = () => res(window.ZXing); s.onerror = () => { zxLoad = null; rej(new Error('ZXing')); }; document.head.appendChild(s); }));
function scanStop() {
  if (!SCAN) return;
  SCAN.aus = true; cancelAnimationFrame(SCAN.raf);
  try { SCAN.reader && SCAN.reader.reset(); } catch {}
  try { SCAN.stream && SCAN.stream.getTracks().forEach(t => t.stop()); } catch {}
  SCAN = null;
}
async function scanStart() {
  scanStop();
  modal.innerHTML = `<div class="paper scan"><h2>Barcode scannen ${ii('barcode')}</h2><div class="scanbox"><video id="scanv" playsinline muted autoplay></video><i aria-hidden="true"></i></div>
    <p class="small mut" id="scant" aria-live="polite">${A.counting ? 'Jeder Scan zählt 1 Stück dazu.' : 'Strichcode in den Rahmen halten.'}</p>
    <div class="row"><button type="button" class="btn" data-a="a-scan-hand">Code eintippen</button><button type="button" class="btn pri" data-a="a-scan-x">Fertig</button></div></div>`;
  modal.hidden = false;
  const v = $('#scanv'), info = t => { const e = $('#scant'); if (e) e.textContent = t; }, me = SCAN = { aus: false, last: '', at: 0 };
  const hit = code => { if (me.aus) return; const n = Date.now(); if (code === me.last && n - me.at < 2500) return; me.last = code; me.at = n; scanCode(code); };
  try {
    if ('BarcodeDetector' in window) {
      me.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (me.aus) return scanStop();
      v.srcObject = me.stream; await v.play();
      const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'] });
      const loop = async () => { if (me.aus) return; try { if (v.readyState >= 2) { const r = await det.detect(v); if (r[0]) hit(r[0].rawValue); } } catch {} me.raf = requestAnimationFrame(loop); };
      loop();
    } else {
      const Z = await zxing(); if (me.aus) return;
      me.reader = new Z.BrowserMultiFormatReader();
      await me.reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, v, r => { if (r) hit(r.getText()); });
    }
  } catch (e) {
    console.warn(e);
    info(location.protocol !== 'https:' && location.hostname !== 'localhost' ? 'Die Kamera geht nur über https.' : 'Die Kamera ließ sich nicht starten. Erlaube den Kamerazugriff oder tippe den Code ein.');
  }
}
const bump = id => { const f = document.querySelector(`[data-cnt="${id}"]`); if (f) f.value = String((Number(f.value) || 0) + 1); return f; };
async function scanCode(code) {
  code = String(code).replace(/\s/g, '');
  if (!code) return;
  if (navigator.vibrate) try { navigator.vibrate(30); } catch {}
  const p = A.d.products.find(x => x.barcode === code);
  if (p && A.counting) {
    const f = bump(p.id);
    if (f) { f.closest('.it').classList.add('blink'); setTimeout(() => f.closest('.it') && f.closest('.it').classList.remove('blink'), 600); }
    const e = $('#scant'); if (e) e.textContent = `${p.name}: ${f ? f.value : '?'} gezählt`;
    return;
  }
  scanStop();
  if (p) { modal.hidden = true; modal.innerHTML = ''; return aActs['a-prod']({ dataset: { id: p.id } }); }
  const opts = A.d.products.slice().sort((a, b) => (a.barcode ? 1 : 0) - (b.barcode ? 1 : 0) || a.name.localeCompare(b.name, 'de')).map(x => [x.id, x.name + (x.barcode ? ' (hat schon einen Code)' : '')]);
  const v = await ask('Neuer Barcode', [{ k: 'p', label: 'Welches Produkt ist das?', type: 'select', value: '', options: [['', 'Bitte wählen …'], ...opts] }], 'Zuordnen', `<p class="small mut">Code ${esc(code)}. Ab jetzt erkennt der Scanner dieses Produkt.</p>`);
  if (!v || !v.p) return A.counting ? scanStart() : null;
  const q = A.d.products.find(x => x.id === v.p);
  ok(await SB.from('products').update({ barcode: code }).eq('id', q.id)); q.barcode = code; toast(q.name + ' hat jetzt einen Barcode.');
  if (A.counting) { bump(q.id); scanStart(); }
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset && t.dataset.ekl) { const h = eklHaken(); if (t.checked) h[t.dataset.ekl] = 1; else delete h[t.dataset.ekl]; LS.set('ekl', JSON.stringify(h)); t.closest('.ekl-row').classList.toggle('done', t.checked); }
  if (t.dataset && 'amon' in t.dataset) { A.amon = t.value; aRender(); }
});
['input', 'change'].forEach(ev => document.addEventListener(ev, e => { const r = e.target.closest && e.target.closest('#cart .cart'); if (r) preisHinweis(r); }));

const reload = async () => { await aLoad(); aRender(); };
const aActs = {
  'a-tab': el => { A.tab = el.dataset.t; A.counting = false; A.job = null; A.draft = null; A.eklTake = null; aRender(); window.scrollTo(0, 0); if (veraltet) frisch(reload); },
  'a-jump': el => { const t = document.getElementById(el.dataset.id); if (t) t.scrollIntoView({ behavior: FX_RUHIG ? 'auto' : 'smooth', block: 'start' }); },
  'a-ekl-share': async () => {
    const h = eklHaken(), all = eklItems(), xs = all.filter(x => !h[x.p.id]);
    const txt = 'Einkaufsliste Kiosk\n' + (xs.length ? xs : all).map(x => `☐ ${x.q} × ${x.p.name}`).join('\n');
    try { if (navigator.share) { await navigator.share({ text: txt }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(txt); toast('Liste kopiert.'); } catch { toast('Kopieren ging nicht.'); }
  },
  'a-ekl-take': () => {
    const h = eklHaken(), xs = eklItems().filter(x => h[x.p.id]);
    if (!xs.length) return toast('Erst im Laden abhaken, dann übernehmen.');
    A.draft = null; A.eklTake = xs.map(x => ({ id: x.p.id, qty: x.q })); aRender();
    const c = $('#cart'); if (c) c.scrollIntoView({ block: 'center' });
    toast(xs.length + ' Zeilen übernommen. Bitte die Preise ergänzen.');
  },
  'a-ekl-reset': () => { LS.del('ekl'); aRender(); },
  'a-preis': async el => {
    const p = A.d.products.find(x => x.id === el.dataset.id), c = Number(el.dataset.c);
    if (!(await ask(`Preis für ${p.name}`, [], 'Übernehmen', `<p>Verkaufspreis von ${eur(p.price_cents)} € auf <b>${eur(c)} €</b> ändern?</p>`))) return;
    ok(await SB.from('products').update({ price_cents: c }).eq('id', p.id)); p.price_cents = c;
    document.querySelectorAll('#cart .cart').forEach(preisHinweis); toast('Preis geändert.');
  },
  'a-abverkauf': async el => {
    const p = A.d.products.find(x => x.id === el.dataset.id), c = Number(el.dataset.c);
    if (!(await ask(`Abverkauf: ${p.name}`, [], 'Abverkauf starten', `<p>${p.stock} Stück für <b>${eur(c)} €</b> statt ${eur(p.price_cents)} € anbieten? Die Kollegen sehen den Preis sofort.</p>`))) return;
    ok(await SB.from('products').update({ sale_cents: c }).eq('id', p.id)); toast('Abverkauf gestartet.'); await reload();
  },
  'a-csv': el => {
    const m = el.dataset.m, x = abschlussDaten(m), q = v => `"${String(v).replace(/"/g, '""')}"`, e = c => (c / 100).toFixed(2).replace('.', ',');
    const rows = [['Datum', 'Text', 'Einnahme', 'Ausgabe'], ...x.j.map(r => [r.day, r.text, e(r.in_cents), e(r.out_cents)]), [], ['Summe', '', e(x.ein), e(x.aus)], ['Ergebnis', '', e(x.ein - x.aus), ''],
      [], ['Angeschrieben', '', e(x.app), ''], ['Bar in der App', '', e(x.bar), ''], ['Bar laut Zählung', '', e(x.zaehl), ''], ['Schwund', '', '', e(x.weg)], ['Verkauft (Stück)', '', String(x.stueck), ''], ['Warenwert heute', '', e(x.ware), '']];
    const blob = new Blob(['﻿' + rows.map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `kiosk-abschluss-${m}.csv`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  'a-abschluss-druck': () => { document.body.classList.add('druck-abschluss'); window.print(); setTimeout(() => document.body.classList.remove('druck-abschluss'), 500); },
  'a-wb': async el => { ok(await SB.from('settings').upsert({ key: 'wochenbericht', value: el.dataset.v })); toast(el.dataset.v === '1' ? 'Wochenbericht ist an.' : 'Wochenbericht ist aus.'); await reload(); },
  'a-wb-test': async () => { const t = ok(await SB.rpc('a_wochenbericht')); toast(t ? 'Gesendet. Schau in die ntfy-App.' : 'Kein Kanal eingerichtet.'); },
  'a-scan': () => scanStart(),
  'a-scan-x': () => { scanStop(); modal.hidden = true; modal.innerHTML = ''; },
  'a-scan-hand': async () => { scanStop(); const v = await ask('Code eintippen', [{ k: 'c', label: 'Ziffern unter dem Strichcode', mode: 'numeric' }], 'Weiter'); if (v && v.c.trim()) await scanCode(v.c); else if (A.counting) scanStart(); },
  'a-req': async () => {
    const v = await ask('Nachricht an Claude', [{ k: 't', label: 'Was soll besser werden oder erledigt werden?', type: 'area' }], 'Abschicken');
    if (!v || !v.t.trim()) return;
    ok(await SB.from('requests').insert({ text: v.t.trim().slice(0, 2000) })); toast('Gespeichert. Claude liest es beim nächsten Durchlauf.'); await reload();
  },
  'a-foto': () => { $('#foto').click(); },
  'a-job': el => { A.job = A.d.jobs.find(j => j.id === el.dataset.id); A.counting = true; aRender(); },
  'a-jobdel': async el => {
    const j = A.d.jobs.find(x => x.id === el.dataset.id);
    if (!(await ask('Foto-Auftrag löschen?', [], 'Endgültig löschen', `<p>Der Auftrag vom ${dshort(j.at.slice(0, 10))} und seine Fotos werden gelöscht. Das lässt sich nicht rückgängig machen.</p>`))) return;
    await SB.storage.from('fotos').remove(j.paths); ok(await SB.from('photo_jobs').delete().eq('id', j.id)); await reload();
  },
  'a-persons': async () => {
    const v = await ask('Mehrere Personen eintragen', [{ k: 't', label: 'Vornamen, getrennt durch Komma, „und“ oder neue Zeile. Diktieren geht über das Mikrofon der Tastatur.', type: 'area' }], 'Anlegen');
    if (!v) return;
    const names = [...new Set(v.t.split(/[,;.\n]+|\s+und\s+|\s+/i).map(x => x.trim()).filter(x => x.length > 1).map(x => x[0].toUpperCase() + x.slice(1)))];
    if (!names.length) return;
    const made = await rpc('a_persons', { p_names: names });
    await reload();
    if (!made.length) return toast('Niemand angelegt: Alle Namen gibt es schon.');
    modal.innerHTML = `<div class="paper"><h2>${made.length} angelegt</h2><p class="small">Die Start-PINs stehen nur jetzt hier. Notiere sie und gib sie persönlich weiter. Jeder kann seine PIN danach selbst ändern.</p>${made.map(m => ln(esc(m.vorname), esc(m.pin), 'big')).join('')}<div class="row"><button class="btn pri" data-a="m-close">Notiert, schließen</button></div></div>`;
    modal.hidden = false;
  },
  'a-go': el => { A.tab = el.dataset.t; A.counting = el.dataset.t === 'regal'; aRender(); window.scrollTo(0, 0); if (veraltet) frisch(reload); },
  'a-span': el => { A.span = el.dataset.s; aRender(); },
  'a-vmon': el => { A.vmon = el.dataset.m; aRender(); },
  'a-vall': () => { A.vall = !A.vall; aRender(); },
  'a-out': async () => { await SB.auth.signOut(); location.hash = '#verwaltung'; location.reload(); },
  'a-signup': async () => {
    const email = $('#em').value.trim(), password = $('#pw').value;
    if (!email || password.length < 10) return toast('E-Mail eintragen und ein Passwort mit mindestens 10 Zeichen wählen.');
    const { data, error } = await SB.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname + '#verwaltung' } });
    if (error) return toast('Konto konnte nicht angelegt werden: ' + error.message);
    if (data.session) return aBoot(data.session);
    toast('Konto angelegt. Öffne den Link in der Bestätigungs-Mail und melde dich dann hier an.');
  },
  'a-del': async el => {
    const st = el.dataset.s;
    if (st === 'storniert' && !(await ask('Lieferung stornieren?', [], 'Stornieren', '<p>Die Lieferung wird vollständig zurückgenommen: Der Kauf verschwindet vom Schuldschein, aus dem Verkauf und aus der Rangliste, die Ware wird wieder in den Bestand gebucht.</p>'))) return;
    const r = await buche(rpc('a_delivery', { p_id: el.dataset.id, p_status: st }));
    toast(r === 'ok' ? ({ unterwegs: 'Status: unterwegs.', geliefert: 'Als geliefert markiert.', storniert: 'Storniert, Kauf und Bestand zurückgenommen.' })[st] : 'Nicht möglich.');
    await reload();
  },
  'a-express': async el => {
    ok(await SB.from('settings').upsert({ key: 'liefer_aktiv', value: el.dataset.v }));
    toast(el.dataset.v === '1' ? 'Kiosk-Express liefert wieder.' : 'Kiosk-Express hat frei. Kollegen sehen einen Hinweis statt des Lieferknopfs.');
    await reload();
  },
  'a-ntfy': async () => {
    const sure = await ask('Benachrichtigung einrichten', [], 'Neuen Kanal erzeugen', '<p>Die App erzeugt einen geheimen Kanalnamen. Den abonnierst du in der App „ntfy“. Ein vorhandener Kanal wird ersetzt.</p>');
    if (!sure) return;
    const topic = 'kiosk-' + [...crypto.getRandomValues(new Uint8Array(12))].map(x => x.toString(16).padStart(2, '0')).join('');
    ok(await SB.from('settings').upsert({ key: 'ntfy_topic', value: topic })); await reload();
  },
  'a-seen': async el => { ok(await SB.from('alerts').update({ seen: true }).eq('id', el.dataset.id)); await reload(); },
  'a-cnt': () => { A.counting = true; aRender(); },
  'a-cnt1': async () => {
    const ps = A.d.products.filter(p => p.active);
    const v = await ask('Einzeln zählen', [{ k: 'p', label: 'Produkt', type: 'select', options: [['', 'Bitte wählen …'], ...ps.map(p => [p.id, `${p.name} (soll ${p.stock})`])] },
      { k: 'n', label: 'Wie viele stehen im Regal?', mode: 'numeric' }], 'Zählung speichern',
      '<p class="small mut">Für zwischendurch: nur dieses eine Produkt. Fehlt etwas, zählt es wie bei der großen Zählung als Barverkauf oder Schwund.</p>');
    if (!v) return;
    const p = ps.find(x => x.id === v.p), n = parseInt(v.n, 10);
    if (!p) return toast('Bitte ein Produkt auswählen.');
    if (!(n >= 0) || String(n) !== String(v.n).trim()) return toast('Bitte die gezählte Stückzahl eintragen.');
    if (!(await ask('Zählung speichern?', [], 'Speichern', `<p>${esc(p.name)}: soll ${p.stock}, gezählt <b>${n}</b>.</p>`))) return;
    await buche(rpc('a_count', { p_items: [{ id: p.id, qty: n }] }));
    const d = p.stock - n;
    toast(`${p.name}: ${n} St gezählt. ` + (d > 0 ? `${d} fehlten (Barverkauf oder Schwund).` : d < 0 ? `${-d} mehr als erwartet, Bestand korrigiert.` : 'Stimmt genau.'));
    await reload();
  },
  'a-cnt-x': () => { A.counting = false; A.job = null; aRender(); },
  'a-cnt-ok': async () => {
    const felder = [...document.querySelectorAll('[data-cnt]')], falsch = felder.filter(i => !/^\d+$/.test(i.value.trim()));
    if (falsch.length) {
      falsch[0].focus(); falsch[0].scrollIntoView({ block: 'center' });
      return toast(`Nicht gespeichert: ${pname(falsch[0].dataset.cnt)}${falsch.length > 1 ? ` und ${falsch.length - 1} weitere` : ''} ohne gültige Zahl. Bei leerem Regal bitte 0 eintragen.`, 7000);
    }
    const items = felder.map(i => ({ id: i.dataset.cnt, qty: Number(i.value) }));
    const anders = items.map(i => ({ ...i, p: A.d.products.find(x => x.id === i.id) })).filter(i => i.qty !== i.p.stock);
    if (!(await ask('Zählung speichern?', [], 'Speichern', `<p>${items.length} Produkte gezählt, ${anders.length ? 'Abweichungen: ' + anders.length : 'alles stimmt mit dem Soll überein.'}</p>` +
      anders.map(i => ln(esc(i.p.name), `soll ${i.p.stock} → <b>${i.qty}</b>`)).join('')))) return;
    await buche(rpc('a_count', { p_items: items }));
    if (A.job) { await SB.storage.from('fotos').remove(A.job.paths); ok(await SB.from('photo_jobs').update({ status: 'fertig', paths: [] }).eq('id', A.job.id)); A.job = null; }
    A.counting = false; toast('Zählung gespeichert.'); await reload();
  },
  'a-prod': async el => {
    const p = A.d.products.find(x => x.id === el.dataset.id) || { name: '', category: 'Sonstiges', price_cents: 0, sale_cents: null, active: true };
    const v = await ask(p.id ? 'Produkt bearbeiten' : 'Neues Produkt', [
      { k: 'name', label: 'Name', value: p.name }, { k: 'cat', label: 'Gruppe', value: p.category },
      { k: 'price', label: 'Verkaufspreis €', value: p.price_cents ? eur(p.price_cents) : '', mode: 'decimal' },
      { k: 'sale', label: 'Abverkaufspreis € (leer = keiner)', value: p.sale_cents != null ? eur(p.sale_cents) : '', mode: 'decimal' },
      { k: 'cost', label: 'Einkaufspreis je Stück € (leer = unbekannt)', value: p.cost_cents != null ? eur(p.cost_cents) : '', mode: 'decimal' },
      { k: 'active', label: 'Im Kiosk sichtbar', type: 'select', value: p.active ? '1' : '0', options: p.id ? [['1', 'Ja'], ['0', 'Nein'], ['del', 'Endgültig löschen …']] : [['1', 'Ja'], ['0', 'Nein']] },
      ...(A.d.plus ? [{ k: 'bc', label: 'Barcode (leer = keiner)', value: p.barcode || '', mode: 'numeric' }] : [])],
      'Speichern', '<p class="small mut">Der Einkaufspreis wird bei jedem gebuchten Einkauf automatisch aktualisiert.</p>');
    if (!v) return;
    if (v.active === 'del') {
      const sure = await ask(p.name + ' endgültig löschen?', [], 'Endgültig löschen',
        '<p>Das Produkt verschwindet samt Bestand, Verkaufszahlen, Zählungen und Haltbarkeitsdaten. Das lässt sich nicht rückgängig machen. Einnahmen und Ausgaben unter Kasse und die Schuldscheine bleiben unverändert.</p>');
      if (!sure) return;
      ok(await SB.from('products').delete().eq('id', p.id)); toast(p.name + ' gelöscht.'); return reload();
    }
    if (!v.name.trim()) return;
    if ([v.price, v.sale, v.cost].some(x => x.trim() && cents(x) === null)) return toast('Nicht gespeichert: Ein Betrag ist unklar. Bitte so schreiben: 1,50 oder 1.000,00.', 6000);
    const price = cents(v.price) || 0;
    if (v.active === '1' && price <= 0) return toast('Sichtbare Produkte brauchen einen Verkaufspreis.');
    const row = { name: v.name.trim(), category: v.cat.trim() || 'Sonstiges', price_cents: price, sale_cents: cents(v.sale), cost_cents: cents(v.cost), active: v.active === '1' };
    if (A.d.plus) row.barcode = (v.bc || '').replace(/\s/g, '') || null;
    ok(p.id ? await SB.from('products').update(row).eq('id', p.id) : await SB.from('products').insert(row));
    await reload();
  },
  'a-wish': async el => {
    const w = A.d.wishes.find(x => x.id === el.dataset.id); if (!w) return;
    const n = Number(el.dataset.n) || 0, T = wishText(w.text);
    WTXT = T;
    const v = await ask('Wunsch abhaken', [
      { k: 'w', label: 'Antwort', type: 'select', value: 'ja', options: [['ja', 'Gibt es jetzt im Kiosk'], ['nein', 'Leider nicht'], ['still', 'Ohne Nachricht erledigen']] },
      { k: 't', label: 'Nachricht (kannst du ändern)', type: 'area', value: T.ja }], 'Abhaken',
      `<p class="small mut">„${esc(w.text)}“ · ${n === 1 ? '1 Kollege bekommt' : n + ' Kollegen bekommen'} die Antwort in der App, ohne dass du siehst, wer.</p>`);
    WTXT = null;
    if (!v) return;
    if (v.w === 'still') ok(await SB.from('wishes').update({ done: true }).eq('id', w.id));
    else ok(await SB.rpc('a_wish_answer', { p_wish: w.id, p_ja: v.w === 'ja', p_text: (v.t || '').trim() || T[v.w] }));
    toast(v.w === 'still' ? 'Wunsch erledigt.' : 'Antwort verschickt.'); await reload();
  },
  'a-amp': async () => {
    const v = await ask('Ampel-Schwellen', [{ k: 'r', label: 'Rot, wenn der Bestand weniger als … Wochen reicht', value: A.d.rot, mode: 'decimal' }, { k: 'g', label: 'Gelb, wenn weniger als … Wochen', value: A.d.gelb, mode: 'decimal' }]);
    if (!v) return;
    const r = Number(String(v.r).replace(',', '.')), g = Number(String(v.g).replace(',', '.'));
    if (!(r > 0 && g > r)) return toast('Gelb muss größer als Rot sein.');
    ok(await SB.from('settings').upsert([{ key: 'rot', value: String(r) }, { key: 'gelb', value: String(g) }])); await reload();
  },
  'a-bon': () => { $('#bonfoto').click(); },
  'a-say': async () => {
    const v = await ask('Einkauf ansagen', [{ k: 't', label: 'Was hast du wo gekauft? Zum Beispiel: „Heute bei Rewe 12 Cola für 9,48, 6 Twix für 3,90, haltbar bis April.“ Diktieren geht über das Mikrofon der Tastatur.', type: 'area' }], 'Abschicken');
    if (!v || !v.t.trim()) return;
    ok(await SB.from('photo_jobs').insert({ paths: [], kind: 'einkauf', text: v.t.trim().slice(0, 2000) })); toast('Gespeichert. Der Vorschlag erscheint hier nach der Auswertung.'); await reload();
  },
  'a-draft': el => { A.draft = A.d.drafts.find(j => j.id === el.dataset.id); aRender(); },
  'a-draftdel': async el => {
    const j = A.d.drafts.find(x => x.id === el.dataset.id);
    if (!(await ask('Einkaufs-Entwurf löschen?', [], 'Endgültig löschen', `<p>Der Entwurf vom ${dshort(j.at.slice(0, 10))} (${j.paths.length ? 'mit Fotos' : 'Ansage'}) wird gelöscht. Das lässt sich nicht rückgängig machen.</p>`))) return;
    if (j.paths.length) await SB.storage.from('fotos').remove(j.paths); ok(await SB.from('photo_jobs').delete().eq('id', j.id)); await reload();
  },
  'a-cart': () => { $('#cart').insertAdjacentHTML('beforeend', cartRow()); },
  'a-buy': async () => {
    const items = [];
    for (const row of document.querySelectorAll('#cart .cart')) {
      const [sel, q, e, m] = row.querySelectorAll('select,input');
      if (!sel.value) { if (q.value || e.value) return toast('In einer Zeile mit Stückzahl oder Preis fehlt das Produkt. Bitte auswählen oder die Zeile leeren.'); continue; }
      const qty = parseInt(q.value, 10), c = cents(e.value);
      if (!(qty > 0) || c === null) return toast('Bitte Stückzahl und Gesamtpreis für jede Zeile eintragen.');
      items.push({ id: sel.value, qty, cents: c, mhd: m.value || '' });
    }
    if (!items.length) return toast('Mindestens ein Produkt auswählen.');
    const lg = $('#elager').checked; if (lg) items.forEach(i => { i.lager = true; });
    await buche(rpc('a_purchase', { p_day: $('#eday').value, p_store: $('#estore').value.trim(), p_items: items }));
    if (A.draft) { if (A.draft.paths.length) await SB.storage.from('fotos').remove(A.draft.paths); ok(await SB.from('photo_jobs').update({ status: 'fertig', paths: [] }).eq('id', A.draft.id)); A.draft = null; }
    toast(lg ? 'Einkauf gespeichert. Die Ware liegt im Lager (unter Regal).' : 'Einkauf gespeichert.'); await reload();
  },
  'a-runde': async () => {
    if (!(await ask('Neue Runde im Adventskalender?', [], 'Neue Runde starten', '<p class="small">Ab heute kann jeder wieder einmal gewinnen, auch wer schon gewonnen hat. Bisherige Gewinne bleiben in der Liste. Du selbst bleibst ausgeschlossen.</p>'))) return;
    ok(await SB.from('settings').upsert({ key: 'advent_runde_ab', value: iso(new Date()) })); toast('Neue Runde gestartet.'); await reload();
  },
  'a-pickup': async el => {
    if (!(await ask('Gewinn als abgeholt austragen?', [], 'Abgeholt', '<p class="small">Der Bestand ist schon beim Gewinn ausgebucht. Das hier hakt den Gewinn nur ab.</p>'))) return;
    const q = SB.from('advent_wins').update({ abgeholt_at: new Date().toISOString() }).eq('day', el.dataset.d); // an Tagen für alle gibt es mehrere Gewinner
    ok(await (el.dataset.p ? q.eq('person_id', el.dataset.p) : q.is('person_id', null))); toast('Als abgeholt ausgetragen.'); await reload();
  },
  'a-shelve': async el => {
    const all = Number(el.dataset.q);
    const v = await ask(pname(el.dataset.p) + ' ins Regal', [{ k: 'n', label: `Wie viele Stück stellst du ins Regal? (im Lager: ${all})`, value: all, mode: 'numeric' }], 'Ins Regal',
      '<p class="small mut">Der Bestand wird erhöht, eine neue Ausgabe entsteht nicht. Der Rest bleibt im Lager.</p>');
    if (!v) return;
    const n = parseInt(v.n, 10); if (!(n > 0 && n <= all)) return toast(`Bitte eine Zahl von 1 bis ${all} eintragen.`);
    await buche(rpc('a_shelve', { p_item: el.dataset.id, p_qty: n })); toast(n + ' St im Regal.'); await reload();
  },
  'a-mhd': async el => {
    const v = await ask(pname(el.dataset.p), [{ k: 'a', label: 'Was ist passiert?', type: 'select', options: [['sale', 'Reduziert anbieten'], ['done', 'Verkauft, Hinweis erledigt'], ['waste', 'Entsorgt (als Verlust buchen)']] },
      { k: 'x', label: 'Abverkaufspreis € bzw. entsorgte Stückzahl', value: '', mode: 'decimal' }], 'Übernehmen');
    if (!v) return;
    if (v.a === 'sale') { const c = cents(v.x); if (!(c > 0)) return toast('Bitte einen Abverkaufspreis eintragen.'); ok(await SB.from('products').update({ sale_cents: c }).eq('id', el.dataset.p)); }
    else {
      if (v.a === 'waste') {
        const n = /^\d+$/.test(v.x.trim()) ? Number(v.x) : 0, lager = !!el.dataset.l;
        const da = lager ? Number(el.dataset.q) : (A.d.products.find(p => p.id === el.dataset.p) || {}).stock || 0;
        if (n < 1) return toast('Nichts gebucht: Bitte die entsorgte Stückzahl als ganze Zahl ab 1 eintragen.', 6000);
        if (n > da) return toast(`Nichts gebucht: ${lager ? 'Im Lager' : 'Im Regal'} sind nur ${Math.max(da, 0)} Stück.`, 6000);
        if (!(await ask(`${n} St entsorgen?`, [], 'Als Verlust buchen', `<p>${esc(pname(el.dataset.p))}: ${n} von ${da} Stück ${lager ? 'aus dem Lager' : 'aus dem Regal'} als Verlust buchen.</p>`))) return;
        if (lager) { await buche(rpc('a_lager_waste', { p_item: el.dataset.id, p_qty: n })); await reload(); return; }
        await buche(rpc('a_waste', { p_product: el.dataset.p, p_qty: n }));
      }
      ok(await SB.from('purchase_items').update({ mhd_done: true }).eq('id', el.dataset.id));
      ok(await SB.from('products').update({ sale_cents: null }).eq('id', el.dataset.p));
    }
    await reload();
  },
  'a-cash': async () => {
    const v = await ask('Kassensturz', [{ k: 'c', label: 'Barverkäufe in der Kasse (€)', mode: 'decimal' }], 'Buchen',
      '<p class="small mut">Kasse leeren, die Barverkäufe zählen und den Betrag eintragen. Er wird als Barverkauf gebucht.</p>');
    if (!v) return;
    const c = cents(v.c); if (c === null || c < 0) return toast('Nicht gebucht: Bitte einen Betrag wie 12,50 eintragen.');
    const r = await buche(rpc('a_cash_box', { p_cents: c })) || { paid: 0, bar: c };
    await reload();
    toast(`Gebucht: ${eur(r.bar)} € Barverkäufe.`);
  },
  'a-storno': async el => {
    const j = A.d.journal.find(x => x.id === el.dataset.id);
    const sure = await ask('Buchung stornieren?', [], 'Stornieren', `<p>${dshort(j.day)} ${esc(j.text)}: ${j.out_cents ? '−' + eur(j.out_cents) : eur(j.in_cents)} €</p><p class="small mut">${j.kind === 'einkauf' ? 'Der Einkauf wird entfernt und der Bestand um die gekauften Stücke verringert.' : j.kind === 'bar' ? 'Der Kassensturz wird entfernt. Danach kannst du ihn neu buchen.' : 'Die Buchung wird entfernt.'}</p>`);
    if (!sure) return;
    const r = await buche(rpc('a_storno', { p_journal: j.id }));
    toast(r === 'ok' ? 'Storniert.' : r === 'nicht_letzter' ? 'Nur der letzte Kassensturz lässt sich stornieren.' : 'Diese Buchung lässt sich nicht stornieren.');
    await reload();
  },
  'a-jour': async () => {
    const v = await ask('Buchung von Hand', [{ k: 'd', label: 'Datum', type: 'date', value: iso(new Date()) }, { k: 't', label: 'Text' }, { k: 'i', label: 'Einnahme €', mode: 'decimal' }, { k: 'o', label: 'Ausgabe €', mode: 'decimal' }]);
    if (!v || !v.t.trim()) return;
    if ([v.i, v.o].some(x => x.trim() && cents(x) === null)) return toast('Nicht gebucht: Ein Betrag ist unklar. Bitte so schreiben: 1,50 oder 1.000,00.', 6000);
    await buche(SB.from('journal').insert({ day: v.d, text: v.t.trim(), in_cents: cents(v.i) || 0, out_cents: cents(v.o) || 0, source: 'hand', kind: 'hand' }).then(ok)); await reload();
  },
  'a-person': async () => {
    const v = await ask('Person eintragen', [{ k: 'n', label: 'Vorname (nur Vorname)' }, { k: 'p', label: 'Start-PIN (4 Ziffern, persönlich übergeben)', mode: 'numeric', max: 4 }]);
    if (!v || !v.n.trim()) return;
    if (!/^\d{4}$/.test(v.p)) return toast('Die PIN braucht genau 4 Ziffern.');
    await rpc('a_person', { p_vorname: v.n.trim().split(/\s+/)[0], p_pin: v.p }); await reload();
  },
  'a-pay': async el => {
    const p = A.d.persons.find(x => x.id === el.dataset.id);
    const saldoNow = async () => (await pages(() => SB.from('ledger').select('amount_cents').eq('person_id', p.id).order('id'))).data.reduce((a, l) => a + l.amount_cents, 0);
    const saldo = await saldoNow();
    const v = await ask('Einzahlung von ' + p.vorname, [{ k: 'c', label: 'Erhaltener Betrag €', mode: 'decimal' }], 'Einzahlung buchen',
      `<p class="small">${saldo > 0 ? `Offen: ${eur(saldo)} €. Alles darüber wird Guthaben.` : saldo < 0 ? `Vorhandenes Guthaben: ${eur(-saldo)} €. Der Betrag kommt dazu.` : 'Nichts offen. Der Betrag wird Guthaben.'}</p>`);
    if (!v) return;
    const c = cents(v.c); if (!(c > 0)) return toast('Nicht gebucht: Bitte einen Betrag wie 12,50 eintragen.');
    await buche(rpc('a_pay', { p_person: p.id, p_cents: c }));
    const neu = await saldoNow();
    toast(neu < 0 ? `Gebucht. ${p.vorname} hat jetzt ${eur(-neu)} € Guthaben.` : neu > 0 ? `Gebucht. Noch offen: ${eur(neu)} €.` : 'Gebucht. Schuldschein ist ausgeglichen.');
    await reload();
  },
  'a-payout': async el => {
    const p = A.d.persons.find(x => x.id === el.dataset.id);
    const saldo = (await pages(() => SB.from('ledger').select('amount_cents').eq('person_id', p.id).order('id'))).data.reduce((a, l) => a + l.amount_cents, 0);
    if (saldo >= 0) { toast(p.vorname + ' hat kein Guthaben.'); return reload(); }
    const v = await ask('Auszahlung an ' + p.vorname, [{ k: 'c', label: 'Ausgezahlter Betrag €', mode: 'decimal', value: eur(-saldo) }], 'Auszahlung buchen',
      `<p class="small">Guthaben: ${eur(-saldo)} €. Mehr lässt sich nicht auszahlen. Das Geld kommt aus der Kioskkasse.</p>`);
    if (!v) return;
    const c = cents(v.c); if (!(c > 0)) return toast('Nicht gebucht: Bitte einen Betrag wie 12,50 eintragen.');
    const r = await buche(rpc('a_payout', { p_person: p.id, p_cents: c }));
    toast(r === 'ok' ? `Ausgezahlt: ${eur(c)} €.` : r === 'zu_viel' ? 'Nicht gebucht: Der Betrag ist höher als das Guthaben.' : 'Nicht gebucht.');
    await reload();
  },
  'a-more': async el => {
    const p = A.d.persons.find(x => x.id === el.dataset.id);
    const v = await ask(p.vorname, [{ k: 'a', label: 'Aktion', type: 'select', options: [['', 'Bitte wählen …'],
        ['schuld', 'Schulden übertragen (z. B. vom Papier-Schuldschein)'], ['guthaben', 'Guthaben übertragen (schon früher bezahlt)'],
        ['pin', 'Neue PIN setzen (hebt Sperre auf)'], ['del', 'Person löschen (nur bei 0,00 €)']] },
      { k: 'x', label: 'Betrag in € (ohne Vorzeichen) bzw. neue PIN', mode: 'decimal' }], 'Ausführen',
      '<p class="small mut">Übertragen ändert nur den Schuldschein, nicht die Kasse. Gibt dir jemand jetzt Geld, nimm stattdessen „Einzahlung“.</p>');
    if (!v) return;
    if (!v.a) return toast('Bitte zuerst eine Aktion wählen.');
    if (v.a === 'pin') { if (!/^\d{4}$/.test(v.x)) return toast('Die PIN braucht genau 4 Ziffern.'); await rpc('a_pin', { p_person: p.id, p_pin: v.x }); toast('Neue PIN gesetzt.'); }
    else if (v.a === 'schuld' || v.a === 'guthaben') {
      const c = Math.abs(cents(v.x) || 0); if (!c) return toast('Bitte einen Betrag eintragen, z. B. 7,50.');
      if (c >= 2000 && !(await ask(`${eur(c)} € ${v.a === 'schuld' ? 'Schulden' : 'Guthaben'} für ${p.vorname}?`, [], 'Ja, eintragen', '<p>Das ist ein ungewöhnlich hoher Betrag. Bitte prüfen, ob du dich nicht vertippt hast.</p>'))) return;
      await buche(rpc('a_fix', { p_person: p.id, p_cents: v.a === 'schuld' ? c : -c }));
      toast(v.a === 'schuld' ? `${eur(c)} € Schulden für ${p.vorname} eingetragen.` : `${eur(c)} € Guthaben für ${p.vorname} eingetragen.`);
    }
    else {
      if (!(await ask(p.vorname + ' endgültig löschen?', [], 'Endgültig löschen', '<p>Die Person wird samt Buchungen auf dem Schuldschein gelöscht. Das geht nur bei 0,00 € und lässt sich nicht rückgängig machen. Einnahmen und Ausgaben unter Kasse bleiben.</p>'))) return;
      toast(await rpc('a_person_delete', { p_person: p.id }) ? 'Person gelöscht.' : 'Nicht gelöscht: Der Schuldschein ist nicht ausgeglichen.');
    }
    await reload();
  },
  'a-print': () => { window.print(); },
  'a-newcode': async () => {
    const sure = await ask('Neuen QR-Code erzeugen?', [], 'Neuen Code erzeugen', '<p>Der bisherige QR-Code und sein Link werden sofort ungültig. Wer schon angemeldet ist, bleibt angemeldet. Für neue Anmeldungen musst du den Aushang neu drucken.</p>');
    if (!sure) return;
    const code = [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, '0')).join('');
    ok(await SB.from('settings').upsert([{ key: 'kiosk_code', value: code }, { key: 'kiosk_code_at', value: iso(new Date()) }]));
    toast('Neuer QR-Code erzeugt. Bitte den Aushang neu drucken.'); await reload();
  },
  'a-backup': async () => {
    toast('Sicherung wird erstellt …');
    const all = async (table, cols = '*') => {
      const out = [];
      for (let from = 0; ; from += 1000) {
        let q = SB.from(table).select(cols);
        q = table === 'settings' ? q.order('key') : q.order('id');
        const rows = ok(await q.range(from, from + 999));
        out.push(...rows); if (rows.length < 1000) return out;
      }
    };
    const data = { erstellt: new Date().toISOString() };
    for (const tb of ['products', 'sales', 'ledger', 'journal', 'purchases', 'purchase_items', 'counts', 'cash_counts', 'alerts', 'requests', 'wishes', 'photo_jobs']) data[tb] = await all(tb);
    data.wunsch_stimmen = ok(await SB.rpc('a_wishes')).map(w => ({ id: w.id, n: w.n }));
    data.persons = await all('persons', 'id,vorname,consent_at,active,created_at');
    data.settings = (await all('settings')).filter(x => !['kiosk_code', 'setup_code', 'ntfy_topic'].includes(x.key));
    const name = `kiosk-sicherung-${iso(new Date())}.json`;
    const file = new File([JSON.stringify(data, null, 1)], name, { type: 'application/json' });
    let saved = false;
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); saved = true; } catch (e) { if (e.name === 'AbortError') return toast('Sicherung abgebrochen.'); }
    }
    if (!saved) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
    ok(await SB.from('settings').upsert({ key: 'backup_at', value: iso(new Date()) }));
    toast('Sicherung erstellt. Auf dem iPhone „In Dateien sichern“ wählen.'); await reload();
  },
  'a-copy': async el => { try { await navigator.clipboard.writeText(el.dataset.u); toast('Link kopiert.'); } catch { toast('Kopieren nicht möglich, bitte den Link markieren.'); } }
};

/* ---------------- Start ---------------- */
function landing(msg) {
  nav.hidden = true;
  app.className = '';
  app.innerHTML = `<div class="paper"><p class="ctr">${esc(msg || 'Bitte QR-Code scannen')}</p></div>`;
}
let busy = false;
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  if (navigator.vibrate && !FX_RUHIG) try { navigator.vibrate(8); } catch {} // kurzes Antippen-Feedback (Android)
  const a = el.dataset.a;
  if (a === 'm-x') return modalDone && modalDone(null);
  if (a === 'm-close') { modal.onclick = null; modal.hidden = true; modal.innerHTML = ''; return; }
  if (a === 'info') { modal.innerHTML = `<div class="paper"><p>${esc(INFO[el.dataset.k] || '')}</p><div class="row"><button class="btn pri" data-a="m-close">OK</button></div></div>`; modal.hidden = false; return; }
  const fn = kActs[a] || aActs[a]; if (!fn) return;
  if (['a-tab', 'a-go', 'a-jump', 'a-scan-x', 'a-ekl-reset', 'a-span', 'a-vmon', 'a-vall', 'k-star', 'k-tab', 'k-kat', 'k-zoom', 'k-view', 'k-sp', 'k-snake', 'k-rang', 'k-spiel-nein'].includes(a)) return fn(el); // Wechsel zwischen Bereichen geht immer sofort
  if (busy) return toast('Einen Moment, die letzte Eingabe wird noch gespeichert …');
  busy = true; gebucht = false;
  try { await fn(el); } catch (err) {
    console.error(err);
    if (err.unklar) { veraltet = true; toast(`Es ist unklar, ob gebucht wurde. Bitte zuerst die letzten Buchungen ansehen (${kActs[a] ? '„Bestellungen“ antippen' : 'Kasse bzw. Leute'}).`, 10000); }
    else if (gebucht) { veraltet = true; toast('Gebucht, aber danach hat etwas nicht geklappt. Bitte nicht noch einmal buchen.', 10000); }
    else if (netzFehler(err)) toast(KEINE_ANTWORT, 6000);
    else toast(err.code === '23505' ? 'Diesen Namen gibt es schon.' : 'Das hat nicht geklappt: ' + (err.message || 'Fehler'));
  }
  busy = false;
});
async function shrink(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
}
document.addEventListener('change', async e => {
  if (!['foto', 'bonfoto'].includes(e.target.id) || !e.target.files.length) return;
  const kind = e.target.id === 'bonfoto' ? 'einkauf' : 'foto';
  try {
    toast('Fotos werden hochgeladen …');
    const paths = [];
    const files = [...e.target.files].slice(0, 60);
    for (const f of files) {
      toast(`Foto ${paths.length + 1} von ${files.length} wird hochgeladen …`);
      const path = `${kind}/${crypto.randomUUID()}.jpg`;
      ok(await SB.storage.from('fotos').upload(path, await shrink(f), { contentType: 'image/jpeg' }));
      paths.push(path);
    }
    ok(await SB.from('photo_jobs').insert({ paths, kind }));
    const total = e.target.files.length;
    toast(total > paths.length ? `${paths.length} von ${total} Fotos gespeichert, mehr als 60 auf einmal gehen nicht. Den Rest bitte danach hochladen.` : `${paths.length} Foto${paths.length === 1 ? '' : 's'} gespeichert. Der Vorschlag erscheint hier nach der Auswertung.`);
    await reload();
  } catch (err) { console.error(err); toast(netzFehler(err) ? 'Hochladen hat nicht geklappt. ' + KEINE_ANTWORT : 'Hochladen hat nicht geklappt: ' + (err.message || 'Fehler'), 6000); }
});
// Karten und Listen beim Start und Reiterwechsel kurz nacheinander einblenden
function rein() { document.body.classList.add('rein'); clearTimeout(rein.t); rein.t = setTimeout(() => document.body.classList.remove('rein'), 700); }
(async function boot() {
  rein();
  try {
    const u = new URL(location.href), k = u.searchParams.get('k');
    if (k) LS.set('kcode', k);
    const { data: { session } } = await SB.auth.getSession();
    if (!k && (session || /verwaltung|access_token/.test(location.hash))) return await aBoot(session);
    K.code = LS.get('kcode');
    if (!K.code) return landing();
    await kBoot();
  } catch (err) { console.error(err); landing('Die App erreicht die Datenbank gerade nicht. Bitte später erneut versuchen.'); }
})();
window.addEventListener('hashchange', () => { if (/verwaltung/.test(location.hash) && nav.hidden && !$('#alog')) location.reload(); });
