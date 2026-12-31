/* =========================================================================
 * Gate : GET /api/cockpit-synthese (DG 21/12/2026, cockpit du directeur sur rh.neurones.ma, « échange entre serveurs »).
 * EXÉCUTE la synthèse (api/cockpit/synthese.js), le chargeur (api/cockpit/charger.js sur une fausse base) et la route
 * (api/cockpit/route.js) sur une fixture PIÉGÉE : noms de banques, de clients et de personnes, montants, numéros de caution et de
 * marché. Échoue si : la forme convenue n'est pas respectée à la lettre ; un nom, un montant ou un numéro fuit dans la réponse ;
 * une source illisible est comptée zéro ; la route répond sans la clé ou avec un secret attendu vide ; le retard d'un
 * automatisme se juge à l'ancienneté brute au lieu du créneau prévu. Node pur, sans réseau ni base : node test/cockpit-synthese.test.js
 * ========================================================================= */
'use strict';
var S = require('../api/cockpit/synthese.js');
var C = require('../api/cockpit/charger.js');
var R = require('../api/cockpit/route.js');

var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function eq(name, a, b) { check(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }

/* Mardi 22/12/2026 10:00 UTC : créneau veille 08:00 échu depuis 2 h (tolérance 90 min dépassée) ; dernier lundi 21/12 08:00. */
var NOW = Date.UTC(2026, 11, 22, 10, 0, 0);
var PIEGES = ['BANQUE POPULAIRE', 'ATTIJARIWAFA', 'Commune de Kénitra', 'Office des Eaux', 'EL AMRANI', 'C-2024-0017', 'RG-2025-88', 'M-2026-041', 'AO-77/2026', '123456.78', '98000', '45500', 'Statuts SARL Neurones'];

var cautions = [
  { id: 'c_1', marche_id: 'm_1', type: 'definitive', banque: 'BANQUE POPULAIRE', num: 'C-2024-0017', montant: 123456.78, statut: 'piece_recue', piece_liberation: { type: 'mainlevee_client', date: '2026-12-01', scan: 'x.pdf' }, date_echeance: '2027-03-31' },
  { id: 'c_2', marche_id: 'm_1', type: 'rg', banque: 'ATTIJARIWAFA', num: 'RG-2025-88', montant: 98000, statut: 'mainlevee_demandee', date_demande_mainlevee: '2026-11-10' },
  { id: 'c_3', marche_id: 'm_2', type: 'definitive', banque: 'ATTIJARIWAFA', num: 'C-2023-0003', montant: 45500, statut: 'liberee', date_liberation_effective: '2026-10-02' },
  { id: 'c_4', marche_id: 'm_2', type: 'definitive', banque: 'BANQUE POPULAIRE', num: 'C-2026-0101', montant: 10000, statut: 'active' }
];
var marches = [{ id: 'm_1', ref: 'M-2026-041', maitre_ouvrage: 'Commune de Kénitra', statut: 'en_cours' }, { id: 'm_2', ref: 'M-2025-007', maitre_ouvrage: 'Office des Eaux', statut: 'termine', termine_le: '2026-10-05' }];
var aos = [
  { id: 'ao_1', veille_id: 'v_1', ref: 'AO-77/2026', statut: 'en_cours', date_limite: '2026-12-26', heure_limite: '10:00', maitre_ouvrage: 'Commune de Kénitra', caution_prov: { num: 'P-1', banque: 'BANQUE POPULAIRE', montant: 20000, statut: 'active' } },
  { id: 'ao_2', veille_id: 'v_2', ref: 'AO-78/2026', statut: 'en_cours', date_limite: '2027-01-30', heure_limite: '10:00' },
  { id: 'ao_3', veille_id: 'v_9', ref: 'AO-01/2026', statut: 'perdu', date_limite: '2026-12-23', heure_limite: '10:00' }
];
var veille = [
  { id: 'v_1', reference_ao: 'AO-77/2026', acheteur: 'Commune de Kénitra', date_limite: '26/12/2026', heure_limite: '10:00', date_derniere_mise_a_jour: '2026-12-21T14:06:00Z' },
  { id: 'v_2', reference_ao: 'AO-78/2026', date_limite: '30/01/2027', heure_limite: '10:00', date_derniere_mise_a_jour: '2026-12-21T08:05:00Z' },
  { id: 'v_3', reference_ao: 'AO-79/2026', date_limite: '05/01/2027', heure_limite: '10:00', date_derniere_mise_a_jour: '2026-12-18T14:05:00Z' },
  { id: 'v_4', reference_ao: 'AO-80/2026', date_limite: '10/12/2026', heure_limite: '10:00', date_derniere_mise_a_jour: '2026-12-18T14:05:00Z' },
  { id: 'v_5', reference_ao: 'AO-81/2026', date_limite: null, heure_limite: null, date_derniere_mise_a_jour: '2026-12-18T14:05:00Z' }
];
var coffreDocs = [
  { id: 'k_1', type: 'attestation_fiscale', libelle: 'Attestation fiscale', versions: [{ v: 1, nom_fichier: 'fiscale.pdf', date_emission: '2026-09-01', date_validite: '2027-03-12', depose_le: '2026-09-02T10:00:00Z' }] },
  { id: 'k_2', type: 'cnss', libelle: 'Attestation CNSS', versions: [{ v: 1, nom_fichier: 'cnss.pdf', date_emission: '2026-07-20', date_validite: '2026-10-20', depose_le: '2026-07-21T10:00:00Z' }] },
  { id: 'k_3', type: 'registre_commerce', libelle: 'Registre de commerce', versions: [{ v: 1, nom_fichier: 'rc.pdf', date_validite: '2027-01-10', depose_le: '2026-07-21T10:00:00Z' }] },
  { id: 'k_4', type: 'statuts', libelle: 'Statuts SARL Neurones', versions: [{ v: 1, nom_fichier: 'statuts.pdf', depose_le: '2026-09-02T10:00:00Z', analyse: { etat: 'lue', emetteur: 'EL AMRANI notaire', confiance: 'haute' } }] },
  { id: 'k_5', type: 'cnss', libelle: 'Ancienne CNSS', archive: true, versions: [{ v: 1, nom_fichier: 'old.pdf', date_validite: '2025-01-01', depose_le: '2025-01-01T10:00:00Z' }] }
];
var lignesEtude = [{ etat: 'a_valider' }, { etat: 'a_valider' }, { etat: 'a_signer' }, { etat: 'a_verifier' }, { etat: 'a_obtenir' }, { etat: 'jointe' }];
var etudes = [
  { type: 'complete', ref: 'AO-77/2026', date_limite: '2026-12-26', heure_limite: '10:00', lignes: lignesEtude },
  { type: 'complete', ref: 'AO-80/2026', date_limite: '2026-12-10', heure_limite: '10:00', lignes: [{ etat: 'a_valider' }, { etat: 'a_signer' }] }, /* échue : hors décisions */
  { type: 'pre', ref: 'AO-79/2026', date_limite: '2027-01-05', lignes: null }
];
/* Message 012 : marchés et contrats pour les deux blocs (NOW = 22/12/2026). m_3 : notification 20/12 + 5 j → à déposer le 25/12 (sous 7 j) ;
   m_4 : notification 01/12 + 10 j → 11/12, en retard ; m_5 : sans notification confirmée → compté à part ; m_1 (fixture) : sans date non plus ;
   m_6 : cautionnement déjà déposé (hors compte) ; contrat k1 : commencement 01/01/2026, 12 mois, préavis 5 j → dénonciation le 26/12 (sous 7 j) ;
   contrat k2 : sans commencement confirmé → compté à part ; contrat k3 : terminé, hors compte. */
marches = marches.concat([
  { id: 'm_3', ref: 'M-2026-900', statut: 'en_cours', date_notification: '2026-12-20', delai_caution_definitive_jours: 5 },
  { id: 'm_4', ref: 'M-2026-901', statut: 'en_cours', date_notification: '2026-12-01', delai_caution_definitive_jours: 10 },
  { id: 'm_5', ref: 'M-2026-902', statut: 'en_cours', delai_caution_definitive_jours: 30 },
  { id: 'm_6', ref: 'M-2026-903', statut: 'en_cours', date_notification: '2026-12-01', delai_caution_definitive_jours: 10 }
]);
cautions = cautions.concat([{ id: 'c_9', marche_id: 'm_6', type: 'bonne_execution', banque: 'ATTIJARIWAFA', num: 'C-2026-0900', montant: 45500, statut: 'active' }]);
var contrats = [
  { id: 'k1', marche_id: 'm_6', ref: 'CM-1', client: 'Office des Eaux', statut: 'en_cours', montant: 98000, date_commencement: '2026-01-01', duree_mois: 12, preavis_denonciation_jours: 5, date_notification: '2026-12-01', delai_caution_definitive_jours: 10 },
  { id: 'k2', marche_id: 'm_3', ref: 'CM-2', client: 'Commune de Kénitra', statut: 'en_cours', duree_mois: 12, preavis_denonciation_jours: 60 },
  { id: 'k3', marche_id: 'm_3', ref: 'CM-3', statut: 'termine', date_commencement: '2025-01-01', duree_mois: 12, preavis_denonciation_jours: 5 }
];
var src = { veille: veille, aos: aos, cautions: cautions, marches: marches, contrats: contrats, coffre: { documents: coffreDocs, regles: {} }, etudes: etudes,
  params: { rappels_ao_jours: [7, 3, 1], coffre_rappel_jours: 30 }, automatismes: { veille_ao: '2026-12-21T14:06:00Z', relance_hebdo: '2026-12-21T08:00:30Z' } };

console.log('\n=== 1. Forme de la réponse, à la lettre ===');
var r = S.synthese(src, NOW);
check('formeValide', S.formeValide(r));
eq('clés racine', Object.keys(r), ['lu_le', 'decisions', 'echeances', 'automatismes', 'illisibles']);
eq('clés decisions', Object.keys(r.decisions), ['aValider', 'aSigner', 'aVerifier', 'aObtenir', 'propositionsIA']);
eq('clés echeances', Object.keys(r.echeances), ['aoVeille7', 'aoVeille30', 'aoSuivis7', 'rappelsEtude', 'cautions', 'coffre', 'cautionnementsDefinitifs', 'denonciations']);
eq('clés cautionnementsDefinitifs', Object.keys(r.echeances.cautionnementsDefinitifs), ['aDeposerSous7j', 'enRetard', 'prochaineLe', 'sansDateConfirmee']);
eq('clés denonciations', Object.keys(r.echeances.denonciations), ['sous7j', 'prochaineLe', 'sansDateConfirmee']);
eq('clés cautions', Object.keys(r.echeances.cautions), ['mainleveeBanque', 'mainleveeClient', 'libereesSansAccuse', 'echeanceRenseignee']);
eq('clés coffre', Object.keys(r.echeances.coffre), ['actives', 'expirees', 'expirant30', 'aRenseigner']);
eq('clés automatismes', Object.keys(r.automatismes), ['dernierPlanifie', 'enRetard', 'detail']);
eq('lu_le = instant injecté', r.lu_le, '2026-12-22T10:00:00Z');
check('une clé en trop est refusée par formeValide', !S.formeValide(Object.assign({}, r, { extra: 1 })));

console.log('\n=== 2. Compteurs ===');
eq('décisions (étude échue exclue, pré-étude sans dossier)', r.decisions, { aValider: 2, aSigner: 1, aVerifier: 1, aObtenir: 1, propositionsIA: 1 });
eq('AO veille 7 j (26/12 seul ; 10/12 échu, 05/01 hors 7 j, sans date ignoré)', r.echeances.aoVeille7, 1);
eq('AO veille 30 j (26/12, 05/01 ; 30/01 hors 30 j)', r.echeances.aoVeille30, 2);
eq('AO suivis 7 j (en cours seulement : l\'AO perdu du 23/12 ne compte pas)', r.echeances.aoSuivis7, 1);
eq('rappels d\'échéance (dépôt 26/12 = J-4 → palier 7 ; pré-étude et échue sans rappel)', r.echeances.rappelsEtude, 1);
eq('cautions', r.echeances.cautions, { mainleveeBanque: 1, mainleveeClient: 1, libereesSansAccuse: 1, echeanceRenseignee: 1 });
eq('coffre (archivée exclue ; CNSS expirée ; RC expire le 10/01 < 30 j ; statuts à renseigner)', r.echeances.coffre, { actives: 4, expirees: 1, expirant30: 1, aRenseigner: 1 });
eq('aucune source illisible', r.illisibles, []);

console.log('\n=== 3. Aucun nom, montant ni numéro dans la réponse ===');
var json = JSON.stringify(r);
PIEGES.forEach(function (p) { check('absent de la réponse : « ' + p + ' »', json.indexOf(p) < 0); });
check('aucun identifiant technique (c_, m_, ao_, v_, k_)', !/"(c|m|ao|v|k)_\d+"/.test(json));
(function () {
  var types = {};
  (function parcourir(o) { if (o && typeof o === 'object') { Object.keys(o).forEach(function (k) { parcourir(o[k]); }); } else types[o === null ? 'null' : typeof o] = true; })(r);
  eq('feuilles : nombres, booléens, null, chaînes (dates ISO, noms techniques, raisons)', Object.keys(types).sort(), ['boolean', 'null', 'number', 'string']);
  var chaines = [];
  (function parcourir2(o, chemin) { if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { parcourir2(o[k], chemin + '.' + k); }); else if (typeof o === 'string') chaines.push(chemin); })(r, 'r');
  check('les seules chaînes sont lu_le, dernierPlanifie, dernierReussi, nom, source, raison, prochaineLe', chaines.every(function (c) { return /\.(lu_le|dernierPlanifie|dernierReussi|nom|source|raison|prochaineLe)$/.test(c); }), chaines.join(' '));
})();

console.log('\n=== 4. Source illisible : dite, jamais comptée zéro ===');
var r2 = S.synthese(Object.assign({}, src, { cautions: { erreur: 'code 429 : Request rate is large' }, coffre: { erreur: 'code 404' } }), NOW);
check('formeValide avec sources illisibles', S.formeValide(r2));
eq('cautions à null (pas 0)', r2.echeances.cautions, { mainleveeBanque: null, mainleveeClient: null, libereesSansAccuse: null, echeanceRenseignee: null });
eq('coffre à null, propositions IA à null', [r2.echeances.coffre, r2.decisions.propositionsIA], [{ actives: null, expirees: null, expirant30: null, aRenseigner: null }, null]);
eq('raisons nommées', r2.illisibles.map(function (x) { return x.source + ' | ' + x.raison; }), ['coffre | code 404', 'cautions | code 429 : Request rate is large']);
check('les autres compteurs restent calculés', r2.echeances.aoVeille30 === 2 && r2.decisions.aValider === 2);
var r3 = S.synthese({}, NOW);
check('aucune source : tout à null, cinq sources illisibles nommées', r3.decisions.aValider === null && r3.echeances.aoVeille7 === null && r3.illisibles.length === 5 && S.formeValide(r3));

console.log('\n=== 4 bis. Cautionnements définitifs et dénonciations (message 012) : dates confirmées seulement, le reste compté à part ===');
/* Cautionnement : m_3 sous 7 j (25/12) ; m_4 en retard ; m_1 et m_5 sans date ; m_6 déposé ; k1 → marché m_6 déposé ; k2 → marché m_3, sans notification
   sur le contrat → à part. Dénonciation : k1 fin de période 31/12/2026 − 5 j = 26/12 (sous 7 j) ; k2 sans commencement → à part ; marchés sans durée : non concernés. */
eq('cautionnementsDefinitifs', r.echeances.cautionnementsDefinitifs, { aDeposerSous7j: 1, enRetard: 1, prochaineLe: '2026-12-25', sansDateConfirmee: 3 });
eq('denonciations', r.echeances.denonciations, { sous7j: 1, prochaineLe: '2026-12-26', sansDateConfirmee: 1 });
var rSansContrats = S.synthese(Object.assign({}, src, { contrats: { erreur: 'code 503 : boom' } }), NOW);
check('contrats illisibles : les deux blocs disent { illisible: raison }, forme valide', /contrats illisibles : code 503/.test(rSansContrats.echeances.cautionnementsDefinitifs.illisible) && /contrats illisibles/.test(rSansContrats.echeances.denonciations.illisible) && S.formeValide(rSansContrats), JSON.stringify(rSansContrats.echeances.denonciations));
var rSansCautions = S.synthese(Object.assign({}, src, { cautions: { erreur: 'code 404 : x' } }), NOW);
check('cautions illisibles : cautionnements illisible (déposé ou non inconnu), dénonciations calculées', /cautions illisibles/.test(rSansCautions.echeances.cautionnementsDefinitifs.illisible) && rSansCautions.echeances.denonciations.sous7j === 1 && S.formeValide(rSansCautions));
/* Message 023 (22/12/2026) : le contrat peut être une fiche de MARCHÉ. Elle est comptée une seule fois, avec son préavis en mois. */
var mContrat = { id: 'mc1', statut: 'en_cours', facturation_recurrente: true, date_commencement: '2026-01-10', duree_mois: 12, preavis_denonciation: { valeur: 1, unite: 'mois' }, preavis_denonciation_jours: null };
var rUn = S.synthese(Object.assign({}, src, { marches: [mContrat], contrats: [], cautions: [] }), NOW);
eq('marché qui porte son contrat : compté UNE fois ; préavis d\'un mois = fin de période moins un mois civil', [rUn.echeances.denonciations, rUn.echeances.cautionnementsDefinitifs.sansDateConfirmee], [{ sous7j: 0, prochaineLe: null, sansDateConfirmee: 0 }, 1]);
var rUn2 = S.synthese(Object.assign({}, src, { marches: [Object.assign({}, mContrat, { date_commencement: '2026-01-27' })], contrats: [], cautions: [] }), NOW);
eq('la même fiche, limite de dénonciation dans 4 jours : comptée sous 7 jours, une fois', rUn2.echeances.denonciations, { sous7j: 1, prochaineLe: '2026-12-26', sansDateConfirmee: 0 });
var rRec = S.synthese(Object.assign({}, src, { marches: [{ id: 'mc2', statut: 'en_cours', facturation_recurrente: true }, { id: 'mo', statut: 'en_cours' }], contrats: [], cautions: [] }), NOW);
eq('fiche cochée « récurrente » sans durée : concernée, comptée à part (jamais dans zéro) ; marché ordinaire : pas concerné', rRec.echeances.denonciations, { sous7j: 0, prochaineLe: null, sansDateConfirmee: 1 });
var rVide = S.synthese(Object.assign({}, src, { marches: [], contrats: [], cautions: [] }), NOW);
eq('rien à compter : zéros et null, pas illisible', [rVide.echeances.cautionnementsDefinitifs, rVide.echeances.denonciations], [{ aDeposerSous7j: 0, enRetard: 0, prochaineLe: null, sansDateConfirmee: 0 }, { sous7j: 0, prochaineLe: null, sansDateConfirmee: 0 }]);
check('forme refusée si un bloc porte une clé en trop', !S.formeValide(JSON.parse(JSON.stringify(r).replace('"sous7j"', '"autre":1,"sous7j"'))));

console.log('\n=== 5. Automatismes : le retard se juge au créneau prévu ===');
eq('dernier créneau veille (mardi 10:00 → mardi 08:00)', new Date(S.dernierCreneau(S.HORAIRES.veille_ao, NOW)).toISOString(), '2026-12-22T08:00:00.000Z');
eq('dernier créneau veille un dimanche (20/12 12:00 → vendredi 18/12 14:00)', new Date(S.dernierCreneau(S.HORAIRES.veille_ao, Date.UTC(2026, 11, 20, 12))).toISOString(), '2026-12-18T14:00:00.000Z');
eq('dernier créneau relance (mardi → lundi 21/12 08:00)', new Date(S.dernierCreneau(S.HORAIRES.relance_hebdo, NOW)).toISOString(), '2026-12-21T08:00:00.000Z');
var A = r.automatismes;
eq('veille : dernier réussi lundi 14:06 < créneau mardi 08:00, tolérance dépassée → en retard', A.detail[0].enRetard, true);
eq('relance : réussie lundi 08:00:30 ≥ créneau lundi 08:00 → à l\'heure', A.detail[1].enRetard, false);
eq('enRetard = nombre d\'automatismes en retard', A.enRetard, 1);
eq('dernierPlanifie = créneau prévu le plus récent', A.dernierPlanifie, '2026-12-22T08:00:00Z');
eq('noms techniques', A.detail.map(function (d) { return d.nom; }), ['veille_ao', 'relance_hebdo']);
var A2 = S.automatismes({ veille_ao: '2026-12-21T14:06:00Z', relance_hebdo: '2026-12-21T08:00:30Z' }, Date.UTC(2026, 11, 22, 9, 0));
eq('à 09:00, créneau 08:00 en cours (tolérance 90 min) : pas en retard, raison dite', [A2.detail[0].enRetard, A2.detail[0].raison], [false, 'créneau en cours (tolérance 90 min)']);
var A3 = S.automatismes({ veille_ao: '2026-12-18T14:05:00Z', relance_hebdo: null }, Date.UTC(2026, 11, 20, 12, 0));
eq('dimanche : dernier réussi vendredi 14:05 ≥ créneau vendredi 14:00 → pas en retard malgré 2 jours d\'ancienneté', A3.detail[0].enRetard, false);
eq('dernier réussi inconnu : enRetard null et raison', [A3.detail[1].enRetard, A3.detail[1].raison], [null, 'dernier passage réussi inconnu']);
var A4 = S.automatismes({ veille_ao: { erreur: 'code 403' }, relance_hebdo: { erreur: 'code 404' } }, NOW);
eq('source illisible : null + raison, jamais « à l\'heure »', A4.detail.map(function (d) { return [d.enRetard, d.raison]; }), [[null, 'code 403'], [null, 'code 404']]);

console.log('\n=== 6. Chargeur sur fausse base (lecture seule) ===');
function fauxDb(data, casse) {
  return { container: function (nom) {
    var docs = data[nom];
    return {
      item: function (id) { return { read: function () { if (casse && casse[nom]) return Promise.reject(Object.assign(new Error('boom'), { code: 404 })); var d = (docs || []).filter(function (x) { return x.id === id; })[0]; return Promise.resolve({ resource: d || null }); } }; },
      items: {
        query: function () { return { fetchAll: function () { if ((casse && casse[nom]) || !docs) return Promise.reject(Object.assign(new Error('introuvable'), { code: 404 })); return Promise.resolve({ resources: docs }); } }; },
        upsert: function () { throw new Error('ECRITURE INTERDITE'); }, create: function () { throw new Error('ECRITURE INTERDITE'); }
      }
    };
  } };
}
var etudesPretesDocs = [{ id: 'e_1', veilleId: 'v_1', version: 2, type: 'complete', ref: 'AO-77/2026', validations: {}, pieces: [{ dossier: 'administratif', piece: 'Attestation fiscale' }, { dossier: 'administratif', piece: 'Attestation CNSS' }, { dossier: 'offre', piece: 'CPS paraphé et signé' }, { dossier: 'technique', piece: 'Références similaires' }] }];
var base = { mp_veille_ao: veille, mp_aos: aos, mp_cautions: cautions, mp_marches: marches, mp_coffre_docs: coffreDocs,
  mp_config: [{ id: 'etude_params', coffre_validite: {}, rappels_ao_jours: [7, 3, 1], coffre_rappel_jours: 30 }, { id: 'veille_dernier_passage', le: '2026-12-21T14:04:10Z' }],
  rh_jobs_battements: [{ id: 'battement_mp-relance-hebdo', job: 'mp-relance-hebdo', dernierSucces: '2026-12-21T08:00:30Z' }],
  mp_etudes_ao: etudesPretesDocs, mp_contrats: contrats };
/* etudesPretes lit la base comme la vraie (api/etude/routes.js) : une base vide la rend illisible, elle n'invente pas une liste vide. */
var deps = { etudesPretes: function (db) { return db.container('mp_etudes_ao').items.query('SELECT').fetchAll().then(function (r) { return r.resources; }); }, PARAMS_DEFAUT: { rappels_ao_jours: [7, 3, 1], coffre_rappel_jours: 30 } };
(async function () {
  var ch = await C.charger(fauxDb(base), deps, NOW);
  check('veille, aos, cautions, marches lus', Array.isArray(ch.veille) && Array.isArray(ch.aos) && Array.isArray(ch.cautions) && Array.isArray(ch.marches));
  eq('dernier passage veille = date écrite par le robot, PAS la mise à jour d’un appel d’offres (14:06)', ch.automatismes.veille_ao, '2026-12-21T14:04:10Z');
  var chS = await C.charger(fauxDb(Object.assign({}, base, { mp_config: [base.mp_config[0]] })), deps, NOW), rcS = S.synthese(chS, NOW).automatismes.detail[0], LSv = require('../api/cockpit/listes.js').listes(chS, NOW, {}).veille;
  eq('robot muet, appels d’offres modifiés à l’écran : passage INCONNU, jamais « à l’heure »', [chS.automatismes.veille_ao, rcS.dernierReussi, rcS.enRetard, rcS.raison, LSv.dernier_passage_reussi], [null, null, null, 'dernier passage réussi inconnu', null]);
  check('listes : passage inconnu, raison dite', /aucun passage réussi reçu/.test(LSv.dernier_passage_reussi_raison));
  eq('battement RH lu (dernierSucces)', ch.automatismes.relance_hebdo, '2026-12-21T08:00:30Z');
  eq('étude prête : date de dépôt de la fiche AO, lignes du dossier calculées', [ch.etudes[0].date_limite, ch.etudes[0].lignes.map(function (L) { return L.etat; })], ['2026-12-26', ['jointe', 'expiree', 'a_signer', 'a_valider']]);
  var rc = S.synthese(ch, NOW);
  check('synthèse depuis la fausse base : forme valide, aucune source illisible', S.formeValide(rc) && rc.illisibles.length === 0, JSON.stringify(rc.illisibles));
  eq('décisions depuis la fausse base', rc.decisions, { aValider: 1, aSigner: 1, aVerifier: 0, aObtenir: 0, propositionsIA: 1 });
  eq('automatismes depuis la fausse base', [rc.automatismes.detail[0].enRetard, rc.automatismes.detail[1].enRetard], [true, false]);
  PIEGES.forEach(function (p) { check('fausse base : absent de la réponse : « ' + p + ' »', JSON.stringify(rc).indexOf(p) < 0); });

  var ch2 = await C.charger(fauxDb(base, { mp_cautions: true, rh_jobs_battements: true }), deps, NOW);
  var rc2 = S.synthese(ch2, NOW);
  eq('cautions illisibles → null et raison avec le code', [rc2.echeances.cautions.mainleveeBanque, rc2.illisibles[0].source, /code 404/.test(rc2.illisibles[0].raison)], [null, 'cautions', true]);
  eq('battement RH illisible → relance : enRetard null, raison avec le code', [rc2.automatismes.detail[1].enRetard, /code 404/.test(rc2.automatismes.detail[1].raison)], [null, true]);
  var ch3 = await C.charger(fauxDb({}), deps, NOW);
  var rc3 = S.synthese(ch3, NOW);
  check('base vide : tout illisible, rien compté zéro', rc3.echeances.aoVeille7 === null && rc3.echeances.coffre.actives === null && rc3.decisions.aValider === null && rc3.illisibles.length >= 5 && S.formeValide(rc3));

  console.log('\n=== 7. Route : refus sans clé, sans indice ===');
  var okDeps = Object.assign({ db: fauxDb(base), secretAttendu: 'attendu-de-test', now: NOW }, deps);
  var sans = await R.traiter({ headers: {} }, okDeps);
  eq('sans en-tête : 401 sans corps', [sans.status, sans.body], [401, undefined]);
  var faux = await R.traiter({ headers: { 'x-mp-relance-secret': 'autre' } }, okDeps);
  eq('mauvaise clé : 401 sans corps', [faux.status, faux.body], [401, undefined]);
  var vide = await R.traiter({ headers: { 'x-mp-relance-secret': '' } }, Object.assign({}, okDeps, { secretAttendu: '' }));
  eq('secret attendu vide : 401 (sans fail-open)', [vide.status, vide.body], [401, undefined]);
  var bon = await R.traiter({ headers: { 'x-mp-relance-secret': 'attendu-de-test' } }, okDeps);
  check('bonne clé : 200, forme valide, no-store', bon.status === 200 && S.formeValide(bon.body) && bon.headers['Cache-Control'] === 'no-store');
  check('la clé ne figure pas dans la réponse', JSON.stringify(bon).indexOf('attendu-de-test') < 0);
  var bonMaj = await R.traiter({ headers: { 'X-MP-Relance-Secret': 'attendu-de-test' } }, okDeps);
  eq('en-tête en casse majuscule accepté', bonMaj.status, 200);

  console.log('\n=== Message 032 (24/12/2026) : les LISTES du cockpit — chaque compteur égal à sa liste, par deux chemins de calcul ===');
  var LS = require('../api/cockpit/listes.js'), MPEtudeT = require('../api/etude-calc.js');
  var srcL = Object.assign({}, src, { echec_veille: null, etudes: etudes.map(function (e, i) { return Object.assign({ veilleId: 'veille_' + i, objet: 'Objet de l\'appel d\'offres ' + i }, e); }),
    veille: veille.map(function (v, i) { return Object.assign({ date_premiere_decouverte: i === 0 ? '2026-12-18T14:03:00Z' : '2026-12-01T08:00:00Z' }, v); }) });
  var L = LS.listes(srcL, NOW, {}), S1 = S.synthese(srcL, NOW);
  function tout(o, f, chemin) { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) { o.forEach(function (x, i) { tout(x, f, chemin + '[' + i + ']'); }); return; } f(o, chemin); Object.keys(o).forEach(function (k) { tout(o[k], f, chemin + '.' + k); }); }
  var rubriques = []; tout(L, function (o, c) { if (o.elements) rubriques.push([c, o.total, o.elements.length]); }, 'listes');
  check('toute rubrique : total ÉGAL au nombre d\'éléments de sa liste (' + rubriques.length + ' rubriques)', rubriques.length >= 9 && rubriques.every(function (r) { return r[1] === r[2]; }), JSON.stringify(rubriques));
  /* Premier chemin : les compteurs de la synthèse du 21/12 (code indépendant). Second chemin : les listes. */
  eq('coffre : expirées, expirant sous 30 jours, validité à renseigner — synthèse = listes', [L.coffre.expirees.total, L.coffre.expirent.total, L.coffre.a_renseigner.total], [S1.echeances.coffre.expirees, S1.echeances.coffre.expirant30, S1.echeances.coffre.aRenseigner]);
  eq('cautions : à demander à la banque, demandées au client, libérées sans accusé — synthèse = listes', [L.cautions.a_demander_a_la_banque.total, L.cautions.mainlevee_demandee_au_client.total, L.cautions.liberees_sans_accuse.total], [S1.echeances.cautions.mainleveeBanque, S1.echeances.cautions.mainleveeClient, S1.echeances.cautions.libereesSansAccuse]);
  var somme = function (k) { return L.decisions.dossiers_non_prets.elements.reduce(function (n, e) { return n + e[k]; }, 0); };
  eq('décisions : à valider, à signer, à vérifier, à obtenir — synthèse = somme des dossiers listés', [somme('a_valider'), somme('a_signer'), somme('a_verifier'), somme('a_obtenir')], [S1.decisions.aValider, S1.decisions.aSigner, S1.decisions.aVerifier, S1.decisions.aObtenir]);
  /* Message 040 (31/12/2026) : le total exact des pièces bloquantes et leur nom. */
  var LE = Object.keys(MPEtudeT.ETATS_LIGNE).map(function (k) { return { piece: 'Pièce ' + k, etat: k }; });
  var D40 = LS.listes(Object.assign({}, srcL, { etudes: [{ type: 'complete', ref: 'AO-40', veilleId: 'v40', date_limite: '2026-12-29', heure_limite: '10:00', lignes: LE }] }), NOW, {}), E40 = D40.decisions.dossiers_non_prets.elements[0];
  eq('un état de chaque : le total compte tous les états bloquants, chacun nommé avec son état en mots', [E40.pieces_bloquantes, E40.detail_bloquantes.map(function (x) { return x.piece; })], [7, ['a_valider', 'a_completer', 'a_signer', 'demande_prete', 'a_verifier', 'expiree', 'a_obtenir'].map(function (k) { return 'Pièce ' + k; })]);
  eq('somme des états = total : aucune pièce bloquante hors décompte', E40.a_valider + E40.a_signer + E40.a_verifier + E40.a_obtenir + E40.a_completer + E40.demande_prete + E40.expirees, E40.pieces_bloquantes);
  eq('même nombre que le bloc des dépôts', E40.pieces_bloquantes, D40.depots_en_etude.elements[0].pieces_bloquantes);
  check('un état se dit en mots, jamais par son code', E40.detail_bloquantes.every(function (x) { return x.etat && !/_/.test(x.etat) && Object.keys(x).join() === 'piece,etat'; }), JSON.stringify(E40.detail_bloquantes));
  /* PIÈGE : le nom servi est celui de la pièce DEMANDÉE par le règlement ; ni le document du coffre, ni ses motifs, ni qui a validé ne sortent. */
  var LP = [{ piece: 'Relevé d\'identité bancaire', etat: 'a_verifier', libelle: 'RIB BANQUE POPULAIRE', motifs: ['lu : EL AMRANI'], coffre: { id: 'k_9', nom_fichier: 'rib-attijariwafa.pdf' }, validation: { par: 'x@y.ma' } }];
  var DP = LS.listes(Object.assign({}, srcL, { etudes: [{ type: 'complete', ref: 'A', veilleId: 'v', date_limite: '2026-12-29', lignes: LP }] }), NOW, {}).decisions.dossiers_non_prets;
  check('PIÈGE : rien du document du coffre ne sort avec le nom de la pièce', DP.elements[0].detail_bloquantes[0].piece === 'Relevé d\'identité bancaire' && !/POPULAIRE|AMRANI|attijariwafa|k_9|x@y/.test(JSON.stringify(DP)) && LS.sansInterdit(DP), JSON.stringify(DP));
  eq('état inconnu : bloquant, nommé, compté à part — jamais perdu', (function () { var x = LS.listes(Object.assign({}, srcL, { etudes: [{ type: 'complete', ref: 'A', veilleId: 'v', date_limite: '2026-12-29', lignes: [{ piece: 'Z', etat: 'nouvel_etat' }] }] }), NOW, {}).decisions.dossiers_non_prets.elements[0]; return [x.pieces_bloquantes, x.autres_bloquantes, x.detail_bloquantes[0].etat]; })(), [1, 1, 'état non renseigné']);
  eq('propositions de l\'IA à confirmer — synthèse = liste', L.decisions.propositions_a_confirmer.total, S1.decisions.propositionsIA);
  eq('dépôts en étude dans 7 jours : l\'étude du 26/12 à 10:00 (96 heures) ; l\'échue et celle du 05/01 hors fenêtre', [L.depots_en_etude.total, L.depots_en_etude.elements[0].appel_d_offres, L.depots_en_etude.elements[0].echeance_jour, L.depots_en_etude.elements[0].echeance_heure, L.depots_en_etude.elements[0].heures_restantes, L.depots_en_etude.fenetre_jours], [1, 'AO-77/2026', '2026-12-26', '10:00', 96, 7]);
  /* PIÈGES de l'heure : à l'heure près. */
  function dep(et, p) { return LS.listes(Object.assign({}, srcL, { etudes: et, params: p || srcL.params }), NOW, {}).depots_en_etude; }
  var e0 = { type: 'complete', ref: 'AO-1', veilleId: 'v1', lignes: [] };
  eq('PIÈGE dépôt passé d\'une heure : hors liste ; dans une heure : dedans', [dep([Object.assign({}, e0, { date_limite: '2026-12-22', heure_limite: '09:00' })]).total, dep([Object.assign({}, e0, { date_limite: '2026-12-22', heure_limite: '11:00' })]).elements[0].heures_restantes], [0, 1]);
  eq('PIÈGE à 7 jours pile : dedans ; une heure de plus : dehors', [dep([Object.assign({}, e0, { date_limite: '2026-12-29', heure_limite: '10:00' })]).total, dep([Object.assign({}, e0, { date_limite: '2026-12-29', heure_limite: '11:00' })]).total], [1, 0]);
  var sh = dep([Object.assign({}, e0, { date_limite: '2026-12-24' })]);
  eq('PIÈGE heure absente : « non renseignée » (null), l\'échéance vaut la fin du jour — jamais minuit ni zéro', [sh.total, sh.elements[0].echeance_heure, sh.elements[0].heures_restantes], [1, null, 61]);
  eq('PIÈGE sans date de dépôt : comptée à part, jamais dans la liste ni dans zéro', (function () { var d = dep([Object.assign({}, e0, { date_limite: null })]); return [d.total, d.sans_date_de_depot]; })(), [0, 1]);
  eq('la fenêtre est un PARAMÈTRE (cockpit_jours) : 14 jours ramènent l\'étude du 05/01 ; valeur absurde → 7', [dep(srcL.etudes, { cockpit_jours: 14, coffre_rappel_jours: 30 }).total, dep(srcL.etudes, { cockpit_jours: 14 }).fenetre_jours, LS.joursParam('abc'), LS.joursParam(0), LS.joursParam(999)], [1, 14, 7, 7, 7]);
  eq('délai du coffre en paramètre : 1 jour ne garde que ce qui expire demain au plus', LS.listes(Object.assign({}, srcL, { params: { coffre_rappel_jours: 1 } }), NOW, {}).coffre.fenetre_jours, 1);
  /* En attente de la banque : deux chemins (MPCaution.enAttenteBanque / état du cycle). */
  var srcB = Object.assign({}, srcL, { delai_alerte_banque_jours: 10, cautions: cautions.concat([{ id: 'c_b1', marche_id: 'm_1', type: 'bonne_execution', banque: 'BANQUE POPULAIRE', num: 'C-B1', montant: 777777, statut: 'demande_deposee', piece_liberation: { type: 'mainlevee_client', date: '2026-11-01', scan: { blob: 'x' } }, demande_banque: { date_depot: '2026-12-01' } }, { id: 'c_b2', marche_id: 'm_2', type: 'retenue_garantie', banque: 'ATTIJARIWAFA', num: 'C-B2', montant: 5, statut: 'demande_deposee', piece_liberation: { type: 'mainlevee_client', date: '2026-11-01', scan: { blob: 'x' } }, demande_banque: {} }]) });
  var LB = LS.listes(srcB, NOW, {}).cautions;
  eq('en attente de la banque : 2, la plus ancienne d\'abord, jours écoulés, alerte au-delà du délai paramétré ; date de dépôt absente = non renseignée', [LB.en_attente_de_la_banque.total, LB.delai_alerte_banque_jours, LB.en_attente_de_la_banque.elements.map(function (x) { return [x.jours_ecoules, x.au_dela_du_delai, x.deposee_le]; })], [2, 10, [[21, true, '2026-12-01'], [null, false, null]]]);
  eq('la vérité des cautions est dans MP ; un type de caution est dit en mots', [LB.verite, LB.en_attente_de_la_banque.elements[0].type, LB.en_attente_de_la_banque.elements[1].type], ['MP', 'caution définitive', 'caution de retenue de garantie']);
  /* Liens, heure du calcul, rien d'interdit. */
  var liens = []; tout(L, function (o) { if (typeof o.lien === 'string') liens.push(o.lien); }, '');
  check('chaque élément porte un lien vers son écran dans MP (' + liens.length + ' liens)', liens.length >= 8 && liens.every(function (u) { return /^https:\/\/mp\.neurones\.ma\/(lien\.html#(cautions|coffre|veille|marches|etudes)|#etude:[A-Za-z0-9_%.-]+)$/.test(u); }), liens.filter(function (u) { return !/^https:\/\/mp\.neurones\.ma\/#/.test(u); }).join(' '));
  var elts = []; tout(L, function (o) { if (Array.isArray(o.elements)) o.elements.forEach(function (x) { elts.push(x); }); }, '');
  check('aucun élément sans lien', elts.length > 0 && elts.every(function (x) { return typeof x.lien === 'string' && x.lien.length > 0; }));
  eq('une étude a son lien direct ; sans identifiant, le lien mène à la liste des études', [L.depots_en_etude.elements[0].lien, LS.liens().etude(null), LS.liens('https://exemple.test/').page('coffre')], ['https://mp.neurones.ma/#etude:veille_0', 'https://mp.neurones.ma/lien.html#etudes', 'https://exemple.test/lien.html#coffre']);
  check('chaque bloc porte l\'heure de son calcul', ['depots_en_etude', 'coffre', 'cautions', 'decisions', 'veille', 'marches'].every(function (b) { return L[b].calcule_le === '2026-12-22T10:00:00Z'; }));
  var texteL = JSON.stringify(LS.listes(srcB, NOW, {}));
  check('PIÈGE : aucun montant, aucun numéro de caution, aucune banque, aucun nom de personne dans les listes', !/BANQUE POPULAIRE|ATTIJARIWAFA|C-2024-0017|RG-2025-88|C-B1|123456\.78|98000|45500|777777|EL AMRANI/.test(texteL) && LS.sansInterdit(LS.listes(srcB, NOW, {})));
  check('la garde refuse une clé interdite où qu\'elle soit', !LS.sansInterdit({ a: [{ b: { montant: 1 } }] }) && !LS.sansInterdit({ banque: 'x' }) && LS.sansInterdit({ marche_ou_appel_d_offres: 'M-1', type: 'caution' }));
  /* Donnée absente : dite, jamais zéro. */
  var LX = LS.listes(Object.assign({}, srcL, { etudes: { erreur: 'code 503 : boom' }, cautions: { erreur: 'code 404 : x' }, coffre: { erreur: 'code 500 : y' }, veille: { erreur: 'code 429 : z' } }), NOW, {});
  check('source illisible : le bloc le DIT avec sa raison, sans total ni liste', /études illisible : code 503/.test(LX.depots_en_etude.illisible) && LX.depots_en_etude.total === undefined && /cautions illisible/.test(LX.cautions.illisible) && /coffre illisible/.test(LX.coffre.illisible) && /veille illisible/.test(LX.veille.illisible) && /études illisible/.test(LX.decisions.dossiers_non_prets.illisible));
  /* Santé de la veille. */
  eq('veille : dernier passage réussi, dernier nouvel appel d\'offres, heures OUVRÉES écoulées depuis (ven. 18/12 14:03 → mar. 22/12 10:00 = 3 + 10 + 2)', [L.veille.dernier_passage_reussi, L.veille.dernier_nouvel_appel_d_offres, L.veille.heures_ouvrees_sans_nouvel_appel_d_offres], [S1.automatismes.detail.filter(function (x) { return x.nom === 'veille_ao'; })[0].dernierReussi, '2026-12-18T14:03:00Z', 15]);
  /* Message 037 (30/12/2026) : le dernier échec du robot, écrit par lui dans mp_config. */
  var EV = require('../api/cockpit/echec-veille.js');
  function vEchec(d) { return LS.listes(Object.assign({}, srcL, { echec_veille: d }), NOW, {}).veille; }
  check('robot : aucun échec reçu — dit, avec la date depuis laquelle MP les reçoit', L.veille.dernier_echec === null && /aucun échec reçu.*30\/12\/2026/.test(L.veille.dernier_echec_raison));
  check('robot : source illisible ou non lue — dit, jamais « aucun échec »', /illisible : code 503/.test(vEchec({ erreur: 'code 503 : x' }).dernier_echec_raison) && /non fournie/.test(vEchec(undefined).dernier_echec_raison));
  eq('robot : sans mot du robot, non réparé même si des AO ont été modifiés depuis ; réparé quand il le dit', [vEchec({ le: '2026-12-22T08:07:00.123456+00:00', cause: 'portail indisponible' }), vEchec({ le: '2026-12-21T08:07:00Z', cause: 'x', repare_le: '2026-12-21T14:20:00Z' })].map(function (v) { return [v.dernier_echec, v.dernier_echec_cause, v.passage_reussi_depuis]; }), [['2026-12-22T08:07:00Z', 'portail indisponible', false], ['2026-12-21T08:07:00Z', 'x', true]]);
  eq('PIÈGE : un AO modifié à l\'écran après l\'échec n\'éteint pas l\'échec', vEchec({ le: '2026-12-20T08:07:00Z', cause: 'x' }).passage_reussi_depuis, false);
  var sale = EV.causePropre('Mail NON envoye a jean.dupont@exemple.ma : HTTP 401 trace 11111111-2222-3333-4444-555555555555 jeton ' + new Array(60).join('Ab') + '\nligne 2 secrète');
  check('PIÈGE : adresse, identifiant, valeur longue et lignes suivantes ne sortent jamais de la cause', !/jean|dupont|exemple\.ma|11111111|AbAb|ligne 2/.test(sale) && /HTTP 401/.test(sale), sale);
  check('cause longue : la coupe est dite', /suite dans le courriel/.test(EV.causePropre(new Array(100).join('mot long '))));
  /* Par marché : pièce signée, cautions et assurances demandées. */
  var Lm = LS.listes(Object.assign({}, srcL, { marches: [
    { id: 'm_a', ref: 'M-A', statut: 'en_cours', contrat_pieces: [{ id: 'p', nom_original: 'CONTRAT EL AMRANI.pdf', depose_par: 'EL AMRANI' }], cautionnement_definitif: { taux_pct: 3 }, retenue_garantie: { applicable: false } },
    { id: 'm_b', ref: 'M-B', statut: 'termine', garantie: 5, piece_signee: 'oui', assurances_demandees: 'sans objet' }, { id: 'm_c', ref: 'M-C', statut: 'en_cours', piece_signee: 'non', assurances_demandees: 'peut-être', cautionnement_definitif: { taux_pct: 0 }, retenue_garantie: { applicable: true } }, { id: 'm_6', ref: 'M-6', statut: 'en_cours' }] }), NOW, {});
  function rep(e) { return [e.marche, e.piece_du_contrat_jointe, e.piece_signee_jointe.reponse, e.caution_definitive_demandee.reponse, e.caution_de_retenue_de_garantie_demandee.reponse, e.assurances_demandees.reponse]; }
  eq('marchés : pièce jointe, signée, caution définitive, retenue, assurances — oui, non, sans objet, ou null jamais deviné', Lm.marches.elements.map(rep), [['M-A', 'oui', null, 'oui', 'sans objet', null], ['M-B', 'non', 'oui', null, null, 'sans objet'], ['M-C', 'non', 'non', 'sans objet', 'oui', null], ['M-6', 'non', null, 'oui', null, null]]);
  check('marchés : chaque réponse porte sa raison ; aucun nom de fichier ni de personne', Lm.marches.elements.every(function (e) { return ['piece_signee_jointe', 'caution_definitive_demandee', 'caution_de_retenue_de_garantie_demandee', 'assurances_demandees'].every(function (k) { return e[k].raison; }); }) && !/AMRANI|\.pdf/.test(JSON.stringify(Lm)) && LS.sansInterdit(Lm));
  var Lc = LS.listes(Object.assign({}, srcL, { cautions: { erreur: 'code 404 : x' } }), NOW, {});
  check('marchés : cautions illisibles — la raison le dit, aucune réponse « non »', Lc.marches.elements.some(function (e) { return e.caution_de_retenue_de_garantie_demandee.reponse === null && /cautions illisible/.test(e.caution_de_retenue_de_garantie_demandee.raison); }));
  check('marchés illisibles : le bloc le dit, sans total', (function () { var x = LS.listes(Object.assign({}, srcL, { marches: { erreur: 'code 500 : x' } }), NOW, {}).marches; return /marchés illisible/.test(x.illisible) && x.total === undefined; })());
  check('dépôts proches : le nombre de pièces qui bloquent et le lien sont servis ; une pré-étude dit null', L.depots_en_etude.elements[0].pieces_bloquantes > 0 && /#etude:/.test(L.depots_en_etude.elements[0].lien) && dep([{ type: 'pre', ref: 'P', date_limite: '2026-12-24', lignes: null }]).elements[0].pieces_bloquantes === null);
  eq('heures ouvrées : un week-end ne compte pas ; une nuit non plus ; jamais négatif', [LS.heuresOuvrees(Date.UTC(2026, 11, 19, 9), Date.UTC(2026, 11, 20, 17)), LS.heuresOuvrees(Date.UTC(2026, 11, 21, 17), Date.UTC(2026, 11, 22, 9)), LS.heuresOuvrees(NOW, NOW - 1000)], [0, 2, 0]);
  eq('veille sans aucun appel d\'offres connu : « non renseigné », pas zéro heure', LS.listes(Object.assign({}, srcL, { veille: [] }), NOW, {}).veille.heures_ouvrees_sans_nouvel_appel_d_offres, null);
  /* La route : les listes seulement sur demande ; la forme de la synthèse du 21/12 ne change pas. */
  var sansL = await R.traiter({ headers: { 'x-mp-relance-secret': 'attendu-de-test' } }, okDeps), avecL = await R.traiter({ headers: { 'x-mp-relance-secret': 'attendu-de-test' }, query: { listes: '1' } }, okDeps);
  eq('route : sans demande, aucune liste (forme du 21/12 inchangée) ; avec ?listes=1, les listes en plus', [sansL.status, sansL.body.listes === undefined, avecL.status, Object.keys(avecL.body.listes).sort()], [200, true, 200, ['cautions', 'coffre', 'decisions', 'depots_en_etude', 'marches', 'parametres', 'veille']]);
  eq('route : les listes ne se servent pas sans la clé', (await R.traiter({ headers: {}, query: { listes: '1' } }, okDeps)).status, 401);
  check('route : la synthèse garde exactement ses clés, que les listes soient demandées ou non', S.formeValide((function () { var c = JSON.parse(JSON.stringify(avecL.body)); delete c.listes; return c; })()));

  console.log('\n---------------------------------------------------------------');
  if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' assertion(s) en échec'); fails.forEach(function (f) { console.log('  - ' + f); }); process.exit(1); }
  console.log('VERT : ' + count + ' / ' + count + ' assertions OK');
})().catch(function (e) { console.log('ROUGE : exception ' + e.stack); process.exit(1); });
