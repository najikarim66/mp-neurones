/* =========================================================================
 * GATE « ÉCRAN RENDU » — « Importer des certificats » (maquette validée, boîte MP message 016, 22/12/2026).
 * Sur l'écran MONTÉ (Chromium), en jouant les gestes. Le serveur est la VRAIE route api/etude/certifs-import.js, exécutée ici avec une
 * base, un stockage, un découpeur de pages, un service de lecture et un annuaire factices (données fictives, aucun réseau) :
 *  - dépôt de plusieurs fichiers d'un coup : un fichier refusé n'arrête pas les autres ; le bilan compte tout ;
 *  - cadres : trait plein (sûre), pointillé (douteuse), cadre vide (non lue) ; nom approchant de deux fiches → « à choisir » ;
 *  - « Confirmer toutes les lignes sûres » ne prend que la ligne sûre ; une ligne corrigée à la main se confirme une à une ;
 *  - doublon : « Écarter » en avant, « Confirmer quand même » possible ; ligne écartée reprenable ;
 *  - annuaire illisible et lecture indisponible : dits ;
 *  - aucun texte sous 12 px ; au téléphone, aucun débordement horizontal.
 * Visée PAR MARQUEUR ([data-…]), jamais par position.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');
const R = require('../api/etude/certifs-import.js');

const ANNUAIRE = [
  { cle: 'aaaaaaaaaaaaaaaa', prenom: 'Salma', nom: 'Exemple', poste: 'Ingénieure courants faibles', statut: 'actif' },
  { cle: 'bbbbbbbbbbbbbbbb', prenom: 'Youssef', nom: 'Modele', poste: 'Chef de chantier', statut: 'actif' },
  { cle: 'cccccccccccccccc', prenom: 'Yasmine', nom: 'Modele', poste: 'Technicienne réseau', statut: 'actif' },
  { cle: 'dddddddddddddddd', prenom: 'Karim', nom: 'Essai', poste: 'Technicien réseau', statut: 'actif' },
  { cle: 'eeeeeeeeeeeeeeee', prenom: 'Nadia', nom: 'Fictive', poste: 'Conductrice de travaux', statut: 'sorti' }];
const cert = (t, i, o, d1, d2, c = {}) => ({ titulaire: t, intitule: i, organisme: o, date_obtention: d1, date_validite: d2, confiances: { titulaire: c.t ?? 96, intitule: 95, organisme: c.o ?? 93, date_obtention: 97, date_validite: 94 } });
const LECTURES = {
  'sure:1': { type: 'certificat', certificats: [cert('Salma Exemple', 'Habilitation électrique B2V', 'Organisme Exemple Formation', '2025-03-14', '2028-03-13')] },
  'lot:1': { type: 'certificat', certificats: [cert('Y. Modele', 'Fibre optique — niveau 2', 'Institut Exemple', '2024-02-02', null, { o: 61 })] },
  'lot:2': { type: 'certificat', certificats: [cert('Karim Essai', 'Travail en hauteur', 'Organisme Exemple Formation', '2023-11-10', '2026-11-09')] },
  'sortie': { type: 'certificat', certificats: [cert('Nadia Fictive', 'Certification réseau — associé', 'Éditeur Exemple', null, '2028-09-04', { t: 70 })] }
};
function monde(o = {}) {
  const lots = {}, blobs = {}, fiches = [{ id: 'k0', personne_cle: 'dddddddddddddddd', personne_nom: 'Karim Essai', intitule: 'Travail en hauteur', date_obtention: '2023-11-10', archive: false }];
  let n = 0;
  const copie = (x) => JSON.parse(JSON.stringify(x));
  const deps = {
    par: 'utilisateur.test', maintenant: () => '2026-12-22T09:12:00.000Z', nouvelId: (p) => p + (++n), params: async () => ({}),
    lots: { lire: async (id) => (lots[id] ? copie(lots[id]) : null), creer: async (l) => { lots[l.id] = copie(l); }, ecrire: async (l) => { lots[l.id] = copie(l); } },
    blobs: { ecrire: async (nom, oct) => { blobs[nom] = Buffer.from(oct); }, lire: async (nom) => blobs[nom] },
    pdf: { nombrePages: async (oct) => parseInt(oct.toString().split('|')[1] || '1', 10), extrairePages: async (oct, pages) => Buffer.from(pages.map((p) => oct.toString().split('|')[0] + ':' + p).join('+')) },
    lire: async (oct) => (o.sansLecture ? { configure: false } : { configure: true, brut: JSON.stringify(LECTURES[oct.toString().split('|')[0]] || { type: 'autre', certificats: [] }) }),
    lectureDisponible: () => !o.sansLecture,
    annuaire: async () => (o.annuaireKO ? { illisible: 'personnel illisible (raison rendue par RH)' } : { personnes: ANNUAIRE }),
    certifications: { lister: async () => fiches.slice(), creer: async (f) => { fiches.push(copie(f)); } }
  };
  return { deps, fiches, lots };
}
async function monter(page, m) {
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: /\/api\/(aos|marches|cautions|paiements|indices|bordereaux|banques|avenants|veille)/.test(r.request().url()) ? '[]' : '{}' }));
  await page.route('**/api/certifications', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ certifications: m.fiches.filter((f) => f.type_doc), personnel: [], annuaire_illisible: null, rappel_jours: 30 }) }));
  await page.route('**/api/certifications-import**', async (r) => {
    const u = new URL(r.request().url()), post = r.request().method() === 'POST';
    const rep = await R.traiter({ method: r.request().method(), query: Object.fromEntries(u.searchParams), body: post ? JSON.parse(r.request().postData()) : null }, m.deps);
    if (rep.binaire) return r.fulfill({ status: 200, contentType: 'text/plain', body: 'page' });
    return r.fulfill({ status: rep.status, contentType: 'application/json', body: JSON.stringify(rep.body) });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.certificatsImporter === 'function' && !!window.MPEtudeUI && !!window.S);
  await page.waitForSelector('.ni[data-page="certifications"]', { state: 'attached' }); // l'entrée du menu est posée après le chargement
  await page.evaluate(() => document.querySelector('.ni[data-page="certifications"]').click()); // au téléphone, le menu est replié hors de l'écran
  await expect(page.locator('[data-ecran="certifications"]')).toBeVisible();
  await page.locator('[data-ci="ouvrir"]').click();
  await expect(page.locator('[data-vue="import-certificats"]')).toHaveAttribute('data-lot', '0');
}
const FICHIERS = [
  { name: 'habilitation-b2v.pdf', mimeType: 'application/pdf', buffer: Buffer.from('sure|1') },
  { name: 'liste.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('x') },
  { name: 'lot-scanner-01.pdf', mimeType: 'application/pdf', buffer: Buffer.from('lot|2') },
  { name: 'photo-certificat.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('sortie') }];
const deposer = async (page) => { await page.locator('#ci_fichiers').setInputFiles(FICHIERS); await expect(page.locator('[data-vue="import-certificats"]')).toHaveAttribute('data-lot', '1'); await expect(page.locator('[data-ci-progres]')).toHaveCount(0); };

test('dépôt en lot : bilan, cadres de confiance, salarié à choisir, doublon, personne sortie, fichier refusé', async ({ page }) => {
  const m = monde(); await monter(page, m); await deposer(page);
  const vue = page.locator('[data-vue="import-certificats"]');
  await expect(vue.locator('[data-b="fichiers"]')).toHaveText('4');
  await expect(vue.locator('[data-b="lus"]')).toHaveText('4');
  await expect(vue.locator('[data-b="prets"]')).toHaveText('1');
  await expect(vue.locator('[data-b="a_revoir"]')).toHaveText('3');
  await expect(vue.locator('[data-b="refuses"]')).toHaveText('1');
  await expect(vue.locator('[data-ci="confirmer-sures"]')).toHaveText('Confirmer toutes les lignes sûres (1)');
  await expect(vue.locator('[data-ci-refuse]')).toContainText('liste.docx');
  await expect(vue.locator('[data-ci-refuse]')).toContainText('type non accepté');
  const prete = vue.locator('[data-ligne="L1-1"]');
  await expect(prete).toHaveAttribute('data-etat', 'prete');
  await expect(prete.locator('[data-ci-champ="intitule"]')).toHaveClass(/sur/);
  await expect(prete.locator('[data-ci-champ="date_obtention"]')).toHaveValue('14/03/2025');
  await expect(prete.locator('[data-ci-rattachement]')).toHaveAttribute('data-ci-rattachement', 'propose');
  const deux = vue.locator('[data-ligne="L3-1"]');
  await expect(deux).toHaveAttribute('data-etat', 'a_revoir');
  await expect(deux).toContainText('fichier à 2 certificats : ligne 1 sur 2');
  await expect(deux.locator('[data-ci-salarie]')).toHaveValue('');
  await expect(deux.locator('[data-ci-salarie] option').first()).toHaveText('À choisir — 2 fiches possibles');
  await expect(deux.locator('[data-ci-champ="organisme"]')).toHaveClass(/douteux/);
  await expect(deux.locator('[data-ci-champ="date_validite"]')).toHaveClass(/non_lu/);
  await expect(deux.locator('[data-ci-champ="date_validite"]')).toHaveAttribute('placeholder', 'non lue');
  await expect(deux.locator('[data-ci-sans-fin]')).not.toBeChecked();
  await expect(deux.locator('[data-ci="confirmer"]')).toBeDisabled();
  await expect(deux.locator('[data-ci-reste]')).toContainText('choisir le salarié');
  const doublon = vue.locator('[data-ligne="L3-2"]');
  await expect(doublon.locator('[data-ci-doublon]')).toBeVisible();
  await expect(doublon.locator('.ci-actions button').first()).toHaveText('Écarter');
  await expect(doublon.locator('[data-ci="confirmer-quand-meme"]')).toBeVisible();
  const sortie = vue.locator('[data-ligne="L4-1"]');
  await expect(sortie.locator('[data-ci-sortie]')).toBeVisible();
  await expect(sortie.locator('[data-ci-champ="titulaire"]')).toHaveClass(/douteux/);
  await expect(sortie.locator('[data-ci-champ="date_obtention"]')).toHaveClass(/non_lu/);
  expect(m.fiches.filter((f) => f.source === 'lecture').length).toBe(0);
  const petits = await vue.evaluate((el) => Array.from(el.querySelectorAll('*')).filter((x) => x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map((x) => x.textContent.trim().slice(0, 30)));
  expect(petits).toEqual([]);
});

test('confirmer : les lignes sûres d\'un coup, une ligne corrigée une à une, doublon, écarter et reprendre', async ({ page }) => {
  const m = monde(); await monter(page, m); await deposer(page);
  const vue = page.locator('[data-vue="import-certificats"]');
  await vue.locator('[data-ci="confirmer-sures"]').click();
  await expect(vue.locator('[data-ligne="L1-1"]')).toHaveAttribute('data-etat', 'confirmee');
  expect(m.fiches.filter((f) => f.source === 'lecture').map((f) => f.intitule)).toEqual(['Habilitation électrique B2V']);
  await expect(vue.locator('[data-ci="confirmer-sures"]')).toBeDisabled();
  // Corriger : choisir le salarié, vérifier l'organisme, cocher « Sans date de fin ».
  const l = vue.locator('[data-ligne="L3-1"]');
  await l.locator('[data-ci="corriger"]').click();
  await l.locator('[data-ci-salarie]').selectOption('bbbbbbbbbbbbbbbb');
  await l.locator('[data-ci-sans-fin]').check();
  await expect(l.locator('[data-ci-champ="date_validite"]')).toBeDisabled();
  await l.locator('[data-ci="enregistrer"]').click();
  await expect(l).toHaveAttribute('data-etat', 'prete');
  await expect(l).toHaveAttribute('data-sure', '0');
  await expect(l.locator('[data-ci-champ="organisme"]')).toHaveClass(/main/);
  await expect(vue.locator('[data-ci="confirmer-sures"]')).toHaveText('Confirmer toutes les lignes sûres (0)');
  await l.locator('[data-ci="confirmer"]').click();
  await expect(l).toHaveAttribute('data-etat', 'confirmee');
  const f = m.fiches[m.fiches.length - 1];
  expect([f.personne_nom, f.personne_cle, f.sans_date_fin, f.date_validite, f.confirme_par]).toEqual(['Youssef Modele', 'bbbbbbbbbbbbbbbb', true, null, 'utilisateur.test']);
  // Doublon : écarter, reprendre, puis confirmer quand même.
  const d = vue.locator('[data-ligne="L3-2"]');
  await d.locator('[data-ci="ecarter"]').click();
  await expect(d).toHaveAttribute('data-etat', 'ecartee');
  await d.locator('[data-ci="reprendre"]').click();
  await expect(d).toHaveAttribute('data-etat', 'a_revoir');
  const avant = m.fiches.length;
  await d.locator('[data-ci="confirmer-quand-meme"]').click();
  await expect(d).toHaveAttribute('data-etat', 'confirmee');
  expect(m.fiches.length).toBe(avant + 1);
  expect(m.fiches[m.fiches.length - 1].origine.doublon_accepte).toBe(true);
});

test('annuaire illisible : dit, le nom se saisit à la main ; lecture indisponible : dite, rien de lu', async ({ page }) => {
  const m = monde({ annuaireKO: true }); await monter(page, m); await deposer(page);
  const vue = page.locator('[data-vue="import-certificats"]');
  await expect(vue.locator('[data-ci-etat="annuaire-illisible"]')).toContainText('personnel illisible (raison rendue par RH)');
  await expect(vue.locator('[data-ci="confirmer-sures"]')).toBeDisabled();
  const l = vue.locator('[data-ligne="L1-1"]');
  await expect(l.locator('[data-ci-rattachement]')).toHaveAttribute('data-ci-rattachement', 'annuaire_illisible');
  await l.locator('[data-ci="corriger"]').click();
  await l.locator('[data-ci-nom]').fill('Salma Exemple');
  await l.locator('[data-ci="enregistrer"]').click();
  await expect(l.locator('[data-ci="confirmer"]')).toBeEnabled();
  const page2 = await page.context().newPage();
  const m2 = monde({ sansLecture: true }); await monter(page2, m2);
  await expect(page2.locator('[data-ci-etat="lecture-indisponible"]')).toContainText('La saisie à la main reste possible');
  await page2.locator('#ci_fichiers').setInputFiles([FICHIERS[0]]);
  await expect(page2.locator('[data-ci-erreur]')).toContainText('Lecture indisponible');
  await expect(page2.locator('[data-ligne]')).toHaveCount(0);
  expect(m2.fiches.filter((f) => f.source === 'lecture').length).toBe(0);
});

test('le choix de fichiers ne se perd pas si l\'écran se réaffiche au même instant (champ détaché de la page)', async ({ page }) => {
  // Défaut vu en CI le 22/12/2026 : un réaffichage tardif remplaçait le champ pendant le choix, et le dépôt se perdait sans message.
  const m = monde(); await monter(page, m);
  await page.evaluate(() => {
    const champ = document.getElementById('ci_fichiers'), dt = new DataTransfer();
    dt.items.add(new File(['sure|1'], 'habilitation-b2v.pdf', { type: 'application/pdf' }));
    champ.remove();                       // l'écran vient de se réafficher : ce champ n'est plus dans la page
    champ.files = dt.files;
    champ.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('[data-vue="import-certificats"]')).toHaveAttribute('data-lot', '1');
  await expect(page.locator('[data-ligne="L1-1"]')).toHaveAttribute('data-etat', 'prete');
});

test('au téléphone : aucun débordement horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const m = monde(); await monter(page, m); await deposer(page);
  const d = await page.evaluate(() => ({ page: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, vue: document.querySelector('[data-vue="import-certificats"]').scrollWidth > document.querySelector('[data-vue="import-certificats"]').clientWidth + 1 }));
  expect(d).toEqual({ page: false, vue: false });
});
