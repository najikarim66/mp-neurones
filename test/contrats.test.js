/* =========================================================================
 * GATE — Contrats rattachés à un marché (boîte MP message 008, 21/12/2026) : un contrat = une fiche (mp_contrats) rattachée à son marché
 * d'origine, lisible par l'ERP par la voie existante (lecture directe de la base).
 * EXÉCUTE les règles pures MPOS.validerContrat / nouveauContrat / majContrat / contratsDe (public/ordre-service.js) :
 *  - saisie validée champ par champ, chaque refus nommé ; ce que MP ne tient pas reste null, jamais deviné ;
 *  - la fiche créée porte le marché d'origine, sa référence et son client recopiés (lecture ERP sans jointure), les champs de dates aux
 *    mêmes noms que la fiche marché (l'ordre de service et les dates dérivées s'y appliquent) ;
 *  - la mise à jour ne touche pas aux pièces et origines posées par l'ordre de service ; une date changée au formulaire reprend l'origine « saisie » ;
 *  - l'API autorise le conteneur mp_contrats (clé de partition id) pour la route générique de données.
 * Lancer : node test/contrats.test.js   (exit 0 = vert, 1 = rouge)
 * ========================================================================= */
'use strict';
var MPOS = require('../public/ordre-service.js');
var fs = require('fs'), path = require('path');
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function eq(name, a, b) { var sa = JSON.stringify(a), sb = JSON.stringify(b); check(name, sa === sb, sa + ' != ' + sb); }

var marche = { id: 'm_7', ref: '18/2026', titre: 'Maintenance des équipements', maitre_ouvrage: 'Commune de Test', type: 'services' };
var saisie = { marche_id: 'm_7', ref: 'CM-18/2026', type: 'maintenance', objet: 'Maintenance préventive et curative', montant: '240000', statut: 'en_cours', date_notification: '2026-12-01', date_commencement: null,
  duree_mois: '12', reconduction_tacite: 'oui', preavis_denonciation_jours: '60', delai_caution_definitive_jours: '30', periodicite: 'trimestrielle', tva_pct: '20', mentions_facture: 'réf. contrat', pieces_a_joindre: 'PV de service fait' };

console.log('\n=== 1. Validation ===');
var v = MPOS.validerContrat(saisie);
check('saisie complète acceptée, valeurs typées', v.ok && v.valeurs.duree_mois === 12 && v.valeurs.montant === 240000 && v.valeurs.tva_pct === 20 && v.valeurs.reconduction_tacite === true && v.valeurs.periodicite === 'trimestrielle' && v.valeurs.date_notification === '2026-12-01' && v.valeurs.date_commencement === null, JSON.stringify(v));
eq('marché d\'origine requis', MPOS.validerContrat(Object.assign({}, saisie, { marche_id: '' })).erreur, 'marché d\'origine requis');
eq('référence requise', MPOS.validerContrat(Object.assign({}, saisie, { ref: ' ' })).erreur, 'référence du contrat requise');
eq('objet requis', MPOS.validerContrat(Object.assign({}, saisie, { objet: '' })).erreur, 'objet du contrat requis');
eq('périodicité inconnue refusée', MPOS.validerContrat(Object.assign({}, saisie, { periodicite: 'hebdo' })).erreur, 'périodicité de facturation inconnue');
check('périodicité vide = non renseignée (null), pas une erreur', MPOS.validerContrat(Object.assign({}, saisie, { periodicite: '' })).valeurs.periodicite === null);
eq('durée illisible refusée', MPOS.validerContrat(Object.assign({}, saisie, { duree_mois: 'douze' })).erreur, 'durée de la période (mois) illisible');
check('durée vide = null (à renseigner), pas devinée', MPOS.validerContrat(Object.assign({}, saisie, { duree_mois: '' })).valeurs.duree_mois === null);
eq('TVA hors bornes refusée', MPOS.validerContrat(Object.assign({}, saisie, { tva_pct: '120' })).erreur, 'taux de TVA illisible');
eq('date mal formée refusée', MPOS.validerContrat(Object.assign({}, saisie, { date_commencement: '15/12/2026' })).erreur, 'date de commencement illisible (AAAA-MM-JJ attendu)');
eq('type inconnu → maintenance ; statut inconnu → en_cours', [MPOS.validerContrat(Object.assign({}, saisie, { type: 'x', statut: 'y' })).valeurs.type, MPOS.validerContrat(Object.assign({}, saisie, { type: 'x', statut: 'y' })).valeurs.statut], ['maintenance', 'en_cours']);

console.log('\n=== 2. Fiche créée ===');
var doc = MPOS.nouveauContrat(marche, v.valeurs, 'ctr_abc', 'testeur', '2026-12-21T18:00:00Z');
eq('rattachement : marché d\'origine, référence et client recopiés', [doc.marche_id, doc.marche_ref, doc.client, doc.type_doc], ['m_7', '18/2026', 'Commune de Test', 'contrat']);
eq('dates aux mêmes noms que la fiche marché, origine « saisie » pour la notification, commencement absent', [doc.date_notification, doc.date_notification_source, doc.date_commencement, doc.date_commencement_source], ['2026-12-01', 'saisie', null, null]);
eq('facturation', doc.facturation, { periodicite: 'trimestrielle', tva_pct: 20, mentions_facture: 'réf. contrat', pieces_a_joindre: 'PV de service fait' });
eq('montant HT, bordereau non détenu (null), pièces vides', [doc.montant, doc.montant_nature, doc.bordereau, doc.os_pieces.length, doc.ordres_service.length], [240000, 'HT', null, 0, 0]);
var dd = MPOS.datesDerivees(Object.assign({}, doc, { id: doc.marche_id }), [], 0, Date.parse('2026-12-21T18:00:00Z'));
eq('dates dérivées sur un contrat sans commencement : « à confirmer », cautionnement définitif daté par la notification', [dd.fin_periode.raison, dd.limite_caution_definitive.date], ['date de commencement à confirmer', '2026-12-31']);

console.log('\n=== 3. Mise à jour ===');
var avecOs = Object.assign({}, doc, { date_commencement: '2026-12-15', date_commencement_source: 'ordre de service n° 01 du 2026-12-10', os_pieces: [{ id: 'os_1', statut: 'confirme' }] });
var v2 = MPOS.validerContrat(Object.assign({}, saisie, { date_commencement: '2026-12-15', duree_mois: '24', periodicite: 'mensuelle' }));
var maj = MPOS.majContrat(avecOs, v2.valeurs);
check('la mise à jour garde les pièces et l\'origine posées par l\'ordre de service quand la date n\'a pas changé', maj.os_pieces.length === 1 && maj.date_commencement_source === 'ordre de service n° 01 du 2026-12-10' && maj.duree_mois === 24 && maj.facturation.periodicite === 'mensuelle', JSON.stringify(maj.date_commencement_source));
var v3 = MPOS.validerContrat(Object.assign({}, saisie, { date_commencement: '2026-12-20' }));
check('une date changée au formulaire reprend l\'origine « saisie »', MPOS.majContrat(avecOs, v3.valeurs).date_commencement_source === 'saisie');
check('l\'original n\'est pas muté', avecOs.duree_mois === 12);
eq('contratsDe filtre par marché', MPOS.contratsDe([doc, { id: 'x', marche_id: 'm_8' }], 'm_7').length, 1);

console.log('\n=== 4. API : conteneur mp_contrats autorisé pour la route générique, clé de partition id ===');
var src = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
var allowed = src.slice(src.indexOf('const ALLOWED = new Set(['), src.indexOf(']);', src.indexOf('const ALLOWED = new Set([')));
check('mp_contrats dans ALLOWED', /"mp_contrats"/.test(allowed));
check('PK_PATH.mp_contrats = id', /"mp_contrats":\s*"id"/.test(src));

console.log('\n---------------------------------------------------------------');
if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' échecs -> ' + fails.join(' | ')); process.exit(1); }
console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0);
