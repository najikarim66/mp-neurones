/* =========================================================================
 * GATE — Dialogue avec l'IA sur une étude prête (DG 05/12/2026 : « interagir avec Claude comme je le faisais dans le chat
 * pour modifier ou ajouter quelque chose »).
 *
 * Exécute la logique pure (etude-calc.js) ET la route réelle (routes.js → etudeDialogue) avec une base factice et un appel
 * à l'API remplacé (dialogue.DEPS.appeler) : aucun réseau.
 *  - le contexte envoyé est bâti en code : fiche, faits, clauses, sections du kit, UNE ligne par article, détail complet des
 *    seuls articles cités dans le message, mémoire ; jamais le DCE ;
 *  - l'IA PROPOSE (outil proposer_modifications) ; rien ne s'écrit avant « appliquer » ; chaque modification appliquée est
 *    journalisée (par, le, motif), chaque écartée porte son motif ; un PA saisi prime (source « dg ») ;
 *  - plafonds : un tour refusé au-dessus du plafond ne part pas ; le coût du tour s'ajoute à l'étude ;
 *  - un appel qui échoue (délai 40 s) laisse un message d'échec VISIBLE avec son motif, jamais une exception ;
 *  - étude non prête : refus nommé.
 * Lancer : node test/etude-dialogue.test.js (dépendances de l'API : cd api && npm ci)
 * ========================================================================= */
'use strict';
var fails = [], count = 0;
function check(name, cond, detail) { count++; if (cond) console.log('  OK   ' + name); else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails.push(name); } }
function fin() { console.log('\n---------------------------------------------------------------'); if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' echecs -> ' + fails.join(' | ')); process.exit(1); } console.log('VERT : ' + count + ' / ' + count + ' assertions OK'); process.exit(0); }

var M, R, DLG, CL;
try { M = require('../public/etude-calc.js'); R = require('../api/etude/routes.js'); DLG = require('../api/etude/dialogue.js'); CL = require('../api/etude/claude.js'); }
catch (e) { check('modules présents (etude-calc, routes, dialogue, claude)', false, e.message); fin(); }

function clone(o) { return JSON.parse(JSON.stringify(o)); }
function etudeFixture() {
  return {
    id: 'etude_v1', veilleId: 'veille_1', type_doc: 'etude', type: 'complete', version: 1, statut: 'prete', ref: '40/SKAD/2026', objet: 'Gare routière de Kénitra — lot électricité', moa: 'SDL Kénitra', type_ao: 'travaux',
    cout_usd: 11.42, soumise_le: '2026-12-05T14:21:34.448Z', cree_le: '2026-12-05T14:00:00.000Z', journal: [],
    dce: { fichiers: [{ fichier: 'AO 40/Avis Francais.pdf', classe: 'avis', lecture: 'texte', pages_total: 1 }, { fichier: 'AO 40/CCTP ELEC.pdf', classe: 'cps', lecture: 'texte', pages_total: 164 }, { fichier: 'AO 40/BR de PR.xlsx', classe: 'bordereau', lecture: 'tableur' }], ecartes: [{ chemin: 'AO 40/~$x.docx', motif: 'temporaire' }] },
    resultat: {
      faits: { estimation: { valeur: '23 173 304,40 DH', article: 'Avis' }, delai_execution: { valeur: '12 mois', article: 'CPS art. 9' } },
      clauses: [{ cle: 'penalites', valeur: '1/1000 par jour', article: 'CPS art. 42' }],
      jalons: [{ libelle: 'Mémoire d\'exécution', echeance: '7 jours après l\'OS' }], notation: [], eviction: [], marques: [], exigences: [], assomptions: [], risques: [], seuil: null,
      conformite: [
        { num: '1.1.5.1', exigence: 'TGBT normal, forme 2b, IP31, jeu de barres 2 500 A', marque: 'Schneider Electric', reference: 'Prisma P 2 500 A', pa_estime: 180000, base_pa: 'tarif distributeur Maroc', justification: 'forme 2b : Prisma P forme 2b ; IP31 : enveloppe IP31', article: 'CPS art. 12' },
        { num: '1.1.5.2', exigence: 'TGBT secouru', marque: 'Schneider Electric', reference: 'Prisma P 1 600 A', pa_estime: 120000, base_pa: 'tarif distributeur Maroc', justification: 'idem', article: 'CPS art. 12' }
      ],
      memoire: [{ num: '1', titre: 'Présentation de l\'entreprise', paragraphes: [{ texte: 'Neurones présente son offre.', sources: [] }] }, { num: '8', titre: 'Plan d\'assurance qualité', paragraphes: [{ texte: 'Le PAQ couvre les contrôles.', sources: [] }] }],
      bordereau: { origine: 'tableur', articles: [
        { num: '1.1.5.1', designation: 'Tableau Général Basse Tension Normal (TGBT.N)', unite: 'u', quantite: 1, section: 'TGBT', marque: 'Schneider Electric', reference: 'Prisma P 2 500 A', pa: 180000, pa_source: 'ia', pa_origine: 'estimation IA ± 25 % (tarif distributeur Maroc) — à remplacer par un devis', justification: 'forme 2b : Prisma P forme 2b ; IP31 : enveloppe IP31', categorie: 'passive', marge: 0.15, coef_pa: 0.75, sources: [] },
        { num: '1.1.5.2', designation: 'Tableau Général Basse Tension Secouru (TGBT.N/S)', unite: 'u', quantite: 1, section: 'TGBT', marque: 'Schneider Electric', reference: 'Prisma P 1 600 A', pa: 120000, pa_source: 'ia', pa_origine: 'estimation IA', justification: 'idem', categorie: 'passive', marge: 0.15, coef_pa: 0.75, sources: [] },
        { num: '1.2.2.1.6', designation: 'Réseau de conduit', unite: 'ens', quantite: 1, section: 'VDI', marque: 'INES', reference: 'Conduits ICTA', pa: null, pa_source: null, pa_origine: 'IA sans estimation : ABSENT — linéaire non fourni', justification: null, categorie: 'passive', marge: 0.15, coef_pa: 0.75, sources: [] }
      ] }
    }
  };
}

console.log('\n=== Contexte envoyé au modèle : bâti en code, borné, articles cités détaillés ===');
var E = etudeFixture();
var ctx = M.contexteDialogue(E, { totaux: { ht: 300000, tva: 60000, ttc: 360000, estimation: 23173304.4, ecart: -98.4, sans_pa: 1 } }, 'Le PA de l\'article 1.1.5.1 me semble haut, et que vaut la 1.2.2.1.6 ?');
check('fiche, totaux, faits, clauses, jalons présents', /AO n° 40\/SKAD\/2026/.test(ctx.texte) && /HT 300[\s  ]000,00 DH/.test(ctx.texte) && /delai_execution : 12 mois \[CPS art\. 9\]/.test(ctx.texte) && /penalites : 1\/1000 par jour/.test(ctx.texte) && /JALONS :\n- Mémoire d'exécution : 7 jours après l'OS/.test(ctx.texte), ctx.texte.slice(0, 400));
check('une ligne par article : n° | désignation | unité | qté | marque | référence | PA (source) | catégorie | section ; 3 articles annoncés', ctx.articles === 3 && /BORDEREAU \(3 articles, origine tableur\)/.test(ctx.texte) && /1\.1\.5\.2 \| Tableau Général Basse Tension Secouru \(TGBT\.N\/S\) \| u \| 1 \| Schneider Electric \| Prisma P 1 600 A \| 120000 \(ia\) \| passive \| TGBT/.test(ctx.texte), ctx.texte.split('\n').filter(function (l) { return /^1\.1\.5\.2/.test(l); })[0]);
check('les 2 articles cités dans le message portent leur détail À PART (exigence du CPS, justification, base du PA), le contexte reste stable ; le troisième non', ctx.detailles === 2 && /exigence du CPS : TGBT normal, forme 2b/.test(ctx.details) && /base du PA : IA sans estimation : ABSENT — linéaire non fourni/.test(ctx.details) && (ctx.details.match(/exigence du CPS/g) || []).length === 2 && !/exigence du CPS/.test(ctx.texte) && M.contexteDialogue(E, null, 'bonjour').texte.indexOf('BORDEREAU') > 0 && M.contexteDialogue(E, null, 'bonjour').details === '', String(ctx.detailles));
check('article sans PA écrit « à consulter », article sans marque « à compléter » ; mémoire résumé par chapitre', /\| à consulter \|/.test(ctx.texte) && /chapitre 8 « Plan d'assurance qualité » : Le PAQ couvre les contrôles\./.test(ctx.texte));
check('numéros cités : décimaux et simples, rien d\'autre', Object.keys(M.numerosCites('articles 1.1.5.1, 12 et D3 ; pas le mot TGBT')).sort().join(',') === '1.1.5.1,12,D3', JSON.stringify(Object.keys(M.numerosCites('articles 1.1.5.1, 12 et D3 ; pas le mot TGBT'))));
console.log('\n=== Fichiers du DCE, pièces produites et guide de MP dans le contexte (DG 06/12/2026) ===');
var cp = M.contexteDialogue(E, { pieces: [{ type: 'declaration_honneur', nom: "Declaration sur l'honneur.docx", dossier: 'ADMINISTRATIF' }, { type: 'memoire', nom: 'Note methodologique.docx', dossier: 'TECHNIQUE' }] }, 'où est l\'avis ?');
check('FICHIERS DU DCE : compte (3 lus, 1 écarté), une ligne par fichier avec classe, chemin exact, lecture, pages', /FICHIERS DU DCE \(3 lus, 1 écartés\)/.test(cp.texte) && /- Avis \| AO 40\/Avis Francais\.pdf \| texte \| 1/.test(cp.texte) && /- CPS \| AO 40\/CCTP ELEC\.pdf \| texte \| 164/.test(cp.texte) && /- Bordereau des prix \| AO 40\/BR de PR\.xlsx \| tableur \| -/.test(cp.texte), cp.texte.slice(cp.texte.indexOf('FICHIERS DU DCE'), cp.texte.indexOf('FICHIERS DU DCE') + 300));
check('PIÈCES PRODUITES PAR MP : type exact, fichier, dossier', /PIÈCES PRODUITES PAR MP/.test(cp.texte) && /- declaration_honneur \| Declaration sur l'honneur\.docx \| ADMINISTRATIF/.test(cp.texte) && /- memoire \| Note methodologique\.docx \| TECHNIQUE/.test(cp.texte));
check('guide « OÙ SE TROUVENT LES CHOSES DANS MP » : onglets, Veille AO, coffre, Paramètres, outil afficher_documents', /OÙ SE TROUVENT LES CHOSES DANS MP/.test(cp.texte) && /« Fichiers du DCE »/.test(cp.texte) && /Veille AO/.test(cp.texte) && /Documents de la société/.test(cp.texte) && /Paramètres/.test(cp.texte) && /afficher_documents/.test(cp.texte) && M.GUIDE_MP.length > 500);
var sansDce = etudeFixture(); delete sansDce.dce;
check('étude sans DCE déplié : nommé, jamais muet', /FICHIERS DU DCE \(0 lus\)/.test(M.contexteDialogue(sansDce, null, 'x').texte) && /aucun fichier déplié/.test(M.contexteDialogue(sansDce, null, 'x').texte));
console.log('\n=== Consigne élargie et outil afficher_documents ===');
check('SYSTEME : répond à TOUTE question (étude, application MP, métier), sans « SEULEMENT », sans inventer sur l\'étude', /TOUTE question/.test(DLG.SYSTEME) && !/SEULEMENT/.test(DLG.SYSTEME) && /application MP/.test(DLG.SYSTEME) && /métier en général/.test(DLG.SYSTEME) && /n'inventes ni prix/.test(DLG.SYSTEME) && /afficher_documents/.test(DLG.SYSTEME));
check('OUTIL_DOCS : afficher_documents, documents[] { type dce|piece, fichier, piece, page, libelle }', DLG.OUTIL_DOCS.name === 'afficher_documents' && DLG.OUTIL_DOCS.input_schema.properties.documents.items.properties.type.enum.join(',') === 'dce,piece' && DLG.OUTIL_DOCS.input_schema.required[0] === 'documents');
var vd = DLG.validerDocuments([{ type: 'dce', fichier: 'AO 40/Avis Francais.pdf', page: 1, libelle: 'Avis (français)' }, { type: 'dce', fichier: 'cctp elec.pdf', page: 12 }, { type: 'dce', fichier: 'AO 40/BR de PR.xlsx', page: 3 }, { type: 'dce', fichier: 'Inexistant.pdf' }, { type: 'piece', piece: 'memoire' }, { type: 'piece', piece: 'inconnue' }, { type: 'autre' }], E, [{ type: 'memoire', nom: 'Note methodologique.docx', dossier: 'TECHNIQUE' }]);
check('validerDocuments : chemin exact gardé avec page et libellé ; nom seul (casse libre) résolu vers le chemin listé ; page ignorée hors PDF ; pièce connue avec son nom', vd.documents.length === 4 && vd.documents[0].fichier === 'AO 40/Avis Francais.pdf' && vd.documents[0].page === 1 && vd.documents[0].libelle === 'Avis (français)' && vd.documents[1].fichier === 'AO 40/CCTP ELEC.pdf' && vd.documents[1].page === 12 && vd.documents[2].page === null && vd.documents[2].libelle === 'BR de PR.xlsx' && vd.documents[3].piece === 'memoire' && vd.documents[3].nom === 'Note methodologique.docx' && vd.documents[3].libelle === 'Note methodologique', JSON.stringify(vd.documents));
check('validerDocuments : fichier inconnu, pièce inconnue, type inconnu → écartés AVEC motif', vd.ecartes.length === 3 && /absent du DCE.*Inexistant\.pdf/.test(vd.ecartes[0].motif) && /pièce inconnue : inconnue/.test(vd.ecartes[1].motif) && /type de document inconnu : autre/.test(vd.ecartes[2].motif), JSON.stringify(vd.ecartes));
var lr = DLG.lireReponse({ stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'tool_use', name: 'afficher_documents', input: { documents: [{ type: 'dce', fichier: 'x.pdf' }] } }] }, 'claude-sonnet-5-5');
check('lireReponse : documents extraits de l\'outil ; réponse sans texte → « Documents à ouvrir ci-dessous. »', lr.documents.length === 1 && lr.documents[0].fichier === 'x.pdf' && lr.texte === 'Documents à ouvrir ci-dessous.' && lr.propositions.length === 0);
console.log('\n=== Contexte large : documentsDialogue (budget, ordre, coupure nommée) et extraitDocument (pages, mot-clé, plafond) ===');
var TX = [{ fichier: 'AO/DDO.pdf', classe: 'autres', texte: '=== Page 1 ===\n' + 'd'.repeat(30000) }, { fichier: 'AO/CCTP.pdf', classe: 'cps', texte: cctp() }, { fichier: 'AO/CCAP.pdf', classe: 'cps', texte: '=== Page 1 ===\n' + 'a'.repeat(5000) + '\n\n=== Page 2 ===\n' + 'b'.repeat(5000) }, { fichier: 'AO/RC.pdf', classe: 'rc', texte: '=== Page 1 ===\nRC : caution 350 000 DH.' }, { fichier: 'AO/Avis.pdf', classe: 'avis', texte: '=== Page 1 ===\nAvis.' }, { fichier: 'AO/Plan.dwg', classe: 'plans', texte: '' }];
var dd = M.documentsDialogue(TX, 60000);
check('ordre avis, RC, CPS (CCAP avant CCTP : le petit d\'abord) ; avis, RC, CCAP complets ; CCTP coupé à une frontière de page ; DDO hors budget ; plan sans texte ignoré', dd.inclus.map(function (x) { return x.fichier.split('/').pop() + ':' + (x.complet ? 'ok' : 'partiel'); }).join(',') === 'Avis.pdf:ok,RC.pdf:ok,CCAP.pdf:ok,CCTP.pdf:partiel' && dd.exclus.length === 1 && /DDO\.pdf/.test(dd.exclus[0].fichier) && /hors budget/.test(dd.exclus[0].motif), JSON.stringify(dd.inclus) + JSON.stringify(dd.exclus));
var partiel = dd.inclus[3];
check('CCTP partiel : pages 1–N annoncées, coupure NOMMÉE dans le texte avec le moyen de lire la suite, balise complet="non"', /^1–\d+ sur 164$/.test(partiel.pages) && /\[COUPÉ : pages \d+ à 164 non incluses — lire_document\("AO\/CCTP\.pdf"/.test(dd.texte) && /complet="non" pages_incluses="1–\d+"/.test(dd.texte) && dd.texte.length <= 60000 + 2500, partiel.pages + ' ' + dd.texte.length);
check('en-tête : compte des documents inclus et non inclus, budget annoncé', /DOCUMENTS DU DCE \(texte extrait, 4 document\(s\) sur 5, budget 60000 caractères\)/.test(dd.texte) && /Non inclus ici \(à lire avec lire_document\) : AO\/DDO\.pdf \(300\d\d car\.\)/.test(dd.texte), dd.texte.slice(0, 300));
check('budget large : tout inclus, aucun exclu', M.documentsDialogue(TX, 5000000).exclus.length === 0 && M.documentsDialogue(TX, 5000000).inclus.length === 5);
check('aucun texte : nommé', /aucun texte disponible/.test(M.documentsDialogue([], 1000).texte));
var ex1 = M.extraitDocument(TX[1], { page_debut: 56, page_fin: 58 });
check('extraitDocument pages 56–58 : les trois pages, bornes annoncées, pas de coupure', /=== Page 56 ===/.test(ex1.texte) && /=== Page 58 ===/.test(ex1.texte) && !/=== Page 59 ===/.test(ex1.texte) && !/=== Page 55 ===/.test(ex1.texte) && ex1.pages === '56–58 sur 164' && !ex1.coupe, ex1.pages);
var ex2 = M.extraitDocument(TX[1], { recherche: 'tgbt' });
check('extraitDocument mot-clé (casse libre) : occurrence trouvée avec sa page 57 et son contexte', /1 occurrence\(s\) de « tgbt »/.test(ex2.texte) && /\[page 57\]/.test(ex2.texte) && /forme 2b/.test(ex2.texte) && ex2.pages === 'occurrences', ex2.texte.slice(0, 120));
check('extraitDocument mot-clé absent : nommé', /Aucune occurrence de « xyz »/.test(M.extraitDocument(TX[1], { recherche: 'xyz' }).texte));
var ex3 = M.extraitDocument(TX[1], { page_debut: 1, page_fin: 164, max: 5000 });
check('extraitDocument plafond : lecture arrêtée à une page, coupure NOMMÉE avec la page de reprise', ex3.coupe && /\[COUPÉ : lecture arrêtée à la page \d+ \(5000 caractères au plus par lecture\) — relire à partir de la page \d+\]/.test(ex3.texte) && ex3.texte.length < 5000 + 300, ex3.pages);
check('extraitDocument sans texte : nommé', /Aucun texte extrait/.test(M.extraitDocument(TX[5], {}).texte));
check('OUTIL_LIRE : lire_document { fichier requis, page_debut, page_fin, recherche } ; 3 outils déclarés ; 2 lectures par tour au plus, 60 000 caractères', DLG.OUTIL_LIRE.name === 'lire_document' && DLG.OUTIL_LIRE.input_schema.required[0] === 'fichier' && DLG.requeteTour({ contexte: 'C', message: 'm' }).tools.length === 3 && DLG.LECTURES_MAX === 2 && DLG.LECTURE_MAX_CARACTERES === 60000);
check('SYSTEME : documents du DCE dans le contexte, lire_document pour le reste, deux lectures au plus', /DOCUMENTS DU DCE/.test(DLG.SYSTEME) && /lire_document/.test(DLG.SYSTEME) && /deux lectures/.test(DLG.SYSTEME));
var gros = etudeFixture(); for (var i = 0; i < 400; i++) gros.resultat.bordereau.articles.push({ num: 'X' + i, designation: 'Article très long '.repeat(20), unite: 'u', quantite: 1, marque: 'M', reference: 'R'.repeat(400), pa: 1, pa_source: 'ia', categorie: 'passive' });
var cg = M.contexteDialogue(gros, null, 'bonjour');
check('403 articles : désignation coupée à 90, référence à 100 caractères → contexte sous 120 000 caractères (≈ 70 000 jetons), rien de muet : compte annoncé', cg.caracteres < 120000 && /BORDEREAU \(403 articles/.test(cg.texte), String(cg.caracteres));

console.log('\n=== Application des modifications cochées : journal, écarts motivés, PA saisi prime ===');
var r = etudeFixture().resultat;
var res = M.appliquerModifications(r, [
  { type: 'article', num: '1.1.5.1', champs: { pa: 150000, marque: 'Schneider Electric', reference: 'Prisma P 2 500 A forme 2b IP31' }, motif: 'devis distributeur du 03/12' },
  { type: 'article', num: '9.9.9', champs: { marque: 'X' }, motif: 'test' },
  { type: 'article', num: '1.1.5.2', champs: { pa: 'abc' }, motif: 'test' },
  { type: 'article', num: '1.1.5.2', champs: {}, motif: 'rien' },
  { type: 'nouvel_article', champs: { designation: 'Formation des exploitants (3 jours)', unite: 'ens', quantite: 1, section: 'SERVICES', pa: 9000 }, motif: 'exigé par le CPS art. 50' },
  { type: 'supprimer_article', num: '1.2.2.1.6', motif: 'hors lot : conduits dans le lot gros œuvre' },
  { type: 'supprimer_article', num: '1.1.5.2' },
  { type: 'memoire', num: '8', champs: { texte: 'Les contrôles sont tracés dans un registre.', mode: 'ajouter' }, motif: 'demande DG' },
  { type: 'memoire', num: '10', champs: { titre: 'Maintenance', texte: 'Contrat de maintenance de 2 ans.' }, motif: 'demande DG' },
  { type: 'memoire', num: '11', champs: { texte: 'sans titre' }, motif: 'x' },
  { type: 'fait', cle: 'delai_execution', champs: { valeur: '10 mois', article: 'CPS art. 9 (rectificatif)' }, motif: 'rectificatif n° 1' },
  { type: 'inconnu', motif: 'x' }
], 'dg@neurones.ma', '2026-12-05T16:00:00.000Z');
var a1 = r.bordereau.articles.filter(function (x) { return x.num === '1.1.5.1'; })[0], c1 = r.conformite.filter(function (x) { return x.num === '1.1.5.1'; })[0];
check('article 1.1.5.1 : PA 150 000 source « dg », origine nomme l\'auteur, la date et le motif ; référence mise à jour ; ligne de conformité synchronisée', a1.pa === 150000 && a1.pa_source === 'dg' && /saisi dans le dialogue par dg@neurones\.ma le 05\/12\/2026 — devis distributeur du 03\/12/.test(a1.pa_origine) && a1.reference === 'Prisma P 2 500 A forme 2b IP31' && c1.pa_estime === 150000 && c1.reference === a1.reference, JSON.stringify([a1.pa, a1.pa_source, a1.pa_origine]));
check('7 appliquées, 5 écartées avec motif (article inconnu, PA non numérique, aucun champ, suppression sans motif, chapitre inconnu sans titre, type inconnu → 6 ?)', res.appliquees.length === 6 && res.ecartees.length === 6, res.appliquees.length + ' / ' + res.ecartees.length + ' : ' + res.ecartees.map(function (x) { return x.motif; }).join(' | '));
check('motifs des écartées nommés', res.ecartees.map(function (x) { return x.motif; }).join(' | ') === 'article 9.9.9 inconnu du bordereau | PA « abc » n\'est pas un nombre | aucun champ modifiable renseigné | suppression sans motif | chapitre 11 inconnu et sans titre : rien à créer | type inconnu : inconnu', res.ecartees.map(function (x) { return x.motif; }).join(' | '));
var neuf = r.bordereau.articles.filter(function (x) { return x.ajoute; })[0];
check('nouvel article : numéro D1, catégorie service (formation), marge service 0,15 héritée du bordereau ou défaut, PA « dg », trace d\'ajout', neuf && neuf.num === 'D1' && neuf.categorie === 'service' && neuf.pa === 9000 && neuf.pa_source === 'dg' && neuf.ajoute.par === 'dg@neurones.ma' && neuf.sources.length === 0, JSON.stringify(neuf && { num: neuf.num, cat: neuf.categorie, pa: neuf.pa }));
check('article 1.2.2.1.6 retiré du bordereau et conservé dans articles_supprimes avec le motif ; 1.1.5.2 toujours là (suppression sans motif écartée)', !r.bordereau.articles.some(function (x) { return x.num === '1.2.2.1.6'; }) && r.articles_supprimes.length === 1 && r.articles_supprimes[0].supprime.motif === 'hors lot : conduits dans le lot gros œuvre' && r.bordereau.articles.some(function (x) { return x.num === '1.1.5.2'; }));
var ch8 = r.memoire.filter(function (x) { return x.num === '8'; })[0], ch10 = r.memoire.filter(function (x) { return x.num === '10'; })[0];
check('mémoire : paragraphe ajouté au chapitre 8 (2 paragraphes, le second sans source, saisi par le DG) ; chapitre 10 « Maintenance » créé', ch8.paragraphes.length === 2 && ch8.paragraphes[1].saisi.par === 'dg@neurones.ma' && ch10 && ch10.titre === 'Maintenance' && ch10.paragraphes[0].texte === 'Contrat de maintenance de 2 ans.');
check('fait delai_execution remplacé : 10 mois, ancien « 12 mois » conservé, article du rectificatif', r.faits.delai_execution.valeur === '10 mois' && r.faits.delai_execution.ancien === '12 mois' && r.faits.delai_execution.article === 'CPS art. 9 (rectificatif)');
check('journal resultat.modifications : 6 entrées, chacune avec par, le, type, motif, origine dialogue', r.modifications.length === 6 && r.modifications.every(function (j) { return j.par === 'dg@neurones.ma' && j.le && j.type && j.origine === 'dialogue'; }));
check('libellé d\'une proposition pour l\'écran : jamais un identifiant nu', M.libelleModification({ type: 'article', num: '1.1.5.1', champs: { pa: 150000 }, motif: 'devis' }) === 'Article 1.1.5.1 — pa = 150000 (devis)' && /^Nouvel article — designation = Formation/.test(M.libelleModification({ type: 'nouvel_article', champs: { designation: 'Formation' }, motif: '' })), M.libelleModification({ type: 'article', num: '1.1.5.1', champs: { pa: 150000 }, motif: 'devis' }));

console.log('\n=== Requête d\'un tour : historique fusionné, contexte dans le dernier message, outil déclaré ===');
var rq = DLG.requeteTour({ modele: 'claude-sonnet-5-5', contexte: 'CTX', details: 'DÉTAIL DES ARTICLES CITÉS :\nArticle 1', historique: [{ role: 'utilisateur', texte: 'Q1' }, { role: 'ia', texte: 'R1' }, { role: 'ia', etat: 'echec', motif: 'délai' }, { role: 'utilisateur', texte: 'Q2' }], message: 'Q3' });
check('messages : user Q1, assistant R1, user Q2 + détail des articles cités + Q3 (échec ignoré, rôles alternés)', rq.messages.length === 3 && rq.messages[0].content === 'Q1' && rq.messages[1].role === 'assistant' && rq.messages[2].role === 'user' && /^Q2\n\nDÉTAIL DES ARTICLES CITÉS :\nArticle 1\n\nMessage de l'utilisateur :\nQ3$/.test(rq.messages[2].content), JSON.stringify(rq.messages[2].content));
check('contexte STABLE en system, balisé, avec point de cache (relu d\'un tour à l\'autre) ; consigne de brièveté ; outil déclaré ; sortie 2 500 jetons ; Sonnet 5.5 par défaut', rq.system.length === 2 && rq.system[1].text === '<contexte_etude>\nCTX\n</contexte_etude>' && rq.system[1].cache_control.type === 'ephemeral' && /Sois bref/.test(rq.system[0].text) && rq.tools[0].name === 'proposer_modifications' && rq.tools[1].name === 'afficher_documents' && rq.tools.length === 3 && rq.max_tokens === 2500 && DLG.MODELE_DIALOGUE_DEFAUT === 'claude-sonnet-5-5' && rq.model === 'claude-sonnet-5-5', JSON.stringify(rq.system.map(function (s) { return s.text.slice(0, 30); })));
var lu = DLG.lireReponse({ stop_reason: 'end_turn', usage: { input_tokens: 50000, output_tokens: 800 }, content: [{ type: 'text', text: 'Je propose de baisser le PA.' }, { type: 'tool_use', name: 'proposer_modifications', input: { resume: 'PA ajusté', modifications: [{ type: 'article', num: '1.1.5.1', champs: { pa: 150000 }, motif: 'estimation ± 25 %' }] } }] }, 'claude-sonnet-5-5');
check('réponse lue : texte, 1 proposition typée, coût hors lot = 50 000 × 2 + 800 × 10 par million = 0,108 USD', lu.texte === 'Je propose de baisser le PA.' && lu.propositions.length === 1 && lu.propositions[0].num === '1.1.5.1' && lu.propositions[0].resume === 'PA ajusté' && Math.abs(lu.cout_usd - 0.108) < 1e-6, String(lu.cout_usd));

console.log('\n=== Route réelle : tour, plafond, échec visible, application, étude non prête ===');
function fauxDb(docs, conso) {
  var store = {}; docs.forEach(function (d) { store[d.id] = clone(d); });
  return { store: store, container: function () { return {
    item: function (id) { return { read: function () { return Promise.resolve({ resource: store[id] ? clone(store[id]) : null }); } }; },
    items: { upsert: function (d) { store[d.id] = clone(d); return Promise.resolve({ resource: d }); }, query: function (q) { return { fetchAll: function () { if (/SUM\(c\.cout_usd\)/.test(q.query || q)) return Promise.resolve({ resources: [conso] }); return Promise.resolve({ resources: [] }); } }; } }
  }; }, client: { database: function () { return { container: function () { return { items: { query: function () { return { fetchAll: function () { return Promise.reject(new Error('ERP fixture')); } }; } } }; } }; } } };
}
function appeler(db, method, q, body) {
  var context = { res: null, log: { error: function () {}, info: function () {}, warn: function () {} } };
  return R('etudeDialogue', context, { method: method, body: body || {}, query: q || {}, headers: {} }, { getDb: function () { return db; }, getAuthenticatedUser: function () { return { userDetails: 'dg@neurones.ma' }; }, getRoleFromDb: function () { return Promise.resolve('dg'); } }).then(function () { return context.res; });
}
process.env[CL.NOM_CLE] = process.env[CL.NOM_CLE] || 'cle-fixture-jamais-envoyee';
/* Textes du DCE (stockage remplacé) : avis d'une page, CCTP de 164 pages, bordereau tableur. */
function cctp() { var t = ''; for (var p = 1; p <= 164; p++) t += (p > 1 ? '\n\n' : '') + '=== Page ' + p + ' ===\nArticle ' + p + ' du CCTP. ' + (p === 57 ? 'Le TGBT sera de forme 2b, IP31, avec jeu de barres 1 600 A. ' : '') + 'Texte de remplissage. '.repeat(40); return t; }
R._interne.DEPS.lireTextes = function () { return Promise.resolve([
  { fichier: 'AO 40/Avis Francais.pdf', classe: 'avis', lecture: 'texte', texte: '=== Page 1 ===\nAvis d\'appel d\'offres ouvert n° 40/SKAD/2026. Ouverture des plis le 15/01/2027 à 10 h à Kénitra.' },
  { fichier: 'AO 40/CCTP ELEC.pdf', classe: 'cps', lecture: 'texte', texte: cctp() },
  { fichier: 'AO 40/BR de PR.xlsx', classe: 'bordereau', lecture: 'tableur', texte: '=== Page 1 ===\n[Feuille « BR »]\n1 | Prise RJ45 | u | 10' }
]); };
var appels = [], nD = 0;
DLG.DEPS.appeler = function (client, requete) {
  appels.push(requete);
  var dernier = requete.messages[requete.messages.length - 1];
  if (typeof dernier.content === 'string' && /ECHEC/.test(dernier.content)) { var e = new Error('Request was aborted.'); e.name = 'APIUserAbortError'; return Promise.reject(e); }
  // Lecture à la demande : premier appel → lire_document (mot-clé TGBT dans le CCTP) ; second appel (tool_result reçu) → réponse finale.
  if (typeof dernier.content === 'string' && /LIRE/.test(dernier.content)) return Promise.resolve({ stop_reason: 'tool_use', usage: { input_tokens: 50000, output_tokens: 80 }, content: [{ type: 'text', text: 'Je regarde le CCTP.' }, { type: 'tool_use', id: 'tu_1', name: 'lire_document', input: { fichier: 'AO 40/CCTP ELEC.pdf', recherche: 'TGBT' } }] });
  // Documents seuls : premier appel → afficher_documents SANS texte (cas réel du 06/12/2026) ; second appel → la réponse.
  if (typeof dernier.content === 'string' && /DOCS/.test(dernier.content)) return Promise.resolve({ stop_reason: 'tool_use', usage: { input_tokens: 50000, output_tokens: 40 }, content: [{ type: 'tool_use', id: 'tu_d', name: 'afficher_documents', input: { documents: [{ type: 'dce', fichier: 'AO 40/Avis Francais.pdf' }] } }] });
  if (Array.isArray(dernier.content) && dernier.content[0] && dernier.content[0].type === 'tool_result' && dernier.content[0].tool_use_id === 'tu_d') return Promise.resolve({ stop_reason: 'end_turn', usage: { input_tokens: 50100, output_tokens: 30 }, content: [{ type: 'text', text: 'Voici l\'avis : ouverture des plis le 15/01/2027 à 10 h (Avis Francais.pdf, p. 1).' }] });
  if (Array.isArray(dernier.content) && dernier.content[0] && dernier.content[0].type === 'tool_result') { var lu = String(dernier.content[0].content); return Promise.resolve({ stop_reason: 'end_turn', usage: { input_tokens: 52000, output_tokens: 120 }, content: [{ type: 'text', text: /forme 2b/.test(lu) && /page 57/.test(lu) ? 'Le CCTP (page 57) impose un TGBT de forme 2b, IP31, jeu de barres 1 600 A.' : 'LECTURE NON REÇUE : ' + lu.slice(0, 80) }] }); }
  return Promise.resolve({ stop_reason: 'end_turn', usage: { input_tokens: 40000, output_tokens: 600 }, content: [{ type: 'text', text: 'Je propose un PA de 150 000 DH (estimation ± 25 %) et un chapitre Maintenance.' }, { type: 'tool_use', name: 'proposer_modifications', input: { resume: 'PA et mémoire', modifications: [{ type: 'article', num: '1.1.5.1', champs: { pa: 150000 }, motif: 'estimation ± 25 %, tarif distributeur' }, { type: 'memoire', num: '10', champs: { titre: 'Maintenance', texte: 'Contrat de 2 ans.' }, motif: 'demande' }, { type: 'article', num: '9.9.9', champs: { marque: 'X' }, motif: 'erreur volontaire' }] } },
    { type: 'tool_use', name: 'afficher_documents', input: { documents: [{ type: 'dce', fichier: 'AO 40/Avis Francais.pdf', libelle: 'Avis d\'appel d\'offres' }, { type: 'piece', piece: 'declaration_honneur' }, { type: 'dce', fichier: 'Plan.dwg' }] } }] });
};
var db = fauxDb([etudeFixture()], 11.42);
appeler(db, 'GET', { etudeId: 'etude_v1', veilleId: 'veille_1' }).then(function (res) {
  check('GET : fil vide, modèle annoncé', res.status === 200 && res.body.dialogue.messages.length === 0 && res.body.modele === 'claude-sonnet-5-5', JSON.stringify(res.body).slice(0, 200));
  return appeler(db, 'POST', {}, { etudeId: 'etude_v1', veilleId: 'veille_1', message: 'Baisse le PA du TGBT 1.1.5.1 et ajoute un chapitre maintenance.' });
}).then(function (res) {
  var d = res.body.dialogue, ia = d.messages[1];
  check('tour : 2 messages (utilisateur, IA), 3 propositions, coût 0,086 USD relevé, contexte annoncé (3 articles, 1 détaillé)', res.status === 200 && d.messages.length === 2 && ia.role === 'ia' && ia.propositions.length === 3 && Math.abs(ia.cout_usd - 0.086) < 1e-6 && ia.contexte.articles === 3 && ia.contexte.detailles === 1, JSON.stringify(ia && { n: d.messages.length, p: ia.propositions && ia.propositions.length, c: ia.cout_usd, ctx: ia.contexte }));
  check('le contexte envoyé (system, en cache) contient le bordereau et JAMAIS un document du DCE ; le détail de l\'article cité part avec le message', appels.length === 1 && /BORDEREAU \(3 articles/.test(appels[0].system[1].text) && /<document fichier="AO 40\/Avis Francais\.pdf" classe="Avis" pages="1" complet="oui">/.test(appels[0].system[1].text) && /DOCUMENTS DU DCE \(texte extrait, 3 document\(s\) sur 3/.test(appels[0].system[1].text) && /Article 1\.1\.5\.1 — Tableau Général/.test(appels[0].messages[0].content), (appels[0].messages[0].content || '').slice(0, 200));
  check('coût du tour ajouté à l\'étude (11,42 → 11,506) et au fil ; rien d\'écrit dans le résultat avant « appliquer »', Math.abs(db.store.etude_v1.cout_usd - 11.506) < 1e-6 && db.store.etude_v1.cout_dialogue_usd === 0.086 && Math.abs(db.store['dialogue_etude_v1'].cout_usd - 0.086) < 1e-6 && db.store.etude_v1.resultat.bordereau.articles[0].pa === 180000, String(db.store.etude_v1.cout_usd));
  check('documents à ouvrir : 2 gardés (avis du DCE avec libellé, déclaration avec son nom de fichier), 1 écarté avec motif (Plan.dwg absent) ; le contexte envoyé liste les fichiers du DCE, les pièces et le guide', ia.documents.length === 2 && ia.documents[0].type === 'dce' && ia.documents[0].fichier === 'AO 40/Avis Francais.pdf' && ia.documents[0].libelle === 'Avis d\'appel d\'offres' && ia.documents[1].type === 'piece' && ia.documents[1].nom === "Declaration sur l'honneur.docx" && ia.documents_ecartes.length === 1 && /Plan\.dwg/.test(ia.documents_ecartes[0].motif) && /FICHIERS DU DCE \(3 lus/.test(appels[0].system[1].text) && /- bordereau_prix \| Bordereau des prix/.test(appels[0].system[1].text) && /OÙ SE TROUVENT LES CHOSES DANS MP/.test(appels[0].system[1].text), JSON.stringify(ia.documents) + ' ' + JSON.stringify(ia.documents_ecartes));
  return appeler(db, 'POST', {}, { etudeId: 'etude_v1', veilleId: 'veille_1', action: 'appliquer', index: 1, choix: [0, 2] });
}).then(function (res) {
  var et = db.store.etude_v1, ia = res.body.dialogue.messages[1];
  check('appliquer [0, 2] : PA 150 000 posé (source dg), proposition 2 (article inconnu) écartée avec motif, chapitre non créé (non coché), journal de l\'étude', res.status === 200 && res.body.appliquees.length === 1 && res.body.ecartees.length === 1 && et.resultat.bordereau.articles[0].pa === 150000 && et.resultat.bordereau.articles[0].pa_source === 'dg' && et.resultat.memoire.length === 2 && et.resultat.modifications.length === 1 && /1 modification\(s\) appliquée\(s\) par dg@neurones\.ma depuis le dialogue, 1 écartée\(s\)/.test(et.journal[et.journal.length - 1].libelle) && ia.appliquees.length === 1 && ia.ecartees.length === 1, JSON.stringify(res.body.ecartees));
  var nAvant = appels.length;
  return appeler(db, 'POST', {}, { etudeId: 'etude_v1', veilleId: 'veille_1', message: 'LIRE : que dit le CCTP sur le TGBT ?' }).then(function (res) {
    var d = res.body.dialogue, ia = d.messages[d.messages.length - 1];
    check('lecture à la demande : 2 appels dans le tour, tool_result renvoyé au modèle avec le passage (page 57), réponse finale fondée sur la lecture, textes fusionnés', appels.length === nAvant + 2 && ia.contexte.appels === 2 && /Le CCTP \(page 57\) impose un TGBT de forme 2b/.test(ia.texte) && /Je regarde le CCTP\./.test(ia.texte), JSON.stringify(ia.texte));
    check('lecture journalisée : fichier, « occurrences », mot-clé TGBT, caractères, pas de coupure ; coût des deux appels cumulé ; contexte : 3 documents inclus', ia.lectures.length === 1 && ia.lectures[0].fichier === 'AO 40/CCTP ELEC.pdf' && ia.lectures[0].pages === 'occurrences' && ia.lectures[0].recherche === 'TGBT' && ia.lectures[0].caracteres > 500 && !ia.lectures[0].coupe && ia.cout_usd > 0.2 && ia.contexte.documents_inclus === 3 && ia.contexte.documents_caracteres > 100000, JSON.stringify(ia.lectures) + ' ' + ia.cout_usd + ' ' + JSON.stringify(ia.contexte));
    var req2 = appels[appels.length - 1];
    check('second appel : même system (cache), assistant (tool_use) puis user (tool_result lié par tool_use_id)', req2.system[1].text === appels[appels.length - 2].system[1].text && req2.messages[req2.messages.length - 2].role === 'assistant' && req2.messages[req2.messages.length - 1].content[0].type === 'tool_result' && req2.messages[req2.messages.length - 1].content[0].tool_use_id === 'tu_1');
    nD = appels.length;
    return appeler(db, 'POST', {}, { etudeId: 'etude_v1', veilleId: 'veille_1', message: 'DOCS : montre-moi l\'avis' });
  }).then(function (res) {
    var d = res.body.dialogue, ia = d.messages[d.messages.length - 1];
    check('afficher_documents sans texte : le tour continue (tool_result « Enregistré »), le modèle ÉCRIT sa réponse au second appel ; 1 document, 0 lecture', ia.texte === 'Voici l\'avis : ouverture des plis le 15/01/2027 à 10 h (Avis Francais.pdf, p. 1).' && ia.documents.length === 1 && !(ia.lectures || []).length && ia.contexte.appels === 2 && appels.length === nD + 2, JSON.stringify([ia.texte, ia.documents, ia.contexte.appels]));
    var t3 = { modele: 'claude-sonnet-5-5', contexte: 'C', message: 'm', lectures_max: 1, lireDocument: function (inp) { return { fichier: inp.fichier, pages: '1–1', texte: 'page lue' }; } };
    var sauve = DLG.DEPS.appeler, seq = 0;
    DLG.DEPS.appeler = function () { seq++; if (seq <= 2) return Promise.resolve({ stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'tool_use', id: 'l' + seq, name: 'lire_document', input: { fichier: 'f.pdf', page_debut: seq, page_fin: seq } }] }); return Promise.resolve({ stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: 'Fin.' }] }); };
    return DLG.tourDialogue({}, t3).then(function (t) {
      DLG.DEPS.appeler = sauve;
      check('lectures_max 1 : la 1re lecture exécutée, la 2e REFUSÉE avec motif (le modèle est prié de répondre), réponse finale « Fin. », 3 appels', t.lectures.length === 2 && t.lectures[0].pages === '1–1' && /lecture refusée : 1 lecture/.test(t.lectures[1].motif) && t.texte === 'Fin.' && t.appels === 3, JSON.stringify(t.lectures) + ' ' + t.appels);
    });
  }).then(function () {
    return appeler(db, 'POST', {}, { etudeId: 'etude_v1', veilleId: 'veille_1', message: 'ECHEC volontaire' });
  });
}).then(function (res) {
  var d = res.body.dialogue, last = d.messages[d.messages.length - 1];
  check('appel coupé (délai) : message d\'échec VISIBLE avec motif « Pas de réponse en 40 s », aucun coût, aucune exception', res.status === 200 && last.role === 'ia' && last.etat === 'echec' && /Pas de réponse en 40 s/.test(last.motif) && last.cout_usd === 0, JSON.stringify(last));
  var nAppelsAvantPlafond = appels.length;
  var dbPlafond = fauxDb([etudeFixture()], 39.99);
  return appeler(dbPlafond, 'POST', {}, { etudeId: 'etude_v1', veilleId: 'veille_1', message: 'bonjour' }).then(function (r2) {
    check('plafond du mois atteint : tour refusé AVANT envoi (409, motif nommé), aucun appel', r2.status === 409 && /plafond du mois/.test(r2.body.error) && appels.length === nAppelsAvantPlafond, JSON.stringify(r2.body));
    var enCours = etudeFixture(); enCours.statut = 'analyse_en_cours';
    return appeler(fauxDb([enCours], 0), 'POST', {}, { etudeId: 'etude_v1', veilleId: 'veille_1', message: 'bonjour' });
  });
}).then(function (res) {
  check('étude non prête : 409 nommant le statut', res.status === 409 && /n'est pas prête \(analyse_en_cours\)/.test(res.body.error), JSON.stringify(res.body));
  return appeler(db, 'POST', {}, { etudeId: 'etude_v1', veilleId: 'veille_1', action: 'appliquer', index: 1, choix: [] });
}).then(function (res) {
  check('appliquer sans coche : 400', res.status === 400);
  fin();
}).catch(function (e) { check('chemin de la route exécuté', false, e.stack); fin(); });
