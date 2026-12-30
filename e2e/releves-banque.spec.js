/* =========================================================================
 * GATE « ÉCRAN RENDU » — Relevés banque (23/10/2026).
 *   - la page offre le sélecteur de banque (4 banques, lecteurs absents nommés), le dépôt
 *     PDF, et l'historique (une ligne par relevé importé) ;
 *   - un aperçu dont un contrôle échoue affiche le refus NOMMÉ et désactive « Importer » ;
 *   - un aperçu OK sans période lue demande la période et active « Importer » ;
 *   - l'écran Cautions signale « absente des deux derniers relevés » / « vue en banque ».
 * Visée PAR MARQUEUR ([data-releves], [data-vue-banque]), jamais par position.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');

const LISTES = /\/api\/(aos|marches|cautions|paiements|indices|bordereaux|banques|avenants)/;
const RELEVES = [
  { id: 'r1', banque: 'BMCE Bank', periode: '2026-09', importe_le: '2026-10-01T08:00:00Z', totaux: { encours: 100 }, compteurs: { lignes: 2, a: 1, b: 1, c: 0, inconnues: 0 }, encours: { banque: 100, mp: 60, ecart: 40 } },
  { id: 'r2', banque: 'BMCE Bank', periode: '2026-10', importe_le: '2026-10-23T08:00:00Z', totaux: { encours: 90 }, compteurs: { lignes: 1, a: 1, b: 0, c: 1, inconnues: 0 }, encours: { banque: 90, mp: 60, ecart: 30 } }
];

test.beforeEach(async ({ page }) => {
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => LISTES.test(r.request().url())
    ? r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  // posée après « **/api/** » : la dernière route déclarée l'emporte
  await page.route('**/api/releves-banque**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RELEVES) }));
  await page.clock.setFixedTime(new Date('2026-12-15T10:00:00Z')); // la grille « Mois par mois » finit au mois courant
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.nav === 'function' && typeof window.pgReleves === 'function' && !!window.S && !!window.MPReleves);
  await page.evaluate((rel) => { S.releves = rel; S.marches = [{ id: 'm1', ref: 'MRC-1', titre: 'Travaux X' }]; S.cautions = []; S.aos = []; S.paiements = S.paiements || []; }, RELEVES);
});

test('la page : organismes, dépôt, grille mois par mois', async ({ page }) => {
  await page.evaluate(() => nav('releves'));
  const sel = page.locator('[data-releves="banque"]');
  await expect(sel).toHaveCount(1);
  await expect(sel.locator('option')).toHaveCount(5); // 4 banques + « choisir »
  await expect(sel.locator('option', { hasText: 'Attijariwafa Bank (relevé de cet organisme pas encore lu)' })).toHaveCount(1);
  await expect(sel.locator('option', { hasText: 'Banque Populaire (relevé de cet organisme pas encore lu)' })).toHaveCount(1);
  await expect(page.locator('[data-releves="fichier"]')).toHaveAttribute('accept', /pdf/);
  await expect(page.locator('[data-releves="historique-ligne"]')).toHaveCount(4); // une ligne par organisme
  const h = page.locator('[data-releves="historique"]');
  await expect(h.locator('th')).toHaveText(['Organisme', 'Septembre', 'Octobre', 'Novembre', 'Décembre']);
  await expect(h.locator('[data-releves="mois"]')).toHaveCount(2);
  await expect(h).toContainText('Non déposé');
  await expect(h).toContainText('Pas encore lu');
  await expect(h).toContainText('Aucun relevé plus ancien');
  await h.locator('[data-releves="mois-avant"]').click();
  await expect(h.locator('th').nth(4)).toHaveText('Août');
  await expect(h).toContainText('2 plus récents');
});

test('un aperçu refusé montre le refus nommé et désactive Importer ; un aperçu OK sans période la demande', async ({ page }) => {
  await page.evaluate(() => {
    nav('releves');
    var st = relState(); st.banque = 'BMCE Bank'; st.fichier = { name: 'liste-test.pdf' };
    st.pages = [{ numero: 1, lignes: [{ y: 700, items: [{ x: 40, str: 'NATURE CAUTION : 22 CAUTION DEFINITIVE' }] }, { y: 690, items: [{ x: 40, str: 'REFERENCE' }, { x: 150, str: 'DATE DELIVRANCE' }, { x: 260, str: 'MONTANT' }, { x: 330, str: 'MONTANT' }, { x: 400, str: 'MONTANT' }, { x: 470, str: 'DESTINATAIRE' }, { x: 560, str: 'TYPE' }, { x: 600, str: 'NUMERO DE MARCHE / A' }] },
      { y: 670, items: [{ x: 40, str: '810019999000000002' }, { x: 150, str: '10/11/2020' }, { x: 330, str: '168 837,00' }, { x: 470, str: 'UNIVERSITE TEST' }, { x: 560, str: '0' }, { x: 600, str: 'N° 99/UNIV/2020' }] },
      { y: 640, items: [{ x: 40, str: 'TOTAL NATURE : 170 000,00 NOMBRE DOSSIER : 2' }] }] }];
    st.images = [null];
    st.lecture = MPReleves.lire(st.banque, st.pages); // 1 ligne pour 2 dossiers, Σ ≠ total -> TOTAL_DIFFERENT
    render();
  });
  const ctl = page.locator('[data-releves="controle"]');
  await expect(ctl).toHaveAttribute('data-etat', 'refus');
  await expect(ctl).toContainText('TOTAL_DIFFERENT');
  await expect(ctl).toContainText('1 ligne(s) lue(s) pour 2 dossier(s)');
  await expect(page.locator('[data-releves="importer"]')).toBeDisabled();
  // lignes en face de la page : cellule éditable
  await expect(page.locator('td[contenteditable="true"][data-champ="montant"]')).toHaveCount(1);

  // Corriger le document (fixture) : total cohérent -> OK, période non lue -> champ période demandé, Importer actif
  await page.evaluate(() => {
    var st = relState(); st.pages[0].lignes[3].items[0].str = 'TOTAL NATURE : 168 837,00 NOMBRE DOSSIER : 1';
    st.lecture = MPReleves.lire(st.banque, st.pages); render();
  });
  await expect(page.locator('[data-releves="controle"]')).toHaveAttribute('data-etat', 'ok');
  await expect(page.locator('[data-releves="periode"]')).toHaveCount(1);
  await expect(page.locator('[data-releves="importer"]')).toBeEnabled();
});

test('résultat : une provisoire sans fiche propose « Créer l\'AO et sa caution provisoire » pré-rempli', async ({ page }) => {
  await page.evaluate(() => {
    nav('releves');
    var st = relState();
    st.resultat = { id: 'rX', banque: 'BMCE Bank', periode: '2026-10', importe_le: '2026-10-23T10:00:00Z', rapprochement: { compteurs: { lignes: 1, a: 0, b: 0, c: 0, inconnues: 1, fiches: 0 }, encours: { banque: 50000, mp: 0, ecart: 50000, reste: 0, explication: [] }, a: [], b: [], c: [],
      inconnues: [{ ligne: { type: 'CP', reference: '780009999900000001', beneficiaire: 'AGENCE TEST DES EAUX', marche: '99/TEST/2026 lot 3', lot: '3', date_echeance: '2026-11-03', heure_echeance: '11:00', date_delivrance: '2026-10-06', montant: 50000 }, motif: 'aucune fiche chez nous' }] } };
    render();
  });
  const btn = page.locator('[data-releves="creer-ao"]');
  await expect(btn).toHaveCount(1);
  await expect(page.locator('[data-releves="groupe-inconnues"]')).toContainText('remise le 03/11/2026 à 11:00');
  await btn.click();
  await expect(page.locator('#aref')).toHaveValue('99/TEST/2026');
  await expect(page.locator('#amo')).toHaveValue('AGENCE TEST DES EAUX');
  await expect(page.locator('#adlim')).toHaveValue('2026-11-03');
  await expect(page.locator('#cp_num')).toBeVisible(); // zone provisoire dépliée, pas « Aucune caution provisoire »
  await expect(page.locator('#no-cp')).toBeHidden();
  await expect(page.locator('#cp_num')).toHaveValue('780009999900000001');
  await expect(page.locator('#cp_montant')).toHaveValue('50000');
  await expect(page.locator('#cp_emission')).toHaveValue('2026-10-06');
  await expect(page.locator('#aobjet')).toHaveValue(''); // l'objet n'est pas deviné
});

test('écran Cautions : « absente des deux derniers relevés » et « vue en banque »', async ({ page }) => {
  await page.evaluate(() => {
    S.cautions = [
      { id: 'c1', num: '694066', type: 'retenue_garantie', banque: 'BMCE Bank', montant: 13088, statut: 'active', marche_id: 'm1', date_emission: '2026-01-02', derniere_vue_banque: { periode: '2026-10', releveId: 'r2' } },
      { id: 'c2', num: '191999', type: 'bonne_execution', banque: 'BMCE Bank', montant: 168837, statut: 'active', marche_id: 'm1', date_emission: '2020-11-12' },
      { id: 'c3', num: '133243', type: 'bonne_execution', banque: 'FINEA', montant: 105740, statut: 'active', marche_id: 'm1', date_emission: '2021-11-29' }
    ];
    nav('cautions');
  });
  await expect(page.locator('[data-vue-banque="vue"]')).toHaveCount(1);
  await expect(page.locator('[data-vue-banque="vue"]')).toContainText('vue en banque octobre 2026');
  await expect(page.locator('[data-vue-banque="absente"]')).toHaveCount(1);
  await expect(page.locator('[data-vue-banque="absente"]')).toContainText('absente des deux derniers relevés');
  // FINEA : aucun relevé importé -> aucun signal (on ne signale pas une absence sans relevé)
  const ligneFinea = page.locator('tr', { hasText: '133243' }).first();
  await expect(ligneFinea.locator('[data-vue-banque]')).toHaveCount(0);
});

/* Écran des commissions (maquette validée le 30/12/2026) : comparaison jouée par le vrai calcul, données fictives. */
async function monterCommissions(page) {
  await page.evaluate(() => {
    const fi = (id, num, statut, montant, date, plus) => Object.assign({ id, marcheId: 'm1', marche_ref: 'MRC-1', num, type: 'bonne_execution', montant, statut, banque: 'FINEA', date_emission: date }, plus || {});
    const li = (ref, montant, date, com) => ({ type: 'CD', reference: ref, montant, date_delivrance: date, commission: com, beneficiaire: 'Université Test' });
    const fiches = [fi('acc', 'N100001', 'active', 1000, '2026-01-10'), fi('mnt', 'N100002', 'active', 2000, '2026-01-10'), fi('l1', 'N100004', 'liberee', 4000, '2025-01-10', { date_liberation: '2026-05-02' }),
      fi('l2', 'N100005', 'liberee', 5000, '2025-01-10', { date_liberation: '2026-08-02' }), fi('mlv', 'N100006', 'mainlevee_demandee', 6000, '2025-01-10'), fi('abs', 'N100007', 'active', 7000, '2026-01-10')];
    const lignes = [li('N100001', 1000, '2026-01-10', 10), li('N100002', 2100, '2026-01-10', 10), li('N100004', 4000, '2025-01-10', 40), li('N100005', 5000, '2025-01-10', 90), li('N100006', 6000, '2025-01-10', 10), li('ZZZ999', 55, '2026-01-10', 10)];
    const rp = MPReleves.rapprocher({ lignes }, fiches, [], (id) => S.marches.filter((m) => m.id === id)[0], '2026-12');
    const doc = { id: 'rel_2026-12', banque: 'FINEA', periode: '2026-12', importe_le: '2026-12-14T09:00:00Z', lignes, ecartes: [{ texte: 'FRAIS DE DOSSIER 50,00', motif: 'frais de dossier, pas une caution' }], rapprochement: rp };
    window.__doc = doc; window.__appels = [];
    S.releves = [{ id: doc.id, banque: 'FINEA', periode: '2026-12', quatre: MPReleves.compteQuatre(rp) }, { id: 'rel_2026-11', banque: 'FINEA', periode: '2026-11', quatre: MPReleves.compteQuatre({}) }];
    const vrai = window.apiFetch;
    window.apiFetch = function (u, o) { if (String(u).indexOf('/api/releves-banque?id=') === 0) { window.__appels.push(u); return Promise.resolve(Object.assign({}, doc, u.indexOf('11') > 0 ? { id: 'rel_2026-11', periode: '2026-11', lignes: [], ecartes: [], rapprochement: {} } : {})); } return vrai.apply(this, arguments); };
    nav('releves');
  });
}
test('commissions : le dernier mois s\'ouvre seul, les constats sont dans l\'ordre et le compte boucle', async ({ page }) => {
  await monterCommissions(page);
  const b = page.locator('[data-releves="groupe-b"]');
  await expect(b.locator('h3')).toHaveText('2 cautions libérées coûtent encore une commission');
  await expect(b).toContainText('130,00 MAD ce mois');
  await expect(b).toContainText('MRC-1 — Travaux X');
  await expect(page.locator('[data-releves="groupe-c"] h3')).toHaveText('1 caution active chez nous, absente du relevé');
  await expect(page.locator('[data-releves="groupe-differents"] tbody tr')).toHaveCount(1);
  await expect(page.locator('[data-releves="groupe-inconnues"] h3')).toHaveText('2 lignes que le contrôle ne tranche pas');
  await expect(page.locator('[data-releves="creer-fiche"]')).toHaveCount(1);
  await expect(page.locator('[data-releves="groupe-a"] summary')).toHaveText('1 caution d\'accord : numéro, montant et date');
  await expect(page.locator('[data-releves="compte"]')).toContainText('Relevé : 7 lignes = 2 libérées + 1 différente + 2 non tranchées + 1 d\'accord + 1 écartée.');
  await expect(page.locator('[data-releves="compte"]')).not.toContainText('ne boucle pas');
  await expect(page.locator('[data-periode="2026-12"]')).toHaveText('2 libérées facturées');
  await expect(page.locator('[data-periode="2026-12"]')).toHaveAttribute('aria-current', 'true');
  await page.locator('[data-periode="2026-11"]').click();
  await expect(page.locator('[data-releves="groupe-b"] h3')).toHaveText('Aucune caution libérée sur ce relevé');
  await expect(page.locator('[data-periode="2026-11"]')).toHaveAttribute('aria-current', 'true');
});
test('commissions : un relevé sans commission ne dit jamais « coûte »', async ({ page }) => {
  await monterCommissions(page);
  await page.evaluate(() => { const d = JSON.parse(JSON.stringify(window.__doc)); d.rapprochement.b.forEach((x) => { x.ligne.commission = null; if ('commission' in x) x.commission = null; }); relState().resultat = d; render(); });
  const b = page.locator('[data-releves="groupe-b"]');
  await expect(b.locator('h3')).toHaveText('2 cautions libérées figurent encore sur le relevé');
  await expect(b).toContainText('Ce relevé ne porte pas la commission.');
});
test('commissions : téléphone sans défilement horizontal, aucun texte sous 12 px', async ({ page }) => {
  for (const l of [390, 1280]) {
    await page.setViewportSize({ width: l, height: 900 });
    await monterCommissions(page);
    await expect(page.locator('[data-releves="groupe-b"]')).toBeVisible();
    if (process.env.CAPTURES) { await page.setViewportSize({ width: l, height: 2600 }); await page.screenshot({ path: process.env.CAPTURES + '/commissions-' + l + '.png' }); };
    const m = await page.evaluate(() => { const v = document.querySelector('[data-vue="commissions"]'); let min = 99; v.querySelectorAll('*').forEach((e) => { if (e.tagName !== 'STYLE' && e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) min = Math.min(min, parseFloat(getComputedStyle(e).fontSize)); }); return { min, deborde: v.scrollWidth - v.clientWidth, page: document.documentElement.scrollWidth - innerWidth }; });
    expect(m.min).toBeGreaterThanOrEqual(12);
    expect(m.deborde).toBeLessThanOrEqual(0);
    expect(m.page).toBeLessThanOrEqual(0);
  }
});
test('menu : chaque entrée active reste lisible, sous-entrées comprises (contraste 4,5 au moins)', async ({ page }) => {
  const faibles = await page.evaluate(() => {
    const lum = (c) => { const v = c.match(/[0-9.]+/g).slice(0, 3).map((x) => { const y = x / 255; return y <= 0.03928 ? y / 12.92 : Math.pow((y + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const ks = [...document.querySelectorAll('.ni')]; const r = [];
    ks.forEach((e) => { ks.forEach((x) => x.classList.remove('on')); e.style.transition = 'none'; e.classList.add('on'); const st = getComputedStyle(e), a = lum(st.color), b = lum(st.backgroundColor), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (k < 4.5) r.push(e.dataset.page + ' ' + k.toFixed(1)); });
    return { n: ks.length, r };
  });
  expect(faibles.n).toBeGreaterThan(8);
  expect(faibles.r).toEqual([]);
});
