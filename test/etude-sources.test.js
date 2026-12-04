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
fin();
