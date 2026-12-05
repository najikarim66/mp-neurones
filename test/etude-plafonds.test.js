/* =========================================================================
 * GATE — Étude d'AO : les plafonds de coût (par étude, par mois) BLOQUENT l'envoi à l'API.
 *
 * La clé Anthropic est partagée avec l'ERP : la facture mélange les deux, seule la mesure
 * de MP (jetons relevés à chaque étude) fait foi pour MP. Cette gate exécute :
 *  - le coût d'un relevé de jetons (tarif lot = moitié prix) ;
 *  - controlePlafonds aux bornes (égal au plafond = accepté, au-dessus = refusé avec motif) ;
 *  - le vrai chemin d'envoi (routes.js → soumettreAnalyse) avec une base factice dont la
 *    consommation du mois est piégée : au-dessus du plafond, AUCUN lot n'est soumis ;
 *  - l'estimation d'un PDF numérisé se fait PAR PAGE, jamais au poids (constat DG du 01/12/2026 :
 *    deux scans de 47 pages estimés 6,58 USD et refusés, 87 et 43 versions refusées en boucle) ;
 *  - une étude refusée porte la clé de son refus et le tick ne la relance pas tant que rien n'a changé ;
 *  - la purge (DG 01/12/2026) ne retire que les versions refusées sans coût, archive AVANT de supprimer, un dry-run ne touche à rien,
 *    et chaque appel ne traite qu'une tranche bornée (l'API coupe à 45 s) en rendant ce qui reste ;
 *  - la purge AUTOMATIQUE (tick) garde la dernière version refusée : elle porte la clé anti-boucle.
 * Nécessite les dépendances de l'API (cd api && npm ci). Lancer : node test/etude-plafonds.test.js
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }

var M, CL, R;
try { M = require('../public/etude-calc.js'); CL = require('../api/etude/claude.js'); R = require('../api/etude/routes.js'); }
catch (e) { check("modules de l'étude présents", false, e.message); fin(); }

console.log('\n=== Coût mesuré à partir des jetons ===');
var c = M.coutUsd({ input_tokens: 1000000, output_tokens: 100000 }, 'claude-opus-5-5', true);
check('1 M jetons en entrée + 100 k en sortie, par lot : 2 + 1 = 3 USD', Math.abs(c - 3) < 1e-9, c);
check('hors lot : le double (6 USD)', Math.abs(M.coutUsd({ input_tokens: 1000000, output_tokens: 100000 }, 'claude-opus-5-5', false) - 6) < 1e-9);

console.log('\n=== Plafonds aux bornes ===');
var RT = require('../api/etude/routes.js');
check('plafond par étude par défaut : 20 USD (DG 04/12/2026, « supprimer les plafonds par étude et mettre 20 $ »), plafond du mois inchangé à 40', RT._interne.PARAMS_DEFAUT.plafond_etude_usd === 20 && RT._interne.PARAMS_DEFAUT.plafond_mois_usd === 40 && /plafonds 20 USD par étude/.test(M.controlePlafonds(5, 0, {}).motif), M.controlePlafonds(5, 0, {}).motif);
var P = { plafond_etude_usd: 3, plafond_mois_usd: 40 };
check('estimation = plafond par étude : acceptée', M.controlePlafonds(3, 0, P).ok === true);
var r1 = M.controlePlafonds(3.01, 0, P);
check('estimation au-dessus du plafond par étude : refusée, motif nommé', r1.ok === false && /plafond par étude \(3 USD\)/.test(r1.motif), r1.motif);
check('mois à 38 USD + 2 = 40 : acceptée', M.controlePlafonds(2, 38, P).ok === true);
var r2 = M.controlePlafonds(2, 38.5, P);
check('mois à 38,50 USD + 2 > 40 : refusée, motif nommé', r2.ok === false && /plafond du mois atteint : 38\.50 \+ 2\.00 USD dépasse 40 USD/.test(r2.motif), r2.motif);
check('coût non estimable : refusé', M.controlePlafonds(null, 0, P).ok === false);

console.log("\n=== Estimation d'un PDF numérisé : par page, jamais au poids (01/12/2026) ===");
/* Fixture = AO 44/2026 tel que refusé en prod : CPS 24 pages / 909 668 octets, RC 23 pages / 889 546 octets, opus, lot. */
var scans = [{ origine: 'dce', fichier: 'CPS.pdf', pages_total: 24, octets: Buffer.alloc(909668, 1) }, { origine: 'dce', fichier: 'RC.pdf', pages_total: 23, octets: Buffer.alloc(889546, 1) }];
var reqOcr = scans.map(function (d, i) { return CL.requeteOcr(d, i, 'claude-opus-5-5'); });
var estOcr = M.estimerCout(CL.caracteresEnvoyes(reqOcr), CL.sortieMax(reqOcr), 'claude-opus-5-5', true);
check('47 pages scannées (1,8 Mo) : estimation sous le plafond de 3 USD (était 6,58 USD au poids)', estOcr > 0 && estOcr <= 3, estOcr);
check('entrée estimée = pages × ' + CL.JETONS_PAGE_PDF + ' jetons (×1,7 caractères), pas le poids du fichier', Math.abs(CL.caracteresEnvoyes(reqOcr) - (Math.round(24 * CL.JETONS_PAGE_PDF * 1.7) + Math.round(23 * CL.JETONS_PAGE_PDF * 1.7) + 2 * CL.CONSIGNE_OCR.length + 2 * CL.SYSTEME.length)) <= 2, CL.caracteresEnvoyes(reqOcr));
var lourd = CL.requeteOcr({ origine: 'dce', fichier: 'CPS.pdf', pages_total: 15, octets: Buffer.alloc(6805088, 1) }, 0, 'claude-opus-5-5');
var leger = CL.requeteOcr({ origine: 'dce', fichier: 'AE.pdf', pages_total: 2, octets: Buffer.alloc(776080, 1) }, 1, 'claude-opus-5-5');
check('15 pages de 6,8 Mo coûtent 7,5 fois 2 pages de 0,8 Mo (le poids ne compte pas)', Math.abs(CL.caracteresEnvoyes([lourd]) - CL.SYSTEME.length - CL.CONSIGNE_OCR.length) / (CL.caracteresEnvoyes([leger]) - CL.SYSTEME.length - CL.CONSIGNE_OCR.length) === 7.5);
check('sortie bornée par les pages : 2 p → 8 000, 15 p → 60 000, 24 p → 64 000 (plafond de l\'API)', leger.params.max_tokens === 8000 && lourd.params.max_tokens === 60000 && reqOcr[0].params.max_tokens === 64000, [leger.params.max_tokens, lourd.params.max_tokens, reqOcr[0].params.max_tokens].join(' '));
check('pages inconnues : estimées à 100 Ko la page (borne haute)', CL.requeteOcr({ origine: 'dce', fichier: 'x.pdf', octets: Buffer.alloc(250000, 1) }, 0).pages === 3 && CL.pagesEstimees(1) === 1);
check('ce qui part à l\'API ne porte que custom_id et params (le champ pages reste chez nous)', CL.requetesPourLot(reqOcr).every(function (r) { return Object.keys(r).sort().join(',') === 'custom_id,params'; }) && CL.requetesPourLot(reqOcr)[0].params === reqOcr[0].params);

console.log("\n=== Clé du refus et anti-boucle du tick ===");
var PR = { modele: 'claude-opus-5-5', plafond_etude_usd: 3, plafond_mois_usd: 40 };
var cle = M.cleRefus(PR, '2026-12', CL.VERSION_ESTIMATION);
check('la clé nomme mois, modèle, plafonds et méthode d\'estimation', cle === '2026-12|claude-opus-5-5|3|40|' + CL.VERSION_ESTIMATION, cle);
check('un plafond relevé, un autre mois ou une autre méthode changent la clé', M.cleRefus({ modele: 'claude-opus-5-5', plafond_etude_usd: 5, plafond_mois_usd: 40 }, '2026-12', CL.VERSION_ESTIMATION) !== cle && M.cleRefus(PR, '2027-01', CL.VERSION_ESTIMATION) !== cle && M.cleRefus(PR, '2026-12', 'autre') !== cle);
var DCE1 = 'dce/a.zip';
var refusMemeCle = { version: 87, statut: 'refusee', dce: { blob: DCE1 }, refus: { cle: cle } };
var refusAncien = { version: 86, statut: 'refusee', dce: { blob: DCE1 } };
var m1 = M.motifDejaEtudie([refusMemeCle, refusAncien], DCE1, cle);
check('refusée pour la même clé : NON relancée, motif nommé', /refusée \(version 87\) pour ces plafonds/.test(m1), m1);
check('refusée sans clé (ancienne méthode) : relancée une fois', M.motifDejaEtudie([refusAncien], DCE1, cle) === null);
check('refusée pour une autre clé (plafond relevé) : relancée', M.motifDejaEtudie([{ version: 1, statut: 'refusee', dce: { blob: DCE1 }, refus: { cle: 'x' } }], DCE1, cle) === null);
check('refusée sur un AUTRE DCE : relancée sur le nouveau', M.motifDejaEtudie([refusMemeCle], 'dce/b.zip', cle) === null);
check('étude prête sur ce DCE : jamais relancée', /déjà étudié sur ce DCE \(version 2, prete\)/.test(M.motifDejaEtudie([{ version: 2, statut: 'prete', dce: { blob: DCE1 } }, refusMemeCle], DCE1, 'autre')));
check('en cours (ocr_en_cours) : jamais relancée', M.motifDejaEtudie([{ version: 1, statut: 'ocr_en_cours', dce: { blob: DCE1 } }], DCE1, cle) !== null);
var ech = function (v) { return { version: v, statut: 'echec', dce: { blob: DCE1 } }; };
check('2 échecs : relancée ; 3 échecs : arrêt, motif nommé', M.motifDejaEtudie([ech(1), ech(2)], DCE1, cle) === null && /3 échecs sur ce DCE/.test(M.motifDejaEtudie([ech(1), ech(2), ech(3)], DCE1, cle)));
check('aucune étude : à lancer', M.motifDejaEtudie([], DCE1, cle) === null);
check('eligiblePreEtude reprend le motif du refus tel quel', M.eligiblePreEtude({ dce_status: 'ready', dce_blob_name: DCE1, score: 70 }, PR, m1).motif === m1);

console.log("\n=== Chemin réel d'envoi : un plafond atteint ne soumet rien ===");
var soumis = 0;
CL.soumettre = function () { soumis++; return Promise.resolve({ id: 'msgbatch_fixture' }); };
function base(conso) { return { container: function () { return { items: { query: function () { return { fetchAll: function () { return Promise.resolve({ resources: [conso] }); } }; } } }; } }; }
var textes = [{ fichier: 'DCE/RC.pdf', classe: 'rc', lecture: 'texte', texte: '=== Page 1 ===\nArticle 5 : caution provisoire.', pages: [{ num: 1, debut: 14 }], feuilles: null }];
var params = Object.assign({}, R._interne.PARAMS_DEFAUT);
var eRefus = { id: 'etude_fixture_v1', type: 'complete', type_ao: 'travaux', cout_usd: 0, journal: [] };
R._interne.soumettreAnalyse(base(params.plafond_mois_usd), eRefus, textes, params).then(function () {
  check('mois déjà au plafond : étude « refusée »', eRefus.statut === 'refusee', eRefus.statut);
  check('motif affiché « Non envoyée : plafond du mois atteint »', /^Non envoyée : plafond du mois atteint/.test(eRefus.statut_libelle), eRefus.statut_libelle);
  check('aucun lot soumis à Anthropic', soumis === 0, soumis);
  var eOk = { id: 'etude_fixture_v2', type: 'complete', type_ao: 'travaux', cout_usd: 0, journal: [] };
  return R._interne.soumettreAnalyse(base(0), eOk, textes, params).then(function () {
    check('mois vide : lot soumis, estimation conservée sur l\'étude', soumis === 1 && eOk.statut === 'analyse_en_cours' && eOk.estimation_usd > 0, eOk.statut + ' ' + eOk.estimation_usd);
    console.log("\n=== Chemin réel OCR : les 47 pages de l'AO 44/2026 partent, un plafond serré refuse AVEC sa clé ===");
    var docsOcr = scans.map(function (d) { return { fichier: d.fichier, classe: 'cps', lecture: 'ocr', pages_total: d.pages_total, octets: d.octets }; });
    var eOcr = { id: 'etude_fixture_v3', type: 'pre', type_ao: 'travaux', cout_usd: 0, journal: [] };
    return R._interne.soumettreOcr(base(0), eOcr, docsOcr, params).then(function () {
      check('OCR soumis (1 lot), 47 pages comptées, estimation posée sur l\'étude', soumis === 2 && eOcr.statut === 'ocr_en_cours' && eOcr.ocr_pages === 47 && eOcr.estimation_usd > 0 && eOcr.estimation_usd <= 3, eOcr.statut + ' ' + eOcr.ocr_pages + ' ' + eOcr.estimation_usd);
      check('libellé : fichiers, pages et estimation', /2 fichier\(s\) numérisé\(s\), 47 page\(s\)/.test(eOcr.statut_libelle), eOcr.statut_libelle);
      var serre = Object.assign({}, params, { plafond_etude_usd: 1 });
      var eRef = { id: 'etude_fixture_v4', type: 'pre', type_ao: 'travaux', cout_usd: 0, journal: [] };
      return R._interne.soumettreOcr(base(0), eRef, docsOcr, serre).then(function () {
        check('plafond à 1 USD : refusée, rien soumis, motif « OCR non envoyé »', soumis === 2 && eRef.statut === 'refusee' && /^OCR non envoyé : coût estimé/.test(eRef.statut_libelle), eRef.statut_libelle);
        check('le refus porte sa clé (celle du tick) et le tick ne relance pas cette étude', eRef.refus && eRef.refus.cle === R._interne.cleRefusCourante(serre) && M.motifDejaEtudie([Object.assign({ version: 4, dce: { blob: DCE1 } }, eRef)], DCE1, R._interne.cleRefusCourante(serre)) !== null, JSON.stringify(eRef.refus));
        check('plafond relevé à 3 USD : la clé change, le tick relance', M.motifDejaEtudie([Object.assign({ version: 4, dce: { blob: DCE1 } }, eRef)], DCE1, R._interne.cleRefusCourante(params)) === null);
        return conformiteKit().then(purge);
      });
    });
  });
}).catch(function (e) { check("chemin d'envoi exécuté", false, e.stack); fin(); });

/* Kit AO (DG 05/12/2026, étude Kénitra v3 partie en 3 requêtes sans conformité) : quand les articles viennent de l'analyse, marques,
 * références et PA sont demandés en SECOND lot, sur le CPS seul, sous le même plafond ; refusé → étude prête, motif écrit. */
function conformiteKit() {
  console.log('\n=== Kit AO : second lot de conformité (articles relevés par l\'analyse) ===');
  var gros = function (n) { var s = ''; while (s.length < n) s += 'Article 3.2 — Le transformateur sec enrobé 630 kVA 20 kV/400 V répond à la norme IEC 60076-11, classe F1 E2 C2. '; return s.slice(0, n); };
  var textesK = [
    { fichier: 'A/Reglement de consultation.pdf', classe: 'rc', lecture: 'texte', texte: '=== Page 1 ===\n' + gros(21000), pages: [{ num: 1, debut: 14 }], feuilles: null },
    { fichier: 'A/CCAP.pdf', classe: 'cps', lecture: 'texte', texte: '=== Page 1 ===\n' + gros(61000), pages: [{ num: 1, debut: 14 }], feuilles: null },
    { fichier: 'A/CCTP.pdf', classe: 'cps', lecture: 'texte', texte: '=== Page 1 ===\n' + gros(489000), pages: [{ num: 1, debut: 14 }], feuilles: null },
    { fichier: 'A/DDO.pdf', classe: 'autres', lecture: 'texte', texte: '=== Page 1 ===\n' + gros(614000), pages: [{ num: 1, debut: 14 }], feuilles: null },
    { fichier: 'A/Unifilaire.pdf', classe: 'autres', lecture: 'texte', texte: '=== Page 1 ===\n' + gros(198000), pages: [{ num: 1, debut: 14 }], feuilles: null }
  ];
  var arts391 = []; for (var i = 1; i <= 391; i++) arts391.push({ num: String(i), designation: 'Article ' + i, unite: 'u', quantite: 1 });
  var rq = CL.requetesConformite(textesK.map(function (t) { return Object.assign({ origine: 'dce' }, t); }), { modele: params.modele, articles: arts391 });
  check('391 articles → 10 paquets de 40 (conformite, conformite_2 … conformite_10), sortie 32 000 jetons par paquet (16 000 coupait Kénitra v3)', rq.requetes.length === 10 && rq.requetes[0].custom_id === 'conformite' && rq.requetes[9].custom_id === 'conformite_10' && rq.requetes[0].params.max_tokens === 32000 && CL.SORTIE_ANALYSE === 32000, rq.requetes.map(function (r) { return r.custom_id; }).join(','));
  check('le second lot n\'envoie que le CPS (CCAP + CCTP), pas le DDO ni le RC', rq.documents.map(function (d) { return d.classe; }).join(',') === 'cps,cps' && rq.documents.length === 2, JSON.stringify(rq.documents.map(function (d) { return d.fichier; })));
  var estK = M.estimerCout(CL.caracteresEnvoyes(rq.requetes), CL.sortieMax(rq.requetes), params.modele, true);
  check('Kénitra : analyse 6,17 USD + conformité estimée tiennent sous le plafond de 20 USD par étude', estK > 0 && estK + 6.17 <= 20, 'conformité ' + estK.toFixed(2) + ' USD');
  var sansCps = CL.requetesConformite([textesK[0], textesK[3]].map(function (t) { return Object.assign({ origine: 'dce' }, t); }), { articles: arts391.slice(0, 3) });
  check('sans CPS lisible : tout le dossier part (RC + autres), 1 paquet pour 3 articles', sansCps.documents.length === 2 && sansCps.requetes.length === 1);
  var dbK = base(0); dbK.client = { database: function () { return { container: function () { return { items: { query: function () { return { fetchAll: function () { return Promise.reject(new Error('ERP indisponible (fixture)')); } }; } } }; } }; } };
  var avantSoumis = soumis, lots = {};
  CL.soumettre = function (reqs) { soumis++; var id = 'msgbatch_c6_' + soumis; lots[id] = reqs.map(function (r) { return r.custom_id; }); return Promise.resolve({ id: id }); };
  var textesE = [textesK[0], { fichier: 'A/CPS.pdf', classe: 'cps', lecture: 'texte', texte: '=== Page 1 ===\nArticle 3 : switch 24 ports PoE+ 370 W, 4 SFP+.', pages: [{ num: 1, debut: 14 }], feuilles: null }];
  R._interne.DEPS.lireTextes = function () { return Promise.resolve(textesE); };
  var msg = function (txt, arret) { return { type: 'succeeded', message: { stop_reason: arret || 'end_turn', usage: { input_tokens: 10000, output_tokens: arret ? 32000 : 500 }, content: [{ type: 'text', text: txt }] } }; };
  var archives = []; R._interne.DEPS.archiverLot = function (et, lot, res) { archives.push(lot.id); return Promise.resolve(); };
  CL.resultatsLot = function (id) {
    if (lots[id] && lots[id][0] === 'conformite') return Promise.resolve({ conformite: msg('CONF: 1 | switch 24 ports PoE+ 370 W, 4 SFP+ | Conforme | STANDARD | Article 3 | Cisco | Catalyst C1300-24P-4X, 24 PoE+ 370 W, 4 SFP+ | 12500 | tarif distributeur Maroc moins remise | 24 ports PoE+ : 24 × 802.3at 370 W ; 4 SFP+ : 4 × 10G\nCONF: 2 | câble cat 6A | Conforme | STANDARD | Article 4 | Nexans | LANmark-6A U/FTP LSZH | 9.5 | prix public distributeur | cat 6A : 500 MHz') });
    return Promise.resolve({ analyse: msg('FAIT: caution_provisoire | 35 000,00 DH | Article 5'), memoire: msg('MEMOIRE: 1 | Présentation | Neurones présente son offre.'), bordereau: msg('ARTICLE: 1 | Switch 24 ports PoE+ | u | 2\nARTICLE: 2 | Câble U/FTP cat 6A | ml | 500') });
  };
  var eK = { id: 'etude_c6_v1', veilleId: 'v', type: 'complete', type_ao: 'travaux', cout_usd: 6.17, journal: [], cree_le: new Date().toISOString(), modele: params.modele, lots: [{ phase: 'analyse', id: 'msgbatch_c6_analyse', soumis_le: new Date().toISOString() }], dce: { fichiers: [] } };
  return R._interne.finaliser(dbK, eK, params).then(function () {
    check('fin de l\'analyse : 2 articles relevés par l\'analyse (pas de tableur) → l\'étude N\'EST PAS prête, un second lot « conformite » est soumis', eK.statut === 'analyse_en_cours' && soumis === avantSoumis + 1 && eK.lots.length === 2 && eK.lots[1].phase === 'conformite' && eK.lots[1].requetes.join(',') === 'conformite', eK.statut + ' | ' + JSON.stringify(eK.lots.map(function (l) { return l.phase; })));
    check('libellé : « Marques, références et prix d\'achat : 2 article(s) en 1 paquet(s) » ; résultat de l\'analyse déjà conservé (bordereau, mémoire)', /^Marques, références et prix d'achat : 2 article\(s\) en 1 paquet\(s\)/.test(eK.statut_libelle) && eK.resultat.bordereau.articles.length === 2 && eK.resultat.bordereau.origine === 'analyse' && Array.isArray(eK.resultat.memoire), eK.statut_libelle);
    check('le second lot ne porte que le CPS, estimation posée, coût de l\'analyse compté dans le plafond', eK.conformite.documents.join(',') === 'A/CPS.pdf' && eK.conformite.estimation_usd > 0 && eK.conformite.paquets === 1 && eK.cout_usd > 6.17, JSON.stringify(eK.conformite));
    return R._interne.finaliser(dbK, eK, params);
  }).then(function () {
    var a = eK.resultat.bordereau.articles;
    check('fin du second lot : étude PRÊTE, marques et références posées sur les 2 articles, PA estimé IA (12 500 et 9,50) en source « ia », justification, 2 lignes de conformité', eK.statut === 'prete' && a[0].marque === 'Cisco' && /C1300-24P-4X/.test(a[0].reference) && a[0].pa === 12500 && a[0].pa_source === 'ia' && /24 ports PoE\+/.test(a[0].justification) && a[1].marque === 'Nexans' && a[1].pa === 9.5 && eK.resultat.conformite.length === 2 && eK.resultat.conformite[0].designation === 'Switch 24 ports PoE+', eK.statut + ' ' + JSON.stringify(a[0]));
    check('bilan écrit sur l\'étude : 2 produits, 2 PA IA, 0 manquant ; libellé « Étude prête — coût »', eK.conformite.produits === 2 && eK.conformite.pa_ia === 2 && eK.conformite.manquants === 0 && /^Étude prête — coût \d+\.\d\d USD$/.test(eK.statut_libelle), eK.statut_libelle);
    check('chaque requête porte son arrêt et ses jetons de sortie ; les deux lots sont archivés en Blob', eK.lots[1].resultats.length === 1 && eK.lots[1].resultats[0].arret === 'end_turn' && eK.lots[1].resultats[0].jetons_sortie === 500 && archives.length === 2, JSON.stringify(eK.lots[1].resultats));
    // Kénitra v3 : réponse de conformité COUPÉE (max_tokens) → article manquant compté, coupure nommée, puis complément des seuls manquants.
    var lotsC = lots; CL.resultatsLot = function (id) {
      if (lotsC[id] && lotsC[id][0] === 'conformite' && !eC.conformite.fini_le) return Promise.resolve({ conformite: msg('CONF: 1 | switch | Conforme | STANDARD | Article 3 | Cisco | C1300-24P-4X | 12500 | tarif | ok', 'max_tokens') });
      if (lotsC[id] && lotsC[id][0] === 'conformite') return Promise.resolve({ conformite: msg('CONF: 2 | câble | Conforme | STANDARD | Article 4 | Nexans | LANmark-6A | 9.5 | prix public | ok') });
      return Promise.resolve({ analyse: msg('FAIT: caution_provisoire | 35 000,00 DH | Article 5', 'max_tokens'), memoire: msg('MEMOIRE: 1 | Présentation | x'), bordereau: msg('ARTICLE: 1 | Switch 24 ports PoE+ | u | 2\nARTICLE: 2 | Câble U/FTP cat 6A | ml | 500') });
    };
    var eC = { id: 'etude_c7_v1', veilleId: 'v', type: 'complete', type_ao: 'travaux', cout_usd: 5, journal: [], cree_le: new Date().toISOString(), modele: params.modele, lots: [{ phase: 'analyse', id: 'msgbatch_c7_analyse', soumis_le: new Date().toISOString() }], dce: { fichiers: [] }, conformite: {} };
    return R._interne.finaliser(dbK, eC, params).then(function () { return R._interne.finaliser(dbK, eC, params); }).then(function () {
      var a = eC.resultat.bordereau.articles;
      check('réponses coupées (analyse, conformite) : étude prête mais le libellé NOMME les 2 coupures et le 1 article sans produit (aucune troncature muette)', eC.statut === 'prete' && eC.coupures.length === 2 && /2 réponse\(s\) coupée\(s\) par la limite de sortie \(analyse \(32000 jetons\), conformite \(32000 jetons\)\)/.test(eC.statut_libelle) && /1 article\(s\) sans produit ni PA : bouton/.test(eC.statut_libelle) && eC.conformite.manquants === 1 && a[0].marque === 'Cisco' && !a[1].marque, eC.statut_libelle);
      // Complément : seul l'article 2 repart ; la ligne CONF de l'article 1 est gardée.
      var manquants = a.filter(function (x) { return !x.marque && !x.reference; });
      return R._interne.soumettreConformite(dbK, eC, textesE, manquants, params).then(function (ok) {
        check('complément : 1 seul article envoyé (le manquant), étude repassée en cours', ok === true && eC.conformite.articles === 1 && eC.statut === 'analyse_en_cours' && eC.lots.length === 3, eC.statut + ' ' + eC.conformite.articles);
        return R._interne.finaliser(dbK, eC, params);
      }).then(function () {
        var b = eC.resultat.bordereau.articles;
        check('après complément : 2 lignes CONF (ancienne gardée + nouvelle), Nexans posé sur l\'article 2, 0 manquant, étude prête', eC.statut === 'prete' && eC.resultat.conformite.length === 2 && b[0].marque === 'Cisco' && b[1].marque === 'Nexans' && b[1].pa === 9.5 && eC.conformite.manquants === 0 && !/sans produit/.test(eC.statut_libelle), eC.statut_libelle + ' ' + eC.resultat.conformite.length);
      });
    });
  }).then(function () {
    // Plafond atteint par l'analyse elle-même : le second lot est refusé, l'étude est prête SANS produits et le dit.
    var serreK = Object.assign({}, params, { plafond_etude_usd: 6.2 });
    var eR = { id: 'etude_c6_v2', veilleId: 'v', type: 'complete', type_ao: 'travaux', cout_usd: 6.17, journal: [], cree_le: new Date().toISOString(), modele: params.modele, lots: [{ phase: 'analyse', id: 'msgbatch_c6_analyse2', soumis_le: new Date().toISOString() }], dce: { fichiers: [] } };
    var s0 = soumis;
    return R._interne.finaliser(dbK, eR, serreK).then(function () {
      check('plafond par étude déjà atteint : aucun second lot, étude PRÊTE, libellé « marques, références et PA non demandés : plafond … »', soumis === s0 && eR.statut === 'prete' && eR.lots.length === 1 && /marques, références et PA non demandés : .*plafond par étude/.test(eR.statut_libelle) && eR.conformite.refus, eR.statut_libelle);
      check('les articles restent « à compléter » (aucune marque inventée), conformité vide', eR.resultat.bordereau.articles.length === 2 && !eR.resultat.bordereau.articles[0].marque && eR.resultat.conformite.length === 0);
      // Pré-étude : jamais de second lot.
      var eP = { id: 'etude_c6_v3', veilleId: 'v', type: 'pre', type_ao: 'travaux', cout_usd: 0.5, journal: [], cree_le: new Date().toISOString(), modele: params.modele, lots: [{ phase: 'analyse', id: 'msgbatch_c6_pre', soumis_le: new Date().toISOString() }], dce: { fichiers: [] } };
      return R._interne.finaliser(dbK, eP, params).then(function () { check('pré-étude : prête directement, aucun second lot', eP.statut === 'prete' && soumis === s0 && eP.lots.length === 1, eP.statut); });
    });
  });
}
function purge() {
  console.log("\n=== Purge des versions refusées : sélection pure ===");
  var V = 'veille_1';
  var docs = [
    { id: 'e_v1', veilleId: V, type_doc: 'etude', version: 1, statut: 'refusee', cout_usd: 0 },
    { id: 'e_v2', veilleId: V, type_doc: 'etude', version: 2, statut: 'refusee', cout_usd: 0 },
    { id: 'e_v3', veilleId: V, type_doc: 'etude', version: 3, statut: 'prete', cout_usd: 0.86 },
    { id: 'e_v4', veilleId: V, type_doc: 'etude', version: 4, statut: 'refusee', cout_usd: 0.2, lots: [{ phase: 'ocr' }] },
    { id: 'e_v5', veilleId: V, type_doc: 'etude', version: 5, statut: 'echec', cout_usd: 0 },
    { id: 'purge_x', veilleId: V, type_doc: 'purge' }
  ];
  var sel = M.etudesAPurger(docs);
  check('seules les refusées sans coût ni lot partent (v1, v2)', sel.purger.map(function (e) { return e.version; }).join(',') === '1,2', JSON.stringify(sel.purger.map(function (e) { return e.version; })));
  check('prête, échec et refusée ayant consommé sont GARDÉES avec leur motif', sel.gardees.length === 3 && sel.gardees.some(function (g) { return g.version === 4 && /a consommé/.test(g.motif); }) && sel.gardees.some(function (g) { return g.version === 3 && g.statut === 'prete'; }), JSON.stringify(sel.gardees));
  check('un document d\'audit (type_doc purge) n\'est ni purgé ni listé', !sel.purger.concat(sel.gardees).some(function (g) { return g.id === 'purge_x'; }));

  console.log("\n=== Purge : chemin réel avec base et Blob factices ===");
  var etudes = docs.slice(0, 5), supprimes = [], crees = [], blobs = { 'e_v1/dce/CPS.pdf': 909668, 'e_v1/textes.json': 400, 'e_v2/dce/CPS.pdf': 909668, 'e_v3/dce/CPS.pdf': 909668 }, archives = {}, ordre = [];
  var db = { container: function (nom) {
    return { items: {
      query: function (q) { return { fetchAll: function () {
        if (nom === 'mp_veille_ao' || (q.parameters && q.parameters.some(function (p) { return p.name === '@id'; }))) return Promise.resolve({ resources: [{ id: V, reference_ao: '44/2026' }] });
        if (/type_doc = 'purge'/.test(q.query || q)) return Promise.resolve({ resources: crees.filter(function (d) { return d.type_doc === 'purge'; }) });
        return Promise.resolve({ resources: etudes.filter(function (e) { return !supprimes.some(function (s) { return s === e.id; }); }) });
      } }; },
      create: function (d) { crees.push(d); ordre.push('audit'); return Promise.resolve({}); }
    }, item: function (id) { return { delete: function () { supprimes.push(id); ordre.push('doc:' + id); return Promise.resolve({}); } }; } };
  } };
  var cont = {
    listBlobsFlat: function (o) { var noms = Object.keys(blobs).filter(function (n) { return n.indexOf(o.prefix) === 0; }); var i = 0; return { next: function () { return Promise.resolve(i < noms.length ? { value: { name: noms[i], properties: { contentLength: blobs[noms[i++]] } }, done: false } : { done: true }); }, [Symbol.asyncIterator]: function () { return this; } }; },
    getBlockBlobClient: function (n) { return { uploadData: function (buf) { archives[n] = JSON.parse(buf.toString('utf8')); ordre.push('archive'); return Promise.resolve({}); } }; },
    getBlobClient: function (n) { return { exists: function () { return Promise.resolve(!!archives[n]); } }; },
    deleteBlob: function (n) { delete blobs[n]; ordre.push('blob:' + n); return Promise.resolve({}); }
  };
  R._interne.purgerRefusees(db, V, false, 'dg@test', cont).then(function (dry) {
    check('dry-run : 2 versions, 3 blobs, octets comptés, rien supprimé, rien archivé', dry.a_purger === 2 && dry.blobs === 3 && dry.octets === 909668 * 2 + 400 && supprimes.length === 0 && Object.keys(archives).length === 0 && Object.keys(blobs).length === 4, JSON.stringify(dry));
    check('dry-run nomme ce qui est gardé (v3 prête, v4 a consommé, v5 échec)', dry.gardees.length === 3, JSON.stringify(dry.gardees));
    check('dry-run : les fichiers des versions gardées sont comptés (v3 : 1 blob) et aucune purge précédente', dry.gardees.some(function (g) { return g.version === 3 && g.blobs === 1; }) && dry.purges_precedentes.length === 0, JSON.stringify(dry.gardees));
    return R._interne.purgerRefusees(db, V, true, 'dg@test', cont);
  }).then(function (ap) {
    var arch = archives[ap.archive];
    check('apply : archive écrite dans archives/purge-refusees/ avec les 2 documents et les 3 blobs', !!arch && arch.documents.length === 2 && arch.blobs.length === 3 && /^archives\/purge-refusees\/veille_1-/.test(ap.archive), ap.archive);
    check('apply : l\'archive précède toute suppression', ordre[0] === 'archive' && ordre.indexOf('archive') < ordre.findIndex(function (x) { return /^(blob|doc):/.test(x); }), ordre.join(' > '));
    check('apply : 3 blobs et 2 documents supprimés, v3 (prête) intacte avec son blob', ap.supprimes.blobs === 3 && ap.supprimes.documents === 2 && supprimes.join(',') === 'e_v1,e_v2' && Object.keys(blobs).join(',') === 'e_v3/dce/CPS.pdf', JSON.stringify(ap.supprimes) + ' ' + Object.keys(blobs));
    check('apply : document d\'audit type_doc « purge » créé en dernier, avec le bilan', crees.length === 1 && crees[0].type_doc === 'purge' && crees[0].veilleId === V && crees[0].bilan.supprimes.documents === 2 && ordre[ordre.length - 1] === 'audit');
    check('apply : tout tenait dans la tranche → termine = true, reste 0/0', ap.termine === true && ap.reste.documents === 0 && ap.reste.blobs === 0, JSON.stringify(ap.reste));
    // Tranches : 5 versions refusées de 3 blobs chacune, bornes à 2 documents / 4 blobs → 1 document par appel (4 < 6), 5 appels.
    var LOT = R._interne.PURGE_LOT, sauve = Object.assign({}, LOT);
    LOT.documents = 2; LOT.blobs = 4;
    for (var k = 10; k < 15; k++) { etudes.push({ id: 'e_v' + k, veilleId: V, type_doc: 'etude', version: k, statut: 'refusee', cout_usd: 0 }); ['a', 'b', 'c'].forEach(function (s) { blobs['e_v' + k + '/' + s] = 1; }); }
    var appels = [];
    function suite() { return R._interne.purgerRefusees(db, V, true, 'dg@test', cont).then(function (r) { appels.push(r); return r.termine || appels.length > 8 ? appels : suite(); }); }
    return suite().then(function (liste) {
      Object.assign(LOT, sauve);
      check('tranches : 5 appels, chacun 1 document / 3 blobs (la borne de 4 blobs interdit le 2e document)', liste.length === 5 && liste.every(function (r) { return r.supprimes.documents === 1 && r.supprimes.blobs === 3; }), liste.map(function (r) { return r.supprimes.documents + '/' + r.supprimes.blobs; }).join(' '));
      check('tranches : « reste » décroît 12/4 → 0/0 et seul le dernier appel est terminé', liste[0].reste.documents === 4 && liste[0].reste.blobs === 12 && liste.slice(0, 4).every(function (r) { return r.termine === false; }) && liste[4].termine === true && liste[4].reste.documents === 0, liste.map(function (r) { return r.reste.documents + '/' + r.reste.blobs; }).join(' '));
      check('tranches : une archive par appel, couvrant exactement sa tranche', liste.every(function (r) { var a = archives[r.archive]; return a && a.documents.length === 1 && a.blobs.length === 3 && a.tranche.documents === 1; }));
      check('tranches : v3 (prête) toujours intacte, 5 documents de plus supprimés dans l\'ordre des versions', Object.keys(blobs).join(',') === 'e_v3/dce/CPS.pdf' && supprimes.slice(2).join(',') === 'e_v10,e_v11,e_v12,e_v13,e_v14', supprimes.join(','));
      return R._interne.purgerRefusees(db, V, false, 'dg@test', cont).then(function (relu) {
        check('relecture après purge : 6 purges précédentes listées, chacune avec son archive présente et ses comptes', relu.purges_precedentes.length === 6 && relu.purges_precedentes.every(function (p) { return p.archive_presente === true && p.supprimes && p.supprimes.documents >= 1; }) && relu.a_purger === 0 && relu.termine === true, JSON.stringify(relu.purges_precedentes.map(function (p) { return p.archive_presente; })));
        return ap;
      });
    });
  }).then(function (ap) {
    var contKO = Object.assign({}, cont, { getBlockBlobClient: function () { return { uploadData: function () { return Promise.reject(new Error('stockage indisponible')); } }; } });
    etudes.push({ id: 'e_v6', veilleId: V, type_doc: 'etude', version: 6, statut: 'refusee', cout_usd: 0 }); blobs['e_v6/textes.json'] = 10;
    return R._interne.purgerRefusees(db, V, true, 'dg@test', contKO).then(function () { check('archive en échec : la purge refuse', false, 'aucune erreur levée'); }, function (e) {
      check('archive en échec : la purge refuse et ne supprime rien', /stockage indisponible/.test(e.message) && supprimes.length === 7 && blobs['e_v6/textes.json'] === 10, e.message);
    });
  }).then(auto).then(fin).catch(function (e) { check('chemin de purge exécuté', false, e.stack); fin(); });

  function auto() {
    console.log("\n=== Purge automatique : la dernière version refusée reste (clé anti-boucle) ===");
    var cleT = R._interne.cleRefusCourante(params);
    etudes.push({ id: 'e_v20', veilleId: V, type_doc: 'etude', version: 20, statut: 'refusee', cout_usd: 0, dce: { blob: DCE1 }, refus: { cle: 'ancienne' } });
    etudes.push({ id: 'e_v21', veilleId: V, type_doc: 'etude', version: 21, statut: 'refusee', cout_usd: 0, dce: { blob: DCE1 }, refus: { cle: cleT } });
    blobs['e_v20/textes.json'] = 5; blobs['e_v21/textes.json'] = 7;
    var selA = M.etudesAPurgerAuto(etudes.filter(function (e) { return supprimes.indexOf(e.id) < 0; }));
    check('sélection auto : v6 et v20 partent, v21 (dernière refusée) gardée avec le motif anti-boucle', selA.purger.map(function (e) { return e.version; }).join(',') === '6,20' && selA.gardees.some(function (g) { return g.version === 21 && /anti-boucle/.test(g.motif); }), JSON.stringify(selA.purger.map(function (e) { return e.version; })));
    check('sélection auto sur une liste sans refusée : rien à purger, rien d\'ajouté', M.etudesAPurgerAuto([{ id: 'p', version: 1, statut: 'prete' }]).purger.length === 0 && M.etudesAPurgerAuto([]).gardees.length === 0);
    return R._interne.purgerRefusees(db, V, true, 'purge automatique (tick)', cont, true).then(function (pa) {
      check('apply auto : v6 et v20 supprimées avec leurs fichiers, v21 intacte, bilan auto = true', pa.auto === true && pa.supprimes.documents === 2 && supprimes.slice(-2).join(',') === 'e_v6,e_v20' && blobs['e_v21/textes.json'] === 7 && !blobs['e_v20/textes.json'] && pa.termine === true, JSON.stringify(pa.supprimes) + ' ' + supprimes.join(','));
      check('apply auto : audit porte « purge automatique (tick) »', crees[crees.length - 1].bilan.par === 'purge automatique (tick)');
      var restantes = etudes.filter(function (e) { return supprimes.indexOf(e.id) < 0 && e.statut === 'refusee'; }); // les refusées seules : la prête (v3) primerait
      check('après purge auto, le tick ne relance toujours pas l\'étude (v21 porte la clé courante)', /refusée \(version 21\)/.test(M.motifDejaEtudie(restantes, DCE1, cleT)), M.motifDejaEtudie(restantes, DCE1, cleT));
      return R._interne.purgerRefusees(db, V, false, 'tick', cont, true).then(function (d2) {
        check('dry-run auto suivant : plus rien à purger, v21 toujours listée gardée', d2.a_purger === 0 && d2.termine === true && d2.gardees.some(function (g) { return g.version === 21; }));
      });
    });
  }
}
