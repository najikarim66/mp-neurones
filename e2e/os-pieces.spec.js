/* =========================================================================
 * GATE « ÉCRAN RENDU » — fiche marché : section « Ordres de service — pièces et dates » (boîte MP message 005, 21/12/2026).
 * Vérifie sur le DOM, par MARQUEUR :
 *   - la section est présente dans la fiche d'un marché, avec les dates dérivées « à renseigner » quand la fiche ne porte rien ;
 *   - « Déposer et lire l'ordre de service » appelle POST /api/ordre-service { action: lire } puis la proposition s'affiche
 *     (champs pré-remplis, confiance, référence lue) ;
 *   - un refus « autre marché » s'affiche nommément, rien ne change ;
 *   - « Confirmer » appelle { action: confirmer, saisie } puis la pièce passe « Confirmé », la date de commencement de la fiche
 *     et son origine apparaissent, le champ Date commencement du formulaire est mis à jour.
 * L'API est simulée : la fiche change d'état au fil des appels, comme la base le ferait.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');

let etat, appels, refus;
function marche() {
  const m = { id: 'm1', ref: '18/2026', titre: 'Maintenance des équipements', maitre_ouvrage: 'MO', type: 'services', statut: 'en_cours', montant: 1000, avancement: 0, garantie: 5, delai_execution: 365, ordres_service: [], os_pieces: [] };
  const lecture = { type_os: 'commencement', numero: '01', reference: null, date: '2026-12-10', date_commencement: '2026-12-15', deduction: 'cinq jours après la date du présent ordre', pages: [2], confiances: { nature: 'lu', numero: 'lu', date: 'lu', date_commencement: 'douteux' }, marche_reference_lue: '18/2026', notification: { reference: 'DAF/0457', date: '2026-12-01', pages: [1], confiances: {} } };
  if (etat === 'propose') m.os_pieces = [{ id: 'os_abc', statut: 'propose', type_os: 'commencement', lecture, pages: 2, piece: { nom_original: 'OS.pdf' } }];
  if (etat === 'confirme') { m.os_pieces = [{ id: 'os_abc', statut: 'confirme', type_os: 'commencement', lecture, pages: 2, confirme: { numero: '01', date: '2026-12-10', date_commencement: '2026-12-15', date_notification: '2026-12-01' }, confirme_le: '2026-12-21T15:00:00Z' }]; m.date_commencement = '2026-12-15'; m.date_commencement_source = 'ordre de service n° 01 du 2026-12-10'; m.date_commencement_confirme_le = '2026-12-21T15:00:00Z'; m.date_notification = '2026-12-01'; m.date_notification_source = 'lettre de notification réf. DAF/0457 du 2026-12-01'; m.date_fin_calculee = '2027-12-15'; }
  return m;
}

test.beforeEach(async ({ page }) => {
  etat = 'vide'; appels = []; refus = false;
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => {
    const url = r.request().url();
    if (url.includes('/api/ordre-service')) {
      const body = JSON.parse(r.request().postData() || '{}'); appels.push(body);
      if (body.action === 'lire') {
        if (refus) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, refus: 'autre_marche', raison: 'ce document cite un autre marché que celui de la fiche', reference_lue: '19/2026', pages: 2 }) });
        etat = 'propose'; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, pages: 2, documents: [{ type: 'notification', pages: [1] }, { type: 'ordre_service', pages: [2] }], piece: { id: 'os_abc', statut: 'propose' } }) });
      }
      if (body.action === 'confirmer') { etat = 'confirme'; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, date_commencement: '2026-12-15', date_fin_calculee: '2027-12-15' }) }); }
      return r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"action inattendue"}' });
    }
    if (/\/api\/data\/mp_marches\/m1/.test(url)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(marche()) });
    if (url.includes('/api/data/mp_marches')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([marche()]) });
    if (url.includes('/api/data/')) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.editMarche === 'function' && !!window.S);
  await page.evaluate(async () => { S.marches = await apiList('marches'); S.cautions = []; S.aos = []; S.avenants = []; S.paiements = []; editMarche('m1'); });
  await page.waitForSelector('#os-pieces');
});

test('fiche marché : section ordres de service, lecture → proposition, refus nommé, confirmation → dates posées', async ({ page }) => {
  // État vide : dates dérivées « à renseigner / à confirmer », aucune pièce.
  await expect(page.locator('#os-pieces')).toHaveAttribute('data-os-pieces', '0');
  await expect(page.locator('[data-derivee="fin_execution"]')).toContainText('à confirmer');
  await expect(page.locator('[data-derivee="fin_periode"]')).toContainText('à confirmer');
  await expect(page.locator('[data-origine-commencement]')).toContainText('non renseignée');

  // Refus « autre marché » : affiché nommément, rien ne change.
  refus = true;
  await page.setInputFiles('#os_file', { name: 'autre.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 autre') });
  await page.click('[data-action="lire-os"]');
  await expect(page.locator('[data-os-refus="autre_marche"]')).toContainText('autre marché');
  await expect(page.locator('#os-pieces')).toHaveAttribute('data-os-pieces', '0');
  expect(appels[0].action).toBe('lire'); expect(appels[0].marcheId).toBe('m1'); expect(appels[0].content_type).toBe('application/pdf');

  // Lecture réussie : proposition affichée, champs pré-remplis.
  refus = false;
  await page.setInputFiles('#os_file', { name: 'OS.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 os') });
  await page.click('[data-action="lire-os"]');
  await expect(page.locator('[data-os-piece="propose"]')).toHaveCount(1);
  await expect(page.locator('#osp_dc_os_abc')).toHaveValue('2026-12-15');
  await expect(page.locator('#osp_num_os_abc')).toHaveValue('01');
  await expect(page.locator('#osp_dn_os_abc')).toHaveValue('2026-12-01');
  await expect(page.locator('[data-os-piece="propose"]')).toContainText('lecture douteuse');
  await expect(page.locator('[data-vue="lecture-os"]')).toContainText('cohérente avec la fiche');
  await expect(page.locator('[data-vue="lecture-os"]')).toContainText('Ce que « Confirmer » fera');
  await expect(page.locator('.osv-onglet')).toHaveCount(2);
  await expect(page.locator('#osv_feuille')).toHaveAttribute('src', /type=ordre_service.*#page=2$/);
  await page.click('.osv-onglet >> nth=0');
  await expect(page.locator('#osv_feuille')).toHaveAttribute('src', /#page=1$/);
  await expect(page.locator('[data-vue="lecture-os"] a[href*="type=ordre_service"]')).toHaveCount(1);

  // Confirmation : appel avec la saisie, pièce confirmée, dates posées, formulaire mis à jour.
  await page.click('[data-action="confirmer-os"]');
  await expect(page.locator('[data-os-piece="confirme"]')).toHaveCount(1);
  const conf = appels.filter((a) => a.action === 'confirmer')[0];
  expect(conf.pieceId).toBe('os_abc'); expect(conf.saisie.date_commencement).toBe('2026-12-15'); expect(conf.saisie.type_os).toBe('commencement'); expect(conf.saisie.date_notification).toBe('2026-12-01');
  await expect(page.locator('[data-origine-commencement]')).toContainText('ordre de service n° 01');
  await expect(page.locator('[data-derivee="fin_execution"]')).toContainText('15/12/2027');
  await expect(page.locator('[data-derivee="limite_caution_definitive"]')).toContainText('à renseigner');
  await expect(page.locator('#mdcom')).toHaveValue('2026-12-15');
  // Jamais un identifiant technique ni un chemin de stockage dans la section.
  const txt = await page.locator('#os-pieces').textContent();
  expect(txt).not.toMatch(/\bm1\b|ordres-service\//);
});
