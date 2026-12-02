/* =========================================================================
 * GATE — Page « Études » (DG 02/12/2026) : toutes les études, une ligne par AO.
 *
 * Exécute listeEtudes / compteursEtudes (module pur) puis le RENDU htmlEtudes sur la fixture :
 *  - une ligne par AO, la dernière version en tête, les études en cours d'abord puis par date ;
 *  - coût de la dernière version et coût de toutes les versions distingués ;
 *  - chaque ligne porte référence, objet ENTIER, maître d'ouvrage, type, état en clair, date, coût, bouton Ouvrir ;
 *  - aucun identifiant technique dans le texte visible (doctrine §1) ; état vide expliqué ;
 *  - les documents d'audit (type_doc purge) ne sont jamais listés.
 * Lancer : node test/etude-liste.test.js
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }

var M, U, F;
try { M = require('../public/etude-calc.js'); U = require('../public/etude-ui.js'); F = require('./fixtures/etude-fixture.js'); }
catch (e) { check('modules présents', false, e.message); fin(); }
function texteVisible(html) { return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '); }

console.log('\n=== listeEtudes : une ligne par AO, dernière version, tri ===');
var docs = F.listeDocs();
var L = M.listeEtudes(docs);
check('3 AO pour 4 études + 1 audit : 3 lignes', L.length === 3, L.length);
check('le document d\'audit (type_doc purge) n\'est pas une ligne', !L.some(function (l) { return l.veilleId === 'veille_c' && l.nb_versions !== 1; }));
check('l\'étude en cours vient en tête', L[0].veilleId === 'veille_b' && L[0].en_cours === true && L[0].etat === 'En cours', JSON.stringify(L[0]));
check('puis la plus récente : AO 44/2026, dernière version = v2 prête, 2 versions', L[1].veilleId === 'veille_fixture' && L[1].version === 2 && L[1].statut === 'prete' && L[1].etat === 'Prête' && L[1].nb_versions === 2, JSON.stringify(L[1]));
check('coût de la dernière version 0,86 et coût de toutes les versions 0,86 (la refusée n\'a rien coûté)', L[1].cout_usd === 0.86 && L[1].cout_total_usd === 0.86);
check('la refusée du 16/11 vient en dernier, état « Non envoyée », libellé conservé', L[2].veilleId === 'veille_c' && L[2].etat === 'Non envoyée' && /plafond du mois/.test(L[2].statut_libelle));
check('date affichée = fin de l\'étude si elle existe, sinon dernière mise à jour', L[1].date === '2026-12-01T12:55:40Z' && L[0].date === '2026-12-02T08:03:00Z');
check('objet et maître d\'ouvrage repris tels quels', L[1].objet === F.FICHE.objet && L[1].moa === F.FICHE.maitre_ouvrage);
check('liste vide ou absente : aucune ligne', M.listeEtudes([]).length === 0 && M.listeEtudes(null).length === 0);
var c = M.compteursEtudes(L);
check('compteurs : 1 en cours, 1 prête, 1 non envoyée, 0 échec, coût total 1,02', c.en_cours === 1 && c.pretes === 1 && c.non_envoyees === 1 && c.echecs === 0 && c.cout_total_usd === 1.02, JSON.stringify(c));
check('libellés d\'état : chaque statut connu a son libellé en clair', ['prete', 'preparation', 'ocr_en_cours', 'analyse_en_cours', 'refusee', 'echec'].every(function (s) { return /^[A-ZÉ]/.test(M.libelleEtatEtude(s)); }) && M.libelleEtatEtude(undefined) === 'état inconnu');

console.log('\n=== htmlEtudes : rendu ===');
var html = U.htmlEtudes(L, { conso_mois_usd: 2.07 });
var tv = texteVisible(html);
check('écran marqué data-ecran="etudes", 3 lignes tr[data-veille]', /data-ecran="etudes"/.test(html) && (html.match(/<tr data-etude=/g) || []).length === 3);
check('compteurs rendus : en cours, prêtes, non envoyées, échecs, coût (avec le mois)', html.indexOf('data-kpi="en_cours"><b>1</b>') >= 0 && html.indexOf('data-kpi="pretes"><b>1</b>') >= 0 && html.indexOf('data-kpi="non_envoyees"><b>1</b>') >= 0 && html.indexOf('data-kpi="echecs"><b>0</b>') >= 0 && /1,02 USD/.test(tv) && /2,07 USD ce mois/.test(tv));
check('objet ENTIER présent dans le texte visible (aucune troncature)', tv.indexOf(F.FICHE.objet) >= 0);
check('états en clair : Prête, En cours, Non envoyée ; libellé du refus visible', /Prête/.test(tv) && /En cours/.test(tv) && /Non envoyée/.test(tv) && /plafond du mois atteint/.test(tv));
check('types : Pré-étude et Étude complète ; « version 2 sur 2 » pour l\'AO à deux versions', /Pré-étude/.test(tv) && /Étude complète/.test(tv) && /version 2 sur 2/.test(tv));
check('coûts : 0,86 USD, 0,16 USD, 0,00 USD', /0,86 USD/.test(tv) && /0,16 USD/.test(tv) && /0,00 USD/.test(tv));
check('un bouton Ouvrir par ligne, ciblant l\'AO par attribut', (html.match(/data-ouvrir="/g) || []).length === 3 && /data-ouvrir="veille_fixture"/.test(html));
check('aucun identifiant technique dans le texte visible (doctrine §1)', tv.indexOf('veille_fixture') < 0 && tv.indexOf('veille_b') < 0 && tv.indexOf('etude_veille') < 0, tv.slice(0, 200));
check('les en-têtes du tableau sont là', ['Référence', 'Objet', 'Maître d\'ouvrage', 'Type', 'État', 'Faite le', 'Coût'].every(function (h) { return tv.indexOf(h) >= 0; }));
var vide = U.htmlEtudes([], {});
check('aucune étude : message qui dit comment en lancer une, compteurs à zéro', /data-vide="1"/.test(vide) && /veille AO/.test(vide) && /data-compteurs="0"/.test(vide));
check('CSS de la page : aucune couleur en dur ajoutée (jetons de la charte seulement)', /\.et-kpi\{[^}]*var\(--charte-carte\)/.test(U.CSS) && !/\.et-kpi\{[^}]*#/.test(U.CSS) && !/\.et-liste[^}]*#/.test(U.CSS));
fin();
