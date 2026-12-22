/* =========================================================================
 * GATE « ÉCRAN RENDU » — Certifications du personnel lues chez RH, à joindre au dossier (maquette validée, boîte MP message 013, 22/12/2026).
 * Sur l'écran MONTÉ (Chromium), en jouant les gestes, RH simulé par le module partagé sur des données fictives :
 *  - la liste vient de la lecture de RH : personnes actives seulement, état de chaque certification jugé à la date de dépôt ;
 *  - rien n'est coché d'office ; une expirée ne se coche que par sa confirmation écrite ; attestation absente : case inactive ;
 *  - « Joindre au dossier » envoie les seules cases cochées, avec la confirmation écrite de l'expirée ;
 *  - RH illisible : aucune liste, l'état est dit ; liaison refusée : dit ; sans date de dépôt : « jugés à ce jour » ;
 *  - aucun texte sous 12 px ; au téléphone, aucun débordement horizontal.
 * Visée PAR MARQUEUR ([data-…]), jamais par position.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');
const F = require('../test/fixtures/etude-fixture.js');
const M = require('../public/etude-calc.js');

const P = (n) => String(n).repeat(16);
const RH = { lu_le: '2026-12-21T15:42:00.000Z', illisibles: [], personnes: [
  { cle: P('a'), prenom: 'Salma', nom: 'Exemple', poste: 'Ingénieure courants faibles', statut: 'actif', certifications: [
    { cle: P(1), intitule: 'Habilitation électrique B2V', organisme: 'Organisme Exemple Formation', obtenue_le: '2025-03-14', valide_jusqu_au: '2028-03-13', scan: true },
    { cle: P(2), intitule: 'Fibre optique — niveau 2', organisme: 'Institut Exemple', obtenue_le: '2024-02-02', valide_jusqu_au: '2027-02-01', scan: true }] },
  { cle: P('b'), prenom: 'Youssef', nom: 'Exemple', poste: 'Chef de chantier', statut: 'actif', certifications: [
    { cle: P(3), intitule: 'Travail en hauteur', organisme: 'Organisme Exemple Formation', obtenue_le: '2023-11-10', valide_jusqu_au: '2026-11-09', scan: true },
    { cle: P(4), intitule: 'Chef de projet certifié', organisme: 'Institut Exemple', obtenue_le: '2022-06-20', valide_jusqu_au: null, scan: true }] },
  { cle: P('c'), prenom: 'Karim', nom: 'Exemple', poste: 'Technicien réseau', statut: 'actif', certifications: [
    { cle: P(5), intitule: 'Certification réseau — associé', organisme: 'Éditeur Exemple', obtenue_le: '2025-09-05', valide_jusqu_au: '2028-09-04', scan: false }] },
  { cle: P('d'), prenom: 'Nadia', nom: 'Exemple', poste: 'Conductrice de travaux', statut: 'actif', certifications: [] },
  { cle: P('e'), prenom: 'Ancien', nom: 'Salarié', poste: 'Technicien', statut: 'sorti', certifications: [
    { cle: P(6), intitule: 'Habilitation électrique B1V', organisme: 'Organisme Exemple Formation', obtenue_le: '2025-01-01', valide_jusqu_au: '2029-01-01', scan: true }] }] };
const lecture = (dateDepot) => M.lectureCertifsRH(RH, { dateDepot, aujourdhui: '2026-12-21', jours: 30 });

async function monter(page, reponse) {
  const posts = [];
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: /\/api\/(aos|marches|cautions|paiements|indices|bordereaux|banques|avenants|veille)/.test(r.request().url()) ? '[]' : '{}' }));
  await page.route('**/api/etudes?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(F.reponseApi()) }));
  await page.route('**/api/coffre', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ documents: F.COFFRE, rappel_jours: 30, analyse_ia: true }) }));
  await page.route('**/api/certifications-rh**', (r) => {
    if (r.request().method() === 'POST') { posts.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, jointes: [] }) }); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reponse) });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.etudeOuvrir === 'function' && !!window.MPEtudeUI && !!window.S);
  await page.evaluate(() => window.etudeOuvrir('veille_fixture', 'dossier'));
  await expect(page.locator('[data-section="dossier"]')).toBeVisible();
  return posts;
}
const ouvrir = async (page) => { await page.locator('[data-crh="ouvrir"]').click(); await expect(page.locator('[data-vue="certifications-rh"]')).toBeVisible(); };

test('la liste lue chez RH : personnes actives, états à la date de dépôt, rien de coché d\'office', async ({ page }) => {
  await monter(page, { lecture: lecture('2027-01-12'), jointes: [] });
  await expect(page.locator('[data-crh-jointes]')).toHaveAttribute('data-crh-jointes', '0');
  await expect(page.locator('[data-crh-jointes]')).toContainText('aucune attestation lue chez RH jointe au dossier');
  await ouvrir(page);
  const vue = page.locator('[data-vue="certifications-rh"]');
  await expect(vue).toHaveAttribute('data-lecture', '1');
  await expect(vue.locator('.crh-source')).toContainText('Lu chez RH');
  await expect(vue.locator('.crh-source')).toContainText('4 personnes actives · 5 certifications · dépôt de l\'offre le 12/01/2027');
  await expect(vue.locator('[data-personne]')).toHaveCount(4);
  await expect(vue.locator('[data-personne="Ancien Salarié"]')).toHaveCount(0);
  await expect(vue.locator('[data-crh-exclus]')).toContainText('1 sortie, non proposée');
  await expect(vue.locator('[data-certif="Habilitation électrique B2V"]')).toHaveAttribute('data-etat', 'valide');
  await expect(vue.locator('[data-certif="Fibre optique — niveau 2"]')).toContainText('le 01/02/2027, 20 jours après le dépôt');
  await expect(vue.locator('[data-certif="Travail en hauteur"]')).toHaveAttribute('data-etat', 'expiree');
  await expect(vue.locator('[data-certif="Chef de projet certifié"]')).toContainText('sans date de fin');
  await expect(vue.locator('[data-certif="Certification réseau — associé"] [data-crh-sans-scan]')).toContainText('attestation absente chez RH : rien à joindre');
  await expect(vue.locator('[data-personne="Nadia Exemple"] [data-crh-aucune]')).toContainText('Aucune certification saisie chez RH pour cette personne.');
  // Rien n'est coché d'office : la maquette montrait des cases cochées en exemple, aucune ne devient un défaut.
  await expect(vue.locator('.crh-ck:checked')).toHaveCount(0);
  await expect(page.locator('#mbox [data-crh-compte]')).toHaveAttribute('data-crh-compte', '0');
  await expect(vue.locator('[data-certif="Travail en hauteur"] .crh-ck')).toBeDisabled();
  await expect(vue.locator('[data-certif="Certification réseau — associé"] .crh-ck')).toBeDisabled();
  const petits = await vue.evaluate((el) => Array.from(el.querySelectorAll('*')).filter((x) => x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map((x) => x.textContent.trim().slice(0, 30)));
  expect(petits).toEqual([]);
});

test('une expirée ne se joint que par une confirmation écrite ; l\'envoi porte les seules cases cochées', async ({ page }) => {
  const posts = await monter(page, { lecture: lecture('2027-01-12'), jointes: [] });
  await ouvrir(page);
  const vue = page.locator('[data-vue="certifications-rh"]');
  await page.locator('[data-crh="joindre"]').click();
  await expect(vue.locator('[data-crh-err]')).toContainText('Aucune attestation cochée');
  expect(posts.length).toBe(0);
  await vue.locator('[data-certif="Habilitation électrique B2V"] .crh-ck').check();
  await expect(page.locator('#mbox [data-crh-compte]')).toContainText('1 attestation cochée');
  const conf = vue.locator('.crh-conf');
  await expect(conf).toBeHidden();
  await vue.locator('[data-crh="quand-meme"]').click();
  await expect(conf).toBeVisible();
  await conf.locator('textarea').fill('oui');
  await expect(vue.locator('[data-certif="Travail en hauteur"] .crh-ck')).not.toBeChecked();
  await conf.locator('textarea').fill('Demandée par le maître d\'ouvrage, renouvellement en cours.');
  await expect(vue.locator('[data-certif="Travail en hauteur"] .crh-ck')).toBeChecked();
  await expect(page.locator('#mbox [data-crh-compte]')).toContainText('2 attestations cochées');
  await page.locator('[data-crh="joindre"]').click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].action).toBe('joindre');
  expect(posts[0].choix).toEqual([
    { personne: P('a'), certification: P(1), confirmation: null },
    { personne: P('b'), certification: P(3), confirmation: 'Demandée par le maître d\'ouvrage, renouvellement en cours.' }]);
});

test('déjà joint : les cases reviennent cochées ; « Ne rien joindre » envoie le retrait', async ({ page }) => {
  const posts = await monter(page, { lecture: lecture('2027-01-12'), jointes: [{ personne: P('a'), certification: P(2), personne_nom: 'Salma Exemple', intitule: 'Fibre optique — niveau 2', expiree: false }] });
  await ouvrir(page);
  await expect(page.locator('[data-vue="certifications-rh"] .crh-ck:checked')).toHaveCount(1);
  await expect(page.locator('[data-certif="Fibre optique — niveau 2"] .crh-ck')).toBeChecked();
  await page.locator('[data-crh="retirer"]').click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].action).toBe('retirer');
});

test('RH illisible : aucune liste, l\'état est dit ; liaison refusée : dite', async ({ page }) => {
  await monter(page, { illisible: 'personnel illisible (raison rendue par RH)', jointes: [] });
  await ouvrir(page);
  const vue = page.locator('[data-vue="certifications-rh"]');
  await expect(vue).toHaveAttribute('data-lecture', '0');
  await expect(vue.locator('[data-crh-etat="illisible"]')).toContainText('Rien n\'est proposé, rien n\'est compté comme « aucune certification »');
  await expect(vue.locator('[data-personne]')).toHaveCount(0);
  await expect(vue.locator('[data-crh-aucune]')).toHaveCount(0);
  await expect(page.locator('[data-crh="joindre"]')).toHaveCount(0);
});

test('liaison refusée, et étude sans date de dépôt : états jugés à ce jour, dit', async ({ page }) => {
  await monter(page, { refusee: 'RH a refusé l\'échange : clé d\'échange refusée', jointes: [] });
  await ouvrir(page);
  await expect(page.locator('[data-crh-etat="refusee"]')).toContainText('À signaler au directeur');
  await page.unroute('**/api/certifications-rh**');
  await page.route('**/api/certifications-rh**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ lecture: lecture(null), jointes: [] }) }));
  await page.locator('[data-crh="relire"]').click();
  await expect(page.locator('[data-crh-sans-depot]')).toContainText('date de dépôt non renseignée sur l\'étude');
  await expect(page.locator('.crh-source')).toContainText('jugés à ce jour (21/12/2026)');
  await expect(page.locator('[data-certif="Fibre optique — niveau 2"]')).toHaveAttribute('data-etat', 'valide');
});

test('au téléphone : aucun débordement horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await monter(page, { lecture: lecture('2027-01-12'), jointes: [] });
  await ouvrir(page);
  const d = await page.locator('#mbox').evaluate((el) => ({ large: el.scrollWidth > el.clientWidth + 1, vue: document.querySelector('[data-vue="certifications-rh"]').scrollWidth > document.querySelector('[data-vue="certifications-rh"]').clientWidth + 1 }));
  expect(d).toEqual({ large: false, vue: false });
});
