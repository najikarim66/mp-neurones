/* =========================================================================
 * GATE — « Importer des certificats » : dépôt en lot, lecture, rattachement, revue, confirmation (boîte MP messages 015 et 016, 22/12/2026).
 *
 * EXÉCUTE le module pur public/certificats-import.js ET la route api/etude/certifs-import.js avec une base, un stockage, un découpeur
 * de pages, un service de lecture et un annuaire factices (aucun réseau) sur une fixture PIÉGÉE :
 *  - nom approchant de deux fiches → « à choisir », jamais rattaché d'office ;
 *  - date illisible → jamais inventée ; pas de fin de validité lue ≠ « sans date de fin » ;
 *  - fichier à deux certificats → deux lignes, chacune sa page ;
 *  - doublon (même personne, même intitulé, même date d'obtention) → signalé, refusé sans « confirmer quand même » ;
 *  - fichier refusé au milieu d'un lot (trop lourd, mauvais type) → les autres continuent ;
 *  - personne sortie → signalée, jamais proposée d'office ;
 *  - annuaire illisible → dit, rattachement à la main par le nom ;
 *  - lecture indisponible → dite, rien d'écrit ;
 *  - « lignes sûres » : rattachement sans doute ET toutes les valeurs sûres ; une valeur ou une case posée à la main n'est pas sûre ;
 *  - rien n'est écrit dans le référentiel avant « Confirmer » ; un lot interrompu ne laisse aucune fiche sans attestation.
 * Lancer : node test/certificats-import.test.js   (exit 0 = vert, 1 = rouge)
 * ========================================================================= */
'use strict';
var M = require('../public/certificats-import.js');
var R = require('../api/etude/certifs-import.js');

var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function eq(name, a, b) { var sa = JSON.stringify(a), sb = JSON.stringify(b); check(name, sa === sb, sa + ' != ' + sb); }

var ANNUAIRE = [
  { cle: 'aaaaaaaaaaaaaaaa', prenom: 'Salma', nom: 'Exemple', poste: 'Ingénieure courants faibles', statut: 'actif' },
  { cle: 'bbbbbbbbbbbbbbbb', prenom: 'Youssef', nom: 'Modele', poste: 'Chef de chantier', statut: 'actif' },
  { cle: 'cccccccccccccccc', prenom: 'Yasmine', nom: 'Modele', poste: 'Technicienne réseau', statut: 'actif' },
  { cle: 'dddddddddddddddd', prenom: 'Karim', nom: 'Essai', poste: 'Technicien réseau', statut: 'actif' },
  { cle: 'eeeeeeeeeeeeeeee', prenom: 'Nadia', nom: 'Fictive', poste: 'Conductrice de travaux', statut: 'sorti' }];
function cert(t, i, o, d1, d2, c) { c = c || {}; return { titulaire: t, intitule: i, organisme: o, date_obtention: d1, date_validite: d2, confiances: { titulaire: c.t == null ? 96 : c.t, intitule: c.i == null ? 95 : c.i, organisme: c.o == null ? 93 : c.o, date_obtention: c.d1 == null ? 97 : c.d1, date_validite: c.d2 == null ? 94 : c.d2 } }; }
/* Ce que le service de lecture rend, par contenu de page (le « document » factice est son nom). */
var LECTURES = {
  'sure': { type: 'certificat', certificats: [cert('Salma Exemple', 'Habilitation électrique B2V', 'Organisme Exemple Formation', '2025-03-14', '2028-03-13')] },
  'lot:1': { type: 'certificat', certificats: [cert('Y. Modele', 'Fibre optique — niveau 2', 'Institut Exemple', '2024-02-02', null, { o: 61 })] },
  'lot:2': { type: 'certificat', certificats: [cert('Karim Essai', 'Travail en hauteur', 'Organisme Exemple Formation', '2023-11-10', '2026-11-09')] },
  'sortie': { type: 'certificat', certificats: [cert('Nadia Fictive', 'Certification réseau — associé', 'Éditeur Exemple', '14 mars', '2028-09-04', { t: 70 })] },
  'deux-sur-une-page': { type: 'certificat', certificats: [cert('Salma Exemple', 'SST', 'Organisme Exemple Formation', '2025-05-05', '2027-05-04'), cert('Karim Essai', 'SST', 'Organisme Exemple Formation', '2025-05-05', '2027-05-04')] },
  'recto-verso:1': { type: 'certificat', certificats: [cert('Karim Essai', 'CACES R489', 'Organisme Exemple Formation', '2025-06-01', '2030-05-31')] },
  'recto-verso:2': { type: 'suite', certificats: [] },
  'autre': { type: 'autre', certificats: [] },
  'vierge': { type: 'vierge', certificats: [] },
  'invente': { type: 'certificat', certificats: [cert('Salma Exemple', 'Certificat piégé', 'Organisme', '2025-02-30', '31/12/2027')] }
};
function monde(o) {
  o = o || {};
  var lots = {}, blobs = {}, fiches = (o.existants || []).slice(), n = 0, appelsLecture = 0, ecrituresFiche = 0;
  var deps = {
    par: 'utilisateur.test', maintenant: function () { return '2026-12-22T10:00:00.000Z'; }, nouvelId: function (p) { return p + (++n); },
    params: function () { return Promise.resolve(o.params || {}); },
    lots: { lister: function () { return Promise.resolve(Object.keys(lots).map(function (k) { return JSON.parse(JSON.stringify(lots[k])); })); }, lire: function (id) { return Promise.resolve(lots[id] ? JSON.parse(JSON.stringify(lots[id])) : null); }, creer: function (l) { lots[l.id] = JSON.parse(JSON.stringify(l)); return Promise.resolve(); }, ecrire: function (l) { lots[l.id] = JSON.parse(JSON.stringify(l)); return Promise.resolve(); } },
    blobs: { ecrire: function (nom, oct) { if (o.blobKO && /^certifications\//.test(nom)) return Promise.reject(new Error('stockage indisponible')); blobs[nom] = Buffer.from(oct); return Promise.resolve(); }, lire: function (nom) { return blobs[nom] ? Promise.resolve(blobs[nom]) : Promise.reject(new Error('absent')); } },
    /* PDF factice : « nom|pages » ; une page extraite = « nom:p ». */
    pdf: { nombrePages: function (oct) { var t = oct.toString(); if (t.indexOf('CASSE') === 0) return Promise.reject(new Error('x')); return Promise.resolve(parseInt(t.split('|')[1] || '1', 10)); },
      extrairePages: function (oct, pages) { var nom = oct.toString().split('|')[0]; return Promise.resolve(Buffer.from(pages.map(function (p) { return nom + ':' + p; }).join('+'))); } },
    lire: function (oct) { appelsLecture++; if (o.sansLecture) return Promise.resolve({ configure: false }); var k = oct.toString().split('|')[0]; if (k === 'panne' || k === 'panne:1') return Promise.reject(new Error('503')); var r = LECTURES[k] || LECTURES[k.replace(/:\d+$/, '')]; return Promise.resolve({ configure: true, brut: r ? JSON.stringify(r) : 'pas du json' }); },
    lectureDisponible: function () { return !o.sansLecture; },
    annuaire: function () { return o.annuaireKO ? Promise.resolve({ illisible: 'personnel illisible (raison rendue par RH)' }) : Promise.resolve({ personnes: ANNUAIRE }); },
    certifications: { lister: function () { return Promise.resolve(fiches.slice()); }, creer: function (f) { ecrituresFiche++; fiches.push(JSON.parse(JSON.stringify(f))); return Promise.resolve(); } }
  };
  return { deps: deps, lots: lots, blobs: blobs, fiches: fiches, lectures: function () { return appelsLecture; }, ecritures: function () { return ecrituresFiche; } };
}
function post(m, b) { return R.traiter({ method: 'POST', body: b }, m.deps); }
function get(m, q) { return R.traiter({ method: 'GET', query: q }, m.deps); }
function b64(t) { return Buffer.from(t).toString('base64'); }
async function deposer(m, lot, nom, mime, contenu) { return (await post(m, { action: 'fichier', lot_id: lot, nom_fichier: nom, mime: mime, contenu: b64(contenu) })).body; }
async function lireTout(m, lot, n, pages) { var r; for (var p = 1; p <= pages; p++) r = await post(m, { action: 'page', lot_id: lot, fichier: n, page: p }); return r.body; }
function L(rv, id) { return rv.body.lignes.filter(function (x) { return x.id === id; })[0]; }

(async function () {
  console.log('=== Règles pures : lecture, dates, rattachement ===');
  eq('date stricte : réelle seulement', [M.dateStricte('2025-03-14'), M.dateStricte('2025-02-30'), M.dateStricte('14/03/2025'), M.dateStricte('2025-03'), M.dateStricte(null)], ['2025-03-14', null, null, null, null]);
  var piege = M.lireReponse(JSON.stringify(LECTURES.invente)).certificats[0];
  eq('date impossible ou mal formée : non lue, confiance 0, jamais redressée', [piege.lu.date_obtention, piege.lu.date_validite, piege.confiances.date_obtention, piege.confiances.date_validite], [null, null, 0, 0]);
  check('réponse non JSON : illisible, pas une liste vide', !!M.lireReponse('pas du json').illisible);
  // Premier lot réel (23/12/2026) : 12 certificats d'examen sur 15 classés « autre » et perdus.
  var ra = M.lireReponse(JSON.stringify({ type: 'autre', certificats: [cert('X Y', 'Z', 'O', '2025-01-01', null)] }));
  eq('page classée « autre » MAIS un titulaire et un intitulé sont rendus : gardée, à revoir (confiances plafonnées à 50), classement d\'origine gardé', [ra.type, ra.certificats.length, ra.incertain, ra.classement, Math.max.apply(null, Object.keys(ra.certificats[0].confiances).map(function (k) { return ra.certificats[0].confiances[k]; })), ra.certificats[0].lu.titulaire], ['certificat', 1, true, 'autre', 50, 'X Y']);
  var ri = M.lireReponse(JSON.stringify({ type: 'exam_certificate', certificats: [cert('X Y', 'Z', 'O', '2025-01-01', null)] }));
  eq('classement inconnu du module avec un certificat rendu : gardé, à revoir', [ri.type, ri.incertain, ri.certificats.length], ['certificat', true, 1]);
  eq('page « autre » sans titulaire ni intitulé (une date seule) : reste sans certificat, rien n\'est inventé', [M.lireReponse(JSON.stringify({ type: 'autre', certificats: [cert(null, null, 'O', '2025-01-01', null)] })).certificats.length, M.lireReponse(JSON.stringify({ type: 'autre', certificats: [] })).type, M.lireReponse(JSON.stringify({ type: 'vierge', certificats: [] })).type], [0, 'autre', 'vierge']);
  var rs = M.lireReponse(JSON.stringify({ type: 'certificat', certificats: [cert('X Y', 'Z', 'O', '2025-01-01', null)] }));
  eq('page classée « certificat » : inchangée, jamais plafonnée', [rs.incertain, rs.classement, rs.certificats[0].confiances.titulaire > 50], [false, 'certificat', true]);
  var lr = { id: 'LX', fichier: 1, pages: [1], lu: ra.certificats[0].lu, confiances: ra.certificats[0].confiances };
  eq('une ligne gardée « à revoir » n\'est jamais sûre', M.revueLigne(lr, ANNUAIRE, [], {}).sure, false);
  // Cause réelle du premier lot : PDF d'une page PROTÉGÉ, recopié illisible puis lu « vierge ».
  var LPDF = require('../api/etude/lot-pdf.js'), PDFDoc = require('../api/node_modules/pdf-lib').PDFDocument;
  var d1 = await PDFDoc.create(); d1.addPage([200, 200]); var o1 = Buffer.from(await d1.save({ useObjectStreams: false }));
  var d3 = await PDFDoc.create(); d3.addPage([200, 200]); d3.addPage([210, 210]); d3.addPage([220, 220]); var o3 = Buffer.from(await d3.save({ useObjectStreams: false }));
  var protege = function (oct) { var s = oct.toString('latin1'), k = s.lastIndexOf('trailer'); return Buffer.from(s.slice(0, k) + s.slice(k).replace('<<', '<< /Encrypt << /Filter /Standard >>'), 'latin1'); };
  var p1 = protege(o1), p3 = protege(o3);
  eq('PDF d\'une page, sa page demandée : le fichier d\'origine est rendu TEL QUEL (octet pour octet), protégé ou non', [(await LPDF.extrairePages(o1, [1])).equals(o1), (await LPDF.extrairePages(p1, [1])).equals(p1), (await LPDF.extrairePages(o3, [1, 2, 3])).equals(o3)], [true, true, true]);
  eq('une partie d\'un PDF ordinaire : extraite comme avant (1 page, puis 2 dans l\'ordre demandé)', [await LPDF.nombrePages(await LPDF.extrairePages(o3, [2])), await LPDF.nombrePages(await LPDF.extrairePages(o3, [3, 1]))], [1, 2]);
  var refus = null; try { await LPDF.extrairePages(p3, [2]); } catch (e) { refus = e; }
  eq('une partie d\'un PDF PROTÉGÉ : refus nommé, jamais une page blanche', [!!refus && refus.status, !!refus && refus.pdf_protege, !!refus && /PDF protégé/.test(refus.message), await LPDF.nombrePages(p3)], [400, true, true, 3]);
  check('consigne : un certificat d\'examen d\'éditeur, en anglais, EST un certificat', /Exam Certificate/.test(require('../api/lib/ocr-certificat.js').PROMPT_CERTIFICAT) && /n'est JAMAIS « autre »/.test(require('../api/lib/ocr-certificat.js').PROMPT_CERTIFICAT));
  eq('une fiche active exacte, sans casse ni ordre : proposée', [M.rapprocher('EXEMPLE Salma', ANNUAIRE).etat, M.rapprocher('Salma Exemple', ANNUAIRE).personne.cle], ['propose', 'aaaaaaaaaaaaaaaa']);
  var deux = M.rapprocher('Y. Modele', ANNUAIRE);
  eq('PIÈGE nom approchant de deux fiches : à choisir, 2 candidats, personne non posée', [deux.etat, deux.candidats.length, deux.personne], ['a_choisir', 2, null]);
  eq('orthographe approchante d\'une seule fiche : à choisir, jamais d\'office', [M.rapprocher('Salma Exempl', ANNUAIRE).etat, M.rapprocher('Salma Exempl', ANNUAIRE).personne], ['a_choisir', null]);
  var sortie = M.rapprocher('Nadia Fictive', ANNUAIRE);
  eq('PIÈGE personne sortie : signalée, jamais proposée d\'office', [sortie.etat, sortie.sortie, sortie.personne], ['a_choisir', true, null]);
  eq('aucune fiche : dit', M.rapprocher('Inconnu Total', ANNUAIRE).etat, 'aucune');
  eq('annuaire illisible : dit, pas « aucune fiche »', M.rapprocher('Salma Exemple', null).etat, 'annuaire_illisible');
  eq('deux fiches exactes du même nom : à choisir', M.rapprocher('Salma Exemple', ANNUAIRE.concat([{ cle: 'ffffffffffffffff', prenom: 'Salma', nom: 'Exemple', statut: 'actif' }])).etat, 'a_choisir');
  eq('dépôt : type refusé, trop lourd, lot complet, accepté', [M.controlerFichier({ nom_fichier: 'a.docx', mime: 'application/msword', taille: 10 }, {}, {}).ok, /trop lourd : 14 Mo, la limite est de 10 Mo/.test(M.controlerFichier({ nom_fichier: 'a.pdf', mime: 'application/pdf', taille: 14 * 1024 * 1024 }, {}, {}).raison),
    /2 fichiers au plus/.test(M.controlerFichier({ nom_fichier: 'a.pdf', mime: 'application/pdf', taille: 10 }, { fichiers: [{ n: 1 }, { n: 2 }, { n: 3, refuse: 'x' }] }, { certificats_lot_max_fichiers: 2 }).raison), M.controlerFichier({ nom_fichier: 'a.png', mime: 'image/png', taille: 10 }, {}, {}).ok], [false, true, true, true]);
  eq('limites et seuil : des paramètres, avec leurs défauts', [M.params({}), M.params({ certificats_seuil_lecture_sure: 90, certificats_lot_max_fichiers: 5, certificats_fichier_max_mo: 3 })], [{ seuil: 80, max_fichiers: 20, max_mo: 10 }, { seuil: 90, max_fichiers: 5, max_mo: 3 }]);

  console.log('\n=== Revue d\'une ligne ===');
  var lu = M.lireReponse(JSON.stringify(LECTURES.sure)).certificats[0], ligne = { id: 'L1-1', fichier: 1, pages: [1], lu: lu.lu, confiances: lu.confiances };
  var rs = M.revueLigne(ligne, ANNUAIRE, [], {});
  eq('ligne sûre : prête, sûre, salarié proposé', [rs.etat, rs.sure, rs.salarie.etat, rs.reste.length], ['prete', true, 'propose', 0]);
  eq('le seuil est un paramètre : à 98, la même ligne n\'est plus sûre et demande vérification', [M.revueLigne(ligne, ANNUAIRE, [], { certificats_seuil_lecture_sure: 98 }).sure, M.revueLigne(ligne, ANNUAIRE, [], { certificats_seuil_lecture_sure: 98 }).etat], [false, 'a_revoir']);
  var lf = M.lireReponse(JSON.stringify(LECTURES['lot:1'])).certificats[0], ligneF = { id: 'L2-1', fichier: 2, pages: [1], lu: lf.lu, confiances: lf.confiances };
  var rf = M.revueLigne(ligneF, ANNUAIRE, [], {});
  eq('fin de validité non lue : « non lue », pas « sans date de fin » ; organisme douteux ; salarié à choisir', [rf.valeurs.date_validite.cadre, rf.sans_fin, rf.valeurs.organisme.cadre, rf.salarie.etat, rf.confirmable], ['non_lu', false, 'douteux', 'a_choisir', false]);
  eq('ce qui reste à faire est nommé', rf.reste, ['choisir le salarié', 'vérifier l\'organisme', 'renseigner la fin de validité, ou cocher « Sans date de fin »']);
  var rc = M.revueLigne(Object.assign({}, ligneF, { personne: { cle: 'bbbbbbbbbbbbbbbb', nom: 'Youssef Modele', statut: 'actif' }, saisie: { organisme: 'Institut Exemple' }, sans_fin: true }), ANNUAIRE, [], {});
  eq('après correction à la main : prête et confirmable, mais JAMAIS « sûre »', [rc.etat, rc.confirmable, rc.sure, rc.valeurs.organisme.cadre, rc.sans_fin], ['prete', true, false, 'main', true]);
  var rm = M.revueLigne(Object.assign({}, ligne, { sans_fin: true }), ANNUAIRE, [], {});
  eq('une case cochée à la main n\'est pas une lecture sûre', [rm.etat, rm.sure], ['prete', false]);
  var rd = M.revueLigne(ligne, ANNUAIRE, [{ id: 'k', personne_cle: 'aaaaaaaaaaaaaaaa', personne_nom: 'Salma Exemple', intitule: 'habilitation electrique B2V', date_obtention: '2025-03-14' }], {});
  eq('PIÈGE doublon (sans casse ni accents) : signalé, à revoir, pas sûr', [!!rd.doublon, rd.etat, rd.sure, rd.confirmable], [true, 'a_revoir', false, true]);
  eq('doublon : aucune fiche sans « confirmer quand même »', [M.ficheDeLigne(ligne, rd, {}), !!M.ficheDeLigne(ligne, rd, { doublon_accepte: true })], [null, true]);
  eq('doublon annulé dans le référentiel : n\'en est pas un', !!M.revueLigne(ligne, ANNUAIRE, [{ personne_cle: 'aaaaaaaaaaaaaaaa', intitule: 'Habilitation électrique B2V', date_obtention: '2025-03-14', archive: true }], {}).doublon, false);
  var fi = M.ficheDeLigne(ligne, rs, { lot_id: 'lot1', fichier: 'a.pdf' });
  eq('fiche créée : garde son origine (lecture, pages, cadres, rattachement)', [fi.personne_cle, fi.origine.lecture, fi.origine.pages, fi.origine.cadres.intitule, fi.origine.rattachement, fi.sans_date_fin], ['aaaaaaaaaaaaaaaa', true, [1], 'sur', 'propose', false]);
  eq('fin antérieure à l\'obtention : à corriger', /antérieure/.test(M.revueLigne(Object.assign({}, ligne, { saisie: { date_validite: '2020-01-01' } }), ANNUAIRE, [], {}).reste.join(' ')), true);
  var g = M.lignesDuFichier([{ n: 2, type: 'suite', certificats: [] }, { n: 1, type: 'certificat', certificats: [lu] }, { n: 3, type: 'vierge', certificats: [] }, { n: 4, echec: 'x' }]);
  eq('pages : la suite rejoint l\'attestation, la vierge et l\'échec sont nommés', [g.lignes.length, g.lignes[0].pages, g.sans_certificat, g.echecs.length], [1, [1, 2], [3], 1]);

  console.log('\n=== Route : un lot piégé ===');
  var m = monde({ existants: [{ id: 'k0', personne_cle: 'dddddddddddddddd', personne_nom: 'Karim Essai', intitule: 'Travail en hauteur', date_obtention: '2023-11-10', archive: false }] });
  var o = await post(m, { action: 'ouvrir' }), lot = o.body.lot.id;
  eq('lot ouvert vide, limites servies', [o.status, o.body.lignes.length, o.body.limites.max_fichiers, o.body.lecture_disponible], [200, 0, 20, true]);
  var f1 = await deposer(m, lot, 'habilitation.pdf', 'application/pdf', 'sure|1');
  var f2 = await deposer(m, lot, 'liste.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'x');
  var f3 = await deposer(m, lot, 'lot-scanner.pdf', 'application/pdf', 'lot|2');
  var f4 = await deposer(m, lot, 'casse.pdf', 'application/pdf', 'CASSE');
  var f5 = await deposer(m, lot, 'photo.jpg', 'image/jpeg', 'sortie');
  eq('PIÈGE fichier refusé au milieu du lot : les autres continuent', [f1.pages, /type non accepté/.test(f2.refuse), f3.pages, /PDF illisible/.test(f4.refuse), f5.pages], [1, true, 2, true, 1]);
  await lireTout(m, lot, 1, 1); await lireTout(m, lot, 3, 2); await lireTout(m, lot, 5, 1);
  var avant = m.lectures(); await post(m, { action: 'page', lot_id: lot, fichier: 1, page: 1 });
  eq('une page déjà lue n\'est pas renvoyée au service de lecture', m.lectures(), avant);
  eq('lire une page d\'un fichier refusé → 404', (await post(m, { action: 'page', lot_id: lot, fichier: 2, page: 1 })).status, 404);
  var rv = await get(m, { lot_id: lot });
  eq('bilan : 5 déposés, 2 refusés, 4 certificats lus, 1 prêt, 3 à revoir, 1 sûr', [rv.body.bilan.fichiers_deposes, rv.body.bilan.fichiers_refuses, rv.body.bilan.certificats_lus, rv.body.bilan.prets, rv.body.bilan.a_revoir, rv.body.bilan.surs], [5, 2, 4, 1, 3, 1]);
  eq('PIÈGE fichier à deux certificats : deux lignes, chacune sa page', [L(rv, 'L3-1').pages, L(rv, 'L3-2').pages, L(rv, 'L3-1').lignes_fichier], [[1], [2], 2]);
  eq('doublon avec le référentiel : signalé sur la ligne', [!!L(rv, 'L3-2').doublon, L(rv, 'L3-2').etat], [true, 'a_revoir']);
  eq('personne sortie : signalée ; date « 14 mars » non lue', [L(rv, 'L5-1').salarie.sortie, L(rv, 'L5-1').salarie.etat, L(rv, 'L5-1').valeurs.date_obtention.cadre, L(rv, 'L5-1').valeurs.titulaire.cadre], [true, 'a_choisir', 'non_lu', 'douteux']);
  check('la revue ne sert ni chemin de stockage ni lecture brute', JSON.stringify(rv.body).indexOf('certificats-lots/') < 0 && JSON.stringify(rv.body).indexOf('"lectures"') < 0);
  eq('rien dans le référentiel avant « Confirmer »', [m.ecritures(), Object.keys(m.blobs).filter(function (k) { return /^certifications\//.test(k); }).length], [0, 0]);
  var pg = await get(m, { lot_id: lot, ligne: 'L3-2', quoi: 'page' });
  eq('aperçu : la page du certificat, pas le fichier entier', [pg.status, pg.binaire.octets.toString(), pg.binaire.mime], [200, 'lot:2', 'application/pdf']);

  console.log('\n=== Route : confirmer ===');
  var c0 = await post(m, { action: 'confirmer', lot_id: lot, lignes: ['L3-1', 'L3-2', 'L5-1'] });
  eq('lignes à revoir : aucune écrite, motif nommé pour chacune', [c0.body.confirmation.faites, c0.body.confirmation.refusees.length, m.ecritures(), /choisir le salarié/.test(c0.body.confirmation.refusees[0].motif), /doublon/.test(c0.body.confirmation.refusees[1].motif)], [0, 3, 0, true, true]);
  var cs = await post(m, { action: 'confirmer_sures', lot_id: lot });
  eq('« Confirmer toutes les lignes sûres » : la seule ligne sûre', [cs.body.confirmation.faites, m.ecritures(), L(cs, 'L1-1').etat], [1, 1, 'confirmee']);
  var fc = m.fiches[m.fiches.length - 1];
  eq('fiche : attestation gardée, origine « lecture », qui et quand', [fc.source, fc.personne_cle, fc.personne_id, fc.personne_nom, fc.scan.blob, fc.confirme_par, fc.confirme_le, fc.origine.lecture, fc.origine.lot_id === lot], ['lecture', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', 'Salma Exemple', 'certifications/' + fc.id + '/1.pdf', 'utilisateur.test', '2026-12-22T10:00:00.000Z', true, true]);
  eq('l\'attestation est la page du certificat', m.blobs[fc.scan.blob].toString(), 'sure:1');
  await post(m, { action: 'confirmer_sures', lot_id: lot });
  eq('rejouer : une ligne déjà confirmée n\'est jamais refaite', m.ecritures(), 1);
  eq('corriger une ligne confirmée → 409', (await post(m, { action: 'corriger', lot_id: lot, ligne: 'L1-1', saisie: { intitule: 'x' } })).status, 409);
  eq('salarié inconnu de l\'annuaire → 409, rien posé', (await post(m, { action: 'corriger', lot_id: lot, ligne: 'L3-1', personne: { cle: 'zzzzzzzzzzzzzzzz' } })).status, 409);
  eq('date saisie illisible → 400', (await post(m, { action: 'corriger', lot_id: lot, ligne: 'L3-1', saisie: { date_validite: '31/12' } })).status, 400);
  var co = await post(m, { action: 'corriger', lot_id: lot, ligne: 'L3-1', personne: { cle: 'bbbbbbbbbbbbbbbb' }, saisie: { organisme: 'Institut Exemple' }, sans_fin: true });
  eq('corrigée : le nom et le statut viennent de l\'annuaire, pas du navigateur ; prête mais pas sûre', [L(co, 'L3-1').personne.nom, L(co, 'L3-1').etat, L(co, 'L3-1').sure, L(co, 'L3-1').sans_fin], ['Youssef Modele', 'prete', false, true]);
  var cs2 = await post(m, { action: 'confirmer_sures', lot_id: lot });
  eq('une ligne corrigée à la main n\'est pas prise par « lignes sûres »', [cs2.body.confirmation.faites, m.ecritures()], [0, 1]);
  var c1 = await post(m, { action: 'confirmer', lot_id: lot, lignes: ['L3-1'] });
  eq('confirmée à la main : fiche sans date de fin cochée par la personne', [c1.body.confirmation.faites, m.fiches[m.fiches.length - 1].sans_date_fin, m.fiches[m.fiches.length - 1].date_validite, m.fiches[m.fiches.length - 1].origine.cadres.organisme], [1, true, null, 'main']);
  var c2 = await post(m, { action: 'confirmer', lot_id: lot, lignes: ['L3-2'], doublons_acceptes: ['L3-2'] });
  eq('doublon « confirmer quand même » : écrit et tracé', [c2.body.confirmation.faites, m.fiches[m.fiches.length - 1].origine.doublon_accepte], [1, true]);
  var ec = await post(m, { action: 'ecarter', lot_id: lot, ligne: 'L5-1' });
  eq('écartée : comptée à part, non confirmable', [L(ec, 'L5-1').etat, ec.body.bilan.ecartes, (await post(m, { action: 'confirmer', lot_id: lot, lignes: ['L5-1'] })).body.confirmation.faites], ['ecartee', 1, 0]);
  eq('reprise : revient dans la revue', L(await post(m, { action: 'reprendre', lot_id: lot, ligne: 'L5-1' }), 'L5-1').etat, 'a_revoir');
  var cso = await post(m, { action: 'corriger', lot_id: lot, ligne: 'L5-1', personne: { cle: 'eeeeeeeeeeeeeeee' } });
  eq('personne sortie choisie à la main : possible, signalée', [L(cso, 'L5-1').salarie.etat, L(cso, 'L5-1').salarie.sortie], ['choisi', true]);

  console.log('\n=== Route : plusieurs certificats sur une page, recto verso, pages sans certificat ===');
  var m2 = monde(), lot2 = (await post(m2, { action: 'ouvrir' })).body.lot.id;
  await deposer(m2, lot2, 'deux.png', 'image/png', 'deux-sur-une-page'); await lireTout(m2, lot2, 1, 1);
  await deposer(m2, lot2, 'recto-verso.pdf', 'application/pdf', 'recto-verso|2'); await lireTout(m2, lot2, 2, 2);
  await deposer(m2, lot2, 'autre.pdf', 'application/pdf', 'autre|1'); await lireTout(m2, lot2, 3, 1);
  await deposer(m2, lot2, 'panne.pdf', 'application/pdf', 'panne|1'); var pn = await lireTout(m2, lot2, 4, 1);
  var rv2 = await get(m2, { lot_id: lot2 });
  eq('deux certificats sur la même page : deux lignes', [rv2.body.lignes.filter(function (x) { return x.fichier === 'deux.png'; }).length, L(rv2, 'L1-2').personne.nom], [2, 'Karim Essai']);
  eq('recto verso : une ligne, deux pages d\'attestation', L(rv2, 'L2-1').pages, [1, 2]);
  eq('page sans certificat et page en échec : nommées dans le bilan, aucune ligne inventée', [rv2.body.bilan.pages_sans_certificat, rv2.body.bilan.pages_en_echec, /lecture impossible/.test(pn.echec), rv2.body.bilan.certificats_lus], [1, 1, true, 3]);
  var cs3 = await post(m2, { action: 'confirmer_sures', lot_id: lot2 });
  eq('doublon À L\'INTÉRIEUR du lot : la seconde ligne identique ne passe pas en « sûres »', [cs3.body.confirmation.faites, m2.ecritures()], [3, 3]);
  eq('attestation recto verso : les deux pages', m2.blobs[m2.fiches.filter(function (f) { return f.intitule === 'CACES R489'; })[0].scan.blob].toString(), 'recto-verso:1+recto-verso:2');

  console.log('\n=== Route : annuaire illisible, lecture indisponible, stockage en panne, limites ===');
  var m3 = monde({ annuaireKO: true }), lot3 = (await post(m3, { action: 'ouvrir' })).body.lot.id;
  await deposer(m3, lot3, 'a.pdf', 'application/pdf', 'sure|1'); await lireTout(m3, lot3, 1, 1);
  var rv3 = await get(m3, { lot_id: lot3 });
  eq('PIÈGE annuaire illisible : dit avec sa raison, le certificat est lu, rien n\'est rattaché', [rv3.body.annuaire.illisible, L(rv3, 'L1-1').salarie.etat, L(rv3, 'L1-1').valeurs.intitule.cadre, L(rv3, 'L1-1').confirmable, rv3.body.bilan.surs], ['personnel illisible (raison rendue par RH)', 'annuaire_illisible', 'sur', false, 0]);
  eq('annuaire illisible : choisir par clé est refusé', (await post(m3, { action: 'corriger', lot_id: lot3, ligne: 'L1-1', personne: { cle: 'aaaaaaaaaaaaaaaa' } })).status, 409);
  var cm = await post(m3, { action: 'corriger', lot_id: lot3, ligne: 'L1-1', personne: { nom: 'Salma Exemple' } });
  eq('le nom se saisit à la main : confirmable, jamais sûre', [L(cm, 'L1-1').confirmable, L(cm, 'L1-1').sure, L(cm, 'L1-1').personne.cle], [true, false, undefined]);
  eq('confirmée par le nom : fiche sans lien d\'annuaire', [(await post(m3, { action: 'confirmer', lot_id: lot3, lignes: ['L1-1'] })).body.confirmation.faites, m3.fiches[0].personne_cle, m3.fiches[0].personne_nom], [1, null, 'Salma Exemple']);
  var m4 = monde({ sansLecture: true }), lot4 = (await post(m4, { action: 'ouvrir' })).body.lot.id;
  await deposer(m4, lot4, 'a.pdf', 'application/pdf', 'sure|1');
  var ind = await post(m4, { action: 'page', lot_id: lot4, fichier: 1, page: 1 });
  eq('PIÈGE lecture indisponible : dite, aucune page marquée lue, aucune ligne', [ind.body.lecture_indisponible, m4.lots[lot4].fichiers[0].lues, m4.lots[lot4].lignes.length, (await get(m4, { lot_id: lot4 })).body.lecture_disponible], [true, 0, 0, false]);
  var m5 = monde({ blobKO: true }), lot5 = (await post(m5, { action: 'ouvrir' })).body.lot.id;
  await deposer(m5, lot5, 'a.pdf', 'application/pdf', 'sure|1'); await lireTout(m5, lot5, 1, 1);
  var ko = null; try { await post(m5, { action: 'confirmer_sures', lot_id: lot5 }); } catch (e) { ko = e; }
  eq('lot interrompu (stockage en panne) : aucune fiche sans attestation, ligne non marquée', [!!ko, m5.ecritures(), !!m5.lots[lot5].lignes[0].fait], [true, 0, false]);
  var m6 = monde({ params: { certificats_lot_max_fichiers: 1, certificats_fichier_max_mo: 1 } }), lot6 = (await post(m6, { action: 'ouvrir' })).body.lot.id;
  eq('limites en paramètres : trop lourd refusé, puis lot complet', [/la limite est de 1 Mo/.test((await deposer(m6, lot6, 'gros.pdf', 'application/pdf', new Array(1024 * 1024 + 20).join('x'))).refuse), (await deposer(m6, lot6, 'a.pdf', 'application/pdf', 'sure|1')).pages, /1 fichiers au plus/.test((await deposer(m6, lot6, 'b.pdf', 'application/pdf', 'sure|1')).refuse)], [true, 1, true]);
  var dec = (await post(m6, { action: 'fichier', lot_id: lot6, nom_fichier: 'enorme.pdf', mime: 'application/pdf', taille_declaree: 30 * 1024 * 1024, contenu: '' })).body;
  eq('fichier arrêté par le navigateur (déclaré sans contenu) : refusé avec sa raison, compté dans le lot, rien de stocké', [/trop lourd : 30 Mo/.test(dec.refuse), m6.lots[lot6].fichiers.filter(function (x) { return x.refuse; }).length, Object.keys(m6.blobs).length], [true, 3, 1]);
  eq('fichier déclaré sans contenu et sans motif de refus : « non transmis », jamais accepté vide', /fichier (vide|non transmis)/.test((await post(monde().deps ? m3 : m3, { action: 'fichier', lot_id: lot3, nom_fichier: 'vide.pdf', mime: 'application/pdf', contenu: '' })).body.refuse), true);
  eq('lot inconnu → 404 ; action inconnue → 400', [(await get(m6, { lot_id: 'x' })).status, (await post(m6, { action: 'detruire', lot_id: lot6 })).status], [404, 400]);

  console.log('\n=== Relecture des lots : nombres seulement ===');
  var ll = await get(m, { quoi: 'lots' });
  eq('liste des lots : un lot, ses nombres', [ll.status, ll.body.nombre, ll.body.lots[0].fichiers_deposes, ll.body.lots[0].fichiers_refuses, ll.body.lots[0].certificats_lus, ll.body.lots[0].confirmes, ll.body.lots[0].pages], [200, 1, 5, 2, 4, 3, 4]);
  check('liste des lots : ni nom, ni intitulé, ni nom de fichier, ni identifiant', !/Exemple|Modele|Essai|Fictive|Habilitation|Travail|\.pdf|\.jpg|lotcert_/.test(JSON.stringify(ll.body)), JSON.stringify(ll.body).slice(0, 200));
  eq('liste vide : zéro dit', (await get(monde(), { quoi: 'lots' })).body.nombre, 0);

  console.log('\n=== Rien de lu n\'est journalisé ===');
  var fs = require('fs'), path = require('path');
  ['api/etude/certifs-import.js', 'api/lib/ocr-certificat.js'].forEach(function (f) { check(f + ' : aucune journalisation', !/console\.(log|error|warn)|context\.log/.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))); });

  console.log('\n---------------------------------------------------------------');
  if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' échecs -> ' + fails.join(' | ')); process.exit(1); }
  console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0);
})().catch(function (e) { console.log('ERREUR ' + e.stack); process.exit(1); });
