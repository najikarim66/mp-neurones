/* =========================================================================
 * GATE — Certifications des salariés lues chez RH pour le dossier de réponse (boîte MP messages 012 et 013, 22/12/2026).
 *
 * EXÉCUTE les règles pures (public/etude-calc.js) ET la route api/etude/certifs-rh.js avec un RH, une base et un stockage factices
 * (aucun réseau) sur une fixture PIÉGÉE :
 *  - RH illisible (503 PERSONNEL_ILLISIBLE, réponse sans liste, RH injoignable) n'est JAMAIS lu comme une liste vide ;
 *  - clé refusée ou absente → « liaison refusée », dit ;
 *  - une personne SORTIE n'est jamais proposée, et ne peut pas être jointe même si le navigateur envoie sa clé ;
 *  - états jugés à la date de dépôt de l'offre ; sans date de dépôt, jugés au jour, et la lecture le dit ;
 *  - « expire bientôt » suit le PARAMÈTRE (rappel du coffre), pas une valeur en dur ;
 *  - une expirée ne se joint pas sans confirmation écrite ; avec, elle est tracée (qui, quand) et son nom de pièce porte la mention ;
 *  - tout ou rien : un scan illisible chez RH → rien d'écrit sur l'étude ;
 *  - aucune copie de l'annuaire : l'étude ne porte que les attestations jointes ; la clé d'échange ne sort dans aucune réponse.
 * Lancer : node test/certifications-rh.test.js   (exit 0 = vert, 1 = rouge)
 * ========================================================================= */
'use strict';
var M = require('../public/etude-calc.js');
var R = require('../api/etude/certifs-rh.js');

var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function eq(name, a, b) { var sa = JSON.stringify(a), sb = JSON.stringify(b); check(name, sa === sb, sa + ' != ' + sb); }

var P1 = 'a1a1a1a1a1a1a1a1', P2 = 'b2b2b2b2b2b2b2b2', P3 = 'c3c3c3c3c3c3c3c3', P4 = 'd4d4d4d4d4d4d4d4', PS = 'e5e5e5e5e5e5e5e5';
var C1 = '1111111111111111', C2 = '2222222222222222', C3 = '3333333333333333', C4 = '4444444444444444', C5 = '5555555555555555', C6 = '6666666666666666';
function reponseRH() {
  return { lu_le: '2026-12-22T09:00:00.000Z', illisibles: [{ source: 'certification de la personne x', raison: 'certification sans intitulé' }], personnes: [
    { cle: P1, prenom: 'Salma', nom: 'Exemple', poste: 'Ingénieure courants faibles', statut: 'actif', certifications: [
      { cle: C1, intitule: 'Habilitation électrique B2V', organisme: 'Organisme Exemple Formation', obtenue_le: '2025-03-14', valide_jusqu_au: '2028-03-13', scan: true },
      { cle: C2, intitule: 'Fibre optique — niveau 2', organisme: 'Institut Exemple', obtenue_le: '2024-02-02', valide_jusqu_au: '2027-02-01', scan: true }] },
    { cle: P2, prenom: 'Youssef', nom: 'Exemple', poste: 'Chef de chantier', statut: 'actif', certifications: [
      { cle: C3, intitule: 'Travail en hauteur', organisme: 'Organisme Exemple Formation', obtenue_le: '2023-11-10', valide_jusqu_au: '2026-11-09', scan: true },
      { cle: C4, intitule: 'Chef de projet certifié', organisme: 'Institut Exemple', obtenue_le: '2022-06-20', valide_jusqu_au: null, scan: true }] },
    { cle: P3, prenom: 'Karim', nom: 'Exemple', poste: 'Technicien réseau', statut: 'actif', certifications: [
      { cle: C5, intitule: 'Certification réseau — associé', organisme: 'Éditeur Exemple', obtenue_le: '2025-09-05', valide_jusqu_au: '2028-09-04', scan: false }] },
    { cle: P4, prenom: 'Nadia', nom: 'Exemple', poste: null, statut: 'actif', certifications: [] },
    /* PIÈGE : une personne sortie, avec une certification valide et son scan. */
    { cle: PS, prenom: 'Ancien', nom: 'Salarié', poste: 'Technicien', statut: 'sorti', certifications: [
      { cle: C6, intitule: 'Habilitation électrique B1V', organisme: 'Organisme Exemple Formation', obtenue_le: '2025-01-01', valide_jusqu_au: '2029-01-01', scan: true }] }] };
}
var CLE_SECRETE = 'cle-d-echange-de-la-fixture-jamais-servie';
function monde(o) {
  o = o || {};
  var etude = { id: 'etude-1', veilleId: 'veille-1', ref: 'AO 40/2026', statut: 'prete' }, blobs = {}, ecritures = 0, appels = [];
  var deps = {
    par: 'utilisateur.test', maintenant: function () { return '2026-12-22T10:00:00.000Z'; },
    appelRH: function (action, query) {
      appels.push(action);
      if (o.injoignable) return Promise.reject(new Error('RH injoignable'));
      if (action === 'mp-certifications') return Promise.resolve(o.liste || { status: 200, body: reponseRH() });
      if (o.scanKO && query.certification === o.scanKO) return Promise.resolve({ status: 503, body: { code: 'SCAN_ILLISIBLE', error: 'x' } });
      if (query.certification === C5) return Promise.resolve({ status: 404, body: { code: 'SCAN_ABSENT' } });
      return Promise.resolve({ status: 200, body: { media_type: 'application/pdf', nom: 'attestation-' + query.certification + '.pdf', contenu: Buffer.from('PDF ' + query.certification).toString('base64') } });
    },
    lireEtude: function (id) { return Promise.resolve(id === etude.id ? etude : null); },
    ecrireEtude: function (e) { ecritures++; etude = JSON.parse(JSON.stringify(e)); return Promise.resolve(); },
    dateDepot: function () { return Promise.resolve(o.sansDepot ? null : '2027-01-12'); },
    jours: function () { return Promise.resolve(o.jours == null ? 30 : o.jours); },
    ecrireScan: function (nom, octets) { blobs[nom] = octets; return Promise.resolve(); }
  };
  return { deps: deps, etude: function () { return etude; }, blobs: blobs, ecritures: function () { return ecritures; }, appels: appels };
}
function get(m, q) { return R.traiter({ method: 'GET', query: Object.assign({ etudeId: 'etude-1', veilleId: 'veille-1' }, q || {}) }, m.deps); }
function post(m, b) { return R.traiter({ method: 'POST', body: Object.assign({ etudeId: 'etude-1', veilleId: 'veille-1' }, b) }, m.deps); }

(async function () {
  console.log('=== Règles pures : états ===');
  eq('valide à la date de dépôt', M.etatCertifRH({ valide_jusqu_au: '2028-03-13' }, '2027-01-12', '2026-12-22', 30).cle, 'valide');
  var b = M.etatCertifRH({ valide_jusqu_au: '2027-02-01' }, '2027-01-12', '2026-12-22', 30);
  eq('expire bientôt : 20 jours après le dépôt', [b.cle, b.detail], ['bientot', 'le 01/02/2027, 20 jours après le dépôt']);
  eq('le seuil est un paramètre : 10 jours → valide', M.etatCertifRH({ valide_jusqu_au: '2027-02-01' }, '2027-01-12', '2026-12-22', 10).cle, 'valide');
  eq('expirée avant ce jour', M.etatCertifRH({ valide_jusqu_au: '2026-11-09' }, '2027-01-12', '2026-12-22', 30).detail, 'depuis le 09/11/2026');
  var av = M.etatCertifRH({ valide_jusqu_au: '2027-01-05' }, '2027-01-12', '2026-12-22', 30);
  eq('valide ce jour mais expirée AVANT le dépôt → expirée, dit', [av.cle, av.detail], ['expiree', 'le 05/01/2027, avant le dépôt du 12/01/2027']);
  eq('la même, sans date de dépôt → jugée au jour : expire bientôt', M.etatCertifRH({ valide_jusqu_au: '2027-01-05' }, null, '2026-12-22', 30).cle, 'bientot');
  eq('sans date de fin = un état, pas un manque', M.etatCertifRH({ valide_jusqu_au: null }, '2027-01-12', '2026-12-22', 30).cle, 'sans_fin');
  eq('date de fin illisible : dite, jamais lue comme valide', M.etatCertifRH({ valide_jusqu_au: 'bientôt' }, '2027-01-12', '2026-12-22', 30).cle, 'illisible');

  console.log('\n=== Règles pures : lecture ===');
  var L = M.lectureCertifsRH(reponseRH(), { dateDepot: '2027-01-12', aujourdhui: '2026-12-22', jours: 30 });
  eq('4 personnes actives proposées', L.nb_personnes, 4);
  check('la personne sortie n\'est pas proposée', !L.personnes.some(function (p) { return p.cle === PS || /Ancien/.test(p.nom); }));
  eq('elle est comptée à part', L.sorties_ecartees, 1);
  eq('5 certifications (celles de la sortie exclues)', L.nb_certifications, 5);
  eq('illisibles de RH comptés', L.illisibles, 1);
  eq('base = dépôt', [L.base, L.date_reference], ['depot', '2027-01-12']);
  eq('sans dépôt : base = jour', M.lectureCertifsRH(reponseRH(), { dateDepot: null, aujourdhui: '2026-12-22' }).base, 'jour');
  check('réponse sans liste → illisible, pas une liste vide', !!M.lectureCertifsRH({ lu_le: 'x' }, {}).illisible && !M.lectureCertifsRH({ lu_le: 'x' }, {}).personnes);
  check('réponse nulle → illisible', !!M.lectureCertifsRH(null, {}).illisible);
  var nadia = L.personnes.filter(function (p) { return /Nadia/.test(p.nom); })[0];
  eq('personne sans certification : liste vide et fonction dite', [nadia.certifications.length, nadia.poste], [0, 'fonction non renseignée']);
  var karim = L.personnes.filter(function (p) { return /Karim/.test(p.nom); })[0];
  eq('attestation absente chez RH : non joignable', karim.certifications[0].joignable, false);

  console.log('\n=== Route : lecture ===');
  var m = monde(), r = await get(m);
  eq('GET 200', r.status, 200);
  eq('lecture servie, 4 personnes', r.body.lecture.nb_personnes, 4);
  check('aucune clé d\'échange ni en-tête dans la réponse', JSON.stringify(r.body).indexOf('secret') < 0 && JSON.stringify(r.body).indexOf(CLE_SECRETE) < 0);
  eq('la lecture n\'écrit rien', [m.ecritures(), Object.keys(m.blobs).length], [0, 0]);
  var mi = monde({ liste: { status: 503, body: { code: 'PERSONNEL_ILLISIBLE', error: 'x' } } }), ri = await get(mi);
  check('RH illisible → dit, aucune lecture, aucune liste', !!ri.body.illisible && !ri.body.lecture && !ri.body.personnes, JSON.stringify(ri.body));
  var mf = monde({ liste: { status: 200, body: { lu_le: 'x', personnes: null } } }), rf = await get(mf);
  check('forme inattendue → illisible', !!rf.body.illisible && !rf.body.lecture);
  var mj = monde({ injoignable: true }), rj = await get(mj);
  check('RH injoignable → illisible', !!rj.body.illisible && !rj.body.lecture);
  var mr = monde({ liste: { status: 401, body: { code: 'CLE_ECHANGE_REFUSEE' } } }), rr = await get(mr);
  check('clé refusée → liaison refusée', !!rr.body.refusee && !rr.body.lecture);
  var ma = monde({ liste: { status: 503, body: { code: 'CLE_ECHANGE_ABSENTE' } } }), ra = await get(ma);
  check('clé absente côté RH → liaison refusée', !!ra.body.refusee);
  var ms = monde({ sansDepot: true }), rs = await get(ms);
  eq('étude sans date de dépôt : jugée au jour, dit', [rs.body.lecture.base, rs.body.lecture.date_reference], ['jour', '2026-12-22']);
  var mp = monde({ jours: 10 }), rp = await get(mp);
  eq('le paramètre du coffre commande « expire bientôt »', rp.body.lecture.personnes.filter(function (p) { return /Salma/.test(p.nom); })[0].certifications.filter(function (c) { return c.cle === C2; })[0].etat.cle, 'valide');
  eq('étude inconnue → 404', (await R.traiter({ method: 'GET', query: { etudeId: 'x', veilleId: 'veille-1' } }, m.deps)).status, 404);

  console.log('\n=== Route : joindre ===');
  var m1 = monde(), j1 = await post(m1, { action: 'joindre', choix: [{ personne: P1, certification: C1 }, { personne: P1, certification: C2 }] });
  eq('deux attestations valides jointes', [j1.status, j1.body.jointes.length], [200, 2]);
  eq('copiées dans le stockage de l\'étude', Object.keys(m1.blobs).sort(), ['etude-1/certifications-rh/' + P1 + '-' + C1 + '.pdf', 'etude-1/certifications-rh/' + P1 + '-' + C2 + '.pdf']);
  var cr = m1.etude().certifications_rh;
  eq('trace : qui, quand', [cr.par, cr.le, cr.jointes[0].jointe_par], ['utilisateur.test', '2026-12-22T10:00:00.000Z', 'utilisateur.test']);
  check('aucune copie de l\'annuaire sur l\'étude (ni les autres personnes, ni la liste)', JSON.stringify(m1.etude()).indexOf('Youssef') < 0 && JSON.stringify(m1.etude()).indexOf('Karim') < 0 && !m1.etude().certifications_rh.personnes);
  eq('nom de pièce lisible', j1.body.jointes[0].nom, 'Certificat - Salma Exemple - Habilitation électrique B2V.pdf');

  var m2 = monde(), j2 = await post(m2, { action: 'joindre', choix: [{ personne: P2, certification: C3 }] });
  eq('expirée sans confirmation écrite → 409, rien d\'écrit', [j2.status, m2.ecritures(), Object.keys(m2.blobs).length], [409, 0, 0]);
  var j2b = await post(m2, { action: 'joindre', choix: [{ personne: P2, certification: C3, confirmation: 'oui' }] });
  eq('confirmation trop courte → 409', j2b.status, 409);
  var j2c = await post(m2, { action: 'joindre', choix: [{ personne: P2, certification: C3, confirmation: 'Jointe à la demande du maître d\'ouvrage, renouvellement en cours.' }, { personne: P2, certification: C4 }] });
  eq('expirée avec confirmation écrite → jointe', [j2c.status, j2c.body.jointes.length], [200, 2]);
  var je = m2.etude().certifications_rh.jointes.filter(function (x) { return x.certification_cle === C3; })[0];
  eq('confirmation tracée (texte, qui, quand)', je.confirmation, { texte: 'Jointe à la demande du maître d\'ouvrage, renouvellement en cours.', par: 'utilisateur.test', le: '2026-12-22T10:00:00.000Z' });
  eq('mention d\'expiration sur la pièce', M.nomPieceCertifRH(je), 'Certificat - Youssef Exemple - Travail en hauteur (expirée le 09-11-2026).pdf');
  eq('la non expirée ne porte ni mention ni confirmation', [m2.etude().certifications_rh.jointes.filter(function (x) { return x.certification_cle === C4; })[0].mention, m2.etude().certifications_rh.jointes.filter(function (x) { return x.certification_cle === C4; })[0].confirmation], [null, null]);

  var m3 = monde(), j3 = await post(m3, { action: 'joindre', choix: [{ personne: PS, certification: C6 }] });
  eq('PIÈGE : personne sortie envoyée par le navigateur → refusée, rien d\'écrit', [j3.status, m3.ecritures(), Object.keys(m3.blobs).length], [409, 0, 0]);
  var m4 = monde(), j4 = await post(m4, { action: 'joindre', choix: [{ personne: P3, certification: C5 }] });
  eq('attestation absente chez RH → refusée', [j4.status, m4.ecritures()], [409, 0]);
  var m5 = monde({ scanKO: C2 }), j5 = await post(m5, { action: 'joindre', choix: [{ personne: P1, certification: C1 }, { personne: P1, certification: C2 }] });
  eq('tout ou rien : un scan illisible → l\'étude n\'est pas écrite', [j5.status, m5.ecritures(), !!m5.etude().certifications_rh], [502, 0, false]);
  var m6 = monde({ liste: { status: 503, body: { code: 'PERSONNEL_ILLISIBLE' } } }), j6 = await post(m6, { action: 'joindre', choix: [{ personne: P1, certification: C1 }] });
  eq('RH illisible au moment de joindre → rien de joint', [j6.status, m6.ecritures()], [409, 0]);
  eq('aucune case cochée → 400', (await post(monde(), { action: 'joindre', choix: [] })).status, 400);
  eq('action inconnue → 400', (await post(monde(), { action: 'supprimer' })).status, 400);

  console.log('\n=== Route : ne rien joindre, scan ===');
  var rt = await post(m1, { action: 'retirer' });
  eq('retirer : liste vide, tracé avec le nombre retiré', [rt.status, m1.etude().certifications_rh.jointes.length, m1.etude().certifications_rh.retire.nombre, m1.etude().certifications_rh.retire.par], [200, 0, 2, 'utilisateur.test']);
  var sc = await get(m1, { quoi: 'scan', personne: P1, certification: C1 });
  eq('scan servi en contenu', [sc.status, sc.binaire.mime, sc.binaire.octets.toString()], [200, 'application/pdf', 'PDF ' + C1]);
  eq('scan absent → 404 dit', [(await get(m1, { quoi: 'scan', personne: P3, certification: C5 })).status, (await get(m1, { quoi: 'scan', personne: P3, certification: C5 })).body.error], [404, 'Attestation absente chez RH']);
  eq('clés mal formées → 400', (await get(m1, { quoi: 'scan', personne: '../x', certification: C1 })).status, 400);

  console.log('\n=== Appel réel : la clé ne sort pas ===');
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'api', 'etude', 'certifs-rh.js'), 'utf8');
  check('aucune journalisation dans le module', !/console\.(log|error|warn)|context\.log/.test(src));
  var avant = process.env.MP_RELANCE_HEBDO_SECRET; delete process.env.MP_RELANCE_HEBDO_SECRET;
  eq('sans clé posée côté MP : refus nommé, aucun appel', (await R.appelRHParDefaut('mp-certifications', {})).body.code, 'CLE_ECHANGE_ABSENTE_MP');
  if (avant !== undefined) process.env.MP_RELANCE_HEBDO_SECRET = avant;
  check('refus côté MP → liaison refusée', !!R.refusRH({ status: 503, body: { code: 'CLE_ECHANGE_ABSENTE_MP' } }).refusee);

  console.log('\n---------------------------------------------------------------');
  if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' échecs -> ' + fails.join(' | ')); process.exit(1); }
  console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0);
})().catch(function (e) { console.log('ERREUR ' + e.stack); process.exit(1); });
