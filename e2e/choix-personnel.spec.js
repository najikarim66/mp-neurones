/* =========================================================================
 * GATE « ÉCRAN RENDU » — Choix « Moyens humains » sur le référentiel local des certifications (boîte MP message 015, 22/12/2026).
 * Sur l'écran MONTÉ (Chromium), en jouant les gestes, données fictives :
 *  - l'état de chaque certification est jugé à la date de dépôt, et c'est dit ; « expire bientôt » et « attestation absente » sont dits ;
 *  - une expirée n'est jointe que par une confirmation écrite : la zone s'ouvre sur « Joindre quand même… » ;
 *  - l'envoi porte la confirmation écrite de la personne cochée, et seulement celle-là ;
 *  - aucun texte sous 12 px.
 * Visée PAR MARQUEUR ([data-…]), jamais par position.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');
const F = require('../test/fixtures/etude-fixture.js');
const M = require('../public/etude-calc.js');

const etat = (c) => Object.assign({}, c, { etat: M.etatCertification(c, '2027-01-12', '2026-12-22', 30) });
const PERSONNEL = [
  { id: 'p1', nom: 'Salma Exemple', poste: 'Ingénieure courants faibles', certifications: [
    etat({ id: 'c1', intitule: 'Habilitation électrique B2V', organisme: 'Organisme Exemple', date_validite: '2028-03-13', scan: { blob: 'x/1.pdf', ext: 'pdf' } }),
    etat({ id: 'c2', intitule: 'Fibre optique niveau 2', organisme: 'Institut Exemple', date_validite: '2027-02-01', scan: { blob: 'x/2.pdf', ext: 'pdf' } })] },
  { id: 'p2', nom: 'Youssef Exemple', poste: 'Chef de chantier', certifications: [
    etat({ id: 'c3', intitule: 'Travail en hauteur', organisme: 'Organisme Exemple', date_validite: '2026-11-09', scan: { blob: 'x/3.pdf', ext: 'pdf' } }),
    etat({ id: 'c4', intitule: 'Certification réseau', organisme: 'Éditeur Exemple', date_validite: '2028-09-04' })] }];

test('choix local : états à la date de dépôt, expirée jointe seulement par confirmation écrite', async ({ page }) => {
  const posts = [];
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: /\/api\/(aos|marches|cautions|paiements|indices|bordereaux|banques|avenants|veille)/.test(r.request().url()) ? '[]' : '{}' }));
  const rep = F.reponseApi();
  rep.courante.resultat.pieces.push({ dossier: 'TECHNIQUE', piece: "Moyens humains : CV du personnel d'encadrement", article: 'RC art. 6', precision: '', sources: [] });
  await page.route('**/api/etudes?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rep) }));
  await page.route('**/api/coffre', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ documents: F.COFFRE, rappel_jours: 30, analyse_ia: true }) }));
  await page.route('**/api/etude-fichier?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ personnel: PERSONNEL, base: 'depot', date_reference: '2027-01-12' }) }));
  await page.route('**/api/etude-valider', (r) => { posts.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.etudeOuvrir === 'function' && !!window.MPEtudeUI && !!window.S);
  await page.evaluate(() => window.etudeOuvrir('veille_fixture', 'dossier'));
  await page.locator('[data-valider="moyens_humains"]').first().click();
  const vue = page.locator('[data-vue="choix-personnel"]');
  await expect(vue).toBeVisible();
  await expect(vue).toHaveAttribute('data-base', 'depot');
  await expect(vue).toContainText('jugés à la date de dépôt de l\'offre, le 12/01/2027');
  await expect(vue.locator('[data-certif="Fibre optique niveau 2"]')).toHaveAttribute('data-etat', 'bientot');
  await expect(vue.locator('[data-certif="Fibre optique niveau 2"]')).toContainText('20 jours après le dépôt');
  await expect(vue.locator('[data-certif="Travail en hauteur"]')).toHaveAttribute('data-etat', 'expire');
  await expect(vue.locator('[data-certif="Certification réseau"] [data-mh-sans-scan]')).toContainText('attestation absente : rien à joindre');
  const conf = vue.locator('.crh-conf[data-cert="c3"]');
  await expect(conf).toBeHidden();
  await vue.locator('[data-mh-quand-meme="c3"]').click();
  await expect(conf).toBeVisible();
  await conf.locator('textarea').fill('Renouvellement en cours, demandé par le client.');
  await vue.locator('[data-personne="Salma Exemple"] .et-pers-ck').check();
  await vue.locator('[data-personne="Youssef Exemple"] .et-pers-ck').check();
  const petits = await vue.evaluate((el) => Array.from(el.querySelectorAll('*')).filter((x) => x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map((x) => x.textContent.trim().slice(0, 30)));
  expect(petits).toEqual([]);
  await page.locator('#mbox .mf .btn-prim').click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].quoi).toBe('moyens_humains');
  expect(posts[0].choix).toEqual([
    { id: 'p1', nom: 'Salma Exemple', poste: 'Ingénieure courants faibles' },
    { id: 'p2', nom: 'Youssef Exemple', poste: 'Chef de chantier', confirmations: [{ cert_id: 'c3', texte: 'Renouvellement en cours, demandé par le client.' }] }]);
});
