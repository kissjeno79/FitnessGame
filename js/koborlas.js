/* Fitness Kalandor – kóborlás
   Haladás = helyben járás / futás. A hős helye az ösvényen két részből áll:
   G.z = alaphelyzet (ezt viszi előre a járás), plusz a 3 × 3-as rács: előre/hátra 1,2 m, oldalra egy sáv.
   Hátsó sávban helyben járva a hős hátrál. */
window.FK = window.FK || {};
(function () {
  const $ = id => document.getElementById(id);
  const M = FK.M, R = FK.R;
  const VERZIO = '18. verzió – kameraválasztás, remegésszűrő, pajzsütés-teszt';
  const D = 1.2;                  // egy valódi lépés előre/hátra ennyi méter a játékban
  const OKOL = 1.4;               // ökölharc hatótáv (m)
  const SAVNEV = { '-1': 'bal', '0': 'középső', '1': 'jobb' };
  const cv = $('game'), cx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1, mode = 'menu', G = null, last = 0;

  /* ---------- beállítások ---------- */
  const SKEY = 'fitnessKalandor.kaland.beall';
  const S = Object.assign({ quiet: false, sound: true, full: true, model: false, sens: 1, cam: 'user' }, (() => { try { return JSON.parse(localStorage.getItem(SKEY)) || {}; } catch (e) { return {}; } })());
  const saveS = () => { try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) { } };
  function applyS() { M.quiet = S.quiet; M.sens = S.sens; M.model = S.model ? 'full' : 'lite'; M.camFacing = S.cam; }

  /* ---------- hang ---------- */
  let AC = null;
  function ensureAudio() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } } if (AC && AC.state === 'suspended') AC.resume(); }
  function tone(f, d, type, vol, slide) {
    if (!S.sound || !AC) return;
    const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(vol || .12, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d);
  }
  const SND = {
    erme: () => { tone(988, .08, 'square', .06); setTimeout(() => tone(1318, .12, 'square', .06), 70); },
    fu: () => { tone(660, .12, 'triangle', .12); setTimeout(() => tone(880, .18, 'triangle', .12), 100); },
    ugras: () => tone(300, .2, 'sine', .1, 600),
    utes: () => tone(180, .1, 'square', .12, 90),
    talalt: () => tone(140, .25, 'sawtooth', .12, 60),
    kiter: () => tone(520, .12, 'triangle', .1, 780),
    lada: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, .15, 'triangle', .1), i * 90)),
    blokk: () => tone(220, .08, 'sine', .08),
    kesz: () => [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => tone(f, .2, 'triangle', .12), i * 120))
  };

  /* ---------- méret ---------- */
  function resize() {
    DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    R.resize(W, H);
  }
  addEventListener('resize', resize);

  /* ---------- pálya felépítése ---------- */
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function epit(pid) {
    const p = FK.Palyak[pid], q = FK.Kuldetesek[p.kuldetes];
    const ev = p.esemenyek.map((e, i) => Object.assign({ id: i, ok: false }, e));
    const hossz = Math.max(...ev.map(e => e.z)) + 4;
    const r = rng(p.dekor.seed || 1), dek = [];
    for (const side of [-1, 1]) {
      for (let z = -8; z < hossz + 60;) {
        z += 3 + r() * 5;
        const x = side * (4 + r() * 7);
        if (r() < p.dekor.fak * .6) dek.push({ z, x, t: 'fa', v: r() < .5 });
        else if (r() < p.dekor.bokrok) dek.push({ z, x: side * (3.4 + r() * 3), t: 'bokor' });
      }
      for (const [a, b] of p.dekor.kerites || []) for (let z = a; z <= b; z += 2.5) dek.push({ z, x: side * 3.3, t: 'oszlop' });
    }
    for (const e of ev) {
      if (e.tipus === 'orkok') { dek.push({ z: e.z + 6, x: -4.8, t: 'sator' }, { z: e.z + 9, x: 5.2, t: 'sator', c: '#7a4a2e' }, { z: e.z + 12, x: -6.5, t: 'sator', c: '#6a4a3a' }); }
      if (e.tipus === 'ermek') e.db = e.db || 3, e.got = new Array(e.db).fill(false);
    }
    dek.sort((a, b) => a.z - b.z);
    const h = FK.Hos.get();
    return {
      pid, p, q, ev, dek, hossz, hosAdat: h,
      z: 0, v: 0, dOff: 0, lx: 0, hpMax: h.elet, hp: h.elet, stam: 100,
      gold: 0, xp: 0, c: { fu: 0, orkok: 0, malom: 0, lada: 0 }, check: 0, t: 0,
      steps0: M.steps || 0, stats: { ugras: 0, kiter: 0, talalat: 0, hiba: 0, felvett: 0, aktiv: 0 },
      fight: null, fx: [], hint: '', cel: null, ugrasAnim: 0, hop: null, utes: null, seb: 0, lastJump: -1e9, phase: 0, noPause: 0,
      backT: 0, malomMsgT: 0
    };
  }
  const eff = () => G.z + G.dOff * D;
  function fx(txt, col, big) { G.fx.push({ txt, col: col || '#fff7e6', t: 0, big }); if (G.fx.length > 4) G.fx.shift(); }

  /* ---------- mozgásesemények ---------- */
  const villan = { ugras: 0, L: 0, R: 0, pajzs: 0, pajzsTxt: '' };
  M.on('shield', d => { villan.pajzs = performance.now(); villan.pajzsTxt = (d.hand === 'L' ? 'BAL' : 'JOBB') + (d.eros ? ' · ERŐS' : ' · gyenge (a kar nem vízszintes)'); tone(d.eros ? 260 : 200, .15, 'square', .1, 120); });
  M.on('jump', () => { villan.ugras = performance.now(); });
  M.on('punch', d => { villan[d.hand] = performance.now(); });
  M.on('jump', now => {
    if (mode !== 'play' || !G) return;
    G.lastJump = now; G.stats.ugras++; G.ugrasAnim = .001; SND.ugras();
    if (G.fight) return;
    for (const e of G.ev) {
      if ((e.tipus === 'kerites' || e.tipus === 'arok') && !e.ok) {
        const d = e.z - eff();
        if (d > .1 && d < 3.4) { e.ok = true; G.hop = { cel: e.z + 1.3, t: 0 }; fx(e.tipus === 'arok' ? 'Átugrottad az árkot!' : 'Átugrottad a kerítést!', '#7CFC9A'); }
      }
    }
  });
  M.on('punch', d => {
    if (mode !== 'play' || !G) return;
    G.utes = { kez: d.hand, t: 0 };
    if (G.fight) utes(d.hand);
  });
  M.on('handsUp', () => {
    if (mode === 'play' && G && G.t > G.noPause) pause();
    else if (mode === 'pause') resume();
    else if (mode === 'intro') startPlay();
    else if (mode === 'end' || mode === 'dead') $(mode === 'end' ? 'bEndAgain' : 'bRevive').click();
  });
  M.on('hips', () => { if (mode === 'play' && G) pause(); });

  /* ---------- harc ---------- */
  function harcIndul(e) {
    G.fight = { e, sor: e.lista.slice(), cur: null, zLock: e.z - 3.2, wait: 1.2, legyozve: 0 };
    G.z = G.fight.zLock; G.v = 0;
    fx('Portyázó orkok!', '#ffb36b', true);
    tone(200, .4, 'sawtooth', .1, 120);
  }
  function orkJon(f) {
    const tip = f.sor.shift(), d = FK.Ellenfelek[tip];
    const lane = [-1, 0, 1][Math.floor(Math.random() * 3)];
    f.cur = { tip, d, hp: d.hp, lane, x: lane * R.SAV, z: f.zLock + 12, st: f.zLock + 2.0, all: 'jon', tt: 0, t: 0, tele: null, p: 0, hatul: 0, tamadas: 0 };
  }
  function utes(kez) {
    const f = G.fight, o = f && f.cur, s = M.st;
    if (!o || o.all === 'jon' || o.all === 'le') return;
    const dz = o.z - eff();
    if (s.lane !== o.lane) { G.stats.hiba++; fx('Rossz sáv – lépj az ork elé!', '#ffb36b'); return; }
    if (dz > OKOL) { G.stats.hiba++; fx('Túl messze – lépj előre!', '#ffb36b'); return; }
    SND.utes(); G.stats.talalat++;
    if (o.all === 'keszul') fx('Megszakítottad a támadást!', '#7CFC9A');
    o.hp--; o.tele = null;
    if (o.hp <= 0) {
      o.all = 'le'; o.p = 0; f.legyozve++; G.c.orkok++; G.xp += o.d.xp; G.gold += o.d.arany;
      fx(`${o.d.nev} elfutott! +${o.d.xp} XP`, '#f2c14e', true);
    } else { o.all = 'kabult'; o.tt = .45; }
  }
  function orkUt(o) {
    const s = M.st, dz = o.z - eff(), typ = o.tele.tipus, now = performance.now();
    let kit = null;
    if (dz > 2.6) kit = 'Hátraléptél!';
    else if (s.lane !== o.lane) kit = 'Félreléptél!';
    else if (typ === 'magas' && s.duck) kit = 'Alábújtál!';
    else if (typ === 'sopres' && (s.air || now - G.lastJump < 650)) kit = 'Átugrottad!';
    if (kit) { G.stats.kiter++; SND.kiter(); fx(kit, '#7CFC9A'); }
    else {
      const dmg = 12; G.hp -= dmg; G.seb = .5; SND.talalt();
      fx(typ === 'magas' ? 'Eltalált! Magasnál guggolj vagy lépj hátra' : 'Eltalált! Söprésnél ugorj vagy lépj hátra', '#ff7a6b');
      if (G.hp <= 0) halal();
    }
  }
  function harcFrissit(dt) {
    const f = G.fight, s = M.st;
    G.z = f.zLock; G.v = 0;
    if (!f.cur) {
      f.wait -= dt;
      if (f.wait <= 0) { if (f.sor.length) orkJon(f); else { f.e.ok = true; G.fight = null; fx('Elűzted az orkokat!', '#f2c14e', true); SND.kesz(); return; } }
      G.hint = 'Készülj! Jön a következő ork'; G.cel = null; return;
    }
    const o = f.cur; o.t += dt;
    o.x += (o.lane * R.SAV - o.x) * Math.min(1, dt * 6);
    switch (o.all) {
      case 'jon': o.z -= 3.2 * dt; if (o.z <= o.st) { o.z = o.st; o.all = 'all'; o.tt = .9 + Math.random() * .6; } break;
      case 'all':
        o.tt -= dt;
        if (s.depth === -1) o.hatul += dt; else o.hatul = 0;
        if (o.hatul > 1.3 && o.st > f.zLock + 1) { o.st = f.zLock + .9; o.hatul = 0; fx('Az ork utánad jön!', '#ffb36b'); }
        if (o.z > o.st) o.z = Math.max(o.st, o.z - 2.5 * dt);
        if (o.tt <= 0) {
          if (o.tamadas > 0 && Math.random() < .3) { o.lane = [-1, 0, 1].filter(l => l !== o.lane)[Math.random() < .5 ? 0 : 1]; fx('Az ork oldalra lépett!', '#ffb36b'); o.tt = .7; break; }
          const tp = o.d.tamad[Math.floor(Math.random() * o.d.tamad.length)];
          o.all = 'keszul'; o.ttMax = o.tt = 1.5; o.tele = { tipus: tp, p: 0 }; o.tamadas++;
        }
        break;
      case 'keszul': o.tt -= dt; o.tele.p = 1 - o.tt / o.ttMax; if (o.tt <= 0) { orkUt(o); o.all = 'ut'; o.ut_tipus = o.tele.tipus; o.tele = null; o.tt = .3; } break;
      case 'ut': o.tt -= dt; if (o.tt <= 0) { o.all = 'vissza'; o.tt = .5; o.st = f.zLock + 2.0; } break;
      case 'vissza': o.tt -= dt; if (o.z < o.st) o.z = Math.min(o.st, o.z + 2 * dt); if (o.tt <= 0) { o.all = 'all'; o.tt = 1 + Math.random() * .8; } break;
      case 'kabult': o.tt -= dt; if (o.tt <= 0) { o.all = 'all'; o.tt = .5; } break;
      case 'le': o.p += dt / 1.1; if (o.p >= 1) { f.cur = null; f.wait = .8; } break;
    }
    // az ork nem kerülhet a hős mellé vagy mögé: ha előrelépsz, hátrébb szorul
    if (o.all !== 'jon' && o.all !== 'le') o.z = Math.max(o.z, eff() + .8);
    // tanács és célmező
    const dz = o.z - eff();
    if (o.all === 'le') { G.hint = 'Szép volt!'; G.cel = null; }
    else if (o.all === 'keszul') {
      G.hint = o.tele.tipus === 'magas' ? 'MAGAS CSAPÁS jön: guggolj, lépj hátra vagy félre!' : 'SÖPRÉS jön: ugorj, lépj hátra vagy félre!';
      G.cel = [-1, s.lane];
    } else if (o.all === 'jon') { G.hint = `${o.d.nev} közeledik a ${SAVNEV[o.lane]} sávban`; G.cel = [1, o.lane]; }
    else if (s.lane !== o.lane) { G.hint = `Az ork a ${SAVNEV[o.lane]} sávban van – lépj elé!`; G.cel = [1, o.lane]; }
    else if (dz > OKOL) { G.hint = 'Lépj előre, hogy elérd, és üss!'; G.cel = [1, o.lane]; }
    else { G.hint = 'Üss! Bal vagy jobb kézzel'; G.cel = null; }
  }

  /* ---------- haladás az ösvényen ---------- */
  function utFrissit(dt) {
    const s = M.st, moving = s.move !== 'all';
    let target = 0;
    if (moving && !s.duck && !s.bend) {
      if (s.depth === -1) target = -1.5;
      else target = (s.move === 'fut' && G.stam > 5) ? 4.3 : 2.2;
    }
    const ag = G.ev.find(e => e.tipus === 'ag' && !e.ok && eff() > e.z - 1.6 && eff() < e.z + .8);
    if (ag && s.duck) target = 1.6;
    G.v += (target - G.v) * Math.min(1, dt * (target === 0 ? 6 : 3));
    let nz = G.z + G.v * dt;
    if (G.hop) { G.hop.t += dt; nz = Math.max(nz, G.z + Math.max(0, G.hop.cel - eff()) * Math.min(1, dt * 5)); if (G.hop.t > .7) G.hop = null; }
    nz = Math.max(0, nz);
    // akadályok – csak előre fogják meg a hőst
    let blk = null;
    const E = eff();
    for (const e of G.ev) {
      if (e.z < G.z - 8 || e.z > G.z + 10) continue;
      let lim = null, msg = null;
      switch (e.tipus) {
        case 'kerites': case 'arok': if (!e.ok) { lim = e.z - .7 - G.dOff * D; msg = e.tipus === 'arok' ? 'Árok! Ugorj át rajta!' : 'Kerítés! Ugorj át rajta!'; } break;
        case 'bala':
          if (!e.ok && E > e.z + .7) e.ok = true;
          if (!e.ok && s.lane === e.sav && E < e.z - .4) { lim = e.z - .8 - G.dOff * D; msg = 'Szénabála! Lépj oldalra, a másik sávba!'; }
          break;
        case 'ag':
          if (!e.ok && E > e.z + .5) e.ok = true;
          if (!e.ok && !s.duck && E < e.z - .2) { lim = e.z - .7 - G.dOff * D; msg = 'Alacsony ág! Guggolj le, és bújj át alatta!'; }
          break;
        case 'lada': if (!e.nyitva && s.lane === e.sav) { lim = e.z - 1.75; msg = null; } break;
        case 'orkok': if (!e.ok) { lim = e.z - 3.2; if (nz >= lim - .05) { harcIndul(e); return; } } break;
        case 'malom': if (!e.ok) { lim = e.z - 2.4; } break;
      }
      if (lim !== null && nz > lim) { nz = lim; if (msg && !blk) blk = { e, msg }; if (G.v > 0) G.v = 0; }
    }
    G.z = nz;
    const E2 = eff();
    // érmék, gyógyfű, láda, tábortűz, malom
    G.hint = ''; G.cel = null;
    let tanacs = null, tcel = null;
    for (const e of G.ev) {
      const d = e.z - E2;
      if (d < -12 || d > 14) continue;
      if (e.tipus === 'ermek') {
        for (let i = 0; i < e.db; i++) if (!e.got[i] && s.lane === e.sav && Math.abs(e.z + i * 1.4 - E2) < .7) { e.got[i] = true; G.gold++; SND.erme(); }
        if (!tanacs && d > 1 && d < 9 && s.lane !== e.sav && e.got.includes(false)) { tanacs = `Érmék a ${SAVNEV[e.sav]} sávban – lépj oda!`; tcel = [s.depth, e.sav]; }
      }
      if (e.tipus === 'fu' && !e.got) {
        const kozel = s.lane === e.sav && Math.abs(d) < 1.2;
        e.kozel = kozel;
        if (kozel && s.bend && s.reach) { e.hold = (e.hold || 0) + dt; if (e.hold > .4) { e.got = true; G.c.fu++; G.stats.felvett++; SND.fu(); fx(`Gyógyfű! (${G.c.fu}/3)`, '#7CFC9A', true); } }
        else e.hold = 0;
        if (!e.got) {
          if (kozel) { tanacs = 'Itt a gyógyfű: állj meg, és hajolj le érte!'; tcel = null; }
          else if (d > -1.2 && d < 7 && !tanacs) { tanacs = `Gyógyfű a ${SAVNEV[e.sav]} sávban – menj oda, és hajolj le érte!`; tcel = [s.depth, e.sav]; }
          else if (d <= -1.2 && d > -10 && !tanacs) { tanacs = 'Lemaradt a gyógyfű! Lépj hátra, és járj helyben: visszafelé mész'; tcel = [-1, s.lane]; }
        }
      }
      if (e.tipus === 'lada' && !e.nyitva && s.lane === e.sav && G.z >= e.z - 1.8) {
        const kozel = e.z - E2 < 1.1;
        if (!kozel) { tanacs = 'Láda! Lépj előre hozzá'; tcel = [1, e.sav]; }
        else if (!e.lehajolt) { tanacs = 'Hajolj le a ládához!'; if (s.bend) e.lehajolt = true; }
        else { tanacs = 'Most emeld fel a két kezed: kinyitod!'; if (s.up) { e.nyitva = true; G.gold += 25; G.c.lada++; SND.lada(); fx('Kincs! +25 arany', '#f2c14e', true); G.noPause = G.t + 3; } }
      } else if (e.tipus === 'lada' && !e.nyitva && d > 0 && d < 8 && !tanacs) { tanacs = `Láda a ${SAVNEV[e.sav]} sávban!`; tcel = [s.depth, e.sav]; }
      if (e.tipus === 'tabortuz' && Math.abs(d) < 3.5) {
        if (!e.ok) { e.ok = true; G.check = e.z - 3; fx('Pihenőhely – mentési pont', '#f2c14e'); }
        if (!moving) { G.stam = Math.min(100, G.stam + 25 * dt); G.hp = Math.min(G.hpMax, G.hp + 10 * dt); if (!tanacs) tanacs = 'Pihensz a tűznél: lélegezz mélyeket'; }
        else if (!tanacs && (G.stam < 90 || G.hp < G.hpMax)) tanacs = 'Állj meg a tűznél, és pihenj!';
      }
      if (e.tipus === 'malom' && !e.ok && G.z >= e.z - 2.5) {
        const hiany = Math.max(0, 3 - G.c.fu);
        if (!hiany && G.c.orkok >= 3) { e.ok = true; G.c.malom = 1; vege(); return; }
        tanacs = `A molnár: „Még ${hiany} gyógyfű kell!” Lépj hátra, és járj helyben, hogy visszamenj érte`; tcel = [-1, s.lane];
      }
    }
    if (blk) { G.hint = blk.msg; G.cel = blk.e.tipus === 'bala' ? [s.depth, s.lane === 0 ? 1 : 0] : null; }
    else if (tanacs) { G.hint = tanacs; G.cel = tcel; }
    else if (!moving) { G.hint = G.z < 3 ? 'Járj helyben az induláshoz! Ha futsz, gyorsabban haladsz' : 'Járj helyben a haladáshoz'; }
    else if (s.depth === -1) G.hint = 'Hátrálsz – lépj vissza középre az előremenéshez';
    // állóképesség
    if (G.v > 3) G.stam = Math.max(0, G.stam - 9 * dt); else G.stam = Math.min(100, G.stam + (moving ? 2 : 5) * dt);
  }

  function frissit(dt, now) {
    const s = M.st;
    G.t += dt;
    G.dOff += (s.depth - G.dOff) * Math.min(1, dt * 7);
    G.lx += (s.lane * R.SAV - G.lx) * Math.min(1, dt * 7);
    if (s.move !== 'all') { G.phase += dt * (s.move === 'fut' ? 11 : 7); G.stats.aktiv += dt; }
    else G.phase += (Math.round(G.phase / Math.PI) * Math.PI - G.phase) * Math.min(1, dt * 8);
    if (G.ugrasAnim) { G.ugrasAnim += dt / .55; if (G.ugrasAnim >= 1) G.ugrasAnim = 0; }
    if (G.utes) { G.utes.t += dt / .3; if (G.utes.t >= 1) G.utes = null; }
    if (G.seb > 0) G.seb -= dt;
    for (const f of G.fx) f.t += dt; G.fx = G.fx.filter(f => f.t < 2.2);
    if (G.fight) harcFrissit(dt); else utFrissit(dt);
  }

  /* ---------- rajzolás ---------- */
  function rajzol(now) {
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const t = now / 1000;
    if (!G) { menuHatter(t); return; }
    const pal = G.p.szinek;
    R.V.camZ = G.z - R.V.back;
    R.sky(cx, pal, G.z, t);
    R.ground(cx, pal, G.ev.filter(e => e.tipus === 'arok').map(e => e.z));
    const lst = [], zMin = R.V.camZ + .5, zMax = R.V.camZ + 90;
    for (const d of G.dek) if (d.z > zMin && d.z < zMax) lst.push({ z: d.z, x: d.x, f: c => d.t === 'fa' ? R.fa(c, d.v) : d.t === 'bokor' ? R.bokor(c) : d.t === 'sator' ? R.sator(c, d.c) : R.oszlop(c) });
    for (const e of G.ev) {
      if (e.z < zMin - 1 || e.z > zMax) continue;
      const x = (e.sav || 0) * R.SAV;
      switch (e.tipus) {
        case 'tabla': lst.push({ z: e.z, x: -3.6, f: (c, P) => R.tabla(c, e.szoveg, P.s) }); break;
        case 'ermek': for (let i = 0; i < e.db; i++) if (!e.got[i]) lst.push({ z: e.z + i * 1.4, x, f: c => R.erme(c, t + i * .3) }); break;
        case 'bala': lst.push({ z: e.z, x, f: c => R.bala(c) }); break;
        case 'kerites': lst.push({ z: e.z, x: 0, f: c => R.kerites(c) }); break;
        case 'ag': lst.push({ z: e.z, x: 0, f: c => R.ag(c) }); break;
        case 'fu': if (!e.got) lst.push({ z: e.z, x, f: c => R.fu(c, t, e.kozel) }); break;
        case 'lada': lst.push({ z: e.z, x, f: c => R.lada(c, t, e.nyitva) }); break;
        case 'tabortuz': lst.push({ z: e.z, x: -3.8, f: c => R.tabortuz(c, t) }); break;
        case 'malom': lst.push({ z: e.z + 6, x: 5.5, f: c => R.malom(c, t) }); lst.push({ z: e.z, x: 2.4, f: c => R.molnar(c, t) }); break;
      }
    }
    const o = G.fight && G.fight.cur;
    if (o) lst.push({ z: o.z, x: o.x, f: c => R.ork(c, { e: o.d, all: o.all, t: o.t, tele: o.tele, p: o.p, ut: o.all === 'ut', ut_tipus: o.ut_tipus }) });
    const s = M.st;
    lst.push({ z: eff(), x: G.lx, hos: true, f: c => R.hos(c, { fazis: G.phase, guggol: s.duck, hajol: s.bend, ugras: G.ugrasAnim, fel: s.up, utes: G.utes && { kez: G.utes.kez, p: G.utes.t }, mozog: s.move !== 'all', seb: G.seb > 0 ? G.seb : 0 }) });
    lst.sort((a, b) => b.z - a.z);
    for (const d of lst) { const P = R.proj(d.x, 0, d.z); if (P && P.s > 1.2) R.at(cx, P, c => d.f(c, P)); }
    // támadásjelző az ork fölött
    if (o && o.tele) {
      const P = R.proj(o.x, 2.6, o.z);
      if (P) {
        const r = Math.max(18, P.s * .35), col = o.tele.tipus === 'magas' ? '#ff6b5b' : '#ffb347';
        cx.lineWidth = 5; cx.strokeStyle = 'rgba(0,0,0,.4)'; cx.beginPath(); cx.arc(P.x, P.y, r, 0, Math.PI * 2); cx.stroke();
        cx.strokeStyle = col; cx.beginPath(); cx.arc(P.x, P.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * o.tele.p); cx.stroke();
        cx.fillStyle = col; cx.font = `800 ${Math.round(r * .9)}px system-ui`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
        cx.fillText(o.tele.tipus === 'magas' ? '▲' : '▼', P.x, P.y + 1);
        cx.font = `800 ${Math.round(Math.max(13, r * .5))}px Alegreya Sans, system-ui`;
        cx.fillText(o.tele.tipus === 'magas' ? 'MAGAS' : 'SÖPRÉS', P.x, P.y - r - 12); cx.textBaseline = 'alphabetic';
      }
    }
    if (o && o.all !== 'le') {
      const P = R.proj(o.x, 2.35, o.z);
      if (P) { const w = Math.max(40, P.s * .9); cx.fillStyle = 'rgba(0,0,0,.5)'; cx.fillRect(P.x - w / 2, P.y, w, 7); cx.fillStyle = '#e0533f'; cx.fillRect(P.x - w / 2 + 1, P.y + 1, (w - 2) * o.hp / o.d.hp, 5); }
    }
    hud(t);
  }

  function panel(x, y, w, h, r) { cx.fillStyle = 'rgba(30,19,12,.78)'; cx.beginPath(); cx.roundRect ? cx.roundRect(x, y, w, h, r || 12) : cx.rect(x, y, w, h); cx.fill(); }
  function bar(x, y, w, h, v, col, label) {
    cx.fillStyle = 'rgba(0,0,0,.5)'; cx.fillRect(x, y, w, h);
    cx.fillStyle = col; cx.fillRect(x + 2, y + 2, Math.max(0, (w - 4) * v), h - 4);
    cx.fillStyle = '#fff7e6'; cx.font = `700 ${Math.round(h * .62)}px Alegreya Sans, system-ui`; cx.textAlign = 'left'; cx.fillText(label, x + 6, y + h * .72);
  }
  function hud(t) {
    const port = W < H, u = Math.max(port ? .78 : .62, Math.min(1.25, Math.min(W, H) / 640)), s = M.st, m = 12;
    // küldetés
    const q = G.q, fs = Math.round(15 * u);
    const qw = Math.min(W * (port ? .56 : .42), 300 * u), qh = (34 + q.celok.length * 22) * u;
    panel(m, m, qw, qh);
    cx.fillStyle = '#f2c14e'; cx.font = `800 ${Math.round(16 * u)}px Cinzel, serif`; cx.textAlign = 'left'; cx.fillText(q.cim, m + 12, m + 24 * u, qw - 20);
    cx.font = `700 ${fs}px Alegreya Sans, system-ui`;
    q.celok.forEach((c, i) => {
      const n = Math.min(c.kell, G.c[c.id] || 0), ok = n >= c.kell;
      cx.fillStyle = ok ? '#7CFC9A' : '#fff7e6';
      cx.fillText(`${ok ? '✓' : '•'} ${c.szoveg}${c.kell > 1 ? ` ${n}/${c.kell}` : ''}`, m + 12, m + (46 + i * 22) * u, qw - 20);
    });
    // élet, állóképesség, arany
    const bw = Math.min(W * (port ? .38 : .3), 230 * u), bx = W - m - bw, bh = Math.round(20 * u);
    bar(bx, m, bw, bh, G.hp / G.hpMax, '#d9493a', `Életerő ${Math.ceil(G.hp)}`);
    bar(bx, m + bh + 5, bw, bh, G.stam / 100, '#4aa3df', `Állóképesség ${Math.round(G.stam)}`);
    panel(bx, m + 2 * bh + 10, bw, bh + 4, 8);
    cx.fillStyle = '#f2c14e'; cx.font = `800 ${Math.round(14 * u)}px Alegreya Sans, system-ui`; cx.textAlign = 'left';
    cx.fillText(`● ${G.gold} arany   ★ ${G.xp} XP`, bx + 8, m + 3 * bh + 8);
    // haladás
    const px = m + qw + 16, pw = bx - px - 16;
    if (pw > 80) {
      const py = m + 8;
      cx.fillStyle = 'rgba(0,0,0,.45)'; cx.fillRect(px, py, pw, 8);
      cx.fillStyle = '#f2c14e'; cx.fillRect(px, py, pw * Math.min(1, eff() / G.hossz), 8);
      for (const e of G.ev) {
        const ic = { tabortuz: '🔥', orkok: '⚔', malom: '⌂', lada: '▣' }[e.tipus]; if (!ic) continue;
        cx.fillStyle = '#fff7e6'; cx.font = `${Math.round(13 * u)}px system-ui`; cx.textAlign = 'center'; cx.fillText(ic, px + pw * e.z / G.hossz, py + 26 * u);
      }
    }
    // padlórács
    const gs = Math.round(96 * u), gx = m + 6, gy = H - gs - m - 26 * u;
    R.racs(cx, gx, gy, gs, s.depth, s.lane, G.cel);
    cx.fillStyle = '#fff7e6'; cx.font = `700 ${Math.round(12 * u)}px Alegreya Sans, system-ui`; cx.textAlign = 'center';
    cx.fillText('kamera ↑', gx + gs / 2, gy - 10);
    const mv = s.depth === -1 && s.move !== 'all' && !G.fight ? 'Hátrál' : { all: 'Áll', jar: 'Séta', fut: 'Futás' }[s.move];
    cx.fillText(`${mv} · ${s.cad.toFixed(1)} lépés/mp`, gx + gs / 2, gy + gs + 20 * u);
    // kamerakép
    const cw = Math.round(150 * u), ch = Math.round(cw * .75);
    M.drawPreview(cx, W - cw - m, H - ch - m, cw, ch);
    if (!s.body && M.input === 'cam') { cx.fillStyle = '#ff8a65'; cx.font = `800 ${Math.round(13 * u)}px system-ui`; cx.textAlign = 'center'; cx.fillText('Nem látlak teljesen!', W - cw / 2 - m, H - ch - m - 8); }
    // tanács
    if (G.hint) {
      cx.font = `800 ${Math.round(20 * u)}px Alegreya Sans, system-ui`;
      const tw = Math.min(port ? W - 24 : W - 2 * (gs + 40), cx.measureText(G.hint).width + 36);
      const hx = W / 2 - tw / 2, hy = port ? gy - 70 * u : H - m - 46 * u;
      panel(hx, hy, tw, 40 * u, 20 * u);
      cx.fillStyle = '#fff7e6'; cx.textAlign = 'center'; cx.fillText(G.hint, W / 2, hy + 27 * u, tw - 20);
    }
    // felugró szövegek
    G.fx.forEach((f, i) => {
      const a = Math.min(1, (2.2 - f.t) * 2), y = H * .3 - f.t * 18 + i * 34 * u;
      cx.globalAlpha = Math.max(0, a); cx.font = `900 ${Math.round((f.big ? 30 : 22) * u)}px Alegreya Sans, system-ui`; cx.textAlign = 'center';
      cx.lineWidth = 5; cx.strokeStyle = 'rgba(0,0,0,.6)'; cx.strokeText(f.txt, W / 2, y); cx.fillStyle = f.col; cx.fillText(f.txt, W / 2, y);
      cx.globalAlpha = 1;
    });
    // kézjel kijelző
    const gp = M.gestureProgress(), pr = Math.max(gp.up, gp.hips);
    if (pr > 0) {
      cx.lineWidth = 8; cx.strokeStyle = '#f2c14e'; cx.beginPath(); cx.arc(W / 2, H * .5, 40 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pr); cx.stroke();
      cx.fillStyle = '#fff7e6'; cx.font = `800 ${Math.round(14 * u)}px system-ui`; cx.textAlign = 'center'; cx.fillText('Szünet…', W / 2, H * .5 + 5);
    }
  }

  function menuHatter(t) {
    const pal = FK.Palyak.zoldhalom.szinek;
    R.V.camZ = t * 2 - R.V.back; R.sky(cx, pal, t * 2, t); R.ground(cx, pal, []);
  }

  function kalibRajz(now) {
    const t = now / 1000;
    menuHatter(0);
    cx.fillStyle = 'rgba(15,9,5,.55)'; cx.fillRect(0, 0, W, H);
    const port = W < H, u = Math.max(port ? .85 : .7, Math.min(1.25, Math.min(W, H) / 640));
    const st = M.calState(), step = st.step;
    const cw = port ? W * .8 : Math.min(W * .42, 460), ch = cw * .75;
    const cxp = port ? (W - cw) / 2 : W * .06, cyp = port ? H * .3 : (H - ch) / 2;
    M.drawPreview(cx, cxp, cyp, cw, ch);
    const tx = port ? W / 2 : W * .06 + cw + (W - W * .06 - cw) / 2, ty = port ? H * .08 : H * .25;
    cx.textAlign = 'center';
    cx.fillStyle = '#f2c14e'; cx.font = `800 ${Math.round(15 * u)}px Cinzel, serif`; cx.fillText(`Kalibrálás ${Math.min(st.i + 1, 6)}/6`, tx, ty);
    cx.fillStyle = '#fff7e6'; cx.font = `900 ${Math.round(28 * u)}px Alegreya Sans, system-ui`; cx.fillText(step.t, tx, ty + 38 * u);
    cx.font = `600 ${Math.round(17 * u)}px Alegreya Sans, system-ui`; cx.fillText(step.s, tx, ty + 64 * u);
    const gs = 120 * u, gx = port ? W / 2 - gs / 2 : tx - gs / 2, gy = port ? cyp + ch + 44 * u : ty + 112 * u;
    R.racs(cx, gx, gy, gs, 9, 9, step.cell);
    cx.font = `600 ${Math.round(12 * u)}px system-ui`; cx.fillStyle = '#fff7e6'; cx.fillText('kamera ↑', gx + gs / 2, gy - 12);
    cx.fillStyle = 'rgba(0,0,0,.5)'; cx.fillRect(gx - 20, gy + gs + 22 * u, gs + 40, 10);
    cx.fillStyle = '#7CFC9A'; cx.fillRect(gx - 20, gy + gs + 22 * u, (gs + 40) * Math.min(1, st.prog), 10);
    cx.fillStyle = M.msg && /nem|kicsit|kihagy/i.test(M.msg) ? '#ffb36b' : '#fff7e6';
    cx.font = `700 ${Math.round(16 * u)}px Alegreya Sans, system-ui`; cx.fillText(M.st.body ? (M.msg || '') : 'Állj a kamera elé, 2–3 méterre, hogy tetőtől talpig láthassalak', tx, gy + gs + 58 * u, port ? W * .9 : W * .45);
  }

  /* ---------- mozgásteszt ---------- */
  function tesztRajz(now) {
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    menuHatter(0);
    cx.fillStyle = 'rgba(15,9,5,.72)'; cx.fillRect(0, 0, W, H);
    const port = W < H, u = Math.max(port ? .8 : .7, Math.min(1.25, Math.min(W, H) / 640)), s = M.st;
    const cw = port ? W * .9 : Math.min(W * .45, 520), ch = cw * .75;
    const px = port ? (W - cw) / 2 : 24, py = port ? 16 : (H - ch) / 2 - 30;
    M.drawPreview(cx, px, py, cw, ch);
    const lx = port ? 20 : px + cw + 30, ly = port ? py + ch + 24 : 40;
    cx.textAlign = 'left'; cx.fillStyle = '#f2c14e'; cx.font = `800 ${Math.round(20 * u)}px Cinzel, serif`; cx.fillText('Mozgásteszt', lx, ly + 10);
    const gs = 100 * u;
    R.racs(cx, lx + 6, ly + 52, gs, s.depth, s.lane, null);
    cx.fillStyle = '#fff7e6'; cx.font = `600 ${Math.round(12 * u)}px system-ui`; cx.textAlign = 'center'; cx.fillText('kamera ↑', lx + 6 + gs / 2, ly + 40);
    const fl = t => now - t < 900;
    const sor = [
      ['Haladás', { all: 'áll', jar: 'SÉTA', fut: 'FUTÁS' }[s.move] + ` · ${s.cad.toFixed(1)}/mp · ${M.steps || 0} lépés`, s.move !== 'all'],
      ['Ugrás', fl(villan.ugras) ? 'UGRÁS!' : '–', fl(villan.ugras)],
      ['Guggolás', s.duck ? 'GUGGOLSZ' : '–', s.duck],
      ['Lehajlás', s.bend ? (s.reach ? 'LEHAJOLSZ, kéz lent' : 'LEHAJOLSZ') : '–', s.bend],
      ['Ütés', (fl(villan.L) ? 'BAL ' : '') + (fl(villan.R) ? 'JOBB' : '') || '–', fl(villan.L) || fl(villan.R)],
      ['Vállemelés', s.vallL || s.vallR ? (s.vallL ? 'BAL ' : '') + (s.vallR ? 'JOBB' : '') : '–', s.vallL || s.vallR],
      ['Pajzsütés', fl(villan.pajzs) ? villan.pajzsTxt : '–', fl(villan.pajzs)],
      ['Két kéz fent', s.up ? 'IGEN' : '–', s.up],
      ['Kezek csípőn', s.hips ? 'IGEN' : '–', s.hips]];
    const tx = lx + gs + 30 * u, fs = Math.round(16 * u);
    sor.forEach(([n, v, on], i) => {
      const y = ly + 66 + i * 26 * u;
      cx.textAlign = 'left'; cx.font = `700 ${fs}px Alegreya Sans, system-ui`;
      cx.fillStyle = 'rgba(255,247,230,.7)'; cx.fillText(n, port ? lx + gs + 16 : tx, y);
      cx.fillStyle = on ? '#7CFC9A' : '#fff7e6'; cx.font = `800 ${fs}px Alegreya Sans, system-ui`;
      cx.fillText(v, (port ? lx + gs + 16 : tx) + (port ? 112 : 115) * u, y, port ? W - lx - gs - 16 - 112 * u - 8 : W - tx - 125 * u);
    });
    const r = M.raw || {}, f2 = v => v == null ? '–' : v.toFixed(2);
    cx.fillStyle = 'rgba(255,247,230,.65)'; cx.font = `600 ${Math.round(13 * u)}px system-ui`; cx.textAlign = 'left';
    const ry = ly + 66 + sor.length * 26 * u + 14;
    cx.fillText(`oldal ${f2(r.lat)}  (határ ${f2(r.tL)} / ${f2(r.tR)})`, lx, ry);
    cx.fillText(`előre-hátra ${f2(r.dz)}  (határ ${f2(r.tB)} / ${f2(r.tF)}, mérés: ${M.melysegMod || '–'})   térd ${f2(r.kd)}`, lx, ry + 20 * u);
    cx.fillText(`${M.camInfo || 'billentyűk'} · ${M.input === 'cam' ? (M.fps || 0) + ' kép/mp' : ''}${(M.fps || 99) < 15 && M.input === 'cam' ? ' – kevés, a gyors mozdulatok elveszhetnek' : ''}`, lx, ry + 40 * u);
    if (M.kameraFigy) { cx.fillStyle = '#ffb36b'; cx.fillText('Figyelem: ' + M.kameraFigy, lx, ry + 60 * u); cx.fillStyle = 'rgba(255,247,230,.65)'; }
    cx.fillText(`${M.camInfo || 'billentyűk'} · ${M.input === 'cam' ? (M.fps || 0) + ' kép/mp' : ''}${(M.fps || 99) < 15 && M.input === 'cam' ? ' – kevés, a gyors mozdulatok elveszhetnek' : ''}`, lx, ry + 40 * u);
    if (M.kameraFigy) { cx.fillStyle = '#ffb36b'; cx.fillText('Figyelem: ' + M.kameraFigy, lx, ry + 60 * u); cx.fillStyle = 'rgba(255,247,230,.65)'; }
    if (!s.body && M.input === 'cam') { cx.fillStyle = '#ff8a65'; cx.font = `800 ${fs}px system-ui`; cx.fillText('Nem látlak teljesen – állj 2–3 méterre', lx, ry + 86 * u); }
    else if (M.input === 'cam' && !s.feet) { cx.fillStyle = '#ffb36b'; cx.font = `800 ${fs}px system-ui`; cx.fillText('A lábad nem látszik – a járás és az ugrás így bizonytalan', lx, ry + 86 * u); }
  }

  /* ---------- képernyők ---------- */
  function show(id) { for (const o of document.querySelectorAll('.overlay,#tesztBar')) o.classList.toggle('on', o.id === id); }
  function heroLine() {
    const h = FK.Hos.get();
    $('heroLine').textContent = `${h.nev} · ${h.szint}. szint (${h.li.into}/${h.li.need} XP) · ${h.hos.gold} arany · Életerő ${h.elet}`;
    const k = FK.Hos.kaland();
    $('questDone').textContent = k.kesz && k.kesz.ut_a_malomhoz ? '✓ Az „Út a malomhoz” küldetést már teljesítetted – újra is játszhatod.' : '';
  }
  async function indit(input, teszt) {
    ensureAudio(); applyS(); tesztMod = !!teszt;
    if (S.full && document.documentElement.requestFullscreen && !document.fullscreenElement) { try { await document.documentElement.requestFullscreen(); } catch (e) { } }
    if (input === 'keys') { M.useKeys(); if (tesztMod) { mode = 'teszt'; show('tesztBar'); } else intro(); return; }
    $('err').textContent = '';
    try { if (!M.camOn || M.camStarted !== S.cam) { await M.start($('cam'), m => $('load').textContent = m); M.camStarted = S.cam; } }
    catch (e) { $('load').textContent = ''; $('err').textContent = e.message; return; }
    mode = 'calib'; show(''); M.startCalib();
  }
  M.on('calStep', () => tone(880, .12, 'triangle', .1));
  let recal = false, tesztMod = false;
  M.on('calibDone', () => {
    tone(660, .15, 'triangle', .1); setTimeout(() => tone(990, .2, 'triangle', .1), 120);
    if (tesztMod) { mode = 'teszt'; show('tesztBar'); }
    else if (recal && G) { recal = false; pause(); } else intro();
  });
  function intro() {
    G = epit('zoldhalom');
    const q = G.q;
    $('qGiver').textContent = q.ado + ':';
    $('qText').textContent = '„' + q.szoveg + '”';
    $('qGoals').innerHTML = q.celok.map(c => `<li>${c.szoveg}${c.kell > 1 ? ' (' + c.kell + ')' : ''}</li>`).join('');
    $('qReward').textContent = `Jutalom: ${q.jutalom.xp} XP és ${q.jutalom.arany} arany`;
    mode = 'intro'; show('intro');
  }
  function startPlay() { mode = 'play'; show(''); last = performance.now(); }
  function pause() { mode = 'pause'; show('pause'); }
  function resume() { mode = 'play'; show(''); last = performance.now(); }
  function halal() {
    mode = 'dead'; show('dead');
    tone(300, .6, 'sawtooth', .1, 80);
  }
  $('bRevive').onclick = () => {
    if (G.fight) { G.c.orkok -= G.fight.legyozve; G.fight.e.ok = false; G.fight = null; }
    G.z = G.check; G.v = 0; G.hp = G.hpMax; G.stam = 100; G.hop = null; fx('A gyógyító felsegített', '#7CFC9A');
    resume();
  };
  function vege() {
    const q = G.q, k = FK.Hos.kaland(), elso = !(k.kesz && k.kesz[G.p.kuldetes]);
    const jxp = elso ? q.jutalom.xp : Math.round(q.jutalom.xp / 3), jar = elso ? q.jutalom.arany : Math.round(q.jutalom.arany / 3);
    const xp = G.xp + jxp, arany = G.gold + jar, lepes = (M.steps || 0) - G.steps0;
    const r = FK.Hos.jutalom({ xp, arany, utes: G.stats.talalat, kiteres: G.stats.kiter, aktiv: Math.round(G.stats.aktiv) });
    k.kesz = k.kesz || {}; k.kesz[G.p.kuldetes] = true; k.legjobb = k.legjobb || {};
    const ido = Math.round(G.t); if (!k.legjobb[G.pid] || ido < k.legjobb[G.pid]) k.legjobb[G.pid] = ido;
    FK.Hos.kalandMent(k);
    SND.kesz();
    $('endText').textContent = '„' + q.vege + '”';
    const box = (l, v) => `<div class="stat"><span>${l}</span><strong>${v}</strong></div>`;
    $('endStats').innerHTML = [
      box('Idő', Math.floor(ido / 60) + ':' + String(ido % 60).padStart(2, '0')), box('Helyben lépés', lepes), box('Ugrás', G.stats.ugras),
      box('Kitérés', G.stats.kiter), box('Találat', G.stats.talalat), box('Hiba', G.stats.hiba), box('Felvett tárgy', G.stats.felvett + G.c.lada),
      box('Tapasztalat', '+' + xp), box('Arany', '+' + arany), box('Szint', r.szint + (r.szint > r.szintElotte ? ' ▲' : ''))
    ].join('');
    $('endNote').textContent = elso ? '' : 'Ismételt teljesítésért a küldetés jutalmának harmada jár.';
    mode = 'end'; show('end'); heroLine();
  }

  /* ---------- főciklus ---------- */
  function loop(now) {
    const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
    if (mode !== 'menu') M.update(now);
    if (mode === 'play' && G) frissit(dt, now);
    if (mode === 'calib') kalibRajz(now); else if (mode === 'teszt') tesztRajz(now); else rajzol(now);
    requestAnimationFrame(loop);
  }

  /* ---------- menü ---------- */
  function initUI() {
    $('ver').textContent = VERZIO;
    $('sQuiet').checked = S.quiet; $('sSound').checked = S.sound; $('sFull').checked = S.full; $('sModel').checked = S.model; $('sSens').value = S.sens;
    $('sQuiet').onchange = e => { S.quiet = e.target.checked; saveS(); };
    $('sSound').onchange = e => { S.sound = e.target.checked; saveS(); };
    $('sFull').onchange = e => { S.full = e.target.checked; saveS(); };
    $('sModel').onchange = e => { S.model = e.target.checked; saveS(); };
    $('sCam').value = S.cam; $('sCam').onchange = e => { S.cam = e.target.value; saveS(); applyS(); };
    $('sSens').oninput = e => { S.sens = parseFloat(e.target.value); saveS(); applyS(); };
    $('bCam').onclick = () => indit('cam');
    $('bKeys').onclick = () => indit('keys');
    $('bTest').onclick = () => indit('cam', true);
    $('tRecal').onclick = () => { if (M.input === 'cam') { mode = 'calib'; show(''); M.startCalib(); } };
    $('tPlay').onclick = () => { tesztMod = false; intro(); };
    $('tMenu').onclick = () => { tesztMod = false; mode = 'menu'; G = null; show('menu'); heroLine(); };
    $('bGo').onclick = startPlay;
    $('bResume').onclick = resume;
    $('bRecal').onclick = () => { if (M.input === 'cam') { recal = true; mode = 'calib'; show(''); M.startCalib(); } else resume(); };
    $('bQuit').onclick = $('bEndMenu').onclick = () => { mode = 'menu'; G = null; show('menu'); heroLine(); };
    $('bEndAgain').onclick = () => intro();
    heroLine(); applyS();
  }
  resize(); initUI(); show('menu');
  requestAnimationFrame(t => { last = t; loop(t); });
  FK.debug = { get G() { return G; }, get mode() { return mode; }, kalib: () => { mode = 'calib'; show(''); M.startCalib(); }, teszt: () => { M.useKeys(); tesztMod = true; mode = 'teszt'; show('tesztBar'); } };
})();
