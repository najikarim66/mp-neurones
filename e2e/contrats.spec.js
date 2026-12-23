/* =========================================================================
 * GATE « ÉCRAN RENDU » — contrats rattachés à un marché (boîte MP message 008, 21/12/2026).
 *   - la fiche marché porte la section « Contrats rattachés » (vide, bouton « + Contrat rattaché ») ;
 *   - le formulaire du contrat crée une fiche dans mp_contrats (POST /api/data/mp_contrats) rattachée au marché, puis s'ouvre ;
 *   - la fiche contrat porte sa section ordres de service avec la cible « contrat » : « Déposer et lire » envoie cible: contrat et contratId ;
 *   - une saisie refusée (sans référence) est nommée et rien n'est envoyé.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');

let contrats, appelsOs;
test.beforeEach(async ({ page }) => {
  contrats = []; appelsOs = [];
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => {
    const url = r.request().url(), method = r.request().method();
    if (url.includes('/api/ordre-service')) { appelsOs.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, refus: 'sans_os', raison: 'aucun ordre de service reconnu (essai)' }) }); }
    if (url.includes('/api/data/mp_contrats')) {
      if (method === 'POST') { const doc = JSON.parse(r.request().postData() || '{}'); contrats = contrats.filter((c) => c.id !== doc.id).concat([doc]); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(doc) }); }
      const m = url.match(/mp_contrats\/([^?]+)/);
      if (m) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(contrats.find((c) => c.id === decodeURIComponent(m[1])) || null) });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(contrats) });
    }
    if (/\/api\/data\/mp_marches\/m1/.test(url)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(marche()) });
    if (url.includes('/api/data/mp_marches')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([marche()]) });
    if (url.includes('/api/data/')) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.editMarche === 'function' && !!window.S);
  await page.evaluate(async () => { S.marches = await apiList('marches'); S.contrats = []; S.cautions = []; S.aos = []; S.avenants = []; S.paiements = []; editMarche('m1'); });
  await page.waitForSelector('#contrats-rattaches');
});
function marche() { return { id: 'm1', ref: '18/2026', titre: 'Maintenance des équipements', maitre_ouvrage: 'MO', type: 'services', statut: 'en_cours', montant: 1000, avancement: 0, garantie: 5, delai_execution: 365, ordres_service: [], os_pieces: [] }; }

test('contrat rattaché : section, création rattachée au marché, fiche contrat avec ordres de service en cible contrat, refus nommé', async ({ page }) => {
  await expect(page.locator('#contrats-rattaches')).toHaveAttribute('data-contrats', '0');
  await page.click('[data-action="ajouter-contrat"]');
  await expect(page.locator('#ct_ref')).toHaveCount(1);
  // Refus nommé : sans référence, rien n'est envoyé.
  // Message 028 : le refus de saisie est dit DANS la page, la fenêtre reste ouverte.
  await page.click('#mbox .mf .btn-prim');
  await expect(page.locator('#accuse [data-acc="echec"]')).toContainText('référence du contrat requise');
  expect(contrats.length).toBe(0);
  // Saisie complète → fiche créée et rattachée, puis ouverte.
  await page.fill('#ct_ref', 'CM-18/2026');
  await page.fill('#ct_objet', 'Maintenance préventive');
  await page.fill('#ct_duree', '12');
  await page.selectOption('#ct_period', 'trimestrielle');
  await page.fill('#ct_tva', '20');
  await page.fill('#ct_dnotif', '2026-12-01');
  await page.click('#mbox .mf .btn-prim');
  await page.waitForFunction(() => !!document.getElementById('os-pieces') && document.getElementById('os-pieces').getAttribute('data-os-cible') === 'contrat');
  expect(contrats.length).toBe(1);
  expect(contrats[0].marche_id).toBe('m1'); expect(contrats[0].marche_ref).toBe('18/2026'); expect(contrats[0].client).toBe('MO'); expect(contrats[0].type_doc).toBe('contrat');
  expect(contrats[0].facturation.periodicite).toBe('trimestrielle'); expect(contrats[0].facturation.tva_pct).toBe(20); expect(contrats[0].duree_mois).toBe(12); expect(contrats[0].date_notification).toBe('2026-12-01');
  // Fiche contrat : dates dérivées (cautionnement daté par la notification + délai), ordre de service en cible contrat.
  await expect(page.locator('[data-vue="contrat"] h3')).toContainText('Contrat CM-18/2026');
  await expect(page.locator('[data-jalon="notification"]')).toContainText('01/12/2026');
  await expect(page.locator('[data-jalon="notification"]')).toContainText('saisie');
  await expect(page.locator('[data-jalon="commencement"]')).toContainText('à confirmer');
  await expect(page.locator('[data-jalon="fin_periode"]')).toContainText('à confirmer');
  await expect(page.locator('[data-caution-def="sans-date"]')).toContainText('à renseigner');
  await expect(page.locator('[data-vue="contrat"]')).toContainText('non renseigné dans MP');
  await expect(page.locator('[data-vue="contrat"]')).toContainText("Lu par l'ERP pour la facturation");
  await page.setInputFiles('#os_file', { name: 'OS.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 os') });
  await page.click('[data-action="lire-os"]');
  await expect(page.locator('[data-os-refus="sans_os"]')).toBeVisible();
  expect(appelsOs[0].cible).toBe('contrat'); expect(appelsOs[0].marcheId).toBe(contrats[0].id);
  // Retour au marché : la section liste le contrat.
  await page.click('[data-action="retour-marche"]');
  await expect(page.locator('#contrats-rattaches')).toHaveAttribute('data-contrats', '1');
  await expect(page.locator('[data-contrat]')).toContainText('CM-18/2026');
  await expect(page.locator('[data-contrat]')).toContainText('trimestrielle');
});
