/* Fitness Kalandor – mozgásfelismerés
   Kamera + MediaPipe testfelismerés, 5 pontos kalibrálás (közép, előre, hátra, balra, jobbra),
   3 × 3-as padlórács, helyben járás / futás, ugrás, guggolás, lehajlás, ütés, kézjelek.
   Billentyűs módban ugyanezt az állapotot a billentyűk állítják elő (teszteléshez). */
window.FK = window.FK || {};
(function () {
  const M = FK.M = {
    input: 'cam', camOn: false, calibrated: false, quiet: false, sens: 1, msg: '',
    st: { body: false, feet: false, knees: false, depth: 0, lane: 0, cad: 0, move: 'all',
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
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      video.srcObject = stream; await video.play();
    } catch (e) {
      throw new Error('Nem indult el a kamera. Engedélyezd a kamerát a böngészőben. A játékot a https-es GitHub-linkről nyisd meg. (' + (e.name || e) + ')');
    }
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
    { k: 'F', cell: [1, 0], t: 'Lépj egyet ELŐRE', s: 'A kamera felé, aztán állj meg' },
    { k: 'B', cell: [-1, 0], t: 'Lépj egyet HÁTRA', s: 'A középső helyed mögé' },
    { k: 'L', cell: [0, -1], t: 'Lépj egyet BALRA', s: 'A középső helyedtől balra' },
    { k: 'R', cell: [0, 1], t: 'Lépj egyet JOBBRA', s: 'A középső helyedtől jobbra' },
    { k: 'K', cell: [0, 0], t: 'Vissza középre', s: 'Kész is vagyunk' }];
  const cal = { i: 0, still0: 0, prev: null, n: 0, sum: null, t0: 0, data: {} };
  M.calSteps = STEPS;
  M.calState = () => ({ i: cal.i, step: STEPS[Math.min(cal.i, STEPS.length - 1)], prog: cal.n / 14, msg: M.msg, done: M.calibrated });
  M.startCalib = function () { cal.i = 0; cal.n = 0; cal.sum = null; cal.prev = null; cal.still0 = 0; cal.t0 = 0; cal.data = {}; M.calibrated = false; M.mode = 'calib'; M.msg = ''; };
  let base = null; // kalibrált adatok

  function features(p) {
    const ls = p[11], rs = p[12], lh = p[23], rh = p[24];
    const sm = mid(ls, rs), hm = mid(lh, rh), T = Math.max(.04, dist(sm, hm)), sw = dist(ls, rs);
    const kl = p[25], kr = p[26];
    return { sm, hm, T, sw, size: sw + .5 * T, cx: hm.x, hy: hm.y, vert: hm.y - sm.y,
      kL: (kl.y - hm.y) / T, kR: (kr.y - hm.y) / T, aL: p[27].y, aR: p[28].y };
  }
  function calibSample(f, now) {
    const step = STEPS[cal.i];
    if (!cal.t0) cal.t0 = now;
    const still = cal.prev && Math.hypot(f.cx - cal.prev.x, f.hy - cal.prev.y) / f.T < .025;
    cal.prev = { x: f.cx, y: f.hy };
    if (!still) { cal.still0 = now; cal.n = 0; cal.sum = null; M.msg = 'Állj meg nyugodtan…'; return; }
    if (now - cal.still0 < 500) return;
    const C = cal.data.C;
    if (C && step.k !== 'K') {
      const r = f.size / C.size, d = (f.cx - C.cx) / f.sw;
      const ok = { F: r > 1.035, B: r < .965, L: d < -.3, R: d > .3 }[step.k];
      if (!ok) {
        M.msg = now - cal.t0 > 12000 ? 'Nem látom a különbséget – kihagyom, alapértékkel megy' : 'Lépj egy kicsit nagyobbat';
        if (now - cal.t0 > 15000) { cal.data[step.k] = null; next(now); }
        cal.n = 0; cal.sum = null; return;
      }
    }
    if (step.k === 'C' && !M.st.feet) M.msg = 'A lábad nem látszik teljesen – ha lehet, lépj hátrébb'; else M.msg = 'Szuper, maradj így…';
    const s = cal.sum || (cal.sum = { size: 0, cx: 0, hy: 0, vert: 0, T: 0, sw: 0, kL: 0, kR: 0, aL: 0, aR: 0 });
    for (const k in s) s[k] += f[k];
    cal.n++;
    if (cal.n >= 14) {
      const o = {}; for (const k in s) o[k] = s[k] / cal.n;
      cal.data[step.k] = o; emit('calStep', step.k); next(now);
    }
  }
  function next(now) {
    cal.i++; cal.n = 0; cal.sum = null; cal.t0 = now; cal.still0 = now;
    if (cal.i >= STEPS.length) finishCalib();
  }
  function finishCalib() {
    const C = cal.data.C, K = cal.data.K || C;
    const c = {}; for (const k in C) c[k] = (C[k] + K[k]) / 2;
    const F = cal.data.F, B = cal.data.B, Ld = cal.data.L, Rd = cal.data.R;
    base = {
      C: c,
      rF: F ? F.size / c.size : 1.1, rB: B ? B.size / c.size : .9,
      lL: Ld ? (Ld.cx - c.cx) / Ld.sw : -.9, lR: Rd ? (Rd.cx - c.cx) / Rd.sw : .9,
      zone: { '0': c, '1': F || c, '-1': B || c }
    };
    M.calibrated = true; M.mode = 'play'; emit('calibDone', base);
  }
  M.baseInfo = () => base;

  /* ---------- élő elemzés ---------- */
  const stepTimes = [];
  const leg = { L: false, R: false };
  const wr = { L: null, R: null }, pcd = { L: 0, R: 0 };
  let rEMA = 1, dEMA = 0, airUntil = 0, jumpCd = 0;
  const g = { up: 0, hips: 0 };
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
    const k = 1 / M.sens;
    // kézjelek
    st.up = wL.y < nose.y - .2 * f.T && wR.y < nose.y - .2 * f.T && wL.v > .4 && wR.v > .4;
    st.hips = dist(wL, lh) < .4 * f.T && dist(wR, rh) < .4 * f.T;
    // testtartás a jelenlegi mélységsáv alapértékéhez képest
    const Z = base.zone[String(st.depth)] || base.C;
    const drop = (f.hy - Z.hy) / Z.T;            // + = lejjebb
    const vr = f.vert / Z.vert;                     // törzs függőleges hossza
    st.duck = drop > .22 * k && vr > .68;
    st.bend = !st.duck && vr < .66 && drop < .25;
    const kneeY = (p[25].y + p[26].y) / 2;
    st.reach = st.bend && (!st.wristsSeen || Math.max(wL.y, wR.y) > kneeY - .1 * f.T);
    // ugrás: a csípő megemelkedik, a boka is
    const rise = -drop, aRise = st.feet ? ((Z.aL - p[27].y) + (Z.aR - p[28].y)) / 2 / Z.T : rise;
    const airNow = rise > .1 * k && aRise > .05 * k;
    // helyben járás: térdemelés lábanként
    let hk = false;
    if (st.knees) {
      for (const s of ['L', 'R']) {
        const lift = (s === 'L' ? Z.kL - f.kL : Z.kR - f.kR);
        if (lift > .42 * k) hk = true;
        if (!leg[s] && lift > .14 * k && !airNow && !st.duck) { leg[s] = true; addStep(now); }
        else if (leg[s] && lift < .07 * k) leg[s] = false;
      }
    }
    st.highKnee = hk;
    if ((airNow || (M.quiet && hk && st.cad === 0)) && now > jumpCd) { airUntil = now + 450; jumpCd = now + 650; emit('jump', now); }
    if (airNow) airUntil = Math.max(airUntil, now + 120);
    st.air = now < airUntil;
    // mélység és oldal – guggolás, lehajlás, ugrás közben nem változik
    if (!st.duck && !st.bend && !st.air) {
      rEMA += (f.size / base.C.size - rEMA) * .3;
      dEMA += ((f.cx - base.C.cx) / f.sw - dEMA) * .35;
      const tF = (1 + base.rF) / 2, tB = (1 + base.rB) / 2, hF = (base.rF - 1) * .2, hB = (1 - base.rB) * .2;
      if (st.depth === 0) { if (rEMA > tF) st.depth = 1; else if (rEMA < tB) st.depth = -1; }
      else if (st.depth === 1 && rEMA < tF - hF) st.depth = rEMA < tB ? -1 : 0;
      else if (st.depth === -1 && rEMA > tB + hB) st.depth = rEMA > tF ? 1 : 0;
      const xL = base.lL / 2, xR = base.lR / 2, hx = .08;
      if (st.lane === 0) { if (dEMA < xL) st.lane = -1; else if (dEMA > xR) st.lane = 1; }
      else if (st.lane === -1 && dEMA > xL + hx) st.lane = dEMA > xR ? 1 : 0;
      else if (st.lane === 1 && dEMA < xR - hx) st.lane = dEMA < xL ? -1 : 0;
    }
    // ütés: gyors csuklómozgás a váll fölött, a vállól távolodva
    for (const s of ['L', 'R']) {
      const w = s === 'L' ? wL : wR, sh = s === 'L' ? ls : rs;
      const prev = wr[s];
      if (prev && w.v > .45) {
        const dt = Math.max(.016, (now - prev.t) / 1000);
        const sp = Math.hypot(w.x - prev.x, w.y - prev.y, (w.z - prev.z) * .5) / f.T / dt;
        const away = dist(w, sh) - prev.d > 0 || (prev.z - w.z) > .02;
        if (sp > 3.4 * k && away && w.y < f.hm.y && now > pcd[s] && !st.up) {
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
    base = base || { C: {}, rF: 1.1, rB: .9, lL: -.9, lR: .9, zone: {} };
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
    if (!lm) { M.st.body = false; cadence(now); return; }
    const ar = (M.video.videoWidth || 4) / (M.video.videoHeight || 3);
    const np = lm.map(p => ({ x: (1 - p.x) * ar, y: p.y, z: p.z * ar, v: p.visibility == null ? 1 : p.visibility }));
    if (!M.pose || now - seenAt > 500) M.pose = np;
    else for (let i = 0; i < np.length; i++) { const a = M.pose[i], b = np[i]; a.x += (b.x - a.x) * .65; a.y += (b.y - a.y) * .65; a.z += (b.z - a.z) * .5; a.v = b.v; }
    seenAt = now; analyze(now); cadence(now);
  };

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
