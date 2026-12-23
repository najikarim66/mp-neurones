/* =========================================================================
 * GATE « ÉCRAN RENDU » — décision 011 et maquette-cautions-annulees-2112 validée le 21/12/2026 :
 *   - Cautions : « Annuler » ouvre une FENÊTRE DE LA PAGE (plus d'invite du navigateur) avec le motif obligatoire ; sans motif, aucun
 *     appel et l'erreur est écrite ; avec motif, POST /api/caution-annulation { action: annuler } ; jamais de DELETE ;
 *   - bloc replié « Cautions annulées » : libellé, motif, qui, quand, bouton « Rétablir » → { action: retablir } ; « 0 caution annulée » écrit ;
 *   - le bouton d'échéance dit sa source (« Proposer depuis le marché ») ;
 *   - Marchés : réception définitive calculée et dite, manque écrit, marché avec caution non supprimable.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');

let appels, suppressions, annulees, dialogues;
test.beforeEach(async ({ page }) => {
  appels = []; suppressions = []; dialogues = 0;
  annulees = [{ archiveId: 'ann_1', marcheId: 'm1', caution: 'REF-0', type: 'retenue_garantie', banque: 'FINEA', montant: 50000, motif: 'saisie en double', annulee_par: 'gestionnaire', annulee_le: '2026-12-21T21:04:00Z' }];
  page.on('dialog', (d) => { dialogues++; d.accept(); });
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => {
    const url = r.request().url(), method = r.request().method();
    if (method === 'DELETE') { suppressions.push(url); return r.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"refus"}' }); }
    if (url.includes('/api/caution-annulation')) {
      const b = JSON.parse(r.request().postData() || '{}'); appels.push(b);
      if (b.action === 'lister') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, annulees }) });
      if (b.action === 'retablir') { annulees = []; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, caution: 'REF-0' }) }); }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, caution: 'REF-1' }) });
    }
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

test('caution : fenêtre de motif dans la page, annulation tracée, jamais de suppression ; bloc « Cautions annulées » et rétablissement', async ({ page }) => {
  await expect(page.locator('[data-action="proposer-echeance"]')).toHaveText('Proposer depuis le marché');
  // Bloc replié : une annulée, avec motif, qui, quand.
  const bloc = page.locator('#cautions-annulees');
  await expect(bloc).toHaveAttribute('data-nb', '1');
  await bloc.locator('summary').click();
  await expect(bloc.locator('[data-caution-annulee]')).toContainText('REF-0');
  await expect(bloc.locator('[data-caution-annulee]')).toContainText('Motif : saisie en double');
  await expect(bloc.locator('[data-caution-annulee]')).toContainText('21/12/2026');
  await expect(bloc.locator('[data-caution-annulee]')).toContainText('marché MRC-1');
  // Annuler : fenêtre de la page, motif obligatoire.
  await page.locator('.cauv2 table [data-action="annuler-caution"]').click();
  const fen = page.locator('[data-vue="annuler-caution"]');
  await expect(fen).toContainText('Annuler la caution REF-1');
  await expect(fen).toContainText('marché MRC-1');
  await fen.locator('[data-action="confirmer-annulation"]').click();
  await expect(page.locator('#ann_err')).toContainText('Motif obligatoire');
  expect(appels.filter((a) => a.action === 'annuler').length).toBe(0);
  await fen.locator('[data-action="ne-pas-annuler"]').click();
  await expect(fen).toHaveCount(0);
  await page.locator('.cauv2 table [data-action="annuler-caution"]').click();
  await page.fill('#ann_motif', 'saisie en double');
  await page.locator('[data-action="confirmer-annulation"]').click();
  await expect.poll(() => appels.filter((a) => a.action === 'annuler').length).toBe(1);
  expect(appels.filter((a) => a.action === 'annuler')[0]).toEqual({ action: 'annuler', cautionId: 'c1', marcheId: 'm1', motif: 'saisie en double' });
  await expect(page.locator('[data-vue="annuler-caution"]')).toHaveCount(0);
  expect(suppressions.length).toBe(0);
  expect(dialogues).toBe(0); // aucune invite du navigateur
  // Rétablir.
  await page.evaluate(() => { document.getElementById('cautions-annulees').open = true; });
  await page.locator('[data-action="retablir-caution"]').click();
  await expect.poll(() => appels.filter((a) => a.action === 'retablir').length).toBe(1);
  expect(appels.filter((a) => a.action === 'retablir')[0]).toEqual({ action: 'retablir', archiveId: 'ann_1', marcheId: 'm1' });
  await expect(page.locator('#cautions-annulees')).toHaveAttribute('data-nb', '0');
  await page.evaluate(() => { document.getElementById('cautions-annulees').open = true; });
  await expect(page.locator('#cautions-annulees [data-vide]')).toHaveText('0 caution annulée.');
});

test('marchés : réception définitive calculée et dite, manque écrit, marché avec caution non supprimable', async ({ page }) => {
  await page.evaluate(() => nav('marches'));
  await expect(page.locator('[data-rd="calculee"]')).toHaveText('calculée');
  await expect(page.locator('tr', { has: page.locator('[data-rd="calculee"]') })).toContainText('31/01/2027');
  await expect(page.locator('[data-rd="absente"]')).toHaveText('réception provisoire du marché non saisie');
  // Message 028 : le refus est dit DANS la page (composant d'accusé), plus par une invite du navigateur.
  let invites = 0; page.removeAllListeners('dialog'); page.on('dialog', (d) => { invites++; d.accept(); });
  await page.evaluate(() => delMarche('m1'));
  await expect(page.locator('#accuse [data-acc="echec"]')).toContainText('porte 1 caution');
  expect(invites).toBe(0);
  expect(suppressions.length).toBe(0);
});
