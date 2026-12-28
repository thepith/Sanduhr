'use strict';
const $ = id => document.getElementById(id);
const ruhig = matchMedia('(prefers-reduced-motion:reduce)');
const DREH = 1100;            // Dauer des Umdrehens in ms

// ---------- Zustand ----------
// ende = Zeitpunkt, an dem der Sand durch ist (0 = steht)
let dauer = 300, ende = 0;
let spieler = 2, dran = 0;    // dran: Platz, an dem das Gürteltier sitzt
let vorwarnung = 10, tonVor = false, tonEnde = false, bunt = false;
let dreh = null;              // {start, rest, von}
let fertigSeit = 0;
try {
  const s = JSON.parse(localStorage.getItem('sanduhr') || '{}');
  if (s.dauer >= 1 && s.dauer <= 5999) dauer = Math.round(s.dauer);
  if (s.spieler >= 2 && s.spieler <= 6) spieler = Math.round(s.spieler);
  if (s.dran >= 0 && s.dran < spieler) dran = Math.round(s.dran);
  if (s.vorwarnung >= 0 && s.vorwarnung <= 60) vorwarnung = Math.round(s.vorwarnung);
  tonVor = !!s.tonVor; tonEnde = !!s.tonEnde; bunt = !!s.bunt;
  if (s.ende > Date.now() && s.ende <= Date.now() + dauer * 1000 + DREH) ende = s.ende;
} catch {}
function sichern() {
  try { localStorage.setItem('sanduhr', JSON.stringify({ dauer, ende, spieler, dran, vorwarnung, tonVor, tonEnde, bunt })); } catch {}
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

// ---------- Töne ----------
let ton = null;
function tonBereit() {        // iPhone: Ton geht erst nach einem Tippen
  try {
    ton = ton || new (window.AudioContext || window.webkitAudioContext)();
    if (ton.state !== 'running') ton.resume().catch(() => {});
  } catch {}
}
function klang(noten) {       // [Beginn, Frequenz, Länge]
  if (!ton) return;
  const spiele = () => noten.forEach(([ab, f, l]) => {
    const t = ton.currentTime + .03 + ab;
    for (const [mal, laut] of [[1, .4], [2.76, .1]]) {
      const o = ton.createOscillator(), v = ton.createGain();
      o.frequency.value = f * mal;
      v.gain.setValueAtTime(0, t);
      v.gain.linearRampToValueAtTime(laut, t + .008);
      v.gain.exponentialRampToValueAtTime(.0005, t + l / Math.sqrt(mal));
      o.connect(v).connect(ton.destination);
      o.start(t); o.stop(t + l);
    }
  });
  if (ton.state === 'running') spiele(); else ton.resume().then(spiele).catch(() => {});
}
const klangVor = () => klang([[0, 880, .25], [.2, 880, .35]]);
const klangEnde = () => klang([[0, 784, .7], [.3, 659, .7], [.6, 523, 1.8]]);

// ---------- Umdrehen ----------
function umdrehen() {
  if (dreh) return;
  const t = Date.now(), d = ruhig.matches ? 0 : DREH;
  const rest = anteil(t);
  if (tonVor || tonEnde) tonBereit();
  if (d) dreh = { start: t, rest, von: dran };
  dran = (dran + 1) % spieler;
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
let rand = null, plaetze = [];   // Laufweg am Bildschirmrand ab 3 Spielern
function masse() {
  const r = $('uhr').getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1);
  B = r.width; H = r.height;
  c.width = Math.round(B * d); c.height = Math.round(H * d);
  g.setTransform(d, 0, 0, d, 0, 0);
  const frei = spieler > 2 ? 58 : 0;   // Platz für die oberen Ecken
  S = Math.min((H - 64 - frei) / 236, B / 205, 2.7);
  const unten = Math.max(34, 16 * S);
  boden = H - unten;
  mx = B / 2; my = Math.min(boden - 114 * S, H / 2 + 20 + frei / 2);
  boden = my + 114 * S;
  $('uhr').style.setProperty('--bodenhoehe', (H - boden + 5 * S) + 'px');
  tierB = 62 * S;
  raender();
  const st = $('steht').style, ku = $('kugel').style, k = tierB * .54;
  st.width = tierB + 'px'; st.left = -tierB / 2 + 'px'; st.top = -tierB * 88 / 140 + 'px';
  ku.width = ku.height = k + 'px'; ku.left = -k / 2 + 'px'; ku.top = -k + 'px';
}
new ResizeObserver(masse).observe($('uhr'));

// Plätze im Uhrzeigersinn, erster unten links. Weg: linke Kante hoch, oben nach rechts, rechts runter, unten zurück
function raender() {
  const b = $('buehne'), cs = getComputedStyle(b), px = k => parseFloat(cs[k]) || 0;
  const l = px('paddingLeft'), o = px('paddingTop'), r = b.clientWidth - px('paddingRight'), u = b.clientHeight - px('paddingBottom');
  $('plaetze').replaceChildren();
  if (spieler < 3) { rand = null; return; }
  tierB = Math.min(tierB, 92, (B > H * 1.6 ? 92 : (b.clientWidth - 176) / 2));
  const w = r - l, h = u - o, ecke = tierB / 2 + 8, st = 6;
  rand = { l: l + st, o: o + st, r: r - st, u: u - st, w: w - 2 * st, h: h - 2 * st };
  const W = rand.w, V = rand.h, e = ecke - st;
  // Strecke entlang des Rands, gemessen ab der Ecke unten links
  const P = { ul: -e, ml: V / 2, ol: V + e, or: V + W - e, mr: V + W + V / 2, ur: 2 * V + W + e };
  plaetze = { 3: ['ul', 'ol', 'or'], 4: ['ul', 'ol', 'or', 'ur'], 5: ['ul', 'ol', 'or', 'mr', 'ur'], 6: ['ul', 'ml', 'ol', 'or', 'mr', 'ur'] }[spieler].map(k => P[k]);
  for (const s of plaetze) {  // kleiner Absatz, auf dem das Tier sitzt
    const q = ort(s), i = document.createElement('i'), lang = tierB + 8, m = i.style;
    if (q.w % 180) {
      m.top = q.y - lang / 2 + 'px'; m.height = lang + 'px'; m.width = (q.w > 0 ? q.x : b.clientWidth - q.x) + 'px';
      m[q.w > 0 ? 'left' : 'right'] = 0; m.borderRadius = q.w > 0 ? '0 6px 6px 0' : '6px 0 0 6px';
    } else {
      m.left = q.x - lang / 2 + 'px'; m.width = lang + 'px'; m.height = (q.w ? q.y : b.clientHeight - q.y) + 'px';
      m[q.w ? 'top' : 'bottom'] = 0; m.borderRadius = q.w ? '0 0 6px 6px' : '6px 6px 0 0';
    }
    $('plaetze').append(i);
  }
}
// Punkt am Rand und Drehung des Tiers (Füße zeigen zum Rand)
function ort(s) {
  const { l, o, r, u, w, h } = rand, um = 2 * (w + h);
  s = (s % um + um) % um;
  if (s < h) return { x: l, y: u - s, w: 90 };
  if ((s -= h) < w) return { x: l + s, y: o, w: 180 };
  if ((s -= w) < h) return { x: r, y: o + s, w: -90 };
  return { x: r - (s - h), y: u, w: 0 };
}
// Die Kugel nimmt die Ecken innen, ihr Mittelpunkt bleibt einen Radius vom Rand weg
function kugelort(s, k) {
  const q = ort(s), { l, o, r, u } = rand;
  if (q.w % 180) q.y = Math.min(u - k, Math.max(o + k, q.y)); else q.x = Math.min(r - k, Math.max(l + k, q.x));
  return q;
}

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
  const umriss = [];
  for (let i = N; i >= -N; i--) umriss.push([weite(Math.abs(i) / N) + 1.6, HOCH * i / N]);
  umriss.forEach(([x, y], i) => i ? glas.lineTo(x, y) : glas.moveTo(x, y));
  umriss.reverse().forEach(([x, y]) => glas.lineTo(-x, y));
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

// ---------- Gürteltier: rollt beim Umdrehen zum nächsten Spieler ----------
function tier(p) {
  const el = $('tier'), rollt = dreh && p > .1 && p < .9, k = tierB * .27;   // k: Kugelradius
  const q = Math.min(1, Math.max(0, (p - .1) / .8)), e = q * q * (3 - 2 * q);
  let x, y, w = 0, blick, weg;
  if (rand) {
    const um = 2 * (rand.w + rand.h), von = plaetze[dreh ? dreh.von : dran];
    weg = dreh ? ((plaetze[dran] - von) % um + um) % um * e : 0;
    const o = rollt ? kugelort(von + weg, k) : ort(von + weg);
    ({ x, y, w } = o);
    // Blick zur Bildschirmmitte
    const m = $('buehne').clientWidth / 2;
    blick = w === 0 ? (x < m ? 1 : -1) : w === 180 ? (x < m ? -1 : 1) : 1;
  } else {
    const platz = Math.min(B / 2 - tierB / 2 - 6, 88 * S), ab = (dreh ? dreh.von : dran) ? 1 : -1;
    const seite = dreh && p >= .9 ? -ab : ab;
    weg = -ab * platz * 2 * e;
    x = $('uhr').offsetLeft + mx + ab * platz + weg; y = $('uhr').offsetTop + boden + 7 * S;
    blick = -seite;
  }
  // Farbe des Spielers; gewechselt wird auf halbem Weg. Platz 0 behält das Rosa.
  const farbe = bunt ? (dreh && p < .5 ? dreh.von : dran) : 0;
  if (+(el.dataset.farbe || 0) !== farbe) { if (farbe) el.dataset.farbe = farbe; else delete el.dataset.farbe; }
  el.classList.toggle('rollt', !!rollt);
  el.style.translate = `${x}px ${y}px`;
  el.style.rotate = w + 'deg';
  $('steht').style.transform = `scaleX(${blick})`;
  $('kugel').style.transform = `rotate(${weg / k}rad)`;
}

// ---------- Ablauf ----------
const text = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
function setze(el, s) { if (el.textContent !== s) el.textContent = s; }
let warnt = false;
function bild() {
  const t = Date.now();
  if (dreh && t - dreh.start >= DREH) { dreh = null; }
  if (ende && t >= ende) {
    if (tonEnde && t - ende < 1500) klangEnde();
    ende = 0; fertigSeit = t; sichern(); wachhalten();
    if (!ruhig.matches) $('tier').animate(
      [{ transform: 'none' }, { transform: `translateY(${-16 * S}px)`, easing: 'ease-in' }, { transform: 'none' }],
      { duration: 480, iterations: 4, easing: 'ease-out' });
  }
  const w = !!ende && !dreh && dauer > vorwarnung && ende - t <= vorwarnung * 1000;
  if (w !== warnt) {
    warnt = w; document.body.classList.toggle('warnt', w);
    if (w && tonVor && ende - t > vorwarnung * 1000 - 1500) klangVor();
  }
  if (ende) fertigSeit = 0;
  setze($('rest'), text(ende ? Math.min(dauer, Math.ceil((ende - t) / 1000)) : fertigSeit ? 0 : dauer));
  setze($('hinweis'), warnt ? 'Gleich ist die Zeit um' : ende ? 'Tippen startet neu' : fertigSeit ? 'Zeit ist um – tippen startet neu' : 'Tippen zum Umdrehen');
  if (B) zeichne(t);
  requestAnimationFrame(bild);
}

// ---------- Einstellungen ----------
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
let neuSp = 2, neuVw = 10;
function stufen() {
  $('spWert').textContent = neuSp;
  $('vwWert').textContent = neuVw ? neuVw + ' Sek.' : 'Aus';
  $('spMinus').disabled = neuSp <= 2; $('spPlus').disabled = neuSp >= 6;
  $('vwMinus').disabled = neuVw <= 0; $('vwPlus').disabled = neuVw >= 60;
}
$('spMinus').onclick = () => { neuSp--; stufen(); };
$('spPlus').onclick = () => { neuSp++; stufen(); };
$('vwMinus').onclick = () => { neuVw -= 5; stufen(); };
$('vwPlus').onclick = () => { neuVw += 5; stufen(); };
// Beim Einschalten kurz vorspielen
$('tonVor').onchange = e => { if (e.target.checked) { tonBereit(); klangVor(); } };
$('tonEnde').onchange = e => { if (e.target.checked) { tonBereit(); klangEnde(); } };
$('einstellen').onclick = () => {
  neuSp = spieler; neuVw = vorwarnung; stufen();
  $('bunt').checked = bunt; $('tonVor').checked = tonVor; $('tonEnde').checked = tonEnde;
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
    wachhalten();
  }
  if (neuSp !== spieler) { spieler = neuSp; dran = 0; dreh = null; masse(); }
  vorwarnung = neuVw; bunt = $('bunt').checked; tonVor = $('tonVor').checked; tonEnde = $('tonEnde').checked;
  sichern();
  $('blatt').close();
};

masse(); wachhalten(); requestAnimationFrame(bild);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
