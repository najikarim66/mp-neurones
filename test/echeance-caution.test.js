/* =========================================================================
 * GATE - Échéance des cautions : proposition à confirmer (décision DG par délégation, 21/12/2026).
 *
 * EXÉCUTE le module pur public/echeance-caution.js (MPEchCaution) sur une fixture piégée :
 * - l'échéance lue sur l'acte est une PROPOSITION (jamais date_echeance) ;
 * - repli marché pour les retenues de garantie seulement, réelle avant calculée, en le disant ;
 * - confirmation = date_echeance + source + trace, proposition retirée ; saisie = source « saisie » ;
 * - une proposition non confirmée n'est PAS renseignée : ni pour le module, ni pour le cockpit (synthese.js).
 *
 * Lancer : node test/echeance-caution.test.js   (exit 0 = vert, 1 = rouge)
 * ========================================================================= */
'use strict';
var E = require('../public/echeance-caution.js');
var S = require('../api/cockpit/synthese.js');

var fails = [], count = 0;
function check(name, cond, detail) {
  count++;
  if (cond) console.log('  OK   ' + name);
  else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); }
}
function eq(name, a, b) { var sa = JSON.stringify(a), sb = JSON.stringify(b); check(name, sa === sb, sa + ' != ' + sb); }

var LE = '2026-12-21T13:00:00Z', PAR = 'testeur';
var ocrOk = { champs: { echeance: '2027-06-30', montant: 99000 }, confiances: { echeance: 'haute', montant: 'haute' } };
var ocrBasse = { champs: { echeance: '2027-06-30' }, confiances: { echeance: 'basse' } };
var ocrSans = { champs: { montant: 99000 }, confiances: { montant: 'haute', echeance: 'non_lu' } };
var ocrMauvaise = { champs: { echeance: '30/06/2027' }, confiances: { echeance: 'haute' } };
var rg = { id: 'c_rg', marche_id: 'm_1', type: 'retenue_garantie', statut: 'active', acte: { blob: 'actes/a.pdf' } };
var be = { id: 'c_be', marche_id: 'm_1', type: 'bonne_execution', statut: 'active', acte: { blob: 'actes/b.pdf' } };
var sansActe = { id: 'c_sa', marche_id: 'm_2', type: 'retenue_garantie', statut: 'active' };
var mReelle = { id: 'm_1', reception_definitive_prononcee: true, date_reception_definitive_reelle: '2027-02-15', date_reception_definitive: '2027-03-01' };
var mCalc = { id: 'm_1', date_reception_definitive: '2027-03-01' };
var mVide = { id: 'm_2' };

console.log('\n=== 1. Proposition depuis l\'acte ===');
eq('échéance lue + confiance → proposition acte', E.propositionDepuisActe(ocrOk), { date: '2027-06-30', source: 'acte', confiance: 'haute' });
eq('confiance basse portée telle quelle', E.propositionDepuisActe(ocrBasse).confiance, 'basse');
check('rien lu → null', E.propositionDepuisActe(ocrSans) === null);
check('date mal formée → null (jamais devinée)', E.propositionDepuisActe(ocrMauvaise) === null);
check('OCR absent → null', E.propositionDepuisActe(null) === null);

console.log('\n=== 2. Repli marché ===');
eq('RG + réception prononcée → réelle, avant la calculée', E.propositionDepuisMarche(rg, mReelle), { date: '2027-02-15', source: 'marche_reelle', confiance: 'haute' });
eq('RG + calculée seule → calculée, dite estimée', E.propositionDepuisMarche(rg, mCalc), { date: '2027-03-01', source: 'marche_calculee', confiance: 'estimee' });
eq('bonne exécution : même règle que la RG (décision 011)', E.propositionDepuisMarche(be, mReelle), { date: '2027-02-15', source: 'marche_reelle', confiance: 'haute' });
check('provisoire : aucune échéance tirée du marché', E.propositionDepuisMarche({ type: 'provisoire' }, mReelle) === null);
eq('sans date enregistrée : réception provisoire + délai de garantie, dite calculée', E.propositionDepuisMarche(rg, { id: 'm_c', date_reception_provisoire: '2026-01-31', delai_garantie_mois: 12 }), { date: '2027-01-31', source: 'marche_calculee', confiance: 'estimee' });
eq('receptionDefinitive : raisons nommées', [E.receptionDefinitive({ id: 'x' }).raison, E.receptionDefinitive({ id: 'x', date_reception_provisoire: '2026-01-31' }).raison, E.receptionDefinitive(null).raison], ['réception provisoire du marché non saisie', 'délai de garantie du marché non renseigné', 'marché introuvable']);
eq('receptionDefinitive : nature prononcée / calculée', [E.receptionDefinitive(mReelle).nature, E.receptionDefinitive(mCalc).nature], ['prononcee', 'calculee']);
check('marché sans date → null', E.propositionDepuisMarche(rg, mVide) === null);
check('prononcée sans date réelle → calculée', E.propositionDepuisMarche(rg, { reception_definitive_prononcee: true, date_reception_definitive: '2027-03-01' }).source === 'marche_calculee');

console.log('\n=== 3. Ordre et raisons ===');
eq('acte avant marché', E.proposer(rg, mReelle, ocrOk).proposition.source, 'acte');
eq('acte muet → marché', E.proposer(rg, mReelle, ocrSans).proposition.source, 'marche_reelle');
var r1 = E.proposer({ type: 'provisoire' }, mReelle, null);
eq('BE : proposition depuis le marché', E.proposer(be, mReelle, null).proposition.source, 'marche_reelle');
check('provisoire : rien proposé, raison nommée', r1.proposition === null && /pas d'échéance tirée du marché/.test(r1.raison) && /saisie requise/.test(r1.raison), r1.raison);
var r2 = E.proposer(sansActe, mVide, null);
eq('marché sans réception provisoire : la raison dit ce qui manque, sans parler de l\'acte', r2.raison, 'réception provisoire du marché non saisie : saisie requise');
var r3 = E.proposer(rg, null, null);
eq('marché introuvable', r3.raison, 'marché introuvable : saisie requise');

console.log('\n=== 4. États et opérations ===');
eq('absente', E.etatEcheance({}).etat, 'absente');
var ops = E.opsProposition(E.proposer(rg, mReelle, ocrOk).proposition, LE);
eq('proposition = un seul chemin /date_echeance_proposee', ops.map(function (o) { return o.op + ' ' + o.path; }), ['add /date_echeance_proposee']);
var cProp = { id: 'c_rg', type: 'retenue_garantie', date_echeance_proposee: ops[0].value };
eq('état proposée (date, source, confiance)', E.etatEcheance(cProp), { etat: 'proposee', date: '2027-06-30', source: 'acte', confiance: 'haute' });
check('proposée ≠ renseignée', !E.estRenseignee(cProp));
check('confirmer sans proposition → null', E.opsConfirmation({}, PAR, LE) === null);
var conf = E.opsConfirmation(cProp, PAR, LE);
eq('confirmation : date, source confirmée, trace, proposition retirée', conf.map(function (o) { return o.op + ' ' + o.path + (o.value !== undefined ? '=' + JSON.stringify(o.value) : ''); }),
  ['add /date_echeance="2027-06-30"', 'add /date_echeance_source="acte_confirmee"', 'add /date_echeance_confirmee_par="testeur"', 'add /date_echeance_confirmee_le="' + LE + '"', 'remove /date_echeance_proposee']);
var cConf = { id: 'c_rg', date_echeance: '2027-06-30', date_echeance_source: 'acte_confirmee' };
eq('état confirmée', E.etatEcheance(cConf), { etat: 'confirmee', date: '2027-06-30', source: 'acte_confirmee', confiance: null });
check('confirmée = renseignée', E.estRenseignee(cConf));
check('saisie mal formée → null', E.opsSaisie(cProp, '30/06/2027', PAR, LE) === null);
var sai = E.opsSaisie(cProp, '2027-07-01', PAR, LE);
check('saisie : source « saisie », proposition retirée si présente', sai[1].value === 'saisie' && sai[sai.length - 1].op === 'remove' && sai.length === 5, JSON.stringify(sai));
check('saisie sans proposition : aucun remove', E.opsSaisie({}, '2027-07-01', PAR, LE).length === 4);
check('libellés de source lisibles (jamais le code nu)', E.libelleSource('acte_confirmee').indexOf('acte') >= 0 && E.libelleSource('marche_calculee').indexOf('calculée') >= 0 && E.libelleSource('x') === 'origine non renseignée');
eq('compteurs', E.compter([cProp, cConf, {}]), { renseignees: 1, proposees: 1, absentes: 1 });

console.log('\n=== 5. Cockpit : une proposition ne compte pas ===');
var NOW = Date.parse('2026-12-22T10:00:00Z');
var src = { veille: [], aos: [], etudes: [], coffre: [], params: { coffre_validite: {}, rappels_ao_jours: [7, 3, 1], coffre_rappel_jours: 30 }, marches: [mReelle],
  cautions: [Object.assign({ marche_id: 'm_1', statut: 'active', banque: 'BANQUE TEST', montant: 1 }, cProp), Object.assign({ marche_id: 'm_1', statut: 'active', banque: 'BANQUE TEST', montant: 1 }, cConf), { id: 'c_x', marche_id: 'm_1', type: 'bonne_execution', statut: 'active', banque: 'BANQUE TEST', montant: 1 }],
  automatismes: { veille_ao: null, relance_hebdo: null } };
var rc = S.synthese(src, NOW);
eq('echeanceRenseignee = confirmées seulement', rc.echeances.cautions.echeanceRenseignee, 1);
check('aucune date ni source de proposition ne fuit dans la synthèse', JSON.stringify(rc).indexOf('2027-06-30') < 0 && JSON.stringify(rc).indexOf('acte_confirmee') < 0);

console.log('\n=== 6. Mesure (message 004) : lecture seule, nombres seulement ===');
var H1 = 'a'.repeat(64), H2 = 'b'.repeat(64), H3 = 'c'.repeat(64);
var vivantes = [
  { id: 'v1', marche_id: 'm_1', type: 'retenue_garantie', statut: 'active', acte: { blob: 'actes/' + H1 + '.pdf' } },        // en cache, échéance lue → acte
  { id: 'v2', marcheId: 'm_1', type: 'retenue_garantie', statut: 'piece_recue', acte: { blob: 'actes/' + H2 + '.jpg' } },    // en cache, sans échéance → repli marché réel ; fiche SERVEUR (marcheId)
  { id: 'v3', marche_id: 'm_2', type: 'bonne_execution', statut: 'active', acte: { blob: 'actes/' + H3 + '.pdf' } },         // hors cache → indéterminée
  { id: 'v4', marche_id: 'm_2', type: 'bonne_execution', statut: 'mainlevee_demandee' },                                      // sans acte → saisie requise
  { id: 'v5', marche_id: 'm_2', type: 'retenue_garantie', statut: 'active' },                                                 // sans acte, marché vide → aucun repli → saisie
  { id: 'x1', marche_id: 'm_1', type: 'bonne_execution', statut: 'liberee', acte: { blob: 'actes/' + H1 + '.pdf' } }         // libérée : hors mesure
];
var lectures = {}; lectures[H1] = { champs: { echeance: '2027-06-30' }, confiances: { echeance: 'lu' } }; lectures[H2] = { champs: { montant: 1 }, confiances: { echeance: 'non_lu' } }; lectures[H3] = null;
var ms = E.mesurer(vivantes, [mReelle, mVide], lectures);
eq('vivantes / avec acte / sans acte', [ms.vivantes, ms.avecActe, ms.sansActe], [5, 3, 2]);
eq('en cache / hors cache', [ms.enCache, ms.horsCache], [2, 1]);
eq('par type RG', ms.parType.retenue_garantie, { total: 3, avecActe: 2, enCache: 2, echeanceLisible: 1, sansEcheance: 1, horsCache: 0 });
eq('par type BE', ms.parType.bonne_execution, { total: 2, avecActe: 1, enCache: 0, echeanceLisible: 0, sansEcheance: 0, horsCache: 1 });
eq('marché comme source (RG et BE) : 5 concernées, 2 prononcées (m_1), 3 sans (m_2)', ms.repliMarche, { concernees: 5, reelle: 2, calculee: 0, aucun: 3 });
eq('propositions : 1 acte, 1 marché, 2 saisies, 1 indéterminée (hors cache)', ms.propositions, { acte: 1, marche: 1, saisieRequise: 2, indeterminees: 1 });
eq('confiance des échéances lues', ms.confianceActe, { lu: 1, douteux: 0, non_lu: 0 });
check('hashDe lit le sha256 dans le nom du blob, null sinon', E.hashDe('actes/' + H1 + '.pdf') === H1 && E.hashDe('preuves/x.pdf') === null && E.hashDe(null) === null);
check('aucun identifiant ni nom dans la mesure', !/v1|m_1|actes\//.test(JSON.stringify(ms)));

console.log('\n' + (fails.length ? 'ROUGE' : 'VERT') + ' — ' + (count - fails.length) + '/' + count + ' contrôles' + (fails.length ? ' ; échecs : ' + fails.join(' | ') : ''));
process.exit(fails.length ? 1 : 0);
