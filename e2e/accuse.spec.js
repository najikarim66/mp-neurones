/* =========================================================================
 * GATE « ÉCRAN RENDU » — Accusé d'enregistrement (boîte MP message 028, 23/12/2026).
 * Défaut signalé par le directeur : « à chaque fois que je fais enregistrer dans n'importe quelle page, je n'ai pas la confirmation à l'écran
 * que ça a été fait ». Rouge sur l'écran d'avant : le composant #accuse n'existait pas.
 *
 * Sur l'écran MONTÉ (Chromium), en jouant les gestes, données fictives. Le composant est UNIQUE et se tient à la porte de toutes les écritures
 * (apiFetch) : ce qui est prouvé ici sur des gestes de familles différentes vaut pour tous, et test/accuse.test.js interdit qu'une écriture
 * passe à côté. Familles jouées : enregistrer une fiche (fenêtre qui reste), créer une fiche, supprimer, refus de saisie, message simple.
 * Pour chacune : réussite → confirmation APRÈS la réponse du serveur ; erreur 500, session expirée, réseau coupé → message qui reste,
 * fenêtre ouverte, saisie intacte ; double clic → une seule écriture. Aucune invite du navigateur.
 * Visée PAR MARQUEUR ([data-acc…]), jamais par position.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');

const FICHE = { id: 'm1', ref: 'MRC-2026-014', titre: 'Maintenance des équipements', maitre_ouvrage: 'Commune de Testville', type: 'travaux', statut: 'en_cours', montant: 1000, avancement: 0, garantie: 5, delai_execution: 365, ordres_service: [], os_pieces: [] };
async function monter(page) {
  const etat = { mode: 'ok', lent: 0, ecritures: [], invites: 0 };
  page.on('dialog', (d) => { etat.invites++; d.accept(); });
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', async (r) => {
    const q = r.request(), url = q.url(), ecrit = q.method() !== 'GET';
    if (ecrit) {
      etat.ecritures.push(q.method() + ' ' + new URL(url).pathname);
      if (etat.lent) await new Promise((ok) => setTimeout(ok, etat.lent));
      if (etat.mode === '500') return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'base indisponible' }) });
      if (etat.mode === '401') return r.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
      if (etat.mode === 'page') return r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Connexion</body></html>' });
      if (etat.mode === 'coupe') return r.abort('internetdisconnected');
      if (q.method() === 'DELETE') return r.fulfill({ status: 204, body: '' });
      return r.fulfill({ status: 200, contentType: 'application/json', body: q.postData() || '{}' });
    }
    if (/\/api\/data\/mp_marches\/m1/.test(url)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FICHE) });
    if (url.includes('/api/data/mp_marches')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([FICHE]) });
    if (url.includes('/api/data/')) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.editMarche === 'function' && !!window.S && !!window.MPAccuse);
  await page.evaluate(async () => { S.marches = await apiList('marches'); S.contrats = []; S.cautions = []; S.aos = []; S.avenants = []; S.paiements = []; S.page = 'marches'; render(); });
  return etat;
}
const ENREGISTRER = '#mbox .mf .btn-prim';
async function ouvrirFiche(page) { await page.evaluate(() => editMarche('m1')); await page.waitForSelector('#mtitre'); await page.fill('#mtitre', 'Intitulé corrigé par la personne'); }

test('enregistrer une fiche : le bouton dit ce qu\'il fait, la confirmation n\'arrive qu\'APRÈS la réponse du serveur, en mots, annoncée', async ({ page }) => {
  const etat = await monter(page); await ouvrirFiche(page);
  etat.lent = 700;
  await page.click(ENREGISTRER);
  // Pendant l'envoi : bouton occupé, non recliquable ; l'accusé dit « en cours » ; RIEN n'annonce encore une réussite.
  const bouton = page.locator(ENREGISTRER);
  await expect(bouton).toHaveText('Enregistrement…');
  await expect(bouton).toBeDisabled();
  await expect(bouton).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#accuse [data-acc="cours"]')).toContainText('Enregistrement…');
  await expect(page.locator('#accuse [data-acc="reussi"]')).toHaveCount(0);
  // Après la réponse : des mots, l'heure, ce qui a été enregistré ; annoncé aux lecteurs d'écran ; le bouton le redit puis reprend son libellé.
  const ok = page.locator('#accuse [data-acc="reussi"]');
  await expect(ok).toHaveAttribute('role', 'status');
  await expect(ok).toHaveAttribute('aria-live', 'polite');
  await expect(ok.locator('[data-acc-titre]')).toHaveText(/^Enregistré à \d\dh\d\d$/);
  await expect(ok.locator('[data-acc-suite]')).not.toBeEmpty();
  await expect(bouton).toHaveText('✓ Enregistré');
  await expect(bouton).toBeEnabled();
  await expect(bouton).toHaveText('Enregistrer', { timeout: 6000 });
  expect([etat.ecritures.length, etat.invites]).toEqual([1, 0]);
  // La confirmation reste lisible (elle ne disparaît pas dans les secondes qui suivent).
  await page.waitForTimeout(3000);
  await expect(ok).toBeVisible();
});

test('double clic sur « Enregistrer » : une seule écriture', async ({ page }) => {
  const etat = await monter(page); await ouvrirFiche(page);
  etat.lent = 500;
  await page.locator(ENREGISTRER).dblclick();
  await page.evaluate((s) => { const b = document.querySelector(s); b.click(); b.click(); }, ENREGISTRER);
  await expect(page.locator('#accuse [data-acc="reussi"]')).toBeVisible();
  expect(etat.ecritures.length).toBe(1);
});

for (const cas of [
  { mode: '500', nom: 'erreur du serveur (500)', titre: 'Non enregistré : le serveur a répondu par une erreur (500)', suite: 'base indisponible' },
  { mode: '401', nom: 'session expirée (401)', titre: 'Vous n\'êtes plus connecté : rien n\'a été enregistré', lien: true },
  { mode: 'page', nom: 'session expirée (page de connexion reçue à la place de la réponse)', titre: 'Vous n\'êtes plus connecté : rien n\'a été enregistré', lien: true },
  { mode: 'coupe', nom: 'réseau coupé', titre: 'Connexion coupée : rien n\'a été enregistré' }
]) {
  test('échec — ' + cas.nom + ' : message qui reste, fenêtre ouverte, saisie intacte, bouton rendu ; puis la réussite le remplace', async ({ page }) => {
    const etat = await monter(page); await ouvrirFiche(page);
    etat.mode = cas.mode;
    await page.click(ENREGISTRER);
    const ko = page.locator('#accuse [data-acc="echec"]');
    await expect(ko).toHaveAttribute('role', 'alert');
    await expect(ko.locator('[data-acc-titre]')).toHaveText(cas.titre);
    await expect(ko.locator('[data-acc-suite]')).toContainText('toujours à l\'écran');
    await expect(ko.locator('[data-acc-suite]')).toContainText('recliquez sur « Enregistrer »');
    if (cas.suite) await expect(ko.locator('[data-acc-suite]')).toContainText(cas.suite);
    await expect(ko.locator('[data-acc-reconnexion]')).toHaveCount(cas.lien ? 1 : 0);
    // Jamais une réussite annoncée, ni par avance ni après : le message de réussite du geste a été jeté.
    await expect(page.locator('#accuse [data-acc="reussi"]')).toHaveCount(0);
    // La fenêtre est restée ouverte, la saisie est intacte, le bouton se reclique.
    await expect(page.locator('#mod')).toBeVisible();
    await expect(page.locator('#mtitre')).toHaveValue('Intitulé corrigé par la personne');
    await expect(page.locator(ENREGISTRER)).toBeEnabled();
    await expect(page.locator(ENREGISTRER)).toHaveText('Enregistrer');
    // Le message RESTE (il ne s'efface pas tout seul).
    await page.waitForTimeout(2500);
    await expect(ko).toBeVisible();
    expect(etat.invites).toBe(0);
    // La cause levée : la personne reclique, sans rien ressaisir.
    etat.mode = 'ok';
    await page.click(ENREGISTRER);
    await expect(page.locator('#accuse [data-acc="reussi"] [data-acc-titre]')).toHaveText(/^Enregistré à \d\dh\d\d$/);
    await expect(page.locator('#accuse [data-acc="echec"]')).toHaveCount(0);
  });
}

test('créer une fiche : confirmée après la réponse ; en erreur, la fenêtre et la saisie restent', async ({ page }) => {
  const etat = await monter(page);
  await page.evaluate(() => newMarche()); await page.waitForSelector('#mref');
  await page.fill('#mref', 'MRC-2026-099'); await page.fill('#mtitre', 'Marché nouveau'); await page.fill('#mmo', 'Régie de Testville'); await page.fill('#mmnt', '5000');
  etat.mode = '500';
  await page.click(ENREGISTRER);
  await expect(page.locator('#accuse [data-acc="echec"] [data-acc-titre]')).toContainText('Non enregistré');
  await expect(page.locator('#mod')).toBeVisible();
  await expect(page.locator('#mref')).toHaveValue('MRC-2026-099');
  await expect(page.locator('#mmo')).toHaveValue('Régie de Testville');
  etat.mode = 'ok';
  await page.click(ENREGISTRER);
  await expect(page.locator('#accuse [data-acc="reussi"] [data-acc-titre]')).toHaveText(/^Enregistré à \d\dh\d\d$/);
  // d) Si la fenêtre s'est fermée, la confirmation est restée sur la page d'où elle venait.
  await expect(page.locator('#accuse [data-acc="reussi"]')).toBeVisible();
  expect(etat.invites).toBe(0);
});

test('refus de saisie et message simple : dans la page, même place, même forme — jamais une invite du navigateur', async ({ page }) => {
  const etat = await monter(page);
  await page.evaluate(() => newMarche()); await page.waitForSelector('#mref');
  await page.click(ENREGISTRER);                       // rien de saisi : refus de l'écran, rien n'est envoyé
  await expect(page.locator('#accuse [data-acc="echec"]')).toBeVisible();
  await expect(page.locator('#mod')).toBeVisible();
  expect([etat.ecritures.length, etat.invites]).toEqual([0, 0]);
  await page.evaluate(() => alert('Message de refus de l\'écran'));
  await expect(page.locator('#accuse [data-acc="echec"] [data-acc-titre]')).toHaveText('Message de refus de l\'écran');
  await page.evaluate(() => toast('Copié dans le presse-papiers'));
  await expect(page.locator('#accuse [data-acc="note"] [data-acc-titre]')).toHaveText('Copié dans le presse-papiers');
  // Le bouton de fermeture du message.
  await page.locator('#accuse [data-acc-fermer]').click();
  await expect(page.locator('#accuse [data-acc]')).toHaveCount(0);
  expect(etat.invites).toBe(0);
});

test('au téléphone : l\'accusé tient dans la fenêtre, au-dessus de la fiche ouverte', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const etat = await monter(page); await ouvrirFiche(page);
  etat.mode = '500';
  await page.click(ENREGISTRER);
  const ko = page.locator('#accuse [data-acc="echec"]');
  await expect(ko).toBeVisible();
  const m = await ko.evaluate((el) => { const r = el.getBoundingClientRect(); const dessus = document.elementFromPoint(r.left + r.width / 2, r.top + 10); return [Math.round(r.left) >= 0, Math.round(r.right) <= window.innerWidth, el.contains(dessus), parseFloat(getComputedStyle(el.querySelector('[data-acc-suite]')).fontSize) >= 12]; });
  expect(m).toEqual([true, true, true, true]);
});

/* Message 030 (23/12/2026) : plus aucune invite du navigateur AVANT un geste — la demande est dans la page. */
test('supprimer un marché : la demande est dans la page, dit ce qui sera supprimé ; « Non » ne fait rien ; « Oui » supprime et le dit', async ({ page }) => {
  const etat = await monter(page);
  await page.evaluate(() => delMarche('m1'));
  const d = page.locator('#accuse-demande [data-acc-demande]');
  await expect(d).toHaveAttribute('role', 'alertdialog');
  await expect(d.locator('[data-acc-d-titre]')).toHaveText('Supprimer ce marché ?');
  await expect(d.locator('[data-acc-d-texte]')).toContainText('MRC-2026-014');
  await expect(d.locator('[data-acc-d-perdu]')).toContainText('Ne pourra pas être rétabli');
  await expect(d.locator('[data-acc-d-perdu]')).toContainText('La fiche du marché et ses 0 décompte(s)');
  await expect(d.locator('[data-acc-d-perdu]')).toContainText('Un projet RH peut être rattaché à ce marché : il perdrait son origine.'); // message 034
  // Le bouton sûr a le curseur ; Échap et « Non » ferment sans rien envoyer.
  await expect(d.locator('[data-acc-d="non"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#accuse-demande')).toHaveCount(0);
  await page.evaluate(() => delMarche('m1'));
  await page.locator('#accuse-demande [data-acc-d="non"]').click();
  await expect(page.locator('#accuse-demande')).toHaveCount(0);
  expect(etat.ecritures.length).toBe(0);
  // « Oui » : la suppression part, UNE fois, et l'accusé le dit.
  await page.evaluate(() => delMarche('m1'));
  await page.locator('#accuse-demande [data-acc-d="oui"]').click();
  await expect(page.locator('#accuse [data-acc="reussi"] [data-acc-titre]')).toHaveText(/^Supprimé à \d\dh\d\d$/);
  expect([etat.ecritures.filter((x) => /^DELETE/.test(x)).length, etat.invites]).toEqual([1, 0]);
});

test('suppression en échec : dite, rien n\'est annoncé comme supprimé', async ({ page }) => {
  const etat = await monter(page);
  etat.mode = '500';
  await page.evaluate(() => delMarche('m1'));
  await page.locator('#accuse-demande [data-acc-d="oui"]').click();
  await expect(page.locator('#accuse [data-acc="echec"] [data-acc-titre]')).toContainText('Non enregistré');
  await expect(page.locator('#accuse [data-acc="reussi"]')).toHaveCount(0);
  expect(etat.invites).toBe(0);
});

test('une saisie obligatoire (motif) se fait dans la page : vide ou trop courte, rien ne part ; remplie, le geste part avec elle', async ({ page }) => {
  const etat = await monter(page);
  let recu = null;
  await page.exposeFunction('motifRecu', (v) => { recu = v; });
  await page.evaluate(() => { window.essaiMotif = function () { var a = MPAccuse.accordee(); if (!a) { MPAccuse.rejouer(window.essaiMotif, arguments, { titre: 'Demander la mainlevée ?', saisie: { libelle: 'Motif (obligatoire)', min: 5 }, bouton: 'Demander' }); return; } window.motifRecu(a.valeur); }; window.essaiMotif(); });
  const d = page.locator('#accuse-demande [data-acc-demande]');
  await expect(d.locator('[data-acc-d-saisie]')).toBeFocused();
  await d.locator('[data-acc-d="oui"]').click();
  await expect(d.locator('[data-acc-d-refus]')).toContainText('obligatoire');
  await d.locator('[data-acc-d-saisie]').fill('abc');
  await d.locator('[data-acc-d="oui"]').click();
  await expect(d.locator('[data-acc-d-refus]')).toContainText('5 caractères au moins');
  expect(recu).toBe(null);
  await d.locator('[data-acc-d-saisie]').fill('  résiliation   du marché ');
  await d.locator('[data-acc-d="oui"]').click();
  await expect(page.locator('#accuse-demande')).toHaveCount(0);
  await expect.poll(() => recu).toBe('résiliation du marché');
  expect(etat.invites).toBe(0);
});

test('au téléphone : la demande tient dans la fenêtre, ses boutons sont atteignables', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await monter(page);
  await page.evaluate(() => delMarche('m1'));
  const m = await page.locator('#accuse-demande [data-acc-demande]').evaluate((el) => { const r = el.getBoundingClientRect(), o = el.querySelector('[data-acc-d="oui"]').getBoundingClientRect(); return [r.left >= 0, r.right <= window.innerWidth, o.bottom <= window.innerHeight, parseFloat(getComputedStyle(el.querySelector('p')).fontSize) >= 12]; });
  expect(m).toEqual([true, true, true, true]);
});

/* Défaut vu en production le 24/12/2026 : un lien ouvert À FROID (adresse avec #cautions dès le chargement) restait sur l'accueil. */
test('lien direct à froid : une adresse ouverte avec #cautions arrive sur Cautions ; un enregistrement ensuite ne ramène pas au lien', async ({ page }) => {
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: r.request().url().includes('/api/data/') ? '[]' : '{}' }));
  await page.goto('/index.html#cautions');
  await expect.poll(() => page.evaluate(() => window.S && S._loaded && S.page)).toBe('cautions');
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => S.page)).toBe('cautions');
  // Les données se rechargent après un enregistrement : l'écran courant reste, le lien d'arrivée n'est pas rejoué.
  await page.evaluate(() => { nav('marches'); return apiLoadAll(); });
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => S.page)).toBe('marches');
});

/* Message 032 (24/12/2026) : les liens du cockpit du directeur ouvrent directement l'écran de MP. */
test('lien direct : #cautions, #marches et #etudes ouvrent leur écran ; un lien inconnu n\'ouvre rien et ne casse rien', async ({ page }) => {
  const erreurs = []; page.on('pageerror', (e) => erreurs.push(String(e.message)));
  await monter(page);
  const titre = () => page.evaluate(() => S.page);
  for (const p of ['cautions', 'marches', 'etudes', 'coffre', 'veille']) {
    await page.evaluate((x) => { location.hash = '#' + x; }, p);
    await expect.poll(titre).toBe(p);
  }
  await page.evaluate(() => { location.hash = '#page_qui_n_existe_pas'; });
  await page.waitForTimeout(300);
  expect(await titre()).toBe('veille');
  await page.evaluate(() => { location.hash = '#<script>alert(1)</script>'; });
  await page.waitForTimeout(300);
  expect([await titre(), erreurs.length]).toEqual(['veille', 0]);
  // Une étude : le lien appelle l'ouverture de l'étude de cet appel d'offres.
  await page.evaluate(() => { window.__ouverte = null; window.etudeOuvrir = function (id) { window.__ouverte = id; }; location.hash = '#etude:veille_test_1'; });
  await expect.poll(() => page.evaluate(() => window.__ouverte)).toBe('veille_test_1');
  // La page réservée au directeur ne s'ouvre pas par un lien pour un autre profil.
  await page.evaluate(() => { S._isDg = false; location.hash = '#enregistrements'; });
  await page.waitForTimeout(300);
  expect(await titre()).not.toBe('enregistrements');
});
