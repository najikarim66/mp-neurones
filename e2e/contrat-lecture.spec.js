/* =========================================================================
 * GATE « ÉCRAN RENDU » — « Déposer le contrat (PDF) » : lecture en regard de la page (boîte MP message 018, 22/12/2026).
 * Sur l'écran MONTÉ (Chromium), en jouant les gestes. Le serveur est la VRAIE route api/contrats/lecture.js, exécutée ici avec une base,
 * un stockage, un découpeur de pages et un service de lecture factices (données et montants fictifs, aucun réseau) :
 *  - fiche du marché → « + Contrat rattaché » → « Déposer le contrat (PDF) » : la lecture s'ouvre en regard de la page ;
 *  - cadres de confiance (sûre, douteuse, non trouvée) ; objet écrit de deux façons → la personne choisit, « Confirmer » s'ouvre alors ;
 *  - bordereau : écart affiché avec les deux nombres, ligne « à vérifier », rien n'est corrigé ; « Corriger » une cellule ;
 *  - compte bancaire : seulement la mention de l'article et de la page ;
 *  - « Confirmer » crée le contrat, la fiche montre ce qui a été lu, le bordereau et le PDF classé ;
 *  - lecture indisponible : dite, rien de déposé ; aucun texte sous 12 px ; au téléphone, aucun débordement de la fenêtre.
 * Visée PAR MARQUEUR ([data-…]), jamais par position.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');
const R = require('../api/contrats/lecture.js');

const v = (valeur, confiance = 95, article = null) => ({ valeur, confiance, article });
const li = (num, designation, unite, quantite, prix_unitaire_ht, montant_ht, nature, plafond_ht = null, confiance = 95) => ({ num, designation, unite, quantite, prix_unitaire_ht, montant_ht, nature, plafond_ht, confiance });
const PAGES = {
  // Message 025 : le client et le titulaire redits autrement (sigle, membres du groupement) — la page de garde est proposée d'office.
  'g:1': { type: 'contrat', rubriques: { numero: v('CM-7/2026'), objet: v('Maintenance des installations'), client: v('Régie Autonome de Distribution', 90), titulaire: v('Groupement Alpha Services - Bêta', 90), tva_pct: v(20) } },
  'g:2': { type: 'contrat', rubriques: { client: v('RAD', 99, 'article 2'), titulaire: v('ALPHA SERVICES SARL AU et BETA SA', 99, 'article 2') } },
  'c:1': { type: 'contrat', rubriques: { numero: v('CM-18/2026'), objet: v('Maintenance des équipements de la gare routière', 92), marche_ref: v('Marché n° 18/2026'), client: v('Commune de Testville') } },
  'c:2': { type: 'contrat', rubriques: { objet: v('Maintenance préventive et curative des installations techniques', 90, 'article 1'), duree_mois: v(12, 97, 'article 4'), reconduction_tacite: v('oui', 93, 'article 4'), preavis_valeur: v(3, 94, 'article 5'), preavis_unite: v('mois', 94, 'article 5'), periodicite: v('trimestrielle', 64, 'article 9'), tva_pct: v(20, 96, 'article 10') },
    compte_bancaire: { present: true, article: 'article 14', numero: '011 780 0000123456789012 34' } },
  'c:3': { type: 'bordereau', rubriques: {}, lignes: [li('1', 'Visite préventive trimestrielle', 'trimestre', 4, 1000, 4000, 'forfait_periode'), li('2', 'Intervention curative', 'intervention', 10, 300, 3500, 'au_realise', 6000)], totaux: { total_ht: 7500, tva: 1500, total_ttc: 9000, confiance: 96 } }
};
function monde(o = {}) {
  const lectures = {}, blobs = {}, contrats = {}, parties = {}, fiche = {}; let n = 0; const cp = (x) => JSON.parse(JSON.stringify(x));
  return { contrats, lectures, fiche, deps: { par: 'utilisateur.test', maintenant: () => '2026-12-22T12:00:00.000Z', nouvelId: (p) => p + (++n), params: async () => ({}),
    lectures: { lister: async () => Object.keys(lectures).map((k) => cp(lectures[k])), lire: async (id) => (lectures[id] ? cp(lectures[id]) : null), creer: async (l) => { lectures[l.id] = cp(l); }, ecrire: async (l) => { lectures[l.id] = cp(l); } },
    marches: { lire: async (id) => (id === 'm1' ? Object.assign(marche(), fiche) : null), ecrire: async (x) => { Object.keys(fiche).forEach((k) => delete fiche[k]); Object.assign(fiche, cp(x)); } }, contrats: { lire: async (id) => (contrats[id] ? cp(contrats[id]) : null), creer: async (c) => { contrats[c.id] = cp(c); }, ecrire: async (c) => { contrats[c.id] = cp(c); } },
    blobs: { ecrire: async (nom, oct) => { blobs[nom] = Buffer.from(oct); }, lire: async (nom) => blobs[nom], ecrirePartie: async (nom, k, oct) => { (parties[nom] = parties[nom] || {})[k] = Buffer.from(oct); }, assembler: async (nom, nb) => { const L = []; for (let k = 1; k <= nb; k++) L.push(parties[nom][k]); blobs[nom] = Buffer.concat(L); } },
    pdf: { nombrePages: async (oct) => parseInt(oct.toString().split('|')[1] || '1', 10), extrairePages: async (oct, pages) => Buffer.from(pages.map((p) => oct.toString().split('|')[0] + ':' + p).join('+')) },
    lire: async (oct) => ({ configure: true, brut: JSON.stringify(PAGES[oct.toString()] || { type: 'autre', rubriques: {} }) }), lectureDisponible: () => !o.sansLecture } };
}
function marche() { return { id: 'm1', ref: '18/2026', titre: 'Maintenance des équipements', maitre_ouvrage: 'Commune de Testville', type: 'services', statut: 'en_cours', montant: 1000, avancement: 0, garantie: 5, delai_execution: 365, ordres_service: [], os_pieces: [] }; }
async function monter(page, m, o) {
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => {
    const url = r.request().url(), c = url.match(/\/api\/data\/mp_contrats\/([^?]+)/);
    if (c) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(m.contrats[decodeURIComponent(c[1])] || null) });
    if (/\/api\/data\/mp_marches\/m1/.test(url)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Object.assign(marche(), m.fiche)) });
    if (url.includes('/api/data/mp_marches')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([Object.assign(marche(), m.fiche)]) });
    if (url.includes('/api/data/')) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.route('**/api/contrat-lecture**', async (r) => {
    const u = new URL(r.request().url()), post = r.request().method() === 'POST';
    const rep = await R.traiter({ method: r.request().method(), query: Object.fromEntries(u.searchParams), body: post ? JSON.parse(r.request().postData()) : null }, m.deps);
    if (rep.binaire) return r.fulfill({ status: 200, contentType: 'text/plain', body: 'page' });
    return r.fulfill({ status: rep.status, contentType: 'application/json', body: JSON.stringify(rep.body) });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.editMarche === 'function' && typeof window.contratDeposer === 'function' && !!window.S);
  await page.evaluate(async () => { S.marches = await apiList('marches'); S.contrats = []; S.cautions = []; S.aos = []; S.avenants = []; S.paiements = []; editMarche('m1'); });
  await page.waitForSelector('#contrats-rattaches');
  if (o && o.surMarche) return;
  await page.click('[data-action="ajouter-contrat"]');
  await expect(page.locator('[data-section="contrat-depot"] [data-action="deposer-contrat"]')).toHaveText('Déposer le contrat (PDF)');
}
const PDF = { name: 'contrat-maintenance.pdf', mimeType: 'application/pdf', buffer: Buffer.from('c|3') };

test('dépôt du contrat : lecture en regard de la page, contradiction à trancher, écart du bordereau affiché, confirmation, fiche du contrat', async ({ page }) => {
  const m = monde(); await monter(page, m);
  await page.locator('#ct_pdf').setInputFiles(PDF);
  const vue = page.locator('[data-vue="lecture-contrat"]');
  await expect(vue).toBeVisible();
  await expect(page.locator('[data-ctl-progres]')).toHaveCount(0);
  await expect(vue.locator('.ctl-page')).toHaveCount(3);
  await expect(vue.locator('#ctl_feuille')).toHaveAttribute('src', /quoi=page&page=1/);
  // Cadres de confiance.
  await expect(vue.locator('[data-rubrique="numero"]')).toHaveAttribute('data-cadre', 'sur');
  await expect(vue.locator('[data-rubrique="periodicite"]')).toHaveAttribute('data-cadre', 'douteux');
  await expect(vue.locator('[data-rubrique="titulaire"]')).toHaveAttribute('data-cadre', 'non_trouvee');
  await expect(vue.locator('[data-rubrique="titulaire"] input')).toHaveAttribute('placeholder', 'non trouvée dans le contrat');
  await expect(vue.locator('[data-rubrique="preavis_unite"] select')).toHaveValue('mois');
  // Objet écrit de deux façons : rien n'est tranché, « Confirmer » reste fermé.
  await expect(vue.locator('[data-rubrique="objet"]')).toHaveAttribute('data-cadre', 'a_choisir');
  await expect(vue.locator('[data-ctl-contradiction="objet"] input[type=radio]')).toHaveCount(2);
  await expect(vue.locator('[data-ctl="confirmer"]')).toBeDisabled();
  await expect(vue.locator('[data-ctl-reste]')).toContainText('choisir la bonne lecture : objet');
  // Compte bancaire : la seule mention.
  await expect(vue.locator('[data-ctl-compte]')).toContainText('Un compte est désigné à l\'article 14, page 2');
  expect(await vue.innerHTML()).not.toMatch(/011 780|123456789/);
  // Bordereau : écart avec les deux nombres, ligne à vérifier, total lu intact.
  await expect(vue.locator('tr[data-ligne]')).toHaveCount(2);
  await expect(vue.locator('tr[data-ligne="1"]')).toHaveAttribute('data-a-verifier', '1');
  await expect(vue.locator('tr[data-ligne="1"]')).toContainText('3 000,00 calculé, 3 500,00 lu');
  await expect(vue.locator('[data-ctl-controle="total_ht"]')).toHaveAttribute('data-etat', 'juste');
  await expect(vue.locator('[data-ctl-total="ht"]')).toHaveText('7 500,00');
  const petits = await vue.evaluate((el) => Array.from(el.querySelectorAll('*')).filter((x) => x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map((x) => x.textContent.trim().slice(0, 30)));
  expect(petits).toEqual([]);
  // La page en regard suit le clic sur l'origine d'une valeur.
  await vue.locator('[data-rubrique="duree_mois"] [data-ctl-page]').click();
  await expect(vue.locator('#ctl_feuille')).toHaveAttribute('src', /quoi=page&page=2/);
  // La personne choisit la lecture de l'article 1.
  await vue.locator('[data-ctl-contradiction="objet"] input[type=radio]').nth(1).check();
  await expect(vue.locator('[data-rubrique="objet"]')).toHaveAttribute('data-cadre', 'main');
  await expect(vue.locator('[data-ctl="confirmer"]')).toBeEnabled();
  expect(Object.keys(m.contrats).length).toBe(0);
  // Corriger : la ligne en écart est rectifiée à la main.
  await vue.locator('[data-ctl="corriger"]').click();
  await vue.locator('[data-ctl-ligne="1"][data-ctl-cellule="montant_ht"]').fill('3000');
  await vue.locator('[data-ctl="enregistrer"]').click();
  await expect(vue.locator('tr[data-ligne="1"]')).toHaveAttribute('data-a-verifier', '0');
  await expect(vue.locator('[data-ctl-controle="total_ht"]')).toHaveAttribute('data-etat', 'ecart');
  await expect(vue.locator('[data-ctl-controle="total_ht"]')).toContainText('7 000,00 calculé, 7 500,00 lu');
  // Confirmer : le contrat est créé, la fiche montre ce qui a été lu.
  await vue.locator('[data-ctl="confirmer"]').click();
  await expect(page.locator('[data-vue="contrat"]')).toBeVisible();
  const c = Object.values(m.contrats)[0];
  expect([c.ref, c.objet, c.marche_id, c.preavis_denonciation, c.preavis_denonciation_jours, c.bordereau.lignes.length, c.bordereau.ecarts.length, c.contrat_pieces.length, c.compte_bancaire_mention.article]).toEqual(['CM-18/2026', 'Maintenance préventive et curative des installations techniques', 'm1', { valeur: 3, unite: 'mois' }, null, 2, 1, 1, 'article 14']);
  expect(JSON.stringify(c)).not.toMatch(/011 780|123456789/);
  const fiche = page.locator('[data-vue="contrat"]');
  await expect(fiche.locator('#ct_ref')).toHaveValue('CM-18/2026');
  await expect(fiche.locator('[data-bordereau-detenu]')).toContainText('détenu par MP : 2 lignes');
  await expect(fiche.locator('[data-contrat-piece]')).toContainText('contrat-maintenance.pdf');
  await expect(fiche.locator('[data-bordereau-ligne]')).toHaveCount(2);
  await expect(fiche.locator('[data-bordereau-ecart="total_ht"]')).toContainText('7 000,00 calculé, 7 500,00 lu');
  await expect(fiche.locator('[data-lu="preavis_valeur"]')).toContainText('3 mois');
  await expect(fiche.locator('[data-lu="preavis_valeur"]')).toContainText('contrat, page 2, article 5');
  await expect(fiche.locator('[data-lu="titulaire"]')).toContainText('non trouvée dans le contrat');
  await expect(fiche.locator('[data-compte-mention]')).toContainText('article 14');
});

test('lecture indisponible : dite, rien de déposé, la saisie à la main reste', async ({ page }) => {
  const m = monde({ sansLecture: true }); await monter(page, m);
  await page.locator('#ct_pdf').setInputFiles(PDF);
  await expect(page.locator('[data-ctl-erreur]')).toContainText('rien n\'est déposé');
  expect([Object.keys(m.lectures).length, Object.keys(m.contrats).length]).toEqual([0, 0]);
});

test('au téléphone : la lecture ne déborde pas de la fenêtre', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const m = monde(); await monter(page, m);
  await page.locator('#ct_pdf').setInputFiles(PDF);
  const vue = page.locator('[data-vue="lecture-contrat"]');
  await expect(vue).toBeVisible();
  await expect(page.locator('[data-ctl-progres]')).toHaveCount(0);
  const d = await page.evaluate(() => { const v = document.querySelector('[data-vue="lecture-contrat"]'), b = document.getElementById('mbox'); return { fenetre: b.scrollWidth > b.clientWidth + 1, vue: v.scrollWidth > v.clientWidth + 1 }; });
  expect(d).toEqual({ fenetre: false, vue: false });
});

/* Message 023 (décision du directeur, 22/12/2026) : le contrat EST une fiche de marché. */
test('fiche de marché : dépôt du contrat, confirmation SUR la fiche, cartes du contrat ; aucun contrat rattaché créé', async ({ page }) => {
  const m = monde(); await monter(page, m, { surMarche: true });
  // Marché de services : les cartes du contrat sont ouvertes d'office.
  const cartes = page.locator('#m_contrat_cartes');
  await expect(cartes).toHaveAttribute('data-recurrent', '1');
  await expect(cartes.locator('[data-section="marche-facturation"]')).toBeVisible();
  await expect(cartes.locator('[data-jalon]')).toHaveCount(4);
  await cartes.locator('#ct_pdf').setInputFiles(PDF);
  const vue = page.locator('[data-vue="lecture-contrat"]');
  await expect(vue).toBeVisible();
  await expect(page.locator('[data-ctl-progres]')).toHaveCount(0);
  // Le marché cité par le contrat est son marché d'origine : proposé, pas une alerte.
  await expect(vue.locator('[data-ctl-alerte-marche]')).toHaveCount(0);
  await expect(vue.locator('[data-ctl-origine-citee]')).toContainText('Rien n\'est rattaché d\'office');
  await expect(vue.locator('[data-ctl-fera]')).toContainText('compléter la fiche du marché 18/2026');
  await vue.locator('[data-ctl-contradiction="objet"] input[type=radio]').nth(1).check();
  await expect(vue.locator('[data-ctl="confirmer"]')).toBeEnabled();
  await vue.locator('[data-ctl="confirmer"]').click();
  // La fiche de marché se rouvre avec ce qui a été lu.
  await expect(page.locator('#m_contrat_cartes [data-contrat-piece]')).toContainText('contrat-maintenance.pdf');
  expect([Object.keys(m.contrats).length, m.fiche.ref, m.fiche.ref_lu, m.fiche.facturation_recurrente, m.fiche.bordereau.lignes.length, m.fiche.preavis_denonciation, m.fiche.montant, m.fiche.compte_bancaire_mention.article]).toEqual([0, '18/2026', 'CM-18/2026', true, 2, { valeur: 3, unite: 'mois' }, 1000, 'article 14']);
  expect(JSON.stringify(m.fiche)).not.toMatch(/011 780|123456789/);
  const c2 = page.locator('#m_contrat_cartes');
  await expect(page.locator('#mref')).toHaveValue('18/2026');
  await expect(page.locator('#mrecur')).toBeChecked();
  await expect(c2.locator('[data-bordereau-ligne]')).toHaveCount(2);
  // Mêmes cartes, même largeur que la fiche du contrat rattaché : rien d'écrasé, rien qui déborde.
  expect(await page.evaluate(() => { const z = document.getElementById('m_contrat_cartes'), lu = z.querySelector('[data-section="contrat-lu"] .osv-carte'), b = document.getElementById('mbox'); return [b.classList.contains('large'), lu.getBoundingClientRect().width >= 258, Array.from(z.querySelectorAll('.osv-carte')).every((k) => k.getBoundingClientRect().right <= z.getBoundingClientRect().right + 1)]; })).toEqual([true, true, true]);
  await expect(c2.locator('[data-bordereau-detenu]')).toContainText('détenu par MP : 2 lignes');
  await expect(c2.locator('[data-lu="preavis_valeur"]')).toContainText('3 mois');
  await expect(c2.locator('#mf_per')).toHaveValue('trimestrielle');
  await expect(c2.locator('[data-jalon="limite_denonciation"]')).toContainText('préavis 3 mois');
  await expect(c2).not.toContainText('null');
  await expect(page.locator('[data-origine-citee]')).toContainText('Marché n° 18/2026');
  await expect(page.locator('#morig_id')).toHaveValue('');
  await expect(page.locator('#contrats-rattaches')).toHaveAttribute('data-contrats', '0');
});

test('fiche de marché : une lecture déjà faite se reprend sans redéposer le PDF', async ({ page }) => {
  const m = monde();
  // Une lecture faite avant la décision, pour un « contrat rattaché », restée sans confirmation.
  const d = await R.traiter({ method: 'POST', body: { action: 'deposer', marcheId: 'm1', nom_original: 'contrat-maintenance.pdf', content_type: 'application/pdf', data_base64: Buffer.from('c|3').toString('base64') } }, m.deps);
  for (let p = 1; p <= 3; p++) await R.traiter({ method: 'POST', body: { action: 'page', lecture_id: d.body.lecture_id, page: p } }, m.deps);
  await monter(page, m, { surMarche: true });
  const ouvertes = page.locator('[data-lectures-ouvertes]');
  await expect(ouvertes).toHaveAttribute('data-lectures-ouvertes', '1');
  await expect(ouvertes).toContainText('Inutile de redéposer le PDF');
  await ouvertes.locator('[data-action="reprendre-lecture"]').click();
  const vue = page.locator('[data-vue="lecture-contrat"]');
  await expect(vue).toBeVisible();
  await expect(vue.locator('[data-ctl-fera]')).toContainText('compléter la fiche du marché');
  await vue.locator('[data-ctl-contradiction="objet"] input[type=radio]').nth(0).check();
  await vue.locator('[data-ctl="confirmer"]').click();
  await expect(page.locator('#m_contrat_cartes [data-contrat-piece]')).toHaveCount(1);
  expect([Object.keys(m.contrats).length, m.fiche.bordereau.lignes.length, Object.keys(m.lectures).length]).toEqual([0, 2, 1]);
  // L'encadré reste : il dit quelle lecture est confirmée, et qu'aucune autre n'est ouverte.
  await expect(page.locator('[data-lectures-confirmees="1"]')).toHaveAttribute('data-lectures-ouvertes', '0');
});

test('au téléphone : les cartes du contrat sur la fiche de marché ne débordent pas ; le bordereau défile dans sa carte', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const m = monde(); await monter(page, m, { surMarche: true });
  await page.locator('#m_contrat_cartes #ct_pdf').setInputFiles(PDF);
  const vue = page.locator('[data-vue="lecture-contrat"]');
  await expect(page.locator('[data-ctl-progres]')).toHaveCount(0);
  await vue.locator('[data-ctl-contradiction="objet"] input[type=radio]').nth(1).check();
  await vue.locator('[data-ctl="confirmer"]').click();
  await expect(page.locator('#m_contrat_cartes [data-bordereau-ligne]')).toHaveCount(2);
  const mesure = await page.evaluate(() => { const z = document.getElementById('m_contrat_cartes'); return Array.from(z.querySelectorAll('.osv-carte')).map((k) => Math.round(k.getBoundingClientRect().right)).concat([window.innerWidth]); });
  const largeur = mesure.pop();
  expect(mesure.every((d) => d <= largeur)).toBe(true);
});

/* Message 025 : page de garde proposée d'office ; fermer une lecture ; encadré après confirmation ; caution définitive sur la fiche de marché. */
test('lecture : client et titulaire redits autrement — la page de garde est proposée, les autres lectures restent, on peut en changer', async ({ page }) => {
  const m = monde(); await monter(page, m, { surMarche: true });
  await page.locator('#m_contrat_cartes #ct_pdf').setInputFiles({ name: 'contrat-g.pdf', mimeType: 'application/pdf', buffer: Buffer.from('g|2') });
  const vue = page.locator('[data-vue="lecture-contrat"]');
  await expect(page.locator('[data-ctl-progres]')).toHaveCount(0);
  const client = vue.locator('[data-rubrique="client"]');
  await expect(client).toHaveAttribute('data-cadre', 'sur');
  await expect(client.locator('#ctl_client')).toHaveValue('Régie Autonome de Distribution');
  await expect(client.locator('[data-ctl-proposee="page_de_garde"]')).toContainText('La lecture de la page de garde est proposée');
  await expect(client.locator('[data-ctl-choix]')).toHaveCount(2);
  await expect(client.locator('[data-ctl-marque-proposee]')).toHaveCount(1);
  await expect(client.locator('[data-ctl-choix]:checked')).toHaveCount(0);
  await expect(vue.locator('[data-ctl="confirmer"]')).toBeEnabled();
  // En changer : le choix de la personne prime, il est dit « à la main ».
  await client.locator('[data-ctl-choix]').nth(1).check();
  await expect(vue.locator('[data-rubrique="client"]')).toHaveAttribute('data-cadre', 'main');
  await expect(vue.locator('#ctl_client')).toHaveValue('RAD');
  await vue.locator('[data-ctl="confirmer"]').click();
  await expect(page.locator('#m_contrat_cartes [data-contrat-piece]')).toHaveCount(1);
  expect([m.fiche.client_lu, m.fiche.titulaire, m.fiche.origines.titulaire.page]).toEqual(['RAD', 'Groupement Alpha Services - Bêta', 1]);
});

test('fiche de marché : fermer une lecture sans rien poser (confirmation dans la page), puis l\'encadré dit laquelle est confirmée et propose de fermer l\'autre', async ({ page }) => {
  const m = monde(); const ids = [];
  for (let k = 0; k < 3; k++) { const d = await R.traiter({ method: 'POST', body: { action: 'deposer', marcheId: 'm1', nom_original: 'contrat-' + (k + 1) + '.pdf', content_type: 'application/pdf', data_base64: Buffer.from('c|3').toString('base64') } }, m.deps); ids.push(d.body.lecture_id); for (let p = 1; p <= 3; p++) await R.traiter({ method: 'POST', body: { action: 'page', lecture_id: d.body.lecture_id, page: p } }, m.deps); }
  let dialogues = 0; page.on('dialog', (d) => { dialogues++; d.dismiss(); });
  await monter(page, m, { surMarche: true });
  const cadre = page.locator('[data-lectures-ouvertes]');
  await expect(cadre).toHaveAttribute('data-lectures-ouvertes', '3');
  const premiere = cadre.locator('[data-lecture-ouverte]').first();
  await premiere.locator('[data-action="fermer-lecture"]').click();
  await expect(premiere.locator('[data-fermer-confirmation]')).toContainText('le PDF et la trace de la lecture restent');
  await premiere.locator('[data-action="fermer-lecture-non"]').click();
  await expect(premiere.locator('[data-fermer-confirmation]')).toBeHidden();
  expect(Object.keys(m.lectures).filter((k) => m.lectures[k].abandonnee).length).toBe(0);
  await premiere.locator('[data-action="fermer-lecture"]').click();
  await premiere.locator('[data-action="fermer-lecture-oui"]').click();
  await expect(page.locator('[data-lectures-ouvertes]')).toHaveAttribute('data-lectures-ouvertes', '2');
  const fermees = Object.keys(m.lectures).filter((k) => m.lectures[k].abandonnee);
  expect([fermees.length, m.lectures[fermees[0]].abandonnee.par, Object.keys(m.lectures[fermees[0]].lectures).length, Object.keys(m.fiche).length]).toEqual([1, 'utilisateur.test', 3, 0]);
  // Reprendre une des deux restantes et la confirmer.
  await page.locator('[data-lectures-ouvertes] [data-action="reprendre-lecture"]').first().click();
  const vue = page.locator('[data-vue="lecture-contrat"]');
  await vue.locator('[data-ctl-contradiction="objet"] input[type=radio]').nth(0).check();
  await vue.locator('[data-ctl="confirmer"]').click();
  const apres = page.locator('[data-lectures-confirmees="1"]');
  await expect(apres).toHaveAttribute('data-lectures-ouvertes', '1');
  await expect(apres.locator('[data-lecture-confirmee]')).toContainText('confirmée le 22/12/2026');
  await expect(apres).toContainText('1 autre lecture du même contrat reste ouverte');
  await expect(apres.locator('[data-action="reprendre-lecture"]')).toHaveCount(0);
  await apres.locator('[data-action="fermer-lecture"]').click();
  await apres.locator('[data-action="fermer-lecture-oui"]').click();
  await expect(page.locator('[data-lectures-confirmees="1"]')).toHaveAttribute('data-lectures-ouvertes', '0');
  expect([dialogues, Object.keys(m.lectures).filter((k) => m.lectures[k].abandonnee).length, Object.keys(m.lectures).filter((k) => m.lectures[k].confirmee).length, m.fiche.bordereau.lignes.length]).toEqual([0, 2, 1, 2]);
});

test('fiche de marché qui porte son contrat : la caution définitive se cherche sur CE marché', async ({ page }) => {
  const m = monde(); Object.assign(m.fiche, { date_notification: '2026-12-01', delai_caution_definitive_jours: 30, facturation_recurrente: true });
  await monter(page, m, { surMarche: true });
  const alerte = page.locator('#m_contrat_cartes [data-caution-def]');
  await expect(alerte).toHaveAttribute('data-caution-def', 'a-deposer');
  await expect(alerte).toContainText('aucune caution définitive sur ce marché');
  // Une caution de bonne exécution d'un AUTRE marché ne compte pas.
  await page.evaluate(() => { S.cautions = [{ id: 'k0', marche_id: 'autre', type: 'bonne_execution' }]; editMarche('m1'); });
  await expect(page.locator('#m_contrat_cartes [data-caution-def]')).toHaveAttribute('data-caution-def', 'a-deposer');
  // Celle de ce marché : déposée.
  await page.evaluate(() => { S.cautions = [{ id: 'k0', marche_id: 'autre', type: 'bonne_execution' }, { id: 'k1', marche_id: 'm1', type: 'bonne_execution' }]; editMarche('m1'); });
  await expect(page.locator('#m_contrat_cartes [data-caution-def]')).toHaveAttribute('data-caution-def', 'deposee');
});
