/* =========================================================================
 * GATE « ÉCRAN RENDU » — Formulaire de marché : avertissement de doublon et rappel « un contrat se range sous son marché » (boîte MP messages 021-022, 22/12/2026).
 * Cas réel : un contrat de maintenance saisi deux fois comme un marché, à une minute d'écart, sans un mot de l'écran.
 * Sur l'écran MONTÉ (Chromium), en jouant les gestes, données fictives :
 *  - le formulaire dit où se range un contrat, avec le lien qui y mène ;
 *  - un marché de même référence pour le même client : rien n'est enregistré, l'avertissement est DANS la fiche (aucune invite du navigateur) ;
 *  - « Revenir à la fiche » efface l'avertissement ; « Enregistrer quand même » enregistre ;
 *  - un marché sans doublon s'enregistre sans avertissement.
 * Visée PAR MARQUEUR ([data-…]), jamais par position.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');

const EXISTANT = { id: 'm1', ref: 'MRC-2026-014', titre: 'Maintenance des équipements', maitre_ouvrage: 'Commune de Testville', type: 'travaux', statut: 'en_cours', montant: 1000, avancement: 0, garantie: 5, delai_execution: 365, ordres_service: [], os_pieces: [] };
async function monter(page) {
  const posts = [];
  let dialogues = 0; page.on('dialog', (d) => { dialogues++; d.dismiss(); });
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => {
    const url = r.request().url();
    if (r.request().method() === 'POST' && url.includes('/api/data/mp_marches')) { const d = JSON.parse(r.request().postData()); posts.push(d); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) }); }
    if (url.includes('/api/data/mp_marches')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EXISTANT]) });
    if (url.includes('/api/data/')) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.newMarche === 'function' && !!window.S);
  await page.evaluate(async () => { S.marches = await apiList('marches'); S.contrats = []; S.cautions = []; S.aos = []; S.avenants = []; S.paiements = []; newMarche(); });
  await page.waitForSelector('#mref');
  return { posts, dialogues: () => dialogues };
}
async function remplir(page, ref, client) { await page.fill('#mref', ref); await page.fill('#mtitre', 'Contrat de maintenance'); await page.fill('#mmo', client); await page.fill('#mmnt', '5000'); }

test('nouveau marché : rappel « un contrat se range sous son marché », doublon averti dans la fiche, revenir ou enregistrer quand même', async ({ page }) => {
  const m = await monter(page);
  // Message 023 : le contrat peut être une fiche de marché — le rappel dit de cocher la case, puis de déposer le PDF.
  await expect(page.locator('[data-note-contrat]')).toContainText('cochez « Contrat à facturation récurrente », puis déposez le contrat (PDF)');
  await expect(page.locator('#mrecur')).not.toBeChecked();
  await expect(page.locator('#morig_id option')).toHaveCount(2);
  await remplir(page, 'mrc 2026/014', 'COMMUNE DE TESTVILLE');
  await page.locator('#mbox .mf .btn-prim').click();
  const av = page.locator('[data-doublon-marche]');
  await expect(av).toContainText('Un marché porte déjà cette référence pour ce client.');
  await expect(av).toContainText('Rien n\'est enregistré pour l\'instant');
  expect([m.posts.length, m.dialogues()]).toEqual([0, 0]);
  await av.locator('[data-action="doublon-revenir"]').click();
  await expect(page.locator('[data-doublon-marche]')).toHaveCount(0);
  await expect(page.locator('#mref')).toBeFocused();
  await page.locator('#mbox .mf .btn-prim').click();
  await expect(page.locator('[data-doublon-marche]')).toHaveCount(1);
  await page.locator('[data-action="doublon-continuer"]').click();
  await expect.poll(() => m.posts.length).toBe(1);
  expect(m.dialogues()).toBe(0);
});

test('marché sans doublon : enregistré sans avertissement ; fiche existante : le lien mène à ses contrats rattachés', async ({ page }) => {
  const m = await monter(page);
  await remplir(page, 'MRC-2026-099', 'Commune de Testville');
  await page.locator('#mbox .mf .btn-prim').click();
  await expect.poll(() => m.posts.length).toBe(1);
  await expect(page.locator('[data-doublon-marche]')).toHaveCount(0);
  await page.evaluate(() => editMarche('m1'));
  await expect(page.locator('#contrats-rattaches')).toHaveCount(1);
  // Marché de TRAVAUX ordinaire : les cartes du contrat existent mais restent fermées ; la case les ouvre sans rien enregistrer.
  await expect(page.locator('#m_contrat_cartes')).toHaveAttribute('data-recurrent', '0');
  await expect(page.locator('#m_contrat_cartes')).toBeHidden();
  await expect(page.locator('#mbox')).not.toHaveClass(/large/);
  await page.locator('#mrecur').check();
  await expect(page.locator('#m_contrat_cartes')).toBeVisible();
  await expect(page.locator('#m_contrat_cartes [data-action="deposer-contrat"]')).toHaveText('Déposer le contrat (PDF)');
  await page.locator('#mrecur').uncheck();
  await expect(page.locator('#m_contrat_cartes')).toBeHidden();
  // Enregistrer la fiche telle quelle : elle n'est pas son propre doublon.
  await page.locator('#mbox .mf .btn-prim').click();
  await expect(page.locator('[data-doublon-marche]')).toHaveCount(0);
});
