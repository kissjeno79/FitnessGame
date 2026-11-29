/* Fitness Kalandor – mozgásfelismerés
   Kamera + MediaPipe testfelismerés, 5 pontos kalibrálás (közép, előre, hátra, balra, jobbra),
   3 × 3-as padlórács, helyben járás / futás, ugrás, guggolás, lehajlás, ütés, kézjelek.
   Billentyűs módban ugyanezt az állapotot a billentyűk állítják elő (teszteléshez). */
window.FK = window.FK || {};
(function () {
  const M = FK.M = {
    input: 'cam', camOn: false, calibrated: false, quiet: false, sens: 1, msg: '',
    st: { vallL: false, vallR: false, body: false, feet: false, knees: false, depth: 0, lane: 0, cad: 0, move: 'all',
          duck: false, bend: false, reach: false, up: false, hips: false, air: false, highKnee: false, wristsSeen: false },
    pose: null, video: null
  };
  const L = {};
  M.on = (ev, f) => { (L[ev] = L[ev] || []).push(f); };
  const emit = (ev, d) => { (L[ev] || []).forEach(f => { try { f(d); } catch (e) { console.error(e); } }); };

  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  /* ---------- kamera és felismerő ---------- */
  let landmarker = null, lastVT = -1, seenAt = 0;
  M.start = async function (video, onMsg) {
    M.video = video;
    const say = m => onMsg && onMsg(m);
    say('Kamera indítása…');
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw { name: 'NemTámogatott' };
      if (video.srcObject) { video.srcObject.getTracks().forEach(t => t.stop()); video.srcObject = null; }
      const fm = M.camFacing === 'environment' ? 'environment' : 'user';
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: fm }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      M.camInfo = (() => { const s = stream.getVideoTracks()[0].getSettings(); return (fm === 'environment' ? 'hátsó' : 'elülső') + ' kamera ' + (s.width || '?') + '×' + (s.height || '?'); })();
      video.srcObject = stream; await video.play();
    } catch (e) {
      throw new Error('Nem indult el a kamera. Engedélyezd a kamerát a böngészőben. A játékot a https-es GitHub-linkről nyisd meg. (' + (e.name || e) + ')');
    }
    if (landmarker) { M.input = 'cam'; M.camOn = true; say(''); return; }
    say('Mozgásfelismerő betöltése… (első alkalommal 10–30 másodperc)');
    try {
      const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
      let vision; try { vision = await import(V + '/vision_bundle.mjs'); } catch (e) { vision = await import(V + '/+esm'); }
      const fs = await vision.FilesetResolver.forVisionTasks(V + '/wasm');
      const m = M.model === 'full' ? 'full' : 'lite';
      const opt = d => ({ baseOptions: { modelAssetPath: `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${m}/float16/1/pose_landmarker_${m}.task`, delegate: d },
        runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5 });
      try { landmarker = await vision.PoseLandmarker.createFromOptions(fs, opt('GPU')); }
      catch (e) { landmarker = await vision.PoseLandmarker.createFromOptions(fs, opt('CPU')); }
    } catch (e) {
      throw new Error('Nem töltődött be a mozgásfelismerő. Ehhez internetkapcsolat kell. (' + (e.message || e) + ')');
    }
    M.input = 'cam'; M.camOn = true; say('');
  };

  /* ---------- kalibrálás ---------- */
  const STEPS = [
    { k: 'C', cell: [0, 0], t: 'Állj középre, a jelre', s: 'Kezek lent, állj nyugodtan' },
    { k: 'F', cell: [1, 0], t: 'Lépj egy nagyot ELŐRE', s: 'A kamera felé, aztán állj meg' },
    { k: 'B', cell: [-1, 0], t: 'Lépj egy nagyot HÁTRA', s: 'A középső helyed mögé' },
    { k: 'L', cell: [0, -1], t: 'Lépj egy nagyot BALRA', s: 'A középső helyedtől balra' },
    { k: 'R', cell: [0, 1], t: 'Lépj egy nagyot JOBBRA', s: 'A középső helyedtől jobbra' },
    { k: 'K', cell: [0, 0], t: 'Vissza középre', s: 'Kész is vagyunk' }];
  const cal = { i: 0, still0: 0, prev: null, n: 0, sum: null, t0: 0, data: {} };
  M.calSteps = STEPS;
  M.calState = () => ({ i: cal.i, step: STEPS[Math.min(cal.i, STEPS.length - 1)], prog: cal.n / 14, msg: M.msg, done: M.calibrated });
  M.startCalib = function () { cal.i = 0; cal.n = 0; cal.sum = null; cal.prev = null; cal.buf = []; cal.still0 = 0; cal.t0 = 0; cal.data = {}; M.calibrated = false; M.mode = 'calib'; M.msg = ''; };
  let base = null; // kalibrált adatok

  /* Stabil jelek:
     - oldal: a csípő és a két boka közepének vízszintes helye, a törzshosszal osztva
     - mélység: a talajon álló láb (a lejjebb lévő boka) magassága a képen; ha nem látszik, a testméret
     - minden helyzetjel mediánszűrőn megy át, és csak tartós változás után vált mezőt */
  function features(p) {
    const ls = p[11], rs = p[12], lh = p[23], rh = p[24];
    const sm = mid(ls, rs), hm = mid(lh, rh), T = Math.max(.04, dist(sm, hm)), sw = Math.max(.02, dist(ls, rs));
    const feet = p[27].v > .35 && p[28].v > .35;
    const fx = feet ? (p[27].x + p[28].x) / 2 : hm.x;
    return { sm, hm, T, sw, size: dist(lh, rh) + T, x: feet ? (hm.x + fx) / 2 : hm.x, fy: Math.max(p[27].y, p[28].y), feet,
      hy: hm.y, vsw: (hm.y - sm.y) / sw, thigh: ((p[25].y - lh.y) + (p[26].y - rh.y)) / 2 / T,
      eL: (ls.y - p[7].y) / T, eR: (rs.y - p[8].y) / T, tilt: Math.atan2(sm.x - hm.x, hm.y - sm.y) * 57.3 };
  }
  function calibSample(f, now) {
    const step = STEPS[cal.i];
    if (!cal.t0) cal.t0 = now;
    // nyugalom: az utolsó fél másodperc pontjai az átlaguk közelében maradnak
    cal.buf = cal.buf || []; cal.buf.push({ x: f.x, y: f.hy }); if (cal.buf.length > 15) cal.buf.shift();
    const mx = cal.buf.reduce((a, b) => a + b.x, 0) / cal.buf.length, my = cal.buf.reduce((a, b) => a + b.y, 0) / cal.buf.length;
    const still = cal.buf.length >= 8 && cal.buf.every(b => Math.hypot(b.x - mx, b.y - my) / f.T < .09);
    if (!still) { cal.still0 = now; cal.n = 0; cal.sum = null; M.msg = 'Állj meg nyugodtan…'; return; }
    if (now - cal.still0 < 500) return;
    const C = cal.data.C;
    if (C && step.k !== 'K') {
      // előre-hátra két módszerrel: a talpon álló láb helye VAGY a testméret – amelyik látszik
      const lat = (f.x - C.x) / f.T, dzF = C.feet && f.feet ? (f.fy - C.fy) / f.T : 0, dzS = (f.size / C.size - 1) * 3;
      const ok = { F: dzF > .18 || dzS > .18, B: dzF < -.18 || dzS < -.18, L: lat < -.45, R: lat > .45 }[step.k];
      if (!ok) {
        M.msg = now - cal.t0 > 12000 ? 'Nem látom a különbséget – kihagyom, alapértékkel megy' : 'Lépj egy kicsit nagyobbat';
        if (now - cal.t0 > 15000) { cal.data[step.k] = null; next(now); }
        cal.n = 0; cal.sum = null; return;
      }
    }
    if (step.k === 'C' && !f.feet) M.msg = 'A lábad nem látszik – lépj hátrébb';
    else if (step.k === 'C' && Math.abs(f.tilt) > 8) M.msg = 'Ferdén lát a kamera – állítsd egyenesebbre a tabletet';
    else if (step.k === 'C' && f.fy > .93) M.msg = 'A lábad a kép legalján van – a tablet derékmagasságban jobb';
    else M.msg = 'Szuper, maradj így…';
    const s = cal.sum || (cal.sum = { size: 0, x: 0, fy: 0, hy: 0, vsw: 0, thigh: 0, T: 0, eL: 0, eR: 0, tilt: 0, feetN: 0 });
    for (const k in s) s[k] += k === 'feetN' ? (f.feet ? 1 : 0) : f[k];
    cal.n++;
    if (cal.n >= 14) {
      const o = {}; for (const k in s) o[k] = s[k] / cal.n;
      o.feet = o.feetN > .7;
      cal.data[step.k] = o; emit('calStep', step.k); next(now);
    }
  }
  function next(now) {
    cal.i++; cal.n = 0; cal.sum = null; cal.t0 = now; cal.still0 = now; cal.buf = [];
    if (cal.i >= STEPS.length) finishCalib();
  }
  function finishCalib() {
    const C = cal.data.C, K = cal.data.K || C;
    const c = {}; for (const k in C) c[k] = typeof C[k] === 'number' ? (C[k] + K[k]) / 2 : C[k];
    // azt a módszert választjuk, amelyik a kalibrált lépéseknél jobban szétválik
    const sep = fn => Math.min(...['F', 'B'].map(k => cal.data[k] ? Math.abs(fn(cal.data[k])) : 0));
    const sepFeet = c.feet ? sep(o => o.feet ? (o.fy - c.fy) / o.T : 0) : 0, sepSize = sep(o => (o.size / c.size - 1) * 3);
    const useFeet = !!c.feet && sepFeet >= sepSize * .8;
    M.melysegMod = useFeet ? 'láb helye' : 'testméret';
    M.kameraFigy = [Math.abs(c.tilt) > 8 ? 'ferde a kamera' : '', c.fy > .93 || (c.feet && sepFeet < .12) ? 'alacsonyan van a kamera' : ''].filter(Boolean).join(', ');
    const dz = o => !o ? null : useFeet && o.feet ? (o.fy - c.fy) / o.T : (o.size / c.size - 1) * 3;
    const lat = o => !o ? null : (o.x - c.x) / o.T;
    const F = dz(cal.data.F), B = dz(cal.data.B), Lx = lat(cal.data.L), Rx = lat(cal.data.R);
    // a határ félúton van, de sosem lehet túl érzékeny
    base = { C: c, useFeet,
      tF: Math.max(.16, (F == null ? .5 : F) * .5), tB: Math.min(-.16, (B == null ? -.5 : B) * .5),
      tL: Math.min(-.38, (Lx == null ? -1 : Lx) * .5), tR: Math.max(.38, (Rx == null ? 1 : Rx) * .5) };
    M.calibrated = true; M.mode = 'play'; emit('calibDone', base);
  }
  M.baseInfo = () => base;

  /* ---------- élő elemzés ---------- */
  const stepTimes = [];
  const wr = { L: null, R: null }, pcd = { L: 0, R: 0 };
  let airUntil = 0, jumpCd = 0, legSide = 0, legPend = 0, fwdAt = 0, prevDepth = 0, shieldCd = 0;
  const sizeBuf = [], shieldArmed = { L: true, R: true };
  const g = { up: 0, hips: 0 };
  const hist = [];                         // rövid előzmény az ugráshoz
  const latBuf = [], dzBuf = [];
  const cand = { depth: 0, lane: 0, dSince: 0, lSince: 0 };
  const med = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
  const push = (a, v, n) => { a.push(v); if (a.length > n) a.shift(); };
  M.raw = {};
  function addStep(now) { stepTimes.push(now); M.steps = (M.steps || 0) + 1; emit('step', now); }

  function analyze(now) {
    const p = M.pose, st = M.st;
    const ls = p[11], rs = p[12], lh = p[23], rh = p[24], nose = p[0], wL = p[15], wR = p[16];
    st.body = ls.v > .5 && rs.v > .5 && lh.v > .35 && rh.v > .35;
    st.feet = p[27].v > .35 && p[28].v > .35;
    st.knees = p[25].v > .4 && p[26].v > .4;
    st.wristsSeen = wL.v > .4 && wR.v > .4;
    if (!st.body) return;
    const f = features(p);
    if (M.mode === 'calib') { calibSample(f, now); return; }
    if (!base) return;
    const k = 1 / M.sens, C = base.C;
    // kézjelek
    st.up = wL.y < nose.y - .2 * f.T && wR.y < nose.y - .2 * f.T && wL.v > .4 && wR.v > .4;
    st.hips = dist(wL, lh) < .4 * f.T && dist(wR, rh) < .4 * f.T;
    // guggolás: mindkét comb vízszintesebb lesz; lehajlás: a törzs rövidül a vállszélességhez képest
    const kd = st.knees ? (p[25].y - p[26].y) / f.T : st.feet ? (p[27].y - p[28].y) / f.T * .8 : 0;
    const both = Math.abs(kd) < .15;
    st.duck = both && f.thigh < C.thigh * .62 / Math.max(.8, k);
    st.bend = !st.duck && f.vsw < C.vsw * .68 && f.thigh > C.thigh * .7;
    const kneeY = (p[25].y + p[26].y) / 2;
    st.reach = st.bend && (!st.wristsSeen || Math.max(wL.y, wR.y) > kneeY - .15 * f.T);
    // helyben járás: a két térd egymáshoz képest – az egész test mozgása nem zavarja.
    // Két egymás utáni képkocka kell, lehajlás és guggolás közben nem számol.
    const thr = .11 * k, side = st.duck || st.bend ? 0 : kd > thr ? 1 : kd < -thr ? -1 : 0;
    if (side && side !== legSide) { if (legPend === side) { legSide = side; legPend = 0; addStep(now); } else legPend = side; }
    else if (!side) { legPend = 0; if (Math.abs(kd) < .04) legSide = 0; }
    st.highKnee = !st.duck && !st.bend && Math.abs(kd) > .4 * k;
    // ugrás: mindkét boka ÉS a csípő gyorsan emelkedik (≤ 0,3 mp alatt)
    push(hist, { t: now, aL: p[27].y, aR: p[28].y, h: f.hy }, 20);
    let airNow = false;
    const old = hist.find(h => now - h.t <= 300);
    if (old && st.feet) {
      const rA = Math.min(old.aL - p[27].y, old.aR - p[28].y) / f.T, rH = (old.h - f.hy) / f.T;
      airNow = !st.bend && !st.duck && rA > .12 * k && rH > .06 * k;
    }
    if ((airNow || (M.quiet && st.highKnee && st.cad === 0)) && now > jumpCd) { airUntil = now + 450; jumpCd = now + 700; emit('jump', now); }
    st.air = now < airUntil;
    // mezőváltás: mediánszűrő + tartós változás (járás közben hosszabb)
    if (!st.duck && !st.bend && !st.air) {
      push(latBuf, (f.x - C.x) / f.T, 9);
      push(dzBuf, base.useFeet && f.feet ? (f.fy - C.fy) / f.T : (f.size / C.size - 1) * 3, 9);
      const lat = med(latBuf), dz = med(dzBuf);
      M.raw = { lat, dz, kd, tF: base.tF, tB: base.tB, tL: base.tL, tR: base.tR };
      const hyst = (cur, v, lo, hi) => cur === 1 ? (v > hi * .7 ? 1 : v < lo ? -1 : 0) : cur === -1 ? (v < lo * .7 ? -1 : v > hi ? 1 : 0) : (v > hi ? 1 : v < lo ? -1 : 0);
      const dWant = hyst(st.depth, dz, base.tB, base.tF), lWant = hyst(st.lane, lat, base.tL, base.tR);
      const hold = st.cad > .4 ? 650 : 300;
      if (dWant !== st.depth) { if (cand.depth !== dWant) { cand.depth = dWant; cand.dSince = now; } else if (now - cand.dSince > hold) st.depth = dWant; } else cand.depth = st.depth;
      if (lWant !== st.lane) { if (cand.lane !== lWant) { cand.lane = lWant; cand.lSince = now; } else if (now - cand.lSince > hold) st.lane = lWant; } else cand.lane = st.lane;
    }
    // vállemelés: a váll közelebb kerül a fülhöz (a kalibrált távolság 72%-a alá)
    st.vallL = p[7].v > .4 && f.eL < C.eL * .72 / Math.max(.85, k);
    st.vallR = p[8].v > .4 && f.eR < C.eR * .72 / Math.max(.85, k);
    // vízszintes kar: könyök és csukló a váll magasságában
    const vizsz = s2 => { const sh = s2 === 'L' ? ls : rs, el = p[s2 === 'L' ? 13 : 14], w = s2 === 'L' ? wL : wR;
      return el.v > .4 && w.v > .4 && Math.abs(el.y - sh.y) < .22 * f.T && Math.abs(w.y - sh.y) < .3 * f.T; };
    // pajzsütés: felemelt váll + előrelépés (mezőváltás előre vagy gyors előredőlés) 0,8 mp-en belül
    push(sizeBuf, { t: now, size: f.size }, 30);
    const s400 = sizeBuf.find(b => now - b.t <= 450);
    const lunge = s400 && f.size / s400.size > 1.06;
    if (st.depth === 1 && prevDepth !== 1) fwdAt = now;
    prevDepth = st.depth;
    for (const s2 of ['L', 'R']) {
      const raised = s2 === 'L' ? st.vallL : st.vallR;
      if (!raised) shieldArmed[s2] = true;   // újra csak a váll leengedése után
      if (raised && shieldArmed[s2] && (lunge || now - fwdAt < 800) && now > shieldCd) {
        shieldCd = now + 900; fwdAt = 0; shieldArmed[s2] = false;
        emit('shield', { hand: s2, eros: vizsz(s2), t: now });
      }
    }
    // ütés: gyors csuklómozgás a váll fölött, a vállól távolodva – járás közben a karlendítés nem számít
    for (const s of ['L', 'R']) {
      const w = s === 'L' ? wL : wR, sh = s === 'L' ? ls : rs;
      const prev = wr[s];
      if (prev && w.v > .45) {
        const dt = Math.max(.016, (now - prev.t) / 1000);
        const sp = Math.hypot(w.x - prev.x, w.y - prev.y, (w.z - prev.z) * .5) / f.T / dt;
        const away = dist(w, sh) - prev.d > 0 || (prev.z - w.z) > .02;
        if (sp > 3.6 * k && away && w.y < sh.y + .45 * f.T && now > pcd[s] && !st.up && st.cad < .4 && !(s === 'L' ? st.vallL : st.vallR)) {
          pcd[s] = now + 380; emit('punch', { hand: s, t: now });
        }
      }
      wr[s] = { x: w.x, y: w.y, z: w.z, d: dist(w, sh), t: now };
    }
    gestures(now);
  }
  function gestures(now) {
    const st = M.st;
    if (st.up) { if (!g.up) g.up = now; else if (now - g.up > 2000) { g.up = now + 1e9; emit('handsUp'); } } else g.up = 0;
    if (st.hips) { if (!g.hips) g.hips = now; else if (now - g.hips > 2000) { g.hips = now + 1e9; emit('hips'); } } else g.hips = 0;
  }
  M.gestureProgress = () => {
    const now = performance.now();
    return { up: g.up && g.up < now ? Math.min(1, (now - g.up) / 2000) : 0, hips: g.hips && g.hips < now ? Math.min(1, (now - g.hips) / 2000) : 0 };
  };
  function cadence(now) {
    while (stepTimes.length && now - stepTimes[0] > 2500) stepTimes.shift();
    const st = M.st;
    const last = stepTimes.length ? now - stepTimes[stepTimes.length - 1] : 1e9;
    st.cad = last > 1100 ? 0 : stepTimes.length / 2.5;
    st.move = st.cad < .5 ? 'all' : st.cad < 2.5 ? 'jar' : 'fut';
  }

  /* ---------- billentyűs mód ---------- */
  const keys = {};
  let kStepAt = 0;
  M.useKeys = function () {
    M.input = 'keys'; M.calibrated = true; M.mode = 'play';
    base = base || { C: {}, tF: .3, tB: -.3, tL: -.5, tR: .5 };
  };
  addEventListener('keydown', e => {
    if (M.input !== 'keys' || e.repeat) return;
    const k = e.key.toLowerCase(), st = M.st;
    keys[k] = true;
    if (e.key === 'ArrowUp') st.depth = Math.min(1, st.depth + 1);
    if (e.key === 'ArrowDown') st.depth = Math.max(-1, st.depth - 1);
    if (e.key === 'ArrowLeft') st.lane = Math.max(-1, st.lane - 1);
    if (e.key === 'ArrowRight') st.lane = Math.min(1, st.lane + 1);
    if (k === 'j') { airUntil = performance.now() + 500; emit('jump', performance.now()); }
    if (k === 'a') emit('punch', { hand: 'L', t: performance.now() });
    if (k === 'd') emit('punch', { hand: 'R', t: performance.now() });
    if (k === 'q' || k === 'e') emit('shield', { hand: k === 'q' ? 'L' : 'R', eros: !e.shiftKey, t: performance.now() });
    if (e.key.startsWith('Arrow') || k === ' ') e.preventDefault();
  });
  addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
  function keyUpdate(now) {
    const st = M.st;
    st.body = st.feet = st.knees = st.wristsSeen = true;
    const walk = keys[' '] || keys['w'], run = walk && (keys['shift'] || keys['r']);
    const iv = run ? 300 : 600;
    if (walk && now - kStepAt > iv) { kStepAt = now; addStep(now); }
    st.duck = !!keys['s']; st.bend = !!keys['b']; st.reach = st.bend; st.up = !!keys['h']; st.hips = !!keys['x'];
    st.air = now < airUntil; st.highKnee = false;
    gestures(now);
  }

  /* ---------- frissítés a játék ciklusából ---------- */
  M.update = function (now) {
    if (M.input === 'keys') { keyUpdate(now); cadence(now); return; }
    if (!landmarker || !M.video || M.video.readyState < 2 || M.video.currentTime === lastVT) { cadence(now); return; }
    lastVT = M.video.currentTime;
    let res; try { res = landmarker.detectForVideo(M.video, now); } catch (e) { return; }
    const lm = res && res.landmarks && res.landmarks[0];
    feed(lm, now, (M.video.videoWidth || 4) / (M.video.videoHeight || 3));
  };
  const filt = [], fpsBuf = [];
  const alpha = (cut, dt) => { const r = 2 * Math.PI * cut * dt; return r / (r + 1); };
  // a felismert pontok feldolgozása (teszteléshez kívülről is hívható)
  function feed(lm, now, ar) {
    if (!lm) { M.st.body = false; cadence(now); return; }
    const np = lm.map(p => ({ x: (1 - p.x) * ar, y: p.y, z: p.z * ar, v: p.visibility == null ? 1 : p.visibility }));
    // remegésszűrő (One Euro): álló testnél erősen simít, gyors mozdulatnál azonnal követ
    if (!M.pose || now - seenAt > 500) { M.pose = np; filt.length = 0; }
    else {
      const dt = Math.max(.008, (now - seenAt) / 1000);
      for (let i = 0; i < np.length; i++) {
        const a = M.pose[i], b = np[i], F = filt[i] || (filt[i] = { dx: 0, dy: 0 });
        for (const ax of ['x', 'y']) {
          const d = (b[ax] - a[ax]) / dt, ad = alpha(1, dt); F['d' + ax] += (d - F['d' + ax]) * ad;
          const cut = 1.0 + 6 * Math.abs(F['d' + ax]);
          a[ax] += (b[ax] - a[ax]) * alpha(cut, dt);
        }
        a.z += (b.z - a.z) * .5; a.v = b.v;
      }
    }
    fpsBuf.push(now); while (fpsBuf.length && now - fpsBuf[0] > 1000) fpsBuf.shift(); M.fps = fpsBuf.length;
    seenAt = now; analyze(now); cadence(now);
  }
  M._feed = (lm, now) => { M.input = 'cam'; feed(lm, now, 4 / 3); };

  /* ---------- kamerakép csontvázzal ---------- */
  const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
  M.drawPreview = function (cx, x, y, w, h) {
    cx.save();
    cx.fillStyle = 'rgba(0,0,0,.55)'; cx.fillRect(x, y, w, h);
    const v = M.video;
    if (M.input === 'cam' && v && v.readyState >= 2) {
      cx.save(); cx.translate(x + w, y); cx.scale(-1, 1); cx.globalAlpha = .8; cx.drawImage(v, 0, 0, w, h); cx.restore();
      const p = M.pose, ar = (v.videoWidth || 4) / (v.videoHeight || 3);
      if (p) {
        cx.strokeStyle = M.st.body ? '#7CFC9A' : '#ff8a65'; cx.lineWidth = 2.5; cx.lineCap = 'round';
        for (const [a, b] of BONES) {
          if (p[a].v < .3 || p[b].v < .3) continue;
          cx.beginPath(); cx.moveTo(x + p[a].x / ar * w, y + p[a].y * h); cx.lineTo(x + p[b].x / ar * w, y + p[b].y * h); cx.stroke();
        }
      }
    } else {
      cx.fillStyle = '#fff7e6'; cx.font = '600 13px system-ui'; cx.textAlign = 'center';
      cx.fillText('Billentyűs teszt', x + w / 2, y + h / 2);
    }
    cx.strokeStyle = 'rgba(242,193,78,.8)'; cx.lineWidth = 2; cx.strokeRect(x, y, w, h);
    cx.restore();
  };
})();
