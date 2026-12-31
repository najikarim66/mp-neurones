/* =========================================================================
 * GATE « ÉCRAN RENDU » — Étude d'AO et Documents de la société (01/11/2026).
 * Sur l'écran MONTÉ (Chromium), avec la fixture synthétique test/fixtures/etude-fixture.js :
 *  - aucun texte sous 12 px, aucune troncature (ellipse, débordement caché, line-clamp) ;
 *  - chaque fait / clause / pièce porte son bouton source ; un clic affiche l'extrait EXACT
 *    surligné dans le panneau Source ; une donnée sans citation affiche « à vérifier » ;
 *  - l'écart de date limite fiche ↔ dossier est en rouge ;
 *  - l'onglet Bordereau affiche l'écart à droite du total TTC ;
 *  - le coffre affiche la rubrique « à traiter » et la CNSS expirée en rouge dans le dossier.
 * Visée PAR MARQUEUR ([data-…]), jamais par position.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');
const F = require('../test/fixtures/etude-fixture.js');

const LISTES = /\/api\/(aos|marches|cautions|paiements|indices|bordereaux|banques|avenants|veille)/;
/* Rubrique « à traiter » (DG 20/12/2026) telle que /api/etudes?quoi=a_traiter la rend : calculée par le module partagé sur la fixture. */
const M0 = require('../public/etude-calc.js');
const A_TRAITER = M0.aTraiter({ coffre: F.COFFRE, aujourdhui: '2026-11-01', rappel_jours: 30, rappels: [7, 3, 1],
  etudes: [{ veilleId: 'veille_fixture', ref: '00/TEST/2026', objet: 'Travaux fictifs', date_limite: '2026-11-05', heure_limite: '10:00', additif: F.reponseApi({ additif: true }).courante.additif,
    lignes: F.reponseApi().courante.resultat.pieces.map((p) => M0.ligneDossier(p, { coffre: F.COFFRE, dateDepot: '2026-11-05', aujourdhui: '2026-11-01' })) }] });

async function monter(page) {
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => LISTES.test(r.request().url())
    ? r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/api/etudes?**', (r) => {
    const u = new URL(r.request().url());
    if (u.searchParams.get('quoi') === 'a_traiter') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(A_TRAITER) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(F.reponseApi({ additif: true })) });
  });
  await page.route('**/api/coffre', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ documents: F.COFFRE, rappel_jours: 30, analyse_ia: true }) }));
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.etudeOuvrir === 'function' && !!window.MPEtudeUI && !!window.S);
}

/* Contrôle de lisibilité sur tout ce qui est rendu dans la page : taille ≥ 12 px, rien de tronqué. */
async function controlerLisibilite(page) {
  return page.evaluate(() => {
    const pb = document.getElementById('pb');
    const petits = [], tronques = [];
    const walker = document.createTreeWalker(pb, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const t = n.textContent.replace(/\s+/g, ' ').trim();
      if (!t) continue;
      const el = n.parentElement;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (parseFloat(cs.fontSize) < 12) petits.push(cs.fontSize + ' « ' + t.slice(0, 40) + ' »');
    }
    pb.querySelectorAll('*').forEach((el) => {
      const cs = getComputedStyle(el);
      if (!el.textContent.trim()) return;
      if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) tronques.push('ellipse : ' + el.textContent.trim().slice(0, 40));
      if (cs.webkitLineClamp && cs.webkitLineClamp !== 'none') tronques.push('line-clamp : ' + el.textContent.trim().slice(0, 40));
      if ((cs.overflow === 'hidden' || cs.overflowX === 'hidden') && el.scrollWidth > el.clientWidth + 2 && el.children.length === 0) tronques.push('caché : ' + el.textContent.trim().slice(0, 40));
    });
    return { petits, tronques };
  });
}

test('Page Études : liste par AO, lisibilité, clic ouvre l\'étude', async ({ page }) => {
  await monter(page);
  await page.route((u) => /\/api\/etudes$/.test(u.pathname) && !u.search, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ etudes: require('../public/etude-calc.js').listeEtudes(F.listeDocs()), mois: '2026-12', conso_mois_usd: 2.07 }) }));
  // Le lien de navigation existe et ouvre la page.
  await expect(page.locator('.ni[data-page="etudes"]')).toHaveText(/Études d'AO/);
  await page.locator('.ni[data-page="etudes"]').click();
  await expect(page.locator('[data-ecran="etudes"]')).toBeVisible();
  await expect(page.locator('tr[data-etude]')).toHaveCount(3);
  await expect(page.locator('tr[data-etude]').first()).toHaveAttribute('data-etude', 'analyse_en_cours');
  await expect(page.locator('[data-kpi="pretes"] b')).toHaveText('1');
  // Objet entier, lisible, rien de tronqué.
  await expect(page.locator('tr[data-veille="veille_fixture"]')).toContainText(F.FICHE.objet);
  const lis = await controlerLisibilite(page);
  expect(lis.petits, 'textes sous 12 px').toEqual([]);
  expect(lis.tronques, 'textes tronqués').toEqual([]);
  // Le texte visible ne montre aucun identifiant technique.
  const texte = await page.locator('#pb').innerText();
  expect(texte).not.toMatch(/veille_fixture|etude_veille/);
  // Ouvrir : la fiche de l'étude de cet AO s'affiche.
  await page.locator('tr[data-veille="veille_fixture"] [data-ouvrir]').click();
  await expect(page.locator('[data-ecran="etude"]')).toBeVisible();
  await expect(page.locator('[data-section="avis"] .et-stamp')).toContainText('On y va');
});

test('Étude : sources, à vérifier, écart en rouge, lisibilité', async ({ page }) => {
  await monter(page);
  await page.evaluate(() => window.etudeOuvrir('veille_fixture'));
  await expect(page.locator('[data-ecran="etude"]')).toBeVisible();
  await expect(page.locator('[data-section="avis"] .et-stamp')).toContainText('On y va');

  // Chaque fait, clause et pièce affichés portent un bouton source (ou « à vérifier »).
  for (const sel of ['[data-fait]', '[data-clause]', '[data-piece]']) {
    const n = await page.locator(sel).count();
    expect(n, sel).toBeGreaterThan(0);
    const sans = await page.locator(sel).evaluateAll((els) => els.filter((e) => !e.querySelector('[data-src]')).length);
    expect(sans, sel + ' sans bouton source').toBe(0);
  }
  // Donnée sans citation : « à vérifier ».
  await expect(page.locator('[data-fait="qualification"] [data-averifier]')).toContainText('à vérifier');
  // Clic sur la source de la caution : extrait exact, surligné, avec sa page.
  await page.locator('[data-fait="caution_provisoire"] [data-src]').first().click();
  await expect(page.locator('[data-panneau-source] mark')).toHaveText('Le montant du cautionnement provisoire est fixé à trente-cinq mille dirhams (35 000,00 DH).');
  await expect(page.locator('[data-source-doc]')).toContainText('page 1');
  // Clic sur une donnée « à vérifier » : le panneau le dit, sans extrait inventé.
  await page.locator('[data-fait="qualification"] [data-src]').click();
  await expect(page.locator('[data-panneau-source] h2')).toContainText('à vérifier');
  await expect(page.locator('[data-panneau-source] mark')).toHaveCount(0);
  // Écart de date limite fiche (12/11) ↔ dossier (13/11) en rouge.
  const ecart = page.locator('tr[data-ecart="date_limite"][data-rouge="1"] .et-ecart').first();
  await expect(ecart).toHaveText('13/11/2026');
  expect(await ecart.evaluate((e) => getComputedStyle(e).color)).toBe('rgb(179, 38, 30)');
  // CNSS expirée du coffre : rouge dans le dossier, avec l'action.
  await expect(page.locator('tr[data-piece="cnss"][data-etat="expiree"] .et-tag.bad')).toHaveText('Expirée');
  await expect(page.locator('tr[data-piece="cnss"] button[data-coffre]')).toHaveText('Demander la nouvelle');
  // Compteurs du dossier ; DG 20/12/2026 : compteur « à vérifier », dossier NON prêt avec les bloquantes nommées (CNSS expirée, pièces à signer…).
  await expect(page.locator('[data-compteurs] [data-c="exigees"]')).toHaveText('8');
  await expect(page.locator('[data-compteurs] [data-c="a_verifier"]')).toHaveText('0');
  await expect(page.locator('[data-dossier-pret="0"]')).toContainText('Dossier non prêt');
  await expect(page.locator('[data-dossier-pret="0"]')).toContainText('Attestation de la CNSS (Expirée)');
  // Additif (DG 20/12/2026) : bandeau nommé, clauses et faits cités dans le CPS modifié marqués « à revoir ».
  await expect(page.locator('[data-additif="1"]')).toContainText('le DCE a changé depuis cette étude');
  await expect(page.locator('[data-additif="1"]')).toContainText('Additif 1.pdf');
  await expect(page.locator('tr[data-clause="penalites"][data-a-revoir="1"] [data-a-revoir]')).toHaveText('À revoir (additif)');
  await expect(page.locator('[data-fait="delai_execution"][data-a-revoir="1"]')).toHaveCount(1);
  await expect(page.locator('tr[data-clause="reception"][data-a-revoir]')).toHaveCount(0);

  const l = await controlerLisibilite(page);
  expect(l.petits, 'textes sous 12 px').toEqual([]);
  expect(l.tronques, 'textes tronqués').toEqual([]);

  // Onglet Bordereau : écart à droite du total TTC.
  await page.locator('[data-onglet="bordereau"]').click();
  await expect(page.locator('tr[data-article]')).toHaveCount(3);
  await expect(page.locator('tr[data-ttc] [data-ecart-ttc]')).toContainText('Écart avec l\'estimation');
  const pos = await page.evaluate(() => {
    const row = document.querySelector('tr[data-ttc]');
    const cells = row.querySelectorAll('td');
    return { ttc: cells[1].getBoundingClientRect().right, ecart: row.querySelector('[data-ecart-ttc]').getBoundingClientRect().left };
  });
  expect(pos.ecart).toBeGreaterThanOrEqual(pos.ttc - 1);
  // Kit AO (DG 04/12/2026) : produit proposé (marque — référence) sur la prise et la baie, « à compléter » sur le câble ; PA estimé IA de la baie nommé et distingué.
  await expect(page.locator('tr[data-article] td[data-produit="1"]')).toHaveCount(2);
  await expect(page.locator('tr[data-article] td[data-produit="0"] .et-tag.neg')).toHaveText(['à compléter']);
  await expect(page.locator('tr[data-article] td[data-pa-ia="1"]')).toHaveText(/9[s  ]800,00/);
  await expect(page.locator('tr[data-article] .et-tag.neg', { hasText: 'à consulter' })).toHaveCount(0);
  const l2 = await controlerLisibilite(page);
  expect(l2.petits).toEqual([]);
  expect(l2.tronques).toEqual([]);
});

test('Documents de la société : rubrique à traiter, lisibilité', async ({ page }) => {
  await monter(page);
  await page.evaluate(() => window.nav('coffre'));
  await expect(page.locator('[data-ecran="coffre"]')).toBeVisible();
  // DG 20/12/2026 : la CNSS expirée ET les statuts sans règle de validité (« validité à renseigner ») sont à traiter.
  await expect(page.locator('[data-a-traiter="2"]')).toContainText('Attestation CNSS');
  await expect(page.locator('[data-a-traiter="2"] li[data-genre="a_renseigner"]')).toContainText('Statuts — Validité à renseigner');
  await expect(page.locator('tr[data-type="statuts"][data-coffre-etat="a_renseigner"] .et-tag.neg')).toContainText('Validité à renseigner');
  await expect(page.locator('tr[data-type="cnss"][data-coffre-etat="expire"] .et-tag.bad')).toContainText('Expirée le 20/10/2026');
  await expect(page.locator('tr[data-type="rib"]')).toContainText('RIB (un par banque)');
  // Demande d'Imane 03/12/2026 : nom du fichier visible, boutons Modifier / Annuler, qualifications J et K, lecture IA proposée.
  await expect(page.locator('tr[data-type="cnss"] [data-fichier-nom]')).toContainText('Attestation CNSS juillet 2026.pdf');
  await expect(page.locator('button[data-modifier-coffre]')).toHaveCount(3);
  await expect(page.locator('button[data-annuler-coffre]')).toHaveCount(3);
  await expect(page.locator('tr[data-type="qualification_j"]')).toContainText('secteur J');
  await expect(page.locator('tr[data-type="qualification_k"]')).toContainText('secteur K');
  await expect(page.locator('tr[data-type="cnss"] button[data-lire-ia]')).toHaveCount(1);
  const l = await controlerLisibilite(page);
  expect(l.petits).toEqual([]);
  expect(l.tronques).toEqual([]);
});

test('Référentiels : références clients et certifications des salariés (DG 03/12/2026), choix par AO', async ({ page }) => {
  await monter(page);
  const REFS = [{ id: 'ref_a', client: 'ONEE', objet: 'Câblage réseau du siège', marche_ref: '12/2021', annee: 2021, montant: 1250000, lieu: 'Rabat' },
    { id: 'ref_b', client: 'CHU', objet: 'Réseau WiFi des pavillons', marche_ref: '7/2022', annee: 2022 }, { id: 'ref_c', client: 'X', objet: 'Annulée', archive: true, annulation: { le: '2026-12-01T10:00:00Z', par: 'u', motif: 'doublon' } }];
  const CERTS = [{ id: 'cert_a', personne_id: 'p1', personne_nom: 'Personne fictive', poste: 'Technicien', intitule: 'CCNA', organisme: 'Cisco', date_validite: '2030-12-31', scan: { nom_fichier: 'ccna.pdf', ext: 'pdf' } },
    { id: 'cert_b', personne_nom: 'Autre fictive', intitule: 'NSE 4', organisme: 'Fortinet', date_validite: '2020-01-01' }];
  await page.route('**/api/references', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ references: REFS }) }));
  await page.route('**/api/certifications', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ certifications: CERTS, personnel: [{ id: 'p1', nom: 'Personne fictive', poste: 'Technicien' }], rappel_jours: 30 }) }));
  // Deux entrées de menu sous « Documents de la société ».
  await expect(page.locator('.ni[data-page="references"]')).toHaveText(/Références clients/);
  await expect(page.locator('.ni[data-page="certifications"]')).toHaveText(/Certifications des salariés/);
  await page.locator('.ni[data-page="references"]').click();
  await expect(page.locator('[data-ecran="references"]')).toBeVisible();
  await expect(page.locator('tr[data-reference]')).toHaveCount(2);
  await expect(page.locator('button[data-ref-modifier]')).toHaveCount(2);
  await expect(page.locator('button[data-ref-importer]')).toHaveCount(1);
  await expect(page.locator('[data-annules="1"]')).toBeVisible();
  // Filtre des lignes : « wifi » ne laisse que le CHU.
  await page.fill('[data-ecran="references"] [data-filtre-lignes]', 'wifi');
  await expect(page.locator('tr[data-reference]:visible')).toHaveCount(1);
  await expect(page.locator('tr[data-reference]:visible')).toContainText('CHU');
  let lis = await controlerLisibilite(page);
  expect(lis.petits).toEqual([]); expect(lis.tronques).toEqual([]);
  expect(await page.locator('#pb').innerText()).not.toMatch(/ref_a|ref_b|cert_a/);
  // Ajouter : le formulaire s'ouvre avec les champs attendus.
  await page.locator('button[data-ref-ajouter]').click();
  await expect(page.locator('#rf-client')).toBeVisible();
  await expect(page.locator('#rf-marche')).toBeVisible();
  await page.evaluate(() => window.closeMod());
  // Certifications : alerte « à renouveler », groupe par salarié, nom hors RH signalé.
  await page.locator('.ni[data-page="certifications"]').click();
  await expect(page.locator('[data-ecran="certifications"]')).toBeVisible();
  await expect(page.locator('[data-a-renouveler="1"]')).toBeVisible();
  await expect(page.locator('tr[data-salarie]')).toHaveCount(2);
  await expect(page.locator('tr[data-cert-etat="expire"]')).toHaveCount(1);
  await expect(page.locator('button[data-cert-voir="cert_a"]')).toHaveCount(1);
  await expect(page.locator('[data-ecran="certifications"]')).toContainText('hors de la liste RH');
  lis = await controlerLisibilite(page);
  expect(lis.petits).toEqual([]); expect(lis.tronques).toEqual([]);
  // Choix par AO : l'onglet Dossier propose toutes les références (les proposées cochées) et le personnel avec ses certifications.
  const rep = F.reponseApi();
  rep.courante.resultat.pieces.push({ dossier: 'TECHNIQUE', piece: "Moyens humains : CV du personnel d'encadrement", article: 'RC art. 6', precision: '', sources: [] });
  rep.extras.references_toutes = [{ id: 'ref_a', source: 'referentiel', client: 'ONEE', objet: 'Câblage réseau du siège', marche_ref: '12/2021', annee: 2021, montant: 1250000, score: 0.5, attestation: 'dans le coffre', propose: true },
    { id: 'marche_m2', source: 'marche_mp', client: 'ONCF', objet: 'Serveurs', marche_ref: '5/2024', score: 0, attestation: 'absente du coffre', propose: false }];
  await page.route('**/api/etudes?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rep) }));
  await page.route('**/api/etude-fichier?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ personnel: [{ id: 'p1', nom: 'Personne fictive', poste: 'Technicien', certifications: [Object.assign({}, CERTS[0], { etat: { etat: 'valide', rouge: false, libelle: 'Valide jusqu\'au 31/12/2030' } })] }] }) }));
  await page.evaluate(() => window.etudeOuvrir('veille_fixture', 'dossier'));
  await expect(page.locator('[data-section="dossier"]')).toBeVisible();
  await page.locator('button[data-valider="references"]').click();
  await expect(page.locator('.et-ref-ck')).toHaveCount(2);
  await expect(page.locator('.et-ref-ck').nth(0)).toBeChecked();
  await expect(page.locator('.et-ref-ck').nth(1)).not.toBeChecked();
  await expect(page.locator('#mbox')).toContainText('proximité 50 %');
  await page.evaluate(() => window.closeMod());
  await page.locator('button[data-valider="moyens_humains"]').click();
  await expect(page.locator('.et-pers-ck')).toHaveCount(1);
  await expect(page.locator('#mbox')).toContainText('CCNA (Cisco)');
  await page.evaluate(() => window.closeMod());
});

/* Dialogue avec l'IA (DG 05/12/2026) : onglet sur une étude prête, fil, propositions à cocher, bouton Appliquer, saisie ; lisibilité. */
test('Étude : onglet Dialogue avec l\'IA (fil, propositions cochées, saisie)', async ({ page }) => {
  await monter(page);
  const fil = { dialogue: { id: 'dialogue_x', messages: [
    { role: 'utilisateur', texte: 'Baisse le PA de la baie et ajoute un chapitre maintenance.', par: 'dg@test', le: '2026-12-05T16:00:00.000Z' },
    { role: 'ia', texte: 'Je propose deux modifications.', modele: 'claude-sonnet-5-5', cout_usd: 0.086, le: '2026-12-05T16:00:20.000Z', propositions: [
      { type: 'article', num: '2', champs: { pa: 9000 }, motif: 'estimation ± 25 %' },
      { type: 'memoire', num: '10', champs: { titre: 'Maintenance', texte: 'Contrat de 2 ans.' }, motif: 'demande' }] },
    { role: 'ia', etat: 'echec', motif: 'Pas de réponse en 40 s (limite de l\'API MP) : poser une question plus courte', le: '2026-12-05T16:01:00.000Z' }
  ], cout_usd: 0.086 }, modele: 'claude-sonnet-5-5' };
  await page.route('**/api/etude-dialogue?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fil) }));
  await page.evaluate(() => window.etudeOuvrir('veille_fixture'));
  await expect(page.locator('[data-ecran="etude"]')).toBeVisible();
  await page.locator('[data-onglet="dialogue"]').click();
  await expect(page.locator('[data-section="dialogue"]')).toBeVisible();
  await expect(page.locator('[data-dlg="utilisateur"]')).toHaveCount(1);
  await expect(page.locator('[data-dlg="ia"] .et-dlg-prop')).toHaveCount(2);
  await expect(page.locator('[data-dlg="ia"] .et-dlg-prop').first()).toContainText('Article 2 — pa = 9000 (estimation ± 25 %)');
  await expect(page.locator('[data-dlg="ia"] .et-dlg-ck:checked')).toHaveCount(2);
  await expect(page.locator('[data-appliquer="1"]')).toBeVisible();
  await expect(page.locator('[data-dlg="echec"]')).toContainText('Pas de réponse en 40 s');
  await expect(page.locator('#et-dlg-texte')).toBeVisible();
  await expect(page.locator('[data-action="dialoguer"]')).toBeEnabled();
  const l = await controlerLisibilite(page);
  expect(l.petits).toEqual([]);
  expect(l.tronques).toEqual([]);
});

/* Pièces du DCE ouvertes depuis l'étude (DG 06/12/2026 : « je ne trouve pas les fichiers du dossier d'appel d'offres pour vérifier le CPS ») :
 * bouton sur chaque source citée (à la page du PDF) et dans l'onglet « Fichiers du DCE » (Ouvrir pour un PDF, Télécharger pour un tableur ou un plan). */
test('Étude : ouvrir une pièce du DCE depuis la source citée et depuis l\'onglet Fichiers du DCE', async ({ page }) => {
  await monter(page);
  await page.evaluate(() => window.etudeOuvrir('veille_fixture'));
  await expect(page.locator('[data-ecran="etude"]')).toBeVisible();
  await page.evaluate(() => { window.__ouverts = []; window.open = (u) => { window.__ouverts.push(u); return {}; }; });
  await page.locator('[data-fait="caution_provisoire"] [data-src]').first().click();
  const btn = page.locator('[data-source-doc] [data-dce-fichier]');
  await expect(btn).toHaveCount(1);
  await expect(btn).toContainText('Ouvrir à la page 1');
  await expect(btn).toHaveAttribute('data-dce-page', '1');
  await btn.click();
  const ouverts = await page.evaluate(() => window.__ouverts);
  expect(ouverts).toHaveLength(1);
  expect(ouverts[0]).toBe('/api/etude-fichier?id=etude_veille_fixture_v1&veilleId=veille_fixture&quoi=dce&fichier=Fixture%2FRC%20fictif.pdf#page=1');
  await page.locator('[data-onglet="dce"]').click();
  await expect(page.locator('[data-section="dce"]')).toBeVisible();
  const boutons = page.locator('[data-section="dce"] [data-dce-fichier]');
  await expect(boutons).toHaveCount(4);
  await expect(page.locator('[data-section="dce"] [data-dce-fichier="Fixture/CPS fictif.pdf"]')).toHaveText('Ouvrir');
  await expect(page.locator('[data-section="dce"] [data-dce-fichier="Fixture/BPDE fictif.xlsx"]')).toHaveText('Télécharger');
  await expect(page.locator('[data-section="dce"] [data-dce-fichier="Fixture/Plan.dwg"]')).toHaveText('Télécharger');
  await expect(page.locator('[data-section="dce"]')).toContainText('Copie privée des pièces');
  const l = await controlerLisibilite(page);
  expect(l.petits).toEqual([]);
  expect(l.tronques).toEqual([]);
});

/* Aperçu d'une pièce rédigée (DG 06/12/2026 : « ouvrir et vérifier un document rédigé ») : « Ouvrir » affiche le Word converti dans une grande
 * fenêtre (titres, tableau, mentions à compléter en évidence, écarts nommés, téléchargement du Word) ; un Excel s'ouvre dans Excel. */
test('Étude : aperçu d\'une pièce rédigée du dossier de réponse', async ({ page }) => {
  await monter(page);
  await page.route('**/api/etude-fichier?**format=html**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    nom: 'Declaration sur l\'honneur.docx', ext: 'docx', octets: 81697, stats: { paragraphes: 21, titres: 1, tableaux: 1, pages: 0, images: 1, sommaires: 0 },
    avertissements: ['Aperçu de lecture : la mise en page n\'apparaît que dans le fichier Word.', '1 image(s) (logo) non affichée(s) dans l\'aperçu.'],
    html: '<h1>Déclaration sur l\'honneur</h1><p>Je soussigné <mark>[à compléter : nom]</mark>, agissant pour Société fictive.</p><table><tr><th>Rubrique</th><th>Valeur</th></tr><tr><td>Capital</td><td><mark>[à compléter]</mark></td></tr></table>' }) }));
  await page.evaluate(() => window.etudeOuvrir('veille_fixture', 'dossier'));
  await expect(page.locator('[data-section="dossier"]')).toBeVisible();
  await expect(page.locator('tr[data-piece="declaration_honneur"] [data-apercu="declaration_honneur"]')).toHaveText('Ouvrir');
  await expect(page.locator('tr[data-piece="bordereau_prix"] [data-fichier="bordereau_prix"]')).toHaveText('Ouvrir dans Excel');
  await expect(page.locator('tr[data-piece="bordereau_prix"] [data-apercu]')).toHaveCount(0);
  await page.locator('tr[data-piece="declaration_honneur"] [data-apercu="declaration_honneur"]').click();
  await expect(page.locator('#mod.show .et-apercu')).toBeVisible();
  await expect(page.locator('#mbox')).toHaveClass(/large/);
  await expect(page.locator('#mod.show .mt')).toContainText('Declaration sur l\'honneur.docx');
  await expect(page.locator('#mod.show .et-apercu h1')).toHaveText('Déclaration sur l\'honneur');
  await expect(page.locator('#mod.show .et-apercu mark')).toHaveCount(2);
  await expect(page.locator('#mod.show .et-apercu th')).toHaveCount(2);
  await expect(page.locator('#mod.show [data-apercu-telecharger="declaration_honneur"]')).toHaveText('Télécharger le Word');
  await expect(page.locator('#mod.show .et-ap-pied')).toContainText('1 titre(s), 21 paragraphe(s), 1 tableau(x)');
  await expect(page.locator('#mod.show .et-ap-pied')).toContainText('logo');
  const l = await controlerLisibilite(page);
  expect(l.petits).toEqual([]);
  expect(l.tronques).toEqual([]);
  await page.evaluate(() => window.closeMod());
  // La fenêtre suivante (choix des références) revient à sa largeur normale.
  await page.locator('button[data-valider="references"]').click();
  await expect(page.locator('#mbox')).not.toHaveClass(/large/);
});

/* Dialogue : documents à ouvrir sous la réponse de l'IA (DG 06/12/2026 : « me dire où se trouvent les fichiers, afficher l'avis »). */
test('Étude : le dialogue affiche des boutons d\'ouverture pour les documents cités par l\'IA', async ({ page }) => {
  await monter(page);
  const fil = { dialogue: { id: 'dialogue_x', messages: [
    { role: 'utilisateur', texte: 'Montre-moi l\'avis d\'appel d\'offres et la déclaration sur l\'honneur.', par: 'dg@test', le: '2026-12-06T18:00:00.000Z' },
    { role: 'ia', texte: 'L\'avis est dans l\'onglet « Fichiers du DCE » ; la déclaration dans « Dossier de réponse ». Les voici.', modele: 'claude-sonnet-5-5', cout_usd: 0.05, le: '2026-12-06T18:00:08.000Z',
      documents: [{ type: 'dce', fichier: 'Fixture/RC fictif.pdf', page: 1, libelle: 'Règlement de consultation (p. 1)' }, { type: 'piece', piece: 'declaration_honneur', nom: 'Declaration sur l\'honneur.docx', libelle: 'Déclaration sur l\'honneur' }, { type: 'dce', fichier: 'Fixture/BPDE fictif.xlsx', page: null, libelle: 'BPDE fictif.xlsx' }],
      documents_ecartes: [{ type: 'dce', fichier: 'Avis.pdf', motif: 'fichier absent du DCE de cette étude : Avis.pdf' }],
      lectures: [{ fichier: 'Fixture/CPS fictif.pdf', pages: 'occurrences', recherche: 'TGBT', caracteres: 1400, coupe: false, motif: null }] }
  ], cout_usd: 0.05 }, modele: 'claude-sonnet-5-5' };
  await page.route('**/api/etude-dialogue?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fil) }));
  await page.route('**/api/etude-fichier?**format=html**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ nom: 'Declaration sur l\'honneur.docx', ext: 'docx', stats: {}, avertissements: [], html: '<h1>Déclaration</h1>' }) }));
  await page.evaluate(() => { window.__ouverts = []; window.open = (u) => { window.__ouverts.push(u); return {}; }; });
  await page.evaluate(() => window.etudeOuvrir('veille_fixture'));
  await page.locator('[data-onglet="dialogue"]').click();
  await expect(page.locator('[data-section="dialogue"]')).toBeVisible();
  const docs = page.locator('[data-dlg="ia"] [data-dlg-docs="3"] button');
  await expect(docs).toHaveCount(3);
  await expect(docs.nth(0)).toHaveText('Règlement de consultation (p. 1)');
  await expect(docs.nth(0)).toHaveAttribute('data-dce-fichier', 'Fixture/RC fictif.pdf');
  await expect(docs.nth(0)).toHaveAttribute('data-dce-page', '1');
  await expect(docs.nth(1)).toHaveAttribute('data-apercu', 'declaration_honneur');
  await expect(docs.nth(2)).toHaveText('BPDE fictif.xlsx');
  await expect(page.locator('[data-dlg="ia"]')).toContainText('Non ouvrable : fichier absent du DCE de cette étude : Avis.pdf');
  await expect(page.locator('[data-dlg="ia"] .et-dlg-meta')).toContainText('a lu : CPS fictif.pdf p. occurrences (« TGBT »)');
  await docs.nth(0).click();
  expect(await page.evaluate(() => window.__ouverts)).toEqual(['/api/etude-fichier?id=etude_veille_fixture_v1&veilleId=veille_fixture&quoi=dce&fichier=Fixture%2FRC%20fictif.pdf#page=1']);
  await docs.nth(1).click();
  await expect(page.locator('#mod.show .et-apercu h1')).toHaveText('Déclaration');
  await page.evaluate(() => window.closeMod());
  await expect(page.locator('[data-section="dialogue"]')).toContainText('répond à toute question');
  const l = await controlerLisibilite(page);
  expect(l.petits).toEqual([]);
  expect(l.tronques).toEqual([]);
});

/* Message 040 (31/12/2026) : seuils des rappels d'expiration, réglables à l'écran par le directeur. */
for (const [nom, taille] of [['bureau', { width: 1280, height: 900 }], ['téléphone', { width: 390, height: 844 }]]) {
  test('Paramètres : rappels d\'expiration d\'un document, lus, modifiés, envoyés tels quels (' + nom + ')', async ({ page }) => {
    await page.setViewportSize(taille);
    await monter(page);
    const envois = [];
    await page.route('**/api/etude-params', (r) => {
      if (r.request().method() === 'POST') { envois.push(r.request().postDataJSON()); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ params: { coffre_rappel_jours: 30, coffre_rappels_suivants: [7, 3, 1], rappels_ao_jours: [7, 3, 1], coffre_validite: {} }, scores: [], etudes_mois: [] }) });
    });
    const monterParams = (dg) => page.evaluate((dg) => { window.S._isDg = dg; window.nav('dashboard'); window.nav('parametres'); }, dg);
    await monterParams(true);
    const champ = page.locator('#ep-rappels-exp');
    await expect(champ).toHaveValue('7, 3, 1');
    await expect(page.locator('label:has(#ep-rappels-exp)')).toContainText('en plus du premier rappel à 30 jours');
    await expect(page.locator('[data-rappels-regle]')).toContainText('part le vendredi');
    const l = await page.evaluate(() => Array.from(document.querySelectorAll('label:has(#ep-rappels-exp), #ep-rappels-exp, [data-rappels-regle]')).map((x) => [parseFloat(getComputedStyle(x).fontSize), x.getBoundingClientRect().right <= window.innerWidth]));
    expect(l.every((x) => x[0] >= 12 && x[1]), JSON.stringify(l)).toBe(true);
    if (process.env.CAPTURES) await page.locator('[data-rappels-regle]').scrollIntoViewIfNeeded().then(() => page.screenshot({ path: process.env.CAPTURES + '/m40-' + taille.width + '.png' }));
    await champ.fill('10; 5 2');
    await page.locator('button[onclick="etudeEnregistrerParams()"]').click();
    await expect.poll(() => envois.length).toBe(1);
    expect(envois[0].coffre_rappels_suivants).toEqual([10, 5, 2]);
    await monterParams(false);
    await expect(page.locator('#ep-rappels-exp')).toBeDisabled();
    await expect(page.locator('button[onclick="etudeEnregistrerParams()"]')).toHaveCount(0);
  });
}

test('Tableau de bord : rubrique « à traiter » (coffre, échéance J-4, additif), lisibilité', async ({ page }) => {
  await monter(page);
  await page.evaluate(() => window.nav('dashboard'));
  await expect(page.locator('[data-a-traiter-coffre="2"]')).toContainText('Statuts — Validité à renseigner');
  await expect(page.locator('[data-a-traiter-echeance="4"]')).toContainText('J-4 — inventaire des pièces — AO 00/TEST/2026');
  await expect(page.locator('[data-a-traiter-additif="1"]')).toContainText('additif au DCE');
  const l = await controlerLisibilite(page);
  expect(l.petits, 'textes sous 12 px').toEqual([]);
});
