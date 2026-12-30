/* =========================================================================
 * GATE « ÉCRAN RENDU » — message 038 (30/12/2026), données fictives.
 *  1. Fiche du marché : « Pièce signée » et « Assurances demandées » — oui, non, sans objet ; vides au départ, jamais remplies par MP ;
 *     la réponse est enregistrée, relue, et peut redevenir vide.
 *  2. État imprimé des marchés : A4 paysage, aucun texte sous 12 px, rien qui dépasse de la page, intitulé entier, aucun tiret nu.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');
const LONG = 'Travaux d\'aménagement et de mise à niveau des installations électriques et de climatisation du bâtiment administratif';
const M1 = { id: 'm1', ref: 'MRC-2026-014/DIR/TEST', titre: LONG, maitre_ouvrage: 'Commune urbaine de Testville-les-Essais', type: 'fournitures', statut: 'en_cours', montant: 12345678.9, avancement: 45, garantie: 5, date_commencement: '2026-01-05', delai_execution: 365, date_fin_calculee: '2027-01-05', date_reception_provisoire: '2027-01-06', date_reception_definitive: '2028-01-06', ordres_service: [{ id: 1, type: 'arret', date: '2026-03-01' }, { id: 2, type: 'reprise', date: '2026-04-01' }], os_pieces: [] };
/* Aussi chargé que les vrais marchés : mots longs sans espace, cinq cautions, client long (l'ancien état dépassait la page). */
const M3 = Object.assign({}, M1, { id: 'm3', ref: 'MRC/2026/LOT-UNIQUE/DIRECTION-TEST/0042', titre: 'Fourniture/installation/raccordement et maintenance de matériels anticonstitutionnellement-interconnectés', maitre_ouvrage: 'Établissement-public/direction-régionale des essais et contrôles', montant: 987654321.99 });
const M2 = { id: 'm2', ref: 'MRC-2', titre: 'Marché sans dates', maitre_ouvrage: 'Client test', type: 'services', statut: 'en_cours', montant: 1000, avancement: 0, garantie: 5, ordres_service: [], os_pieces: [] };
const CAUTIONS = ['bonne_execution', 'retenue_garantie'].map((t, i) => ({ id: 'c' + i, marche_id: 'm1', type: t, montant: 370370.37, banque: 'Banque test', num: 'T-' + i, statut: 'active' }))
  .concat([0, 1, 2, 3, 4].map((i) => ({ id: 'd' + i, marche_id: 'm3', type: i % 2 ? 'retenue_garantie' : 'bonne_execution', montant: 9876543.21, banque: 'Banque test', num: 'U-' + i, statut: 'active' })));
async function monter(page) {
  const posts = [];
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => {
    const url = r.request().url(), json = (x) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    if (r.request().method() === 'POST' && url.includes('/api/data/mp_marches')) { const d = JSON.parse(r.request().postData()); posts.push(d); return json(d); }
    if (url.includes('/api/data/mp_marches')) return json([M1, M2, M3]);
    if (url.includes('/api/data/')) return json([]);
    return json({});
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.newMarche === 'function' && !!window.S);
  await page.evaluate(async (c) => { S.marches = await apiList('marches'); S.contrats = []; S.cautions = c; S.aos = []; S.avenants = []; S.paiements = []; S.search = ''; S.sf = ''; S.tf = ''; }, CAUTIONS);
  return posts;
}

test('fiche du marché : deux réponses vides au départ, enregistrées, relues, remises à vide', async ({ page }) => {
  const posts = await monter(page), sec = page.locator('[data-section="marche-reponses"]'), enregistrer = page.locator('#mbox .mf .btn-prim');
  // La réponse du serveur remplace le marché en mémoire : on l'attend avant de rouvrir. Rouverte plus tôt, la fiche lirait l'ancienne valeur.
  const enregistrerEtAttendre = async () => {
    await page.evaluate(() => { window.__avant = S.marches.find((x) => x.id === 'm2'); });
    await enregistrer.click();
    await page.waitForFunction(() => S.marches.find((x) => x.id === 'm2') !== window.__avant);
  };
  await page.evaluate(() => editMarche('m2'));
  await expect(sec).toContainText('Pièce signée');
  await expect(sec).toContainText('Assurances demandées');
  for (const id of ['#mpsignee', '#massur']) { await expect(page.locator(id)).toHaveValue(''); expect(await page.locator(id + ' option').allTextContents()).toEqual(['non renseigné', 'oui', 'non', 'sans objet']); }
  // Enregistrer sans répondre ne répond pas à la place de l'équipe.
  await enregistrerEtAttendre();
  await expect.poll(() => posts.length).toBe(1);
  expect([posts[0].piece_signee, posts[0].assurances_demandees]).toEqual([null, null]);
  await page.evaluate(() => editMarche('m2'));
  await page.selectOption('#mpsignee', 'oui'); await page.selectOption('#massur', 'sans objet');
  await enregistrerEtAttendre();
  await expect.poll(() => posts.length).toBe(2);
  expect([posts[1].piece_signee, posts[1].assurances_demandees]).toEqual(['oui', 'sans objet']);
  await page.evaluate(() => editMarche('m2'));
  await expect(page.locator('#mpsignee')).toHaveValue('oui');
  await expect(page.locator('#massur')).toHaveValue('sans objet');
  await page.selectOption('#mpsignee', '');
  await enregistrerEtAttendre();
  await expect.poll(() => posts.length).toBe(3);
  expect([posts[2].piece_signee, posts[2].assurances_demandees]).toEqual([null, 'sans objet']);
  // Au téléphone : l'une sous l'autre, rien ne dépasse.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.evaluate(() => editMarche('m2'));
  const a = await page.locator('#mpsignee').boundingBox(), b = await page.locator('#massur').boundingBox();
  expect(b.y > a.y && a.x + a.width <= 390 && b.x + b.width <= 390).toBe(true);
});

test('état des marchés : A4 paysage, 12 px au moins, rien ne dépasse, textes entiers, aucun tiret nu', async ({ page, context }) => {
  await monter(page);
  await context.addInitScript(() => { window.print = function () {}; });
  const [etat] = await Promise.all([context.waitForEvent('page'), page.evaluate(() => { printEtat('marches'); })]);
  await etat.waitForSelector('tbody tr');
  await etat.emulateMedia({ media: 'print' });
  await etat.setViewportSize({ width: 1054, height: 726 }); // A4 paysage moins 9 mm de marge de chaque côté
  const r = await etat.evaluate(() => {
    const petits = [], tirets = [];
    document.querySelectorAll('body *').forEach((e) => { const t = [].filter.call(e.childNodes, (n) => n.nodeType === 3).map((n) => n.nodeValue.trim()).join(''); if (!t || /^(SCRIPT|STYLE)$/.test(e.tagName)) return; if (parseFloat(getComputedStyle(e).fontSize) < 12) petits.push(t.slice(0, 30)); if (/^[-—–]$/.test(t)) tirets.push(e.tagName); });
    const coupes = [].filter.call(document.querySelectorAll('td,th'), (c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.innerText.slice(0, 30));
    return { petits, tirets, coupes, haut: Math.max(...[].map.call(document.querySelectorAll('tbody'), (x) => x.getBoundingClientRect().height)), largeur: Math.max(document.documentElement.scrollWidth, Math.ceil(document.querySelector('table').getBoundingClientRect().right)), css: document.querySelector('style').textContent, texte: document.body.innerText, colonnes: document.querySelectorAll('thead th').length, pied: [].reduce.call(document.querySelectorAll('tfoot td'), (s, c) => s + c.colSpan, 0) };
  });
  expect(r.css).toContain('size:A4 landscape');
  expect([r.petits, r.tirets]).toEqual([[], []]);
  expect(r.largeur).toBeLessThanOrEqual(1054);
  expect(r.coupes).toEqual([]);
  expect(r.haut).toBeLessThan(200); // un marché tient en quelques lignes, même avec cinq cautions
  expect([r.colonnes, r.pied]).toEqual([13, 13]);
  expect(r.texte).toContain(LONG);
  if (process.env.ETAT_PNG) await etat.screenshot({ path: process.env.ETAT_PNG, fullPage: true });
});
