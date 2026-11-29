/* Fitness Kalandor – rajzolás
   Hátulnézet: a kamera a hős mögött áll, az ösvény a horizont felé fut.
   Világkoordináták méterben: x oldalra (sávszélesség 1,6 m), y fölfelé, z előre.
   Minden alakot méterben rajzolunk: a talppont a (0,0), a felfelé irány negatív y. */
window.FK = window.FK || {};
(function () {
  const R = FK.R = {};
  R.SAV = 1.6;          // sávszélesség méterben
  R.UT = 2.6;           // az út fél szélessége
  const V = R.V = { W: 0, H: 0, F: 500, hz: 200, camZ: 0, camH: 2.3, back: 4.2 };

  R.resize = function (W, H) {
    V.W = W; V.H = H;
    if (W < H) { V.F = 1.05 * W; V.hz = H * .35; V.back = 2.6; }   // álló telefon: közelebbi kamera
    else { V.F = 0.6 * Math.min(W, H * 1.6); V.hz = H * .36; V.back = 4.2; }
  };
  R.proj = function (x, y, z) {
    const dz = z - V.camZ; if (dz < 0.35) return null;
    const s = V.F / dz;
    return { x: V.W / 2 + x * s, y: V.hz + (V.camH - y) * s, s };
  };
  // alak rajzolása méterben, a talppontból
  R.at = function (cx, P, f) { cx.save(); cx.translate(P.x, P.y); cx.scale(P.s, P.s); f(cx); cx.restore(); };
  const rr = (cx, x, y, w, h, r) => { cx.beginPath(); cx.roundRect ? cx.roundRect(x, y, w, h, r) : cx.rect(x, y, w, h); };
  const circ = (cx, x, y, r) => { cx.beginPath(); cx.arc(x, y, r, 0, Math.PI * 2); };
  const ell = (cx, x, y, rx, ry) => { cx.beginPath(); cx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };

  /* ---------- ég, dombok, talaj ---------- */
  R.sky = function (cx, pal, zBase, t) {
    const g = cx.createLinearGradient(0, 0, 0, V.hz);
    g.addColorStop(0, pal.egFent); g.addColorStop(1, pal.egLent);
    cx.fillStyle = g; cx.fillRect(0, 0, V.W, V.hz + 2);
    // nap
    cx.fillStyle = 'rgba(255,240,180,.9)'; circ(cx, V.W * .8, V.hz * .32, Math.min(V.W, V.H) * .05); cx.fill();
    // felhők
    cx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 4; i++) {
      const x = ((i * 0.31 + t * 0.004) % 1.2 - 0.1) * V.W, y = V.hz * (0.18 + 0.12 * (i % 2));
      const r = V.W * 0.025;
      circ(cx, x, y, r); cx.fill(); circ(cx, x + r, y - r * .4, r * 1.1); cx.fill(); circ(cx, x + r * 2, y, r * .9); cx.fill();
    }
    // dombok két rétegben
    const hill = (col, amp, freq, sh) => {
      cx.fillStyle = col; cx.beginPath(); cx.moveTo(0, V.hz + 1);
      for (let x = 0; x <= V.W + 10; x += 10) {
        const u = x / V.W * freq + sh;
        cx.lineTo(x, V.hz - amp * (0.55 + 0.25 * Math.sin(u * 2.1) + 0.2 * Math.sin(u * 5.3 + 1)));
      }
      cx.lineTo(V.W, V.hz + 1); cx.fill();
    };
    hill(pal.domb1, V.H * 0.07, 3, zBase * 0.002);
    hill(pal.domb2, V.H * 0.04, 5, zBase * 0.006 + 2);
  };

  R.ground = function (cx, pal, arkok) {
    cx.fillStyle = pal.fu1; cx.fillRect(0, V.hz, V.W, V.H - V.hz);
    const z0 = Math.floor(V.camZ + 0.5), zs = [];
    for (let z = z0; z < V.camZ + 90; z += (z - V.camZ < 25 ? 1 : 2)) zs.push(z);
    const quad = (xa, xb, za, zb, col) => {
      const a = R.proj(xa, 0, za), b = R.proj(xb, 0, za), c = R.proj(xb, 0, zb), d = R.proj(xa, 0, zb);
      if (!a || !d) return;
      cx.fillStyle = col; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.lineTo(c.x, c.y); cx.lineTo(d.x, d.y); cx.closePath(); cx.fill();
    };
    for (let i = zs.length - 2; i >= 0; i--) {
      const za = zs[i], zb = zs[i + 1] + 0.02;
      if (Math.floor(za / 4) % 2) quad(-80, 80, za, zb, pal.fu2);
      quad(-R.UT, R.UT, za, zb, Math.floor(za / 2) % 2 ? pal.ut1 : pal.ut2);
      quad(-R.UT - .25, -R.UT, za, zb, pal.utSzel); quad(R.UT, R.UT + .25, za, zb, pal.utSzel);
      if (za % 3 === 0) { quad(-R.SAV / 2 - .04, -R.SAV / 2 + .04, za, za + 1.2, 'rgba(255,240,200,.35)'); quad(R.SAV / 2 - .04, R.SAV / 2 + .04, za, za + 1.2, 'rgba(255,240,200,.35)'); }
    }
    for (const z of arkok) {
      if (z < V.camZ + .5) continue;
      quad(-R.UT - .4, R.UT + .4, z - .55, z + .55, '#5a4026');
      quad(-R.UT - .4, R.UT + .4, z - .25, z + .25, '#3a2816');
    }
    // köd a horizontnál
    const g = cx.createLinearGradient(0, V.hz, 0, V.hz + V.H * .08);
    g.addColorStop(0, 'rgba(220,240,255,.75)'); g.addColorStop(1, 'rgba(220,240,255,0)');
    cx.fillStyle = g; cx.fillRect(0, V.hz, V.W, V.H * .08);
  };

  /* ---------- díszlet ---------- */
  R.fa = (cx, v) => {
    cx.fillStyle = 'rgba(0,0,0,.18)'; ell(cx, 0, 0, 1.1, .3); cx.fill();
    cx.fillStyle = '#7a5230'; rr(cx, -.18, -2.2, .36, 2.2, .08); cx.fill();
    const g1 = v ? '#3f8a3a' : '#4b9a3f', g2 = v ? '#2f6e2c' : '#3a7d33';
    cx.fillStyle = g2; circ(cx, 0, -2.9, 1.3); cx.fill();
    cx.fillStyle = g1; circ(cx, -.55, -2.6, .9); cx.fill(); circ(cx, .55, -2.7, .95); cx.fill(); circ(cx, 0, -3.5, .9); cx.fill();
  };
  R.bokor = cx => {
    cx.fillStyle = '#3f8a3a'; ell(cx, 0, -.35, .7, .45); cx.fill();
    cx.fillStyle = '#56a648'; ell(cx, -.25, -.45, .4, .3); cx.fill(); ell(cx, .3, -.42, .35, .28); cx.fill();
  };
  R.oszlop = cx => { cx.fillStyle = '#8a6238'; rr(cx, -.07, -1, .14, 1, .03); cx.fill(); };
  R.sator = (cx, col) => {
    cx.fillStyle = col || '#8a5a3a'; cx.beginPath(); cx.moveTo(-1.4, 0); cx.lineTo(0, -1.8); cx.lineTo(1.4, 0); cx.closePath(); cx.fill();
    cx.fillStyle = '#3a2416'; cx.beginPath(); cx.moveTo(-.4, 0); cx.lineTo(0, -1.1); cx.lineTo(.4, 0); cx.closePath(); cx.fill();
    cx.strokeStyle = '#5a3a22'; cx.lineWidth = .06; cx.beginPath(); cx.moveTo(0, -1.8); cx.lineTo(0, -2.2); cx.stroke();
    cx.fillStyle = '#b03a2e'; cx.beginPath(); cx.moveTo(0, -2.2); cx.lineTo(.45, -2.05); cx.lineTo(0, -1.9); cx.fill();
  };
  R.tabla = (cx, txt, s) => {
    cx.fillStyle = '#7a5230'; rr(cx, -.06, -1.6, .12, 1.6, .03); cx.fill();
    cx.fillStyle = '#c99a5b'; rr(cx, -.9, -1.75, 1.8, .55, .08); cx.fill();
    cx.strokeStyle = '#7a5230'; cx.lineWidth = .05; cx.stroke();
    if (s > 18) {
      cx.save(); cx.scale(1 / s, 1 / s); cx.fillStyle = '#3a2416'; cx.textAlign = 'center';
      cx.font = `700 ${Math.round(.26 * s)}px Alegreya Sans, system-ui`; cx.fillText(txt, 0, -1.38 * s); cx.restore();
    }
  };

  /* ---------- akadályok és tárgyak ---------- */
  R.kerites = cx => {
    cx.fillStyle = '#9a6e3e';
    for (let x = -R.UT; x <= R.UT + .01; x += R.UT / 2) { rr(cx, x - .08, -1.05, .16, 1.05, .03); cx.fill(); }
    cx.fillStyle = '#b5824a'; rr(cx, -R.UT - .1, -.95, R.UT * 2 + .2, .16, .04); cx.fill(); rr(cx, -R.UT - .1, -.55, R.UT * 2 + .2, .16, .04); cx.fill();
  };
  R.bala = cx => {
    cx.fillStyle = 'rgba(0,0,0,.2)'; ell(cx, 0, 0, .8, .15); cx.fill();
    cx.fillStyle = '#e3c15a'; rr(cx, -.7, -1.05, 1.4, 1.05, .25); cx.fill();
    cx.strokeStyle = '#b8932f'; cx.lineWidth = .05;
    for (let i = 1; i < 5; i++) { cx.beginPath(); cx.moveTo(-.62, -i * .21); cx.lineTo(.62, -i * .21); cx.stroke(); }
    cx.strokeStyle = '#8a5a2a'; cx.lineWidth = .06; cx.beginPath(); cx.moveTo(-.25, -1.05); cx.lineTo(-.25, 0); cx.moveTo(.25, -1.05); cx.lineTo(.25, 0); cx.stroke();
  };
  R.ag = cx => { // két fa között alacsony ág
    for (const sx of [-1, 1]) {
      cx.fillStyle = '#6e4a2a'; rr(cx, sx * (R.UT + .5) - .22, -3, .44, 3, .1); cx.fill();
      cx.fillStyle = '#3f8a3a'; circ(cx, sx * (R.UT + .5), -3.3, 1.2); cx.fill();
    }
    cx.fillStyle = '#7a5230'; rr(cx, -R.UT - .5, -1.45, R.UT * 2 + 1, .26, .12); cx.fill();
    cx.fillStyle = '#4b9a3f';
    for (let x = -2.2; x <= 2.2; x += .9) { ell(cx, x, -1.5, .32, .16); cx.fill(); }
  };
  R.erme = (cx, t) => {
    const w = Math.abs(Math.cos(t * 4)) * .17 + .03;
    cx.fillStyle = 'rgba(0,0,0,.15)'; ell(cx, 0, 0, .15, .05); cx.fill();
    cx.fillStyle = '#f2c14e'; ell(cx, 0, -.55, w, .18); cx.fill();
    cx.strokeStyle = '#b8860b'; cx.lineWidth = .03; cx.stroke();
  };
  R.fu = (cx, t, kozel) => {
    const p = .5 + .5 * Math.sin(t * 5);
    if (kozel) { cx.fillStyle = `rgba(255,240,140,${.25 + .3 * p})`; ell(cx, 0, 0, .7, .22); cx.fill(); }
    cx.strokeStyle = '#2f7a2a'; cx.lineWidth = .05;
    cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(0, -.5); cx.stroke();
    cx.fillStyle = '#58c04a';
    for (const [x, y, r] of [[-.17, -.25, .7], [.17, -.32, -.7], [-.12, -.45, .5], [.13, -.5, -.5]]) {
      cx.save(); cx.translate(x, y); cx.rotate(r); ell(cx, 0, 0, .14, .06); cx.fill(); cx.restore();
    }
    cx.fillStyle = '#e870c0'; circ(cx, 0, -.56, .07); cx.fill();
    cx.fillStyle = `rgba(255,255,200,${p})`; circ(cx, .2 * Math.sin(t * 3), -.75 - .1 * p, .03); cx.fill();
  };
  R.lada = (cx, t, nyitva) => {
    cx.fillStyle = 'rgba(0,0,0,.2)'; ell(cx, 0, 0, .6, .12); cx.fill();
    cx.fillStyle = '#8a5a2a'; rr(cx, -.5, -.55, 1, .55, .06); cx.fill();
    cx.fillStyle = '#d9a63a'; cx.fillRect(-.5, -.35, 1, .07); cx.fillRect(-.06, -.55, .12, .55);
    if (nyitva) {
      cx.fillStyle = '#6e4420'; rr(cx, -.5, -1.05, 1, .3, .1); cx.fill();
      cx.fillStyle = `rgba(255,220,90,${.6 + .4 * Math.sin(t * 8)})`; ell(cx, 0, -.6, .4, .12); cx.fill();
    } else {
      cx.fillStyle = '#9a6a32'; rr(cx, -.52, -.8, 1.04, .28, .12); cx.fill();
      cx.fillStyle = '#d9a63a'; cx.fillRect(-.08, -.66, .16, .14);
    }
  };
  R.tabortuz = (cx, t) => {
    cx.fillStyle = 'rgba(255,170,60,.25)'; ell(cx, 0, 0, 1.4, .4); cx.fill();
    cx.strokeStyle = '#6e4420'; cx.lineWidth = .14; cx.lineCap = 'round';
    cx.beginPath(); cx.moveTo(-.45, -.05); cx.lineTo(.45, -.2); cx.moveTo(-.45, -.2); cx.lineTo(.45, -.05); cx.stroke();
    for (let i = 0; i < 3; i++) {
      const h = .55 + .2 * Math.sin(t * 9 + i * 2), x = (i - 1) * .14;
      cx.fillStyle = i === 1 ? '#ffd35a' : '#ff8a2a';
      cx.beginPath(); cx.moveTo(x - .14, -.15); cx.quadraticCurveTo(x, -.15 - h * 1.2, x + .14, -.15); cx.fill();
    }
    cx.fillStyle = '#7a5230'; rr(cx, -1.4, -.35, .7, .3, .1); cx.fill(); rr(cx, .7, -.35, .7, .3, .1); cx.fill();
  };
  R.malom = (cx, t) => {
    cx.fillStyle = '#d8cbb0'; cx.beginPath(); cx.moveTo(-1.6, 0); cx.lineTo(-1.1, -5.5); cx.lineTo(1.1, -5.5); cx.lineTo(1.6, 0); cx.fill();
    cx.fillStyle = '#9a3a2e'; cx.beginPath(); cx.moveTo(-1.35, -5.5); cx.lineTo(0, -7); cx.lineTo(1.35, -5.5); cx.fill();
    cx.fillStyle = '#5a3a22'; rr(cx, -.4, -1.4, .8, 1.4, .3); cx.fill();
    cx.save(); cx.translate(0, -5.4); cx.rotate(t * .8);
    for (let i = 0; i < 4; i++) {
      cx.rotate(Math.PI / 2);
      cx.fillStyle = '#7a5230'; cx.fillRect(-.07, 0, .14, 3.4);
      cx.fillStyle = 'rgba(240,235,220,.95)'; cx.fillRect(.08, .5, .8, 2.8);
    }
    cx.restore(); cx.fillStyle = '#5a3a22'; circ(cx, 0, -5.4, .2); cx.fill();
  };
  R.molnar = (cx, t) => {
    cx.fillStyle = 'rgba(0,0,0,.2)'; ell(cx, 0, 0, .4, .1); cx.fill();
    cx.fillStyle = '#5a4a3a'; cx.fillRect(-.2, -.8, .16, .8); cx.fillRect(.04, -.8, .16, .8);
    cx.fillStyle = '#f0ead8'; rr(cx, -.3, -1.45, .6, .7, .1); cx.fill();
    cx.fillStyle = '#b07a3a'; cx.fillRect(-.3, -.95, .6, .1);
    cx.fillStyle = '#f1c9a0'; circ(cx, 0, -1.65, .17); cx.fill();
    cx.fillStyle = '#e8e0cc'; ell(cx, 0, -1.8, .2, .08); cx.fill();
    const w = Math.sin(t * 5) * .3;
    cx.strokeStyle = '#f1c9a0'; cx.lineWidth = .1; cx.lineCap = 'round';
    cx.beginPath(); cx.moveTo(.28, -1.35); cx.lineTo(.55, -1.9 + w * .3); cx.stroke();
  };

  /* ---------- hős hátulról ---------- */
  // o: {fazis, guggol, hajol, lent, ugras(0..1), fel, utes:{kez,p}, seb}
  R.hos = function (cx, o) {
    const ph = o.fazis || 0;
    const jy = o.ugras ? -Math.sin(o.ugras * Math.PI) * .55 : 0;
    cx.fillStyle = 'rgba(0,0,0,.25)'; ell(cx, 0, 0, .45 * (1 + jy * .4), .12); cx.fill();
    cx.save(); cx.translate(0, jy);
    if (o.seb) cx.globalAlpha = .55 + .45 * Math.abs(Math.sin(o.seb * 30));
    const duck = o.guggol, bend = o.hajol;
    const legL = duck ? .5 : .88;
    const hipY = -legL, shY = hipY - (bend ? .3 : duck ? .55 : .62);
    const liftL = Math.max(0, Math.sin(ph)) * .28, liftR = Math.max(0, -Math.sin(ph)) * .28;
    // lábak
    cx.fillStyle = '#4a3a2a';
    const legW = .17, sx = duck ? .22 : .11;
    rr(cx, -sx - legW / 2, hipY, legW, legL - liftL * .6, .06); cx.fill();
    rr(cx, sx - legW / 2, hipY, legW, legL - liftR * .6, .06); cx.fill();
    cx.fillStyle = '#6b4422';
    rr(cx, -sx - .11, -liftL - .14 - liftL * .0, .22, .16, .05); cx.fill();
    rr(cx, sx - .11, -liftR - .14, .22, .16, .05); cx.fill();
    // fej (hajláskor a váll mögé kerül)
    const headY = bend ? shY + .02 : shY - .17;
    const drawHead = () => {
      cx.fillStyle = '#f1c9a0'; circ(cx, -.15, headY, .045); cx.fill(); circ(cx, .15, headY, .045); cx.fill();
      cx.fillStyle = '#6b3e1f'; circ(cx, 0, headY, .15); cx.fill();
      cx.fillStyle = '#7d4a26'; ell(cx, 0, headY + .06, .14, .07); cx.fill();
    };
    if (bend) drawHead();
    // köpeny
    const sway = Math.sin(ph) * .05;
    cx.fillStyle = '#a8322a';
    cx.beginPath(); cx.moveTo(-.27, shY + .03); cx.lineTo(.27, shY + .03); cx.lineTo(.33 + sway, hipY + .2); cx.lineTo(-.33 + sway, hipY + .2); cx.closePath(); cx.fill();
    // törzs (a köpeny mögül a vállak látszanak)
    cx.fillStyle = '#3d6fb6'; rr(cx, -.29, shY - .02, .58, .16, .07); cx.fill();
    cx.fillStyle = '#7a5230'; cx.fillRect(-.24, hipY - .06, .48, .07);
    // karok
    const arm = (side, hx, hy, el) => {
      const sxp = side * .27;
      cx.strokeStyle = '#3d6fb6'; cx.lineWidth = .13; cx.lineCap = 'round';
      cx.beginPath(); cx.moveTo(sxp, shY + .05); cx.lineTo(el ? el[0] : (sxp + hx) / 2, el ? el[1] : (shY + hy) / 2); cx.lineTo(hx, hy); cx.stroke();
      cx.fillStyle = '#f1c9a0'; circ(cx, hx, hy, .075); cx.fill();
    };
    for (const side of [-1, 1]) {
      const kez = side < 0 ? 'L' : 'R';
      if (o.fel) arm(side, side * .3, shY - .55, [side * .33, shY - .25]);
      else if (o.utes && o.utes.kez === kez) {
        const p = Math.sin(Math.min(1, o.utes.p) * Math.PI);
        arm(side, side * (.27 - .25 * p), shY - .05 - .12 * p, [side * (.38 - .05 * p), shY + .12]);
      } else if (bend) arm(side, side * .2, -.12, [side * .32, shY + .25]);
      else if (duck) arm(side, side * .2, shY + .25, [side * .36, shY + .2]);
      else {
        const sw = Math.sin(ph + (side < 0 ? 0 : Math.PI)) * (o.mozog ? .14 : .02);
        arm(side, side * .33, hipY + .05 + sw * .3, [side * .36, shY + .3]);
      }
    }
    if (!bend) drawHead();
    cx.restore();
  };

  /* ---------- ork szemből ---------- */
  // o: {e (ellenfél adat), all, t, tele:{tipus,p}, ut(0..1)}
  R.ork = function (cx, o) {
    const e = o.e, st = o.all, t = o.t;
    cx.fillStyle = 'rgba(0,0,0,.25)'; ell(cx, 0, 0, .55, .14); cx.fill();
    cx.save();
    if (st === 'le') { cx.globalAlpha = Math.max(0, 1 - o.p); cx.rotate(-o.p * 1.2); }
    if (st === 'kabult') cx.rotate(Math.sin(t * 25) * .08);
    const bob = st === 'jon' ? Math.abs(Math.sin(t * 8)) * .06 : 0;
    const low = o.tele && o.tele.tipus === 'sopres' ? .18 * o.tele.p : 0;
    cx.translate(0, -bob + low);
    const sk = e.bor, dk = e.sotet;
    // lábak
    cx.fillStyle = '#4a3a28'; rr(cx, -.3, -.9, .22, .9, .06); cx.fill(); rr(cx, .08, -.9, .22, .9, .06); cx.fill();
    // test
    cx.fillStyle = sk; rr(cx, -.42, -1.65, .84, .82, .2); cx.fill();
    cx.fillStyle = '#6a4a2a'; rr(cx, -.36, -1.55, .72, .6, .12); cx.fill();
    cx.fillStyle = '#3a2a1a'; cx.fillRect(-.42, -1.0, .84, .1);
    // fej
    cx.fillStyle = sk; circ(cx, 0, -1.92, .28); cx.fill();
    cx.beginPath(); cx.moveTo(-.25, -1.98); cx.lineTo(-.52, -2.12); cx.lineTo(-.24, -1.86); cx.fill();
    cx.beginPath(); cx.moveTo(.25, -1.98); cx.lineTo(.52, -2.12); cx.lineTo(.24, -1.86); cx.fill();
    cx.fillStyle = '#fff'; circ(cx, -.1, -1.97, .06); cx.fill(); circ(cx, .1, -1.97, .06); cx.fill();
    cx.fillStyle = st === 'kabult' ? '#fff' : '#1a1a1a'; circ(cx, -.1, -1.96, .03); cx.fill(); circ(cx, .1, -1.96, .03); cx.fill();
    cx.strokeStyle = dk; cx.lineWidth = .05; cx.beginPath(); cx.moveTo(-.18, -2.08); cx.lineTo(-.03, -2.03); cx.moveTo(.18, -2.08); cx.lineTo(.03, -2.03); cx.stroke();
    cx.fillStyle = '#f4ecd8'; cx.beginPath(); cx.moveTo(-.12, -1.8); cx.lineTo(-.09, -1.92); cx.lineTo(-.06, -1.8); cx.fill();
    cx.beginPath(); cx.moveTo(.06, -1.8); cx.lineTo(.09, -1.92); cx.lineTo(.12, -1.8); cx.fill();
    // bot (a jobb kezében = a képen bal oldalt)
    let ang = -.4, hx = -.55, hy = -1.25;
    if (o.tele) {
      if (o.tele.tipus === 'magas') { ang = -.4 - 2.2 * o.tele.p; hx = -.5; hy = -1.3 - .7 * o.tele.p; }
      else { ang = -.4 + 1.3 * o.tele.p; hx = -.6 - .2 * o.tele.p; hy = -.9; }
    }
    if (o.ut) { ang = o.ut_tipus === 'magas' ? .9 : 1.6; hx = -.2; hy = o.ut_tipus === 'magas' ? -1.2 : -.6; }
    cx.strokeStyle = sk; cx.lineWidth = .17; cx.lineCap = 'round';
    cx.beginPath(); cx.moveTo(-.38, -1.55); cx.lineTo(hx, hy); cx.stroke();
    cx.save(); cx.translate(hx, hy); cx.rotate(ang);
    cx.fillStyle = '#7a5230'; rr(cx, -.06, -.95, .12, 1.05, .05); cx.fill();
    cx.fillStyle = '#5a3a22'; rr(cx, -.12, -1.05, .24, .35, .1); cx.fill();
    cx.restore();
    cx.fillStyle = sk; circ(cx, hx, hy, .09); cx.fill();
    // bal kar, pajzs
    cx.strokeStyle = sk; cx.beginPath(); cx.moveTo(.38, -1.55); cx.lineTo(.5, -1.15); cx.stroke();
    if (e.pajzs) {
      cx.fillStyle = '#7a5230'; circ(cx, .5, -1.25, .34); cx.fill();
      cx.strokeStyle = '#b0b0b0'; cx.lineWidth = .06; cx.stroke();
      cx.fillStyle = '#b0b0b0'; circ(cx, .5, -1.25, .08); cx.fill();
    }
    if (st === 'kabult') {
      cx.fillStyle = '#ffe066';
      for (let i = 0; i < 3; i++) { const a = t * 6 + i * 2.1; circ(cx, Math.cos(a) * .35, -2.3 + Math.sin(a) * .08, .06); cx.fill(); }
    }
    cx.restore();
  };

  /* ---------- 3 × 3-as padlórács ---------- */
  R.racs = function (cx, x, y, sz, depth, lane, cel) {
    const c = sz / 3;
    cx.save();
    cx.fillStyle = 'rgba(20,12,6,.6)'; rr(cx, x - 6, y - 6, sz + 12, sz + 12, 10); cx.fill();
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) {
      const d = 1 - r, l = k - 1;
      const on = d === depth && l === lane, tgt = cel && cel[0] === d && cel[1] === l;
      cx.fillStyle = on ? '#f2c14e' : tgt ? 'rgba(124,252,154,.55)' : 'rgba(255,247,230,.13)';
      rr(cx, x + k * c + 2, y + r * c + 2, c - 4, c - 4, 5); cx.fill();
      if (tgt && !on) { cx.strokeStyle = '#7CFC9A'; cx.lineWidth = 2; cx.stroke(); }
    }
    cx.restore();
  };
})();
