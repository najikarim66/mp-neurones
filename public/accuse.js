/* MPAccuse — l'accusé d'enregistrement de TOUTE l'application (boîte MP message 028, 23/12/2026).
 *
 * Défaut signalé par le directeur : « à chaque fois que je fais enregistrer dans n'importe quelle page, je n'ai pas la confirmation à l'écran
 * que ça a été fait ». Il y a perdu un quart d'heure : il a cru que l'enregistrement ne passait pas.
 *
 * UN SEUL composant, une seule place, une seule forme, les mêmes mots. Il n'est pas branché écran par écran : il se tient à la porte unique
 * des écritures (apiFetch) et autour des trois gestes communs (toast, alert, closeMod). Un geste nouveau le reçoit donc sans rien écrire.
 *
 * LA RÈGLE (les six points du message 028) :
 *  a) pendant l'envoi, le bouton dit ce qu'il fait (« Enregistrement… ») et ne se reclique pas ; deux écritures identiques en vol n'en font qu'une ;
 *  b) réussite : des mots, visibles, annoncés aux lecteurs d'écran — « Enregistré à 09h56 — fiche du marché » — et le bouton le redit ;
 *  c) échec : un message qui RESTE, qui dit ce qui n'a pas été enregistré, pourquoi, et quoi faire ; la fenêtre ne se ferme pas, la saisie reste ;
 *  d) une fenêtre qui se ferme après une réussite laisse l'accusé sur la page (il est hors de la fenêtre) ;
 *  e) rien n'est annoncé « par avance » : un message de réussite émis avant la réponse du serveur est retenu jusqu'à elle, et jeté si elle échoue ;
 *  f) session expirée ou réseau coupé : dits comme tels, la saisie conservée.
 *
 * ES5 strict. Aucune couleur écrite ici : seulement les jetons de la charte commune. */
(function (racine) {
  'use strict';

  var ARME_MS = 4000, CHAINE_MS = 350, REUSSITE_MS = 10000, BOUTON_MS = 2500;
  /* Le verbe du bouton → ce qu'il dit pendant l'envoi, puis ce qui est fait. */
  var VERBES = {
    enregistrer: ['Enregistrement…', 'Enregistré'], sauvegarder: ['Enregistrement…', 'Enregistré'], confirmer: ['Confirmation…', 'Confirmé'], valider: ['Validation…', 'Validé'],
    deposer: ['Dépôt…', 'Déposé'], joindre: ['Ajout au dossier…', 'Joint au dossier'], importer: ['Import…', 'Importé'], envoyer: ['Envoi…', 'Envoyé'],
    fermer: ['Fermeture…', 'Fermé'], supprimer: ['Suppression…', 'Supprimé'], retirer: ['Retrait…', 'Retiré'], annuler: ['Annulation…', 'Annulé'], retablir: ['Rétablissement…', 'Rétabli'],
    ajouter: ['Ajout…', 'Ajouté'], creer: ['Création…', 'Créé'], lancer: ['Lancement…', 'Lancé'], relancer: ['Relance…', 'Relancé'], lire: ['Lecture…', 'Lu'], corriger: ['Enregistrement…', 'Enregistré'],
    attribuer: ['Attribution…', 'Attribué'], archiver: ['Archivage…', 'Archivé'], generer: ['Génération…', 'Généré'], demander: ['Demande…', 'Demandé'], transferer: ['Transfert…', 'Transféré']
  };
  var DEFAUT = ['Enregistrement…', 'Enregistré'], DEPOT = ['Dépôt…', 'Déposé'];
  /* Ce qui a été écrit, dit par son nom de métier — jamais par l'adresse technique. */
  var QUOI = [
    [/contrat-lecture/, 'contrat (PDF)'], [/ordre-service/, 'ordre de service'], [/certifications?-import/, 'certificats'], [/certifications?/, 'certifications'],
    [/pv-reception/, 'procès-verbal de réception'], [/caution/, 'caution'], [/marches/, 'fiche du marché'], [/contrats/, 'contrat rattaché'], [/avenants/, 'avenant'],
    [/paiements/, 'paiement'], [/aos\b|\/ao\b|veille/, 'appel d\'offres'], [/indices/, 'indices de révision'], [/param/, 'paramètres'], [/coffre/, 'documents de la société'],
    [/etude|reference/, 'étude'], [/releve|rappr/, 'relevés bancaires'], [/dce/, 'dossier de consultation'], [/bordereau/, 'bordereau']
  ];

  function sansAccents(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function heure(d) { var h = d.getHours(), m = d.getMinutes(); return (h < 10 ? '0' : '') + h + 'h' + (m < 10 ? '0' : '') + m; }
  function verbesDe(libelle, depot) {
    if (depot) return DEPOT;
    var mots = sansAccents(libelle).replace(/[^a-z ]+/g, ' ').split(' ').filter(function (x) { return x; });
    for (var i = 0; i < mots.length && i < 4; i++) if (VERBES[mots[i]]) return VERBES[mots[i]];
    return DEFAUT;
  }
  function quoiDe(url) { var u = String(url || '').toLowerCase(); for (var i = 0; i < QUOI.length; i++) if (QUOI[i][0].test(u)) return QUOI[i][1]; return null; }

  /* ---------- Un échec : ce qui n'a pas été enregistré, pourquoi, quoi faire (pur, exécuté par la gate) ---------- */
  function raisonServeur(texte) {
    var t = String(texte || '').replace(/^HTTP \d+:\s*/, '');
    try { var o = JSON.parse(t); if (o && (o.error || o.erreur || o.message)) return String(o.error || o.erreur || o.message); } catch (e) { /* pas du JSON : on garde le texte */ }
    if (/^\s*</.test(t)) return null;
    return t.replace(/\s+/g, ' ').replace(/^ | $/g, '').slice(0, 400) || null;
  }
  function classer(err) {
    var msg = err && err.message ? String(err.message) : String(err || ''), m = msg.match(/^HTTP (\d+)/), code = err && err.status ? +err.status : (m ? +m[1] : null);
    if (err && err.acc_suspendu) return { genre: 'suspendu', code: null, raison: msg };
    if (err && err.acc_refus) return { genre: 'refus', code: null, raison: msg || null };
    if (code === 401 || code === 403 || (err && err.acc_html)) return { genre: 'deconnecte', code: code, raison: null };
    if (code >= 500) return { genre: 'serveur', code: code, raison: raisonServeur(msg) };
    if (code >= 400) return { genre: 'refus', code: code, raison: raisonServeur(msg) };
    return { genre: 'reseau', code: null, raison: null };
  }
  function motsEchec(c, bouton) {
    var re = bouton ? 'recliquez sur « ' + bouton + ' »' : 'recommencez le geste';
    if (c.genre === 'deconnecte') return { titre: 'Vous n\'êtes plus connecté : rien n\'a été enregistré', suite: 'Ce que vous avez saisi est toujours à l\'écran. Reconnectez-vous dans un autre onglet, puis ' + re + '.', lien: true };
    if (c.genre === 'reseau') return { titre: 'Connexion coupée : rien n\'a été enregistré', suite: 'Ce que vous avez saisi est toujours à l\'écran. Vérifiez la connexion, puis ' + re + '.' };
    if (c.genre === 'suspendu') return { titre: 'Enregistrement suspendu : rien n\'a été enregistré', suite: (c.raison || '') + ' Ce que vous avez saisi est toujours à l\'écran.' };
    if (c.genre === 'serveur') return { titre: 'Non enregistré : le serveur a répondu par une erreur' + (c.code ? ' (' + c.code + ')' : ''), suite: (c.raison ? c.raison + ' — ' : '') + 'Ce que vous avez saisi est toujours à l\'écran. Attendez un instant, puis ' + re + '. Si cela se répète, prévenez l\'administrateur.' };
    return { titre: 'Non enregistré : refusé', suite: (c.raison ? c.raison + ' — ' : '') + 'Ce que vous avez saisi est toujours à l\'écran. Corrigez, puis ' + re + '.' };
  }
  function motsReussite(participe, quand, detail) { return { titre: participe + ' à ' + heure(quand), suite: detail || null }; }

  /* ---------- Le bandeau : une place, une forme ---------- */
  var CSS = '.acc{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:10050;width:min(600px,calc(100vw - 24px));font-family:var(--charte-police,Calibri,"Segoe UI",sans-serif);pointer-events:none}' +
    '.acc-carte{display:none;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:start;padding:12px 14px;border-radius:10px;border:2px solid var(--charte-bord);background:var(--charte-carte);color:var(--charte-encre);box-shadow:0 10px 30px var(--nav-voile);pointer-events:auto}' +
    '.acc-carte.vu{display:grid}' +
    '.acc-signe{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px;line-height:1;border:2px solid currentColor}' +
    '.acc-titre{font-size:16px;font-weight:700;line-height:1.3}.acc-suite{font-size:14px;line-height:1.45;margin-top:3px;overflow-wrap:anywhere}' +
    '.acc-suite a{color:inherit;font-weight:700;text-decoration:underline}' +
    '.acc-fermer{appearance:none;background:transparent;border:1px solid transparent;color:inherit;font-size:20px;line-height:1;width:32px;height:32px;border-radius:6px;cursor:pointer}' +
    '.acc-fermer:hover,.acc-fermer:focus-visible{border-color:currentColor;outline:none}' +
    '.acc-carte.cours{border-color:var(--charte-marque-bord);background:var(--charte-marque-fond);color:var(--charte-marque)}' +
    '.acc-carte.reussi{border-color:var(--charte-statut-succes-bord);background:var(--charte-statut-succes-fond);color:var(--charte-statut-succes-texte)}' +
    '.acc-carte.echec{border-color:var(--charte-statut-refus-bord);background:var(--charte-statut-refus-fond);color:var(--charte-statut-refus-texte)}' +
    '.acc-carte.note{border-color:var(--charte-marque-bord);background:var(--charte-carte);color:var(--charte-encre)}' +
    '.acc-carte.cours .acc-signe{border-style:dashed;animation:acc-tour 1.6s linear infinite}' +
    '@keyframes acc-tour{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.acc-carte.cours .acc-signe{animation:none}}' +
    '[data-acc-occupe]{cursor:progress!important;opacity:.75}' +
    '@media (max-width:760px){.acc{top:8px;width:calc(100vw - 16px)}.acc-titre{font-size:15px}.acc-suite{font-size:13px}}';
  var SIGNES = { cours: '…', reussi: '✓', echec: '!', note: 'i' };
  /* Le fragment HTML d'un état (pur : la maquette et la gate le construisent sans navigateur). */
  function html(etat) {
    var g = etat.genre, vivant = g === 'echec' ? 'role="alert" aria-live="assertive"' : 'role="status" aria-live="polite"';
    return '<div class="acc-carte vu ' + g + '" data-acc="' + g + '" ' + vivant + ' aria-atomic="true"><span class="acc-signe" aria-hidden="true">' + SIGNES[g] + '</span>' +
      '<div><div class="acc-titre" data-acc-titre="1">' + esc(etat.titre) + '</div>' + (etat.suite || etat.lien ? '<div class="acc-suite" data-acc-suite="1">' + esc(etat.suite || '') +
        (etat.lien ? ' <a href="/.auth/login/aad" target="_blank" rel="noopener" data-acc-reconnexion="1">Se reconnecter (nouvel onglet)</a>' : '') + '</div>' : '') + '</div>' +
      (g === 'cours' ? '<span></span>' : '<button type="button" class="acc-fermer" data-acc-fermer="1" aria-label="Fermer ce message">×</button>') + '</div>';
  }

  var doc = racine.document, zone = null, minuterie = null, affiche = null;
  function poser() {
    if (zone || !doc || !doc.body) return zone;
    var st = doc.createElement('style'); st.setAttribute('data-acc-style', '1'); st.appendChild(doc.createTextNode(CSS)); doc.head.appendChild(st);
    zone = doc.createElement('div'); zone.className = 'acc'; zone.id = 'accuse'; doc.body.appendChild(zone);
    zone.addEventListener('click', function (e) { var t = e.target; if (t && t.getAttribute && t.getAttribute('data-acc-fermer')) effacer(); });
    zone.addEventListener('mouseenter', function () { if (minuterie) { clearTimeout(minuterie); minuterie = null; } });
    zone.addEventListener('mouseleave', function () { if (affiche && (affiche.genre === 'reussi' || affiche.genre === 'note')) minuterie = setTimeout(effacer, 4000); });
    return zone;
  }
  function effacer() { if (minuterie) { clearTimeout(minuterie); minuterie = null; } affiche = null; if (zone) zone.innerHTML = ''; }
  function montrer(etat) {
    if (!poser()) return;
    if (minuterie) { clearTimeout(minuterie); minuterie = null; }
    affiche = etat; zone.innerHTML = html(etat);
    /* Les contrôles d'écran existants lisent encore #toast : le même texte y est recopié (l'élément n'est plus montré). */
    var ancien = doc.getElementById('toast'); if (ancien) ancien.textContent = etat.titre + (etat.suite ? ' — ' + etat.suite : '');
    if (etat.genre === 'reussi' || etat.genre === 'note') minuterie = setTimeout(effacer, REUSSITE_MS);
  }

  /* ---------- Le geste : du clic à la dernière réponse du serveur ---------- */
  var dernier = null;      // le dernier clic (ou choix de fichier) : { el, t, depot }
  var G = null;            // le geste en cours
  var enVol = {};          // écritures identiques en vol : une seule part
  function libelleDe(el) { if (!el) return ''; var t = el.getAttribute('data-acc-libelle') || el.value || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || ''; return String(t).replace(/\s+/g, ' ').replace(/^ | $/g, '').slice(0, 60); }
  function boutonDe(cible) { var el = cible; while (el && el !== doc && el.nodeType === 1) { var n = el.tagName; if (n === 'BUTTON' || n === 'A' || (n === 'INPUT' && /^(button|submit)$/i.test(el.type || '')) || (el.className && /\bbtn\b/.test(String(el.className)))) return el; el = el.parentNode; } return null; }
  function arme() { return !!dernier && (Date.now() - dernier.t) < ARME_MS; }
  function gesteOuvert() { return !!G && !G.clos; }
  function ouvrir() {
    var el = dernier ? dernier.el : null, depot = !!(dernier && dernier.depot), lib = depot ? 'Déposer' : (dernier && dernier.libelle != null ? dernier.libelle : libelleDe(el));
    G = { el: el, clic: dernier, libelle: lib, verbes: verbesDe(lib, depot), vol: 0, ecritures: 0, echecs: [], quoi: null, retenu: null, apres: [], clos: false, fin: null, occupe: false, depuis: new Date() };
    return G;
  }
  function occuper(g) {
    if (g.occupe) return; g.occupe = true;
    montrer({ genre: 'cours', titre: g.verbes[0], suite: 'Ne fermez pas cette page : la confirmation s\'affichera ici.' });
    var el = g.el; if (!el || !el.isConnected || el.tagName === 'A' || (el.tagName === 'INPUT' && el.type === 'file')) return;
    /* Le libellé d'origine est celui du moment du CLIC (avant que le gestionnaire du bouton n'y touche). Un bouton cliqué n'était pas désactivé. */
    g.avant = { html: g.clic && g.clic.html != null ? g.clic.html : el.innerHTML, valeur: g.clic && g.clic.valeur != null ? g.clic.valeur : el.value, desactive: false };
    el.setAttribute('data-acc-occupe', '1'); el.setAttribute('aria-busy', 'true'); if ('disabled' in el) el.disabled = true;
    if (el.tagName === 'INPUT') el.value = g.verbes[0]; else el.textContent = g.verbes[0];
  }
  function liberer(g, mot) {
    var el = g.el; if (!el || !g.avant) return;
    var remettre = function () { if (!el.isConnected || el.getAttribute('data-acc-fait') !== String(g.depuis.getTime())) return; el.removeAttribute('data-acc-fait'); if (el.tagName === 'INPUT') el.value = g.avant.valeur; else el.innerHTML = g.avant.html; };
    if (!el.isConnected) return;
    /* Si le gestionnaire du bouton a remis lui-même un libellé entre-temps, il en reste le maître : on ne rend que la main. */
    var notre = (el.tagName === 'INPUT' ? el.value : el.textContent) === g.verbes[0];
    el.removeAttribute('data-acc-occupe'); el.removeAttribute('aria-busy'); if ('disabled' in el) el.disabled = g.avant.desactive;
    if (!notre) return;
    if (mot) { el.setAttribute('data-acc-fait', String(g.depuis.getTime())); if (el.tagName === 'INPUT') el.value = '✓ ' + mot; else el.textContent = '✓ ' + mot; setTimeout(remettre, BOUTON_MS); }
    else if (el.tagName === 'INPUT') el.value = g.avant.valeur; else el.innerHTML = g.avant.html;
  }
  function conclure(g) {
    if (g.clos || g.vol > 0) return; g.clos = true; if (G === g) G = null;
    if (!g.ecritures) return;                      // le clic n'a fait que lire : rien à accuser
    if (g.echecs.length) {
      liberer(g, null);
      var m = motsEchec(classer(g.echecs[0]), g.libelle || null);
      montrer({ genre: 'echec', titre: m.titre, suite: m.suite, lien: m.lien });
      return;                                      // c) la fenêtre reste ouverte : les fermetures demandées ne sont pas faites
    }
    liberer(g, g.verbes[1]);
    var r = motsReussite(g.verbes[1], new Date(), g.retenu || g.quoi);
    montrer({ genre: 'reussi', titre: r.titre, suite: r.suite });
    for (var i = 0; i < g.apres.length; i++) { try { g.apres[i](); } catch (e) { /* une fermeture en échec ne masque pas la réussite */ } }
  }
  function planifier(g) { if (g.fin) clearTimeout(g.fin); g.fin = setTimeout(function () { g.fin = null; conclure(g); }, CHAINE_MS); }

  /* La porte : toute requête de l'application passe ici (apiFetch). lancer() rend la promesse du réseau. */
  function requete(url, methode, corps, lancer) {
    var ecrit = methode !== 'GET' && methode !== 'HEAD';
    var g = gesteOuvert() ? G : (arme() ? ouvrir() : null);
    if (!g) return lancer();                       // hors de tout geste (relecture périodique) : rien n'est accusé
    if (!ecrit) { g.vol++; if (g.fin) { clearTimeout(g.fin); g.fin = null; } return suivre(g, lancer(), false, url); }
    var cle = methode + ' ' + url + ' ' + (typeof corps === 'string' ? corps : '');
    if (enVol[cle]) return enVol[cle];             // a) la même écriture déjà partie : une seule
    g.vol++; g.ecritures++; if (!g.quoi) g.quoi = quoiDe(url); if (g.fin) { clearTimeout(g.fin); g.fin = null; }
    occuper(g);
    var p = suivre(g, lancer(), true, url);
    enVol[cle] = p; var oublier = function () { delete enVol[cle]; }; p.then(oublier, oublier);
    return p;
  }
  function suivre(g, promesse, ecrit, url) {
    return promesse.then(function (r) {
      /* Un appel direct au réseau rend sa réponse même en erreur : elle compte comme un échec de l'écriture. */
      if (ecrit && r && typeof r === 'object' && typeof r.ok === 'boolean' && typeof r.status === 'number' && !r.ok) g.echecs.push({ message: 'HTTP ' + r.status + ': ', status: r.status });
      /* Le serveur a répondu, mais pour REFUSER (réponse 200 qui dit ok: false, ou lecture indisponible) : ce n'est pas une réussite, on ne l'annonce pas. */
      else if (ecrit && r && typeof r === 'object' && (r.ok === false || r.lecture_indisponible === true)) g.echecs.push({ acc_refus: true, message: String(r.raison || r.message || r.error || r.erreur || (r.lecture_indisponible ? 'la lecture automatique est indisponible pour le moment' : '') || '') });
      g.vol--; planifier(g); return r;
    }, function (e) { if (ecrit) g.echecs.push(e || new Error('')); g.vol--; planifier(g); throw e; });
  }

  /* toast() de toute l'application passe ici : même place, même forme. e) Une réussite annoncée pendant un geste attend la réponse du serveur. */
  function message(texte, ok) {
    var t = String(texte == null ? '' : texte);
    if (ok === false || /^(erreur|echec|refus)/.test(sansAccents(t))) {
      if (gesteOuvert() && (G.vol > 0 || G.echecs.length)) return;   // l'échec de l'écriture sera dit, une fois, avec ses mots
      montrer({ genre: 'echec', titre: t, suite: null }); return;
    }
    if (gesteOuvert() && (G.ecritures > 0 || G.vol > 0)) { G.retenu = t; return; }
    montrer({ genre: 'note', titre: t, suite: null });
  }
  /* closeMod() : pendant un geste, la fenêtre ne se ferme qu'après la réussite ; sur un échec elle reste, avec la saisie. */
  function fermeture(fermer, repere) {
    if (gesteOuvert() && G.echecs.length) return;                    // c) une écriture a échoué : la fenêtre reste, la saisie avec
    /* Fermeture demandée alors qu'une écriture est encore EN VOL : elle attend la réussite. Demandée après la réponse du serveur (suite normale d'un
       enregistrement réussi), elle se fait tout de suite : l'écran a pu, depuis, afficher autre chose dans la même fenêtre. */
    if (gesteOuvert() && G.ecritures > 0 && G.vol > 0) { var g = G; g.apres.push(function () { if (!repere || repere()) fermer(); }); return; }
    if (gesteOuvert()) { fermer(); return; }
    if (arme() && !gesteOuvert()) {
      /* Fermeture demandée dans le clic, AVANT que l'écriture parte : on attend la fin du tour pour savoir si une écriture suit. */
      setTimeout(function () { if (gesteOuvert() && G.ecritures > 0) { var g = G; g.apres.push(function () { if (!repere || repere()) fermer(); }); } else if (!repere || repere()) fermer(); }, 0);
      return;
    }
    fermer();
  }

  function brancher() {
    if (!doc || brancher.fait) return; brancher.fait = true;
    /* Phase de capture : on connaît le bouton avant son propre gestionnaire ; un second clic sur le même bouton pendant l'envoi est arrêté. */
    doc.addEventListener('click', function (e) {
      var b = boutonDe(e.target); if (!b) return;
      /* Bloqué seulement tant qu'une requête du geste est réellement en vol : dès la réponse, le bouton se reclique. */
      if (gesteOuvert() && G.vol > 0 && (b.getAttribute('data-acc-occupe') || G.el === b)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
      if (zone && zone.contains(b)) return;
      if (affiche && affiche.genre === 'echec' && !gesteOuvert()) effacer();   // un nouveau geste : l'échec précédent a été lu
      dernier = { el: b, t: Date.now(), depot: false, html: b.innerHTML, valeur: b.value, libelle: libelleDe(b) };
    }, true);
    doc.addEventListener('change', function (e) { var t = e.target; if (t && t.tagName === 'INPUT' && t.type === 'file' && t.files && t.files.length) dernier = { el: t, t: Date.now(), depot: true }; }, true);
    doc.addEventListener('drop', function (e) { dernier = { el: e.target && e.target.nodeType === 1 ? e.target : null, t: Date.now(), depot: true }; }, true);
    if (doc.body) poser(); else doc.addEventListener('DOMContentLoaded', poser);
  }

  /* ---------- Demander avant d'agir : la confirmation DANS la page (message 030 — plus aucune invite du navigateur) ----------
   * Sur le modèle de l'annulation d'une caution : un titre qui nomme le geste, ce qui sera fait, ce qui sera perdu et ne pourra pas être
   * rétabli, au besoin une saisie obligatoire (motif), deux boutons. Le bouton sûr (« Non, revenir ») reçoit le curseur ; Échap = non.
   * o = { titre, texte, perdu, suite, bouton, danger, saisie: { libelle, aide, min } } ; siOui(valeur saisie ou true). */
  var CSS_DEMANDE = '.acc-voile{position:fixed;top:0;left:0;right:0;bottom:0;z-index:10040;background:var(--nav-voile);display:flex;align-items:flex-start;justify-content:center;padding:70px 14px 14px;overflow-y:auto;font-family:var(--charte-police,Calibri,"Segoe UI",sans-serif)}' +
    '.acc-demande{width:min(520px,100%);background:var(--charte-carte);color:var(--charte-encre);border:1px solid var(--charte-bord);border-radius:12px;box-shadow:0 20px 60px var(--nav-voile);padding:20px}' +
    '.acc-demande h2{margin:0 0 8px;font-size:18px;line-height:1.3;font-weight:700}.acc-demande p{margin:0 0 10px;font-size:14px;line-height:1.5;overflow-wrap:anywhere}' +
    '.acc-perdu{margin:0 0 12px;padding:10px 12px;border-radius:8px;border:1px solid var(--charte-statut-refus-bord);background:var(--charte-statut-refus-fond);color:var(--charte-statut-refus-texte);font-size:14px;line-height:1.5}' +
    '.acc-perdu b{display:block;margin-bottom:2px}.acc-demande label{display:block;font-size:13px;font-weight:700;margin:0 0 4px}' +
    '.acc-demande textarea{width:100%;box-sizing:border-box;min-height:76px;padding:8px 10px;border:1px solid var(--charte-bord);border-radius:6px;font:inherit;font-size:14px;color:var(--charte-encre);background:var(--charte-carte)}' +
    '.acc-aide{font-size:13px;color:var(--charte-encre2);margin:4px 0 0}.acc-refus{font-size:13px;font-weight:700;color:var(--charte-statut-refus-texte);margin:6px 0 0;min-height:18px}' +
    '.acc-actions{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px}' +
    '.acc-b{appearance:none;font:inherit;font-size:14px;font-weight:700;padding:10px 16px;border-radius:6px;cursor:pointer;border:1px solid var(--charte-bord);background:var(--charte-carte);color:var(--charte-encre)}' +
    '.acc-b.oui{border-color:var(--charte-marque);background:var(--charte-marque);color:var(--charte-carte)}.acc-b.oui.danger{border-color:var(--charte-statut-refus-texte);background:var(--charte-statut-refus-texte);color:var(--charte-carte)}' +
    '.acc-b:focus-visible,.acc-demande textarea:focus-visible{outline:3px solid var(--charte-marque-bord);outline-offset:2px}' +
    '@media (max-width:760px){.acc-voile{padding:12px 8px;align-items:flex-end}.acc-actions .acc-b{flex:1 1 auto}}';
  function htmlDemande(o) {
    o = o || {}; var s = o.saisie || null;
    return '<div class="acc-demande" data-acc-demande="1" role="alertdialog" aria-modal="true" aria-labelledby="acc-d-titre" aria-describedby="acc-d-texte">' +
      '<h2 id="acc-d-titre" data-acc-d-titre="1">' + esc(o.titre || 'Confirmer ?') + '</h2>' +
      '<div id="acc-d-texte">' + (o.texte ? '<p data-acc-d-texte="1">' + esc(o.texte).replace(/\n/g, '<br>') + '</p>' : '') +
      (o.perdu ? '<div class="acc-perdu" data-acc-d-perdu="1"><b>Ne pourra pas être rétabli</b>' + esc(o.perdu).replace(/\n/g, '<br>') + '</div>' : '') +
      (o.suite ? '<p data-acc-d-suite="1">' + esc(o.suite).replace(/\n/g, '<br>') + '</p>' : '') + '</div>' +
      (s ? '<label for="acc-d-saisie">' + esc(s.libelle || 'Motif') + '</label><textarea id="acc-d-saisie" data-acc-d-saisie="1" aria-describedby="acc-d-aide acc-d-refus"></textarea>' + (s.aide ? '<div class="acc-aide" id="acc-d-aide">' + esc(s.aide) + '</div>' : '') + '<div class="acc-refus" id="acc-d-refus" data-acc-d-refus="1" role="alert"></div>' : '') +
      '<div class="acc-actions"><button type="button" class="acc-b" data-acc-d="non">' + esc(o.non || 'Non, revenir') + '</button>' +
      '<button type="button" class="acc-b oui' + (o.danger ? ' danger' : '') + '" data-acc-d="oui">' + esc(o.bouton || 'Oui, confirmer') + '</button></div></div>';
  }
  var accord = null, voile = null;
  /* Rend, UNE fois, l'accord que la personne vient de donner (la fonction qui avait demandé est rejouée et le lit). */
  function accordee() { var a = accord; accord = null; return a; }
  function demander(o, siOui) {
    if (!doc || !doc.body) return;
    poser(); fermerDemande();
    if (!doc.querySelector('[data-acc-style-demande]')) { var st = doc.createElement('style'); st.setAttribute('data-acc-style-demande', '1'); st.appendChild(doc.createTextNode(CSS_DEMANDE)); doc.head.appendChild(st); }
    var avant = doc.activeElement, s = (o && o.saisie) || null;
    voile = doc.createElement('div'); voile.className = 'acc-voile'; voile.id = 'accuse-demande'; voile.innerHTML = htmlDemande(o); doc.body.appendChild(voile);
    var non = voile.querySelector('[data-acc-d="non"]'), oui = voile.querySelector('[data-acc-d="oui"]'), champ = voile.querySelector('[data-acc-d-saisie]'), refus = voile.querySelector('[data-acc-d-refus]');
    function clore() { fermerDemande(); try { if (avant && avant.isConnected && avant.focus) avant.focus(); } catch (e) { /* rien */ } }
    non.addEventListener('click', clore);
    oui.addEventListener('click', function () {
      var valeur = true;
      if (champ) { valeur = String(champ.value).replace(/\s+/g, ' ').replace(/^ | $/g, ''); var min = s.min || 1; if (valeur.length < min) { refus.textContent = s.refus || ((s.nom || 'Motif') + ' obligatoire' + (min > 1 ? ' (' + min + ' caractères au moins)' : '') + ' : rien n\'est fait sans lui.'); champ.focus(); return; } }
      clore(); accord = { valeur: valeur };
      try { siOui(valeur); } finally { accord = null; }
    });
    voile.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.keyCode === 27) { e.preventDefault(); clore(); return; }
      if (e.key === 'Tab' || e.keyCode === 9) {      // le curseur reste dans la demande
        var F = [champ, non, oui].filter(function (x) { return !!x; }), i = F.indexOf(doc.activeElement), j = e.shiftKey ? (i <= 0 ? F.length - 1 : i - 1) : (i < 0 || i === F.length - 1 ? 0 : i + 1);
        e.preventDefault(); F[j].focus();
      }
    });
    (champ || non).focus();
  }
  function fermerDemande() { if (voile && voile.parentNode) voile.parentNode.removeChild(voile); voile = null; }
  /* Remplace l'ancienne invite du navigateur placée en tête d'un geste : la fonction demande, s'arrête, puis est REJOUÉE avec les mêmes arguments quand la personne dit oui. */
  function rejouer(fn, args, o) { var a = Array.prototype.slice.call(args || []); demander(o, function () { fn.apply(null, a); }); }

  var api = { demander: demander, accordee: accordee, rejouer: rejouer, htmlDemande: htmlDemande, fermerDemande: fermerDemande, CSS_DEMANDE: CSS_DEMANDE,
    requete: requete, message: message, fermeture: fermeture, brancher: brancher, effacer: effacer, montrer: montrer,
    /* purs, pour la gate et la maquette */
    html: html, classer: classer, motsEchec: motsEchec, motsReussite: motsReussite, verbesDe: verbesDe, quoiDe: quoiDe, raisonServeur: raisonServeur, heure: heure, CSS: CSS,
    enCours: function () { return gesteOuvert() && G.ecritures > 0; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  racine.MPAccuse = api;
  if (doc) brancher();
})(typeof window !== 'undefined' ? window : this);
