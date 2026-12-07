/* =========================================================================
 * GATE « ÉCRAN RENDU » — Veille AO, AO échus masqués par défaut (DG 07/12/2026 :
 * « je ne veux plus voir dans la liste des AO de la veille ceux dont la date a expirée »).
 * Sur l'écran MONTÉ :
 *   - par défaut, un AO dont la date limite est passée n'est pas dans la table ;
 *   - le nombre d'AO masqués est annoncé ([data-veille-echus]) : aucune exclusion muette ;
 *   - le choix « Toutes deadlines (avec echus) » les remontre et retire l'annonce.
 * Visée PAR MARQUEUR ([data-veille-ref], [data-veille-echus]), jamais par position.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');

const LISTES = /\/api\/(aos|marches|cautions|paiements|indices|bordereaux|banques|avenants|veille)/;

test('veille : AO échus masqués par défaut, comptés, et remontrés sur demande', async ({ page }) => {
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => LISTES.test(r.request().url())
    ? r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.nav === 'function' && typeof window.pgVeille === 'function' && !!window.S && !!window.MPEch);
  await page.evaluate(() => {
    var base = { source: 'marchespublics_gov_ma', statut: 'go', score: 70, heure_limite: '10:00', acheteur: 'COMMUNE TEST', objet: 'Objet test', dce_status: 'ready' };
    var aujourdhui = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
    S.veille = [
      Object.assign({}, base, { id: 'veille_test_ouvert', reference_ao: '01/OUVERT/2099', ref_consultation: '9000001', date_limite: '30/12/2099' }),
      Object.assign({}, base, { id: 'veille_test_jour_ouvert', reference_ao: '04/JOUR/OUVERT', ref_consultation: '9000004', date_limite: aujourdhui, heure_limite: '23:59' }),
      Object.assign({}, base, { id: 'veille_test_jour_echu', reference_ao: '05/JOUR/ECHU', ref_consultation: '9000005', date_limite: aujourdhui, heure_limite: '00:01' }),
      Object.assign({}, base, { id: 'veille_test_echu', reference_ao: '02/ECHU/2020', ref_consultation: '9000002', date_limite: '15/01/2020' }),
      Object.assign({}, base, { id: 'veille_test_echu2', reference_ao: '03/ECHU/2021', ref_consultation: '9000003', date_limite: '15/01/2021', statut: 'a_etudier' })
    ];
    S._vstatut = ''; S._vscoremin = 0; S._vsearch = '';
    nav('veille');
  });

  // Défaut : les 2 AO encore ouverts (dont celui du jour à 23:59) sont dans la table ; les 3 échus
  // (2 anciens + celui du jour dont l'heure est passée) sont comptés dans l'annonce.
  expect(await page.evaluate(() => S._vurgence)).toBe('non_echus');
  await expect(page.locator('tr[data-veille-ref]')).toHaveCount(2);
  await expect(page.locator('tr[data-veille-ref="01/OUVERT/2099"]')).toHaveCount(1);
  await expect(page.locator('tr[data-veille-ref="04/JOUR/OUVERT"]')).toHaveCount(1);
  await expect(page.locator('tr[data-veille-ref="05/JOUR/ECHU"]')).toHaveCount(0);
  const note = page.locator('[data-veille-echus]');
  await expect(note).toHaveCount(1);
  await expect(note).toHaveAttribute('data-veille-echus', '3');
  await expect(note).toContainText('3 AO echus masques');

  // « Toutes deadlines (avec echus) » : les 3 AO reviennent, l'annonce disparaît.
  const select = page.locator('select.fl').filter({ has: page.locator('option[value="non_echus"]') });
  await expect(select).toHaveCount(1);
  await select.selectOption('');
  await expect(page.locator('tr[data-veille-ref]')).toHaveCount(5);
  await expect(page.locator('tr[data-veille-ref="02/ECHU/2020"]')).toHaveCount(1);
  await expect(page.locator('tr[data-veille-ref="05/JOUR/ECHU"]')).toHaveCount(1);
  await expect(page.locator('[data-veille-echus]')).toHaveCount(0);

  // Retour au défaut depuis la liste déroulante : à nouveau 1 ligne et l'annonce.
  await select.selectOption('non_echus');
  await expect(page.locator('tr[data-veille-ref]')).toHaveCount(2);
  await expect(page.locator('[data-veille-echus]')).toHaveAttribute('data-veille-echus', '3');
});
