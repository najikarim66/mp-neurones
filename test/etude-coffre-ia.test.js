/* =========================================================================
 * GATE — Documents de la société (demande d'Imane 03/12/2026) : Modifier / Annuler et lecture IA des dates,
 * sur le CHEMIN RÉEL de l'API (api/etude/routes.js) avec une base factice et un transport intercepté (aucun réseau).
 *
 *  - la requête envoyée à l'API Claude ne contient que le fichier et le type déclaré (bloc document ou image, base64) ;
 *  - l'estimation d'un PDF se fait PAR PAGE ; au-dessus du plafond, rien n'est envoyé (« refusee ») ;
 *  - la lecture ne modifie JAMAIS la version (DG 20/12/2026) : dates et émetteur lus sont des PROPOSITIONS à confirmer (confirmer_ia), un écart sur une date saisie est signalé ;
 *  - Word → « non_lisible », paramètre coupé → « desactivee », erreur ou refus du modèle → « echec » avec motif ;
 *  - route coffre-modifier : modification journalisée, annulation avec motif obligatoire, version annulée, rétablissement ;
 *  - tout reste dans le document (historique) : rien n'est effacé.
 * Nécessite les dépendances de l'API (cd api && npm ci). Lancer : node test/etude-coffre-ia.test.js
 * ========================================================================= */
'use strict';
var fs = require('fs'), path = require('path');
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }

var M, R, CIA;
try { M = require('../public/etude-calc.js'); R = require('../api/etude/routes.js'); CIA = require('../api/etude/coffre-ia.js'); }
catch (e) { check('modules présents (api/etude/routes.js, coffre-ia.js)', false, e.message); fin(); }

function clone(o) { return JSON.parse(JSON.stringify(o)); }
function fauxDb(docs) {
  var store = {}; docs.forEach(function (d) { store[d.id] = clone(d); });
  return {
    store: store,
    container: function () {
      return {
        item: function (id) { return { read: function () { return Promise.resolve({ resource: store[id] ? clone(store[id]) : null }); } }; },
        items: {
          upsert: function (d) { store[d.id] = clone(d); return Promise.resolve({ resource: d }); },
          query: function () { return { fetchAll: function () { return Promise.resolve({ resources: Object.keys(store).map(function (k) { return store[k]; }) }); } }; }
        }
      };
    }
  };
}
function appeler(fn, method, body, db) {
  var context = { res: null, log: { error: function () {}, info: function () {}, warn: function () {} } };
  return R(fn, context, { method: method, body: body, query: {}, headers: {} }, { getDb: function () { return db; }, getAuthenticatedUser: function () { return { userDetails: 'utilisatrice@test' }; }, getRoleFromDb: function () { return Promise.resolve('user'); } })
    .then(function () { return context.res; });
}
var PARAMS = Object.assign({}, R._interne.PARAMS_DEFAUT);
var DOC = { id: 'c1', type: 'cnss', libelle: 'Attestation CNSS', versions: [{ v: 1, ext: 'pdf', blob: 'c1/v1.pdf', nom_fichier: 'cnss.pdf', taille: 96000, date_emission: null, date_validite: null, depose_le: '2026-12-01T10:00:00Z' }] };
var REPONSE = ['TYPE: Attestation de régularité fiscale', 'EMETTEUR: Direction Générale des Impôts', 'SOCIETE: NEURONES TECHNOLOGIES', 'DATE_EMISSION: 2026-11-15',
  'DATE_VALIDITE: 15/05/2027', 'VALIDITE_SOURCE: calculee', 'CONFIANCE: moyenne', 'RESUME: Attestation valable six mois à compter de son émission.'].join('\n');

console.log('\n=== Requête envoyée à l\'API : le fichier et le type déclaré, rien d\'autre ===');
var rq = CIA.requete(Buffer.from('x'), 'application/pdf', { libelle: 'Attestation CNSS', typeLibelle: 'Attestation CNSS' }, 'claude-opus-5-5');
var blocs = rq.messages[0].content;
check('un bloc document base64 (PDF) puis la consigne', blocs.length === 2 && blocs[0].type === 'document' && blocs[0].source.type === 'base64' && blocs[0].source.data === 'eA==' && blocs[0].source.media_type === 'application/pdf' && blocs[1].type === 'text', JSON.stringify(blocs[0]));
check('contexte du document : type déclaré nommé', /Attestation CNSS/.test(blocs[0].context) && /Attestation CNSS/.test(blocs[1].text));
check('consigne : une ligne par donnée (TYPE, DATE_VALIDITE, CONFIANCE…), pas de JSON', /DATE_VALIDITE:/.test(blocs[1].text) && /CONFIANCE:/.test(blocs[1].text) && !/json/i.test(blocs[1].text.replace(/sans JSON/i, '')));
check('modèle = paramètre, sortie bornée, effort bas, aucun paramètre « thinking » posé', rq.model === 'claude-opus-5-5' && rq.max_tokens === CIA.SORTIE_MAX && rq.output_config.effort === 'low' && !('thinking' in rq) && !('tools' in rq));
check('une image part en bloc image', CIA.requete(Buffer.from('x'), 'image/jpeg', {}, 'claude-opus-5-5').messages[0].content[0].type === 'image');
var refusDocx = null; try { CIA.requete(Buffer.from('x'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', {}, 'claude-opus-5-5'); } catch (e) { refusDocx = e.message; }
check('Word : refusé avant tout envoi', /non lisible/.test(refusDocx || ''), refusDocx);

console.log('\n=== Estimation PAR PAGE et plafond ===');
var e1 = CIA.estimation(96000, 'pdf', 'claude-opus-5-5'), e15 = CIA.estimation(15 * 1024 * 1024, 'pdf', 'claude-opus-5-5');
check('PDF de 96 Ko (1 page) : quelques centimes', e1 > 0 && e1 < 0.05, e1);
check('PDF de 15 Mo (150 pages estimées) : sous le plafond d\'une étude (3 USD), mais bien plus qu\'une page', e15 > 1 && e15 < 3, e15);
check('image : une page', CIA.estimation(5 * 1024 * 1024, 'jpg', 'claude-opus-5-5') === e1);

console.log('\n=== Chemin réel : analyserVersionCoffre avec transport intercepté ===');
var appels = { telecharge: [], lus: [] };
var lectureStub = function (octets, mime, ctx, modele) { appels.lus.push({ mime: mime, ctx: ctx, modele: modele, octets: octets.toString() }); return Promise.resolve({ texte: REPONSE, lecture: M.lireReponseCoffre(REPONSE), usage: { input_tokens: 5000, output_tokens: 120 }, modele: modele }); };
R._interne.DEPS.telecharger = function (blob) { appels.telecharge.push(blob); return Promise.resolve(Buffer.from('PDF-FICTIF')); };
R._interne.DEPS.lire = lectureStub;

var db1 = fauxDb([DOC]), doc1 = clone(DOC);
R._interne.analyserVersionCoffre(db1, doc1, 1, PARAMS, 'utilisatrice@test').then(function (a) {
  var v = doc1.versions[0];
  check('le blob de la version a été téléchargé puis lu avec le type déclaré', appels.telecharge[0] === 'c1/v1.pdf' && appels.lus[0].mime === 'application/pdf' && appels.lus[0].ctx.typeLibelle === 'Attestation CNSS' && appels.lus[0].octets === 'PDF-FICTIF');
  check('analyse « lue » : type, émetteur, dates, confiance moyenne, source calculée', a.etat === 'lue' && a.type_detecte === 'Attestation de régularité fiscale' && a.emetteur === 'Direction Générale des Impôts' && a.date_validite === '2027-05-15' && a.date_emission === '2026-11-15' && a.confiance === 'moyenne' && a.validite_source === 'calculee', JSON.stringify(a));
  check('dates VIDES non remplies : la version reste vide, trois propositions (émission, validité, émetteur) à confirmer', v.date_validite == null && v.date_emission == null && v.emetteur == null && a.appliquees.length === 0 && M.propositionsIa(v).map(function (x) { return x.champ; }).join() === 'date_emission,date_validite,emetteur', JSON.stringify(M.propositionsIa(v)));
  check('la pièce reste « validité à renseigner » tant que rien n\'est confirmé, avec la proposition nommée', /Validité à renseigner \(l'IA propose 15\/05\/2027/.test(M.etatPieceCoffre(doc1, null, '2026-12-03').libelle));
  check('coût réel calculé sur l\'usage (5 000 entrée, 120 sortie, opus 5.5) = 0,0224 USD', a.cout_usd === 0.0224, a.cout_usd);
  check('historique : une entrée « lecture_ia » sans changement, trois propositions', doc1.historique.length === 1 && doc1.historique[0].action === 'lecture_ia' && doc1.historique[0].changements.length === 0 && doc1.historique[0].propositions.length === 3);
  var cf = M.confirmerLectureCoffre(doc1, 1, ['date_validite', 'emetteur'], 'utilisatrice@test', '2026-12-03T10:00:00Z');
  check('confirmer_ia (validité, émetteur) : copiés sur la version, source « ia_confirmee », journalisés ; l\'émission reste proposée', cf.ok && v.date_validite === '2027-05-15' && v.date_validite_source === 'ia_confirmee' && v.emetteur === 'Direction Générale des Impôts' && v.date_emission == null && M.propositionsIa(v).length === 1 && doc1.historique[1].action === 'confirmation_ia', JSON.stringify(cf));
  check('après confirmation : valide jusqu\'au 15/05/2027', M.etatPieceCoffre(doc1, null, '2026-12-03').etat === 'valide');
  check('document réécrit dans la base', db1.store.c1.versions[0].analyse && db1.store.c1.versions[0].analyse.etat === 'lue');

  // Date SAISIE différente : écart signalé, saisie conservée.
  var doc2 = clone(DOC); doc2.versions[0].date_validite = '2027-04-30'; doc2.versions[0].date_validite_source = 'saisie';
  return R._interne.analyserVersionCoffre(fauxDb([doc2]), doc2, 1, PARAMS, 'utilisatrice@test').then(function (a2) {
    var v2 = doc2.versions[0];
    check('date saisie conservée (30/04/2027), écart signalé vers la date lue (15/05/2027)', v2.date_validite === '2027-04-30' && v2.date_validite_source === 'saisie' && a2.ecarts.length === 1 && a2.ecarts[0].lue === '2027-05-15', JSON.stringify(a2.ecarts));
    check('écarts VIVANTS à l\'affichage : 1, puis 0 après « garder la saisie »', M.ecartsLectureCoffre(v2).length === 1 && M.garderSaisieCoffre(doc2, 1, 'u', '2026-12-03T10:00:00Z').ok && M.ecartsLectureCoffre(v2).length === 0);
    check('date d\'émission vide : proposée, pas remplie, malgré l\'écart sur la validité', v2.date_emission == null && a2.propositions.indexOf('date_emission') >= 0 && a2.appliquees.length === 0);
  });
}).then(function () {
  // Word : non lisible, rien n'est envoyé.
  var d = clone(DOC); d.versions[0].ext = 'docx'; appels.lus = [];
  return R._interne.analyserVersionCoffre(fauxDb([d]), d, 1, PARAMS, 'u').then(function (a) { check('Word : « non_lisible », motif en clair, aucun envoi', a.etat === 'non_lisible' && /PDF, JPEG et PNG/.test(a.motif) && appels.lus.length === 0, JSON.stringify(a)); });
}).then(function () {
  var d = clone(DOC); appels.lus = [];
  return R._interne.analyserVersionCoffre(fauxDb([d]), d, 1, Object.assign({}, PARAMS, { coffre_analyse_ia: false }), 'u').then(function (a) { check('paramètre coupé : « desactivee », aucun envoi', a.etat === 'desactivee' && appels.lus.length === 0, JSON.stringify(a)); });
}).then(function () {
  var d = clone(DOC); d.versions[0].taille = 15 * 1024 * 1024; appels.lus = [];
  return R._interne.analyserVersionCoffre(fauxDb([d]), d, 1, Object.assign({}, PARAMS, { plafond_etude_usd: 1 }), 'u').then(function (a) { check('au-dessus du plafond : « refusee », motif nomme le plafond, aucun envoi', a.etat === 'refusee' && /plafond/.test(a.motif) && appels.lus.length === 0 && a.estimation_usd > 1, JSON.stringify(a)); });
}).then(function () {
  var d = clone(DOC); R._interne.DEPS.lire = function () { return Promise.reject(new Error('délai dépassé')); };
  return R._interne.analyserVersionCoffre(fauxDb([d]), d, 1, PARAMS, 'u').then(function (a) { check('erreur de transport : « echec » avec le motif, dates intactes', a.etat === 'echec' && /délai dépassé/.test(a.motif) && d.versions[0].date_validite === null, JSON.stringify(a)); });
}).then(function () {
  var d = clone(DOC); R._interne.DEPS.lire = function () { return Promise.resolve({ refus: true, motif: 'lecture refusée par le modèle', usage: { input_tokens: 10, output_tokens: 0 }, modele: 'claude-opus-5-5' }); };
  return R._interne.analyserVersionCoffre(fauxDb([d]), d, 1, PARAMS, 'u').then(function (a) { check('refus du modèle : « echec » nommé, coût relevé', a.etat === 'echec' && /refusée/.test(a.motif) && a.cout_usd != null, JSON.stringify(a)); });
}).then(function () {
  console.log('\n=== Routes : coffre-analyser, coffre-modifier ===');
  R._interne.DEPS.lire = lectureStub;
  var db = fauxDb([DOC]);
  return appeler('coffreAnalyser', 'POST', { id: 'c1', v: 1 }, db).then(function (res) {
    check('POST coffre-analyser : 200, analyse lue, document rendu sans champs techniques, date NON acquise', res.status === 200 && res.body.analyse.etat === 'lue' && res.body.document.versions[0].date_validite == null && res.body.analyse.date_validite === '2027-05-15', JSON.stringify(res.body).slice(0, 200));
    return appeler('coffreModifier', 'POST', { id: 'c1', action: 'confirmer_ia', v: 1, champs: ['date_validite'] }, db);
  }).then(function (res) {
    check('POST coffre-modifier confirmer_ia : 200, date confirmée sur la version (source ia_confirmee)', res.status === 200 && db.store.c1.versions[0].date_validite === '2027-05-15' && db.store.c1.versions[0].date_validite_source === 'ia_confirmee', JSON.stringify(res.body).slice(0, 200));
    return appeler('coffreAnalyser', 'POST', { id: 'inconnu' }, db);
  }).then(function (res) {
    check('document introuvable : 404', res.status === 404);
    return appeler('coffreModifier', 'GET', {}, db);
  }).then(function (res) {
    check('coffre-modifier en GET : 405', res.status === 405);
    return appeler('coffreModifier', 'POST', { id: 'c1', action: 'modifier', libelle: 'Attestation CNSS 2026', type: 'cnss', marche_ref: null, v: 1, date_validite: '2027-06-01' }, db);
  }).then(function (res) {
    var d = db.store.c1;
    check('modifier : 200, libellé et date changés, source « saisie », 2 changements', res.status === 200 && d.libelle === 'Attestation CNSS 2026' && d.versions[0].date_validite === '2027-06-01' && d.versions[0].date_validite_source === 'saisie' && res.body.changements.length === 2, JSON.stringify(res.body.changements));
    check('historique : lecture IA, confirmation, puis modification, avec avant / après', d.historique.length === 3 && d.historique[2].action === 'modification' && d.historique[2].changements[1].avant === '2027-05-15' && d.historique[2].changements[1].apres === '2027-06-01', JSON.stringify(d.historique[1]));
    return appeler('coffreModifier', 'POST', { id: 'c1', action: 'modifier', type: 'inexistant' }, db);
  }).then(function (res) {
    check('type inconnu : 400', res.status === 400 && /Type/.test(res.body.error));
    return appeler('coffreModifier', 'POST', { id: 'c1', action: 'annuler' }, db);
  }).then(function (res) {
    check('annuler sans motif : 400, document intact', res.status === 400 && /Motif/.test(res.body.error) && !db.store.c1.archive);
    return appeler('coffreModifier', 'POST', { id: 'c1', action: 'annuler', motif: 'mauvais fichier déposé' }, db);
  }).then(function (res) {
    var d = db.store.c1;
    check('annuler avec motif : archive, annulation { le, par, motif }, versions et blobs conservés', res.status === 200 && d.archive === true && d.annulation.motif === 'mauvais fichier déposé' && d.annulation.par === 'utilisatrice@test' && d.versions.length === 1);
    return appeler('coffreModifier', 'POST', { id: 'c1', action: 'retablir' }, db);
  }).then(function (res) {
    check('rétablir : archive levée, journalisé', res.status === 200 && db.store.c1.archive === false && db.store.c1.historique.some(function (h) { return h.action === 'retablissement'; }));
    db.store.c1.versions.push({ v: 2, ext: 'pdf', blob: 'c1/v2.pdf', nom_fichier: 'cnss-v2.pdf', taille: 1000, date_validite: '2027-01-01', depose_le: '2026-12-02T10:00:00Z' });
    return appeler('coffreModifier', 'POST', { id: 'c1', action: 'annuler_version', v: 2, motif: 'doublon' }, db);
  }).then(function (res) {
    var d = db.store.c1;
    check('annuler la version 2 : elle reste dans l\'historique (annulee), la v1 redevient courante', res.status === 200 && d.versions.length === 2 && d.versions[1].annulee.motif === 'doublon' && M.versionCourante(d).v === 1);
    return appeler('coffreModifier', 'POST', { id: 'c1', action: 'annuler_version', v: 2, motif: 'encore' }, db);
  }).then(function (res) {
    check('version déjà annulée : 400', res.status === 400);
    return appeler('coffreModifier', 'POST', { id: 'c1', action: 'inconnue' }, db);
  }).then(function (res) {
    check('action inconnue : 400', res.status === 400 && /Action inconnue/.test(res.body.error));

    console.log('\n=== Séparation des modules ===');
    var src = fs.readFileSync(path.join(__dirname, '..', 'api/etude/coffre-ia.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    var req = (src.match(/require\(\s*["'][^"']+["']\s*\)/g) || []);
    check('coffre-ia.js : n\'importe ni les routes, ni dce.js, ni les lots (' + req.join(', ') + ')', req.every(function (x) { return !/routes|dce/.test(x); }) && !/batches/.test(src));
    var rt = fs.readFileSync(path.join(__dirname, '..', 'api/etude/routes.js'), 'utf8');
    check('tick : filet pour les lectures « en_attente » (2 min), une par tick', /en_attente[\s\S]{0,200}120000/.test(rt) && /lecture_coffre/.test(rt));
    check('dépôt : la version porte « en_attente » quand la lecture IA est active et le format lisible', /analyse = \{ etat: "en_attente"/.test(rt) && /LISIBLE_IA\[ext\]/.test(rt));
    fin();
  });
}).catch(function (e) { check('chaîne exécutée sans exception', false, e.stack); fin(); });
