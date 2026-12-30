/* =========================================================================
 * GATE — page d'entrée des liens /lien.html (message 038, accord du directeur le 30/12/2026) : la SEULE page ouverte sans connexion.
 *  1. Règles d'accès : la liste des adresses ouvertes est FERMÉE ; une adresse de plus, un joker, et la gate échoue.
 *  2. La page ne contient aucune donnée, n'appelle rien, ne charge rien.
 *  3. Sa logique est EXÉCUTÉE : seuls les écrans de la liste sont retenus ; quelle que soit l'adresse reçue, elle n'envoie que vers « / ».
 * La gate se prouve elle-même : des versions trafiquées de la configuration et de la page DOIVENT être refusées.
 * Sans dépendance. Lancer : node test/lien-entree.test.js
 * ========================================================================= */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fails = [], count = 0;
function check(nom, ok, detail) { count++; console.log((ok ? '  OK   ' : '  FAIL ') + nom + (ok || !detail ? '' : '  -> ' + detail)); if (!ok) fails.push(nom); }
var pub = path.join(__dirname, '..', 'public');
var config = JSON.parse(fs.readFileSync(path.join(pub, 'staticwebapp.config.json'), 'utf8'));
var page = fs.readFileSync(path.join(pub, 'lien.html'), 'utf8').replace(/\r\n/g, '\n');

/* 1. Accès */
var OUVERTES = ['/api/cockpit-synthese', '/api/etudes-tick', '/api/health', '/api/relance-hebdo', '/lien.html'];
function defautAcces(c) {
  var r = c.routes || [], fin = r[r.length - 1] || {};
  var ouvertes = r.filter(function (x) { return !Array.isArray(x.allowedRoles) || x.allowedRoles.indexOf('anonymous') >= 0; }).map(function (x) { return x.route; }).sort();
  if (JSON.stringify(ouvertes) !== JSON.stringify(OUVERTES)) return 'adresses ouvertes : ' + ouvertes.join(', ');
  if (fin.route !== '/*' || JSON.stringify(fin.allowedRoles) !== '["authenticated"]') return 'la dernière règle doit réserver tout le reste aux personnes connectées';
  if (c.navigationFallback) return 'un repli de navigation servirait une autre page';
  return null;
}
function copie(f) { var c = JSON.parse(JSON.stringify(config)); f(c); return c; }
console.log('\n=== Règles d\'accès ===');
check('une seule page ouverte sans connexion, avec les quatre routes déjà ouvertes', defautAcces(config) === null, defautAcces(config));
check('refusé : une autre page ouverte', !!defautAcces(copie(function (c) { c.routes.unshift({ route: '/index.html', allowedRoles: ['anonymous'] }); })));
check('refusé : un joker', !!defautAcces(copie(function (c) { c.routes.forEach(function (r) { if (r.route === '/lien.html') r.route = '/lien*'; }); })));
check('refusé : une règle sans rôle', !!defautAcces(copie(function (c) { c.routes.unshift({ route: '/api/data/*' }); })));
check('refusé : tout ouvert', !!defautAcces(copie(function (c) { c.routes[c.routes.length - 1].allowedRoles.push('anonymous'); })));
check('refusé : la règle finale retirée', !!defautAcces(copie(function (c) { c.routes.pop(); })));

/* 2 et 3. La page */
var ATTENDUS = ['dashboard', 'ao', 'veille', 'etudes', 'coffre', 'references', 'marches', 'cautions', 'releves', 'paiements', 'rapports', 'indices', 'import', 'parametres', 'enregistrements'];
var HOSTILES = ['https://exemple.test', '//exemple.test', '/\\exemple.test', 'javascript:alert(1)', 'data:text/html,x', '/api/data/mp_marches', '../index.html', 'etude:veille_1', 'etude', 'VEILLE', 'veille ', ' veille', 'veille/', 'veille#cautions', 'veille?x=1', '%76eille', 'constructor', '__proto__', 'toString', 'inconnu', '<img src=x onerror=alert(1)>', ''];
function ouvrir(html, hash, stockageRefuse) {
  var garde = { mp_lien: 'reste_ancien' }, envois = [], autres = [];
  var interdit = function (nom) { return function () { autres.push(nom); }; };
  var lieu = { hash: hash === '' ? '' : '#' + hash, replace: function (u) { envois.push(u); }, assign: interdit('assign') };
  Object.defineProperty(lieu, 'href', { get: function () { return ''; }, set: function () { autres.push('href'); } });
  var st = { removeItem: function (k) { if (stockageRefuse) throw new Error('refusé'); delete garde[k]; }, setItem: function (k, v) { if (stockageRefuse) throw new Error('refusé'); garde[k] = v; }, getItem: interdit('getItem') };
  var w = { sessionStorage: st, open: interdit('open'), fetch: interdit('fetch') };
  Object.defineProperty(w, 'location', { get: function () { return lieu; }, set: function () { autres.push('location'); } });
  var bac = { window: w, document: { write: interdit('write') }, fetch: interdit('fetch'), XMLHttpRequest: interdit('xhr') };
  (html.match(/<script>[\s\S]*?<\/script>/g) || []).forEach(function (s) { vm.runInNewContext(s.replace(/<\/?script>/g, ''), bac); });
  return { garde: garde, envois: envois, autres: autres };
}
function defautPage(html) {
  var visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|title)>[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (visible !== 'Ouverture de MP… Le JavaScript est désactivé : ouvrir MP .') return 'texte affiché : ' + visible;
  if (/\s(src|action|srcset|on[a-z]+)\s*=|<(link|iframe|form|img|object|embed|base)\b|http-equiv|@import|url\(|https?:|\/api\//i.test(html)) return 'la page charge ou appelle quelque chose';
  if ((html.match(/href="[^"]*"/g) || []).join() !== 'href="/"') return 'un lien mène ailleurs que vers MP';
  if ((html.match(/<script/g) || []).length !== 1) return 'un seul script attendu';
  var i, r;
  for (i = 0; i < ATTENDUS.length; i++) { r = ouvrir(html, ATTENDUS[i]); if (JSON.stringify(r) !== JSON.stringify({ garde: { mp_lien: ATTENDUS[i] }, envois: ['/'], autres: [] })) return ATTENDUS[i] + ' : ' + JSON.stringify(r); }
  for (i = 0; i < HOSTILES.length; i++) { r = ouvrir(html, HOSTILES[i]); if (JSON.stringify(r) !== JSON.stringify({ garde: {}, envois: ['/'], autres: [] })) return 'accepté : « ' + HOSTILES[i] + ' » ' + JSON.stringify(r); }
  r = ouvrir(html, 'veille', true); if (r.envois.join() !== '/') return 'stockage refusé : MP ne s\'ouvre pas';
  return null;
}
function trafiquer(a, b) { if (page.indexOf(a) < 0) throw new Error('ancre absente : ' + a); return page.replace(a, b); }
console.log('\n=== La page : ' + ATTENDUS.length + ' écrans admis, ' + HOSTILES.length + ' adresses refusées ===');
check('aucune donnée, aucun appel, liste fermée, un seul départ vers « / »', defautPage(page) === null, defautPage(page));
check('refusé : la page suit l\'adresse reçue', !!defautPage(trafiquer("replace('/')", 'replace(demande)')));
check('refusé : la liste n\'est plus vérifiée', !!defautPage(trafiquer('ECRANS.indexOf(demande) >= 0', 'demande')));
check('refusé : un écran hors liste', !!defautPage(trafiquer("['dashboard'", "['inconnu', 'dashboard'")));
check('refusé : un appel au serveur', !!defautPage(trafiquer('(function () {', "(function () { fetch('/x');")));
check('refusé : une donnée affichée', !!defautPage(trafiquer('Ouverture de MP…', 'Ouverture de MP… 34 marchés')));

console.log('---------------------------------------------------------------');
if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' en échec'); process.exit(1); }
console.log('VERT : ' + count + ' / ' + count + ' assertions OK');
