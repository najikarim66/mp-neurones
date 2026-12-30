// Message 037, point 4 : un intitulé de marché n'est jamais coupé, une liste raccourcie dit combien il en manque, aucun petit texte sous 12 px.
const { test, expect } = require('@playwright/test');
const fs = require('fs'), path = require('path');
const LONG = 'Travaux de câblage informatique et téléphonique des bâtiments pédagogiques, administratifs et techniques, lot numéro quatre';
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.MPReleves && typeof resteDe === 'function');
});
test('listes de marchés : intitulé entier, sans élargir le champ', async ({ page }) => {
  const r = await page.evaluate((t) => {
    S.marches = [{ id: 'm1', ref: 'MRC-1', titre: t }, { id: 'm2', ref: 'MRC-2' }];
    const lire = (h) => { const s = document.createElement('select'); s.innerHTML = h; return [...s.options].map((o) => o.textContent); };
    const d = document.createElement('div'); d.style.width = '300px'; d.innerHTML = '<select class="fc">' + mopt(S.marches[0], true) + '</select>'; document.body.appendChild(d);
    return { a: lire(S.marches.map((m) => mopt(m, false)).join('')), b: lire(rapprMarcheOptions('m1')), l: d.firstChild.offsetWidth };
  }, LONG);
  expect(r.a).toEqual(['MRC-1 — ' + LONG, 'MRC-2']);
  expect(r.b).toEqual(['— marché —', 'MRC-1 — ' + LONG, 'MRC-2']);
  expect(r.l).toBeLessThanOrEqual(300);
});
test('une liste raccourcie dit le reste ; une liste entière ne dit rien', async ({ page }) => {
  const r = await page.evaluate(() => {
    const c = (n) => { S.cautions = Array.from({ length: n }, (_, i) => ({ id: 'c' + i, num: 'N' + i, banque: 'B', montant: 1 })); const d = document.createElement('div'); d.innerHTML = cautionsSansMarcheHTML(); return [d.querySelectorAll('li').length, d.querySelector('li:last-child').textContent]; };
    return { t: [resteDe(3, 3), resteDe(4, 3), resteDe(9, 3)], vingt: c(20), plus: c(23) };
  });
  expect(r.t).toEqual(['', 'et 1 autre', 'et 6 autres']);
  expect(r.vingt[0]).toBe(20);
  expect(r.plus).toEqual([21, 'et 3 autres']);
});
test('aucun texte écrit sous 12 px dans les écrans (états imprimés à part)', () => {
  const pub = path.join(__dirname, '..', 'public'), fautes = [];
  fs.readdirSync(pub).filter((f) => /\.js$|^index\.html$/.test(f) && !/\.min\.js$/.test(f)).forEach((f) => fs.readFileSync(path.join(pub, f), 'utf8').split('\n').forEach((l, i) => {
    if (/^\s*var CSS='\*\{box-sizing/.test(l)) return; // printEtat : document papier
    if (/font-size: ?(?:[0-9]|1[01])(?:\.[0-9]+)?px|font:\{size:(?:[0-9]|1[01])\b/.test(l)) fautes.push(f + ':' + (i + 1));
  }));
  expect(fautes).toEqual([]);
});
