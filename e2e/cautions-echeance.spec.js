/* =========================================================================
 * GATE « ÉCRAN RENDU » — colonne « Échéance » de la liste des cautions (décision DG par délégation, 21/12/2026).
 * Vérifie sur le DOM, par MARQUEUR (jamais par position) :
 *   - trois états : absente (Proposer / Saisir), proposée (date, origine, confiance, Confirmer / Corriger), confirmée (date + origine) ;
 *   - provisoire : « sans objet » ;
 *   - Proposer appelle POST /api/caution-echeance { action: proposer } puis l'écran montre la proposition ;
 *   - Confirmer appelle { action: confirmer } puis la proposition disparaît et la date est confirmée ;
 *   - aucun identifiant technique dans la colonne (doctrine §1).
 * L'API est simulée : la fixture change d'état au fil des appels, comme la base le ferait.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');

let etat, appels;
function cautions() {
  const c1 = { id: 'c1', num: 'A', type: 'retenue_garantie', banque: 'FINEA', montant: 100000, statut: 'active', marcheId: 'm1', date_emission: '2025-01-10', acte: { blob: 'actes/a.pdf' } };
  if (etat === 'proposee') c1.date_echeance_proposee = { date: '2027-06-30', source: 'acte', confiance: 'haute', proposee_le: '2026-12-21T13:00:00Z' };
  if (etat === 'confirmee') { c1.date_echeance = '2027-06-30'; c1.date_echeance_source = 'acte_confirmee'; }
  const c2 = { id: 'c2', num: 'B', type: 'bonne_execution', banque: 'BMCE', montant: 5000, statut: 'active', marcheId: 'm1', date_emission: '2025-02-01', date_echeance: '2026-09-30', date_echeance_source: 'saisie' };
  return [c1, c2];
}

test.beforeEach(async ({ page }) => {
  etat = 'absente'; appels = [];
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => {
    const url = r.request().url();
    if (url.includes('/api/caution-echeance')) {
      const body = JSON.parse(r.request().postData() || '{}'); appels.push(body);
      if (body.action === 'proposer') { etat = 'proposee'; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, proposition: { date: '2027-06-30', source: 'acte', confiance: 'haute' }, raison: null }) }); }
      if (body.action === 'confirmer') { etat = 'confirmee'; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, date_echeance: '2027-06-30', source: 'acte_confirmee' }) }); }
      return r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"action inattendue"}' });
    }
    if (url.includes('/api/data/mp_cautions')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cautions()) });
    if (url.includes('/api/data/')) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.nav === 'function' && typeof window.pgCautions === 'function' && !!window.S);
  await page.evaluate(async () => {
    S.marches = [{ id: 'm1', ref: 'MRC-1', titre: 'Travaux X' }];
    S.aos = [{ id: 'ao1', ref: 'AO-1', statut: 'en_cours', caution_prov: { num: 'P1', banque: 'FINEA', montant: 20000, statut: 'active' } }];
    S.paiements = S.paiements || [];
    S.cautions = await apiList('cautions');
    nav('cautions');
  });
});

test('colonne « Échéance » : trois états par marqueur, Proposer → proposée → Confirmer → confirmée, provisoire sans objet', async ({ page }) => {
  const table = page.locator('.cauv2 table').first();
  await expect(table.locator('thead th', { hasText: 'Échéance' })).toHaveCount(1);
  await expect(page.locator('[data-echeance="absente"]')).toHaveCount(1);
  await expect(page.locator('[data-echeance="confirmee"]')).toHaveCount(1);
  await expect(page.locator('[data-echeance="confirmee"]').locator('..')).toContainText('saisie');
  await expect(page.locator('[data-echeance="sans-objet"]')).toHaveCount(1);
  await expect(page.locator('[data-action="proposer-echeance"]')).toHaveCount(1);
  await expect(page.locator('[data-action="saisir-echeance"]')).toHaveCount(1);

  await page.click('[data-action="proposer-echeance"]');
  await expect(page.locator('[data-echeance="proposee"]')).toHaveCount(1);
  expect(appels[0]).toEqual({ cautionId: 'c1', marcheId: 'm1', action: 'proposer' });
  const cellule = page.locator('[data-echeance="proposee"]').locator('..');
  await expect(cellule).toContainText('30/06/2027');
  await expect(cellule).toContainText("lue sur l'acte");
  await expect(cellule).toContainText('confiance haute');
  await expect(page.locator('[data-action="confirmer-echeance"]')).toHaveCount(1);
  await expect(page.locator('[data-action="proposer-echeance"]')).toHaveCount(0);

  await page.click('[data-action="confirmer-echeance"]');
  await expect(page.locator('[data-echeance="proposee"]')).toHaveCount(0);
  await expect(page.locator('[data-echeance="confirmee"]')).toHaveCount(2);
  expect(appels[1]).toEqual({ cautionId: 'c1', marcheId: 'm1', action: 'confirmer' });
  await expect(page.locator('[data-echeance="confirmee"]').first().locator('..')).toContainText('confirmée');
  await expect(page.locator('[data-echeance="absente"]')).toHaveCount(0);

  // Jamais un identifiant technique ni un tiret nu dans la colonne (doctrine §1, §2).
  const txt = await table.locator('tbody').textContent();
  expect(txt).not.toMatch(/\bc1\b|\bc2\b|\bm1\b|actes\//);
});
