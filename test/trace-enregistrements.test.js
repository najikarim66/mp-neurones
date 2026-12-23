/* =========================================================================
 * GATE « trace de chaque enregistrement » (par délégation du directeur, boîte MP message 030, 23/12/2026).
 * Le 23/12 au matin, la question « mes clics sont-ils passés ? » n'avait pas de réponse : MP ne gardait la trace ni d'un refus ni d'un échec.
 *
 * EXÉCUTE api/lib/trace-enregistrements.js et le point d'entrée de l'API :
 *  - une ligne par requête qui écrit : qui, quand, route, geste, fiche, réussi / refusé / en erreur, motif du refus ;
 *  - JAMAIS une valeur saisie, un montant, un nom autre que l'auteur — PIÈGE : un corps de requête rempli de valeurs ;
 *  - une lecture ne laisse rien ; la relecture de la trace ne se trace pas elle-même ;
 *  - conservation en paramètre (90 jours par défaut) ;
 *  - une panne de la trace n'empêche JAMAIS un enregistrement : base en panne, base trop lente ;
 *  - la relecture ne rend jamais l'identifiant d'une fiche.
 * node pur, sans réseau ni base.
 * ========================================================================= */
'use strict';
var fs = require('fs'), path = require('path');
var T = require('../api/lib/trace-enregistrements.js');
var count = 0, fails = [];
function check(nom, cond, detail) { count++; if (cond) console.log('  OK   ' + nom); else { console.log('  FAIL ' + nom + (detail ? '  -> ' + detail : '')); fails.push(nom); } }
function eq(nom, a, b) { check(nom, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' != ' + JSON.stringify(b)); }
var QUAND = '2026-12-23T09:56:10.000Z';
function L(o) { return T.ligne(Object.assign({ maintenant: QUAND, alea: 7, auteur: 'personne.fictive@exemple.test', fn: 'data' }, o)); }

(async function () {
  console.log('\n=== Une ligne par écriture : qui, quand, route, geste, fiche, résultat ===');
  var PIEGE = { id: 'm_1', ref: 'MRC-SECRET-99', titre: 'Intitulé confidentiel', maitre_ouvrage: 'Client Confidentiel', montant: 1234567.89, banque: 'Banque Confidentielle', num: '810012624000694066', personne_nom: 'Nom Confidentiel', objet: 'Objet confidentiel' };
  var ok = L({ req: { method: 'POST', params: { container: 'mp_marches' }, body: PIEGE }, res: { status: 200, body: PIEGE } });
  eq('enregistrement réussi d\'une fiche', [ok.par, ok.le, ok.jour, ok.route, ok.methode, ok.geste, ok.fiche.genre, ok.fiche.id, ok.resultat, ok.code, ok.motif], ['personne.fictive@exemple.test', QUAND, '2026-12-23', 'data', 'POST', 'enregistrer', 'mp_marches', 'm_1', 'reussi', 200, null]);
  var texte = JSON.stringify(ok);
  check('PIÈGE : aucune valeur saisie dans la ligne (référence, intitulé, client, montant, banque, numéro, nom, objet)', !/SECRET|confidentiel|Confidentiel|1234567|810012624000694066/.test(texte), texte);
  eq('les seuls champs d\'une ligne', Object.keys(ok).sort(), ['code', 'fiche', 'geste', 'id', 'jour', 'le', 'methode', 'motif', 'par', 'resultat', 'route', 'ttl', 'type_doc']);
  var act = L({ fn: 'cautionAnnulation', req: { method: 'POST', body: { action: 'annuler', cautionId: 'c_9', marcheId: 'm_1', motif: 'saisie en double — texte libre de la personne' } }, res: { status: 200, body: { ok: true } } });
  eq('un geste nommé (action) et la fiche la plus précise ; le motif SAISI par la personne n\'est pas gardé', [act.geste, act.fiche.id, act.fiche.par, act.resultat, JSON.stringify(act).indexOf('saisie en double') < 0], ['annuler', 'c_9', 'cautionId', 'reussi', true]);
  var sup = L({ req: { method: 'DELETE', params: { container: 'mp_marches', id: 'm_2' }, query: { pk: 'm_2' } }, res: { status: 204 } });
  eq('suppression', [sup.geste, sup.fiche.id, sup.resultat, sup.code], ['supprimer', 'm_2', 'reussi', 204]);

  console.log('\n=== Refusé et en erreur : dits, avec le motif du serveur ===');
  var refus = L({ fn: 'contratLecture', req: { method: 'POST', body: { action: 'abandonner', lecture_id: 'lec_3' } }, res: { status: 409, body: { error: 'Cette lecture est déjà confirmée : elle ne se ferme pas' } } });
  eq('refus du serveur (409) : résultat, code et motif', [refus.resultat, refus.code, refus.motif], ['refuse', 409, 'Cette lecture est déjà confirmée : elle ne se ferme pas']);
  var refus200 = L({ fn: 'ordreService', req: { method: 'POST', body: { action: 'lire', marcheId: 'm_1', data_base64: 'AAAA' } }, res: { status: 200, body: { ok: false, refus: 'autre_marche', raison: 'la référence lue désigne un autre marché' } } });
  eq('réponse 200 qui refuse (ok: false) : un refus, jamais une réussite', [refus200.resultat, refus200.motif], ['refuse', 'la référence lue désigne un autre marché']);
  var err = L({ req: { method: 'POST', params: { container: 'mp_marches' }, body: { id: 'm_1' } }, res: { status: 500, body: { error: 'base indisponible' } } });
  eq('erreur du serveur (500)', [err.resultat, err.code, err.motif], ['erreur', 500, 'base indisponible']);
  var exc = L({ req: { method: 'POST', body: { id: 'm_1' } }, res: undefined, exception: new Error('le traitement a levé une exception') });
  eq('exception non rattrapée : tracée en erreur', [exc.resultat, exc.code, exc.motif], ['erreur', 500, 'le traitement a levé une exception']);
  check('un nombre long dans le motif (montant, numéro) n\'entre pas dans la trace', T.motifDe({ error: 'Montant 1 250 000,00 refusé pour 810012624000694066' }).indexOf('250') < 0 && T.motifDe({ error: 'x 810012624000694066' }).indexOf('8100') < 0);
  eq('sans personne connectée (appel d\'un automate) : dit comme tel', L({ auteur: null, fn: 'relanceHebdo', req: { method: 'POST', body: {} }, res: { status: 200, body: { ok: true } } }).par, 'automate (sans personne connectée)');

  console.log('\n=== Ce qui ne se trace pas ===');
  eq('une lecture (GET, HEAD, OPTIONS) ne laisse rien', [L({ req: { method: 'GET' }, res: { status: 200 } }), L({ req: { method: 'HEAD' }, res: { status: 200 } }), L({ req: { method: 'OPTIONS' }, res: { status: 200 } })], [null, null, null]);
  eq('un POST qui ne fait que lire (lister, mesurer, apercu) ne laisse rien', [L({ req: { method: 'POST', body: { action: 'lister' } }, res: { status: 200 } }), L({ req: { method: 'POST', body: { action: 'mesurer' } }, res: { status: 200 } }), L({ req: { method: 'POST', body: { action: 'apercu' } }, res: { status: 200 } })], [null, null, null]);
  eq('la relecture de la trace ne se trace pas', L({ fn: 'tracesEnregistrements', req: { method: 'POST', body: {} }, res: { status: 200 } }), null);

  console.log('\n=== Conservation en paramètre ===');
  eq('90 jours par défaut ; le paramètre du directeur est suivi ; une valeur absurde revient à 90', [T.JOURS_DEFAUT, ok.ttl, L({ jours: 30, req: { method: 'POST', body: {} }, res: { status: 200 } }).ttl, T.jours(0), T.jours('abc'), T.jours(99999), T.jours(365)], [90, 90 * 86400, 30 * 86400, 90, 90, 90, 365]);

  console.log('\n=== Une panne de la trace n\'empêche JAMAIS un enregistrement ===');
  var avert = [];
  var r1 = await T.ecrire(ok, { ecrire: function () { return Promise.reject(new Error('base de la trace en panne')); }, avertir: function (m) { avert.push(m); } });
  eq('base en panne : rien ne remonte, la panne est dite au journal technique par son seul message', [r1.trace, avert.length, /base de la trace en panne/.test(avert[0]), /SECRET|m_1/.test(avert[0])], [false, 1, true, false]);
  var r2 = await T.ecrire(ok, { ecrire: function () { throw new Error('exception immédiate'); } });
  eq('exception immédiate : avalée', r2.trace, false);
  var t0 = Date.now(), r3 = await T.ecrire(ok, { delaiMs: 60, ecrire: function () { return new Promise(function () { /* ne répond jamais */ }); } });
  check('base qui ne répond pas : on n\'attend pas au-delà du délai (ici 60 ms)', r3.trace === false && r3.raison === 'délai dépassé' && Date.now() - t0 < 1500);
  var ecrits = []; var r4 = await T.ecrire(ok, { ecrire: function (d) { ecrits.push(d); return Promise.resolve(); } });
  eq('cas normal : une ligne écrite ; une lecture : rien', [r4.trace, ecrits.length, (await T.ecrire(null, { ecrire: function () { ecrits.push(1); } })).trace, ecrits.length], [true, 1, false, 1]);

  console.log('\n=== Le point d\'entrée de l\'API : la trace est posée à la sortie, autour de tout ===');
  var src = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');
  check('un seul point d\'entrée : il traite, puis trace, puis relance l\'exception s\'il y en a une', /module\.exports = async function \(context, req\) \{\s*const fn = context\.executionContext\.functionName;\s*let exception = null;\s*try \{ await traiterRequete\(context, req, fn\); \} catch \(e\) \{ exception = e; \}\s*await tracer\(context, req, fn, exception\);\s*if \(exception\) throw exception;\s*\};/.test(src));
  check('la trace elle-même ne peut pas faire échouer la requête (tout est dans un try)', /async function tracer\(context, req, fn, exception\) \{\s*try \{[\s\S]{0,900}\} catch \(e\) \{ \/\* la trace ne fait jamais échouer une requête \*\/ \}\s*\}/.test(src));
  check('conteneur à durée de vie par ligne, une partition par jour', /createIfNotExists\(\{ id: TRACE\.CONTENEUR, partitionKey: \{ paths: \["\/jour"\] \}, defaultTtl: -1 \}\)/.test(src));
  check('relecture réservée au directeur', /if \(fn === "tracesEnregistrements"\) \{[\s\S]{0,600}peutBasculerGarde\(role\)\) \{ context\.res = \{ status: 403/.test(src));
  check('la route de relecture est déclarée (function.json, GET seulement)', (function () { try { var j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'api', 'tracesEnregistrements', 'function.json'), 'utf8')); return j.bindings[0].route === 'traces-enregistrements' && j.bindings[0].methods.join() === 'get'; } catch (e) { return false; } })());
  check('rien de la trace n\'est écrit au journal technique hors le message d\'une panne', !/console\.(log|error|warn)/.test(fs.readFileSync(path.join(__dirname, '..', 'api', 'lib', 'trace-enregistrements.js'), 'utf8')));

  console.log('\n=== Relecture : des nombres, puis les lignes — jamais l\'identifiant d\'une fiche ===');
  var S = T.synthese([ok, refus, err, act, { type_doc: 'autre' }], { fiche: 'm_1' });
  eq('nombres par résultat et par geste', [S.total, S.par_resultat, S.par_geste.enregistrer, S.par_geste.abandonner], [4, { reussi: 2, refuse: 1, erreur: 1 }, 2, 1]);
  check('aucun identifiant de fiche dans la relecture ; on dit seulement si la ligne désigne la fiche demandée', !/m_1|c_9|lec_3/.test(JSON.stringify(S)) && S.lignes.filter(function (x) { return x.meme_fiche; }).length === 2);
  eq('au-delà de la limite : le nombre non montré est DIT', (function () { var X = []; for (var i = 0; i < 5; i++) X.push(Object.assign({}, ok, { le: '2026-12-23T09:5' + i + ':00.000Z' })); var s = T.synthese(X, { max: 3 }); return [s.total, s.montrees, s.non_montrees]; })(), [5, 3, 2]);

  console.log('\n=== Message 031 : la page du directeur — gestes et écrans dits avec les mots que la personne voit ===');
  var P = require('../api/lib/trace-libelles.js'), U = require('../public/enregistrements-ui.js');
  eq('une fiche enregistrée par la route générique : dite par son nom de métier', [P.dire(ok), P.dire(sup), P.dire(L({ req: { method: 'POST', params: { container: 'mp_cautions' }, body: { id: 'c' } }, res: { status: 200 } }))], [{ geste: 'Enregistrer la fiche d\'un marché', ecran: 'Marchés' }, { geste: 'Supprimer la fiche d\'un marché', ecran: 'Marchés' }, { geste: 'Enregistrer une caution', ecran: 'Cautions bancaires' }]);
  eq('un geste nommé : sa phrase et son écran', [P.dire(act), P.dire(refus), P.dire(refus200)], [{ geste: 'Annuler une caution', ecran: 'Cautions bancaires' }, { geste: 'Fermer une lecture du contrat sans rien poser', ecran: 'Marchés' }, { geste: 'Déposer et lire un ordre de service', ecran: 'Marchés' }]);
  eq('route ou conteneur inconnu : dit « non répertorié », jamais le nom technique', [P.dire({ route: 'routeNouvelle', geste: 'x' }), P.dire({ route: 'data', geste: 'enregistrer', fiche: { genre: 'mp_inconnu' } })], [{ geste: 'Geste non répertorié', ecran: 'Écran non répertorié' }, { geste: 'Enregistrer une fiche', ecran: 'Écran non répertorié' }]);
  /* CLIQUET : toute fonction de l'API qui accepte une écriture a son libellé — un geste nouveau ne peut pas arriver « non répertorié » par oubli. */
  var apiDir = path.join(__dirname, '..', 'api'), sansLibelle = [];
  fs.readdirSync(apiDir).forEach(function (d) { var fj = path.join(apiDir, d, 'function.json'); if (!fs.existsSync(fj)) return; var b = JSON.parse(fs.readFileSync(fj, 'utf8')).bindings[0]; var ecrit = (b.methods || []).some(function (m) { return ['post', 'put', 'patch', 'delete'].indexOf(String(m).toLowerCase()) >= 0; }); if (ecrit && d !== 'data' && !P.ROUTES[d]) sansLibelle.push(d); });
  eq('CLIQUET : toute route qui écrit a son libellé en clair (liste des routes sans libellé)', sansLibelle, []);
  var mp = (fs.readFileSync(path.join(apiDir, 'index.js'), 'utf8').match(/const ALLOWED = (?:new Set\()?\[([^\]]+)\]/) || [])[1] || '';
  var conteneurs = (mp.match(/mp_[a-z_]+/g) || []).filter(function (c) { return !P.FICHES[c]; });
  check('la liste des conteneurs ouverts est bien lue (au moins 10)', (mp.match(/mp_[a-z_]+/g) || []).length >= 10);
  eq('CLIQUET : tout conteneur ouvert à la route générique a son nom de métier', conteneurs, []);
  var V = P.page([ok, refus, err, act, refus200, { type_doc: 'autre' }], {});
  eq('la page : les refus et les erreurs D\'ABORD, puis les réussites', V.lignes.map(function (x) { return x.resultat; }), ['refuse', 'erreur', 'refuse', 'reussi', 'reussi'].sort(function (a, b) { return (a === 'reussi') - (b === 'reussi'); }));
  eq('la page : nombres du jour', [V.du_jour, V.personnes.length], [{ total: 5, reussis: 2, refuses: 2, en_erreur: 1 }, 1]);
  eq('ce que porte une ligne de la page : rien de plus que la trace, ni route, ni code, ni fiche', Object.keys(V.lignes[0]).sort(), ['ecran', 'geste', 'le', 'motif', 'par', 'resultat', 'resultat_dit']);
  check('aucun identifiant ni nom de route dans la page', !/m_1|c_9|lec_3|contratLecture|cautionAnnulation|ordreService|mp_marches|"data"/.test(JSON.stringify(V)));
  eq('filtres : par résultat, par personne ; une réussite ne montre jamais de motif', [P.page([ok, refus, err], { resultat: 'refuse' }).lignes.length, P.page([ok, refus, err], { par: 'personne.fictive@exemple.test' }).filtrees.total, P.page([ok, refus, err], { par: 'autre@exemple.test' }).filtrees.total, V.lignes.filter(function (x) { return x.resultat === 'reussi' && x.motif; }).length], [1, 3, 0, 0]);
  eq('au-delà de la limite : le nombre non montré est dit', (function () { var X = []; for (var i = 0; i < 6; i++) X.push(Object.assign({}, ok, { le: '2026-12-23T09:5' + i + ':00.000Z' })); var p = P.page(X, { max: 4 }); return [p.montrees, p.non_montrees]; })(), [4, 2]);
  var h = U.html({ filtres: { jour: '2026-12-23' }, rep: Object.assign({ jour: '2026-12-23', conservation_jours: 90 }, V) });
  check('LECTURE SEULE : aucun bouton, aucun formulaire d\'envoi, aucune action dans la page', !/<button|<form|onclick=|data-action=/.test(h));
  check('la page dit qu\'elle est en lecture seule, la durée de conservation, et que rien de saisi n\'est gardé', /Lecture seule : rien ne se modifie ni ne se supprime ici/.test(h) && /conservée 90 jours/.test(h) && /jamais ce qui a été saisi/.test(h));
  check('le bloc « à regarder d\'abord » précède les réussites ; le résultat est dit en mots avec un signe', h.indexOf('data-enr-bloc="a-regarder"') > 0 && h.indexOf('data-enr-bloc="a-regarder"') < h.indexOf('data-enr-bloc="reussis"') && />Refusé</.test(h) && />En erreur</.test(h) && />Réussi</.test(h));
  check('aucun nom technique ni identifiant à l\'écran', !/contratLecture|cautionAnnulation|mp_marches|m_1|lec_3|tr_2026/.test(h));
  check('trois filtres étiquetés : jour, personne, résultat', /<label for="enr-jour">Jour<\/label>/.test(h) && /<label for="enr-par">Personne<\/label>/.test(h) && /<label for="enr-res">Résultat<\/label>/.test(h));
  check('jour sans enregistrement, filtres sans résultat, refus, panne : chacun a sa phrase', /Aucun enregistrement le 20\/12\/2026/.test(U.html({ filtres: {}, rep: Object.assign({ jour: '2026-12-20' }, P.page([], {})) })) && /Aucune ligne ne correspond à ces filtres, sur 3 enregistrements/.test(U.html({ filtres: {}, rep: Object.assign({ jour: '2026-12-23' }, P.page([ok, refus, err], { par: 'autre@exemple.test' })) })) && /réservée au directeur/.test(U.html({ refus: true })) && /ne se lit pas pour le moment/.test(U.html({ erreur: 'erreur 500 du serveur' })));
  check('aucune couleur écrite dans la page : jetons de la charte seulement', !/#[0-9a-fA-F]{3,8}\b/.test(U.CSS) && !/rgb\(/.test(U.CSS));
  check('la vue « page » est servie par la route du directeur, filtres bornés', /if \(q\.vue === "page"\) \{[\s\S]{0,500}TRACE_LIBELLES\.page\(lignes, \{ par:/.test(src) && /\["reussi", "refuse", "erreur"\]\.indexOf\(String\(q\.resultat/.test(src));

  console.log('\n---------------------------------------------------------------');
  if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' échecs -> ' + fails.join(' | ')); process.exit(1); }
  console.log('VERT : ' + count + ' / ' + count + ' assertions OK');
})().catch(function (e) { console.log('ERREUR', e); process.exit(1); });
