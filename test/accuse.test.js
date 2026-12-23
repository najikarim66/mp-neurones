/* =========================================================================
 * GATE « accusé d'enregistrement » (boîte MP message 028, 23/12/2026).
 * Défaut signalé par le directeur : « à chaque fois que je fais enregistrer dans n'importe quelle page, je n'ai pas la confirmation à l'écran ».
 *
 * 1. Les règles PURES du composant unique public/accuse.js sont EXÉCUTÉES : mots de la réussite, mots de chaque échec (serveur, refus,
 *    session expirée, réseau coupé, enregistrement suspendu), verbe du bouton, ce qui a été écrit, forme annoncée aux lecteurs d'écran.
 * 2. CLIQUET : aucune écriture ne peut contourner le composant. Toute requête du front passe par apiFetch (qui passe par MPAccuse.requete) ;
 *    un appel direct au réseau n'est admis que dans une liste nommée de LECTURES, ou enveloppé par MPAccuse.requete sur la même ligne.
 *    Un geste nouveau qui écrirait à côté fait échouer cette gate. Les invites du navigateur (confirm, prompt) ne peuvent plus augmenter.
 * Le comportement à l'écran (bouton occupé, double clic, fenêtre qui reste, saisie intacte) est joué par e2e/accuse.spec.js.
 * node pur, sans réseau ni dépendance.
 * ========================================================================= */
'use strict';
var fs = require('fs'), path = require('path');
var A = require('../public/accuse.js');
var count = 0, fails = [];
function check(nom, cond, detail) { count++; if (cond) console.log('  OK   ' + nom); else { console.log('  FAIL ' + nom + (detail ? '  -> ' + detail : '')); fails.push(nom); } }
function eq(nom, a, b) { check(nom, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' != ' + JSON.stringify(b)); }

console.log('\n=== Réussite : des mots, avec l\'heure et ce qui a été enregistré ===');
var d = new Date(2026, 11, 23, 9, 56, 0);
eq('heure à la française', A.heure(d), '09h56');
eq('« Enregistré à 09h56 — fiche du marché »', A.motsReussite('Enregistré', d, 'fiche du marché'), { titre: 'Enregistré à 09h56', suite: 'fiche du marché' });
eq('le verbe du bouton donne ce qu\'il dit pendant l\'envoi et ce qui est fait', [A.verbesDe('Enregistrer'), A.verbesDe('Confirmer'), A.verbesDe('Oui, fermer'), A.verbesDe('Déposer et lire'), A.verbesDe('Supprimer'), A.verbesDe('+ Accusé de la banque'), A.verbesDe('', true)],
  [['Enregistrement…', 'Enregistré'], ['Confirmation…', 'Confirmé'], ['Fermeture…', 'Fermé'], ['Dépôt…', 'Déposé'], ['Suppression…', 'Supprimé'], ['Enregistrement…', 'Enregistré'], ['Dépôt…', 'Déposé']]);
eq('ce qui a été écrit est dit par son nom de métier, jamais par l\'adresse', [A.quoiDe('/api/data/mp_marches'), A.quoiDe('/api/caution-annulation'), A.quoiDe('/api/contrat-lecture'), A.quoiDe('/api/ordre-service'), A.quoiDe('/api/parametres-mp'), A.quoiDe('/api/inconnu')],
  ['fiche du marché', 'caution', 'contrat (PDF)', 'ordre de service', 'paramètres', null]);

console.log('\n=== Échec : ce qui n\'a pas été enregistré, pourquoi, quoi faire — la saisie est conservée ===');
function mots(err, bouton) { return A.motsEchec(A.classer(err), bouton); }
var e500 = mots({ message: 'HTTP 500: {"error":"base indisponible"}', status: 500 }, 'Enregistrer');
check('erreur du serveur : dite avec son code, sa raison, la saisie conservée, le geste à refaire', /serveur a répondu par une erreur \(500\)/.test(e500.titre) && /base indisponible/.test(e500.suite) && /toujours à l'écran/.test(e500.suite) && /recliquez sur « Enregistrer »/.test(e500.suite));
var e409 = mots({ message: 'HTTP 409: {"error":"Cette lecture est déjà confirmée"}', status: 409 }, 'Oui, fermer');
check('refus du serveur : sa raison en clair, pas le code brut ni le JSON', /refusé/.test(e409.titre) && /Cette lecture est déjà confirmée/.test(e409.suite) && !/\{|HTTP/.test(e409.suite));
var e401 = mots({ message: 'HTTP 401: ', status: 401 }, 'Enregistrer');
check('session expirée (401, 403, ou page de connexion reçue) : « Vous n\'êtes plus connecté : rien n\'a été enregistré », lien pour se reconnecter', /Vous n'êtes plus connecté : rien n'a été enregistré/.test(e401.titre) && e401.lien === true && /toujours à l'écran/.test(e401.suite) && A.classer({ message: 'HTTP 403: x', status: 403 }).genre === 'deconnecte' && A.classer({ message: 'x', acc_html: true }).genre === 'deconnecte');
var eNet = mots(new TypeError('Failed to fetch'), 'Enregistrer');
check('réseau coupé : dit comme tel, la saisie conservée', /Connexion coupée : rien n'a été enregistré/.test(eNet.titre) && /toujours à l'écran/.test(eNet.suite));
check('enregistrement suspendu par la garde de version : dit comme tel', /suspendu/.test(mots({ message: 'Version périmée : rechargez', acc_suspendu: true }).titre));
check('réponse 200 qui refuse (ok: false) : un refus, jamais une réussite', A.classer({ acc_refus: true, message: 'autre marché' }).genre === 'refus' && /autre marché/.test(mots({ acc_refus: true, message: 'autre marché' }, 'Déposer et lire').suite));
check('une page HTML reçue en erreur n\'est jamais recopiée à l\'écran', A.raisonServeur('HTTP 502: <html><body>Bad Gateway</body></html>') === null);

console.log('\n=== La forme : une place, annoncée aux lecteurs d\'écran, jamais par la seule couleur ===');
var hOk = A.html({ genre: 'reussi', titre: 'Enregistré à 09h56', suite: 'fiche du marché' }), hKo = A.html({ genre: 'echec', titre: 'Non enregistré', suite: 'x', lien: true }), hCours = A.html({ genre: 'cours', titre: 'Enregistrement…' });
check('réussite : role="status", aria-live polite, un signe ET des mots, bouton pour fermer', /role="status"/.test(hOk) && /aria-live="polite"/.test(hOk) && /✓/.test(hOk) && /Enregistré à 09h56/.test(hOk) && /data-acc-fermer/.test(hOk));
check('échec : role="alert", annoncé tout de suite, lien de reconnexion dans un nouvel onglet (la saisie reste)', /role="alert"/.test(hKo) && /aria-live="assertive"/.test(hKo) && /target="_blank"/.test(hKo) && /data-acc-reconnexion/.test(hKo));
check('en cours : annoncé, sans bouton de fermeture', /data-acc="cours"/.test(hCours) && !/data-acc-fermer/.test(hCours));
check('le texte est échappé', A.html({ genre: 'echec', titre: '<b>x</b>' }).indexOf('<b>x</b>') < 0);
check('aucune couleur écrite dans le composant : seulement les jetons de la charte', !/#[0-9a-fA-F]{3,8}\b/.test(A.CSS) && !/rgb\(/.test(A.CSS) && /var\(--charte-statut-succes-fond\)/.test(A.CSS) && /var\(--charte-statut-refus-fond\)/.test(A.CSS));
check('animation coupée pour qui la refuse', /prefers-reduced-motion/.test(A.CSS));

console.log('\n=== CLIQUET : aucune écriture ne contourne le composant ===');
var racine = path.join(__dirname, '..', 'public');
var fichiers = ['index.html'].concat(fs.readdirSync(racine).filter(function (f) { return /\.js$/.test(f); }));
/* Les seules requêtes directes admises : des LECTURES nommées. Tout le reste passe par apiFetch ou est enveloppé par MPAccuse.requete. */
var LECTURES_DIRECTES = [/fetch\('version\.json'/, /fetch\('\/\.auth\/me'\)/, /fetch\(url \|\| \('\/api\/etude-fichier\?id=/];
var directes = [], enveloppees = 0, porte = 0;
fichiers.forEach(function (f) {
  fs.readFileSync(path.join(racine, f), 'utf8').split(/\r?\n/).forEach(function (l, i) {
    var re = /(^|[^A-Za-z_.])fetch\(/g, m;
    while ((m = re.exec(l))) {
      var bout = l.slice(m.index, m.index + 160);
      if (f === 'index.html' && /return fetch\(url, opts\)\.then\(function\(r\)\{/.test(l)) { porte++; continue; }
      if (/MPAccuse\.requete\(/.test(l)) { enveloppees++; continue; }
      if (/window\.apiFetch \? window\.apiFetch\(url, opts\) : fetch\(url, opts\)/.test(l)) continue;      // repli d'un module quand la page ne fournit pas la porte
      if (LECTURES_DIRECTES.some(function (r) { return r.test(l); })) continue;
      directes.push(f + ':' + (i + 1) + ' ' + bout.replace(/\s+/g, ' ').slice(0, 90));
    }
  });
});
eq('aucune requête directe hors de la porte (liste des fautives)', directes, []);
eq('une seule porte (apiFetch) et deux appels directs enveloppés (lettre à la banque, demande de dossier)', [porte, enveloppees], [1, 2]);
var page = fs.readFileSync(path.join(racine, 'index.html'), 'utf8');
check('apiFetch passe par MPAccuse.requete, y compris quand l\'enregistrement est suspendu', (page.match(/MPAccuse\.requete\(url,_m,opts\.body/g) || []).length === 2);
check('toast() de toute l\'application passe par le composant', /function toast\(msg,ok\)\{ MPAccuse\.message\(msg,/.test(page));
check('alert() ne peut plus ouvrir une invite du navigateur', /window\.alert=function\(m\)\{ MPAccuse\.message\(/.test(page));
check('closeMod() passe par le composant : la fenêtre ne se ferme pas sur un échec', /function closeMod\(\)\{[^}]*MPAccuse\.fermeture\(closeModReel,/.test(page));
check('le composant est chargé avant tous les autres scripts de la page', page.indexOf('<script src="accuse.js"></script>') > 0 && page.indexOf('<script src="accuse.js"></script>') < page.indexOf('<script src="echeances.js"></script>'));
var autres = fichiers.map(function (f) { return fs.readFileSync(path.join(racine, f), 'utf8'); }).join('\n');
check('aucune autre voie d\'écriture dans le front (XMLHttpRequest, sendBeacon)', !/XMLHttpRequest|sendBeacon/.test(autres));
function compter(re) { return (autres.match(re) || []).length; }
var invites = { confirm: compter(/(^|[^A-Za-z_.])confirm\(/g), prompt: compter(/(^|[^A-Za-z_.])prompt\(/g) };
/* Message 030 (23/12/2026) : les 18 confirm() et le prompt() sont remplacés par la demande dans la page. Le cliquet est à ZÉRO. */
eq('CLIQUET : plus AUCUNE invite du navigateur dans le front (confirm, prompt)', invites, { confirm: 0, prompt: 0 });
check('les demandes passent par le composant (18 demandes dans la page)', compter(/MPAccuse\.(rejouer|demander)\(/g) >= 18, String(compter(/MPAccuse\.(rejouer|demander)\(/g)));

console.log('\n=== Demander avant d\'agir : dans la page, ce qui sera fait, ce qui ne pourra pas être rétabli ===');
var hd = A.htmlDemande({ titre: 'Supprimer ce marché ?', texte: 'Marché « MRC-1 ».', perdu: 'La fiche du marché et ses 2 décompte(s).', bouton: 'Supprimer le marché', danger: true });
check('une demande est annoncée comme telle (alertdialog, modale, titre et texte reliés)', /role="alertdialog"/.test(hd) && /aria-modal="true"/.test(hd) && /aria-labelledby="acc-d-titre"/.test(hd) && /aria-describedby="acc-d-texte"/.test(hd));
check('une suppression dit ce qui sera supprimé et que cela ne pourra pas être rétabli — en mots', /Ne pourra pas être rétabli/.test(hd) && /La fiche du marché et ses 2 décompte\(s\)/.test(hd));
check('deux boutons nommés par ce qu\'ils font : « Non, revenir » d\'abord, puis le geste', hd.indexOf('Non, revenir') > 0 && hd.indexOf('Non, revenir') < hd.indexOf('Supprimer le marché') && /class="acc-b oui danger"/.test(hd));
var hs = A.htmlDemande({ titre: 'Demander la mainlevée ?', saisie: { libelle: 'Motif de la mainlevée (obligatoire)', aide: 'Par exemple : résiliation.', min: 5 }, bouton: 'Demander la mainlevée' });
check('une saisie obligatoire a son libellé relié au champ, son aide et sa zone de refus annoncée', /<label for="acc-d-saisie">Motif de la mainlevée \(obligatoire\)<\/label>/.test(hs) && /id="acc-d-saisie"/.test(hs) && /role="alert"/.test(hs) && /Par exemple : résiliation\./.test(hs));
check('le texte d\'une demande est échappé', A.htmlDemande({ titre: '<i>x</i>', texte: '<b>y</b>' }).indexOf('<b>y</b>') < 0);
check('aucune couleur écrite dans la demande : jetons de la charte seulement', !/#[0-9a-fA-F]{3,8}\b/.test(A.CSS_DEMANDE) && !/rgb\(/.test(A.CSS_DEMANDE));
check('l\'accord n\'est rendu qu\'UNE fois (une fonction rejouée ne peut pas être confirmée deux fois)', A.accordee() === null);

console.log('\n---------------------------------------------------------------');
if (fails.length) { console.log('ROUGE : ' + fails.length + ' / ' + count + ' échecs -> ' + fails.join(' | ')); process.exit(1); }
console.log('VERT : ' + count + ' / ' + count + ' assertions OK');
