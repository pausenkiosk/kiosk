/* Spiele: Snake im Stil der alten Handy-Displays (grünes LCD, Pixelblöcke).
   Steuerung: Wischen auf dem Display, Pfeiltasten am Bildschirm oder Tastatur (Pfeile/WASD, Leertaste = Pause).
   Wände sind tödlich, jedes Futter bringt 10 Punkte und macht die Schlange etwas schneller.
   Nach jedem 5. Futter erscheint kurz ein Bonus: je schneller gefressen, desto mehr Punkte (bis 50). */
const Snake = (() => {
  const N = 17, START = 170, MIN = 70, STEP = 5;
  const COL = { bg: '#a9b97b', px: '#2c3a1c', dim: 'rgba(44,58,28,.10)' };
  let cv, ctx, cb, g, timer = null, cell = 0, keyH = null, visH = null;

  const free = () => { let p; do { p = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) }; } while (g.body.some(b => b.x === p.x && b.y === p.y) || (g.food && g.food.x === p.x && g.food.y === p.y)); return p; };
  function reset() {
    const m = Math.floor(N / 2);
    g = { body: [{ x: m, y: m }, { x: m - 1, y: m }, { x: m - 2, y: m }], dir: { x: 1, y: 0 }, queue: [], food: null, bonus: null, eaten: 0, score: 0, speed: START, state: 'bereit' };
    g.food = free();
  }
  function block(x, y, c) { const s = cell, p = Math.max(1, Math.round(s * .08)); ctx.fillStyle = c; ctx.fillRect(x * s + p, y * s + p, s - 2 * p, s - 2 * p); }
  function draw() {
    const W = cv.width; ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, W);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) block(x, y, COL.dim); // LCD-Raster
    const f = g.food, s = cell; ctx.fillStyle = COL.px; // Futter als kleines Karo
    ctx.beginPath(); ctx.moveTo(f.x * s + s / 2, f.y * s + s * .2); ctx.lineTo(f.x * s + s * .8, f.y * s + s / 2); ctx.lineTo(f.x * s + s / 2, f.y * s + s * .8); ctx.lineTo(f.x * s + s * .2, f.y * s + s / 2); ctx.fill();
    if (g.bonus && (g.bonus.t > 8 || g.bonus.t % 2)) { const b = g.bonus; ctx.beginPath(); ctx.arc(b.x * s + s / 2, b.y * s + s / 2, s * .42, 0, 7); ctx.fill(); ctx.fillStyle = COL.bg; ctx.beginPath(); ctx.arc(b.x * s + s / 2, b.y * s + s / 2, s * .18, 0, 7); ctx.fill(); }
    g.body.forEach((b, i) => block(b.x, b.y, COL.px));
    const h = g.body[0]; ctx.fillStyle = COL.bg; // Auge
    ctx.fillRect(h.x * s + s / 2 - s * .1 + g.dir.x * s * .18, h.y * s + s / 2 - s * .1 + g.dir.y * s * .18, s * .2, s * .2);
    cb.info(g);
  }
  function tick() {
    const nd = g.queue.shift(); if (nd) g.dir = nd;
    const h = g.body[0], n = { x: h.x + g.dir.x, y: h.y + g.dir.y };
    const tail = g.food.x === n.x && g.food.y === n.y ? -1 : 1; // frisst er, wächst er; sonst darf er in das gerade frei werdende Schwanzfeld
    if (n.x < 0 || n.y < 0 || n.x >= N || n.y >= N || g.body.slice(0, g.body.length - (tail > 0 ? 1 : 0)).some(b => b.x === n.x && b.y === n.y)) return over();
    g.body.unshift(n);
    if (tail < 0) {
      g.score += 10; g.eaten++; g.speed = Math.max(MIN, g.speed - STEP);
      if (g.body.length >= N * N) { draw(); return over(); }
      g.food = free(); cb.beep && cb.beep();
      if (g.eaten % 5 === 0 && !g.bonus) g.bonus = { ...free(), t: 40 };
      restart();
    } else g.body.pop();
    if (g.bonus) {
      if (g.bonus.x === n.x && g.bonus.y === n.y) { g.score += 10 + g.bonus.t; g.bonus = null; g.body.push({ ...g.body[g.body.length - 1] }); }
      else if (--g.bonus.t <= 0) g.bonus = null;
    }
    draw();
  }
  function restart() { clearInterval(timer); timer = setInterval(tick, g.speed); }
  function over() { clearInterval(timer); timer = null; g.state = 'aus'; draw(); cb.over(g.score); }
  function turn(x, y) {
    if (g.state === 'bereit' || g.state === 'aus') { if (g.state === 'aus') reset(); start(); }
    if (g.state === 'pause') return resume();
    const last = g.queue[g.queue.length - 1] || g.dir;
    if ((last.x === x && last.y === y) || (last.x === -x && last.y === -y)) return; // keine Kehrtwende
    if (g.queue.length < 3) g.queue.push({ x, y });
  }
  function start() { g.state = 'läuft'; restart(); draw(); }
  function pause() { if (g.state !== 'läuft') return; clearInterval(timer); timer = null; g.state = 'pause'; draw(); }
  function resume() { if (g.state !== 'pause') return; g.state = 'läuft'; restart(); draw(); }
  function size() {
    const css = Math.min(cv.parentElement.clientWidth, 360), dpr = window.devicePixelRatio || 1;
    cell = Math.floor(css * dpr / N); cv.width = cv.height = cell * N; cv.style.width = cv.style.height = (cell * N / dpr) + 'px';
  }
  function mount(canvas, callbacks) {
    unmount(); cv = canvas; ctx = cv.getContext('2d'); cb = callbacks; reset(); size(); draw();
    let t0 = null;
    cv.addEventListener('touchstart', e => { const t = e.touches[0]; t0 = { x: t.clientX, y: t.clientY }; e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
    cv.addEventListener('touchend', e => {
      if (!t0) return; const t = e.changedTouches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y; t0 = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) { if (g.state === 'läuft') pause(); else turn(g.dir.x, g.dir.y); return; }
      Math.abs(dx) > Math.abs(dy) ? turn(Math.sign(dx), 0) : turn(0, Math.sign(dy));
    });
    cv.addEventListener('click', () => { if (g.state !== 'läuft') turn(g.dir.x, g.dir.y); });
    const K = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
    keyH = e => {
      if (!document.body.contains(cv) || e.target.closest && e.target.closest('input,textarea')) return;
      if (K[e.key]) { e.preventDefault(); turn(...K[e.key]); }
      else if (e.key === ' ') { e.preventDefault(); g.state === 'läuft' ? pause() : g.state === 'pause' ? resume() : turn(g.dir.x, g.dir.y); }
    };
    visH = () => { if (document.hidden) pause(); };
    document.addEventListener('keydown', keyH); document.addEventListener('visibilitychange', visH);
  }
  function unmount() { clearInterval(timer); timer = null; if (keyH) document.removeEventListener('keydown', keyH); if (visH) document.removeEventListener('visibilitychange', visH); keyH = visH = null; }
  return { mount, unmount, turn, pause, resume, neu: () => { reset(); draw(); }, get state() { return g && g.state; } };
})();
