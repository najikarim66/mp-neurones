/* =========================================================================
 * GATE — Pièces du DCE ouvertes depuis l'étude (DG 06/12/2026 : « quand je fais l'étude je ne trouve pas les fichiers du dossier
 * d'appel d'offres pour vérifier le CPS »).
 *
 * Exécute la route réelle (routes.js → etudeFichier, quoi=dce) avec une base factice et la lecture du stockage remplacée
 * (DEPS.lireFichierDce) : aucun réseau.
 *  - seule une pièce LISTÉE dans etude.dce.fichiers est servie (un chemin libre, « ../textes.json », est refusé sans lecture) ;
 *  - PDF, images et texte partent en « inline » (le navigateur les affiche, « #page=N » ouvre la page citée) ; tableurs, Word,
 *    plans partent en « attachment » ; type connu par extension, inconnu → octets bruts, nosniff ;
 *  - l'étude n'a pas besoin d'être prête (pièces consultables pendant l'analyse) ; les pièces GÉNÉRÉES, elles, l'exigent toujours ;
 *  - copie absente du stockage → 404 nommant le fichier ; étude sans DCE → 404 nommé.
 * Lancer : node test/etude-dce-fichiers.test.js (dépendances de l'API : cd api && npm ci)
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }

var R;
try { R = require('../api/etude/routes.js'); }
catch (e) { check('module présent (routes)', false, e.message); fin(); }

function clone(o) { return JSON.parse(JSON.stringify(o)); }
var FICHIERS = [
  { fichier: 'AO 40-2026/CPS lot électricité.pdf', classe: 'cps', lecture: 'texte', pages_total: 48 },
  { fichier: 'AO 40-2026/BR de PR.xlsx', classe: 'bordereau', lecture: 'tableur' },
  { fichier: 'AO 40-2026/Plans/Plan RDC.dwg', classe: 'plans', lecture: 'non_lu', motif_lecture: 'plan ou image : non étudié' },
  { fichier: 'AO 40-2026/Notice.inconnu', classe: 'autres', lecture: 'non_lu', motif_lecture: 'format .inconnu non lu' },
  { fichier: 'AO 40-2026/Photo.JPG', classe: 'plans', lecture: 'non_lu' }
];
function etude(statut, avecDce) {
  var e = { id: 'etude_v1', veilleId: 'veille_1', type_doc: 'etude', type: 'complete', version: 1, statut: statut, ref: '40/SKAD/2026', objet: 'Gare routière', resultat: { conformite: [], pieces: [] } };
  if (avecDce !== false) e.dce = { telecharge_le: '2026-12-01T10:00:00Z', fichiers: clone(FICHIERS), ecartes: [] };
  return e;
}
function fauxDb(docs) {
  var store = {}; docs.forEach(function (d) { store[d.id] = clone(d); });
  return { container: function () { return {
    item: function (id) { return { read: function () { return Promise.resolve({ resource: store[id] ? clone(store[id]) : null }); } }; },
    items: { upsert: function (d) { store[d.id] = clone(d); return Promise.resolve({ resource: d }); }, query: function () { return { fetchAll: function () { return Promise.resolve({ resources: [] }); } }; } }
  }; } };
}
function appeler(db, q) {
  var context = { res: null, log: { error: function () {}, info: function () {}, warn: function () {} } };
  return R('etudeFichier', context, { method: 'GET', body: {}, query: q || {}, headers: {} }, { getDb: function () { return db; }, getAuthenticatedUser: function () { return { userDetails: 'dg@neurones.ma' }; }, getRoleFromDb: function () { return Promise.resolve('dg'); } }).then(function () { return context.res; });
}
var lectures = [];
R._interne.DEPS.lireFichierDce = function (e, fichier) {
  lectures.push(fichier);
  if (/Photo/.test(fichier)) return Promise.reject(new Error('BlobNotFound'));
  return Promise.resolve(Buffer.from('OCTETS DE ' + fichier, 'utf8'));
};
function disposition(res) { return (res.headers || {})['Content-Disposition'] || ''; }

console.log('\n=== Pièce du DCE : PDF inline, tableur en téléchargement, formats inconnus ===');
var dbEnCours = fauxDb([etude('analyse_en_cours')]);
appeler(dbEnCours, { id: 'etude_v1', veilleId: 'veille_1', quoi: 'dce', fichier: 'AO 40-2026/CPS lot électricité.pdf' }).then(function (res) {
  check('CPS (PDF) : 200 pendant l\'analyse (étude non prête)', res.status === 200, JSON.stringify(res.body).slice(0, 200));
  check('CPS : type application/pdf', res.headers['Content-Type'] === 'application/pdf', res.headers['Content-Type']);
  check('CPS : inline (le navigateur affiche, #page=N ouvre la page citée)', /^inline;/.test(disposition(res)), disposition(res));
  check('CPS : nom du fichier sans le dossier, encodé UTF-8', disposition(res).indexOf("filename*=UTF-8''" + encodeURIComponent('CPS lot électricité.pdf')) > 0, disposition(res));
  check('CPS : octets servis tels quels (isRaw)', res.isRaw === true && Buffer.isBuffer(res.body) && res.body.toString('utf8') === 'OCTETS DE AO 40-2026/CPS lot électricité.pdf');
  check('CPS : nosniff et no-store', res.headers['X-Content-Type-Options'] === 'nosniff' && res.headers['Cache-Control'] === 'no-store');
  check('CPS : lecture du stockage sur le chemin listé', lectures[0] === 'AO 40-2026/CPS lot électricité.pdf', lectures.join(' | '));
  return appeler(dbEnCours, { id: 'etude_v1', veilleId: 'veille_1', quoi: 'dce', fichier: 'AO 40-2026/BR de PR.xlsx' });
}).then(function (res) {
  check('Bordereau xlsx : 200, type tableur', res.status === 200 && /spreadsheetml/.test(res.headers['Content-Type']), res.headers['Content-Type']);
  check('Bordereau xlsx : attachment (Excel, pas le navigateur)', /^attachment;/.test(disposition(res)), disposition(res));
  return appeler(dbEnCours, { id: 'etude_v1', veilleId: 'veille_1', quoi: 'dce', fichier: 'AO 40-2026/Plans/Plan RDC.dwg' });
}).then(function (res) {
  check('Plan dwg : 200, type acad, attachment', res.status === 200 && res.headers['Content-Type'] === 'application/acad' && /^attachment;/.test(disposition(res)), res.headers['Content-Type'] + ' ' + disposition(res));
  return appeler(dbEnCours, { id: 'etude_v1', veilleId: 'veille_1', quoi: 'dce', fichier: 'AO 40-2026/Notice.inconnu' });
}).then(function (res) {
  check('Extension inconnue : 200, octets bruts, attachment', res.status === 200 && res.headers['Content-Type'] === 'application/octet-stream' && /^attachment;/.test(disposition(res)), res.headers['Content-Type']);
  check('Table MIME_DCE : pdf, docx, xlsx, doc, xls, jpg, png, txt, dwg couverts', ['pdf', 'docx', 'xlsx', 'doc', 'xls', 'jpg', 'png', 'txt', 'dwg'].every(function (x) { return !!R._interne.MIME_DCE[x]; }));
  check('INLINE_DCE : pdf, images et texte seulement', R._interne.INLINE_DCE.indexOf('pdf') >= 0 && R._interne.INLINE_DCE.indexOf('xlsx') < 0 && R._interne.INLINE_DCE.indexOf('docx') < 0);

  console.log('\n=== Refus nommés : chemin libre, copie absente, étude sans DCE, pièce générée sur étude non prête ===');
  var avant = lectures.length;
  return appeler(dbEnCours, { id: 'etude_v1', veilleId: 'veille_1', quoi: 'dce', fichier: '../textes.json' }).then(function (res) {
    check('Chemin non listé (../textes.json) : 404 nommé', res.status === 404 && /absent du DCE/.test(res.body.error) && /textes\.json/.test(res.body.error), JSON.stringify(res.body));
    check('Chemin non listé : AUCUNE lecture du stockage', lectures.length === avant, String(lectures.length - avant));
    return appeler(dbEnCours, { id: 'etude_v1', veilleId: 'veille_1', quoi: 'dce' });
  });
}).then(function (res) {
  check('Sans nom de fichier : 404 nommé « (aucun nom) »', res.status === 404 && /aucun nom/.test(res.body.error), JSON.stringify(res.body));
  return appeler(dbEnCours, { id: 'etude_v1', veilleId: 'veille_1', quoi: 'dce', fichier: 'AO 40-2026/Photo.JPG' });
}).then(function (res) {
  check('Copie absente du stockage : 404 nommant le fichier et la cause', res.status === 404 && /Photo\.JPG/.test(res.body.error) && /BlobNotFound/.test(res.body.error), JSON.stringify(res.body));
  return appeler(fauxDb([etude('analyse_en_cours', false)]), { id: 'etude_v1', veilleId: 'veille_1', quoi: 'dce', fichier: 'AO 40-2026/CPS lot électricité.pdf' });
}).then(function (res) {
  check('Étude sans DCE déplié : 404 nommé', res.status === 404 && /DCE pas encore déplié/.test(res.body.error), JSON.stringify(res.body));
  return appeler(fauxDb([]), { id: 'etude_x', veilleId: 'veille_1', quoi: 'dce', fichier: 'x.pdf' });
}).then(function (res) {
  check('Étude introuvable : 404', res.status === 404, JSON.stringify(res.body));
  return appeler(dbEnCours, { id: 'etude_v1', veilleId: 'veille_1', quoi: 'bordereau' });
}).then(function (res) {
  check('Pièce GÉNÉRÉE (bordereau) sur étude non prête : toujours refusée (404 « pas encore prête »)', res.status === 404 && /pas encore prête/.test(res.body.error), JSON.stringify(res.body));
  var mauvais = fauxDb([etude('prete')]);
  return appeler(mauvais, { id: 'etude_v1', veilleId: 'veille_1', quoi: 'dce', fichier: 'AO 40-2026/CPS lot électricité.pdf' });
}).then(function (res) {
  check('Étude prête : la pièce du DCE se sert aussi (200)', res.status === 200, JSON.stringify(res.body).slice(0, 120));

  console.log('\n=== Front : boutons d\'ouverture dans l\'onglet DCE et sur chaque source citée (texte du module) ===');
  var fs = require('fs'), ui = fs.readFileSync(require('path').join(__dirname, '..', 'public', 'etude-ui.js'), 'utf8');
  check('etude-ui.js : bouton data-dce-fichier dans l\'onglet « Fichiers du DCE » (colonne Pièce)', /<th>Pièce<\/th>/.test(ui) && /boutonDce\(f\.fichier\)/.test(ui));
  check('etude-ui.js : bouton « Ouvrir à la page N » sur la source citée (page du PDF, pas la ligne du tableur)', /boutonDce\(s\.fichier, s\.feuille \? null : s\.page\)/.test(ui));
  check('etude-ui.js : ouverture par quoi=dce&fichier= ; PDF en nouvel onglet avec #page=', /quoi=dce&fichier=/.test(ui) && /window\.open\(url \+ \(page \? '#page=' \+ page : ''\)/.test(ui));
  check('etude-ui.js : fenêtre bloquée → message, jamais silencieux', /a bloqué l\\'ouverture/.test(ui));
  check('etude-ui.js : le clic est capté ([data-dce-fichier] dans la liste du closest)', /\[data-dce-fichier\],tr\[data-veille\]/.test(ui) && /hasAttribute\('data-dce-fichier'\)/.test(ui));
  fin();
}).catch(function (e) { check('aucune exception non prévue', false, e && e.stack || String(e)); fin(); });
