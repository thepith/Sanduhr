'use strict';
const $ = id => document.getElementById(id);
const ruhig = matchMedia('(prefers-reduced-motion:reduce)');
const DREH = 1100;            // Dauer des Umdrehens in ms

// ---------- Zustand ----------
// ende = Zeitpunkt, an dem der Sand durch ist (0 = steht)
let dauer = 300, ende = 0, seite = -1;
let dreh = null;              // {start, rest}
let fertigSeit = 0;
try {
  const s = JSON.parse(localStorage.getItem('sanduhr') || '{}');
  if (s.dauer >= 1 && s.dauer <= 5999) dauer = Math.round(s.dauer);
  if (s.ende > Date.now() && s.ende <= Date.now() + dauer * 1000 + DREH) ende = s.ende;
} catch {}
function sichern() {
  try { localStorage.setItem('sanduhr', JSON.stringify({ dauer, ende })); } catch {}
}
// Anteil des Sandes, der noch oben ist
const anteil = t => ende ? Math.min(1, Math.max(0, (ende - t) / (dauer * 1000))) : 0;

// ---------- Bildschirm anlassen, solange der Sand läuft ----------
let wach = null, holt = false;
async function wachhalten() {
  if (ende && !document.hidden) {
    if (wach || holt || !navigator.wakeLock) return;
    holt = true;
    try {
      const w = await navigator.wakeLock.request('screen');
      wach = w;
      w.addEventListener('release', () => { if (wach === w) wach = null; });
    } catch {}
    holt = false;
    if (!ende) wachhalten();
  } else if (wach) { const w = wach; wach = null; w.release().catch(() => {}); }
}
document.addEventListener('visibilitychange', wachhalten);

// ---------- Umdrehen ----------
function umdrehen() {
  if (dreh) return;
  const t = Date.now(), d = ruhig.matches ? 0 : DREH;
  const rest = anteil(t);
  if (d) dreh = { start: t, rest }; else seite = -seite;
  ende = t + d + dauer * 1000;
  $('tier').getAnimations().forEach(a => a.cancel());
  sichern(); wachhalten();
}
$('buehne').addEventListener('click', e => { if (!e.target.closest('#einstellen')) umdrehen(); });
$('uhr').addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); umdrehen(); }
});

// ---------- Form des Glases (Einheiten: Mitte = 0/0, Glas reicht von -100 bis 100) ----------
const HALS = 2.2, WEIT = 56, HOCH = 100;
function weite(t) {           // t: 0 am Hals, 1 am Deckel
  const u = Math.min(1, t / .66), s = u * u * (3 - 2 * u);
  let w = HALS + (WEIT - HALS) * s;
  if (t > .88) { const k = (t - .88) / .12; w -= 12 * (1 - Math.sqrt(1 - k * k)); }
  return w;
}
const N = 60, KOLBEN = [];    // unterer Kolben, Umriss
for (let i = 0; i <= N; i++) KOLBEN.push([weite(i / N), HOCH * i / N]);
for (let i = N; i >= 0; i--) KOLBEN.push([-weite(i / N), HOCH * i / N]);
const flaeche = p => {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return Math.abs(a) / 2;
};
const SAND = flaeche(KOLBEN) * .66;
// Vieleck auf die Halbebene a*x + b*y >= c zuschneiden
function schneide(p, a, b, c) {
  const r = [];
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const P = p[j], Q = p[i], dp = a * P[0] + b * P[1] - c, dq = a * Q[0] + b * Q[1] - c;
    if (dp >= 0 !== dq >= 0) { const k = dp / (dp - dq); r.push([P[0] + (Q[0] - P[0]) * k, P[1] + (Q[1] - P[1]) * k]); }
    if (dq >= 0) r.push(Q);
  }
  return r;
}
// Sand der Menge m im gedrehten Kolben. s > 0: Haufen, s < 0: Trichter
function sandform(winkel, m, s) {
  if (m <= .0005) return null;
  const co = Math.cos(winkel), si = Math.sin(winkel);
  const p = KOLBEN.map(([x, y]) => [x * co - y * si, x * si + y * co]);
  const l = schneide(p, -1, 0, 0), r = schneide(p, 1, 0, 0);
  let lo = -220, hi = 220, a, b;
  for (let i = 0; i < 24; i++) {
    const c = (lo + hi) / 2;
    a = schneide(l, s, 1, c); b = schneide(r, -s, 1, c);
    if (flaeche(a) + flaeche(b) > m * SAND) lo = c; else hi = c;
  }
  return { teile: [a, b], spitze: (lo + hi) / 2 };
}

// ---------- Zeichnen ----------
const c = $('bild'), g = c.getContext('2d');
let B = 0, H = 0, S = 1, mx = 0, my = 0, boden = 0, tierB = 0;
function masse() {
  const r = $('uhr').getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1);
  B = r.width; H = r.height;
  c.width = Math.round(B * d); c.height = Math.round(H * d);
  g.setTransform(d, 0, 0, d, 0, 0);
  S = Math.min((H - 64) / 236, B / 205, 2.7);
  const unten = Math.max(34, 16 * S);
  boden = H - unten;
  mx = B / 2; my = Math.min(boden - 114 * S, H / 2 + 20);
  boden = my + 114 * S;
  $('uhr').style.setProperty('--bodenhoehe', (H - boden + 5 * S) + 'px');
  tierB = 62 * S;
  const st = $('steht').style, ku = $('kugel').style, k = tierB * .54;
  st.width = tierB + 'px'; st.left = -tierB / 2 + 'px'; st.top = -tierB * 88 / 140 + 'px';
  ku.width = ku.height = k + 'px'; ku.left = -k / 2 + 'px'; ku.top = -k + 'px';
}
new ResizeObserver(masse).observe($('uhr'));

function vieleck(p) { p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); }
function balken(x, y, b, h, r, f) { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, b, h, r); g.fill(); }

const koerner = [];
function zeichne(t) {
  g.clearRect(0, 0, B, H);
  let winkel = 0, oben = anteil(t), unten = 1 - oben, p = 0, sOben, sUnten = .42;
  sOben = -.55 * Math.min(1, unten * 8);
  if (dreh) {
    p = Math.min(1, (t - dreh.start) / DREH);
    const e = p * p * (3 - 2 * p), z = Math.max(0, 1 - p * 5);
    winkel = Math.PI * e;
    oben = dreh.rest * Math.max(0, 1 - e * 1.7);
    unten = 1 - oben;
    sOben = -.55 * Math.min(1, (1 - dreh.rest) * 8) * z; sUnten *= z;
  }
  const hub = Math.sin(Math.PI * p);

  // Schatten auf dem Boden
  g.fillStyle = 'rgba(4,18,21,.5)';
  g.beginPath(); g.ellipse(mx, boden + 1.5 * S, 76 * S * (1 - .3 * hub), 5 * S, 0, 0, 7); g.fill();

  const gross = S * (1 - (1 - Math.min(.86, B / (282 * S))) * hub);  // beim Drehen kleiner, damit nichts anstößt
  g.save();
  g.translate(mx, my - 4 * S * hub); g.scale(gross, gross);

  g.save(); g.rotate(winkel);
  balken(-69, -104, 7, 208, 3, '#b98a5c'); balken(62, -104, 7, 208, 3, '#b98a5c');
  // Glas
  const glas = new Path2D();
  const rand = [];
  for (let i = N; i >= -N; i--) rand.push([weite(Math.abs(i) / N) + 1.6, HOCH * i / N]);
  rand.forEach(([x, y], i) => i ? glas.lineTo(x, y) : glas.moveTo(x, y));
  rand.reverse().forEach(([x, y]) => glas.lineTo(-x, y));
  glas.closePath();
  g.fillStyle = 'rgba(190,230,232,.13)'; g.fill(glas);
  g.restore();

  // Sand (Schwerkraft zeigt immer nach unten)
  const fo = sandform(winkel + Math.PI, oben, sOben), fu = sandform(winkel, unten, sUnten);
  g.fillStyle = g.strokeStyle = '#f4b63f'; g.lineWidth = .5;
  for (const f of [fo, fu]) if (f) { g.beginPath(); f.teile.forEach(q => q.length > 2 && vieleck(q)); g.fill(); g.stroke(); }

  // Rieselnder Strahl
  if (!dreh && oben > 0 && oben < 1) {
    const ziel = fu ? Math.min(HOCH, fu.spitze) : HOCH;
    g.fillRect(-.8, -3, 1.6, ziel + 3);
    if (!ruhig.matches) {
      if (koerner.length < 26) koerner.push({ y: 4 + Math.random() * 10, x: (Math.random() - .5) * 2, v: 1 + Math.random(), f: 0 });
      for (let i = koerner.length; i--;) {
        const k = koerner[i];
        k.v += .14; k.y += k.v; k.x += k.f;
        if (!k.f && k.y >= ziel - 1) { k.y = ziel - 1; k.v = -.9 - Math.random() * .7; k.f = (Math.random() - .5) * 1.8 || .1; }
        else if (k.f && k.y > ziel + Math.abs(k.x) * sUnten) { koerner.splice(i, 1); continue; }
        g.fillStyle = i % 3 ? '#f4b63f' : '#ffd98a';
        g.fillRect(k.x - .6, k.y - .6, 1.2, 1.2);
      }
    }
  } else koerner.length = 0;

  // Glasrand, Glanz und Holz
  g.rotate(winkel);
  g.strokeStyle = 'rgba(214,240,240,.75)'; g.lineWidth = 1.8; g.stroke(glas);
  g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 3.2; g.lineCap = 'round';
  for (const v of [1, -1]) {
    g.beginPath();
    for (let i = 0; i <= 10; i++) { const u = .56 + .028 * i; g.lineTo(-v * (weite(u) - 8), v * HOCH * u); }
    g.stroke();
  }
  for (const y of [-114, 100]) {
    balken(-76, y, 152, 14, 5, '#e2b98a');
    balken(-76, y > 0 ? y + 9 : y, 152, 5, 2.5, '#cf9f6d');
  }
  g.restore();
  tier(p);
}

// ---------- Gürteltier: rollt beim Umdrehen auf die andere Seite ----------
function tier(p) {
  const el = $('tier'), platz = Math.min(B / 2 - tierB / 2 - 6, 88 * S), rollt = dreh && p > .1 && p < .9;
  const q = Math.min(1, Math.max(0, (p - .1) / .8)), e = q * q * (3 - 2 * q);
  const x = seite * platz * (1 - 2 * e), blick = dreh && p >= .9 ? seite : -seite;
  el.classList.toggle('rollt', !!rollt);
  el.style.translate = `${mx + x}px ${boden + 7 * S}px`;
  $('steht').style.transform = `scaleX(${blick})`;
  $('kugel').style.transform = `rotate(${(x - seite * platz) / (tierB * .27)}rad)`;
}

// ---------- Ablauf ----------
const text = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
function setze(el, s) { if (el.textContent !== s) el.textContent = s; }
function bild() {
  const t = Date.now();
  if (dreh && t - dreh.start >= DREH) { dreh = null; seite = -seite; }
  if (ende && t >= ende) {
    ende = 0; fertigSeit = t; sichern(); wachhalten();
    if (!ruhig.matches) $('tier').animate(
      [{ transform: 'none' }, { transform: `translateY(${-16 * S}px)`, easing: 'ease-in' }, { transform: 'none' }],
      { duration: 480, iterations: 4, easing: 'ease-out' });
  }
  if (ende) fertigSeit = 0;
  setze($('rest'), text(ende ? Math.min(dauer, Math.ceil((ende - t) / 1000)) : fertigSeit ? 0 : dauer));
  setze($('hinweis'), ende ? 'Tippen startet neu' : fertigSeit ? 'Zeit ist um – tippen startet neu' : 'Tippen zum Umdrehen');
  if (B) zeichne(t);
  requestAnimationFrame(bild);
}

// ---------- Zeit einstellen ----------
const ZEILE = 44, raeder = { min: 99, sek: 59 };
const wert = id => Math.min(raeder[id], Math.max(0, Math.round($(id).scrollTop / ZEILE)));
function pruefen() {
  for (const id in raeder) $(id).setAttribute('aria-valuenow', wert(id));
  $('fertig').disabled = !(wert('min') * 60 + wert('sek'));
}
for (const id in raeder) {
  const r = $(id);
  r.setAttribute('aria-valuemin', 0); r.setAttribute('aria-valuemax', raeder[id]);
  for (let i = 0; i <= raeder[id]; i++) {
    const z = document.createElement('div');
    z.textContent = id === 'sek' ? String(i).padStart(2, '0') : i;
    z.onclick = () => r.scrollTo({ top: i * ZEILE, behavior: 'smooth' });
    r.append(z);
  }
  r.addEventListener('scroll', pruefen, { passive: true });
  r.addEventListener('keydown', e => {
    const d = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (d) { e.preventDefault(); r.scrollTop = (wert(id) + d) * ZEILE; }
  });
}
$('einstellen').onclick = () => {
  $('blatt').showModal();
  $('min').scrollTop = Math.floor(dauer / 60) * ZEILE;
  $('sek').scrollTop = dauer % 60 * ZEILE;
  pruefen();
};
$('abbrechen').onclick = () => $('blatt').close();
$('blatt').onclick = e => { if (e.target === $('blatt') && e.clientY < $('blatt').getBoundingClientRect().top) $('blatt').close(); };
$('fertig').onclick = () => {
  const neu = wert('min') * 60 + wert('sek');
  if (!neu) return;
  if (neu !== dauer) {        // neue Zeit: Uhr steht und wartet aufs Umdrehen
    dauer = neu; ende = 0; dreh = null; fertigSeit = 0;
    sichern(); wachhalten();
  }
  $('blatt').close();
};

masse(); wachhalten(); requestAnimationFrame(bild);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
