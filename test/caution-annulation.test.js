/* =========================================================================
 * GATE — Annulation tracée d'une caution (décision 011 du 21/12/2026) : plus de suppression en un clic.
 * EXÉCUTE la route api/cautions/annulation.js sur une fausse base :
 *  - motif obligatoire (refus nommé, rien d'écrit) ; caution inconnue → 404 ;
 *  - annuler : l'archive est écrite AVANT que la fiche quitte mp_cautions, elle porte la fiche entière, le motif, qui et quand ;
 *    les décomptes rattachés sont détachés et notés ; les autres cautions ne sont pas touchées ;
 *  - rétablir : la fiche revient identique (plus la trace), les décomptes restés libres sont rattachés, l'archive passe « rétablie » ;
 *    un second rétablissement est refusé ;
 *  - la route générique de données refuse DELETE sur mp_cautions (lu dans api/index.js) ; l'écran n'appelle plus deleteItem('cautions').
 * Lancer : node test/caution-annulation.test.js   (exit 0 = vert, 1 = rouge)
 * ========================================================================= */
'use strict';
var A = require('../api/cautions/annulation.js');
var fs = require('fs'), path = require('path');
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function eq(name, a, b) { var sa = JSON.stringify(a), sb = JSON.stringify(b); check(name, sa === sb, sa + ' != ' + sb); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

function fauxDb(data) {
  var journal = [];
  var stores = {}; Object.keys(data).forEach(function (k) { stores[k] = {}; data[k].forEach(function (d) { stores[k][d.id] = clone(d); }); });
  function st(n) { if (!stores[n]) stores[n] = {}; return stores[n]; }
  return { journal: journal, stores: stores, container: function (nom) { return {
    item: function (id) { return {
      read: function () { return Promise.resolve({ resource: st(nom)[id] ? clone(st(nom)[id]) : null }); },
      delete: function () { journal.push('delete ' + nom + ' ' + id); delete st(nom)[id]; return Promise.resolve({}); } }; },
    items: {
      upsert: function (d) { journal.push('upsert ' + nom + ' ' + d.id + (d.statut ? ' ' + d.statut : '')); st(nom)[d.id] = clone(d); return Promise.resolve({ resource: d }); },
      query: function (q) { return { fetchAll: function () { var docs = Object.keys(st(nom)).map(function (k) { return clone(st(nom)[k]); }); var p = q && q.parameters ? q.parameters[0].value : null; if (p) docs = docs.filter(function (d) { return d.marcheId === p; }); if (typeof q === 'string' && /statut = 'annulee'/.test(q)) docs = docs.filter(function (d) { return d.statut === 'annulee'; }); return Promise.resolve({ resources: docs }); } }; }
    } }; } };
}
var NOW = Date.parse('2026-12-21T21:00:00Z');
var C1 = { id: 'c_1', marcheId: 'm_1', type: 'retenue_garantie', num: 'RG-1', referenceBanque: 'REF-BANQUE-1', banque: 'BANQUE TEST', montant: 50000, statut: 'active', acte: { blob: 'actes/x.pdf' }, _etag: 'abc' };
var C2 = { id: 'c_2', marcheId: 'm_1', type: 'bonne_execution', num: 'BE-2', banque: 'BANQUE TEST', montant: 10000, statut: 'active' };
var P1 = { id: 'p_1', marcheId: 'm_1', numero: 'D1', caution_rg_id: 'c_1' }, P2 = { id: 'p_2', marcheId: 'm_1', numero: 'D2', caution_rg_id: null };
function deps(db, user) { var appels = []; return { appels: appels, db: db, user: user === undefined ? { userDetails: 'testeur' } : user, now: NOW, apresChangement: function (m) { appels.push(m); return Promise.resolve('en_cours'); } }; }
function post(body) { return { method: 'POST', body: body }; }

(async function () {
  console.log('\n=== 1. Refus : rien d\'écrit ===');
  var db = fauxDb({ mp_cautions: [C1, C2], mp_paiements: [P1, P2], mp_cautions_annulees: [] });
  var r = await A.traiter(post({ action: 'annuler', cautionId: 'c_1', marcheId: 'm_1', motif: '  ' }), deps(db));
  check('motif vide → 400 nommé, aucune écriture', r.status === 400 && /Motif/.test(r.body.error) && db.journal.length === 0, JSON.stringify(db.journal));
  r = await A.traiter(post({ action: 'annuler', cautionId: 'c_1', marcheId: 'm_1', motif: 'abc' }), deps(db));
  check('motif trop court → 400', r.status === 400 && db.journal.length === 0);
  r = await A.traiter(post({ action: 'annuler', cautionId: 'inconnue', marcheId: 'm_1', motif: 'saisie en double' }), deps(db));
  check('caution inconnue → 404, aucune écriture', r.status === 404 && db.journal.length === 0);
  r = await A.traiter(post({ action: 'annuler', cautionId: 'c_1', marcheId: 'm_1', motif: 'saisie en double' }), deps(db, null));
  eq('sans principal → 401', r.status, 401);
  r = await A.traiter({ method: 'GET', body: {} }, deps(db));
  eq('GET → 405', r.status, 405);
  r = await A.traiter(post({ action: 'supprimer', marcheId: 'm_1' }), deps(db));
  eq('action inconnue → 400', r.status, 400);

  console.log('\n=== 2. Annuler ===');
  var d = deps(db);
  r = await A.traiter(post({ action: 'annuler', cautionId: 'c_1', marcheId: 'm_1', motif: 'saisie en double' }), d);
  check('200, libellé humain (référence banque), archive créée', r.status === 200 && r.body.ok && r.body.caution === 'REF-BANQUE-1' && !!r.body.archiveId && r.body.paiements_detaches === 1, JSON.stringify(r.body));
  var iArch = db.journal.findIndex(function (l) { return /^upsert mp_cautions_annulees/.test(l); }), iDel = db.journal.findIndex(function (l) { return /^delete mp_cautions c_1/.test(l); });
  check('ordre : archive écrite AVANT le retrait de la fiche', iArch >= 0 && iDel > iArch, db.journal.join(' | '));
  var arch = db.stores.mp_cautions_annulees[r.body.archiveId];
  check('archive : fiche entière (sans champs système), motif, qui, quand, statut annulee', arch && arch.statut === 'annulee' && arch.caution.montant === 50000 && arch.caution.acte.blob === 'actes/x.pdf' && arch.caution._etag === undefined && arch.motif === 'saisie en double' && arch.annulee_par === 'testeur' && arch.annulee_le === new Date(NOW).toISOString(), JSON.stringify(arch));
  check('la fiche a quitté mp_cautions ; l\'autre caution est intacte', !db.stores.mp_cautions.c_1 && JSON.stringify(db.stores.mp_cautions.c_2) === JSON.stringify(C2));
  check('décompte détaché et noté ; l\'autre décompte intact', db.stores.mp_paiements.p_1.caution_rg_id === null && arch.paiements_detaches.join() === 'p_1' && db.stores.mp_paiements.p_2.caution_rg_id === null);
  eq('statut du marché recalculé une fois', d.appels, ['m_1']);
  check('la réponse ne porte ni identifiant de caution ni chemin de pièce', JSON.stringify(r.body).indexOf('c_1"') < 0 || /ann_c_1/.test(r.body.archiveId) && JSON.stringify(r.body).indexOf('actes/') < 0);
  var l = await A.traiter(post({ action: 'lister' }), deps(db));
  check('lister : 1 annulée avec libellé, motif, qui, quand', l.status === 200 && l.body.annulees.length === 1 && l.body.annulees[0].caution === 'REF-BANQUE-1' && l.body.annulees[0].motif === 'saisie en double');

  console.log('\n=== 3. Rétablir ===');
  var archiveId = r.body.archiveId;
  r = await A.traiter(post({ action: 'retablir', archiveId: archiveId, marcheId: 'm_1' }), deps(db));
  var revenue = db.stores.mp_cautions.c_1;
  check('200 ; la fiche revient avec ses champs d\'origine et la trace', r.status === 200 && revenue && revenue.montant === 50000 && revenue.statut === 'active' && revenue.acte.blob === 'actes/x.pdf' && revenue.retablissements.length === 1 && revenue.retablissements[0].motif === 'saisie en double' && revenue.retablissements[0].retablie_par === 'testeur', JSON.stringify(revenue));
  check('décompte rattaché ; archive « retablie »', db.stores.mp_paiements.p_1.caution_rg_id === 'c_1' && r.body.paiements_rattaches === 1 && db.stores.mp_cautions_annulees[archiveId].statut === 'retablie');
  r = await A.traiter(post({ action: 'retablir', archiveId: archiveId, marcheId: 'm_1' }), deps(db));
  eq('second rétablissement refusé', r.status, 409);
  r = await A.traiter(post({ action: 'retablir', archiveId: 'inconnue', marcheId: 'm_1' }), deps(db));
  eq('archive inconnue → 404', r.status, 404);
  l = await A.traiter(post({ action: 'lister' }), deps(db));
  eq('lister après rétablissement : 0', l.body.annulees.length, 0);

  console.log('\n=== 4. Plus de suppression directe ===');
  var src = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  var bloc = src.slice(src.indexOf('if (method === "DELETE" && id) {'), src.indexOf('if (method === "DELETE" && id) {') + 600);
  check('route générique : DELETE refusé (409) pour mp_cautions', /container === "mp_cautions"/.test(bloc) && /status: 409/.test(bloc));
  var html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  check('écran : plus aucun deleteItem(\'cautions\'', html.indexOf("deleteItem('cautions'") < 0);
  check('écran : l\'annulation passe par /api/caution-annulation avec un motif', /\/api\/caution-annulation/.test(html) && /action:'annuler'/.test(html) && /motif:motif/.test(html));

  console.log('\n---------------------------------------------------------------');
  if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' échecs -> ' + fails.join(' | ')); process.exit(1); }
  console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0);
})().catch(function (e) { console.log('ERREUR ' + e.stack); process.exit(1); });
