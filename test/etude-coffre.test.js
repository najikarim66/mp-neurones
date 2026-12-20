/* =========================================================================
 * GATE — Étude d'AO : une pièce du coffre EXPIRÉE (ou qui expire avant le dépôt) est
 * détectée, sort en rouge dans le dossier avec « Demander la nouvelle », et compte dans
 * « manquantes ou expirées ». Alerte avant l'expiration (rubrique à traiter, délai paramétré, défaut 30 jours).
 * Demande d'Imane 03/12/2026 : qualifications J et K, nom du fichier affiché, Modifier / Annuler (journalisés, rien d'effacé),
 * lecture IA des dates (analyse de la réponse, application sans écraser une saisie, écarts), rendu de l'écran.
 * Lancer : node test/etude-coffre.test.js
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }
var M, U, F;
try { M = require('../public/etude-calc.js'); U = require('../public/etude-ui.js'); F = require('./fixtures/etude-fixture.js'); }
catch (e) { check("modules de l'étude présents", false, e.message); fin(); }
if (typeof M.etatPieceCoffre !== 'function') { check('MPEtude.etatPieceCoffre existe', false); fin(); }
var doc = function (val) { return { id: 'c1', type: 'cnss', versions: [{ v: 1, date_validite: val }, { v: 2, date_validite: val }] }; };

console.log("\n=== État d'une pièce à la date de dépôt ===");
var a = M.etatPieceCoffre(doc('2026-10-20'), '2026-11-13', '2026-11-01');
check("validité 20/10, aujourd'hui 01/11 : expirée, rouge", a.etat === 'expire' && a.rouge, JSON.stringify(a));
var b = M.etatPieceCoffre(doc('2026-11-10'), '2026-11-13', '2026-11-01');
check('validité 10/11, dépôt 13/11 : expire AVANT le dépôt, rouge', b.etat === 'expire_avant_depot' && b.rouge && /avant le dépôt du 13\/11\/2026/.test(b.libelle), JSON.stringify(b));
var c = M.etatPieceCoffre(doc('2026-11-13'), '2026-11-13', '2026-11-01');
check('validité = jour du dépôt : valide', c.etat === 'valide' && !c.rouge, JSON.stringify(c));
check('aucun document : absent, rouge', M.etatPieceCoffre(null, '2026-11-13', '2026-11-01').etat === 'absent');
check('version COURANTE = la dernière déposée', M.versionCourante({ versions: [{ v: 1 }, { v: 2 }] }).v === 2);

console.log('\n=== Dossier de réponse ===');
var l = M.ligneDossier({ dossier: 'ADMINISTRATIF', piece: 'Attestation de la CNSS', sources: [] }, { coffre: F.COFFRE, dateDepot: '2026-11-13', aujourdhui: '2026-11-01' });
check('CNSS (fixture : expirée le 20/10) : état « expirée »', l.etat === 'expiree', JSON.stringify(l));
check('action « Demander la nouvelle »', l.action === 'Demander la nouvelle');
var lf = M.ligneDossier({ dossier: 'ADMINISTRATIF', piece: 'Attestation fiscale', sources: [] }, { coffre: F.COFFRE, dateDepot: '2026-11-13', aujourdhui: '2026-11-01' });
check('attestation fiscale valide : « jointe »', lf.etat === 'jointe' && /12\/03\/2027/.test(lf.detail), JSON.stringify(lf));
var lq = M.ligneDossier({ dossier: 'ADMINISTRATIF', piece: 'Attestation de qualification', sources: [] }, { coffre: F.COFFRE, dateDepot: '2026-11-13', aujourdhui: '2026-11-01' });
check('qualification absente du coffre : « à obtenir »', lq.etat === 'a_obtenir');
var cpt = M.compteursDossier([l, lf, lq]);
check('compteurs : 3 exigées, 1 prête, 2 manquantes ou expirées', cpt.exigees === 3 && cpt.pretes === 1 && cpt.manquantes === 2, JSON.stringify(cpt));

console.log('\n=== Libellés réels des RC (recette du 01/11/2026) ===');
var ctxR = { coffre: [], dateDepot: '2026-11-11', aujourdhui: '2026-11-01' };
var dh = M.ligneDossier({ dossier: 'ADMINISTRATIF', piece: "Une déclaration sur l'honneur, en un exemplaire unique, qui doit comporter les mentions prévues à l'article 29 du décret précité." }, ctxR);
check("« déclaration sur l'honneur » (libellé réel) : rédigée par MP", dh.origine === 'redige' && dh.type === 'declaration_honneur', JSON.stringify(dh));
var grp = M.ligneDossier({ dossier: 'ADMINISTRATIF', piece: "En cas de groupement : la convention constitutive du groupement prévue à l'article 150 du décret précité." }, ctxR);
var etr = M.ligneDossier({ dossier: 'ADMINISTRATIF', piece: "l'équivalent des attestations visées aux paragraphes a), b) et c) ci-dessus" }, ctxR);
check('groupement : « sans objet pour Neurones »', grp.etat === 'sans_objet', JSON.stringify(grp));
check('équivalent étranger : « sans objet pour Neurones »', etr.etat === 'sans_objet');
var abs = M.ligneDossier({ dossier: 'ADDITIF', piece: "ABSENT : le RC n'exige aucun dossier additif" }, ctxR);
check('« ABSENT » rendu par l\'analyse : « non exigé par le RC », pas une pièce manquante', abs.etat === 'non_exige', JSON.stringify(abs));
var c2 = M.compteursDossier([dh, grp, etr, abs]);
check('compteurs : 1 exigée, 3 hors compteurs nommées (sans objet)', c2.exigees === 1 && c2.manquantes === 0 && c2.sans_objet === 3, JSON.stringify(c2));

console.log('\n=== Alerte 15 jours ===');
var docs = [doc('2026-11-10'), { id: 'c2', type: 'rib', versions: [{ v: 1, date_validite: '2026-12-31' }] }, { id: 'c3', type: 'statuts', versions: [{ v: 1 }] }];
var al = M.alertesCoffre(docs, '2026-11-01', 15);
check('expire le 10/11 (sous 15 jours) : alerte « expire_bientot »', al.length === 2 && al[0].id === 'c1' && al[0].genre === 'expire_bientot', JSON.stringify(al));
check("expire le 31/12 : pas d'alerte ; SANS validité ni règle du type (DG 20/12/2026) : « validité à renseigner », dans la rubrique à traiter", al.length === 2 && al[1].id === 'c3' && al[1].genre === 'a_renseigner' && /Validité à renseigner/.test(al[1].texte));
check('statuts avec règle « sans expiration » : aucune alerte', M.alertesCoffre(docs, '2026-11-01', 15, { statuts: { regle: 'sans_expiration' } }).length === 1);
check('règle « durée » 180 jours depuis l\'émission : date de fin calculée, alerte quand elle approche', M.etatPieceCoffre({ type: 'cnss', versions: [{ v: 1, date_emission: '2026-06-01' }] }, null, '2026-12-01', { cnss: { regle: 'duree', jours: 180 } }).etat === 'expire' && M.etatPieceCoffre({ type: 'cnss', versions: [{ v: 1, date_emission: '2026-06-01' }] }, null, '2026-12-01', { cnss: { regle: 'duree', jours: 365 } }).libelle === "Valide jusqu'au 01/06/2027 (durée du type)");
check('règle « durée » sans date d\'émission : à renseigner, pas de durée supposée', M.etatPieceCoffre({ type: 'cnss', versions: [{ v: 1 }] }, null, '2026-11-20', { cnss: { regle: 'duree', jours: 180 } }).etat === 'a_renseigner');
check('date « ia » non confirmée = proposition, pas une validité acquise', M.etatPieceCoffre({ type: 'cnss', versions: [{ v: 1, date_validite: '2027-01-01', date_validite_source: 'ia' }] }, null, '2026-11-20').etat === 'a_renseigner' && M.etatPieceCoffre({ type: 'cnss', versions: [{ v: 1, date_validite: '2027-01-01', date_validite_source: 'ia_confirmee' }] }, null, '2026-11-20').etat === 'valide');
check('attestation de bonne exécution : sans validité par nature, jamais « à renseigner »', M.alertesCoffre([{ id: 'a', type: 'attestation_reference', versions: [{ v: 1 }] }], '2026-11-01', 15).length === 0);
check('déjà expiré : alerte « Expiré le »', M.alertesCoffre([doc('2026-10-20')], '2026-11-01', 15)[0].texte === 'Expiré le 20/10/2026');

console.log('\n=== Écrans rendus ===');
var html = U.htmlEtude(F.reponseApi(), { onglet: 'etude' }, Date.parse('2026-11-01T09:00:00Z')).html;
var row = (html.match(/<tr data-piece="cnss"[^>]*>(?:(?!<\/tr>).)*<\/tr>/) || [''])[0];
check('dossier : ligne CNSS rendue « Expirée » en rouge', /data-etat="expiree"/.test(row) && /et-tag bad">Expirée/.test(row), row.slice(0, 300));
check('dossier : bouton « Demander la nouvelle »', /Demander la nouvelle<\/button>/.test(row));
var hc = U.htmlCoffre(F.COFFRE, Date.parse('2026-11-01T09:00:00Z'));
check('coffre : rubrique « À traiter » avec 2 documents (CNSS expirée, statuts à validité à renseigner — DG 20/12/2026)', /data-a-traiter="2"/.test(hc) && /Attestation CNSS — Expiré le 20\/10\/2026/.test(hc) && /Statuts — Validité à renseigner/.test(hc), (hc.match(/data-a-traiter="\d+"/) || [''])[0]);
check('coffre : type absent nommé « Absent du coffre »', /Absent du coffre/.test(hc));

console.log('\n=== Qualifications J et K (demande d\'Imane 03/12/2026) ===');
var tj = M.COFFRE_TYPES.filter(function (x) { return x.cle === 'qualification_j'; })[0], tk = M.COFFRE_TYPES.filter(function (x) { return x.cle === 'qualification_k'; })[0];
check('deux rubriques distinctes, famille « qualification », secteurs J et K nommés', tj && tk && tj.famille === 'qualification' && tk.famille === 'qualification' && tj.secteur === 'J' && tk.secteur === 'K' && /secteur J/.test(tj.l) && /secteur K/.test(tk.l));
check('« qualification » exigée par le RC accepte J, K et l\'autre qualification ; « cnss » ne vaut que pour elle-même', M.typesCoffreCompatibles('qualification').length === 3 && M.typesCoffreCompatibles('cnss').join() === 'cnss');
var qJ = { id: 'qj', type: 'qualification_j', libelle: 'Qualification J', versions: [{ v: 1, date_validite: '2027-06-30' }] };
var qK = { id: 'qk', type: 'qualification_k', libelle: 'Qualification K', versions: [{ v: 1, date_validite: '2027-06-30' }] };
var qKexp = { id: 'qk2', type: 'qualification_k', libelle: 'Qualification K expirée', versions: [{ v: 1, date_validite: '2026-01-01' }] };
var ctxQ = { coffre: [qKexp, qK, qJ], dateDepot: '2026-12-20', aujourdhui: '2026-12-03' };
check('RC : « qualification secteur J classe 3 » → la pièce J est jointe', M.ligneDossier({ dossier: 'TECHNIQUE', piece: 'Certificat de qualification et de classification secteur J classe 3' }, ctxQ).coffreId === 'qj');
check('RC : « secteur K » → la K VALIDE, pas la K expirée', M.ligneDossier({ dossier: 'TECHNIQUE', piece: 'Qualification secteur K' }, ctxQ).coffreId === 'qk');
var lqs = M.ligneDossier({ dossier: 'TECHNIQUE', piece: 'Certificat de qualification et de classification' }, ctxQ);
check('RC sans secteur, deux qualifications valides possibles → une valide rapprochée mais « à vérifier » (DG 20/12/2026 : rapprochement sans certitude)', lqs.etat === 'a_verifier' && lqs.coffreId && /documents du coffre peuvent répondre/.test(lqs.detail) && lqs.action === 'Vérifier dans le coffre', JSON.stringify(lqs));
check('RC sans secteur, UNE seule qualification valide → jointe', M.ligneDossier({ dossier: 'TECHNIQUE', piece: 'Certificat de qualification et de classification' }, { coffre: [qKexp, qJ], dateDepot: '2026-12-20', aujourdhui: '2026-12-03' }).etat === 'jointe');
check('seule une qualification expirée : « expirée » (rouge), pas « à obtenir »', M.ligneDossier({ dossier: 'TECHNIQUE', piece: 'Certificat de qualification' }, { coffre: [qKexp], dateDepot: '2026-12-20', aujourdhui: '2026-12-03' }).etat === 'expiree');
check('document annulé ou versions toutes annulées : ignoré (« à obtenir »)', M.ligneDossier({ dossier: 'TECHNIQUE', piece: 'Certificat de qualification' }, { coffre: [Object.assign({}, qJ, { archive: true }), { id: 'x', type: 'qualification_k', versions: [{ v: 1, annulee: { le: '2026-12-01', motif: 'm' } }] }], aujourdhui: '2026-12-03' }).etat === 'a_obtenir');

console.log('\n=== Versions annulées, nom du fichier ===');
var dv = { versions: [{ v: 1, nom_fichier: 'a.pdf', taille: 96000 }, { v: 2, nom_fichier: 'b.pdf', taille: 1572864, annulee: { le: '2026-12-02T10:00:00Z', motif: 'doublon' } }] };
check('version courante = dernière NON annulée', M.versionCourante(dv).v === 1);
check('nom du fichier avec sa taille : « a.pdf (94 Ko) », « b.pdf (1,5 Mo) »', M.nomFichierVersion(dv.versions[0]) === 'a.pdf (94 Ko)' && M.nomFichierVersion(dv.versions[1]) === 'b.pdf (1,5 Mo)', M.nomFichierVersion(dv.versions[1]));
check('nom absent : « document.pdf » depuis l\'extension, jamais vide', M.nomFichierVersion({ ext: 'pdf' }) === 'document.pdf' && M.nomFichierVersion(null) === 'aucune version');

console.log('\n=== Modifier / Annuler (règles pures, tout journalisé) ===');
var LE = '2026-12-03T09:00:00Z', PAR = 'utilisatrice';
var dm = { id: 'd', type: 'cnss', libelle: 'Attestation CNSS', versions: [{ v: 1, date_emission: '2026-07-20', date_validite: '2026-10-20' }] };
var r1 = M.modifierDocCoffre(dm, { libelle: 'Attestation CNSS T3 2026', date_validite: '20/01/2027' }, PAR, LE);
check('libellé et date de fin changés, date normalisée, source « saisie », 2 changements journalisés', r1.ok && dm.libelle === 'Attestation CNSS T3 2026' && dm.versions[0].date_validite === '2027-01-20' && dm.versions[0].date_validite_source === 'saisie' && r1.changements.length === 2 && dm.historique.length === 1 && dm.historique[0].changements[1].avant === '2026-10-20', JSON.stringify(r1));
check('mêmes valeurs renvoyées : aucun changement, rien de journalisé', M.modifierDocCoffre(dm, { libelle: 'Attestation CNSS T3 2026' }, PAR, LE).changements.length === 0 && dm.historique.length === 1);
check('type inconnu refusé, date illisible refusée, document intact', !M.modifierDocCoffre(dm, { type: 'nimporte' }, PAR, LE).ok && /illisible/.test(M.modifierDocCoffre(dm, { date_validite: 'bientôt' }, PAR, LE).erreur) && dm.versions[0].date_validite === '2027-01-20');
check('changement de type vers K accepté', M.modifierDocCoffre(dm, { type: 'qualification_k' }, PAR, LE).ok && dm.type === 'qualification_k');
check('libellé vidé → libellé du type, jamais vide', M.modifierDocCoffre(dm, { libelle: '' }, PAR, LE).ok && dm.libelle === 'Qualification et classification — secteur K');
check('date vidée volontairement : null, journalisé', M.modifierDocCoffre(dm, { date_emission: null }, PAR, LE).ok && dm.versions[0].date_emission === null);
check('annuler sans motif : refusé', !M.annulerDocCoffre(dm, '  ', PAR, LE).ok);
var ra = M.annulerDocCoffre(dm, 'mauvais fichier', PAR, LE);
check('annuler avec motif : archive, annulation { le, par, motif }, versions gardées ; seconde annulation refusée', ra.ok && dm.archive === true && dm.annulation.motif === 'mauvais fichier' && dm.versions.length === 1 && !M.annulerDocCoffre(dm, 'encore', PAR, LE).ok);
check('alertes : un document annulé n\'alerte plus', M.alertesCoffre([dm], '2027-01-10', 30).length === 0);
check('rétablir : archive levée, l\'annulation gardée dans le rétablissement ; rétablir un actif refusé', M.retablirDocCoffre(dm, PAR, LE).ok && dm.archive === false && dm.retablissement.annulation.motif === 'mauvais fichier' && !M.retablirDocCoffre(dm, PAR, LE).ok);
dm.versions.push({ v: 2, date_validite: '2027-06-01' });
check('annuler une version : motif obligatoire, version introuvable refusée', !M.annulerVersionCoffre(dm, 2, '', PAR, LE).ok && !M.annulerVersionCoffre(dm, 9, 'x', PAR, LE).ok);
var rv = M.annulerVersionCoffre(dm, 2, 'doublon', PAR, LE);
check('version 2 annulée : reste dans l\'historique, v1 redevient courante, journalisé', rv.ok && rv.courante.v === 1 && dm.versions[1].annulee.motif === 'doublon' && dm.historique.some(function (h) { return h.action === 'annulation_version' && h.version === 2; }));

console.log('\n=== Lecture IA : analyse de la réponse et application ===');
var rep = M.lireReponseCoffre('TYPE: Attestation de régularité fiscale\nEMETTEUR: DGI\nSOCIETE: NEURONES TECHNOLOGIES\nDATE_EMISSION: 15 novembre 2026\nDATE_VALIDITE: 15/05/2027\nVALIDITE_SOURCE: calculée depuis la durée\nCONFIANCE: Moyenne\nRESUME: Valable six mois.\nBLABLA: ligne inattendue');
check('dates normalisées (15 novembre 2026, 15/05/2027), source calculée, confiance moyenne, ligne inconnue mise de côté', rep.date_emission === '2026-11-15' && rep.date_validite === '2027-05-15' && rep.validite_source === 'calculee' && rep.confiance === 'moyenne' && rep.lignes_ignorees.length === 1, JSON.stringify(rep));
var rep2 = M.lireReponseCoffre('TYPE: RIB\nDATE_VALIDITE: ABSENT\nDATE_EMISSION: le printemps\nCONFIANCE: haute');
check('ABSENT → null ; date illisible → null et signalée ; confiance haute', rep2.date_validite === null && rep2.date_emission === null && rep2.lignes_ignorees.length === 1 && rep2.confiance === 'haute');
check('réponse vide : rien d\'inventé, confiance basse', M.lireReponseCoffre('').date_validite === null && M.lireReponseCoffre(null).confiance === 'basse');
var vA = { v: 1, date_emission: null, date_validite: null };
var apA = M.appliquerLectureCoffre(vA, rep);
check('dates vides : PROPOSÉES, jamais écrites sur la version (DG 20/12/2026)', apA.appliquees.length === 0 && apA.propositions.indexOf('date_validite') >= 0 && apA.propositions.indexOf('date_emission') >= 0 && vA.date_validite == null && apA.ecarts.length === 0, JSON.stringify(apA));
var vB = { v: 1, date_emission: '2026-11-15', date_validite: '2027-04-30', date_validite_source: 'saisie' };
var apB = M.appliquerLectureCoffre(vB, rep);
check('date saisie différente : JAMAIS remplacée, écart signalé ; date identique : rien', vB.date_validite === '2027-04-30' && apB.ecarts.length === 1 && apB.ecarts[0].saisie === '2027-04-30' && apB.ecarts[0].lue === '2027-05-15' && apB.appliquees.length === 0);
vB.analyse = Object.assign({ etat: 'lue' }, rep);
check('écarts vivants : 1, puis 0 après « Appliquer la date lue » (modification)', M.ecartsLectureCoffre(vB).length === 1 && M.modifierDocCoffre({ versions: [vB] }, { v: 1, date_validite: '2027-05-15' }, PAR, LE).ok && M.ecartsLectureCoffre(vB).length === 0);
check('rappel par défaut 30 jours : un document qui expire dans 20 jours alerte sans paramètre', M.COFFRE_RAPPEL_JOURS === 30 && M.alertesCoffre([{ id: 'r', type: 'rib', versions: [{ v: 1, date_validite: '2026-12-23' }] }], '2026-12-03').length === 1 && M.alertesCoffre([{ id: 'r', type: 'rib', versions: [{ v: 1, date_validite: '2026-12-23' }] }], '2026-12-03', 15).length === 0);

console.log('\n=== Écran rendu : nom du fichier, boutons, annulés, lecture IA ===');
function texteVisible(h) { return h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '); }
var hc2 = U.htmlCoffre(F.COFFRE, Date.parse('2026-11-01T09:00:00Z'), null, { rappel_jours: 30, analyse_ia: true });
var tv2 = texteVisible(hc2);
check('nom du fichier de chaque document visible, avec sa taille', tv2.indexOf('Fichier : Attestation CNSS juillet 2026.pdf (94 Ko)') >= 0 && tv2.indexOf('Attestation fiscale 2026.pdf (180 Ko)') >= 0, tv2.slice(0, 300));
check('un bouton Modifier, Nouvelle version, Annuler par document (3 documents)', (hc2.match(/data-modifier-coffre=/g) || []).length === 3 && (hc2.match(/data-annuler-coffre=/g) || []).length === 3 && (hc2.match(/data-nouvelle-version=/g) || []).length === 3);
check('rubriques « secteur J » et « secteur K » présentes, absentes du coffre', /data-type="qualification_j"[^<]*<td>[^<]*secteur J/.test(hc2) && /data-type="qualification_k"/.test(hc2));
check('lecture IA proposée sur un PDF jamais relu ; délai de 30 jours affiché', (hc2.match(/data-lire-ia=/g) || []).length === 3 && /sous 30 jours/.test(tv2) && /Aucun document annulé/.test(tv2));
check('aucun identifiant technique dans le texte visible (doctrine §1)', tv2.indexOf('coffre_fiscale') < 0 && tv2.indexOf('coffre_cnss') < 0);
var hcOff = U.htmlCoffre(F.COFFRE, Date.parse('2026-11-01T09:00:00Z'), null, { rappel_jours: 15, analyse_ia: false });
check('lecture IA coupée : aucun bouton de lecture, mention « désactivée », délai 15 jours', (hcOff.match(/data-lire-ia=/g) || []).length === 0 && /désactivée/.test(texteVisible(hcOff)) && /sous 15 jours/.test(texteVisible(hcOff)));
var docsIa = [
  { id: 'i1', type: 'attestation_fiscale', libelle: 'Fiscale', versions: [{ v: 1, ext: 'pdf', nom_fichier: 'f.pdf', taille: 1000, date_validite: '2027-04-30', date_validite_source: 'saisie', analyse: { etat: 'lue', confiance: 'haute', type_detecte: 'Attestation fiscale', date_validite: '2027-05-15' } }] },
  { id: 'i2', type: 'cnss', libelle: 'CNSS', versions: [{ v: 1, ext: 'pdf', nom_fichier: 'c.pdf', taille: 1000, date_validite: '2027-05-15', date_validite_source: 'ia', analyse: { etat: 'lue', confiance: 'moyenne', type_detecte: 'Attestation CNSS', emetteur: 'CNSS', date_validite: '2027-05-15', appliquees: ['date_validite'] } }] },
  { id: 'i3', type: 'statuts', libelle: 'Statuts', versions: [{ v: 1, ext: 'docx', nom_fichier: 's.docx', taille: 1000, analyse: { etat: 'non_lisible', motif: 'fichier docx : dates à saisir à la main' } }, { v: 2, ext: 'pdf', nom_fichier: 's2.pdf', taille: 1000, depose_le: '2026-12-02T09:00:00Z', annulee: { le: '2026-12-02T10:00:00Z', motif: 'doublon' } }] },
  { id: 'i4', type: 'rib', libelle: 'RIB', versions: [{ v: 1, ext: 'pdf', nom_fichier: 'r.pdf', taille: 1000, analyse: { etat: 'en_attente', le: '2026-12-03T09:00:00Z' } }] },
  { id: 'i5', type: 'pouvoirs', libelle: 'Anciens pouvoirs', archive: true, annulation: { le: '2026-12-01T10:00:00Z', par: 'utilisatrice', motif: 'signataire changé' }, versions: [{ v: 1, ext: 'pdf', nom_fichier: 'p.pdf', taille: 1000 }] }
];
var hi = U.htmlCoffre(docsIa, Date.parse('2026-12-03T09:00:00Z'), null, { rappel_jours: 30, analyse_ia: true }), tvi = texteVisible(hi);
check('écart : saisie 30/04/2027 contre lecture 15/05/2027, boutons « Appliquer la date lue » et « Garder la date saisie »', /data-ia="ecart"/.test(hi) && /saisie 30\/04\/2027, l'IA a lu 15\/05\/2027 \(confiance haute\)/.test(tvi) && /data-confirmer-ia="i1"[^>]*data-champ="date_validite"/.test(hi) && /data-garder-saisie="i1"/.test(hi));
check('ancienne date « ia » non confirmée (DG 20/12/2026) : PROPOSITION avec bouton Confirmer, pièce « validité à renseigner », rien d\'acquis', /data-ia="proposition"[^>]*data-champ="date_validite"/.test(hi) && /L'IA propose la date de fin de validité : 15\/05\/2027 \(confiance moyenne\) — à confirmer/.test(tvi) && /data-confirmer-ia="i2"[^>]*data-champ="date_validite"/.test(hi) && /Validité à renseigner \(l'IA propose 15\/05\/2027, à confirmer\)/.test(tvi), tvi.slice(tvi.indexOf('CNSS'), tvi.indexOf('CNSS') + 300));
check('l\'émetteur lu (CNSS) est proposé lui aussi, confirmable', /data-ia="proposition"[^>]*data-champ="emetteur"/.test(hi) && /L'IA propose la organisme émetteur : CNSS/.test(tvi) && /data-confirmer-ia="i2"[^>]*data-champ="emetteur"/.test(hi));
check('Word : motif de non-lecture affiché ; version annulée barrée avec son motif, la v1 reste courante', /dates à saisir à la main/.test(tvi) && /data-version-annulee="2"/.test(hi) && /<s>v2 déposée le 02\/12\/2026/.test(hi) && /doublon/.test(tvi) && /Fichier : s.docx/.test(tvi));
check('lecture en attente nommée', /data-ia="en_attente"/.test(hi) && /en attente/.test(tvi));
check('document annulé : section « Documents annulés » avec date, auteur, motif et bouton Rétablir ; hors du tableau principal', /data-annules="1"/.test(hi) && /signataire changé/.test(tvi) && /data-retablir-coffre="i5"/.test(hi) && !/data-coffre-id="i5"/.test(hi));
/* DG 04/12/2026 : la présentation de la société (moyens humains et techniques) du coffre est jointe à tout dossier. */
console.log('\n=== Présentation de la société : type dédié, toujours jointe ===');
(function () {
  var T = M.COFFRE_TYPES.filter(function (t) { return t.cle === 'presentation_societe'; })[0];
  check('type presentation_societe présent, libellé lisible, marqué toujours jointe ; seul type ainsi marqué', !!T && /Présentation de la société/.test(T.l) && T.toujours_jointe === true && M.COFFRE_TYPES.filter(function (t) { return t.toujours_jointe; }).length === 1);
  var d1 = { id: 'c1', type: 'presentation_societe', versions: [{ v: 1, nom_fichier: 'MOYENS HUMAINS ET TECHNIQUE NEURONES.pdf', ext: 'pdf', depose_le: '2026-11-17T10:00:00.000Z' }] };
  var d2 = { id: 'c2', type: 'presentation_societe', versions: [{ v: 1, nom_fichier: 'ancienne.pdf', ext: 'pdf', depose_le: '2026-10-01T10:00:00.000Z' }] };
  var d3 = { id: 'c3', type: 'presentation_societe', archive: true, versions: [{ v: 1, nom_fichier: 'annulee.pdf', ext: 'pdf', depose_le: '2026-12-01T10:00:00.000Z' }] };
  var d4 = { id: 'c4', type: 'autre', versions: [{ v: 1, nom_fichier: 'autre.pdf', ext: 'pdf', depose_le: '2026-12-02T10:00:00.000Z' }] };
  check('documentPresentation : la plus récente version déposée parmi les documents actifs du type ; annulés et autres types ignorés ; coffre vide → null', M.documentPresentation([d2, d1, d3, d4]).id === 'c1' && M.documentPresentation([d4]) === null && M.documentPresentation([]) === null && M.documentPresentation(null) === null);
  var hc = U.htmlCoffre([d1], Date.parse('2026-12-04T12:00:00Z'), null, { rappel_jours: 30 });
  check('écran coffre : la présentation apparaît sous son type lisible, avec son fichier', /Présentation de la société/.test(hc) && /MOYENS HUMAINS ET TECHNIQUE NEURONES.pdf/.test(hc));
})();

fin();
