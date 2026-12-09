/* NUR VORSCHAU (Zweig vorschau-spass): Weihnachtslook (?look=weihnachten) und Franco-Coins (?coins=1).
   Alles läuft nur im Browser mit erfundenen Werten, nichts geht an die Datenbank. Nicht in main übernehmen. */
(() => {
  const qs = new URLSearchParams(location.search);
  const xmas = qs.get('look') === 'weihnachten', coins = qs.get('coins') === '1';
  if (xmas) document.documentElement.classList.add('xmas');
  if (!xmas && !coins) return;

  // Werktags-Serie: Mo bis Fr, das Wochenende unterbricht nicht. Freitag gibt es statt Coins ein Geschenk.
  const STUFEN = [5, 10, 15, 25, 'box'], TAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];
  const S = { coins: 85, serie: 3, heute: false, titel: '', offen: [] };
  const BEUTE = [
    { w: 40, s: 'gewoehnlich', t: 'Gewöhnlich', n: '+15 Coins', f: s => { s.coins += 15; } },
    { w: 25, s: 'gewoehnlich', t: 'Gewöhnlich', n: 'Konfetti beim nächsten Kauf' },
    { w: 18, s: 'selten2', t: 'Selten', n: 'Kassenbon in Mitternachtsblau' },
    { w: 10, s: 'episch', t: 'Episch', n: 'Extra-Los für den Adventskalender' },
    { w: 6, s: 'episch', t: 'Episch', n: 'Goldrahmen für deine Lieblings-Kachel' },
    { w: 1, s: 'legendaer', t: 'Legendär', n: 'Titel „Snack-Legende“', f: s => { s.titel = 'Snack-Legende'; } },
  ];
  const ziehen = () => { let r = Math.random() * BEUTE.reduce((a, b) => a + b.w, 0); for (const b of BEUTE) { if ((r -= b.w) < 0) return b; } return BEUTE[0]; };
  const coin = '<span class="coin">F</span>';

  const karte = () => {
    const tagNr = S.serie + (S.heute ? 0 : 1); // welcher Serientag heute ist (1–5)
    const days = TAGE.map((t, i) => {
      const st = STUFEN[i], cls = i < S.serie ? 'done' : i === S.serie && !S.heute ? 'now' : '';
      return `<div class="d ${cls} ${st === 'box' ? 'box' : ''}">${t}<b>${st === 'box' ? '🎁' : '+' + st}</b>${i < S.serie ? '✓' : '&nbsp;'}</div>`;
    }).join('');
    const naechste = STUFEN[Math.min(tagNr, 5) - 1];
    const box = 50;
    return `<div class="paper fc" id="fc">
      <h2>Franco-Coins</h2>
      <div class="bal"><span>${coin} <span class="num">${S.coins}</span>${S.titel ? `<span class="fc-titel">${S.titel}</span>` : ''}</span>
        ${S.heute ? '<span class="small mut">Heute abgeholt ✓<br>Morgen wieder da sein!</span>'
          : `<button class="btn gold" data-fc="hol">Heute ${naechste === 'box' ? '🎁 öffnen' : '+' + naechste + ' abholen'}</button>`}</div>
      <p class="small mut">Serie: ${S.serie} ${S.serie === 1 ? 'Werktag' : 'Werktage'} am Stück. Jeden Arbeitstag einmal reinschauen, Wochenende zählt nicht.</p>
      <div class="days">${days}</div>
      <hr>
      <div class="ln"><span>Geschenk für ${box} Coins</span><span>${Math.min(S.coins, box)}/${box}</span></div>
      <div class="bar"><i style="width:${Math.min(100, S.coins / box * 100)}%"></i></div>
      <div class="row"><button class="btn" data-fc="box" ${S.coins < box ? 'disabled' : ''}>🎁 Geschenk öffnen (${box} ${coin})</button></div>
      <hr>
      <h2>Aufgaben heute</h2>
      <div class="quests">
        <div class="it"><span>☐</span><span>Adventstür öffnen</span><span>+5 ${coin}</span></div>
        <div class="it"><span>☐</span><span>Schuldschein bis Freitag begleichen</span><span>+20 ${coin}</span></div>
        <div class="it"><span>☐</span><span>Einen Wunsch abgeben</span><span>+5 ${coin}</span></div>
      </div>
      <p class="small mut">Coins haben keinen Geldwert und lassen sich nicht kaufen oder eintauschen.</p>
    </div>`;
  };

  const lootModal = () => {
    const m = document.getElementById('modal');
    m.hidden = false;
    m.innerHTML = `<div class="paper"><div class="lootbox" id="lb"><div class="kiste">🎁</div><p>Tippe auf das Geschenk!</p></div></div>`;
    document.getElementById('lb').onclick = () => {
      const lb = document.getElementById('lb'); if (!lb || lb.classList.contains('auf')) return;
      const b = ziehen(); b.f && b.f(S); lb.classList.add('auf');
      setTimeout(() => {
        lb.innerHTML = `<div class="kiste">✨</div><span class="selten ${b.s}">${b.t}</span><div class="preis">${b.n}</div>
          <button class="btn pri" id="lbok">Super!</button>`;
        document.getElementById('lbok').onclick = ev => { ev.stopPropagation(); m.hidden = true; m.innerHTML = ''; zeichnen(true); };
      }, 650);
    };
  };

  const zeichnen = neu => {
    const app = document.getElementById('app'); if (!app) return;
    const kopf = app.querySelector('.paper'); if (!kopf || !/Schuldschein von/.test(kopf.textContent)) return;
    if (xmas && !kopf.querySelector('.xgruss')) { const sub = kopf.querySelector('.sub'); if (sub) sub.insertAdjacentHTML('afterend', '<span class="ctr xgruss">FROHE WEIHNACHTEN</span>'); }
    if (!coins) return;
    const alt = document.getElementById('fc');
    if (alt && !neu) return;
    if (alt) alt.outerHTML = karte(); else kopf.insertAdjacentHTML('afterend', karte());
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-fc]'); if (!b) return;
    if (b.dataset.fc === 'hol') {
      const st = STUFEN[S.serie]; S.heute = true; S.serie = Math.min(S.serie + 1, 5);
      if (st === 'box') return lootModal();
      S.coins += st; zeichnen(true);
    } else if (b.dataset.fc === 'box' && S.coins >= 50) { S.coins -= 50; zeichnen(true); lootModal(); }
  });
  new MutationObserver(() => zeichnen(false)).observe(document.documentElement, { childList: true, subtree: true });
})();
