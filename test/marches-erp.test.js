/* =========================================================================
 * GATE — GET /api/marches-erp : les marchés et contrats de MP lus par l'ERP (boîte MP message 006, 21/12/2026).
 *
 * EXÉCUTE la règle pure (api/erp/marches.js) et la route (api/erp/route.js) sur une fausse base :
 *  - refus 401 SANS corps sans la clé, avec une mauvaise clé, ou si le secret attendu est vide (jamais de fail-open) ;
 *  - liste = marchés et contrats en cours d'exécution seulement (terminé, résilié exclus), forme à la lettre ;
 *  - fiche : forme à la lettre, montants présents (matière de la facture), ce que MP ne détient pas est « non renseigné » et listé,
 *    bordereau absent dit, dates de commencement/notification avec leur origine, une proposition non confirmée ne sort jamais ;
 *  - source illisible dite, jamais comptée vide.
 * Lancer : node test/marches-erp.test.js   (exit 0 = vert, 1 = rouge)
 * ========================================================================= */
'use strict';
var E = require('../api/erp/marches.js');
var R = require('../api/erp/route.js');
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function eq(name, a, b) { var sa = JSON.stringify(a), sb = JSON.stringify(b); check(name, sa === sb, sa + ' != ' + sb); }

var NOW = Date.parse('2026-12-21T17:00:00Z');
var M1 = { id: 'm_1', ref: '18/2026', titre: 'Maintenance des équipements', objet: 'Maintenance préventive et curative', maitre_ouvrage: 'Commune de Test', type: 'services', statut: 'en_cours', montant: 240000, garantie: 10,
  date_attribution: '2026-11-20', date_notification: '2026-12-01', date_notification_source: 'lettre de notification réf. DAF/0457 du 2026-12-01',
  date_commencement: '2026-12-15', date_commencement_source: 'ordre de service n° 01 du 2026-12-10', delai_execution: 365, duree_mois: 12, reconduction_tacite: true, preavis_denonciation_jours: 60,
  os_pieces: [{ id: 'os_x', statut: 'propose', lecture: { date_commencement: '2027-01-01' } }], ordres_service: [] };
var M2 = { id: 'm_2', ref: '40/2024', titre: 'Travaux', maitre_ouvrage: 'Office de Test', type: 'travaux', statut: 'en_cours', montant: 1000000, garantie: 5, date_commencement: '2025-01-10', delai_execution: 300 };
var M3 = { id: 'm_3', ref: '12/2023', titre: 'Fini', maitre_ouvrage: 'X', type: 'fournitures', statut: 'termine', montant: 5 };
var BORD = { id: 'b_1', marcheId: 'm_1', postes: [{ num: '1', designation: 'Visite préventive trimestrielle', unite: 'u', quantite: 4, pu_initial: 15000 }, { num: '2', designation: 'Intervention curative', unite: 'h', quantite: 100, pu_initial: 600 }] };
var AVE = [{ marcheId: 'm_1', numero: '1', date_signature: '2026-12-20', objet: 'Prolongation', montant_ht: 12000, delai_supplementaire_jours: 30 }];
var CAU = [{ id: 'c_1', marcheId: 'm_1', type: 'bonne_execution', statut: 'active' }, { id: 'c_2', marcheId: 'm_1', type: 'retenue_garantie', statut: 'active' }];

console.log('\n=== 1. Résumé et liste ===');
var l = E.liste([M1, M2, M3], NOW);
eq('liste = en cours seulement, triée par référence', l.map(function (x) { return x.reference; }), ['18/2026', '40/2024']);
check('forme du résumé à la lettre', l.every(function (x) { return Object.keys(x).sort().join(',') === E.FORME_RESUME.slice().sort().join(','); }), JSON.stringify(Object.keys(l[0])));
eq('nature : contrat (durée de période) / marché', [l[0].nature, l[1].nature], ['contrat', 'marche']);
eq('commencement avec origine ; saisie historique dite « saisie »', [l[0].commencement, l[1].commencement], [{ date: '2026-12-15', origine: 'ordre de service n° 01 du 2026-12-10' }, { date: '2025-01-10', origine: 'saisie' }]);
eq('fin de période du contrat (12 mois − 1 jour)', l[0].fin_periode, '2027-12-14');

console.log('\n=== 2. Fiche ===');
var f = E.ficheMarche(M1, BORD, AVE, CAU, NOW);
check('forme de la fiche à la lettre', Object.keys(f).sort().join(',') === E.FORME_FICHE.slice().sort().join(','), JSON.stringify(Object.keys(f)));
eq('montant présent (matière de la facture), nature HT/TTC non renseignée et dite', [f.montant.valeur, f.montant.devise, /non renseign/.test(f.montant.nature)], [240000, 'MAD', true]);
eq('dates : notification et commencement avec origine', [f.dates.notification.origine.indexOf('lettre de notification') === 0, f.dates.commencement.date], [true, '2026-12-15']);
check('une proposition non confirmée ne sort jamais', JSON.stringify(f).indexOf('2027-01-01') < 0 && JSON.stringify(f).indexOf('os_x') < 0);
eq('fin d\'exécution avec l\'avenant (+30 j) ; dénonciation ; reconduction', [f.dates.fin_execution_calculee, f.dates.limite_denonciation, f.dates.reconduction_tacite], ['2028-01-14', '2027-10-15', true]);
eq('facturation : retenue de garantie connue, le reste non renseigné', [f.facturation.retenue_garantie_pct, f.facturation.periodicite, f.facturation.tva], [10, null, null]);
eq('bordereau détenu : postes (désignation, unité, quantité, prix unitaire)', f.bordereau, { detenu: true, postes: [{ numero: '1', designation: 'Visite préventive trimestrielle', unite: 'u', quantite: 4, prix_unitaire: 15000 }, { numero: '2', designation: 'Intervention curative', unite: 'h', quantite: 100, prix_unitaire: 600 }] });
eq('avenants et cautions comptées', [f.avenants.length, f.avenants[0].montant_ht, f.cautions], [1, 12000, { definitives: 1, retenues_garantie: 1 }]);
check('non_renseigne nomme ce que MP ne détient pas', f.non_renseigne.indexOf('cotraitants') >= 0 && f.non_renseigne.indexOf('facturation.periodicite') >= 0 && f.non_renseigne.indexOf('bordereau') < 0, JSON.stringify(f.non_renseigne));
var f2 = E.ficheMarche(M2, null, [], [], NOW);
check('fiche sans bordereau : dit, et listé ; sans notification ni durée : listés', !f2.bordereau.detenu && /non détenu/.test(f2.bordereau.raison) && f2.non_renseigne.indexOf('bordereau') >= 0 && f2.non_renseigne.indexOf('dates.notification') >= 0 && f2.non_renseigne.indexOf('dates.duree_mois') >= 0, JSON.stringify(f2.non_renseigne));
eq('fin de période sans durée : null avec raison', [f2.dates.fin_periode, f2.dates.fin_periode_raison], [null, 'durée de la période (mois) à renseigner']);

console.log('\n=== 3. Route : garde, liste, fiche, illisible ===');
function fauxDb(data, casse) {
  return { container: function (nom) { var docs = data[nom]; return {
    item: function (id) { return { read: function () { if (casse && casse[nom]) return Promise.reject(Object.assign(new Error('boom'), { code: 503 })); return Promise.resolve({ resource: (docs || []).filter(function (x) { return x.id === id; })[0] || null }); } }; },
    items: { query: function (q) { return { fetchAll: function () { if ((casse && casse[nom]) || !docs) return Promise.reject(Object.assign(new Error('introuvable'), { code: 404 })); var p = q && q.parameters ? q.parameters[0].value : null; return Promise.resolve({ resources: p ? docs.filter(function (d) { return d.marcheId === p; }) : docs }); } }; },
      upsert: function () { throw new Error('ECRITURE INTERDITE'); } }
  }; } };
}
var base = { mp_marches: [M1, M2, M3], mp_bordereau: [BORD], mp_avenants: AVE, mp_cautions: CAU };
var SECRET = 'cle-de-test';
(async function () {
  var r401 = await R.traiter({ method: 'GET', headers: {}, query: {} }, { db: fauxDb(base), secretAttendu: SECRET, now: NOW });
  check('sans en-tête → 401 sans corps', r401.status === 401 && r401.body === undefined && r401.headers === undefined);
  var r401b = await R.traiter({ method: 'GET', headers: { 'x-mp-relance-secret': 'mauvaise' }, query: {} }, { db: fauxDb(base), secretAttendu: SECRET, now: NOW });
  check('mauvaise clé → 401 sans corps', r401b.status === 401 && r401b.body === undefined);
  var r401c = await R.traiter({ method: 'GET', headers: { 'x-mp-relance-secret': '' }, query: {} }, { db: fauxDb(base), secretAttendu: '', now: NOW });
  check('secret attendu vide → 401 (jamais de fail-open)', r401c.status === 401);
  var rl = await R.traiter({ method: 'GET', headers: { 'x-mp-relance-secret': SECRET }, query: {} }, { db: fauxDb(base), secretAttendu: SECRET, now: NOW });
  check('liste : 200, no-store, forme valide, 2 en cours', rl.status === 200 && rl.headers['Cache-Control'] === 'no-store' && E.formeListeValide(rl.body) && rl.body.total === 2, JSON.stringify(rl.body).slice(0, 200));
  check('la clé n\'apparaît jamais dans la réponse', JSON.stringify(rl.body).indexOf(SECRET) < 0);
  var rf = await R.traiter({ method: 'GET', headers: { 'X-MP-Relance-Secret': SECRET }, query: { id: 'm_1' } }, { db: fauxDb(base), secretAttendu: SECRET, now: NOW });
  check('fiche : 200, forme valide, bordereau détenu, casse d\'en-tête tolérée', rf.status === 200 && E.formeFicheValide(rf.body) && rf.body.marche.bordereau.detenu === true && rf.body.illisibles.length === 0, JSON.stringify(rf.body).slice(0, 200));
  var r404 = await R.traiter({ method: 'GET', headers: { 'x-mp-relance-secret': SECRET }, query: { id: 'inconnu' } }, { db: fauxDb(base), secretAttendu: SECRET, now: NOW });
  eq('fiche inconnue → 404', r404.status, 404);
  var rIll = await R.traiter({ method: 'GET', headers: { 'x-mp-relance-secret': SECRET }, query: { id: 'm_1' } }, { db: fauxDb(base, { mp_bordereau: true }), secretAttendu: SECRET, now: NOW });
  check('bordereau illisible : dit dans illisibles, fiche servie, bordereau « non détenu » n\'est pas affirmé à tort', rIll.status === 200 && rIll.body.illisibles.length === 1 && rIll.body.illisibles[0].source === 'bordereau' && rIll.body.marche.bordereau.detenu === null && /illisible/.test(rIll.body.marche.bordereau.raison) && rIll.body.marche.non_renseigne.indexOf('bordereau') < 0, JSON.stringify(rIll.body.marche.bordereau));
  var rIll2 = await R.traiter({ method: 'GET', headers: { 'x-mp-relance-secret': SECRET }, query: {} }, { db: fauxDb({}), secretAttendu: SECRET, now: NOW });
  check('liste illisible : total null (jamais zéro), raison dite', rIll2.status === 200 && rIll2.body.total === null && rIll2.body.illisibles[0].source === 'marches');
  var r405 = await R.traiter({ method: 'POST', headers: { 'x-mp-relance-secret': SECRET }, query: {} }, { db: fauxDb(base), secretAttendu: SECRET, now: NOW });
  eq('POST → 405 (lecture seule)', r405.status, 405);

  console.log('\n=== 4. Montants : aucune réponse en cache, aucun montant dans les journaux (message 007) ===');
  check('liste et fiche servies avec Cache-Control: no-store', rl.headers['Cache-Control'] === 'no-store' && rf.headers['Cache-Control'] === 'no-store' && r404.headers['Cache-Control'] === 'no-store');
  var journal = [], oLog = console.log, oErr = console.error, oWarn = console.warn, oInfo = console.info;
  console.log = console.error = console.warn = console.info = function () { journal.push(Array.prototype.slice.call(arguments).join(' ')); };
  var rj1 = await R.traiter({ method: 'GET', headers: { 'x-mp-relance-secret': SECRET }, query: { id: 'm_1' } }, { db: fauxDb(base), secretAttendu: SECRET, now: NOW });
  var rj2 = await R.traiter({ method: 'GET', headers: { 'x-mp-relance-secret': SECRET }, query: {} }, { db: fauxDb(base), secretAttendu: SECRET, now: NOW });
  var rj3 = await R.traiter({ method: 'GET', headers: {}, query: { id: 'm_1' } }, { db: fauxDb(base), secretAttendu: SECRET, now: NOW });
  console.log = oLog; console.error = oErr; console.warn = oWarn; console.info = oInfo;
  check('la route n\'écrit RIEN dans les journaux (fiche, liste, refus)', journal.length === 0 && rj1.status === 200 && rj2.status === 200 && rj3.status === 401, JSON.stringify(journal).slice(0, 200));
  var fs = require('fs'), path = require('path');
  var srcRoute = fs.readFileSync(path.join(__dirname, '..', 'api', 'erp', 'route.js'), 'utf8'), srcRegle = fs.readFileSync(path.join(__dirname, '..', 'api', 'erp', 'marches.js'), 'utf8');
  check('aucun appel de journal dans api/erp/ (console.*, context.log)', !/console\.|context\.log/.test(srcRoute) && !/console\.|context\.log/.test(srcRegle));
  var srcIndex = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  var bloc = srcIndex.slice(srcIndex.indexOf('if (fn === "marchesErp")'), srcIndex.indexOf('// Route cockpit-synthese'));
  check('le point d\'entrée ne journalise que le message d\'erreur, jamais le corps', bloc.length > 0 && /context\.log\.error\("marchesErp error:", e\.message\)/.test(bloc) && !/log[^\n]*(body|corps|montant|fiche)/.test(bloc));

  console.log('\n---------------------------------------------------------------');
  if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' échecs -> ' + fails.join(' | ')); process.exit(1); }
  console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0);
})().catch(function (e) { console.log('ERREUR ' + e.stack); process.exit(1); });
