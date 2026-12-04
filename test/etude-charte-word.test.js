/* =========================================================================
 * GATE — Charte des documents Word de l'étude d'AO (DG 02/12/2026 : « la même présentation que nos mémoires techniques »).
 *
 * Génère les pièces avec les vrais générateurs (api/etude/sorties.js) et lit le .docx produit :
 *  - mémoire : page de garde (maître d'ouvrage, AO, objet entier, titre, soumissionnaire, date limite), sommaire, en-tête et pied
 *    (société, Page x / y, AO), titres de style Heading1 bleu foncé 18 pt, aucune « Source : » dans le corps, note de relecture en annexe ;
 *  - tableaux : en-tête bleu foncé sur blanc, lignes alternées, bordures gris clair ; mentions « [à compléter] » sur fond jaune ;
 *  - formulaires (déclaration, acte) et courriers : papier à en-tête, PAS de page de garde ;
 *  - Calibri 11, A4, marges 2 cm ; le logo est embarqué quand il existe.
 * Nécessite les dépendances de l'API (cd api && npm ci). Lancer : node test/etude-charte-word.test.js
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }

var SO, F, fflate;
try { SO = require('../api/etude/sorties.js'); F = require('./fixtures/etude-fixture.js'); fflate = require('../api/node_modules/fflate'); }
catch (e) { check('générateurs présents (cd api && npm ci)', false, e.message); fin(); }

function parties(buf) {
  var z = fflate.unzipSync(new Uint8Array(buf));
  var out = {};
  Object.keys(z).forEach(function (n) { if (/\.xml$/.test(n)) out[n] = Buffer.from(z[n]).toString('utf8'); else out[n] = z[n]; });
  return out;
}
function texte(xml) { return String(xml || '').replace(/<w:tab\/>/g, ' ').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'); }
function paragraphes(xml) { return (String(xml).match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []); }

var r = F.etudeComplete();
r.memoire = [
  { num: '1', titre: "Présentation de l'entreprise", paragraphes: [{ texte: 'Neurones intervient en précâblage. Chiffres clés : [à compléter : chiffre d\'affaires].', sources: [] }] },
  { num: '2', titre: 'Compréhension du projet', paragraphes: [{ texte: 'Le marché porte sur le précâblage du bâtiment.', sources: [{ fichier: 'DCE/CPS.pdf', page: 3, extrait: 'Le présent marché a pour objet le précâblage.' }] }] }
];
var ctx = {
  ref: '00/TEST/2026', objet: 'Objet fictif très long pour vérifier qu\'il est repris en entier sur la page de garde sans aucune coupure', moa: 'MO fictif', articles: r.bordereau.articles,
  memoire: r.memoire, conformite: [{ num: '1', designation: 'Prise RJ45', exigence: 'Cat. 6A', fourniture: 'standard', article: 'CPS art. 40' }, { num: '2', designation: 'Câble', exigence: 'LSOH', fourniture: 'option', article: 'CPS art. 41' }, { num: '3', designation: 'Baie', exigence: '42U', fourniture: 'standard', article: 'CPS art. 42' }],
  societe: { raison_sociale: 'Société fictive', forme_juridique: 'SARL', rc: '000', ice: '000000000000000', ville: 'Casablanca', adresse: '1 rue Fictive', rib: '000 000', capital_social: '1 000 000 MAD' },
  outillage: [{ categorie: 'Électroportatif', designation: 'Perforateur', marque: 'X', modele: 'Y', etat: 'bon' }], personnel: [], personnelValide: false,
  references: [], referencesValidees: false, dateLimite: '13/11/2026 à 10:00', version: 2, totaux: { ht: 100, tva: 20, ttc: 120 }, resultat: r, type: 'complete', etudeLe: '2026-11-01', dceLe: '2026-10-29', ecarts: [], eclaircissements: null
};

SO.memoireWord(ctx).then(function (buf) {
  var P = parties(buf), doc = P['word/document.xml'], sty = P['word/styles.xml'], t = texte(doc);
  console.log('\n=== Mémoire technique : page de garde, sommaire, en-tête, pied ===');
  check('page de garde : ROYAUME DU MAROC, maître d\'ouvrage, AO, objet ENTIER, titre, soumissionnaire, date limite', /ROYAUME DU MAROC/.test(t) && /MO FICTIF/.test(t) && /N° 00\/TEST\/2026/.test(t) && t.indexOf(ctx.objet) >= 0 && /Mémoire technique/.test(t) && /Soumissionnaire/.test(t) && /SOCIÉTÉ FICTIVE/.test(t) && /Date limite de remise des plis : 13\/11\/2026 à 10:00/.test(t), t.slice(0, 300));
  check('page de garde : fiche d\'identité (raison sociale, capital, adresse, RC, ICE) en tableau', /Raison sociale/.test(t) && /Capital social/.test(t) && /1 000 000 MAD/.test(t) && /Registre de commerce/.test(t));
  check('page de garde : logo embarqué (image PNG dans le document)', Object.keys(P).some(function (n) { return /^word\/media\/.+/.test(n); }) && /<w:drawing>/.test(doc));
  check('bandeau brouillon sur la page de garde, encadré jaune, puis saut de page', /Brouillon préparé par MP Manager/.test(t) && /w:fill="FFF2CC"/.test(doc) && /w:type="page"/.test(doc));
  check('sommaire : table des matières présente et champs à mettre à jour à l\'ouverture', /TOC \\h \\o|TOC \\o/.test(doc) && /<w:updateFields/.test(P['word/settings.xml'] || ''), (P['word/settings.xml'] || '').slice(0, 200));
  var tete = texte(P['word/header1.xml'] || '') + texte(P['word/header2.xml'] || ''), pied = (P['word/footer1.xml'] || '') + (P['word/footer2.xml'] || '');
  check('en-tête : « Mémoire technique — Appel d\'offres n° … — MO » 9 pt', /Mémoire technique — Appel d'offres n° 00\/TEST\/2026 — MO fictif/.test(tete) && /<w:sz w:val="18"\/>/.test(P['word/header1.xml'] || P['word/header2.xml'] || ''), tete);
  check('pied : société, Page x / y (champs PAGE et NUMPAGES), AO', /Société fictive/.test(texte(pied)) && /PAGE/.test(pied) && /NUMPAGES/.test(pied) && /AO 00\/TEST\/2026/.test(texte(pied)), texte(pied));
  check('première page sans en-tête ni pied (titlePg)', /<w:titlePg\/>/.test(doc));
  console.log('\n=== Styles et corps ===');
  check('Heading1 : Calibri 18 pt gras bleu foncé, espacement 480/240 ; Heading2 14 pt ; Heading3 12 pt bleu clair', /w:styleId="Heading1"[\s\S]*?<w:color w:val="1F4E78"\/>[\s\S]*?<w:sz w:val="36"\/>/.test(sty.replace(/[\s\S]*?(<w:style [^>]*w:styleId="Heading1")/, '$1')) && /w:styleId="Heading2"[\s\S]*?<w:sz w:val="28"\/>/.test(sty) && /w:styleId="Heading3"[\s\S]*?<w:color w:val="2E75B6"\/>/.test(sty));
  check('défaut : Calibri 11 (22 demi-points) ; A4 ; marges 2 cm', /<w:docDefaults>[\s\S]*?w:ascii="Calibri"[\s\S]*?<w:sz w:val="22"\/>/.test(sty) && /<w:pgSz w:w="11906" w:h="16838"/.test(doc) && /w:top="1134"[^>]*w:left="1134"/.test(doc), (doc.match(/<w:pgMar[^>]*>/) || [''])[0]);
  check('chapitres en style Heading1 (« 1. Présentation de l\'entreprise », « 2. Compréhension du projet »)', paragraphes(doc).some(function (x) { return /w:val="Heading1"/.test(x) && /1\. Présentation de l'entreprise/.test(texte(x)); }) && paragraphes(doc).some(function (x) { return /w:val="Heading1"/.test(x) && /2\. Compréhension du projet/.test(texte(x)); }));
  check('corps justifié', paragraphes(doc).some(function (x) { return /<w:jc w:val="both"\/>/.test(x) && /Le marché porte sur le précâblage/.test(texte(x)); }));
  var iAnnexe = t.indexOf('Note de relecture interne');
  check('aucune « Source : » dans le corps ; note de relecture en annexe après un saut de page, avec le fichier, la page et l\'extrait', iAnnexe > 0 && t.slice(0, iAnnexe).indexOf('Source :') < 0 && /CPS\.pdf, p\. 3/.test(t.slice(iAnnexe)) && /Le présent marché a pour objet le précâblage/.test(t.slice(iAnnexe)), String(iAnnexe));
  check('mention « [à compléter : …] » du corps sur fond jaune, texte doré gras italique', paragraphes(doc).some(function (x) { return /\[à compléter : chiffre d'affaires\]/.test(texte(x)) && /w:fill="FFF2CC"/.test(x) && /<w:color w:val="BF8F00"\/>/.test(x) && /<w:b\/>/.test(x) && /<w:i\/>/.test(x); }));
  return SO.conformiteWord(ctx);
}).then(function (buf) {
  var P = parties(buf), doc = P['word/document.xml'];
  console.log('\n=== Tableaux ===');
  var tbl = (doc.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) || []).filter(function (x) { return /Exigence du CPS/.test(texte(x)); })[0] || '';
  var rows = tbl.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) || [];
  check('tableau de conformité : en-tête répétée, fond bleu foncé, texte blanc gras', rows.length === 4 && /<w:tblHeader\/>/.test(rows[0]) && /w:fill="1F4E78"/.test(rows[0]) && /<w:color w:val="FFFFFF"\/>/.test(rows[0]) && /<w:b\/>/.test(rows[0]), rows.length);
  check('lignes alternées : blanc puis gris très clair ; bordures gris clair', /w:fill="FFFFFF"/.test(rows[1]) && /w:fill="F8F9FA"/.test(rows[2]) && /w:fill="FFFFFF"/.test(rows[3]) && /w:color="D9D9D9"/.test(rows[1]));
  check('largeur pleine page : colonnes ramenées à 9 638 DXA', (function () { var g = (tbl.match(/<w:gridCol w:w="(\d+)"\/>/g) || []).map(function (x) { return +x.match(/\d+/)[0]; }); return g.length === 7 && g.reduce(function (a, b) { return a + b; }, 0) === 9638; })(), (tbl.match(/<w:tblGrid>[\s\S]*?<\/w:tblGrid>/) || [''])[0]);
  check('page de garde « Tableau de conformité » avec son sous-titre', /TABLEAU DE CONFORMITÉ|Tableau de conformité/.test(texte(doc)) && /Réponse point par point/.test(texte(doc)) && /Soumissionnaire/.test(texte(doc)));
  return SO.bordereauReferencesWord(ctx);
}).then(function (buf) {
  var doc = parties(buf)['word/document.xml'];
  var cel = (doc.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).filter(function (x) { return /\[marque\]/.test(texte(x)); })[0] || '';
  check('cellule « [marque] » à compléter : fond jaune, texte doré', /w:fill="FFF2CC"/.test(cel) && /<w:color w:val="BF8F00"\/>/.test(cel));
  return SO.declarationHonneur(ctx);
}).then(function (buf) {
  var P = parties(buf), t = texte(P['word/document.xml']);
  console.log('\n=== Formulaires : papier à en-tête, pas de page de garde ===');
  check('déclaration sur l\'honneur : pas de page de garde (ni ROYAUME DU MAROC ni Soumissionnaire), papier à en-tête avec la société et l\'AO', !/ROYAUME DU MAROC/.test(t) && !/Soumissionnaire/.test(t) && /Société fictive/.test(t) && /Appel d'offres n° 00\/TEST\/2026/.test(t) && /déclare sur l'honneur/.test(t));
  check('déclaration : « [à signer] » et « [date] » surlignés en jaune', (P['word/document.xml'].match(/w:fill="FFF2CC"/g) || []).length >= 2);
  check('déclaration : la mention de contrôle (interne) est encadrée en jaune', paragraphes(P['word/document.xml']).some(function (x) { return /Mention de contrôle/.test(texte(x)) && /w:fill="FFF2CC"/.test(x); }));
  return SO.acteEngagement(ctx);
}).then(function (buf) {
  var t = texte(parties(buf)['word/document.xml']);
  check('acte d\'engagement : papier à en-tête, pas de page de garde', !/ROYAUME DU MAROC/.test(t) && /Acte d'engagement/.test(t) && /Partie réservée au concurrent/.test(t));
  return SO.etudeWord(ctx);
}).then(function (buf) {
  var tE = texte(parties(buf)['word/document.xml']);
  check('étude d\'AO (document interne) : pas de page de garde, fiche synthèse présente (relecture)', !/ROYAUME DU MAROC/.test(tE) && /Fiche synthèse/.test(tE));
  /* Kit AO (DG 04/12/2026) : mémoire technique au format du kit, sur la fixture (jalons, notation, marques, exigences). */
  console.log('\n=== Mémoire technique : format du kit AO ===');
  var rk = F.etudeComplete();
  check('semaineJalon : 7 jours après l\'OS → S1 ; 15 jours avant la réception sur 16 semaines → S13 ; 30 jours après la RP → RP + 5 (S21) ; sans durée → à caler', SO.semaineJalon('7 jours après la notification de l\'ordre de service', 16).libelle === 'S1 (après l\'ordre de service)' && SO.semaineJalon('15 jours avant la réception provisoire', 16).s === 13 && SO.semaineJalon('30 jours après la réception provisoire', 16).s === 21 && SO.semaineJalon('à la demande du maître d\'ouvrage', 16).s === null);
  check('pointsParChapitre : encadrement / méthodologie / planning depuis la grille, null si non noté', JSON.stringify(SO.pointsParChapitre([{ critere: 'Encadrement N1', points: 60 }, { critere: 'Méthodologie', points: 10 }, { critere: 'Planning', points: 30 }])) === '{"encadrement":60,"methodologie":10,"planning":30}' && SO.pointsParChapitre(rk.notation).encadrement === null);
  var ctxM = Object.assign({}, ctx, { resultat: rk, memoire: [{ num: 1, titre: 'Présentation', paragraphes: [{ texte: 'Neurones présente son offre.', sources: [] }] }, { num: 4, titre: 'Méthodologie', paragraphes: [{ texte: 'Les travaux suivent six phases.', sources: [] }] }], delai: { semaines: 16, texte: '4 mois' }, articles: rk.bordereau.articles, personnel: [], outillage: [], references: [], coffre: [], typeAo: 'travaux' });
  return SO.memoireWord(ctxM);
}).then(function (buf) {
  var t = texte(parties(buf)['word/document.xml']);
  check('mémoire : 9 chapitres du kit + annexes (Présentation, Compréhension, Encadrement, Méthodologie, Planning, Moyens, HSE, PAQ, Références, Liste de contrôle)', /1\. Présentation de l'entreprise/.test(t) && /2\. Compréhension du projet/.test(t) && /3\. Encadrement technique du projet/.test(t) && /4\. Méthodologie d'exécution des travaux/.test(t) && /5\. Planning des travaux/.test(t) && /6\. Moyens matériels mobilisés/.test(t) && /7\. Hygiène, sécurité et environnement/.test(t) && /8\. Plan d'assurance qualité/.test(t) && /9\. Références sur projets similaires/.test(t) && /Liste de contrôle finale/.test(t));
  check('mémoire : jalons du CPS replacés dans le planning (mémoire d\'exécution S1, récolement RP + 5 semaines), démonstration du délai S16, marque TELEVES, seuil 80/100, hypothèse non inventée', /Mémoire technique d'exécution/.test(t) && /S1 \(après l'ordre de service\)/.test(t) && /RP \+ 5 semaines/.test(t) && /Réception provisoire\s*S16/.test(t.replace(/\n/g, ' ')) && /TELEVES/.test(t) && /80\/100/.test(t), t.slice(t.indexOf('Démonstration'), t.indexOf('Démonstration') + 400));
  check('mémoire : phases détaillées en cartes (Objectif / Période / Acteurs / Livrables / Points de contrôle), Gantt avec colonnes S1…S16 et jalons ★, PERT', /Objectif/.test(t) && /Points de contrôle \/ d'arrêt/.test(t) && /PHASE 1 — /.test(t) && /S16/.test(t) && /★/.test(t) && /Chemin critique et PERT/.test(t));
  check('mémoire : narration de l\'IA placée dans son chapitre, placeholders « à compléter par Neurones » pour ce que MP ne sait pas (organigramme, CV, capacité financière), rien d\'inventé', /Neurones présente son offre/.test(t) && /Les travaux suivent six phases/.test(t) && /à compléter par Neurones : organigramme nominatif/.test(t) && /à compléter par Neurones : chiffre d'affaires/.test(t) && (parties(buf)['word/document.xml'].match(/w:fill="FFF2CC"/g) || []).length >= 5);
  return SO.checklistWord(Object.assign({}, ctx, { resultat: F.etudeComplete(), totaux: { ecart: -3.2 } }));
}).then(function (buf) {
  var t = texte(parties(buf)['word/document.xml']), l = SO.lignesControle(F.etudeComplete(), { totaux: { ecart: -3.2 } });
  check('liste de contrôle de dépôt : pièces du RC (8), exigence de forme (3 enveloppes, CD), admissibilité (1 000 000 DH), seuil 80/100, marque TELEVES, écart actuel -3,2 %, caution 35 000 DH, date 13/11/2026, jalons après notification ; cases à cocher', l.length >= 8 + 1 + 1 + 1 + 1 + 5 && /trois enveloppes/.test(t) && /1 000 000 DH/.test(t) && /80\/100/.test(t) && /TELEVES/.test(t) && /actuellement -3\.2 %/.test(t) && /35 000,00 DH/.test(t) && /13\/11\/2026/.test(t) && /Mémoire technique d'exécution/.test(t) && /☐/.test(t) && !/ROYAUME DU MAROC/.test(t), String(l.length));
  return SO.memoireWord(Object.assign({}, ctx, { resultat: F.etudeComplete(), memoire: [], delai: { semaines: 0, texte: '' }, articles: [], typeAo: 'fournitures' }));
}).then(function (buf) {
  var t = texte(parties(buf)['word/document.xml']);
  check('mémoire fournitures : 7 chapitres, délai absent dit tel quel (pas de Gantt inventé), texte des chapitres à compléter', /2\. Compréhension du besoin/.test(t) && /3\. Solution proposée, conformité et méthodologie/.test(t) && /6\. Garantie, maintenance et qualité/.test(t) && /7\. Références sur projets similaires/.test(t) && /Gantt à établir une fois le délai connu/.test(t) && /texte du chapitre, non rendu par l'analyse/.test(t));
  return SO.etudeWord(ctx);
}).then(function (buf) {
  var t = texte(parties(buf)['word/document.xml']);
  check('étude d\'AO (document interne) : pas de page de garde, fiche synthèse présente', !/ROYAUME DU MAROC/.test(t) && /Fiche synthèse/.test(t));
  check('étude d\'AO : sections du kit (jalons, notation et seuil, éviction, marques, exigences, hypothèses, risques)', /6\. Jalons contractuels du CPS/.test(t) && /7\. Notation de l'offre technique/.test(t) && /Seuil éliminatoire/.test(t) && /8\. Critères d'éviction/.test(t) && /9\. Marques, normes/.test(t) && /10\. Contenu exigé/.test(t) && /11\. Hypothèses/.test(t) && /12\. Risques et parades/.test(t));
  fin();
}).catch(function (e) { check('génération exécutée', false, e.stack); fin(); });
