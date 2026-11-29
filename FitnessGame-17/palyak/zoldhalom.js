/* Zöldhalom-mező – 1–5. szint
   Egy pálya = egy ösvény. A "z" a távolság méterben az indulástól, a "sav" -1 bal, 0 közép, 1 jobb.
   Elemtípusok:
     tabla     – útjelző tábla (díszlet)
     ermek     – érmesor egy sávban (db darab), magától gyűjtöd, ha abban a sávban vagy
     bala      – szénabála egy sávban: oldalra lépve kerülöd ki
     kerites   – kerítés az egész úton: át kell ugrani
     arok      – árok az egész úton: át kell ugrani
     ag        – alacsony faág: guggolva bújsz át alatta
     fu        – gyógyfű egy sávban: odamész, megállsz mellette, lehajolsz érte
     lada      – láda egy sávban: előrelépsz hozzá, lehajolsz, majd felemeled a két kezed
     tabortuz  – pihenőhely: ha megállsz mellette, visszatölt és itt ment a játék
     orkok     – orkcsapat: harc, a lista sorban jön
     malom     – a pálya vége, a küldetés átadása
   A díszletet (fák, bokrok, kerítésoszlopok) a "dekor" beállítás alapján a játék rakja le. */
window.FK = window.FK || {};
FK.Palyak = FK.Palyak || {};
FK.Palyak.zoldhalom = {
  nev: 'Zöldhalom-mező',
  szint: '1–5',
  kuldetes: 'ut_a_malomhoz',
  szinek: {
    egFent: '#7ec8f0', egLent: '#cfeeff', domb1: '#8fc46a', domb2: '#6aa64a',
    fu1: '#7fbf4d', fu2: '#73b344', ut1: '#c9a36b', ut2: '#bf9860', utSzel: '#9c7a48'
  },
  dekor: { fak: 0.9, bokrok: 0.8, kerites: [[20, 60], [140, 175]], seed: 7 },
  esemenyek: [
    { z: 8, tipus: 'tabla', szoveg: 'Malom 250 m' },
    { z: 22, tipus: 'ermek', sav: 0, db: 4 },
    { z: 38, tipus: 'bala', sav: 0 },
    { z: 48, tipus: 'ermek', sav: 1, db: 4 },
    { z: 62, tipus: 'kerites' },
    { z: 78, tipus: 'fu', sav: -1 },
    { z: 92, tipus: 'bala', sav: -1 },
    { z: 92, tipus: 'bala', sav: 1 },
    { z: 106, tipus: 'ag' },
    { z: 118, tipus: 'fu', sav: 1 },
    { z: 132, tipus: 'tabortuz' },
    { z: 148, tipus: 'arok' },
    { z: 162, tipus: 'lada', sav: 0 },
    { z: 176, tipus: 'fu', sav: 0 },
    { z: 188, tipus: 'bala', sav: 1 },
    { z: 196, tipus: 'bala', sav: -1 },
    { z: 196, tipus: 'ermek', sav: 0, db: 3 },
    { z: 208, tipus: 'kerites' },
    { z: 220, tipus: 'fu', sav: -1 },
    { z: 238, tipus: 'orkok', lista: ['ork', 'ork', 'pajzsos'] },
    { z: 256, tipus: 'malom' }
  ]
};
