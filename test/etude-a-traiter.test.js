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
check('4 clés nouvelles : avant dépôt, échéance, additif, récapitulatif de la semaine 52', c1 && c1.cles.length === 4 && c1.cles.some(function (k) { return /^recap:2026-S52:/.test(k); }), JSON.stringify(c1 && c1.cles));
check('sujet : nombre d\'éléments et la pièce expirant avant un dépôt', /MP — 5 élément\(s\) à traiter — pièce expirant avant un dépôt/.test(c1.sujet), c1.sujet);
check('texte : 4 sections, nouveautés marquées *, aucun HTML', /PIÈCES DU COFFRE QUI EXPIRENT AVANT UN DÉPÔT/.test(c1.texte) && /ÉCHÉANCES DES AO EN ÉTUDE/.test(c1.texte) && /ADDITIFS AU DCE/.test(c1.texte) && /DOCUMENTS DE LA SOCIÉTÉ/.test(c1.texte) && /\* CNSS expire le 24\/12\/2026/.test(c1.texte) && c1.texte.indexOf('<') < 0, c1.texte);
check('HTML : titre, marque « nouveau », mention DG seul, texte échappé', /<h2[^>]*>À traiter dans MP au 21\/12\/2026/.test(c1.html) && /nouveau<\/b>/.test(c1.html) && /au DG seul/.test(c1.html) && c1.html.indexOf('<script') < 0);
var journal = { envoyes: {} }; c1.cles.forEach(function (k) { journal.envoyes[k] = '2026-12-21'; });
check('tout déjà envoyé : aucun courrier', M.courrierDG(at, journal, {}) === null);
var at2 = M.aTraiter({ coffre: coffre, etudes: [{ veilleId: 'a', ref: 'AO a', date_limite: '2026-12-26', lignes: lignesEt }], aujourdhui: '2026-12-24', rappel_jours: 30, rappels: [7, 3, 1] });
var c2 = M.courrierDG(at2, journal, {});
check('J-2, même semaine : seul le rappel « seuil 3 » est nouveau, le récapitulatif inchangé ne repart pas, mais le courrier reprend tout l\'état (4 éléments)', c2 && c2.cles.length === 1 && c2.cles[0] === 'echeance:a:3' && /DOCUMENTS DE LA SOCIÉTÉ/.test(c2.texte) && c2.nb_total === 4, JSON.stringify(c2 && { cles: c2.cles, total: c2.nb_total }));
var at3 = M.aTraiter({ coffre: coffre, etudes: [], aujourdhui: '2026-12-28', rappel_jours: 30 });
check('semaine suivante, coffre inchangé : récapitulatif renvoyé (clé de semaine 53)', M.courrierDG(at3, journal, {}).cles[0].indexOf('recap:2026-S53:') === 0);
check('rien à traiter : aucun courrier', M.courrierDG({ coffre: [], echeances: [], avant_depot: [], additifs: [], aujourdhui: auj }, {}, {}) === null);

console.log('\n=== Paramètres et chemin réel (fausse base, aucun réseau) ===');
var RA = R._interne;
check('paramètres par défaut : aucune règle de validité (rien de supposé), rappels 7, 3, 1', JSON.stringify(RA.PARAMS_DEFAUT.coffre_validite) === '{}' && RA.PARAMS_DEFAUT.rappels_ao_jours.join() === '7,3,1');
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
