/* =========================================================================
 * GATE — Rubrique « à traiter », échéances d'un AO en étude, additif au DCE, courrier au DG (DG 20/12/2026).
 *  - dossier « prêt » seulement sans pièce à vérifier, expirée, à obtenir ni à compléter (bloquantes nommées) ;
 *  - rappels J-7 (inventaire des pièces), J-3 (pièces obligatoires manquantes), J-1 (revue finale), seuils en paramètre, pré-étude ignorée ;
 *  - additif : nouveaux / modifiés / retirés par nom de fichier, éléments de l'étude cités dans un fichier modifié marqués « à revoir » ;
 *  - « à traiter » = coffre (expirations, validité à renseigner) + pièces expirant avant un dépôt + échéances + additifs, une seule source ;
 *  - courrier au DG : un envoi par clé (journal), récapitulatif du coffre au plus une fois par semaine à contenu égal, texte et HTML nommés ;
 *  - chemin réel calculerATraiter (fausse base, aucun réseau) ; paramètres par défaut sans durée supposée.
 * Lancer : node test/etude-a-traiter.test.js
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }
var M, R;
try { M = require('../public/etude-calc.js'); R = require('../api/etude/routes.js'); }
catch (e) { check('modules présents', false, e.message); fin(); }

console.log('\n=== Dossier prêt / bloquantes ===');
var lignes = [{ piece: 'A', etat: 'jointe' }, { piece: 'B', etat: 'redige' }];
check('dossier prêt sans bloquante', M.dossierPret(lignes).pret === true);
var lignes2 = lignes.concat([{ piece: 'C', etat: 'a_verifier', motifs: ['validité à renseigner'] }, { piece: 'D', etat: 'expiree' }, { piece: 'E', etat: 'a_signer' }]);
var P = M.dossierPret(lignes2);
check('à vérifier, expirée, à signer bloquent (3 nommées, motif porté)', !P.pret && P.bloquantes.length === 3 && P.bloquantes[0].motifs[0] === 'validité à renseigner' && P.bloquantes[1].libelle === 'Expirée', JSON.stringify(P));
check('dossier sans ligne : pas prêt', M.dossierPret([]).pret === false);
check('compteurs : « à vérifier » compté à part et dans les exigées', M.compteursDossier(lignes2).a_verifier === 1 && M.compteursDossier(lignes2).exigees === 5);
check('état de ligne « À vérifier » défini, groupe propre', M.ETATS_LIGNE.a_verifier && M.ETATS_LIGNE.a_verifier.l === 'À vérifier' && M.ETATS_LIGNE.a_verifier.groupe === 'a_verifier');

console.log('\n=== Rappels d\'échéance J-7 / J-3 / J-1 ===');
var et = function (id, dl, lg) { return { veilleId: id, ref: 'AO ' + id, objet: 'o', date_limite: dl, heure_limite: '10:00', lignes: lg }; };
var auj = '2026-12-20';
var r7 = M.rappelsEcheance([et('a', '2026-12-26', lignes2)], auj, [7, 3, 1]);
check('J-6 → inventaire (seuil 7), titre nommé, toutes les pièces listées', r7.length === 1 && r7[0].niveau === 'inventaire' && r7[0].seuil === 7 && r7[0].jours === 6 && /^J-6 — inventaire des pièces — AO AO a$/.test(r7[0].titre) && r7[0].textes.length === 6, JSON.stringify(r7));
var r3 = M.rappelsEcheance([et('a', '2026-12-22', lignes2)], auj, [7, 3, 1]);
check('J-2 → pièces obligatoires manquantes (seuil 3) : les 3 bloquantes nommées', r3[0].niveau === 'obligatoires' && r3[0].seuil === 3 && r3[0].textes.length === 4 && /NON prêt : 3/.test(r3[0].textes[0]), JSON.stringify(r3));
var r1 = M.rappelsEcheance([et('a', '2026-12-20', lignes)], auj, [7, 3, 1]);
check('dépôt aujourd\'hui → revue finale, dossier prêt, heure de dépôt rappelée', r1[0].niveau === 'revue_finale' && r1[0].jours === 0 && r1[0].pret && /revue finale et dépôt avant 10:00/.test(r1[0].textes[0]) && /^Dépôt aujourd'hui/.test(r1[0].titre), JSON.stringify(r1));
check('J-8 : rien ; dépôt passé : rien ; pré-étude (sans dossier) : rien', M.rappelsEcheance([et('a', '2026-12-28', lignes)], auj).length === 0 && M.rappelsEcheance([et('a', '2026-12-19', lignes)], auj).length === 0 && M.rappelsEcheance([et('a', '2026-12-22', null)], auj).length === 0);
check('seuils en paramètre [2, 10] : J-6 inventaire (10), J-1 revue finale (2) ; défaut 7, 3, 1', M.rappelsEcheance([et('a', '2026-12-26', lignes)], auj, [2, 10])[0].seuil === 10 && M.rappelsEcheance([et('a', '2026-12-21', lignes)], auj, [2, 10])[0].niveau === 'revue_finale' && M.RAPPELS_AO_JOURS.join() === '7,3,1');
check('clé unique par AO et seuil', r7[0].cle === 'echeance:a:7' && r3[0].cle === 'echeance:a:3');

console.log('\n=== Message 040 (31/12/2026) : un rappel qui tombe un samedi ou un dimanche part le vendredi ===');
/* 18/12/2026 = vendredi, 19 = samedi, 20 = dimanche, 21 = lundi. */
var ven = '2026-12-18', jeu = '2026-12-17', lun = '2026-12-21';
var rap = function (dl, a, s) { return M.rappelsEcheance([et('a', dl, lignes2)], a, s || [7, 3, 1])[0] || null; };
check('repère du calendrier : le 18/12/2026 est bien un vendredi', new Date(ven + 'T00:00:00Z').getUTCDay() === 5);
var rs = rap('2026-12-26', ven);
check('J-7 un samedi (dépôt le 26) : part le vendredi, et le titre garde le nombre de jours réel (J-8)', rs && rs.seuil === 7 && rs.jours === 8 && /^J-8 — /.test(rs.titre), JSON.stringify(rs));
check('J-7 un dimanche (dépôt le 27) : part le vendredi (J-9)', rap('2026-12-27', ven) && rap('2026-12-27', ven).jours === 9);
check('J-7 un lundi (dépôt le 28) : rien le vendredi, rappel le lundi', rap('2026-12-28', ven) === null && rap('2026-12-28', lun).seuil === 7);
check('le jeudi n\'avance rien : J-7 du samedi pas encore parti', rap('2026-12-26', jeu) === null);
check('dépôt le mardi 22 : J-3 (samedi) part le vendredi, J-1 (lundi) reste au lundi', rap('2026-12-22', ven).seuil === 3 && rap('2026-12-22', lun).seuil === 1);
check('dépôt le lundi 21 : J-1 (dimanche) part le vendredi, en revue finale', rap('2026-12-21', ven).seuil === 1 && rap('2026-12-21', ven).niveau === 'revue_finale' && rap('2026-12-21', ven).jours === 3);

console.log('\n=== Message 040 : rappels d\'expiration d\'une pièce, une fois par pièce et par seuil ===');
var pc = function (val, x) { return [Object.assign({ id: 'p1', type: 'cnss', libelle: 'CNSS', versions: [{ v: 2, date_validite: val, date_validite_source: 'saisie' }] }, x || {})]; };
var rp = function (val, a, prem, suiv, x) { return M.rappelsExpiration(pc(val, x), a, prem == null ? 30 : prem, suiv === undefined ? [7, 3, 1] : suiv, {}); };
var mar = '2026-12-15'; /* mardi */
check('seuils par défaut : 30 puis 7, 3, 1', M.COFFRE_RAPPELS_SUIVANTS.join() === '7,3,1' && M.seuilsExpiration(30, null).join() === '30,7,3,1');
check('seuils réglés : réunis, triés, sans doublon ; liste vide = le premier rappel seul', M.seuilsExpiration(10, [5, 10, 2]).join() === '10,5,2' && M.seuilsExpiration(30, []).join() === '30');
check('seuils saisis à l\'écran : un nombre faux est REFUSÉ, jamais écarté en silence ; vide accepté', M.seuilsSaisis([1, 7, 3, 7], 0, 365).join() === '7,3,1' && M.seuilsSaisis([7, NaN], 0, 365) === null && M.seuilsSaisis([7, null], 0, 365) === null && M.seuilsSaisis([2.5], 0, 365) === null && M.seuilsSaisis([366], 0, 365) === null && M.seuilsSaisis([], 0, 365).length === 0);
check('31 jours un mardi : rien ; 30 jours : seuil 30 ; 8 jours : encore 30 ; 7, 3, 1 : leur seuil ; le jour même : 1', rp('2027-01-15', mar).length === 0 && [['2027-01-14', 30], ['2026-12-23', 30], ['2026-12-22', 7], ['2026-12-18', 3], ['2026-12-16', 1], ['2026-12-15', 1]].every(function (x) { var r = rp(x[0], mar); return r.length === 1 && r[0].seuil === x[1]; }));
check('pièce déjà expirée, archivée ou sans date : aucun rappel d\'expiration', rp('2026-12-14', mar).length === 0 && rp('2026-12-16', mar, 30, [7], { archive: true }).length === 0 && M.rappelsExpiration([{ id: 's', type: 'statuts', versions: [{ v: 1 }] }], mar, 30, [7], {}).length === 0);
check('week-end : 30 jours un samedi et 7 jours un dimanche partent le vendredi, avec les jours réels', rp('2027-01-18', ven)[0].seuil === 30 && rp('2027-01-18', ven)[0].jours === 31 && rp('2026-12-27', ven)[0].seuil === 7 && rp('2026-12-27', ven)[0].jours === 9);
check('week-end : 30 jours un lundi ne part pas le vendredi', rp('2027-01-20', ven).length === 0 && rp('2027-01-20', lun)[0].seuil === 30);
check('texte : pièce, date et jours restants, rien d\'autre', rp('2026-12-22', mar)[0].texte === 'CNSS expire le 22/12/2026, dans 7 jours : demander la nouvelle' && /, demain :/.test(rp('2026-12-16', mar)[0].texte) && /, aujourd'hui :/.test(rp('2026-12-15', mar)[0].texte), JSON.stringify(rp('2026-12-22', mar)));
/* Une vie entière : un passage par jour ouvré, du 01/11/2026 au lendemain de l'expiration ; combien de courriels, et quels jours ? */
function vie(val, docs) {
  var j = { envoyes: {} }, env = [];
  for (var d = '2026-11-02'; d <= M.ajouterJours(val, 1); d = M.ajouterJours(d, 1)) {
    var dow = new Date(d + 'T00:00:00Z').getUTCDay(); if (dow === 0 || dow === 6) continue;
    for (var p = 0; p < 2; p++) { /* deux passages par jour */
      var c = M.courrierDG(M.aTraiter({ coffre: docs || pc(val), etudes: [], aujourdhui: d, rappel_jours: 30, rappels_expiration: [7, 3, 1] }), j, { rappel_jours: 30 });
      if (c) { env.push([d, c.cles]); c.cles.forEach(function (k) { j.envoyes[k] = d; }); }
    }
  }
  return env;
}
var v1 = vie('2026-12-23'), exp1 = v1.filter(function (x) { return /^expiration:/.test(x[1][0]); });
check('PIÈGE vie entière (expire le mercredi 23/12) : 4 courriels et pas un de plus avant l\'expiration — 23/11, 16/12, 18/12 (J-3 tombe le dimanche), 22/12', exp1.map(function (x) { return x[0]; }).join() === '2026-11-23,2026-12-16,2026-12-18,2026-12-22' && v1.length === 5 && v1[4][0] === '2026-12-24', JSON.stringify(v1));
check('PIÈGE : aucun courriel un samedi ni un dimanche, aucune clé en double', (function () { var k = []; v1.forEach(function (x) { k = k.concat(x[1]); }); return k.length === k.filter(function (x, i) { return k.indexOf(x) === i; }).length; })());
check('nouvelle version ou date corrigée : ses propres rappels', rp('2026-12-22', mar)[0].cle !== M.rappelsExpiration([{ id: 'p1', type: 'cnss', versions: [{ v: 3, date_validite: '2026-12-22', date_validite_source: 'saisie' }] }], mar, 30, [7], {})[0].cle && rp('2026-12-22', mar)[0].cle !== rp('2026-12-21', mar)[0].cle);

console.log('\n=== Additif au DCE ===');
var anciens = [{ fichier: 'DCE/RC.pdf', taille: 100 }, { fichier: 'DCE/CPS.pdf', taille: 200 }, { fichier: 'DCE/Plan.dwg', taille: 300 }];
var nouveaux = [{ fichier: 'DCE v2/RC.pdf', taille: 100 }, { fichier: 'DCE v2/CPS.pdf', taille: 250 }, { fichier: 'DCE v2/Additif 1.pdf', taille: 50 }];
var ad = M.detecterAdditif(anciens, nouveaux);
check('1 nouveau, 1 modifié (CPS, taille), 1 retiré (plan) ; dossier racine différent ignoré', ad.change && ad.nouveaux.length === 1 && ad.modifies.length === 1 && ad.modifies[0].fichier === 'DCE v2/CPS.pdf' && ad.modifies[0].taille_avant === 200 && ad.retires.length === 1, JSON.stringify(ad));
check('même liste : aucun changement', M.detecterAdditif(anciens, anciens).change === false);
var res = { faits: { delai_execution: { valeur: '6 mois', sources: [{ fichier: 'DCE/CPS.pdf', page: 3, extrait: 'x' }] }, date_limite: { valeur: 'x', sources: [{ fichier: 'DCE/RC.pdf', extrait: 'y' }] } },
  clauses: [{ cle: 'penalites', sources: [{ fichier: 'DCE/CPS.pdf' }] }, { cle: 'reception', sources: [{ fichier: 'DCE/RC.pdf' }] }], pieces: [{ piece: 'Attestation CNSS', sources: [{ fichier: 'DCE/RC.pdf' }] }], jalons: [{ libelle: 'J1', sources: [{ fichier: 'DCE/CPS.pdf' }] }] };
var m = M.marquerARevoir(res, ad);
check('cités dans le CPS modifié → « à revoir » : fait délai, clause pénalités, jalon (3) ; ce qui vient du RC reste', m.nombre === 3 && res.faits.delai_execution.a_revoir === true && res.clauses[0].a_revoir === true && !res.clauses[1].a_revoir && !res.pieces[0].a_revoir && res.jalons[0].a_revoir === true && m.elements[0].section === 'faits', JSON.stringify(m));
check('marque retirée quand plus rien n\'est touché', M.marquerARevoir(res, { modifies: [], retires: [] }).nombre === 0 && !res.clauses[0].a_revoir);
check('texte de l\'additif nommé (nouveaux, modifiés, retirés, à revoir)', /1 nouveau\(x\) fichier\(s\) : DCE v2\/Additif 1.pdf ; 1 fichier\(s\) modifié\(s\) : DCE v2\/CPS.pdf ; 1 fichier\(s\) retiré\(s\) : DCE\/Plan.dwg ; 0 élément/.test(M.texteAdditif(ad)), M.texteAdditif(ad));

console.log('\n=== À traiter : une seule source ===');
var coffre = [{ id: 'c1', type: 'cnss', libelle: 'CNSS', versions: [{ v: 1, date_validite: '2026-12-24', date_validite_source: 'saisie' }] }, { id: 'c2', type: 'statuts', libelle: 'Statuts', versions: [{ v: 1 }] }];
var auj2 = '2026-12-21';
var lignesEt = [M.ligneDossier({ dossier: 'ADMINISTRATIF', piece: 'Attestation CNSS' }, { coffre: coffre, dateDepot: '2026-12-26', aujourdhui: auj2 })];
var at = M.aTraiter({ coffre: coffre, etudes: [{ veilleId: 'a', ref: 'AO a', date_limite: '2026-12-26', heure_limite: '10:00', lignes: lignesEt, additif: Object.assign({ blob: 'b2' }, ad, { a_revoir: 3 }) }], aujourdhui: auj2, rappel_jours: 30, rappels: [7, 3, 1] });
check('coffre : CNSS expire bientôt, statuts « validité à renseigner »', at.coffre.length === 2 && at.coffre[0].genre === 'expire_bientot' && at.coffre[1].genre === 'a_renseigner', JSON.stringify(at.coffre));
check('CNSS expire le 24/12, dépôt le 26/12 : alerte « avant dépôt », clé document + version + AO', at.avant_depot.length === 1 && at.avant_depot[0].cle === 'avant_depot:c1:v1:a' && /expire le 24\/12\/2026, avant le dépôt de l'AO AO a le 26\/12\/2026/.test(at.avant_depot[0].texte), JSON.stringify(at.avant_depot));
check('la même pièce est « expirée » dans le dossier de l\'AO', lignesEt[0].etat === 'expiree');
check('échéance J-5 présente ; additif présent (3 à revoir) ; total 5', at.echeances.length === 1 && at.echeances[0].jours === 5 && at.additifs.length === 1 && at.additifs[0].a_revoir === 3 && at.total === 5, JSON.stringify([at.echeances.length, at.additifs.length, at.total]));

console.log('\n=== Courrier au DG ===');
var c1 = M.courrierDG(at, { envoyes: {} }, { rappel_jours: 30 });
check('5 clés nouvelles : avant dépôt, échéance, additif, expiration de la CNSS (seuil 3), récapitulatif de la semaine 52', c1 && c1.cles.length === 5 && c1.cles.some(function (k) { return /^expiration:c1:v1:2026-12-24:3$/.test(k); }) && c1.cles.some(function (k) { return /^recap:2026-S52:/.test(k); }), JSON.stringify(c1 && c1.cles));
check('sujet : nombre d\'éléments et la pièce expirant avant un dépôt', /MP — 5 élément\(s\) à traiter — pièce expirant avant un dépôt/.test(c1.sujet), c1.sujet);
check('texte : 5 sections, nouveautés marquées *, aucun HTML', /DOCUMENTS DE LA SOCIÉTÉ QUI EXPIRENT BIENTÔT/.test(c1.texte) && /PIÈCES DU COFFRE QUI EXPIRENT AVANT UN DÉPÔT/.test(c1.texte) && /ÉCHÉANCES DES AO EN ÉTUDE/.test(c1.texte) && /ADDITIFS AU DCE/.test(c1.texte) && /DOCUMENTS DE LA SOCIÉTÉ/.test(c1.texte) && /\* CNSS expire le 24\/12\/2026/.test(c1.texte) && c1.texte.indexOf('<') < 0, c1.texte);
check('HTML : titre, marque « nouveau », mention DG seul, texte échappé', /<h2[^>]*>À traiter dans MP au 21\/12\/2026/.test(c1.html) && /nouveau<\/b>/.test(c1.html) && /au DG seul/.test(c1.html) && c1.html.indexOf('<script') < 0);
var journal = { envoyes: {} }; c1.cles.forEach(function (k) { journal.envoyes[k] = '2026-12-21'; });
check('tout déjà envoyé : aucun courrier', M.courrierDG(at, journal, {}) === null);
var at2 = M.aTraiter({ coffre: coffre, etudes: [{ veilleId: 'a', ref: 'AO a', date_limite: '2026-12-26', lignes: lignesEt }], aujourdhui: '2026-12-24', rappel_jours: 30, rappels: [7, 3, 1] });
var c2 = M.courrierDG(at2, journal, {});
check('J-2, même semaine : nouveaux = rappel de dépôt « seuil 3 » et expiration « seuil 1 » ; le récapitulatif inchangé ne repart pas, le courrier reprend tout l\'état (4 éléments)', c2 && c2.cles.length === 2 && c2.cles.indexOf('echeance:a:3') >= 0 && c2.cles.indexOf('expiration:c1:v1:2026-12-24:1') >= 0 && /DOCUMENTS DE LA SOCIÉTÉ/.test(c2.texte) && c2.nb_total === 4, JSON.stringify(c2 && { cles: c2.cles, total: c2.nb_total }));
var at3 = M.aTraiter({ coffre: coffre, etudes: [], aujourdhui: '2026-12-28', rappel_jours: 30 });
check('semaine suivante, coffre inchangé : récapitulatif renvoyé (clé de semaine 53)', M.courrierDG(at3, journal, {}).cles[0].indexOf('recap:2026-S53:') === 0);
check('rien à traiter : aucun courrier', M.courrierDG({ coffre: [], echeances: [], avant_depot: [], additifs: [], aujourdhui: auj }, {}, {}) === null);

console.log('\n=== Paramètres et chemin réel (fausse base, aucun réseau) ===');
var RA = R._interne;
check('paramètres par défaut : aucune règle de validité (rien de supposé), rappels 7, 3, 1 (dépôts et pièces)', JSON.stringify(RA.PARAMS_DEFAUT.coffre_validite) === '{}' && RA.PARAMS_DEFAUT.coffre_rappels_suivants.join() === '7,3,1' && RA.PARAMS_DEFAUT.rappels_ao_jours.join() === '7,3,1');
function fauxDb(data) {
  return { container: function (nom) {
    var docs = data[nom] || [];
    return {
      item: function (id) { return { read: function () { var d = docs.filter(function (x) { return x.id === id; })[0]; return Promise.resolve({ resource: d || null }); } }; },
      items: {
        query: function (q) { var ps = (q && q.parameters) || [], out = docs; ps.forEach(function (p) { if (p.name === '@id') out = out.filter(function (x) { return x.id === p.value; }); if (p.name === '@v') out = out.filter(function (x) { return x.veille_id === p.value; }); }); return { fetchAll: function () { return Promise.resolve({ resources: out }); } }; },
        upsert: function (d) { return Promise.resolve({ resource: d }); }
      }
    };
  } };
}
var db = fauxDb({
  mp_etudes_ao: [{ id: 'e1', veilleId: 'v1', version: 1, type: 'complete', ref: 'AO 1', objet: 'o', statut: 'prete', type_doc: 'etude', pieces: [{ dossier: 'ADMINISTRATIF', piece: 'Attestation de la CNSS' }, { dossier: 'ADMINISTRATIF', piece: 'Statuts de la société' }], dce_blob: 'z1', dce_fichiers: [] },
    { id: 'e0', veilleId: 'v1', version: 0, type: 'pre', statut: 'prete', type_doc: 'etude' }],
  mp_veille_ao: [{ id: 'v1', reference_ao: 'AO 1', date_limite: '26/12/2099', heure_limite: '10:00', dce_blob_name: 'z1' }],
  mp_aos: [], mp_coffre_docs: coffre, mp_config: []
});
RA.calculerATraiter(db, Object.assign({}, RA.PARAMS_DEFAUT)).then(function (a) {
  check('calculerATraiter : coffre lu (statuts à renseigner), dernière version par AO, date de la veille au format FR lue, aucune échéance (dépôt lointain)', a && a.coffre.some(function (x) { return x.id === 'c2' && x.genre === 'a_renseigner'; }) && a.echeances.length === 0 && a.additifs.length === 0, JSON.stringify(a).slice(0, 400));
  return RA.calculerATraiter(db, Object.assign({}, RA.PARAMS_DEFAUT, { coffre_validite: { statuts: { regle: 'sans_expiration' } } }));
}).then(function (a) {
  check('règle « sans expiration » sur les statuts : plus « à renseigner »', !a.coffre.some(function (x) { return x.id === 'c2'; }), JSON.stringify(a.coffre));
  fin();
}).catch(function (e) { check('chaîne calculerATraiter sans exception', false, e.stack); fin(); });
