/* =========================================================================
 * GATE — Étude d'AO : toute donnée affichée a une SOURCE ou la mention « à vérifier ».
 *
 * Exécute la lecture réelle de la réponse (lignes + citations de l'API) puis le RENDU de
 * l'écran (MPEtudeUI.htmlEtude) sur une fixture synthétique. Vérifie :
 *  - une donnée citée garde l'extrait exact et sa page (index de caractère → page) ;
 *  - une donnée sans citation sort « à vérifier », jamais comme une donnée sûre ;
 *  - chaque fait, clause, pièce, condition, question, article affiché porte un bouton source ;
 *  - une clause absente est signalée « absent du dossier : à vérifier » ;
 *  - la date des éclaircissements, calculée, est toujours « à vérifier ».
 * Lancer : node test/etude-sources.test.js   (exit 0 = vert, 1 = rouge)
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }

var M, U, F;
try { M = require('../public/etude-calc.js'); U = require('../public/etude-ui.js'); F = require('./fixtures/etude-fixture.js'); }
catch (e) { check('modules de l\'étude présents (public/etude-calc.js, public/etude-ui.js)', false, e.message); fin(); }

console.log('\n=== Lecture de la réponse : lignes + citations ===');
var lignes = M.lireLignes(F.BLOCS, F.DOCS);
var r = M.construireResultat(lignes);
var cp = r.faits.caution_provisoire;
check('caution provisoire lue', cp && cp.valeur === '35 000,00 DH', JSON.stringify(cp && cp.valeur));
check('caution provisoire : extrait EXACT du RC', cp && cp.sources[0] && cp.sources[0].extrait === 'Le montant du cautionnement provisoire est fixé à trente-cinq mille dirhams (35 000,00 DH).');
check('caution provisoire : page 1 du RC (index de caractère → page)', cp && cp.sources[0].page === 1 && cp.sources[0].classe === 'rc', JSON.stringify(cp && cp.sources[0]));
check('éclaircissements : page 2 du RC', r.faits.eclaircissements.sources[0].page === 2);
check('pénalités : page 2 du CPS', r.clauses.filter(function (c) { return c.cle === 'penalites'; })[0].sources[0].page === 2);
check('contexte autour de l\'extrait conservé (avant / après)', typeof cp.sources[0].avant === 'string' && cp.sources[0].avant.indexOf('Article 5') >= 0);
var q = r.faits.qualification;
check('qualification : donnée SANS citation', q && q.sources.length === 0);
check('qualification : état « à vérifier »', M.etatSource(q).etat === 'a_verifier' && /à vérifier/.test(M.etatSource(q).libelle));
check('citation à extrait vide ignorée (pas de fausse source)', M.sourceDeCitation({ type: 'char_location', cited_text: '  ', document_index: 0, start_char_index: 0, end_char_index: 1 }, F.DOCS) === null);
check('citation vers un document inexistant ignorée', M.sourceDeCitation({ type: 'char_location', cited_text: 'x', document_index: 9, start_char_index: 0, end_char_index: 1 }, F.DOCS) === null);
var abs = r.clauses.filter(function (c) { return c.cle === 'delai_paiement'; })[0];
check('clause absente : marquée absente', abs && abs.absent === true);
check('clause absente : « Absent du dossier : à vérifier »', /^Absent du dossier : à vérifier/.test(M.etatSource(abs).libelle));
check('clause jamais mentionnée (assurances) ajoutée comme absente', r.clauses.some(function (c) { return c.cle === 'assurances' && c.absent; }));
check('8 pièces du RC relevées', r.pieces.length === 8, r.pieces.length);
console.log('\n=== Kit AO (DG 04/12/2026) : jalons, notation, seuil, éviction, marques, exigences, hypothèses, risques ===');
check('2 jalons CPS lus : échéance, article, sanction (ABSENT → null ; « retenue de 1 % » gardée), extrait exact cité', r.jalons.length === 2 && r.jalons[0].sanction === null && r.jalons[1].sanction === 'retenue de 1 %' && r.jalons[1].article === 'CPS art. 39' && /trente \(30\) jours/.test(r.jalons[1].sources[0].extrait), JSON.stringify(r.jalons));
check('notation : 3 critères, 25 + 25 + 50 = 100 points, seuil « 80/100 » cité', r.notation.length === 3 && M.totalNotation(r.notation) === 100 && r.seuil && /80\/100/.test(r.seuil.valeur) && r.seuil.sources.length === 1, JSON.stringify(r.seuil));
check('éviction : référence depuis 2020, 1 000 000 DH, RC art. 10', r.eviction.length === 1 && /1 000 000 DH/.test(r.eviction[0].exigence) && r.eviction[0].article === 'RC art. 10');
check('marque imposée TELEVES avec « ou équivalent » admis', r.marques.length === 1 && r.marques[0].imposee === 'TELEVES' && r.marques[0].equivalent === true && /ou équivalent » admis/.test(M.libelleEquivalent(r.marques[0])));
check('exigence de forme (trois enveloppes, CD), hypothèse, risque typé EVICTION', r.exigences.length === 1 && r.assomptions.length === 1 && r.risques.length === 1 && r.risques[0].type === 'EVICTION' && M.RISQUE_TYPES.EVICTION === 'Éviction');
check('validité des offres : fait lu avec sa source, clé présente dans FAITS', r.faits.validite_offres && r.faits.validite_offres.sources.length === 1 && M.FAITS.some(function (f) { return f.cle === 'validite_offres'; }) && M.FAITS.some(function (f) { return f.cle === 'tva'; }));
var cf = M.construireResultat([{ type: 'CONF', champs: ['5', 'Switch 24 ports PoE+ 370 W, 4 SFP+', 'Conforme', 'STANDARD', 'CPS art. 20', 'Cisco', 'Catalyst C1300-24P-4X', '18 500', 'tarif distributeur Maroc', 'PoE+ 370 W → 370 W ; 4 SFP+ → 4 × 10G'], sources: [] }, { type: 'CONF', champs: ['6', 'Pose', 'Conforme', 'STANDARD', '-', 'Neurones', 'main d\'œuvre', 'ABSENT', 'quantité de prises non précisée'], sources: [] }], { clauses: false }).conformite;
check('CONF à dix champs : marque, référence, PA estimé en nombre (18 500 → 18500), base, justification ; ABSENT → PA null avec le motif gardé', cf[0].marque === 'Cisco' && cf[0].reference === 'Catalyst C1300-24P-4X' && cf[0].pa_estime === 18500 && cf[0].base_pa === 'tarif distributeur Maroc' && /370 W/.test(cf[0].justification) && cf[1].pa_estime === null && /ABSENT — quantité de prises/.test(cf[1].base_pa), JSON.stringify(cf));
var arts5 = [{ num: '5', pa: 17000, pa_origine: 'catalogue' }, { num: '6', pa: null }, { num: '7', pa: null }];
M.appliquerConformite(arts5, cf);
check('appliquerConformite : catalogue prime (17 000 gardé, source catalogue, PA IA mémorisé), sans catalogue → PA estimé IA nommé ; ABSENT → origine « IA sans estimation » ; article sans ligne CONF intact', arts5[0].pa === 17000 && arts5[0].pa_source === 'catalogue' && arts5[0].pa_ia === 18500 && arts5[0].marque === 'Cisco' && arts5[1].pa === null && /IA sans estimation : ABSENT/.test(arts5[1].pa_origine) && arts5[2].pa === null && !arts5[2].marque);
var CLj = require('../api/etude/claude.js');
var reqs = CLj.requetesEtude([{ origine: 'dce', fichier: 'x/RC.pdf', classe: 'rc', texte: 'RC', lecture: 'texte' }], 'complete', { articles: Array.from({ length: 95 }, function (_, i) { return { num: String(i + 1), designation: 'Article ' + (i + 1) }; }) }).requetes;
check('requêtes : 95 articles → 3 paquets de conformité (conformite, conformite_2, conformite_3), consigne à dix champs avec marque, référence, PA estimé et justification', reqs.filter(function (q) { return /^conformite/.test(q.custom_id); }).map(function (q) { return q.custom_id; }).join(',') === 'conformite,conformite_2,conformite_3' && CLj.CONF_PAR_PAQUET === 40 && /DIX champs/.test(reqs[2].params.messages[0].content.slice(-1)[0].text) && /conforme à 100 %/.test(reqs[2].params.messages[0].content.slice(-1)[0].text) && /journées × taux/.test(reqs[2].params.messages[0].content.slice(-1)[0].text), reqs.map(function (q) { return q.custom_id; }).join(','));
check('type de risque inconnu ramené à TECHNIQUE, notation non chiffrée gardée en texte', M.construireResultat([{ type: 'RISQUE', champs: ['AUTRE', 'x', 'y', 'z'], sources: [] }, { type: 'NOTATION', champs: ['c', 'selon barème', 'b', 'a'], sources: [] }], { clauses: false }).risques[0].type === 'TECHNIQUE' && M.construireResultat([{ type: 'NOTATION', champs: ['c', 'selon barème', 'b', 'a'], sources: [] }], { clauses: false }).notation[0].points === null);

console.log('\n=== Écran rendu : chaque donnée a son bouton source ===');
var d = F.reponseApi();
var out = U.htmlEtude(d, { onglet: 'etude' }, Date.parse('2026-11-01T09:00:00Z'));
var html = out.html;
function blocs(attr) { var re = new RegExp('<(div|tr|li)[^>]*' + attr + '="[^"]*"[^>]*>', 'g'), m, res = []; while ((m = re.exec(html))) { var deb = m.index, tag = m[1], prof = 0, i = deb; var reT = new RegExp('<' + tag + '[ >]|</' + tag + '>', 'g'); reT.lastIndex = deb; var t; while ((t = reT.exec(html))) { if (t[0].charAt(1) === '/') { prof--; if (prof === 0) { res.push(html.slice(deb, t.index + t[0].length)); break; } } else prof++; } } return res; }
['data-fait', 'data-clause', 'data-piece', 'data-item', 'data-question', 'data-jalon', 'data-notation', 'data-eviction', 'data-marque', 'data-exigence', 'data-assomption', 'data-risque'].forEach(function (a) {
  var bs = blocs(a);
  check(a + ' : au moins un élément rendu', bs.length > 0, bs.length);
  var sans = bs.filter(function (b) { return b.indexOf('data-src=') < 0; });
  check(a + ' : TOUS portent un bouton source (' + bs.length + ')', sans.length === 0, sans[0] && sans[0].slice(0, 160));
});
check('écran : carte « Ce que le dossier impose » avec le total de notation et le seuil cité', /data-section="kit"/.test(html) && /100 points/.test(html) && /data-seuil="1"/.test(html) && /80\/100/.test(html));
check('écran : pré-étude sans la carte kit', !/data-section="kit"/.test(U.htmlEtude(F.reponseApi({ pre: true }), { onglet: 'etude' }, Date.parse('2026-11-01T09:00:00Z')).html) || F.reponseApi({ pre: true }).courante.type !== 'pre');
var reg = out.reg.items;
var faux = reg.filter(function (x) { return x.etat.etat === 'source' && !(x.item.sources && x.item.sources[0] && x.item.sources[0].extrait); });
check('aucun bouton « source » sans extrait exact derrière', faux.length === 0, faux.length);
var btnQ = blocs('data-fait').filter(function (b) { return b.indexOf('data-fait="qualification"') >= 0; })[0] || '';
check('qualification affichée avec « à vérifier » (bouton warn)', /class="et-src warn"[^>]*data-averifier="1">à vérifier/.test(btnQ), btnQ.slice(0, 300));
var btnCp = blocs('data-fait').filter(function (b) { return b.indexOf('data-fait="caution_provisoire"') >= 0; })[0] || '';
check('caution : document cité et page d\'abord, puis l\'article (« RC, p. 1 · RC art. 5 »)', btnCp.indexOf('RC, p. 1 · RC art. 5') >= 0, btnCp.slice(0, 300));
var ecl = blocs('data-fait').filter(function (b) { return b.indexOf('data-fait="eclaircissements"') >= 0; })[0] || '';
check('éclaircissements : date calculée affichée', /data-calcule="1">Jusqu'au 05\/11\/2026/.test(ecl), ecl.slice(0, 400));
check('éclaircissements : date calculée « à vérifier »', /à vérifier : date calculée/.test(ecl));
var art = U.htmlEtude(d, { onglet: 'bordereau' }, Date.parse('2026-11-01T09:00:00Z')).html;
var nArt = (art.match(/<tr data-article=/g) || []).length;
var nArtSrc = (art.match(/<tr data-article="[^"]*">(?:(?!<\/tr>).)*data-src=/g) || []).length;
check('bordereau : 3 articles rendus, tous avec leur source (feuille, ligne)', nArt === 3 && nArtSrc === 3, nArt + ' / ' + nArtSrc);
check('bordereau : source tableur nommée « feuille BPDE, ligne N »', /feuille BPDE, ligne 5/.test(art));
var sel = U.htmlEtude(d, { onglet: 'etude', sel: 1 }).html;
check('panneau source : extrait exact surligné (<mark>)', /<mark>[^<]*cautionnement provisoire est fixé[^<]*<\/mark>/.test(sel) || /<mark>[^<]*pénalité journalière[^<]*<\/mark>/.test(sel), (sel.match(/<mark>[^<]*<\/mark>/) || [''])[0]);
console.log('\n=== Paramètres : consommation de MP seule, en jetons ===');
var hp = U.htmlParams({ params: { seuil_pre_etude: 50, plafond_etude_usd: 3, plafond_mois_usd: 40, modele: 'claude-opus-5-5' }, mois: '2026-11', conso_mois_usd: 2.63, cle_configuree: true, scores: [],
  etudes_mois: [{ ref: '42/2026', type: 'complete', version: 1, statut: 'prete', cout_usd: 1.95, duree_s: 222, usage: { input_tokens: 512340, output_tokens: 61200 } }, { ref: '07/2026/UMP', type: 'complete', version: 1, statut: 'prete', cout_usd: 0.68, duree_s: 218, usage: { input_tokens: 180000, output_tokens: 32000 } }] }, true);
check('paramètres : consommation dite « de MP seule »', /Consommation de MP seule/.test(hp), hp.slice(0, 300));
check('paramètres : jetons du mois totalisés (entrée, sortie)', hp.indexOf('692 340 jetons en entrée') >= 0 && hp.indexOf('93 200 en sortie') >= 0, (hp.match(/Consommation[^<]*<\/b>[^<]*/) || [''])[0]);
check('paramètres : jetons par étude dans la liste', hp.indexOf('<td class="n">512 340</td><td class="n">61 200</td>') >= 0);
check('paramètres : étude sans relevé de jetons dite « non relevé », pas un tiret', U.htmlParams({ params: {}, etudes_mois: [{ ref: 'X', version: 1, statut: 'prete' }] }, false).indexOf('<td class="n">non relevé</td>') >= 0);
/* Kit AO (DG 05/12/2026, étude Kénitra v3) : « BR de PR.xlsx » classé « autres » par son nom → l'étude partait sans marques ni PA. */
console.log('\n=== Bordereau tableur : par le nom, sinon par le contenu ===');
check('« BR de PR.xlsx » et « BR.xlsx » : bordereau par le nom ; « ANNEXE.xlsx » : autres ; bordereau des marques : autres', M.classerFichier('A.O.O N°40-2026/BR de PR.xlsx').classe === 'bordereau' && M.classerFichier('X/BR.xlsx').classe === 'bordereau' && M.classerFichier('A.O.O N°40-2026/ANNEXE.xlsx').classe === 'autres' && M.classerFichier('X/Bordereau des marques.xlsx').classe === 'autres', M.classerFichier('A.O.O N°40-2026/BR de PR.xlsx').classe);
var feuilleBR = [{ nom: 'Bordereau des Prix', lignes: [['ROYAUME DU MAROC'], ['APPEL D\'OFFRES N° 40/2026'], ['N°', 'Désignation', 'Unité', 'Quantité', 'PU', 'Total'], ['', 'A — COURANTS FORTS'], ['1', 'Transformateur 630 kVA', 'u', 2], ['2', 'Câble U1000 R2V 4x35', 'ml', 500], ['3', 'Baie 42U', 'u', 1], ['', 'TOTAL HT', '', '', '', 0]] }];
var feuilleAnnexe = [{ nom: 'Feuil1', lignes: [['Pièce', 'Désignation', 'Quantité'], ['1', 'Plan RDC', 1], ['2', 'Plan MEZZ', 1]] }];
var tb = M.tableurBordereau([{ fichier: 'A/ANNEXE.xlsx', classe: 'autres', feuilles: feuilleAnnexe }, { fichier: 'A/Fichier.xlsx', classe: 'autres', feuilles: feuilleBR }, { fichier: 'A/RC.pdf', classe: 'rc', feuilles: null }]);
check('tableur non reconnu par son nom mais à en-tête Désignation / Quantité et 3 articles : retenu PAR LE CONTENU, motif écrit ; annexe à 2 lignes écartée', tb && tb.fichier === 'A/Fichier.xlsx' && tb.articles.length === 3 && tb.par_nom === false && /reconnu par son contenu : 3 articles/.test(tb.motif) && tb.articles[0].section === 'A — COURANTS FORTS', JSON.stringify(tb && { f: tb.fichier, n: tb.articles.length, m: tb.motif }));
var tb2 = M.tableurBordereau([{ fichier: 'A/Fichier.xlsx', classe: 'autres', feuilles: feuilleBR }, { fichier: 'A/BPDE.xlsx', classe: 'bordereau', feuilles: [{ nom: 'BPDE', lignes: [['N°', 'Désignation', 'U', 'Qté'], ['1', 'Switch', 'u', 2]] }] }]);
check('un fichier classé bordereau PAR SON NOM gagne sur un tableur reconnu par le contenu, même avec moins d\'articles', tb2.fichier === 'A/BPDE.xlsx' && tb2.par_nom === true && tb2.articles.length === 1, JSON.stringify(tb2 && tb2.fichier));
check('aucun tableur à articles : null (les articles viendront de l\'analyse)', M.tableurBordereau([{ fichier: 'A/ANNEXE.xlsx', classe: 'autres', feuilles: feuilleAnnexe }]) === null && M.tableurBordereau([]) === null);

console.log('\n=== Lecture d\'un PDF : OCR dès 30 % de pages numérisées, au moins une (DG 06/12/2026 : avis d\'une page jamais lu) ===');
var DCEm = require('../api/etude/dce.js');
check('1 page numérisée sur 1 → ocr (avant : « texte », 15 caractères, jamais lu)', DCEm.lectureDe(1, 1) === 'ocr');
check('1 page numérisée sur 3 → ocr ; 0 sur 3 → texte', DCEm.lectureDe(1, 3) === 'ocr' && DCEm.lectureDe(0, 3) === 'texte');
check('164 pages : 49 numérisées → texte (30 % = 50), 50 → ocr', DCEm.lectureDe(49, 164) === 'texte' && DCEm.lectureDe(50, 164) === 'ocr');
check('contexte du dialogue : caractères extraits par fichier, image sans texte NOMMÉE', /\| 1 \| 15 \(image ou page vide : texte non lisible\)/.test(M.contexteDialogue({ ref: 'x', dce: { fichiers: [{ fichier: 'A/Avis.pdf', classe: 'avis', lecture: 'texte', pages_total: 1, caracteres: 15 }] } }, null, 'x').texte));

fin();
