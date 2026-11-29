/* Fitness Kalandor – a hős adatai
   Ugyanazt a mentést használja, mint az aréna (index.html):
   bejelentkezve a fiók helyi másolatát, különben a kiválasztott profilt.
   A felhőbe a következő arénás mentéskor kerül fel. */
window.FK = window.FK || {};
(function () {
  const PKEY = 'fitnessKalandor.profiles.v1', AKEY = 'fitnessKalandor.auth.v1', KKEY = 'fitnessKalandor.kaland.v1';
  const fresh = () => ({ xp: 0, gold: 0, best: 0, games: 0, tStrikes: 0, tDodge: 0, tActive: 0, stages: {}, updated: 0 });
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const num = v => Math.max(0, Number(v) || 0);

  function where() {
    const A = read(AKEY);
    if (A && A.user && A.user.id && A.refresh_token) return { kind: 'acct', key: 'fitnessKalandor.acct.' + A.user.id, name: A.username || 'Fiók' };
    const P = read(PKEY);
    if (P && P.list && typeof P.cur === 'string' && P.list[P.cur]) return { kind: 'prof', P, name: P.cur };
    return { kind: 'prof', P: { cur: 'Játékos 1', list: { 'Játékos 1': fresh() } }, name: 'Játékos 1' };
  }
  function load() {
    const w = where();
    let h = w.kind === 'acct' ? read(w.key) : w.P.list[w.P.cur];
    const o = fresh(); if (h && typeof h === 'object') for (const k in o) if (k !== 'stages') o[k] = num(h[k]);
    if (h && h.stages) o.stages = h.stages;
    // minden más mezőt is megtartunk
    return { w, h: Object.assign({}, h || {}, o) };
  }
  const H = FK.Hos = {};
  H.levelInfo = xp => { let l = 1, need = 100, acc = 0; while (xp >= acc + need) { acc += need; l++; need = 100 + 60 * (l - 1); } return { lvl: l, into: xp - acc, need }; };
  H.get = () => { const { w, h } = load(); const li = H.levelInfo(h.xp); return { nev: w.name, hos: h, szint: li.lvl, li, elet: 100 + (li.lvl - 1) * 10 }; };
  H.jutalom = function (r) {
    const { w, h } = load();
    const before = H.levelInfo(h.xp).lvl;
    h.xp += num(r.xp); h.gold += num(r.arany); h.tStrikes += num(r.utes); h.tDodge += num(r.kiteres); h.tActive += num(r.aktiv);
    h.updated = Date.now();
    if (w.kind === 'acct') write(w.key, h); else { w.P.list[w.P.cur] = h; write(PKEY, w.P); }
    return { szintElotte: before, szint: H.levelInfo(h.xp).lvl, hos: h };
  };
  H.kaland = () => read(KKEY) || { kesz: {}, legjobb: {} };
  H.kalandMent = k => write(KKEY, k);
})();
