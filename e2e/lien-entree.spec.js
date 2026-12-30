/* GATE « ÉCRAN RENDU » — page d'entrée des liens (message 038), données fictives : l'écran retenu s'ouvre une fois, puis il est oublié. */
const { test, expect } = require('@playwright/test');
async function preparer(page) {
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: r.request().url().includes('/api/data/') ? '[]' : '{}' }));
}
const pret = (page) => page.waitForFunction(() => typeof window.nav === 'function' && !!window.S && document.readyState === 'complete');
const retenu = (page) => page.evaluate(() => sessionStorage.getItem('mp_lien'));

test('lien.html#cautions ouvre Cautions, puis la page demandée est oubliée', async ({ page }) => {
  await preparer(page);
  await page.goto('/lien.html#cautions');
  await page.waitForURL('**/#cautions'); await pret(page);
  await expect.poll(() => page.evaluate(() => S.page)).toBe('cautions');
  expect(await retenu(page)).toBeNull();
  await page.goto('about:blank'); await page.goto('/'); await pret(page); await page.waitForTimeout(400);
  expect(await page.evaluate(() => S.page)).toBe('dashboard');
});
test('une connexion entre les deux : l\'écran demandé est encore là au retour', async ({ page }) => {
  await preparer(page);
  let connecte = false;
  await page.route(/127\.0\.0\.1:\d+\/$|localhost:\d+\/$/, (r) => connecte ? r.fallback() : r.fulfill({ status: 200, contentType: 'text/html', body: '<title>connexion</title>' }));
  await page.goto('/lien.html#veille');
  await expect(page).toHaveTitle('connexion');
  await page.goto('data:text/html,<title>autre site</title>'); // la page de connexion est sur un autre site
  connecte = true;
  await page.goto('/'); await pret(page);
  await expect.poll(() => page.evaluate(() => S.page)).toBe('veille');
  expect(await retenu(page)).toBeNull();
});
test('adresse hors liste, ou valeur trafiquée dans l\'onglet : accueil, rien d\'autre', async ({ page }) => {
  await preparer(page);
  for (const h of ['https://exemple.test', 'etude:x', 'inconnu']) {
    await page.goto('about:blank'); await page.goto('/lien.html#' + h);
    await page.waitForURL((u) => u.pathname === '/'); await pret(page); await page.waitForTimeout(300);
    expect([await page.evaluate(() => S.page), new URL(page.url()).hash, await retenu(page)]).toEqual(['dashboard', '', null]);
  }
  for (const v of ['//exemple.test', 'etude:x', '<b>']) {
    await page.evaluate((x) => sessionStorage.setItem('mp_lien', x), v);
    await page.goto('about:blank'); await page.goto('/'); await pret(page); await page.waitForTimeout(300);
    expect([await page.evaluate(() => S.page), new URL(page.url()).hash, await retenu(page)]).toEqual(['dashboard', '', null]);
  }
});
test('tous les écrans admis par la page d\'entrée existent dans MP', async ({ page, request }) => {
  await preparer(page);
  const src = await (await request.get('/lien.html')).text();
  const ecrans = src.match(/ECRANS = \[([^\]]+)\]/)[1].match(/[a-z_]+/g);
  await page.goto('/'); await pret(page);
  const connus = await page.evaluate(() => Object.keys(TITLES));
  expect(ecrans.filter((e) => !connus.includes(e))).toEqual([]);
  // Un écran de MP absent de la liste est un choix écrit ici, jamais un oubli : « etude » exige un identifiant.
  console.log('écrans de MP hors page d\'entrée : ' + connus.filter((e) => !ecrans.includes(e)).join(', '));
});
