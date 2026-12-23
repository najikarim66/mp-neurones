/* =========================================================================
 * GATE — Référentiels de réponse (demande du DG 03/12/2026) : références clients et certifications des salariés.
 *
 *  - fiches : création, modification journalisée (avant / après), annulation avec motif obligatoire, rétablissement, rien d'effacé ;
 *  - import d'un tableau : en-tête reconnu par synonymes (Excel réel lu par ExcelJS, CSV avec guillemets), chaque ligne écartée porte son motif,
 *    aperçu sans écriture puis import des fiches retenues (source « import », fichier et ligne d'origine gardés) ;
 *  - choix par AO : TOUTES les références (référentiel + marchés MP dédoublonnés) triées par proximité, attestation du coffre rattachée par
 *    référence du marché, les 3 premières proposées ; l'ancien format de choix validé reste lu ;
 *  - certifications : état à la date de dépôt (expirée nommée en rouge), rattachement au personnel RH par identifiant ou par nom, alertes ;
 *  - pièces Word : « Moyens humains » porte les certifications, « Références » les colonnes client / année / attestation ;
 *  - écrans rendus : boutons d'action, fiches annulées, aperçu d'import, aucun identifiant technique dans le texte (doctrine §1).
 * Chemin réel de l'API (api/etude/routes.js) avec une base factice, aucun réseau. Nécessite cd api && npm ci. Lancer : node test/etude-referentiels.test.js
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }

var M, U, R, SO, ExcelJS, fflate;
try { M = require('../public/etude-calc.js'); U = require('../public/etude-ui.js'); R = require('../api/etude/routes.js'); SO = require('../api/etude/sorties.js'); ExcelJS = require('../api/node_modules/exceljs'); fflate = require('../api/node_modules/fflate'); }
catch (e) { check('modules présents (api/etude/routes.js, sorties.js, exceljs)', false, e.message); fin(); }

function clone(o) { return JSON.parse(JSON.stringify(o)); }
/* Base factice par conteneur : item.read, items.create / upsert / query, containers.createIfNotExists. */
function fauxDb(data) {
  var store = {};
  Object.keys(data || {}).forEach(function (n) { store[n] = {}; data[n].forEach(function (d) { store[n][d.id] = clone(d); }); });
  function cont(nom) {
    store[nom] = store[nom] || {}; var s = store[nom];
    return {
      item: function (id) { return { read: function () { return Promise.resolve({ resource: s[id] ? clone(s[id]) : null }); } }; },
      items: {
        create: function (d) { s[d.id] = clone(d); return Promise.resolve({ resource: d }); },
        upsert: function (d) { s[d.id] = clone(d); return Promise.resolve({ resource: d }); },
        query: function () { return { fetchAll: function () { return Promise.resolve({ resources: Object.keys(s).map(function (k) { return clone(s[k]); }) }); } }; }
      }
    };
  }
  return { store: store, crees: [], containers: { createIfNotExists: function (o) { store[o.id] = store[o.id] || {}; return Promise.resolve({}); } }, container: cont };
}
function appeler(fn, method, body, db, query) {
  var context = { res: null, log: { error: function () {}, info: function () {}, warn: function () {} } };
  return R(fn, context, { method: method, body: body, query: query || {}, headers: {} }, { getDb: function () { return db; }, getAuthenticatedUser: function () { return { userDetails: 'utilisatrice@test' }; }, getRoleFromDb: function () { return Promise.resolve('user'); } })
    .then(function () { return context.res; });
}
function texteDocx(buf) {
  var z = fflate.unzipSync(new Uint8Array(buf), { filter: function (f) { return f.name === 'word/document.xml'; } });
  var x = z['word/document.xml'];
  return x ? Buffer.from(x).toString('utf8').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&apos;/g, "'").replace(/&amp;/g, '&') : null;
}
function texteSansBalises(html) { return String(html).replace(/<[^>]+>/g, ' '); }
var LE = '2026-12-03T10:00:00Z';

console.log('\n=== Fiches : normalisation, création, modification journalisée ===');
var nr = M.normaliserReference({ client: ' ONEE ', objet: 'Câblage', montant: '1 250 000,00', date_fin: '15/06/2022', annee: '' });
check('référence normalisée : montant 1 250 000, fin 2022-06-15, année déduite de la fin (2022)', nr.ok && nr.fiche.montant === 1250000 && nr.fiche.date_fin === '2022-06-15' && nr.fiche.annee === 2022 && nr.fiche.client === 'ONEE', JSON.stringify(nr));
check('client obligatoire', !M.normaliserReference({ objet: 'x' }).ok && /Client/.test(M.normaliserReference({ objet: 'x' }).erreur));
check('date illisible refusée en nommant le champ', !M.normaliserReference({ client: 'a', objet: 'b', date_debut: 'hier' }).ok && /Début illisible/.test(M.normaliserReference({ client: 'a', objet: 'b', date_debut: 'hier' }).erreur));
check('certification : salarié et intitulé obligatoires', !M.normaliserCertification({ personne_nom: 'Ali' }).ok && M.normaliserCertification({ personne_nom: 'Ali', intitule: 'CCNA' }).ok);
var cr = M.creerFiche('reference', { client: 'ONEE', objet: 'Câblage réseau du siège', marche_ref: '12/2021', annee: 2021 }, 'ref_1', 'u', LE, 'saisie');
check('fiche créée : id, type_doc, source, historique « creation »', cr.ok && cr.fiche.id === 'ref_1' && cr.fiche.type_doc === 'reference' && cr.fiche.source === 'saisie' && cr.fiche.historique[0].action === 'creation' && cr.fiche.archive === false);
var md = M.modifierFiche(cr.fiche, { montant: '990000', client: 'ONEE', lieu: 'Rabat' }, 'u2', LE);
check('modification : deux changements (montant, lieu), client inchangé non journalisé', md.ok && md.changements.length === 2 && md.changements.some(function (c) { return c.champ === 'montant' && c.avant === null && c.apres === 990000; }) && cr.fiche.historique.length === 2 && cr.fiche.historique[1].par === 'u2', JSON.stringify(md));
check('modification qui viderait l\'objet : refusée', !M.modifierFiche(cr.fiche, { objet: '' }, 'u', LE).ok);
check('annulation sans motif refusée ; avec motif : archive + journal ; rétablissement', !M.annulerFiche(cr.fiche, '', 'u', LE).ok && M.annulerFiche(cr.fiche, 'doublon', 'u', LE).ok && cr.fiche.archive === true && M.retablirFiche(cr.fiche, 'u', LE).ok && cr.fiche.archive === false && cr.fiche.historique.length === 4);

console.log('\n=== Import d\'un tableau : en-tête par synonymes, lignes écartées avec motif ===');
var T = [['Références de la société', '', ''], ['Maître d\'ouvrage', 'Désignation des travaux', 'N° du marché', 'Année', 'Montant TTC (DH)', 'Ville', 'Date de réception'],
  ['ONEE', 'Câblage réseau du siège', '12/2021', '2021', '1 250 000,00', 'Rabat', '2021-10-05'], ['', '', '', '', '', '', ''], ['ONCF', '', '3/2020', 2020, 500000, 'Casa', ''], ['CHU Fès', 'Réseau WiFi des pavillons', '7/2022', '', 'abc', 'Fès', ''], ['Ministère', 'Vidéosurveillance', '', '', 950000, '', '2023-03-01']];
var imp = M.lireTableauImport(T, M.SCHEMA_REFERENCES);
check('en-tête reconnu à la ligne 2, 7 colonnes rattachées', imp.entete === 2 && Object.keys(imp.colonnes).length === 7 && imp.colonnes.client === 0 && imp.colonnes.objet === 1 && imp.colonnes.marche_ref === 2 && imp.colonnes.date_fin === 6, JSON.stringify(imp.colonnes));
check('2 fiches importables, 1 ligne vide ignorée, 2 écartées avec motif (objet manquant ; montant illisible)', imp.fiches.length === 2 && imp.vides === 1 && imp.ecartees.length === 2 && /Objet obligatoire/.test(imp.ecartees[0].motif) && imp.ecartees[0].ligne === 5 && /Montant.*illisible/.test(imp.ecartees[1].motif) && imp.ecartees[1].ligne === 6, JSON.stringify(imp.ecartees));
check('fiche sans année : année déduite de la date de réception (2023)', imp.fiches[1].annee === 2023 && imp.fiches[1].ligne === 7);
check('aucun en-tête reconnu → erreur en clair, aucune fiche', /Aucune ligne d'en-tête/.test(M.lireTableauImport([['a', 'b'], ['c', 'd']], M.SCHEMA_REFERENCES).erreur));
var csv = M.lireCsv('﻿Nom;Certification;Organisme;Fin de validité\r\n"Doe, John";CCNA;Cisco;31/12/2027\r\nAli B;"NSE ""4""";Fortinet;\r\n');
check('CSV : BOM retiré, séparateur « ; », guillemets et guillemets doublés', csv.length === 3 && csv[1][0] === 'Doe, John' && csv[2][1] === 'NSE "4"' && csv[1][3] === '31/12/2027', JSON.stringify(csv));
check('CSV à virgules', M.lireCsv('a,b\n1,2')[1][1] === '2');
var impC = M.lireTableauImport(csv, M.SCHEMA_CERTIFICATIONS);
check('certifications : 2 fiches, validité lue 2027-12-31, NSE sans validité (permanente)', impC.fiches.length === 2 && impC.fiches[0].date_validite === '2027-12-31' && impC.fiches[1].date_validite === null && impC.fiches[0].organisme === 'Cisco', JSON.stringify(impC));

console.log('\n=== Références pour un AO : toutes, triées, dédoublonnées, attestation rattachée ===');
var REFS = [{ id: 'r1', client: 'ONEE', objet: 'Câblage réseau informatique du siège', marche_ref: '12/2021', annee: 2021, montant: 1250000 },
  { id: 'r2', client: 'CHU', objet: 'Réseau WiFi des pavillons', marche_ref: '7/2022', annee: 2022 }, { id: 'r3', client: 'X', objet: 'Peinture', archive: true }];
var MARCHES = [{ id: 'm1', ref: '12/2021', titre: 'Câblage ONEE', maitre_ouvrage: 'ONEE' }, { id: 'm2', ref: '5/2024', objet: 'Fourniture et pose de câblage réseau informatique', maitre_ouvrage: 'ONCF', montant: 2000000, date_debut: '2024-02-01' }];
var COFFRE = [{ id: 'c1', type: 'attestation_reference', marche_ref: '12/2021', libelle: 'Attestation ONEE', versions: [{ v: 1, ext: 'pdf', blob: 'c1/v1.pdf', date_validite: null }] }];
var prop = M.proposerReferences(REFS, MARCHES, 'Travaux de câblage réseau informatique', COFFRE, 3);
check('3 lignes : 2 du référentiel (l\'annulée exclue) + 1 marché MP (12/2021 dédoublonné)', prop.length === 3 && prop.filter(function (p) { return p.source === 'marche_mp'; }).length === 1 && !prop.some(function (p) { return p.id === 'r3'; }), JSON.stringify(prop.map(function (p) { return [p.id, p.score]; })));
check('tri par proximité : ONEE et ONCF (câblage réseau informatique) avant le WiFi', prop[2].id === 'r2' && prop[0].score >= prop[1].score && prop[1].score > prop[2].score, JSON.stringify(prop.map(function (p) { return [p.id, p.score]; })));
check('attestation du coffre rattachée par référence du marché, année du marché MP lue sur sa date de début', prop.filter(function (p) { return p.id === 'r1'; })[0].attestation === 'dans le coffre' && prop.filter(function (p) { return p.id === 'r1'; })[0].attestation_coffre_id === 'c1' && prop.filter(function (p) { return p.id === 'marche_m2'; })[0].annee === 2024);
check('les 3 premières à score > 0 sont proposées', prop.filter(function (p) { return p.propose; }).length === 3 && M.proposerReferences(REFS, [], 'zzz', COFFRE, 3).filter(function (p) { return p.propose; }).length === 0);
var ld = M.ligneDossier({ dossier: 'TECHNIQUE', piece: 'Liste des références similaires avec attestations de bonne exécution', sources: [] }, { coffre: COFFRE });
check('ligne du dossier « références » : à valider, détail nomme le référentiel et les marchés MP', ld.etat === 'a_valider' && /référentiel et marchés MP/.test(ld.detail));

console.log('\n=== Certifications : état, rattachement RH, alertes, regroupement ===');
var CERTS = [{ id: 'k1', personne_id: 'p1', personne_nom: 'Ali Ben', poste: 'Technicien', intitule: 'CCNA', organisme: 'Cisco', date_validite: '2027-12-31' },
  { id: 'k2', personne_nom: 'ali  BEN', intitule: 'NSE 4', organisme: 'Fortinet', date_validite: '2026-12-20' }, { id: 'k3', personne_nom: 'Sara Z', intitule: 'Azure Administrator', organisme: 'Microsoft' }, { id: 'k4', personne_nom: 'Sara Z', intitule: 'Vieux', archive: true }];
check('état : valide, expire avant le dépôt (rouge), sans validité (permanente), expirée (rouge)', M.etatCertification(CERTS[0], '2027-01-05', '2026-12-03').etat === 'valide' && M.etatCertification(CERTS[0], '2028-01-05', '2026-12-03').rouge && M.etatCertification(CERTS[2], null, '2026-12-03').etat === 'sans_validite' && /Expirée le 20\/12\/2026/.test(M.etatCertification(CERTS[1], null, '2027-01-01').libelle));
var dAli = M.certificationsDe(CERTS, { id: 'p1', nom: 'Ali Ben' });
check('certifications d\'Ali : par identifiant (CCNA) ET par nom sans casse ni espaces (NSE 4)', dAli.length === 2 && dAli[0].intitule === 'CCNA' && dAli[1].intitule === 'NSE 4');
check('Sara : l\'annulée n\'est pas comptée', M.certificationsDe(CERTS, { id: 'p9', nom: 'Sara Z' }).length === 1);
var al = M.alertesCertifications(CERTS, '2026-12-03', 30);
check('alerte : NSE 4 expire sous 30 jours, nommée avec le salarié', al.length === 1 && /ali  BEN — NSE 4 \(Fortinet\)/.test(al[0].libelle) && /Expire le 20\/12\/2026/.test(al[0].texte));
var grp = M.grouperCertifications(CERTS);
check('regroupement : 2 salariés (« ali  BEN » au nom seul rejoint Ali Ben de RH ; Sara), triés par nom, annulée exclue', grp.length === 2 && grp[0].nom === 'Ali Ben' && grp[0].personne_id === 'p1' && grp[0].certifications.length === 2 && grp[1].nom === 'Sara Z' && grp[1].certifications.length === 1, JSON.stringify(grp.map(function (g) { return [g.nom, g.certifications.length]; })));

console.log('\n=== Pièces Word : Moyens humains avec certifications, Références en colonnes client / année ===');
var ctxW = { ref: '00/TEST/2026', objet: 'Objet fictif', moa: 'MO fictif', societe: { raison_sociale: 'Société fictive' }, personnelValide: true,
  personnel: [{ id: 'p1', nom: 'Ali Ben', poste: 'Technicien', certifications: [Object.assign({}, CERTS[0], { etat: M.etatCertification(CERTS[0], '2027-01-05', '2026-12-03') }), Object.assign({}, CERTS[1], { etat: M.etatCertification(CERTS[1], '2027-01-05', '2026-12-03') })] }, { id: 'p2', nom: 'Sans Certif', poste: 'Aide' }],
  references: prop.slice(0, 2), referencesValidees: true };
var tests = [];
tests.push(SO.moyensHumains(ctxW).then(function (b) { var t = texteDocx(b); check('Moyens humains : certifications nommées avec leur état, « aucune certification » pour l\'autre', /CCNA \(Cisco\)[^\n]*Valide jusqu'au 31\/12\/2027/.test(t) && /NSE 4 \(Fortinet\)[^\n]*Expire le 20\/12\/2026, avant le dépôt/.test(t) && /aucune certification enregistrée/.test(t), t && t.slice(0, 400)); }));
tests.push(SO.referencesWord(ctxW).then(function (b) { var t = texteDocx(b); check('Références : colonnes Client / Année / Attestation, ONEE 2021 « dans le coffre », choix validé', /Client/.test(t) && /Année/.test(t) && /ONEE/.test(t) && /2021/.test(t) && /dans le coffre/.test(t) && /validées dans MP/.test(t), t && t.slice(0, 400)); }));
tests.push(SO.referencesWord({ ref: 'x', societe: {}, references: [{ ref: '23/2021', objet: 'Ancien format', maitre_ouvrage: 'MO', montant: 1000, attestation: 'absente du coffre' }], referencesValidees: false }).then(function (b) { var t = texteDocx(b); check('Références : ancien format { ref, maitre_ouvrage } toujours lu, proposition non validée nommée', /23\/2021/.test(t) && /MO/.test(t) && /PROPOSITION non validée/.test(t)); }));

console.log('\n=== Écrans rendus ===');
var hR = U.htmlReferences(REFS.concat([{ id: 'r4', client: 'Y', objet: 'Annulée', archive: true, annulation: { le: LE, par: 'u', motif: 'doublon' } }]), COFFRE, Date.now());
check('références : boutons Ajouter / Importer / Modifier / Annuler, attestation « Dans le coffre » et « Déposer l\'attestation »', /data-ref-ajouter/.test(hR) && /data-ref-importer/.test(hR) && (hR.match(/data-ref-modifier=/g) || []).length === 2 && /Dans le coffre/.test(hR) && /data-deposer-attestation="7\/2022"/.test(hR));
check('références : 2 fiches annulées listées avec motif et bouton Rétablir', /data-annules="2"/.test(hR) && /doublon/.test(hR) && /data-ref-retablir="r4"/.test(hR));
check('références : aucun identifiant technique dans le texte visible', texteSansBalises(hR).indexOf('r1') < 0 && texteSansBalises(hR).indexOf('c1') < 0);
var hC = U.htmlCertifications(CERTS.concat([{ id: 'k5', personne_id: 'p1', personne_nom: 'Ali Ben', intitule: 'Scan', scan: { nom_fichier: 'ccna.pdf', ext: 'pdf' } }]), [{ id: 'p1', nom: 'Ali Ben', poste: 'Technicien' }], '2026-12-03T10:00:00Z', { rappel_jours: 30 });
check('certifications : alerte « à renouveler » (1), groupes par salarié, nom hors RH signalé, fichier « Voir », Aucun fichier sinon', /data-a-renouveler="1"/.test(hC) && (hC.match(/data-salarie="1"/g) || []).length === 2 && /hors de la liste RH/.test(hC) && /data-cert-voir="k5"/.test(hC) && /Aucun fichier/.test(hC));
check('certifications : expirée ou expirant en rouge/orange nommée, annulée sous « Fiches annulées »', /data-cert-etat="valide"/.test(hC) && /data-annules="1"/.test(hC) && texteSansBalises(hC).indexOf('k1') < 0);
var hX = U.htmlChoixReferences(prop, []);
check('choix par AO : toutes les références, proposées cochées, proximité en %, filtre', (hX.match(/class="et-ref-ck"/g) || []).length === 3 && (hX.match(/ checked/g) || []).length === 3 && /proximité \d+ %/.test(hX) && /data-filtre-lignes/.test(hX));
var hX2 = U.htmlChoixReferences(prop, [{ ref: '7/2022' }]);
check('choix déjà validé (ancien format par n° de marché) : seule cette référence cochée', (hX2.match(/ checked/g) || []).length === 1 && /data-i="2" checked/.test(hX2));
var hP = U.htmlChoixPersonnel([{ id: 'p1', nom: 'Ali Ben', poste: 'Technicien', certifications: [Object.assign({}, CERTS[1], { etat: M.etatCertification(CERTS[1], null, '2027-01-01') })] }, { id: 'p2', nom: 'B', poste: 'C', certifications: [] }], ['p2']);
check('choix des noms : certifications sous chaque nom, expirée nommée, choix précédent coché', /NSE 4 \(Fortinet\)<\/b> <span class="crh-statut refus">Expirée le 20\/12\/2026/.test(hP) && /aucune certification enregistrée/.test(hP) && /data-i="1" checked/.test(hP));
/* Message 015 (22/12/2026) : les règles de l'écran retiré se reportent sur le choix local. */
check('choix local : attestation absente dite ; pas de « Joindre quand même » sans attestation', /data-mh-sans-scan/.test(hP) && !/data-mh-quand-meme/.test(hP));
var cExp = Object.assign({}, CERTS[1], { scan: { blob: 'certifications/k2/1.pdf', ext: 'pdf' } }); cExp.etat = M.etatCertification(cExp, '2027-01-12', '2027-01-01', 30);
var cBientot = Object.assign({}, CERTS[0], { date_validite: '2027-02-01', scan: { blob: 'x', ext: 'pdf' } }); cBientot.etat = M.etatCertification(cBientot, '2027-01-12', '2027-01-01', 30);
check('« expire bientôt » : 20 jours après le dépôt, sur le paramètre', cBientot.etat.etat === 'bientot' && !cBientot.etat.rouge && /20 jours après le dépôt/.test(cBientot.etat.libelle));
check('le seuil est un paramètre : 10 jours → valide ; sans paramètre → valide (aucune durée en dur)', M.etatCertification(cBientot, '2027-01-12', '2027-01-01', 10).etat === 'valide' && M.etatCertification(cBientot, '2027-01-12', '2027-01-01').etat === 'valide');
check('sans date de dépôt : « expire bientôt » jugé au jour, dit', /après ce jour/.test(M.etatCertification(cBientot, null, '2027-01-20', 30).libelle));
var persL = [{ id: 'p1', nom: 'Ali Ben', poste: 'Technicien', certifications: [cExp, cBientot] }];
var hP2 = U.htmlChoixPersonnel(persL, [], { base: 'depot', date_reference: '2027-01-12' });
check('choix local : états jugés à la date de dépôt, dit ; expirée avec attestation → « Joindre quand même… » et zone de confirmation fermée', /jugés à la date de dépôt de l\'offre, le 12\/01\/2027/.test(hP2) && /data-mh-quand-meme="k2"/.test(hP2) && /class="crh-conf" data-cert="k2" hidden/.test(hP2) && /mention « expirée le 20\/12\/2026 »/.test(hP2));
check('choix local sans date de dépôt : jugés à ce jour, dit', /data-mh-sans-depot/.test(U.htmlChoixPersonnel(persL, [], { base: 'jour', date_reference: '2027-01-01' })));
check('confirmation déjà donnée : zone ouverte, texte repris', /class="crh-conf" data-cert="k2" style/.test(U.htmlChoixPersonnel(persL, ['p1'], { base: 'depot', date_reference: '2027-01-12', confirmations: { k2: 'Renouvellement en cours, demandé par le client.' } })));
var vA = M.validerChoixMoyensHumains([{ id: 'p1', nom: 'Ali Ben', poste: 'Technicien' }], persL);
check('choix sans confirmation : accepté, aucune confirmation gardée', vA.ok && !vA.choix[0].confirmations);
var vB = M.validerChoixMoyensHumains([{ id: 'p1', nom: 'Ali Ben', confirmations: [{ cert_id: 'k2', texte: 'oui' }] }], persL);
check('confirmation trop courte : refusée', !vB.ok && /trop courte/.test(vB.erreurs[0]));
var vC = M.validerChoixMoyensHumains([{ id: 'p1', nom: 'Ali Ben', confirmations: [{ cert_id: 'k2', texte: 'Renouvellement en cours, demandé par le client.' }] }], persL);
check('confirmation écrite d\'une expirée : gardée avec la mention', vC.ok && vC.choix[0].confirmations.length === 1 && vC.choix[0].confirmations[0].mention === 'expirée le 20/12/2026');
check('confirmation sur une certification non expirée : refusée', !M.validerChoixMoyensHumains([{ id: 'p1', nom: 'Ali Ben', confirmations: [{ cert_id: 'k1', texte: 'Texte assez long pour passer.' }] }], persL).ok);
check('confirmation sur une certification d\'une autre personne ou inconnue : refusée', !M.validerChoixMoyensHumains([{ id: 'p1', nom: 'Ali Ben', confirmations: [{ cert_id: 'zz', texte: 'Texte assez long pour passer.' }] }], persL).ok);
var sansScan = [{ id: 'p1', nom: 'Ali Ben', certifications: [Object.assign({}, cExp, { scan: null })] }];
check('confirmation sur une expirée sans attestation : refusée', !M.validerChoixMoyensHumains([{ id: 'p1', nom: 'Ali Ben', confirmations: [{ cert_id: 'k2', texte: 'Texte assez long pour passer.' }] }], sansScan).ok);
check('dossier : expirée sans confirmation → non jointe ; avec → jointe, mention dans le nom ; valide → jointe ; sans attestation → non', M.pieceCertificat({ nom: 'Ali Ben' }, cExp) === null && M.pieceCertificat(Object.assign({ nom: 'Ali Ben' }, vC.choix[0]), cExp).nom === 'Certificat - Ali Ben - NSE 4 (expirée le 20-12-2026).pdf' && M.pieceCertificat({ nom: 'Ali Ben' }, cBientot).nom === 'Certificat - Ali Ben - CCNA.pdf' && M.pieceCertificat(Object.assign({ nom: 'Ali Ben' }, vC.choix[0]), Object.assign({}, cExp, { scan: null })) === null);
check('dossier : une certification ANNULÉE ne part jamais, même confirmée', M.pieceCertificat(Object.assign({ nom: 'Ali Ben' }, vC.choix[0]), Object.assign({}, cExp, { etat: M.etatCertification(Object.assign({}, cExp, { archive: true }), null, null) })) === null);
check('confirmationExpiree : trouvée par certification, sinon null', M.confirmationExpiree(vC.choix[0], 'k2').texte.length > 10 && M.confirmationExpiree(vC.choix[0], 'k1') === null && M.confirmationExpiree({}, 'k2') === null);
var hA = U.htmlApercuImport(Object.assign({ fichier: 'refs.xlsx' }, imp), M.SCHEMA_REFERENCES);
check('aperçu d\'import : 2 lignes cochées, 2 écartées avec motif et numéro de ligne, « Rien n\'est encore enregistré »', /data-import-apercu="2"/.test(hA) && /data-import-ecartees="2"/.test(hA) && /Ligne 5 : Objet obligatoire/.test(hA) && /Rien n'est encore enregistré/.test(hA));
check('aperçu sans en-tête : l\'erreur est affichée', /data-import-erreur/.test(U.htmlApercuImport({ erreur: 'Aucune ligne' }, M.SCHEMA_REFERENCES)));

console.log('\n=== Chemin réel : routes references / certifications avec base factice ===');
var db = fauxDb({ mp_references: [], mp_certifications: [], rh_personnel: [{ id: 'p1', nom: 'Ben', prenom: 'Ali', poste: 'Technicien', statut: 'actif' }], mp_marches: MARCHES, mp_coffre_docs: COFFRE });
var chaine = Promise.all(tests).then(function () { return appeler('references', 'GET', null, db); }).then(function (res) {
  check('GET references : liste vide au départ', res.status === 200 && Array.isArray(res.body.references) && res.body.references.length === 0);
  return appeler('references', 'POST', { action: 'creer', client: 'ONEE', objet: 'Câblage réseau du siège', marche_ref: '12/2021', annee: '2021', montant: '1 250 000' }, db);
}).then(function (res) {
  check('POST creer : fiche rendue avec id, source saisie, montant normalisé', res.status === 200 && res.body.fiche.id && res.body.fiche.source === 'saisie' && res.body.fiche.montant === 1250000 && res.body.fiche.cree_par === 'utilisatrice@test', JSON.stringify(res.body));
  var id = res.body.fiche.id;
  return appeler('references', 'POST', { action: 'modifier', id: id, lieu: 'Rabat' }, db).then(function (r2) {
    check('POST modifier : un changement journalisé, fiche réécrite', r2.status === 200 && r2.body.changements.length === 1 && db.store.mp_references[id].historique.length === 2 && db.store.mp_references[id].lieu === 'Rabat');
    return appeler('references', 'POST', { action: 'annuler', id: id }, db);
  }).then(function (r3) {
    check('POST annuler sans motif : 400', r3.status === 400 && /Motif/.test(r3.body.error));
    return appeler('references', 'POST', { action: 'annuler', id: id, motif: 'test' }, db);
  }).then(function (r4) {
    check('POST annuler avec motif : archive, toujours en base', r4.status === 200 && db.store.mp_references[id].archive === true && db.store.mp_references[id].annulation.motif === 'test');
    return appeler('references', 'POST', { action: 'retablir', id: id }, db);
  }).then(function (r5) { check('POST retablir', r5.status === 200 && db.store.mp_references[id].archive === false); });
}).then(function () {
  check('POST creer sans objet : 400 en clair', true);
  return appeler('references', 'POST', { action: 'creer', client: 'X' }, db).then(function (r) { check('création invalide : 400 « Objet obligatoire »', r.status === 400 && /Objet obligatoire/.test(r.body.error)); });
}).then(function () {
  // Classeur Excel réel : en-tête à la ligne 3, une date Excel, une ligne écartée.
  var wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Références');
  ws.addRow(['Références clients NEURONES']); ws.addRow([]);
  ws.addRow(['Client', 'Objet', 'Référence marché', 'Montant TTC', 'Date de réception', 'Domaine']);
  ws.addRow(['ONCF', 'Fourniture et pose de câblage réseau', '5/2024', 2000000, new Date(Date.UTC(2024, 10, 20)), 'câblage']);
  ws.addRow(['CHU Fès', 'Réseau WiFi', '7/2022', 'à confirmer', null, 'wifi']);
  ws.addRow(['Ministère', 'Vidéosurveillance', '', 950000, null, 'sécurité']);
  return wb.xlsx.writeBuffer().then(function (buf) {
    return appeler('references', 'POST', { action: 'apercu', nom_fichier: 'refs.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', contenu: Buffer.from(buf).toString('base64') }, db);
  });
}).then(function (res) {
  var a = res.body;
  check('apercu xlsx : en-tête ligne 3, 2 fiches, 1 écartée (montant « à confirmer »), date Excel lue 2024-11-20, année déduite', res.status === 200 && a.entete === 3 && a.fiches.length === 2 && a.ecartees.length === 1 && a.ecartees[0].ligne === 5 && a.fiches[0].date_fin === '2024-11-20' && a.fiches[0].annee === 2024 && a.fiches[0].montant === 2000000, JSON.stringify(a));
  check('apercu : rien d\'écrit en base', Object.keys(db.store.mp_references).length === 1);
  return appeler('references', 'POST', { action: 'importer', nom_fichier: 'refs.xlsx', fiches: a.fiches.concat([{ client: 'Sans objet', ligne: 99 }]) }, db);
}).then(function (res) {
  check('importer : 2 fiches créées (source import, fichier et ligne d\'origine), 1 écartée avec motif', res.status === 200 && res.body.importees.length === 2 && res.body.importees[0].source === 'import' && res.body.importees[0].import.fichier === 'refs.xlsx' && res.body.importees[0].import.ligne === 4 && res.body.ecartees.length === 1 && /Objet obligatoire/.test(res.body.ecartees[0].motif) && Object.keys(db.store.mp_references).length === 3, JSON.stringify(res.body));
  return appeler('references', 'POST', { action: 'apercu', nom_fichier: 'refs.csv', mime: 'text/csv', contenu: Buffer.from('Client;Objet\nA;B\n').toString('base64') }, db);
}).then(function (res) {
  check('apercu csv : lu par le module pur', res.status === 200 && res.body.fiches.length === 1 && res.body.fiches[0].client === 'A');
  return appeler('references', 'POST', { action: 'apercu', nom_fichier: 'refs.xls', mime: 'application/vnd.ms-excel', contenu: Buffer.from('x').toString('base64') }, db);
}).then(function (res) {
  check('ancien format .xls : refusé en clair (400), rien d\'écrit', res.status === 400 && /\.xls non lu/.test(res.body.error));
  return R._interne.referencesPour(db, 'câblage réseau informatique', COFFRE);
}).then(function (toutes) {
  check('referencesPour : référentiel (3) + marchés MP non doublonnés (12/2021 déjà dans le référentiel ; 5/2024 importé) = 3 lignes, ONEE avec attestation', toutes.length === 3 && !toutes.some(function (t) { return t.source === 'marche_mp'; }) && toutes.some(function (t) { return t.marche_ref === '12/2021' && t.attestation === 'dans le coffre'; }), JSON.stringify(toutes.map(function (t) { return [t.source, t.marche_ref]; })));
  var ch = R._interne.choixReference({ ref: '12/2021', objet: 'ancien', maitre_ouvrage: 'ONEE', montant: 1 }, toutes, COFFRE);
  check('choixReference : ancien format retrouvé par n° de marché, attestation vivante du coffre', ch.attestation === 'dans le coffre' && ch.attestation_coffre_id === 'c1' && ch.client === 'ONEE');
  var inconnu = R._interne.choixReference({ ref: '99/1999', objet: 'disparu', maitre_ouvrage: 'Z' }, toutes, COFFRE);
  check('choixReference : choix hors référentiel gardé tel quel, attestation absente', inconnu.client === 'Z' && inconnu.marche_ref === '99/1999' && inconnu.attestation === 'absente du coffre');
  return appeler('certifications', 'POST', { action: 'creer', personne_id: 'p1', personne_nom: 'Ali Ben', poste: 'Technicien', intitule: 'CCNA', organisme: 'Cisco', date_validite: '31/12/2027' }, db);
}).then(function (res) {
  check('POST certifications creer : fiche avec validité normalisée, sans scan', res.status === 200 && res.body.fiche.date_validite === '2027-12-31' && !res.body.fiche.scan);
  /* Message 016 (22/12/2026) : une seule voie pour l'annuaire, la lecture chez RH de serveur à serveur ; la base n'est plus lue. */
  R._interne.DEPS.appelRH = function (action) { return Promise.resolve({ status: 200, body: { lu_le: '2026-12-22T09:00:00Z', illisibles: [], personnes: [
    { cle: 'a1a1a1a1a1a1a1a1', prenom: 'Ali', nom: 'Ben', poste: 'Technicien', statut: 'actif', certifications: [] }, { cle: 'b2b2b2b2b2b2b2b2', prenom: 'Parti', nom: 'Ancien', poste: 'Technicien', statut: 'sorti', certifications: [] }, { cle: 'pas-une-cle', prenom: 'Sans', nom: 'Cle', statut: 'actif' }] } }); };
  return appeler('certifications', 'GET', null, db);
}).then(function (res) {
  check('GET certifications : liste + annuaire lu chez RH (actifs seulement, nom et fonction, clé stable) + rappel', res.status === 200 && res.body.certifications.length === 1 && res.body.personnel.length === 1 && res.body.personnel[0].nom === 'Ali Ben' && res.body.personnel[0].id === 'a1a1a1a1a1a1a1a1' && res.body.annuaire_illisible === null && res.body.rappel_jours === 30, JSON.stringify(res.body.personnel));
  R._interne.DEPS.appelRH = function () { return Promise.resolve({ status: 503, body: { code: 'PERSONNEL_ILLISIBLE' } }); };
  return appeler('certifications', 'GET', null, db);
}).then(function (res) {
  check('annuaire illisible chez RH : dit avec sa raison, jamais une liste vide muette', res.status === 200 && res.body.personnel.length === 0 && /personnel illisible/.test(res.body.annuaire_illisible), JSON.stringify(res.body.annuaire_illisible));
  R._interne.DEPS.appelRH = function () { return Promise.reject(new Error('RH injoignable')); };
  return appeler('certifications', 'GET', null, db);
}).then(function (res) {
  check('RH injoignable : dit', /RH injoignable/.test(res.body.annuaire_illisible));
  R._interne.DEPS.appelRH = function () { return Promise.resolve({ status: 200, body: { lu_le: 'x', illisibles: [], personnes: [{ cle: 'a1a1a1a1a1a1a1a1', prenom: 'Ali', nom: 'Ben', poste: 'Technicien', statut: 'actif' }] } }); };
  return appeler('certifications', 'POST', { action: 'creer', personne_nom: 'Ali Ben', intitule: 'Refusé', fichier: { mime: 'application/zip', contenu: 'eA==', nom_fichier: 'x.zip' } }, db);
}).then(function (res) {
  check('scan au format refusé : 400, fiche non créée', res.status === 400 && /Format du certificat refusé/.test(res.body.error) && Object.keys(db.store.mp_certifications).length === 1);
  var pers = R._interne.avecCertifications([{ id: 'p1', nom: 'Ali Ben', poste: 'Technicien' }], Object.keys(db.store.mp_certifications).map(function (k) { return db.store.mp_certifications[k]; }), '2028-01-05', '2026-12-03');
  check('avecCertifications : la CCNA d\'Ali, expirée avant un dépôt en 2028 (rouge nommé)', pers[0].certifications.length === 1 && pers[0].certifications[0].etat.rouge && /avant le dépôt/.test(pers[0].certifications[0].etat.libelle));
  return appeler('certificationsLien', 'GET', null, db, { id: Object.keys(db.store.mp_certifications)[0] });
}).then(function (res) {
  check('lien du scan sans fichier joint : 404 en clair', res.status === 404 && /Aucun fichier/.test(res.body.error));
  var fs = require('fs'), path = require('path');
  var idx = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  check('api/index.js : routes references, certifications, certificationsLien déclarées ; function.json présents', /"references", "certifications", "certificationsLien"/.test(idx) && fs.existsSync(path.join(__dirname, '..', 'api', 'references', 'function.json')) && fs.existsSync(path.join(__dirname, '..', 'api', 'certifications', 'function.json')) && JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'api', 'certificationsLien', 'function.json'), 'utf8')).bindings[0].route === 'certifications-lien');
  var cl = fs.readFileSync(path.join(__dirname, '..', 'api', 'etude', 'claude.js'), 'utf8');
  check('les référentiels ne sont jamais envoyés à l\'API Claude (claude.js ne les connaît pas)', !/mp_references|mp_certifications|lireFiches|proposerReferences|certificationsDe/.test(cl));
}).catch(function (e) { check('chaîne de tests sans exception', false, e && e.stack); }).then(function () { return Promise.all(global.__suites || []); }).then(fin);
/* Effectif : même règle que RH (constat DG 03/12/2026 : « l'effectif n'est pas bon »). */
(function () {
  var F = [{ id: 'a', nom: 'A', prenom: 'Ali', poste: 'Technicien' }, { id: 'b', nom: 'B', prenom: 'Sara', poste: 'Ingénieur', statut: 'actif' }, { id: 'c', nom: 'C', statut: 'parti' }, { id: 'd', nom: 'D', statut: 'suspendu' },
    { id: 'e', nom: 'E', dateSortie: '2026-11-30' }, { id: 'f', nom: 'F', dateSortie: '2027-01-15', poste: 'Technicien' }, { id: 'g', nom: 'G', statut: 'conge' }];
  var act = M.personnelActif(F, '2026-12-03');
  console.log('\n=== Effectif : règle RH (ni suspendu, ni parti, pas de date de sortie passée) ===');
  check('4 actifs sur 7 : sans statut, « actif », « conge », sortie future gardés ; « parti », « suspendu », sortie passée exclus', act.length === 4 && act.map(function (p) { return p.id; }).sort().join('') === 'abfg', JSON.stringify(act.map(function (p) { return p.id; })));
  check('nom = prénom + nom, fonction par défaut nommée, tri par nom', act[0].nom === 'Ali A' && act.filter(function (p) { return p.id === 'g'; })[0].poste === 'fonction non renseignée');
})();
/* Effectif par catégorie (DG 03/12/2026 : techniciens, ouvriers, chefs de chantier → « Techniciens »). */
(function () {
  var E = [{ poste: 'TECHNICIEN' }, { poste: 'Technicien ' }, { poste: 'TECHNICIEN CABLAGE' }, { poste: 'OUVRIER' }, { poste: 'CHEF DE CHANTIER' }, { poste: 'TECHNICIEN SONO' }, { poste: 'INGENIEUR RESEAU, TELECOM' }, { poste: 'CHEF DE PROJET' },
    { poste: 'DIRECTEUR GENERAL' }, { poste: 'DIRECTRICE COMMERCIALE' }, { poste: 'RESPONSABLE ADMINISTRATIF ET FINANCIER' }, { poste: 'CHAUFFEUR' }, { poste: 'AGENT DE BUREAU' }, { poste: 'fiche de recette' }, { poste: '' }];
  var c = M.effectifParCategorie(E), par = {}; c.forEach(function (x) { par[x.cle] = x; });
  console.log('\n=== Effectif par catégorie ===');
  check('Techniciens = 6 (techniciens toutes casses, câblage, ouvrier, chef de chantier, sono) avec le détail fusionné TECHNICIEN (2)', par.techniciens && par.techniciens.n === 6 && par.techniciens.detail[0].fonction === 'TECHNICIEN' && par.techniciens.detail[0].n === 2, JSON.stringify(par.techniciens));
  check('Ingénieurs et chefs de projet = 2 ; Direction = 2 ; Administratif et logistique = 3 (RAF, chauffeur, agent de bureau)', par.ingenieurs.n === 2 && par.direction.n === 2 && par.administratif.n === 3, JSON.stringify(c.map(function (x) { return [x.cle, x.n]; })));
  check('fonctions inconnues ou vides : « Autres fonctions » en dernier, nommées (FICHE DE RECETTE, FONCTION NON RENSEIGNÉE)', c[c.length - 1].cle === 'autres' && c[c.length - 1].n === 2 && c[c.length - 1].detail.some(function (d) { return d.fonction === 'FICHE DE RECETTE'; }) && c[c.length - 1].detail.some(function (d) { return d.fonction === 'FONCTION NON RENSEIGNÉE'; }));
  check('ordre des catégories : Direction, Ingénieurs, Techniciens, Administratif, Autres', c.map(function (x) { return x.cle; }).join(',') === 'direction,ingenieurs,techniciens,administratif,autres');
})();
/* Scan des attestations de référence par l'IA (DG 03/12/2026) : chemin réel scannerAttestation avec transport et blob interceptés. */
(function () {
  var RIA = require('../api/etude/reference-ia.js');
  console.log('\n=== Scan d\'attestations : requête, lecture, chemin réel ===');
  var rq = RIA.requete(Buffer.from('x'), 'application/pdf', { nom_fichier: 'ONCF.pdf' }, 'claude-opus-5-5');
  check('requête : bloc document base64 + consigne (CLIENT, OBJET, MARCHE_REF, MONTANT, CONFIANCE), effort bas, sans thinking ni outils', rq.messages[0].content[0].type === 'document' && /CLIENT:/.test(rq.messages[0].content[1].text) && /MARCHE_REF:/.test(rq.messages[0].content[1].text) && rq.output_config.effort === 'low' && !('thinking' in rq) && !('tools' in rq));
  check('le système rappelle que le client n\'est jamais Neurones et que rien ne s\'invente', /jamais NEURONES/.test(RIA.SYSTEME) && /n'inventes/.test(RIA.SYSTEME));
  var l = M.lireReponseReference('CLIENT: ONCF\nOBJET: Câblage de la gare\nMARCHE_REF: 12/2021\nDATE_FIN: 15/03/2022\nMONTANT: 1 250 000,00\nMONTANT_NATURE: TTC\nCONFIANCE: haute\nRESUME: ONCF atteste.');
  check('lecture : dates normalisées, année déduite, montant en nombre, nature TTC', l.client === 'ONCF' && l.date_fin === '2022-03-15' && l.annee === 2022 && l.montant === 1250000 && l.montant_nature === 'TTC' && l.confiance === 'haute');
  var lN = M.lireReponseReference('CLIENT: Neurones Technologies SARL\nOBJET: x');
  check('client = Neurones (titulaire) : écarté et nommé dans les lignes ignorées', lN.client === null && lN.lignes_ignorees.length === 1);
  var fd = M.ficheDepuisLecture(lN, 'a.pdf');
  check('fiche depuis lecture incomplète : client « À CONFIRMER : non lu », manquants nommés, fichier en remarque', /^À CONFIRMER/.test(fd.client) && fd.objet === 'x' && fd.manquants.join() === 'client' && /a\.pdf/.test(fd.remarque));
  var ref0 = M.creerFiche('reference', fd, 'r0', 'u', LE, 'scan').fiche; ref0.a_confirmer = true;
  check('confirmer refusé tant que le client est à confirmer ; accepté après modification', !M.confirmerFiche(ref0, 'u', LE).ok && M.modifierFiche(ref0, { client: 'ONCF' }, 'u', LE).ok && M.confirmerFiche(ref0, 'u', LE).ok && ref0.a_confirmer === false && ref0.historique[ref0.historique.length - 1].action === 'confirmation');

  var blobs = {}, appels = [];
  R._interne.DEPS.televerser = function (blob, octets, mime) { blobs[blob] = { octets: octets.toString(), mime: mime }; return Promise.resolve(); };
  R._interne.DEPS.lireReference = function (octets, mime, ctx, modele) { appels.push({ mime: mime, nom: ctx.nom_fichier, modele: modele }); return Promise.resolve({ texte: 'CLIENT: ONCF\nOBJET: Câblage de la gare\nMARCHE_REF: 12/2021\nDATE_FIN: 2022-03-15\nDATE_ATTESTATION: 2022-04-20\nMONTANT: 1250000\nCONFIANCE: haute\nRESUME: ONCF atteste.', lecture: M.lireReponseReference('CLIENT: ONCF\nOBJET: Câblage de la gare\nMARCHE_REF: 12/2021\nDATE_FIN: 2022-03-15\nDATE_ATTESTATION: 2022-04-20\nMONTANT: 1250000\nCONFIANCE: haute\nRESUME: ONCF atteste.'), usage: { input_tokens: 4000, output_tokens: 150 }, modele: modele }); };
  var db = fauxDb({ mp_references: [], mp_coffre_docs: [] });
  var PARAMS = Object.assign({}, R._interne.PARAMS_DEFAUT);
  var CL = require('../api/etude/claude.js'); var clientAvant = CL.client; CL.client = function () { return {}; }; /* clé « configurée » pour la gate */
  (global.__suites = global.__suites || []).push(R._interne.scannerAttestation(db, { nom_fichier: 'ONCF 12-2021.pdf', mime: 'application/pdf', contenu: Buffer.from('PDF').toString('base64') }, PARAMS, 'u').then(function (r) {
    var docs = Object.keys(db.store.mp_coffre_docs).map(function (k) { return db.store.mp_coffre_docs[k]; }), refs = Object.keys(db.store.mp_references).map(function (k) { return db.store.mp_references[k]; });
    check('scan : le fichier est téléversé puis lu avec son nom', Object.keys(blobs).length === 1 && blobs[Object.keys(blobs)[0]].octets === 'PDF' && appels[0].nom === 'ONCF 12-2021.pdf' && appels[0].mime === 'application/pdf');
    check('coffre : un document attestation_reference, marché 12/2021, libellé nommant le client, version avec analyse « lue » et date d\'émission lue', docs.length === 1 && docs[0].type === 'attestation_reference' && docs[0].marche_ref === '12/2021' && /ONCF/.test(docs[0].libelle) && docs[0].versions[0].analyse.etat === 'lue' && docs[0].versions[0].date_emission === '2022-04-20' && docs[0].versions[0].date_emission_source === 'ia', JSON.stringify(docs[0]));
    check('référence : source scan, CONFIRMÉE AUTOMATIQUEMENT (confiance haute, règle DG 04/12/2026) avec le mode tracé dans l\'historique, rattachée au document du coffre, client / objet / montant / année lus, coût relevé', refs.length === 1 && refs[0].source === 'scan' && refs[0].a_confirmer === false && refs[0].confirmation.mode === 'automatique' && refs[0].historique[2].action === 'confirmation' && refs[0].historique[2].mode === 'automatique' && refs[0].attestation_coffre_id === docs[0].id && refs[0].client === 'ONCF' && refs[0].montant === 1250000 && refs[0].annee === 2022 && refs[0].lecture.etat === 'lue' && refs[0].lecture.cout_usd > 0 && refs[0].historique[1].action === 'lecture_ia', JSON.stringify(refs[0]));
    check('réponse : fiche, document, analyse', r.fiche && r.document && r.analyse.etat === 'lue');
    check('écran : la fiche confirmée automatiquement le dit (note), sans bouton Confirmer', /data-confirmation-auto="1"/.test(U.htmlReferences(refs, docs, Date.now(), { analyse_ia: true })) && !/data-ref-confirmer=/.test(U.htmlReferences(refs, docs, Date.now(), { analyse_ia: true })));
    // Même attestation redéposée sous un autre nom : doublon → rattachée comme version 2 du document du coffre, aucune seconde fiche.
    return R._interne.scannerAttestation(db, { nom_fichier: 'ONCF bis.pdf', mime: 'application/pdf', contenu: Buffer.from('PDF2').toString('base64') }, PARAMS, 'u');
  }).then(function (r) {
    var docs = Object.keys(db.store.mp_coffre_docs).map(function (k) { return db.store.mp_coffre_docs[k]; }), refs = Object.keys(db.store.mp_references).map(function (k) { return db.store.mp_references[k]; });
    check('doublon (même marché, même montant) : pas de seconde fiche, fichier rattaché en version 2 de l\'attestation, motif en clair, historique « doublon »', r.doublon === true && refs.length === 1 && docs.length === 1 && docs[0].versions.length === 2 && docs[0].versions[1].nom_fichier === 'ONCF bis.pdf' && /déjà au référentiel/.test(r.motif) && /version 2/.test(r.motif) && refs[0].historique[refs[0].historique.length - 1].action === 'doublon', JSON.stringify(r.motif));
    return R._interne.scannerAttestation(db, { nom_fichier: 'ONCF 12-2021.pdf', mime: 'application/pdf', contenu: Buffer.from('PDF').toString('base64') }, PARAMS, 'u');
  }).then(function (r) {
    var docs = Object.keys(db.store.mp_coffre_docs).map(function (k) { return db.store.mp_coffre_docs[k]; });
    check('fichier strictement identique (même nom, même taille) redéposé : journalisé, rien de redéposé', r.doublon === true && docs[0].versions.length === 2 && /identique/.test(r.motif));
    // DG 04/12 « toujours supprimer les doublons » : même marché, montant différent, attestation PLUS RÉCENTE → pas de seconde fiche, fiche mise à jour.
    R._interne.DEPS.lireReference = function () { var t = 'CLIENT: ONCF\nOBJET: Câblage de la gare\nMARCHE_REF: Marché N° 12/2021 et son avenant n°1\nDATE_FIN: 2022-09-30\nDATE_ATTESTATION: 2023-01-10\nMONTANT: 1300000\nCONFIANCE: haute'; return Promise.resolve({ texte: t, lecture: M.lireReponseReference(t), usage: { input_tokens: 3000, output_tokens: 100 }, modele: 'm' }); };
    return R._interne.scannerAttestation(db, { nom_fichier: 'ONCF decompte definitif.pdf', mime: 'application/pdf', contenu: Buffer.from('PDF-DD').toString('base64') }, PARAMS, 'u');
  }).then(function (r) {
    var docs = Object.keys(db.store.mp_coffre_docs).map(function (k) { return db.store.mp_coffre_docs[k]; }), refs = Object.keys(db.store.mp_references).map(function (k) { return db.store.mp_references[k]; }), h = refs[0].historique[refs[0].historique.length - 1];
    check('même marché (avec avenant), montant différent, attestation plus récente : UNE seule fiche, version 3 au coffre, montant 1 250 000 → 1 300 000, date de fin et année mises à jour, anciens dans l\'historique, motif en clair', r.doublon === true && refs.length === 1 && docs.length === 1 && docs[0].versions.length === 3 && refs[0].montant === 1300000 && refs[0].date_fin === '2022-09-30' && refs[0].annee === 2022 && refs[0].lecture.date_attestation === '2023-01-10' && h.action === 'doublon' && h.mise_a_jour.anciens.montant === 1250000 && /attestation plus récente \(10\/01\/2023\)/.test(r.motif) && /1 250 000,00 DH → 1 300 000,00 DH/.test(r.motif.replace(/\u202f|\u00a0/g, ' ')), JSON.stringify([r.motif, refs[0].montant, refs[0].annee]));
    // Attestation PLUS ANCIENNE du même marché, autre montant : fiche gardée, écart nommé.
    R._interne.DEPS.lireReference = function () { var t = 'CLIENT: ONCF\nOBJET: Câblage de la gare\nMARCHE_REF: 12/2021\nDATE_FIN: 2021-12-31\nDATE_ATTESTATION: 2022-01-15\nMONTANT: 1100000\nCONFIANCE: haute'; return Promise.resolve({ texte: t, lecture: M.lireReponseReference(t), usage: { input_tokens: 3000, output_tokens: 100 }, modele: 'm' }); };
    return R._interne.scannerAttestation(db, { nom_fichier: 'ONCF acompte.pdf', mime: 'application/pdf', contenu: Buffer.from('PDF-AC').toString('base64') }, PARAMS, 'u');
  }).then(function (r) {
    var refs = Object.keys(db.store.mp_references).map(function (k) { return db.store.mp_references[k]; }), h = refs[0].historique[refs[0].historique.length - 1];
    check('attestation plus ancienne du même marché : fiche gardée à 1 300 000, écart de montant nommé dans le motif, montant lu dans l\'historique', r.doublon === true && refs.length === 1 && refs[0].montant === 1300000 && h.mise_a_jour === null && h.montant_lu === 1100000 && /montant lu 1 100 000,00 DH différent de la fiche/.test(r.motif.replace(/\u202f|\u00a0/g, ' ')), JSON.stringify(r.motif));
    // Lecture en confiance moyenne, autre marché, sans date : fiche à confirmer.
    R._interne.DEPS.lireReference = function () { var t = 'CLIENT: OCP\nOBJET: Vidéosurveillance\nMARCHE_REF: 7/2023\nMONTANT: 500000\nCONFIANCE: moyenne'; return Promise.resolve({ texte: t, lecture: M.lireReponseReference(t), usage: { input_tokens: 3000, output_tokens: 100 }, modele: 'm' }); };
    return R._interne.scannerAttestation(db, { nom_fichier: 'OCP.pdf', mime: 'application/pdf', contenu: Buffer.from('PDF3').toString('base64') }, PARAMS, 'u');
  }).then(function (r) {
    var docs = Object.keys(db.store.mp_coffre_docs).map(function (k) { return db.store.mp_coffre_docs[k]; }), refs = Object.keys(db.store.mp_references).map(function (k) { return db.store.mp_references[k]; });
    check('confiance moyenne : fiche créée « à confirmer », sans confirmation automatique', r.fiche.a_confirmer === true && !r.fiche.confirmation && refs.length === 2);
    var prop = M.proposerReferences(refs, [], 'vidéosurveillance', docs, 3);
    check('proposition par AO : attestation rattachée par l\'identifiant du coffre, mention « à confirmer » portée', prop[0].attestation === 'dans le coffre' && prop[0].attestation_coffre_id === r.fiche.attestation_coffre_id && prop[0].a_confirmer === true && /fiche à confirmer/.test(U.htmlChoixReferences(prop, [])));
    var hR = U.htmlReferences(refs, docs, Date.now(), { analyse_ia: true });
    check('écran : bouton « Scanner des attestations », fiche marquée à confirmer avec bouton Confirmer, bandeau de relecture', /data-ref-scanner/.test(hR) && /data-reference-a-confirmer="1"/.test(hR) && /data-ref-confirmer="r/.test(hR) && /data-nb-a-confirmer="1"/.test(hR));
    check('écran sans IA : pas de bouton Scanner', !/data-ref-scanner/.test(U.htmlReferences(refs, docs, Date.now(), { analyse_ia: false })));
    // Lecture en échec : document déposé, fiche vide à saisir, motif gardé.
    R._interne.DEPS.lireReference = function () { return Promise.reject(new Error('délai dépassé')); };
    return R._interne.scannerAttestation(db, { nom_fichier: 'flou.jpg', mime: 'image/jpeg', contenu: Buffer.from('JPG').toString('base64') }, PARAMS, 'u');
  }).then(function (r) {
    check('lecture en échec : attestation quand même déposée, fiche « À CONFIRMER » avec le motif, manquants client et objet', r.analyse.etat === 'echec' && /délai dépassé/.test(r.analyse.motif) && /^À CONFIRMER/.test(r.fiche.client) && r.fiche.lecture.manquants.join() === 'client,objet' && Object.keys(db.store.mp_coffre_docs).length === 3);
    return R._interne.scannerAttestation(db, { nom_fichier: 'gros.pdf', mime: 'application/pdf', contenu: Buffer.alloc(14 * 1024 * 1024, 1).toString('base64') }, Object.assign({}, PARAMS, { plafond_etude_usd: 0.5 }), 'u');
  }).then(function (r) {
    check('au-dessus du plafond : « refusee » nommée, rien envoyé, fiche à saisir', r.analyse.etat === 'refusee' && /plafond/.test(r.analyse.motif) && /^À CONFIRMER/.test(r.fiche.client));
    return R._interne.scannerAttestation(db, { nom_fichier: 'a.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', contenu: 'eA==' }, PARAMS, 'u').then(function () { check('Word : refusé avant tout dépôt', false); }, function (e) { check('Word : refusé avant tout dépôt (400, motif en clair)', e.status === 400 && /PDF, JPEG et PNG/.test(e.message)); });
  }).then(function () {
    return appeler('references', 'POST', { action: 'scanner', nom_fichier: 'x.pdf', mime: 'application/pdf', contenu: Buffer.from('P').toString('base64') }, db).then(function (res) { check('route POST references { action: scanner } : 200 avec fiche et document', res.status === 200 && res.body.fiche && res.body.document); });
  }).then(function () {
    var id = Object.keys(db.store.mp_references).filter(function (k) { return db.store.mp_references[k].client === 'OCP'; })[0];
    return appeler('references', 'POST', { action: 'confirmer', id: id }, db).then(function (res) { check('route confirmer : fiche OCP (confiance moyenne) confirmée à la main', res.status === 200 && res.body.fiche.a_confirmer === false && !res.body.fiche.confirmation.mode); });
  }).then(function () {
    var fs = require('fs'), path = require('path');
    var cl = fs.readFileSync(path.join(__dirname, '..', 'api', 'etude', 'claude.js'), 'utf8'), dce = fs.readFileSync(path.join(__dirname, '..', 'api', 'etude', 'dce.js'), 'utf8');
    check('reference-ia.js n\'est jamais appelé par l\'étude du DCE (claude.js, dce.js)', !/reference-ia/.test(cl) && !/reference-ia/.test(dce));
    CL.client = clientAvant;
  }).catch(function (e) { check('scan : chaîne sans exception', false, e && e.stack); CL.client = clientAvant; }));
})();
/* Tableau des références, de la plus récente à la plus ancienne (DG 03/12/2026). */
(function () {
  console.log('\n=== Tableau des références : ordre et pièce Word ===');
  var refs = [{ id: 'a', client: 'A', objet: 'o', annee: 2020 }, { id: 'b', client: 'B', objet: 'o', date_fin: '2024-03-01' }, { id: 'c', client: 'C', objet: 'o', date_debut: '2024-06-01' }, { id: 'd', client: 'D', objet: 'o' }, { id: 'e', client: 'E', objet: 'o', annee: 2024, archive: true }, { id: 'f', client: 'F', objet: 'o', annee: 2024 }];
  var t = M.trierReferencesRecentes(refs).map(function (r) { return r.id; }).join('');
  check('ordre : début 2024-06 (C), fin 2024-03 (B), année 2024 seule (F) après les dates de 2024, 2020 (A), sans date (D) en dernier, annulée exclue', t === 'cbfad', t);
  var SOp = require('../api/etude/sorties.js');
  (global.__suites = global.__suites || []).push(SOp.tableauReferencesWord({ societe: { raison_sociale: 'Société fictive', ville: 'Casablanca' }, references: refs.concat([{ id: 'g', client: 'G', objet: 'scan', annee: 2025, a_confirmer: true, marche_ref: '9/2025', attestation_coffre_id: 'cx', montant: 500000, domaine: 'réseau' }]), coffre: [{ id: 'cx', type: 'attestation_reference', marche_ref: '9/2025', versions: [{ v: 1, date_validite: null }] }] }).then(function (buf) {
    var fflate = require('../api/node_modules/fflate');
    var z = fflate.unzipSync(new Uint8Array(buf), { filter: function (f) { return f.name === 'word/document.xml'; } });
    var txt = Buffer.from(z['word/document.xml']).toString('utf8').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&apos;/g, "'");
    check('Word : 6 références, de 2025 à 2020, la fiche à confirmer nommée, attestation « dans le coffre », montant formaté, G avant C avant B', /6 références, de 2025 à 2020/.test(txt) && /G \(à confirmer\)/.test(txt) && /dans le coffre/.test(txt) && /500.000,00 DH/.test(txt) && txt.indexOf('G (à confirmer)') < txt.indexOf('\nC\n') && txt.indexOf('\nC\n') < txt.indexOf('\nB\n'), txt.slice(txt.indexOf('1. Références'), txt.indexOf('1. Références') + 300));
    check('Word générique : pas d\'AO sur la page de garde, répartition par domaine', !/APPEL D'OFFRES/.test(txt) && /Répartition par domaine/.test(txt) && /réseau\s+1/.test(txt.replace(/\n+/g, ' ')));
    return SOp.tableauReferencesWord({ societe: {}, references: [] });
  }).then(function (buf) {
    var fflate = require('../api/node_modules/fflate');
    var z = fflate.unzipSync(new Uint8Array(buf), { filter: function (f) { return f.name === 'word/document.xml'; } });
    check('Word sans référence : phrase explicite, aucun tableau vide', /Aucune référence enregistrée/.test(Buffer.from(z['word/document.xml']).toString('utf8')));
    var fs = require('fs'), path = require('path');
    check('route references-tableau déclarée', /"referencesTableau"/.test(fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8')) && JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'api', 'referencesTableau', 'function.json'), 'utf8')).bindings[0].route === 'references-tableau');
  }).catch(function (e) { check('tableau des références : sans exception', false, e && e.stack); }));
})();

/* Lot scanné (DG 04/12/2026, « toutes les attestations d'un coup dans le chargeur ») : un PDF réel de 12 pages, lecture page par page
 * interceptée, regroupement, assemblage en deux paquets. Enchaîné APRÈS les suites précédentes (elles partagent DEPS). */
(function () {
  var LP = require('../api/etude/lot-pdf.js');
  var PDFDocument = require('../api/node_modules/pdf-lib').PDFDocument;
  console.log('\n=== Lot scanné : classement des pages, découpage, chemin réel ===');
  var lp = M.lireReponseReference('PAGE: Suite\nDATE_ATTESTATION: 2022-04-20');
  check('lecture : PAGE reconnue (suite), insensible à la casse ; valeur inconnue ignorée et nommée', lp.page === 'suite' && M.lireReponseReference('PAGE: milieu').page === null && M.lireReponseReference('PAGE: milieu').lignes_ignorees.length === 1);
  var p1 = M.lireReponseReference('CLIENT: ONCF\nOBJET: a'), pOcp = M.lireReponseReference('CLIENT: OCP\nOBJET: b'), pVide = M.lireReponseReference('DATE_FIN: 2020-01-01');
  check('classement : première page toujours début ; vierge prime ; sans PAGE : rien lu → suite, même client → suite, autre client → début', M.classerPageLot(M.lireReponseReference('PAGE: suite\nCLIENT: X'), null, 1) === 'debut' && M.classerPageLot(M.lireReponseReference('PAGE: vierge'), p1, 2) === 'vierge' && M.classerPageLot(pVide, p1, 2) === 'suite' && M.classerPageLot(M.lireReponseReference('CLIENT: oncf'), p1, 2) === 'suite' && M.classerPageLot(pOcp, p1, 2) === 'debut');
  var fu = M.fusionnerLecturesLot([M.lireReponseReference('CLIENT: ONCF\nOBJET: a\nCONFIANCE: haute'), M.lireReponseReference('MONTANT: 100\nCLIENT: autre\nCONFIANCE: basse')]);
  check('fusion : première valeur lue par champ, confiance la plus basse', fu.client === 'ONCF' && fu.montant === 100 && fu.confiance === 'basse');
  check('libellé de pages', M.libellePages([4]) === 'page 4' && M.libellePages([1, 2, 3]) === 'pages 1-3');
  check('clé de doublon (DG 04/12 « toujours supprimer les doublons ») : « Marché N° 27/DH/BG/2016 » = « Marché négocié N° 27/DH/BG/2016 » = « 27/DH/BG/2016 » ; l\'avenant ignoré ; MÊME MARCHÉ À MONTANTS DIFFÉRENTS → même clé (37/DH/BG/2012) ; sans marché : client + montant ; rien → null', M.cleDoublonReference({ marche_ref: 'Marché N° 27/DH/BG/2016', montant: 27437724 }) === M.cleDoublonReference({ marche_ref: 'Marché négocié N° 27/DH/BG/2016', montant: 27437724.4 }) && M.normaliserMarche('Marché n°11/DH/BG/2016 et son avenant n°1') === '11/DH/BG/2016' && M.cleDoublonReference({ marche_ref: 'Marché N° 37/DH/BG/2012', montant: 8470879.2 }) === M.cleDoublonReference({ marche_ref: '37/DH/BG/2012', montant: 8889570.91 }) && M.cleDoublonReference({ client: 'Concentrix Maroc SASU', montant: 13122605.65 }) === 'C:concentrix maroc sasu|13122606' && M.cleDoublonReference({ client: 'X' }) === null);
  check('confirmation automatique : haute + client + objet + (marché ou montant) ; refusée en confiance moyenne ou sans client', M.confirmationAutomatique({ confiance: 'haute', client: 'A', objet: 'B', marche_ref: '1/2' }) && M.confirmationAutomatique({ confiance: 'haute', client: 'A', objet: 'B', montant: 5 }) && !M.confirmationAutomatique({ confiance: 'moyenne', client: 'A', objet: 'B', marche_ref: '1/2' }) && !M.confirmationAutomatique({ confiance: 'haute', client: null, objet: 'B', marche_ref: '1/2' }) && !M.confirmationAutomatique({ confiance: 'haute', client: 'A', objet: 'B' }));
  check('normalisation du n° de marché (lot DG 04/12) : zéros de tête (02/DEF/2021 = n°2/DEF/2021 ; 08/HCEFLCD/2010 = 8/HCEFLCD/2010), « +AV n°1 » et parenthèses « (passé par A/O …) » ignorés, lots distincts gardés distincts, 10/2014 intact', M.normaliserMarche('02/DEF/2021') === M.normaliserMarche('n°2/DEF/2021') && M.normaliserMarche('08/HCEFLCD/2010') === M.normaliserMarche('Marché N° 8/HCEFLCD/2010') && M.normaliserMarche('334/DGDM/ADN/2015+AV n°1') === '334/DGDM/ADN/2015' && M.normaliserMarche('Marché N° 682/2019 (passé par A/O N° 84/2019)') === '682/2019' && M.normaliserMarche('AO 06/2021 - Lot 2') !== M.normaliserMarche('AO 06/2021 - Lot 1') && M.normaliserMarche('10/2014') === '10/2014' && M.normaliserMarche('100/2020') === '100/2020', JSON.stringify([M.normaliserMarche('n°2/DEF/2021'), M.normaliserMarche('334/DGDM/ADN/2015+AV n°1'), M.normaliserMarche('Marché N° 682/2019 (passé par A/O N° 84/2019)')]));
  check('mise à jour par attestation plus récente : montant / date_fin / année changés + anciens gardés ; attestation plus ancienne ou même date → null ; sans date → null', JSON.stringify(M.miseAJourDoublon({ montant: 8470879.2, date_fin: '2015-07-28', annee: 2015, lecture: { date_attestation: '2017-12-04' } }, { montant: 8889570.91, date_fin: '2016-07-28', annee: 2016, date_attestation: '2018-03-28' })) === '{"champs":{"montant":8889570.91,"date_fin":"2016-07-28","annee":2016},"anciens":{"montant":8470879.2,"date_fin":"2015-07-28","annee":2015},"date_attestation":"2018-03-28","ancienne_date_attestation":"2017-12-04"}' && M.miseAJourDoublon({ montant: 1, lecture: { date_attestation: '2018-03-28' } }, { montant: 2, date_attestation: '2017-12-04' }) === null && M.miseAJourDoublon({ montant: 1, lecture: { date_attestation: '2018-03-28' } }, { montant: 2, date_attestation: '2018-03-28' }) === null && M.miseAJourDoublon({ montant: 1, lecture: {} }, { montant: 2, date_attestation: '2018-03-28' }) === null && M.miseAJourDoublon({ montant: 1, lecture: { date_attestation: '2017-01-01' } }, { montant: 1, date_attestation: '2018-03-28' }) === null);
  check('compléments d\'un doublon : seuls les champs vides, jamais d\'écrasement', JSON.stringify(M.complementsDoublon({ date_fin: null, annee: 2020, montant: 10 }, { date_fin: '2021-01-01', annee: 2021, montant: 99, lieu: 'Rabat' })) === '{"date_fin":"2021-01-01","lieu":"Rabat"}' && M.complementsDoublon({ date_fin: 'x' }, { date_fin: 'y' }) === null);

  var suitesAvant = (global.__suites || []).slice();
  (global.__suites = global.__suites || []).push(Promise.all(suitesAvant).then(function () {
    var CL = require('../api/etude/claude.js'); var clientAvant = CL.client; CL.client = function () { return {}; };
    var blobs = {}, appels = [];
    R._interne.DEPS.televerser = function (blob, octets, mime) { blobs[blob] = { octets: Buffer.from(octets), mime: mime }; return Promise.resolve(); };
    R._interne.DEPS.telecharger = function (blob) { return blobs[blob] ? Promise.resolve(blobs[blob].octets) : Promise.reject(new Error('blob absent ' + blob)); };
    var REPONSES = { 1: 'PAGE: debut\nCLIENT: ONCF\nOBJET: Câblage de la gare\nMARCHE_REF: 12/2021\nCONFIANCE: haute', 2: 'PAGE: suite\nDATE_ATTESTATION: 2022-04-20\nMONTANT: 1250000\nCONFIANCE: moyenne', 3: 'PAGE: vierge',
      5: 'PAGE: debut\nCLIENT: OCP\nOBJET: Vidéosurveillance', 6: 'CLIENT: OCP\nOBJET: Vidéosurveillance du site', 7: 'PAGE: debut\nCLIENT: ADM\nOBJET: Fibre', 8: 'CLIENT: ONEE\nOBJET: Téléphonie',
      9: 'PAGE: debut\nCLIENT: C9\nOBJET: o', 10: 'PAGE: debut\nCLIENT: C10\nOBJET: o', 11: 'PAGE: debut\nCLIENT: C11\nOBJET: o', 12: 'PAGE: debut\nCLIENT: C12\nOBJET: o' };
    R._interne.DEPS.lireReference = function (octets, mime, ctx, modele) {
      appels.push({ page: ctx.lot && ctx.lot.page, precedente: ctx.lot && ctx.lot.precedente, nom: ctx.nom_fichier, octets: octets.length });
      if (ctx.lot.page === 4) return Promise.reject(new Error('délai dépassé'));
      var t = REPONSES[ctx.lot.page]; return Promise.resolve({ texte: t, lecture: M.lireReponseReference(t), usage: { input_tokens: 3500, output_tokens: 120 }, modele: modele });
    };
    var db = fauxDb({ mp_references: [], mp_coffre_docs: [] }), lotId;
    return PDFDocument.create().then(function (pdf) {
      for (var i = 1; i <= 12; i++) { var pg = pdf.addPage([595, 842]); pg.drawText('Page ' + i, { x: 50, y: 790, size: 18 }); }
      return pdf.save({ useObjectStreams: false });
    }).then(function (oct) {
      var b64 = Buffer.from(oct).toString('base64');
      return LP.nombrePages(Buffer.from(oct)).then(function (n) { check('pdf-lib : 12 pages comptées', n === 12); return LP.extrairePages(Buffer.from(oct), [3, 4]); }).then(function (ex) { return LP.nombrePages(ex); }).then(function (n) {
        check('extraction : les pages 3-4 font un PDF de 2 pages', n === 2);
        return appeler('references', 'POST', { action: 'lot_ouvrir', nom_fichier: 'scan.jpg', mime: 'image/jpeg', contenu: 'eA==' }, db);
      }).then(function (res) {
        check('lot JPEG : refusé 400, motif en clair', res.status === 400 && /PDF/.test(res.body.error));
        return appeler('references', 'POST', { action: 'lot_ouvrir', nom_fichier: 'chargeur 04-12.pdf', mime: 'application/pdf', contenu: b64 }, db);
      });
    }).then(function (res) {
      lotId = res.body.lot_id;
      var lots = Object.keys(db.store.mp_lots_scan || {});
      check('lot_ouvrir : 200, 12 pages, fiche de lot créée, original conservé dans le blob lots/<id>/original.pdf', res.status === 200 && res.body.pages === 12 && lots.length === 1 && blobs['lots/' + lotId + '/original.pdf'] && db.store.mp_lots_scan[lotId].etat === 'ouvert', JSON.stringify(res.body));
      return appeler('references', 'POST', { action: 'lot_assembler', lot_id: lotId }, db);
    }).then(function (res) {
      check('assembler avant lecture : 400, pages restantes nommées', res.status === 400 && /Pages restantes.*1, 2, 3/.test(res.body.error), JSON.stringify(res.body));
      var p = 0, dernier;
      var lire = function () { p++; if (p > 12) return dernier; return appeler('references', 'POST', { action: 'lot_page', lot_id: lotId, page: p }, db).then(function (r) { dernier = r; if (p === 2) check('page 2 : 200, 2 lues, 1 attestation repérée, classée suite', r.status === 200 && r.body.lues === 2 && r.body.attestations_detectees === 1 && r.body.classe === 'suite', JSON.stringify(r.body)); if (p === 4) check('page 4 (échec IA) : 200, état echec nommé, la lecture continue', r.status === 200 && r.body.etat_page === 'echec' && /délai dépassé/.test(r.body.motif)); return lire(); }); };
      return lire();
    }).then(function (res) {
      check('page 12 : 12 lues, 9 attestations repérées (ONCF 2 pages, page 4 à part, OCP 2 pages, ADM, ONEE, C9-C12), coût cumulé', res.body.lues === 12 && res.body.attestations_detectees === 9 && res.body.cout_usd > 0, JSON.stringify(res.body));
      check('chaque page part seule (PDF d\'une page), avec son rang et l\'attestation précédente : p2 ← ONCF, p5 ← ONCF (3 vierge, 4 non lue), p7 ← OCP', appels.length === 12 && appels[1].precedente === 'ONCF — Câblage de la gare' && appels[4].precedente === 'ONCF — Câblage de la gare' && /^OCP — Vidéosurveillance/.test(appels[6].precedente) && appels[0].precedente === null && appels.every(function (a) { return a.octets > 0 && a.octets < 4000; }), JSON.stringify(appels.map(function (a) { return [a.page, a.precedente, a.octets]; })));
      return appeler('references', 'POST', { action: 'lot_page', lot_id: lotId, page: 1 }, db);
    }).then(function (res) {
      check('page déjà lue rejouée : pas de nouvel appel IA', res.status === 200 && appels.length === 12);
      return appeler('references', 'POST', { action: 'lot_assembler', lot_id: lotId }, db);
    }).then(function (res) {
      check('assemblage 1er paquet : 6 attestations sur 9 créées, non terminé', res.status === 200 && res.body.fait === 6 && res.body.total === 9 && res.body.termine === false, JSON.stringify(res.body));
      return appeler('references', 'POST', { action: 'lot_assembler', lot_id: lotId }, db);
    }).then(function (res) {
      var refs = Object.keys(db.store.mp_references).map(function (k) { return db.store.mp_references[k]; }), docs = Object.keys(db.store.mp_coffre_docs).map(function (k) { return db.store.mp_coffre_docs[k]; });
      check('assemblage 2e paquet : terminé, 9 résultats, page 3 vierge nommée écartée', res.body.termine === true && res.body.fait === 9 && res.body.resultats.length === 9 && res.body.vierges.length === 1 && res.body.vierges[0].n === 3 && /vierge/.test(res.body.vierges[0].motif), JSON.stringify(res.body.vierges));
      var oncf = refs.filter(function (r) { return r.client === 'ONCF'; })[0], ocp = refs.filter(function (r) { return r.client === 'OCP'; })[0], p4 = refs.filter(function (r) { return r.lecture && r.lecture.lot && r.lecture.lot.pages.join() === '4'; })[0], onee = refs.filter(function (r) { return r.client === 'ONEE'; })[0];
      check('9 fiches à confirmer, source scan, chacune rattachée au lot et à ses pages', refs.length === 9 && refs.every(function (r) { return r.a_confirmer && r.source === 'scan' && r.lecture.lot.id === lotId && r.attestation_coffre_id; }));
      check('ONCF : pages 1-2 fusionnées (marché p.1, montant et date p.2), année 2022, confiance la plus basse, pages en remarque', oncf && oncf.lecture.lot.pages.join() === '1,2' && oncf.marche_ref === '12/2021' && oncf.montant === 1250000 && oncf.annee === 2022 && oncf.lecture.confiance === 'moyenne' && /pages 1-2/.test(oncf.remarque), JSON.stringify(oncf));
      check('OCP : page 6 sans PAGE mais même client → rattachée (pages 5-6) ; ONEE sans PAGE, autre client → attestation à part', ocp && ocp.lecture.lot.pages.join() === '5,6' && onee && onee.lecture.lot.pages.join() === '8');
      check('page 4 non lue : fiche à part « À CONFIRMER », motif « page 4 non lue : … délai dépassé », état echec', p4 && /^À CONFIRMER/.test(p4.client) && p4.lecture.etat === 'echec' && /page 4 non lue/.test(p4.lecture.motif) && /délai dépassé/.test(p4.lecture.motif), JSON.stringify(p4 && p4.lecture));
      var dOncf = docs.filter(function (d) { return d.id === oncf.attestation_coffre_id; })[0];
      check('coffre : 9 documents attestation_reference d\'origine scan_lot, pages portées', docs.length === 9 && docs.every(function (d) { return d.type === 'attestation_reference' && d.origine === 'scan_lot' && d.lot && d.lot.id === lotId; }) && dOncf.lot.pages.join() === '1,2');
      return LP.nombrePages(blobs[dOncf.versions[0].blob].octets).then(function (n) {
        check('le PDF ONCF du coffre a 2 pages, nommé avec ses pages', n === 2 && /pages 1-2/.test(dOncf.versions[0].nom_fichier));
        var dOcp = docs.filter(function (d) { return d.id === ocp.attestation_coffre_id; })[0]; return LP.nombrePages(blobs[dOcp.versions[0].blob].octets);
      }).then(function (n) { check('le PDF OCP du coffre a 2 pages', n === 2); });
    }).then(function () {
      /* Premier lot réel de certificats (23/12/2026) : 12 PDF d'une page ressortaient en page blanche (lus « vierges »). */
      return (async function () {
        var d1 = await PDFDocument.create(); d1.addPage([200, 200]); var o1 = Buffer.from(await d1.save({ useObjectStreams: false }));
        var d3 = await PDFDocument.create(); d3.addPage([200, 200]); d3.addPage([210, 210]); d3.addPage([220, 220]); var o3 = Buffer.from(await d3.save({ useObjectStreams: false }));
        var protege = function (oct) { var s = oct.toString('latin1'), k = s.lastIndexOf('trailer'); return Buffer.from(s.slice(0, k) + s.slice(k).replace('<<', '<< /Encrypt << /Filter /Standard >>'), 'latin1'); };
        var p1 = protege(o1), p3 = protege(o3);
        check('PDF d\'une page, sa page demandée : le fichier d\'origine est rendu TEL QUEL (octet pour octet), protégé ou non ; tout un document dans l\'ordre : pareil', (await LP.extrairePages(o1, [1])).equals(o1) && (await LP.extrairePages(p1, [1])).equals(p1) && (await LP.extrairePages(o3, [1, 2, 3])).equals(o3));
        check('une partie d\'un PDF ordinaire : extraite comme avant (1 page ; 2 pages dans l\'ordre demandé)', (await LP.nombrePages(await LP.extrairePages(o3, [2]))) === 1 && (await LP.nombrePages(await LP.extrairePages(o3, [3, 1]))) === 2);
        var refus = null; try { await LP.extrairePages(p3, [2]); } catch (e) { refus = e; }
        check('une partie d\'un PDF PROTÉGÉ : refus nommé (400), jamais une page blanche ; ses pages se comptent', !!refus && refus.status === 400 && refus.pdf_protege === true && /PDF protégé/.test(refus.message) && (await LP.nombrePages(p3)) === 3);
      })();
    }).then(function () {
      var fs = require('fs'), path = require('path'), ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'etude-ui.js'), 'utf8');
      check('écran : case « lot » dans le formulaire de scan, enchaînement ouvrir → page → assembler, colonne Pages au bilan', /data-scan-lot/.test(ui) && /lot_ouvrir/.test(ui) && /lot_page/.test(ui) && /lot_assembler/.test(ui) && /<th>Pages<\/th>/.test(ui) && /libellePages/.test(ui));
      check('plafond : 200 pages par lot, 6 attestations par appel d\'assemblage', R._interne.LOT_MAX_PAGES === 200 && R._interne.LOT_GROUPES_PAR_APPEL === 6);
      var RIA = require('../api/etude/reference-ia.js'); var rq = RIA.requete(Buffer.from('x'), 'application/pdf', { nom_fichier: 'lot.pdf', lot: { page: 2, pages: 9, precedente: 'ONCF — a' } }, 'm');
      check('consigne de page : PAGE en première ligne, rang et attestation précédente dans le contexte ; sans lot, consigne inchangée', /^Page 2 sur 9/.test(rq.messages[0].content[1].text) && /ONCF — a/.test(rq.messages[0].content[1].text) && /\nPAGE: debut \| suite \| vierge/.test(rq.messages[0].content[1].text) && !/PAGE:/.test(RIA.requete(Buffer.from('x'), 'application/pdf', { nom_fichier: 'a.pdf' }, 'm').messages[0].content[1].text));
      CL.client = clientAvant;
    }).catch(function (e) { check('lot scanné : sans exception', false, e && e.stack); });
  }));
})();

/* Coffre : les attestations de bonne exécution dans une section compacte (DG 04/12/2026, 42 attestations scannées), sans notion de validité,
 * de la plus récente à la plus ancienne ; une longue liste de documents annulés se replie. */
(function () {
  console.log('\n=== Coffre : section compacte des attestations ===');
  var docs = [{ id: 'f', type: 'attestation_fiscale', versions: [{ v: 1, ext: 'pdf', blob: 'f/1.pdf', date_emission: '2026-03-31', date_validite: '2027-03-31', depose_le: '2026-11-17' }] },
    { id: 'a1', type: 'attestation_reference', marche_ref: '12/2021', libelle: 'Attestation de bonne exécution — ONCF (marché 12/2021)', versions: [{ v: 1, ext: 'pdf', blob: 'a1/v1.pdf', nom_fichier: 'x.pdf', date_emission: '2022-04-20', depose_le: '2026-12-04' }] },
    { id: 'a2', type: 'attestation_reference', marche_ref: '9/2025', libelle: 'Attestation de bonne exécution — ANEF (marché 9/2025)', versions: [{ v: 1, ext: 'pdf', blob: 'a2/v1.pdf', nom_fichier: 'y.pdf', date_emission: '2026-01-10', depose_le: '2026-12-04' }] }];
  for (var i = 0; i < 12; i++) docs.push({ id: 'z' + i, type: 'attestation_reference', archive: true, annulation: { le: '2026-12-04', par: 'u', motif: 'Doublon' }, versions: [] });
  var h = U.htmlCoffre(docs, Date.parse(LE), null, { rappel_jours: 30, analyse_ia: true });
  var sec = h.slice(h.indexOf('data-attestations='), h.indexOf('data-annules='));
  check('section « Attestations de bonne exécution » : 2 attestations, la plus récente (ANEF 2026) avant ONCF 2022, client sans le préfixe du libellé', /data-attestations="2"/.test(h) && sec.indexOf('ANEF') < sec.indexOf('ONCF') && /<td>ONCF<\/td>/.test(sec));
  check('chaque ligne : Voir, Modifier, Annuler ; aucune mention de validité ; hors du tableau principal, pas de ligne « Absent du coffre » pour ce type', /data-voir-coffre="a1"/.test(sec) && /data-annuler-coffre="a1"/.test(sec) && !/validit/.test(sec) && h.indexOf('data-coffre-id="a1"') > h.indexOf('data-attestations=') && !/<td>Attestation de bonne exécution \(par marché\)<\/td><td colspan/.test(h));
  check('12 documents annulés : section repliée avec le compte ; 1 seul : tableau direct', /data-annules="12"/.test(h) && /<details><summary[^>]*>12 documents annulés/.test(h) && !/<details>/.test(U.htmlCoffre(docs.slice(0, 4), Date.parse(LE), null, {})));
  check('sans attestation : section présente avec le renvoi vers Références clients', /data-attestations="0"/.test(U.htmlCoffre(docs.slice(0, 1), Date.parse(LE), null, {})) && /Références clients/.test(U.htmlCoffre(docs.slice(0, 1), Date.parse(LE), null, {})));
})();
