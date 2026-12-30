/* Écran rendu — Veille AO : le bandeau dit l'échec du robot tant qu'aucun passage n'a réussi depuis (message 037, 30/12/2026). */
const { test, expect } = require('@playwright/test');

async function monter(page, reponse) {
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => {
    const u = r.request().url();
    if (/veille-echec/.test(u)) return r.fulfill({ status: reponse.status || 200, contentType: 'application/json', body: JSON.stringify(reponse.corps) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: /\/api\/(data|aos|marches|cautions|paiements|indices|bordereaux|banques|avenants|veille)/.test(u) ? '[]' : '{}' });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.nav === 'function' && !!window.S && typeof window.veilleEchecCharger === 'function');
  await page.evaluate(() => { nav('veille'); return veilleEchecCharger(); });
}
const B = '[data-veille-echec]';

test('échec sans succès depuis : bandeau avec date marocaine et cause, sans exécuter la cause', async ({ page }) => {
  await monter(page, { corps: { echec: { le: '2026-12-22T08:07:00Z', cause: 'portail indisponible <img src=x onerror="window.__x=1">', repare: false } } });
  await expect(page.locator(B)).toHaveCount(1);
  await expect(page.locator(B)).toContainText(/a échoué le 22\/12\/2026 à 0?[89]:07/);
  await expect(page.locator(B)).toContainText('Aucun passage n\'a réussi depuis');
  await expect(page.locator(B)).toContainText('portail indisponible <img');
  expect(await page.evaluate(() => window.__x)).toBeUndefined();
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.locator(B).evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
});
test('un passage a réussi depuis, ou aucun échec : pas de bandeau', async ({ page }) => {
  await monter(page, { corps: { echec: { le: '2026-12-22T08:07:00Z', cause: 'x', repare: true } } });
  await expect(page.locator(B)).toHaveCount(0);
  await page.evaluate(() => { S._veilleEchec = null; render(); });
  await expect(page.locator(B)).toHaveCount(0);
});
test('lecture impossible : le bandeau le dit au lieu de se taire', async ({ page }) => {
  await monter(page, { status: 500, corps: { error: 'x' } });
  await expect(page.locator(B)).toHaveAttribute('data-veille-echec', 'illisible');
});
