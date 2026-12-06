/* =========================================================================
 * GATE — Aperçu des pièces rédigées dans MP (DG 06/12/2026 : « dans les documents de l'étude je puisse ouvrir et vérifier un
 * document rédigé »).
 *
 * Exécute la conversion réelle (api/etude/apercu.js) sur des pièces Word RÉELLEMENT générées par sorties.js (fixture synthétique),
 * et la réponse de la route (routes.js → reponseFichier) : aucun réseau, aucune dépendance nouvelle (fflate déjà présent).
 *  - le texte du Word se retrouve dans l'aperçu (titres, paragraphes, tableaux avec en-tête, gras), sans balise XML brute ;
 *  - chaque mention « [à compléter …] » ressort en <mark> ; le texte est échappé (jamais de HTML venu du contenu) ;
 *  - ce qui n'est pas rendu est NOMMÉ (§7) : mise en page, logo, sommaire ; sauts de page marqués ;
 *  - route : format=html → JSON { nom, html, stats, avertissements } pour un Word ; 415 nommé pour un Excel ; inline=1 → PDF
 *    affiché ; sinon téléchargement (attachment) inchangé ;
 *  - module partagé : FORMAT_PIECES (Excel → Excel, planning → PDF, le reste Word) identique côté API et navigateur.
 * Lancer : node test/etude-apercu.test.js (dépendances de l'API : cd api && npm ci)
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }

var SO, A, M, MA, R, F, fflate;
try { SO = require('../api/etude/sorties.js'); A = require('../api/etude/apercu.js'); M = require('../public/etude-calc.js'); MA = require('../api/etude-calc.js'); R = require('../api/etude/routes.js'); F = require('./fixtures/etude-fixture.js'); fflate = require('../api/node_modules/fflate'); }
catch (e) { check('modules présents (sorties, apercu, etude-calc ×2, routes, fixture, fflate)', false, e.message); fin(); }

function texteDocx(buf) {
  var z = fflate.unzipSync(new Uint8Array(buf), { filter: function (f) { return f.name === 'word/document.xml'; } });
  return Buffer.from(z['word/document.xml']).toString('utf8').replace(/<w:tab\/>/g, ' ').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}
function texteHtml(h) { return h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' '); }

var r = F.etudeComplete();
r.conformite = [{ num: '1', designation: 'Prise RJ45 catégorie 6A blindée', exigence: 'Catégorie 6A, blindée', fourniture: 'standard', article: 'CPS art. 40', sources: [] }];
r.memoire = [{ num: '1', titre: "Présentation de l'entreprise", paragraphes: [{ texte: 'Neurones intervient en précâblage <b>et</b> courants faibles.', sources: [] }] }];
var arts = r.bordereau.articles, totaux = M.totauxBordereau(arts, 3480000);
var ctx = {
  ref: '00/TEST/2026', objet: 'Objet fictif', moa: 'MO fictif', estimation: 3480000, tva: 0.2, articles: arts, totaux: totaux, memoire: r.memoire, conformite: r.conformite,
  sousDetail: ['1'], societe: { raison_sociale: 'Société fictive', rc: '000', ice: '000000000000000', ville: 'Casablanca', rib: '000 000' }, modeleDce: 'MODELE AE.docx',
  outillage: [{ categorie: 'Électroportatif', designation: 'Perforateur', marque: 'X', modele: 'Y', etat: 'bon' }], personnel: [], references: [], referencesValidees: false,
  banque: 'Banque fictive', cautionMontant: 35000, dateLimite: '13/11/2026 à 10:00', delai: { semaines: 17, texte: '4 mois' }, resultat: r, version: 1, type: 'complete',
  etudeLe: '2026-11-01', dceLe: '2026-10-29', ecarts: M.ecartsFiche(r.faits, { date_limite: '2026-11-12' }), eclaircissements: M.dateEclaircissements('2026-11-12', '7 jours')
};

console.log('\n=== Analyseur XML et marquage des mentions ===');
var arbre = A.parserXml('<?xml version="1.0"?><a x="1&amp;2"><b>t&lt;1</b><c/><w:t xml:space="preserve"> </w:t></a>');
check('parserXml : arbre, attributs décodés, texte décodé, auto-fermant, espace conservé dans w:t', arbre.enfants[0].nom === 'a' && arbre.enfants[0].attrs.x === '1&2' && arbre.enfants[0].enfants[0].enfants[0].texte === 't<1' && arbre.enfants[0].enfants[1].nom === 'c' && arbre.enfants[0].enfants[2].enfants[0].texte === ' ');
check('marquer : « [à compléter : capital] », « [À COMPLÉTER] », « [date] » → <mark> ; « [CPS art. 12] » intact', A.marquer('x [à compléter : capital] y [À COMPLÉTER] z [date] w [CPS art. 12]') === 'x <mark>[à compléter : capital]</mark> y <mark>[À COMPLÉTER]</mark> z <mark>[date]</mark> w [CPS art. 12]', A.marquer('x [à compléter : capital] y [À COMPLÉTER] z [date] w [CPS art. 12]'));

console.log('\n=== Pièces réelles : déclaration, mémoire, moyens matériels, lettre à la banque ===');
Promise.all([SO.declarationHonneur(ctx), SO.memoireWord(ctx), SO.moyensMateriels(ctx), SO.lettreCaution(ctx), SO.bordereauXlsx(ctx)]).then(function (bufs) {
  var decl = A.apercuHtml(bufs[0], 'docx'), mem = A.apercuHtml(bufs[1], 'docx'), mat = A.apercuHtml(bufs[2], 'docx'), lettre = A.apercuHtml(bufs[3], 'docx');
  var tDecl = texteHtml(decl.html);
  check('Déclaration : le texte du Word est dans l\'aperçu (« déclare sur l\'honneur », société, AO)', /déclare sur l'honneur/i.test(tDecl) && /Société fictive/.test(tDecl) && /00\/TEST\/2026/.test(tDecl), tDecl.slice(0, 200));
  check('Déclaration : aucune balise XML brute, aucun caractère de contrôle', !/<w:|\u0000/.test(decl.html));
  var nbMentionsWord = (texteDocx(bufs[0]).match(A.MENTION) || []).length, nbMarks = (decl.html.match(/<mark>/g) || []).length;
  check('Déclaration : chaque mention à compléter du Word ressort en <mark> (' + nbMentionsWord + ')', nbMentionsWord > 0 && nbMarks === nbMentionsWord, nbMarks + ' marks pour ' + nbMentionsWord + ' mentions');
  check('Déclaration : un tableau (identité) avec cellules', decl.stats.tableaux >= 1 && /<table>.*<td>/.test(decl.html));
  check('Déclaration : écarts nommés (mise en page, logo)', decl.avertissements.length >= 2 && /mise en page/.test(decl.avertissements[0]) && /logo/.test(decl.avertissements.join(' ')), JSON.stringify(decl.avertissements));
  var tMem = texteHtml(mem.html);
  check('Mémoire : titres de chapitres en <h2>/<h3>, « Présentation de l\'entreprise » présent', mem.stats.titres > 5 && /<h2>/.test(mem.html) && /Présentation de l'entreprise/.test(tMem), mem.stats.titres + ' titres');
  check('Mémoire : le HTML du contenu est ÉCHAPPÉ (« <b>et</b> » du texte reste lisible, pas interprété)', mem.html.indexOf('&lt;b&gt;et&lt;/b&gt;') >= 0 && !/<b>et<\/b>/.test(mem.html));
  check('Mémoire : tableaux à en-tête (<th>) et lignes (<td>)', mem.stats.tableaux >= 3 && /<th>/.test(mem.html) && /<td>/.test(mem.html));
  check('Mémoire : sauts de page marqués, sommaire nommé', mem.stats.pages >= 1 && /et-ap-page/.test(mem.html) && mem.stats.sommaires === 1 && /Sommaire : Word le génère/.test(mem.html) && /sommaire/i.test(mem.avertissements.join(' ')));
  check('Mémoire : mentions à compléter en <mark> (' + (mem.html.match(/<mark>/g) || []).length + ')', (mem.html.match(/<mark>/g) || []).length >= 3);
  check('Mémoire : les textes en gras du Word sont en <strong>', /<strong>/.test(mem.html));
  check('Moyens matériels : le perforateur est dans le tableau', /Perforateur/.test(texteHtml(mat.html)) && mat.stats.tableaux >= 1);
  check('Lettre à la banque : montant en lettres présent, mentions marquées', /Trente-cinq mille dirhams/.test(texteHtml(lettre.html)) && /<mark>/.test(lettre.html));
  check('apercuHtml : PDF et Excel → null (affichés ou ouverts autrement)', A.apercuHtml(Buffer.from('%PDF-'), 'pdf') === null && A.apercuHtml(bufs[4].buffer, 'xlsx') === null);
  var mauvais = null; try { A.apercuHtml(Buffer.from('pas un zip'), 'docx'); } catch (x) { mauvais = x; }
  check('apercuHtml : fichier non Word → erreur nommée (jamais un aperçu vide)', mauvais !== null);

  console.log('\n=== Route : reponseFichier (format=html, inline=1, téléchargement) ===');
  var rf = R._interne.reponseFichier;
  var j = rf({ format: 'html' }, bufs[0], "Declaration sur l'honneur.docx");
  check('format=html sur un Word : 200 JSON { nom, ext, octets, html, stats, avertissements }', j.json && j.json[0] === 200 && j.json[1].nom === "Declaration sur l'honneur.docx" && j.json[1].ext === 'docx' && j.json[1].octets === bufs[0].length && /déclare sur l'honneur/i.test(texteHtml(j.json[1].html)) && j.json[1].stats && j.json[1].avertissements.length);
  var x = rf({ format: 'html' }, bufs[4].buffer, 'Bordereau des prix - detail estimatif.xlsx');
  check('format=html sur un Excel : 415 nommé (fichier et extension)', x.json && x.json[0] === 415 && /\.xlsx/.test(x.json[1].error) && /Bordereau des prix/.test(x.json[1].error) && x.json[1].ext === 'xlsx', JSON.stringify(x.json));
  var pdf = rf({ inline: '1' }, Buffer.from('%PDF-1.4'), "Planning d'execution.pdf");
  check('inline=1 sur un PDF : affiché (inline, application/pdf, nosniff)', pdf.res && pdf.res.status === 200 && /^inline;/.test(pdf.res.headers['Content-Disposition']) && pdf.res.headers['Content-Type'] === 'application/pdf' && pdf.res.headers['X-Content-Type-Options'] === 'nosniff', JSON.stringify(pdf.res && pdf.res.headers));
  var att = rf({}, bufs[0], "Declaration sur l'honneur.docx");
  check('sans option : téléchargement inchangé (attachment, type Word, nom encodé)', att.res && /^attachment;/.test(att.res.headers['Content-Disposition']) && /wordprocessingml/.test(att.res.headers['Content-Type']) && att.res.headers['Content-Disposition'].indexOf(encodeURIComponent("Declaration sur l'honneur.docx")) > 0);
  var inlWord = rf({ inline: '1' }, bufs[0], 'x.docx');
  check('inline=1 sur un Word : reste un téléchargement (le navigateur n\'affiche pas un .docx)', /^attachment;/.test(inlWord.res.headers['Content-Disposition']));

  console.log('\n=== Module partagé et écran ===');
  check('FORMAT_PIECES : bordereau/bordereau_prix/sous_detail → xlsx, planning → pdf, dossier → zip, memoire → docx', M.formatPiece('bordereau') === 'xlsx' && M.formatPiece('bordereau_prix') === 'xlsx' && M.formatPiece('sous_detail') === 'xlsx' && M.formatPiece('planning') === 'pdf' && M.formatPiece('dossier') === 'zip' && M.formatPiece('memoire') === 'docx' && M.formatPiece('declaration_honneur') === 'docx');
  check('FORMAT_PIECES : identique côté API (copie exacte du module)', JSON.stringify(MA.FORMAT_PIECES) === JSON.stringify(M.FORMAT_PIECES));
  check('FORMAT_PIECES : cohérent avec les noms de fichiers de PIECES (routes.js)', Object.keys(R._interne.PIECES).every(function (k) { return R._interne.PIECES[k].nom.split('.').pop() === M.formatPiece(k); }), Object.keys(R._interne.PIECES).filter(function (k) { return R._interne.PIECES[k].nom.split('.').pop() !== M.formatPiece(k); }).join(', '));
  var ui = require('fs').readFileSync(require('path').join(__dirname, '..', 'public', 'etude-ui.js'), 'utf8');
  check('etude-ui.js : « Ouvrir » = data-apercu pour un Word, data-fichier « Ouvrir dans Excel » pour un tableur (boutonsPiece)', /function boutonsPiece\(type, libelle\)/.test(ui) && /M\.formatPiece\(type\) === 'xlsx'/.test(ui) && /data-apercu=/.test(ui) && /Ouvrir dans Excel/.test(ui));
  check('etude-ui.js : lignes rédigées, lettre à la banque et pièces proposées validées passent par boutonsPiece', /act = boutonsPiece\(L\.type, L\.type === 'caution_provisoire'/.test(ui) && /' ' \+ boutonsPiece\(L\.type\)/.test(ui));
  check('etude-ui.js : aperçu = format=html, fenêtre large, téléchargement du Word depuis l\'aperçu, écarts listés', /&format=html/.test(ui) && /classList\.add\('large'\)/.test(ui) && /window\.etudeTelecharger = function/.test(ui) && /Télécharger le Word/.test(ui) && /r\.avertissements/.test(ui));
  check('etude-ui.js : planning (PDF) → nouvel onglet inline=1 ; bouton « Ouvrir l\'étude » en tête', /&inline=1/.test(ui) && /data-apercu="etude">Ouvrir l\\'étude/.test(ui));
  check('etude-ui.js : le clic [data-apercu] est capté', /\[data-apercu\],/.test(ui) && /hasAttribute\('data-apercu'\)/.test(ui));
  check('etude-ui.js : styles de l\'aperçu sur les jetons de la charte (marque = statut alerte)', /\.et-apercu mark,\.et-apercu \.et-ap-note\{background:var\(--charte-statut-alerte-fond\)/.test(ui));
  var html = require('fs').readFileSync(require('path').join(__dirname, '..', 'public', 'index.html'), 'utf8');
  check('index.html : openMod rend la largeur normale à chaque ouverture ; .mbox.large définie', /classList\.remove\('large'\);\s*document\.getElementById\('mbox'\)\.innerHTML=/.test(html) && /\.mbox\.large\{max-width:960px\}/.test(html));
  fin();
}).catch(function (e) { check('aucune exception non prévue', false, e && e.stack || String(e)); fin(); });
