/* =========================================================================
 * GATE — Ordre de service : déposer le PDF, en tirer les dates sans ressaisie (boîte MP message 005, 21/12/2026).
 *
 * EXÉCUTE le module pur public/ordre-service.js (MPOS) ET la route api/os/route.js avec une base, un stockage, un découpeur
 * de pages et une lecture OCR factices (aucun réseau, aucun service d'IA) :
 *  - PDF à DEUX documents (lettre de notification page 1, ordre de service page 2) → une proposition, les deux dates lues ;
 *  - PDF d'un AUTRE marché → refus « ce document cite un autre marché », RIEN d'écrit (ni blob, ni fiche) ;
 *  - référence non lue → refus, rien d'écrit ; date de commencement illisible → rien proposé, raison dite ;
 *  - confirmation → date de commencement + origine + trace, date de notification, date de fin recalculée, pièce « confirme » ;
 *  - dates dérivées : fin d'exécution, fin de période, dénonciation, cautionnement définitif — « à renseigner » quand la fiche
 *    ne porte pas le délai ou la durée, jamais deviné ;
 *  - aucun identifiant technique dans les réponses lisibles par l'écran.
 * Lancer : node test/ordre-service.test.js   (exit 0 = vert, 1 = rouge)
 * ========================================================================= */
'use strict';
var MPOS = require('../public/ordre-service.js');
var R = require('../api/os/route.js');

var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function eq(name, a, b) { var sa = JSON.stringify(a), sb = JSON.stringify(b); check(name, sa === sb, sa + ' != ' + sb); }

var NOW = Date.parse('2026-12-21T15:00:00Z');
var LE = new Date(NOW).toISOString();

console.log('\n=== 1. Cohérence de référence ===');
check('même référence, graphies différentes', MPOS.refsCorrespondent('Marché n° 18/2026', '18/2026') && MPOS.refsCorrespondent('N 18-2026-CHA', '18/2026/CHA'));
check('noyau numérique identique (18/2026 vs 18-2026)', MPOS.refsCorrespondent('18-2026', '18/2026'));
check('autre marché → faux', !MPOS.refsCorrespondent('19/2026', '18/2026') && !MPOS.refsCorrespondent('18/2025', '18/2026'));
check('référence absente → faux (jamais « bénéfice du doute »)', !MPOS.refsCorrespondent(null, '18/2026') && !MPOS.refsCorrespondent('18/2026', ''));

console.log('\n=== 2. Assemblage des pages en documents ===');
var pagesDeux = [
  { page: 1, type: 'notification', nature: null, numero: null, reference: 'DAF/2026/0457', date: '2026-12-01', date_commencement: null, marche_reference: '18/2026', objet: 'maintenance', confiances: { type: 'lu', reference: 'lu', date: 'lu', marche_reference: 'lu' } },
  { page: 2, type: 'ordre_service', nature: 'commencement', numero: '01', reference: null, date: '2026-12-10', date_commencement: '2026-12-15', deduction: 'cinq jours après la date du présent ordre : 10/12 + 5 = 15/12', marche_reference: '18/2026', confiances: { type: 'lu', nature: 'lu', numero: 'lu', date: 'lu', date_commencement: 'douteux', marche_reference: 'lu' } }
];
var ass = MPOS.assemblerDocuments(pagesDeux);
eq('deux documents : notification p.1, ordre de service p.2', ass.documents.map(function (d) { return d.type + ':' + d.pages.join(','); }), ['notification:1', 'ordre_service:2']);
var assSuite = MPOS.assemblerDocuments([pagesDeux[1], { page: 3, type: 'ordre_service', numero: null, reference: null, date: null, date_commencement: null, marche_reference: null, confiances: {} }, { page: 4, type: 'vierge' }]);
eq('page sans numéro ni référence qui suit = suite du même document ; page vierge comptée', [assSuite.documents.map(function (d) { return d.pages.join(','); }), assSuite.pagesVierges], [['2,3'], 1]);

console.log('\n=== 3. Proposition et refus ===');
var marche = { id: 'm_7', ref: '18/2026', titre: 'Maintenance', statut: 'en_cours', delai_execution: 365, ordres_service: [], duree_mois: 12, reconduction_tacite: true, preavis_denonciation_jours: 60, delai_caution_definitive_jours: 30 };
var prop = MPOS.proposer(ass.documents, marche);
check('proposition : OS de commencement, date de commencement lue, notification jointe', prop.proposition && prop.proposition.type_os === 'commencement' && prop.proposition.date_commencement === '2026-12-15' && prop.proposition.numero === '01' && prop.proposition.notification && prop.proposition.notification.date === '2026-12-01' && prop.proposition.notification.reference === 'DAF/2026/0457', JSON.stringify(prop));
eq('confiance douteuse portée (jamais effacée)', prop.proposition.confiances.date_commencement, 'douteux');
var autre = MPOS.proposer(ass.documents, { id: 'm_8', ref: '19/2026' });
eq('autre marché → refus nommé, rien proposé', [autre.proposition, autre.refus, autre.reference_lue], [null, 'autre_marche', '18/2026']);
var sansRef = MPOS.proposer(MPOS.assemblerDocuments([Object.assign({}, pagesDeux[1], { marche_reference: null })]).documents, marche);
eq('référence non lue → refus, rien proposé', [sansRef.proposition, sansRef.refus], [null, 'reference_non_lue']);
var sansDate = MPOS.proposer(MPOS.assemblerDocuments([Object.assign({}, pagesDeux[1], { date_commencement: null })]).documents, marche);
check('date de commencement illisible → rien proposé, raison dite', sansDate.proposition === null && sansDate.refus === 'date_illisible' && /illisible/.test(sansDate.raison), JSON.stringify(sansDate));
var sansOs = MPOS.proposer(MPOS.assemblerDocuments([pagesDeux[0]]).documents, marche);
check('lettre seule, pas d\'OS → raison avec le résumé des documents', sansOs.refus === 'sans_os' && /lettre de notification \(page 1\)/.test(sansOs.raison), sansOs.raison);

console.log('\n=== 4. Confirmation et dates dérivées ===');
var piece = { id: 'os_abc', statut: 'propose', type_os: 'commencement', lecture: prop.proposition };
var mAvecPiece = Object.assign({}, marche, { os_pieces: [piece] });
var conf = MPOS.confirmer(mAvecPiece, piece, { type_os: 'commencement', numero: '01', date: '2026-12-10', date_commencement: '2026-12-15', date_notification: '2026-12-01', reference_notification: 'DAF/2026/0457' }, 'testeur', LE, 0, NOW);
check('date de commencement posée avec origine écrite et trace', conf.marche.date_commencement === '2026-12-15' && conf.marche.date_commencement_source === 'ordre de service n° 01 du 2026-12-10' && conf.marche.date_commencement_confirme_par === 'testeur' && conf.marche.date_commencement_confirme_le === LE, JSON.stringify(conf.marche.date_commencement_source));
check('date de notification posée avec origine', conf.marche.date_notification === '2026-12-01' && /lettre de notification réf\. DAF\/2026\/0457 du 2026-12-01/.test(conf.marche.date_notification_source), conf.marche.date_notification_source);
eq('date de fin recalculée (commencement + 365 jours)', conf.marche.date_fin_calculee, '2027-12-15');
eq('pièce passée « confirme » avec les valeurs confirmées', [conf.marche.os_pieces[0].statut, conf.marche.os_pieces[0].confirme.date_commencement], ['confirme', '2026-12-15']);
check('la fiche d\'origine n\'est pas mutée', !marche.date_commencement && mAvecPiece.os_pieces[0].statut === 'propose');
check('commencement sans date → erreur nommée', /requise/.test(MPOS.confirmer(mAvecPiece, piece, { type_os: 'commencement' }, 'x', LE).erreur));
check('date mal formée → erreur nommée', /illisible/.test(MPOS.confirmer(mAvecPiece, piece, { type_os: 'commencement', date_commencement: '15/12/2026' }, 'x', LE).erreur));
var dd = MPOS.datesDerivees(conf.marche, [], 0, NOW);
eq('fin d\'exécution', dd.fin_execution.date, '2027-12-15');
eq('fin de période (12 mois − 1 jour) et reconduction tacite', [dd.fin_periode.date, dd.reconduction_tacite], ['2027-12-14', true]);
eq('date limite de dénonciation (préavis 60 j)', dd.limite_denonciation.date, '2027-10-15');
eq('dépôt du cautionnement définitif (notification + 30 j), non déposé', [dd.limite_caution_definitive.date, dd.limite_caution_definitive.deposee], ['2026-12-31', false]);
var ddDep = MPOS.datesDerivees(conf.marche, [{ marcheId: 'm_7', type: 'bonne_execution', statut: 'active' }], 0, NOW);
check('cautionnement déposé si une caution définitive existe sur le marché', ddDep.limite_caution_definitive.deposee === true);
var ddVide = MPOS.datesDerivees({ id: 'm_9', ref: 'X', date_commencement: '2026-12-15' }, [], 0, NOW);
eq('fiche sans délai ni durée : « à renseigner », jamais deviné', [ddVide.fin_execution.raison, ddVide.fin_periode.raison, ddVide.limite_denonciation.raison, ddVide.limite_caution_definitive.raison],
  ['délai d\'exécution à renseigner', 'durée de la période (mois) à renseigner', 'durée de la période (mois) à renseigner', 'date de notification à confirmer']);
eq('sans date de commencement : tout est « à confirmer »', MPOS.datesDerivees({ id: 'm_10', delai_execution: 100 }, [], 0, NOW).fin_execution.raison, 'date de commencement à confirmer');
eq('dateFin = règle de l\'écran (arrêt 10 j puis reprise, avenant +5 j)', MPOS.dateFin('2026-01-01', 100, [{ type: 'arret', date: '2026-02-01' }, { type: 'reprise', date: '2026-02-11' }], 5, NOW), '2026-04-26');
var ech = MPOS.echeancesCautionDefinitive([conf.marche, { id: 'm_t', statut: 'termine', date_notification: '2026-01-01', delai_caution_definitive_jours: 30 }], [], NOW);
eq('échéances du cautionnement définitif : marché terminé exclu, le vivant listé', ech.map(function (e) { return e.ref + ':' + e.date + ':' + e.deposee; }), ['18/2026:2026-12-31:false']);

console.log('\n=== 5. Route : lecture page par page, refus sans écriture, confirmation ===');
function fauxDb(marches) {
  var store = {}; marches.forEach(function (m) { store[m.id] = JSON.parse(JSON.stringify(m)); });
  var upserts = [];
  return { upserts: upserts, store: store, container: function (nom) { return {
    item: function (id) { return { read: function () { return Promise.resolve({ resource: store[id] ? JSON.parse(JSON.stringify(store[id])) : null }); } }; },
    items: { upsert: function (d) { upserts.push(nom); store[d.id] = JSON.parse(JSON.stringify(d)); return Promise.resolve({ resource: d }); }, query: function () { return { fetchAll: function () { return Promise.resolve({ resources: [] }); } }; } }
  }; } };
}
function fauxDeps(db, lectures) {
  var blobs = [];
  return { blobs: blobs, db: db, user: { userDetails: 'testeur' }, now: NOW, hash: function () { return 'f'.repeat(64); },
    blob: { upload: function (nom, buf, ct) { blobs.push({ nom: nom, taille: buf.length, ct: ct }); return Promise.resolve(); } },
    pdf: { nombrePages: function () { return Promise.resolve(lectures.length); }, extrairePages: function (buf, n) { return Promise.resolve(Buffer.from('page' + n[0])); } },
    lirePage: function (buf, ct, n) { return Promise.resolve(Object.assign({ configure: true, cache: false }, lectures[n - 1])); },
    avenantsDelaiSup: function () { return Promise.resolve(0); } };
}
var PDF_B64 = Buffer.from('%PDF-1.4 fictif').toString('base64');
(async function () {
  var db = fauxDb([marche]);
  var deps = fauxDeps(db, pagesDeux);
  var r1 = await R.traiter({ method: 'POST', body: { action: 'lire', marcheId: 'm_7', nom_original: 'OS.pdf', content_type: 'application/pdf', data_base64: PDF_B64 } }, deps);
  check('lire : 200, proposition, deux documents reconnus', r1.status === 200 && r1.body.ok === true && r1.body.piece && r1.body.piece.statut === 'propose' && r1.body.documents.length === 2 && r1.body.pages === 2, JSON.stringify(r1.body).slice(0, 300));
  check('lire : fichier classé (blob sous le marché) PUIS fiche écrite', deps.blobs.length === 1 && /^m_7\/ordres-service\/f+\.pdf$/.test(deps.blobs[0].nom) && db.upserts.length === 1 && db.store.m_7.os_pieces.length === 1, JSON.stringify(deps.blobs));
  check('lire : la réponse ne porte pas le chemin du blob', JSON.stringify(r1.body).indexOf('ordres-service/') < 0);
  var pieceId = r1.body.piece.id;

  var dbAutre = fauxDb([{ id: 'm_8', ref: '19/2026', statut: 'en_cours' }]);
  var depsAutre = fauxDeps(dbAutre, pagesDeux);
  var r2 = await R.traiter({ method: 'POST', body: { action: 'lire', marcheId: 'm_8', content_type: 'application/pdf', data_base64: PDF_B64 } }, depsAutre);
  check('autre marché : 200 ok:false, refus nommé, RIEN écrit (ni blob ni fiche)', r2.status === 200 && r2.body.ok === false && r2.body.refus === 'autre_marche' && /autre marché/.test(r2.body.raison) && depsAutre.blobs.length === 0 && dbAutre.upserts.length === 0, JSON.stringify(r2.body));
  var dbSd = fauxDb([marche]);
  var depsSd = fauxDeps(dbSd, [Object.assign({}, pagesDeux[1], { page: 1, date_commencement: null })]);
  var r3 = await R.traiter({ method: 'POST', body: { action: 'lire', marcheId: 'm_7', content_type: 'application/pdf', data_base64: PDF_B64 } }, depsSd);
  check('date illisible : rien proposé, raison dite, rien écrit', r3.body.ok === false && r3.body.refus === 'date_illisible' && depsSd.blobs.length === 0 && dbSd.upserts.length === 0, JSON.stringify(r3.body));
  var r3b = await R.traiter({ method: 'POST', body: { action: 'lire', marcheId: 'm_7', content_type: 'application/pdf', data_base64: PDF_B64 } }, fauxDeps(fauxDb([marche]), [{ configure: false }]));
  check('OCR non configuré : dit, rien écrit', r3b.body.ok === false && r3b.body.refus === 'ocr_non_configure');

  var r4 = await R.traiter({ method: 'POST', body: { action: 'confirmer', marcheId: 'm_7', pieceId: pieceId, saisie: { type_os: 'commencement', numero: '01', date: '2026-12-10', date_commencement: '2026-12-15', date_notification: '2026-12-01', reference_notification: 'DAF/2026/0457' } } }, deps);
  check('confirmer : 200, dates posées, fin recalculée, dates dérivées rendues', r4.status === 200 && r4.body.ok && r4.body.date_commencement === '2026-12-15' && r4.body.date_fin_calculee === '2027-12-15' && r4.body.dates.limite_caution_definitive.date === '2026-12-31' && /ordre de service n° 01/.test(r4.body.date_commencement_source), JSON.stringify(r4.body).slice(0, 300));
  check('confirmer : la fiche stockée porte la pièce « confirme » et la date', db.store.m_7.os_pieces[0].statut === 'confirme' && db.store.m_7.date_commencement === '2026-12-15' && db.store.m_7.date_notification === '2026-12-01');
  var r5 = await R.traiter({ method: 'POST', body: { action: 'confirmer', marcheId: 'm_7', pieceId: 'inconnue', saisie: {} } }, deps);
  eq('pièce inconnue → 404', r5.status, 404);
  var r6 = await R.traiter({ method: 'POST', body: { action: 'lire', marcheId: 'm_7', content_type: 'application/pdf', data_base64: PDF_B64 } }, Object.assign(fauxDeps(db, pagesDeux), { user: null }));
  eq('sans principal → 401', r6.status, 401);
  var r7 = await R.traiter({ method: 'POST', body: { action: 'lire', marcheId: 'm_7', content_type: 'text/plain', data_base64: PDF_B64 } }, deps);
  eq('type de fichier refusé → 400', r7.status, 400);
  check('réponses sans identifiant technique de marché', JSON.stringify([r1.body, r2.body, r3.body, r4.body]).indexOf('"m_7"') < 0 && JSON.stringify([r1.body, r4.body]).indexOf('m_8') < 0);

  console.log('\n=== 6. Cible « contrat » (message 008) : l\'OS se dépose sur la fiche contrat (mp_contrats), cautions du marché d\'origine ===');
  var contrat = { id: 'ctr_1', type_doc: 'contrat', marche_id: 'm_7', marche_ref: '18/2026', ref: '18/2026', objet: 'Maintenance', statut: 'en_cours', duree_mois: 12, reconduction_tacite: true, preavis_denonciation_jours: 60, delai_caution_definitive_jours: 30, os_pieces: [], ordres_service: [] };
  var dbC = fauxDb([marche]); dbC.store.ctr_1 = JSON.parse(JSON.stringify(contrat));
  var depsC = fauxDeps(dbC, pagesDeux);
  var rc1 = await R.traiter({ method: 'POST', body: { action: 'lire', cible: 'contrat', contratId: 'ctr_1', nom_original: 'OS.pdf', content_type: 'application/pdf', data_base64: PDF_B64 } }, depsC);
  check('contrat : lecture → proposition, fichier classé sous contrats/<id>/ordres-service, fiche contrat écrite', rc1.status === 200 && rc1.body.ok === true && /^contrats\/ctr_1\/ordres-service\//.test(depsC.blobs[0].nom) && dbC.store.ctr_1.os_pieces.length === 1 && dbC.store.m_7.os_pieces === undefined, JSON.stringify(depsC.blobs));
  var rc2 = await R.traiter({ method: 'POST', body: { action: 'confirmer', cible: 'contrat', contratId: 'ctr_1', pieceId: rc1.body.piece.id, saisie: { type_os: 'commencement', numero: '01', date: '2026-12-10', date_commencement: '2026-12-15', date_notification: '2026-12-01' } } }, depsC);
  check('contrat : confirmation → dates posées sur le contrat, fin de période et dénonciation dérivées, cautionnement définitif daté', rc2.status === 200 && dbC.store.ctr_1.date_commencement === '2026-12-15' && dbC.store.ctr_1.date_notification === '2026-12-01' && rc2.body.dates.fin_periode.date === '2027-12-14' && rc2.body.dates.limite_denonciation.date === '2027-10-15' && rc2.body.dates.limite_caution_definitive.date === '2026-12-31', JSON.stringify(rc2.body).slice(0, 300));
  var rc3 = await R.traiter({ method: 'POST', body: { action: 'lire', cible: 'contrat', contratId: 'inconnu', content_type: 'application/pdf', data_base64: PDF_B64 } }, depsC);
  check('contrat inconnu → 404 nommé', rc3.status === 404 && /Contrat/.test(rc3.body.error));
  var rc4 = await R.traiter({ method: 'POST', body: { action: 'lire', cible: 'autre', marcheId: 'm_7', content_type: 'application/pdf', data_base64: PDF_B64 } }, depsC);
  eq('cible inconnue → 400', rc4.status, 400);

  console.log('\n=== Doublon de marché : même référence pour le même client (messages 021-022) ===');
  var MM = [{ id: 'a', ref: 'MRC-2026-014', maitre_ouvrage: 'Commune de Testville' }, { id: 'b', ref: 'mrc 2026/014', maitre_ouvrage: 'COMMUNE DE TESTVILLE' }, { id: 'c', ref: 'MRC-2026-014', maitre_ouvrage: 'Autre client' }, { id: 'd', ref: 'MRC-2026-015', maitre_ouvrage: 'Commune de Testville' }];
  eq('nouveau marché de même référence et même client : les fiches existantes sont rendues (sans casse ni ponctuation)', MPOS.marchesDeMemeReference(MM, { id: null, ref: 'MRC-2026-014', maitre_ouvrage: 'commune de testville' }).map(function (x) { return x.id; }), ['a', 'b']);
  eq('la fiche elle-même n\'est pas son propre doublon', MPOS.marchesDeMemeReference(MM, MM[0]).map(function (x) { return x.id; }), ['b']);
  eq('même référence chez un autre client, ou autre référence : pas un doublon ; référence ou client vide : rien', [MPOS.marchesDeMemeReference(MM, { ref: 'MRC-2026-014', maitre_ouvrage: 'Troisième client' }).length, MPOS.marchesDeMemeReference(MM, { ref: 'MRC-2026-016', maitre_ouvrage: 'Commune de Testville' }).length, MPOS.marchesDeMemeReference(MM, { ref: '', maitre_ouvrage: 'Commune de Testville' }).length], [0, 0, 0]);

  console.log('\n---------------------------------------------------------------');
  if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' échecs -> ' + fails.join(' | ')); process.exit(1); }
  console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0);
})().catch(function (e) { console.log('ERREUR ' + e.stack); process.exit(1); });
