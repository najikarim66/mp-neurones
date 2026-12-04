/* =========================================================================
 * GATE — Étude d'AO : le bordereau Excel est au format v4 du kit AO (DG 04/12/2026, méthode Kénitra) : marges par catégorie
 * (actif / passif / service) et coefficient PA en cellules nommées, BPU calculé / override / final, comparaison avec l'estimation
 * du maître d'ouvrage (zone admissible ± 20 %), récapitulatif par catégorie ; formules VIVANTES ; écart à DROITE du TTC (règle du DG).
 *
 * Génère le vrai classeur (api/etude/sorties.js) sur la fixture, le RELIT avec exceljs :
 *  - PU vente = formule PA × (1 + marge), Total = formule Qté × PU, pour chaque article ;
 *  - la marge est une valeur saisissable par article (30 % par défaut) ;
 *  - total HT, TVA, TTC en formules ; sur la ligne du TTC, la cellule à sa droite est l'écart
 *    (formule qui lit le TTC et l'estimation) ;
 *  - un article sans PA connu est marqué « à consulter » et compté ;
 *  - lecture du tableur du DCE : feuilles de métré et feuille d'un autre projet écartées avec motif.
 * Nécessite les dépendances de l'API (cd api && npm ci). Lancer : node test/etude-bordereau-xlsx.test.js
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }
var SO, ExcelJS, M, F;
try { SO = require('../api/etude/sorties.js'); ExcelJS = require('../api/node_modules/exceljs'); M = require('../public/etude-calc.js'); F = require('./fixtures/etude-fixture.js'); }
catch (e) { check('générateur du bordereau présent (api/etude/sorties.js)', false, e.message); fin(); }

console.log('\n=== Lecture du tableur du DCE ===');
var lec = M.choisirFeuilles(M.lireBordereauFeuilles('BPDE fictif.xlsx', F.FEUILLES));
check('3 articles lus dans la feuille BPDE', lec.articles.length === 3, lec.articles.length);
check('feuille de métré écartée avec motif', lec.exclues.some(function (x) { return x.feuille === 'METRE LOT A' && /métré/.test(x.motif); }), JSON.stringify(lec.exclues));
check("feuille « BP » d'un autre projet écartée avec motif", lec.exclues.some(function (x) { return x.feuille === 'BP' && /BPDE/.test(x.motif); }), JSON.stringify(lec.exclues));
check('lignes de total ignorées, section reprise', lec.articles[2].designation === 'Baie de brassage 42U' && lec.articles[0].section === 'PRECABLAGE', JSON.stringify(lec.articles.map(function (a) { return a.section; })));

var arts = F.etudeComplete().bordereau.articles;
console.log('\n=== Catégories du kit (actif / passif / service) ===');
check('catégorie proposée d\'après la désignation : switch → actif, prise RJ45 → passif, pose et raccordement → service, caméra IP → actif, formation → service, câble → passif', M.categorieArticle('Switch 24 ports PoE') === 'active' && M.categorieArticle('Prise RJ45 catégorie 6A blindée') === 'passive' && M.categorieArticle('Pose et raccordement des prises') === 'service' && M.categorieArticle('Caméra IP dôme 4 MP') === 'active' && M.categorieArticle('Formation des utilisateurs') === 'service' && M.categorieArticle('Câble F/FTP catégorie 6A') === 'passive');
check('marges par défaut 8 / 15 / 20 %, coefficient PA 0,75, prix de vente = PA × coef × (1 + marge) ; sans coef : ancien calcul', M.MARGES_DEFAUT.active === 0.08 && M.MARGES_DEFAUT.service === 0.2 && M.COEF_PA_DEFAUT === 0.75 && M.prixVente(100, 0.08, 0.75) === 81 && M.prixVente(100, 0.3) === 130);

var arts = F.etudeComplete().bordereau.articles;
SO.bordereauXlsx({ ref: '00/TEST/2026', objet: 'Objet fictif', moa: 'MO fictif', estimation: 3480000, articles: arts, conformite: F.etudeComplete().conformite, sousDetail: ['1', '2'], marques: [{ imposee: 'TELEVES', equivalent: true }], assomptions: [{ hypothese: 'Réseau VDI réutilisé', motif: 'existant non décrit', article: 'CPS art. 46' }], notesBordereau: ['Régime de TVA relevé : 20 % (CPS art. 11)'] }).then(function (out) {
  var wb = new ExcelJS.Workbook();
  return wb.xlsx.load(out.buffer).then(function () { return { wb: wb, L: out.lignes }; });
}).then(function (o) {
  var ws = o.wb.getWorksheet('Bordereau'), L = o.L, wb = o.wb;
  console.log('\n=== Paramètres de pilotage et plages nommées ===');
  check('marges en B3-B5 (8 %, 15 %, 20 %), coef PA 0,75 en N3, taux de TVA 20 % en N5', ws.getCell('B3').value === 0.08 && ws.getCell('B4').value === 0.15 && ws.getCell('B5').value === 0.2 && ws.getCell('N3').value === 0.75 && ws.getCell('N5').value === 0.2, [ws.getCell('B3').value, ws.getCell('N3').value, ws.getCell('N5').value].join(' '));
  function plage(n) { var d = wb.definedNames.getRanges(n); return d && d.ranges && d.ranges[0] || ''; }
  check('plages nommées marge_active / marge_passive / marge_service / coef_pa / taux_tva / est_ttc', /\$B\$3$/.test(plage('marge_active')) && /\$B\$4$/.test(plage('marge_passive')) && /\$B\$5$/.test(plage('marge_service')) && /\$N\$3$/.test(plage('coef_pa')) && /\$N\$5$/.test(plage('taux_tva')) && new RegExp('\\$N\\$' + L.estimation + '$').test(plage('est_ttc')), [plage('marge_active'), plage('coef_pa'), plage('est_ttc')].join(' '));
  check('ligne 9 : marques imposées du CPS nommées', /Marques imposées par le CPS : TELEVES ou équivalent/.test(ws.getCell('A9').value));
  check('en-têtes A–N identiques au kit (N°, DÉSIGNATION, …, MARQUE, RÉFÉRENCE, PA HT, Cat., Marge %, BPU calculé, BPU override, BPU final, JUSTIFICATION, TOTAL HT) puis Origine du PA et Source', ws.getCell('E10').value === 'MARQUE' && /RÉFÉRENCE 100 % CONFORME/.test(ws.getCell('F10').value) && ws.getCell('G10').value === 'PA HT (MAD)' && ws.getCell('H10').value === 'Cat.' && ws.getCell('J10').value === 'BPU calculé' && ws.getCell('L10').value === 'BPU final' && /JUSTIFICATION/.test(ws.getCell('M10').value) && ws.getCell('N10').value === 'TOTAL HT (MAD)' && ws.getCell('O10').value === 'Origine du PA' && ws.getCell('P10').value === 'Source (DCE)');
  console.log('\n=== Formules vivantes par article ===');
  var lignesArt = [];
  for (var r = L.premiere; r <= L.derniere; r++) if (ws.getCell('A' + r).value != null && ws.getCell('A' + r).value !== '') lignesArt.push(r);
  check('3 lignes d\'articles écrites', lignesArt.length === 3, lignesArt.length);
  lignesArt.forEach(function (r) {
    var i = ws.getCell('I' + r).value, j = ws.getCell('J' + r).value, l = ws.getCell('L' + r).value, n = ws.getCell('N' + r).value, h = ws.getCell('H' + r).value;
    check('ligne ' + r + ' : marge = formule selon la catégorie (marge_active / marge_passive / marge_service)', i && i.formula === 'IF(H' + r + '="active",marge_active,IF(H' + r + '="passive",marge_passive,marge_service))', JSON.stringify(i));
    check('ligne ' + r + ' : BPU calculé = PA × coef_pa × (1 + marge)', j && j.formula === 'IF(G' + r + '="","",ROUND(G' + r + '*coef_pa*(1+I' + r + '),2))', JSON.stringify(j));
    check('ligne ' + r + ' : BPU final = override sinon calculé ; total = Qté × BPU final', l && l.formula === 'IF(K' + r + '<>"",K' + r + ',J' + r + ')' && n && n.formula === 'IF(L' + r + '="","",ROUND(D' + r + '*L' + r + ',2))', JSON.stringify([l, n]));
    check('ligne ' + r + ' : catégorie saisie (' + h + ') parmi actif / passif / service ; sans produit proposé, marque et référence « à compléter »', /^(active|passive|service)$/.test(h) && (ws.getCell('E' + r).value === 'Legrand' || /à compléter/.test(ws.getCell('E' + r).value)) && (/Legrand|Linkeo|LCS/.test(ws.getCell('F' + r).value) || /à compléter/.test(ws.getCell('F' + r).value)));
  });
  var baie = lignesArt.filter(function (r) { return /Baie/.test(ws.getCell('B' + r).value); })[0], prise = lignesArt.filter(function (r) { return /Prise/.test(ws.getCell('B' + r).value); })[0];
  check('kit : marque et référence du produit conforme écrites (Legrand, LCS³ 6A STP) et justification point par point en M', ws.getCell('E' + prise).value === 'Legrand' && /LCS³ 6A STP/.test(ws.getCell('F' + prise).value) && /catégorie 6A → cat\. 6A/.test(ws.getCell('M' + prise).value) && /exigence CPS \(CPS art\. 12\)/.test(ws.getCell('M' + prise).value));
  check('kit : PA du catalogue gardé pour la prise (85, origine catalogue) ; baie sans catalogue → PA estimé IA 9 800 en jaune, origine nommée « estimation IA ± 25 % … à remplacer par un devis »', ws.getCell('G' + prise).value === 85 && /conditions d\'achat/.test(ws.getCell('O' + prise).value) && ws.getCell('G' + baie).value === 9800 && ws.getCell('G' + baie).fill && ws.getCell('G' + baie).fill.fgColor && ws.getCell('G' + baie).fill.fgColor.argb === 'FFFDF1DC' && /estimation IA ± 25 % \(prix public moins 30 %\) — à remplacer par un devis/.test(ws.getCell('O' + baie).value), JSON.stringify([ws.getCell('G' + baie).value, ws.getCell('O' + baie).value]));
  var sansPa = lignesArt.filter(function (r) { return ws.getCell('O' + r).value === 'à consulter'; });
  check('kit : tous les articles ont un PA (catalogue pour la prise et le câble, estimation IA pour la baie) : aucun « à consulter »', sansPa.length === 0, JSON.stringify(sansPa));
  console.log('\n=== Totaux, écart à droite du TTC, comparaison MOA, récapitulatif ===');
  check('TOTAL HT = SUM des totaux (N)', ws.getCell('N' + L.ht).value.formula === 'SUM(N' + L.premiere + ':N' + L.derniere + ')');
  check('TVA = formule sur le HT et le taux nommé ; TTC = HT + TVA', ws.getCell('N' + L.tva).value.formula === 'ROUND(N' + L.ht + '*taux_tva,2)' && ws.getCell('N' + L.ttc).value.formula === 'N' + L.ht + '+N' + L.tva && ws.getCell('A' + L.ttc).value === 'TOTAL TTC');
  var p = ws.getCell('P' + L.ttc).value;
  check('à DROITE du TTC (même ligne) : libellé et formule de l\'écart (TTC − estimation) / estimation', /Écart avec l'estimation/.test(ws.getCell('O' + L.ttc).value) && p && p.formula === 'IF(N(est_ttc)>0,(N' + L.ttc + '-est_ttc)/est_ttc,"estimation absente")', JSON.stringify(p));
  check('estimation du maître d\'ouvrage TTC dans la cellule nommée est_ttc', ws.getCell('N' + L.estimation).value === 3480000);
  check('nombre de PA à confirmer = PA encore vides (formule qui suit la saisie)', /^SUMPRODUCT\(\(A\d+:A\d+<>""\)\*\(G\d+:G\d+=""\)\)$/.test((ws.getCell('P' + (L.ttc + 1)).value || {}).formula || ''));
  var st = ws.getCell('F' + (L.comparaison + 1)).value;
  check('comparaison : statut d\'admissibilité en formule (EXCESSIVE au-delà de +20 %, ANORMALEMENT BASSE sous -20 %, ADMISSIBLE sinon) sur le TTC', st && /EXCESSIVE/.test(st.formula) && /ANORMALEMENT BASSE/.test(st.formula) && /ADMISSIBLE/.test(st.formula) && ws.getCell('C' + (L.comparaison + 1)).value.formula === 'N' + L.ttc, JSON.stringify(st));
  check('zone admissible : plancher 0,8, cible 0,93, plafond 1,2 × estimation', /est_ttc\*0\.8/.test(ws.getCell('B' + (L.zone + 1)).value.formula) && /est_ttc\*0\.93/.test(ws.getCell('B' + (L.zone + 2)).value.formula) && /est_ttc\*1\.2/.test(ws.getCell('B' + (L.zone + 3)).value.formula));
  check('récapitulatif par catégorie : achat = SUMPRODUCT(cat × qté × PA × coef), vente = SUMPRODUCT(cat × total), total', /SUMPRODUCT\(\(H\d+:H\d+="active"\)\*D\d+:D\d+\*G\d+:G\d+\*coef_pa\)/.test(ws.getCell('B' + L.recap).value.formula) && /SUMPRODUCT\(\(H\d+:H\d+="service"\)\*N\d+:N\d+\)/.test(ws.getCell('C' + (L.recap + 2)).value.formula) && ws.getCell('A' + L.total).value === 'TOTAL');
  check('notes : coef, marges, override, catégorie, régime de TVA et hypothèse du dossier', /Coef PA \(N3\) : 0,75/.test(ws.getCell('A' + (L.notes + 2)).value) && /Régime de TVA relevé : 20 %/.test(ws.getCell('A' + (L.notes + 5)).value) && /Hypothèse à confirmer : Réseau VDI réutilisé/.test(ws.getCell('A' + (L.notes + 6)).value));
  var sy = wb.getWorksheet('Synthèse');
  check('synthèse : notre prix lu sur le TTC, écart lu sur la cellule d\'écart, statut lu sur la comparaison', sy.getCell('B4').value.formula === 'Bordereau!N' + L.ttc && sy.getCell('B5').value.formula === 'Bordereau!P' + L.ttc && sy.getCell('B6').value.formula === 'Bordereau!F' + (L.comparaison + 1));
  var sd = wb.getWorksheet('Sous-détail');
  check('sous-détail : BPU final lié au bordereau (formule), fourniture = PA × coef', /^Bordereau!L\d+$/.test((sd.getCell('F5').value || {}).formula || '') && /coef_pa/.test((sd.getCell('C5').value || {}).formula || ''), JSON.stringify(sd.getCell('F5').value));
  return SO.bordereauXlsx({ ref: 'X', objet: 'Y', moa: 'Z', estimation: null, tva: 0, articles: arts, sousDetail: [] });
}).then(function (out) {
  var wb = new ExcelJS.Workbook();
  return wb.xlsx.load(out.buffer).then(function () { var ws = wb.getWorksheet('Bordereau'), L = out.lignes; check('sans estimation : cellule à saisir nommée, taux de TVA 0 % (exonération) écrit dans le libellé', ws.getCell('N' + L.estimation).value === null && /à saisir/.test(ws.getCell('A' + L.estimation).value) && ws.getCell('N5').value === 0 && /exonération/.test(ws.getCell('A' + L.tva).value)); });
}).then(function () { fin(); }).catch(function (e) { check('classeur généré et relu', false, e.stack); fin(); });
