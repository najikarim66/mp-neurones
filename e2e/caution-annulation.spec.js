/* =========================================================================
 * GATE « ÉCRAN RENDU » — décision 011 (21/12/2026) :
 *   - Cautions : le bouton « Annuler » demande un motif (obligatoire) puis appelle POST /api/caution-annulation { action: annuler } ;
 *     sans motif, aucun appel ; plus aucun DELETE sur les cautions ;
 *   - Cautions : le bouton d'échéance dit sa source (« Proposer depuis le marché ») ;
 *   - Marchés : sans date enregistrée, la réception définitive est affichée CALCULÉE (réception provisoire + délai de garantie) et le dit ;
 *     sans réception provisoire, ce qui manque est écrit ; un marché qui porte des cautions ne se supprime pas (alerte nommée, aucun appel).
 * ========================================================================= */
const { test, expect } = require('@playwright/test');

let appels, suppressions;
test.beforeEach(async ({ page }) => {
  appels = []; suppressions = [];
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => {
    const url = r.request().url(), method = r.request().method();
    if (method === 'DELETE') { suppressions.push(url); return r.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"refus"}' }); }
    if (url.includes('/api/caution-annulation')) { appels.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, caution: 'REF-1' }) }); }
    if (url.includes('/api/data/')) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.nav === 'function' && typeof window.pgCautions === 'function' && !!window.S);
  await page.evaluate(() => {
    S.marches = [
      { id: 'm1', ref: 'MRC-1', titre: 'Travaux X', maitre_ouvrage: 'MO', type: 'travaux', statut: 'en_cours', montant: 1, avancement: 0, date_reception_provisoire: '2026-01-31', delai_garantie_mois: 12 },
      { id: 'm2', ref: 'MRC-2', titre: 'Travaux Y', maitre_ouvrage: 'MO', type: 'travaux', statut: 'en_cours', montant: 1, avancement: 0 }
    ];
    S.cautions = [{ id: 'c1', num: 'A', referenceBanque: 'REF-1', type: 'bonne_execution', banque: 'FINEA', montant: 100000, statut: 'active', marche_id: 'm1', date_emission: '2025-01-10' }];
    S.aos = []; S.paiements = []; S.avenants = []; S.contrats = [];
    nav('cautions');
  });
});

test('caution : « Annuler » exige un motif, appelle l\'annulation tracée, jamais de suppression ; échéance « depuis le marché »', async ({ page }) => {
  await expect(page.locator('[data-action="proposer-echeance"]')).toHaveText('Proposer depuis le marché');
  await expect(page.locator('[data-action="annuler-caution"]')).toHaveText('Annuler');
  page.once('dialog', (d) => d.accept('   '));
  await page.click('[data-action="annuler-caution"]');
  expect(appels.length).toBe(0);
  page.once('dialog', (d) => { expect(d.message()).toContain('Motif'); d.accept('saisie en double'); });
  await page.click('[data-action="annuler-caution"]');
  await expect.poll(() => appels.length).toBe(1);
  expect(appels[0]).toEqual({ action: 'annuler', cautionId: 'c1', marcheId: 'm1', motif: 'saisie en double' });
  expect(suppressions.length).toBe(0);
});

test('marchés : réception définitive calculée et dite, manque écrit, marché avec caution non supprimable', async ({ page }) => {
  await page.evaluate(() => nav('marches'));
  await expect(page.locator('[data-rd="calculee"]')).toHaveText('calculée');
  await expect(page.locator('tr', { has: page.locator('[data-rd="calculee"]') })).toContainText('31/01/2027');
  await expect(page.locator('[data-rd="absente"]')).toHaveText('réception provisoire du marché non saisie');
  let message = '';
  page.once('dialog', (d) => { message = d.message(); d.accept(); });
  await page.evaluate(() => delMarche('m1'));
  expect(message).toContain('porte 1 caution');
  expect(suppressions.length).toBe(0);
});
