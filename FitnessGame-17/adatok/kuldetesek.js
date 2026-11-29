/* Küldetések. A "celok" azonosítóit a játék számolja:
   fu = felvett gyógyfű, orkok = legyőzött ork, malom = elérted a malmot, lada = kinyitott láda. */
window.FK = window.FK || {};
FK.Kuldetesek = {
  ut_a_malomhoz: {
    cim: 'Út a malomhoz',
    ado: 'Bodor polgármester',
    szoveg: 'Hős! Égi tűz hullott a malom mellé, és portyázó orkok ólálkodnak a mezőn. A molnár megsebesült: vigyél neki gyógyfüvet, és űzd el az orkokat!',
    celok: [
      { id: 'fu', szoveg: 'Szedj gyógyfüvet', kell: 3 },
      { id: 'orkok', szoveg: 'Űzd el a portyázó orkokat', kell: 3 },
      { id: 'malom', szoveg: 'Vidd el a füveket a molnárnak', kell: 1 }
    ],
    jutalom: { xp: 150, arany: 40 },
    vege: 'Köszönöm, hős! A fű már hat is. Az égi kő viszont ott izzik a domb mögött… erről még beszélünk.'
  }
};

/* Ellenfelek. hp = hány találat kell, gyenge = mire érzékeny (később),
   tamad = milyen támadásokat használ: magas (guggolj / lépj hátra / lépj félre), soprés (ugorj / lépj hátra / lépj félre) */
FK.Ellenfelek = {
  ork: { nev: 'Portyázó ork', hp: 3, tamad: ['magas', 'sopres'], bor: '#6fae4f', sotet: '#3f6e2a', xp: 20, arany: 4 },
  pajzsos: { nev: 'Pajzsos ork', hp: 4, tamad: ['magas', 'sopres', 'magas'], bor: '#78a84c', sotet: '#46692a', pajzs: true, xp: 30, arany: 6 }
};
