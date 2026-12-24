/* =========================================================================
 * GATE « ÉCRAN RENDU » — Page « Derniers enregistrements » et champ de conservation (boîte MP message 031, 23/12/2026).
 * Réservée au directeur, LECTURE SEULE. Sur l'écran MONTÉ (Chromium), données fictives ; la réponse du serveur est fabriquée par la VRAIE
 * règle (api/lib/trace-libelles.js) à partir de lignes de trace fictives.
 *  - le menu ne montre l'entrée qu'au directeur ; tout autre profil est refusé par le serveur et l'écran le dit ;
 *  - refus et erreurs d'abord ; geste et écran en clair ; aucun nom de route, aucun identifiant, aucune valeur ;
 *  - filtres jour, personne, résultat : chacun relit le serveur ;
 *  - la page n'envoie AUCUNE écriture et ne porte aucun bouton ;
 *  - Paramètres : le champ de conservation dit ses bornes, refuse hors bornes sans rien envoyer, enregistre dans les bornes ;
 *  - téléphone : rien ne déborde.
 * Visée PAR MARQUEUR ([data-enr…]), jamais par position.
 * ========================================================================= */
const { test, expect } = require('@playwright/test');
const P = require('../api/lib/trace-libelles.js');

const T = (h, par, route, geste, genre, resultat, motif) => ({ type_doc: 'trace_enregistrement', le: new Date(2026, 11, 23, +h.slice(0, 2), +h.slice(3, 5), +h.slice(6, 8)).toISOString(), par, route, geste, fiche: { genre, id: 'identifiant-technique-secret' }, resultat, motif: motif || null });
const A = 'directeur@exemple.test', B = 'gestionnaire.marches@exemple.test';
const LIGNES = [
  T('09:27:14', B, 'contratLecture', 'confirmer', null, 'reussi'), T('09:31:02', A, 'data', 'enregistrer', 'mp_marches', 'reussi'),
  T('09:41:09', A, 'data', 'enregistrer', 'mp_marches', 'erreur', 'base indisponible'),
  T('09:56:48', A, 'contratLecture', 'abandonner', null, 'refuse', 'Cette lecture est déjà confirmée : elle ne se ferme pas'),
  T('10:04:30', B, 'ordreService', 'lire', null, 'refuse', 'la référence lue désigne un autre marché'), T('10:12:05', B, 'cautionAnnulation', 'annuler', null, 'reussi')
];
async function monter(page, o = {}) {
  const etat = { dg: o.dg !== false, lectures: [], ecritures: [], conservation: 90, invites: 0 };
  page.on('dialog', (d) => { etat.invites++; d.dismiss(); });
  await page.route('**/cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/api/**', (r) => {
    const q = r.request(), u = new URL(q.url());
    if (q.method() !== 'GET') { etat.ecritures.push({ chemin: u.pathname, corps: JSON.parse(q.postData() || '{}') }); if (u.pathname === '/api/parametres-mp') { etat.conservation = JSON.parse(q.postData()).trace_conservation_jours; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, trace_conservation_jours: etat.conservation }) }); } return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); }
    if (u.pathname === '/api/role') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ email: etat.dg ? A : B, role: etat.dg ? 'dg' : 'comptable', isDg: etat.dg }) });
    if (u.pathname === '/api/traces-enregistrements') {
      etat.lectures.push(Object.fromEntries(u.searchParams));
      if (etat.retard && u.searchParams.get('jour') === etat.retard.jour) { const jr = etat.retard; etat.retard = null; return new Promise((ok) => setTimeout(ok, jr.ms)).then(() => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Object.assign({ jour: jr.jour, conservation_jours: 90 }, P.page([], {}))) })); }
      if (etat.panne) return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'base indisponible' }) });
      if (!etat.dg) return r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Reserve au DG' }) });
      const jour = u.searchParams.get('jour'), du = jour === '2026-12-23' ? LIGNES : [];
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Object.assign({ jour, conservation_jours: etat.conservation }, P.page(du, { par: u.searchParams.get('par'), resultat: u.searchParams.get('resultat') }))) });
    }
    if (u.pathname.startsWith('/api/data/')) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof window.pgEnregistrements === 'function' && typeof window.chargerRole === 'function' && !!window.S);
  await page.evaluate(async () => { S.marches = []; S.contrats = []; S.cautions = []; S.aos = []; S.avenants = []; S.paiements = []; S.banques = []; await chargerRole(); });
  return etat;
}
async function ouvrir(page) { await page.locator('#ni-enregistrements').click(); await page.waitForSelector('[data-vue="enregistrements"]'); await page.locator('#enr-jour').fill('2026-12-23'); await page.locator('#enr-jour').dispatchEvent('change'); await page.waitForSelector('[data-enr-bilan]'); }

test('directeur : refus et erreurs d\'abord, gestes et écrans en clair, rien de technique, lecture seule', async ({ page }) => {
  const etat = await monter(page);
  await expect(page.locator('#ni-enregistrements')).toBeVisible();
  await ouvrir(page);
  const vue = page.locator('[data-vue="enregistrements"]');
  await expect(vue.locator('[data-enr-a-regarder]')).toHaveAttribute('data-enr-a-regarder', '3');
  await expect(vue.locator('[data-enr-a-regarder]')).toContainText('à regarder : 2 refusés · 1 en erreur');
  // Le premier bloc est celui des refus et des erreurs ; il précède les réussites.
  const blocs = await vue.locator('[data-enr-bloc]').evaluateAll((L) => L.map((x) => x.getAttribute('data-enr-bloc')));
  expect(blocs).toEqual(['a-regarder', 'reussis']);
  const premier = vue.locator('[data-enr-bloc="a-regarder"] [data-enr-ligne]').first();
  await expect(premier.locator('[data-enr-etat]')).toHaveText(/Refusé/);
  await expect(premier.locator('[data-enr-geste]')).toHaveText('Déposer et lire un ordre de service');
  await expect(premier.locator('[data-enr-ecran]')).toHaveText('Écran : Marchés');
  await expect(premier.locator('[data-enr-qui]')).toHaveText(B);
  await expect(premier.locator('[data-enr-motif]')).toContainText('la référence lue désigne un autre marché');
  await expect(premier.locator('[data-enr-heure]')).toHaveText('10:04:30');
  await expect(vue.locator('[data-enr-bloc="a-regarder"] [data-enr-ligne]')).toHaveCount(3);
  await expect(vue.locator('[data-enr-bloc="reussis"] [data-enr-ligne]')).toHaveCount(3);
  await expect(vue.locator('[data-enr-bloc="reussis"] [data-enr-motif]')).toHaveCount(0);
  await expect(vue.locator('[data-enr-compte]')).toContainText('6 lignes pour ces filtres, sur 6 ce jour-là · toutes montrées');
  await expect(vue.locator('[data-enr-sous]')).toContainText('Lecture seule');
  // Rien de technique à l'écran, aucun bouton, aucune écriture envoyée.
  const texte = await vue.innerText();
  expect(/contratLecture|cautionAnnulation|ordreService|mp_marches|identifiant-technique-secret|HTTP|undefined|null/.test(texte)).toBe(false);
  await expect(vue.locator('button, [onclick], form')).toHaveCount(0);
  expect([etat.ecritures.length, etat.invites]).toEqual([0, 0]);
});

test('filtres : résultat, personne, jour — chacun relit le serveur ; jour sans rien et filtres sans ligne ont leur phrase', async ({ page }) => {
  const etat = await monter(page); await ouvrir(page);
  const vue = page.locator('[data-vue="enregistrements"]');
  await page.locator('#enr-res').selectOption('refuse');
  await expect(vue.locator('[data-enr-ligne]')).toHaveCount(2);
  await expect(vue.locator('[data-enr-compte]')).toContainText('2 lignes pour ces filtres, sur 6 ce jour-là');
  await expect(vue.locator('[data-enr-a-regarder]')).toHaveAttribute('data-enr-a-regarder', '3');   // le bilan reste celui du jour
  await page.locator('#enr-par').selectOption(A);
  await expect(vue.locator('[data-enr-ligne]')).toHaveCount(1);
  await expect(vue.locator('[data-enr-geste]')).toHaveText('Fermer une lecture du contrat sans rien poser');
  await page.locator('#enr-res').selectOption('reussi'); await page.locator('#enr-par').selectOption(B);
  await expect(vue.locator('[data-enr-ligne]')).toHaveCount(2);
  await page.locator('#enr-res').selectOption('erreur');
  await expect(vue.locator('[data-enr-vide="filtres"]')).toContainText('Aucune ligne ne correspond à ces filtres, sur 6 enregistrements');
  await page.locator('#enr-jour').fill('2026-12-20'); await page.locator('#enr-jour').dispatchEvent('change');
  await expect(vue.locator('[data-enr-vide="jour"]')).toContainText('Aucun enregistrement le 20/12/2026');
  const derniere = etat.lectures[etat.lectures.length - 1];
  expect([derniere.vue, derniere.jour, derniere.par || '', etat.ecritures.length]).toEqual(['page', '2026-12-20', '', 0]);   // changer de jour remet la personne à « Toutes »
});

test('autre profil que le directeur : pas d\'entrée au menu ; la page, atteinte quand même, dit qu\'elle est réservée et ne montre rien', async ({ page }) => {
  const etat = await monter(page, { dg: false });
  await expect(page.locator('#ni-enregistrements')).toBeHidden();
  await page.evaluate(() => nav('enregistrements'));
  await expect(page.locator('[data-enr-refus]')).toHaveText('Cette page est réservée au directeur.');
  await expect(page.locator('[data-enr-ligne]')).toHaveCount(0);
  await page.evaluate(() => nav('parametres'));
  await expect(page.locator('[data-param-trace-reserve]')).toHaveText('Réglage réservé au directeur.');
  await expect(page.locator('#param-trace-val')).toHaveCount(0);
  expect(etat.ecritures.length).toBe(0);
});

test('Paramètres : la conservation dit ses bornes, refuse hors bornes sans rien envoyer, enregistre dans les bornes', async ({ page }) => {
  const etat = await monter(page);
  await page.evaluate(() => nav('parametres'));
  const carte = page.locator('[data-carte="param-trace"]');
  await expect(carte.locator('[data-param-trace-actuel]')).toContainText('90 jours');
  await expect(carte.locator('[data-param-trace-bornes]')).toContainText('Entier de 1 à 3650 jours (90 par défaut)');
  for (const v of ['0', '3651', '12.5', '']) {
    await carte.locator('#param-trace-val').fill(v);
    await carte.locator('[data-action="enregistrer-conservation"]').click();
    await expect(page.locator('#accuse [data-acc="echec"]')).toContainText('entier de 1 à 3650 jours');
  }
  expect(etat.ecritures.length).toBe(0);
  await carte.locator('#param-trace-val').fill('180');
  await carte.locator('[data-action="enregistrer-conservation"]').click();
  await expect(page.locator('#accuse [data-acc="reussi"] [data-acc-titre]')).toHaveText(/^Enregistré à \d\dh\d\d$/);
  await expect(carte.locator('[data-param-trace-actuel]')).toContainText('180 jours');
  expect(etat.ecritures).toEqual([{ chemin: '/api/parametres-mp', corps: { trace_conservation_jours: 180 } }]);
  expect(etat.invites).toBe(0);
});

test('un jour choisi pendant le PREMIER chargement est pris en compte (les filtres répondent dès l\'ouverture)', async ({ page }) => {
  const etat = await monter(page);
  const d = new Date(), aujourdhui = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  etat.retard = { jour: aujourdhui, ms: 800 };                             // la première réponse (aujourd'hui) mettra 800 ms
  await page.evaluate(() => nav('enregistrements'));
  await page.waitForSelector('#enr-jour');
  await page.locator('#enr-jour').fill('2026-12-23'); await page.locator('#enr-jour').dispatchEvent('change');
  await expect(page.locator('[data-enr-a-regarder]')).toHaveAttribute('data-enr-a-regarder', '3');
  await page.waitForTimeout(1200);
  await expect(page.locator('[data-enr-ligne]')).toHaveCount(6);
  await expect(page.locator('#enr-jour')).toHaveValue('2026-12-23');
});

test('une réponse en retard n\'écrase pas le filtre choisi ensuite : seule la dernière demande s\'affiche', async ({ page }) => {
  const etat = await monter(page);
  await page.evaluate(() => nav('enregistrements'));
  await page.waitForSelector('[data-vue="enregistrements"]');
  etat.retard = { jour: '2026-12-20', ms: 900 };                         // la réponse du 20/12 mettra 900 ms
  await page.locator('#enr-jour').fill('2026-12-20'); await page.locator('#enr-jour').dispatchEvent('change');
  await page.locator('#enr-jour').fill('2026-12-23'); await page.locator('#enr-jour').dispatchEvent('change');
  await expect(page.locator('[data-enr-a-regarder]')).toHaveAttribute('data-enr-a-regarder', '3');
  await page.waitForTimeout(1300);                                        // la réponse en retard est arrivée entre-temps
  await expect(page.locator('[data-enr-a-regarder]')).toHaveAttribute('data-enr-a-regarder', '3');
  await expect(page.locator('[data-enr-ligne]')).toHaveCount(6);
  await expect(page.locator('#enr-jour')).toHaveValue('2026-12-23');
});

test('panne de lecture : dite comme une panne, jamais comme « réservé au directeur », sur la page et dans Paramètres', async ({ page }) => {
  const etat = await monter(page);
  etat.panne = true;
  await page.evaluate(() => nav('enregistrements'));
  await expect(page.locator('[data-enr-erreur]')).toContainText('La trace ne se lit pas pour le moment : erreur 500 du serveur');
  await expect(page.locator('[data-enr-refus]')).toHaveCount(0);
  await page.evaluate(() => nav('parametres'));
  await expect(page.locator('[data-param-trace-panne]')).toContainText('ne se lit pas pour le moment');
  await expect(page.locator('[data-param-trace-reserve]')).toHaveCount(0);
  expect(etat.ecritures.length).toBe(0);
});

test('au téléphone : le registre ne déborde pas, les filtres restent atteignables, le texte reste lisible', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await monter(page);
  await page.evaluate(() => nav('enregistrements'));
  await page.waitForSelector('[data-vue="enregistrements"]');
  await page.locator('#enr-jour').fill('2026-12-23'); await page.locator('#enr-jour').dispatchEvent('change');
  await page.waitForSelector('[data-enr-ligne]');
  const m = await page.evaluate(() => { const v = document.querySelector('[data-vue="enregistrements"]'), l = window.innerWidth; const dedans = (s) => Array.from(v.querySelectorAll(s)).every((e) => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.right <= l + 1; }); return [dedans('[data-enr-ligne]'), dedans('[data-enr-filtre]'), dedans('[data-enr-motif]'), Array.from(v.querySelectorAll('[data-enr-geste],[data-enr-qui],[data-enr-motif],[data-enr-ecran]')).every((e) => parseFloat(getComputedStyle(e).fontSize) >= 12), document.documentElement.scrollWidth <= l + 1]; });
  expect(m).toEqual([true, true, true, true, true]);
});
