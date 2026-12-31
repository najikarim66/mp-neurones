/* =========================================================================
 * cockpit/listes.js — les LISTES du cockpit « À traiter aujourd'hui » (NAMS lot 1, go du directeur 24/12/2026, boîte MP message 032).
 *
 * La synthèse du 21/12 (synthese.js) ne rend que des NOMBRES. Le cockpit de la plateforme RH veut aussi ce qu'il y a derrière chaque nombre,
 * avec le lien vers l'écran de MP. Ce module construit les listes ; il est servi par la MÊME route, sur demande (`?listes=1`), sans rien
 * changer à la forme convenue de la synthèse.
 *
 * Règles (message 032, B2) :
 *  - lecture seule, aucun effet de bord ; PUR (sources déjà chargées par charger.js) ;
 *  - chaque compteur est ÉGAL à sa liste : `total` est compté par un chemin, `elements` construits par un autre ; un désaccord rend le bloc
 *    « illisible » — jamais un nombre et une liste qui se contredisent ;
 *  - chaque élément porte le lien vers son écran dans MP ;
 *  - donnée absente : null (« non renseignée »), jamais zéro ; source illisible : le bloc le dit avec sa raison ;
 *  - chaque bloc porte l'heure de son calcul ; les délais sont des paramètres (`cockpit_jours`, `coffre_rappel_jours`) ;
 *  - AUCUN montant, aucun numéro de caution, aucun nom de banque, aucun nom de personne : des libellés de métier (référence de l'appel d'offres
 *    ou du marché, type de pièce) et des dates. L'appel étant de serveur à serveur, MP ne sait pas qui regarde : il ne sert donc aucun montant.
 * ========================================================================= */
'use strict';

var MPEtude = require('../etude-calc.js');
var MPCaution = require('../cautions-calc.js');
var MPMainlevee = require('../pv-mainlevee.js');
var ECHEC = require('./echec-veille.js');

var JOUR_MS = 86400000, JOURS_DEFAUT = 7, JOURS_MAX = 60, BASE_DEFAUT = 'https://mp.neurones.ma';
/* Heures ouvrées de la veille : du lundi au vendredi, de 08:00 à 18:00 UTC (les deux passages prévus sont à 08:00 et 14:00 UTC). */
var OUVRE = { jours: [1, 2, 3, 4, 5], debut: 8, fin: 18 };
var TYPES_CAUTION = { provisoire: 'caution provisoire', bonne_execution: 'caution définitive', retenue_garantie: 'caution de retenue de garantie', soumission: 'caution de soumission', avance_demarrage: 'caution d\'avance de démarrage' };

function illisible(s) { return !!(s && typeof s === 'object' && !Array.isArray(s) && s.erreur); }
function raison(nom, s) { return nom + ' illisible : ' + (illisible(s) ? String(s.erreur) : 'source non fournie'); }
function iso(ms) { return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z'); }
function jourISO(ms) { return new Date(ms).toISOString().slice(0, 10); }
function joursParam(n) { var x = Number(n); return isFinite(x) && x >= 1 && x <= JOURS_MAX ? Math.round(x) : JOURS_DEFAUT; }
function texte(v) { var t = String(v == null ? '' : v).replace(/\s+/g, ' ').replace(/^ | $/g, ''); return t || null; }
/* Instant d'une échéance : date (AAAA-MM-JJ ou ISO) et heure (HH:MM) quand elle est connue. Sans heure, l'échéance vaut la FIN du jour. */
function instant(date, heure) {
  var d = MPEtude.dateISO(date); if (!d) return null;
  var h = /^(\d{1,2})[:h](\d{2})/.exec(String(heure || ''));
  var ms = Date.parse(d + 'T' + (h ? (h[1].length < 2 ? '0' + h[1] : h[1]) + ':' + h[2] : '23:59') + ':00Z');
  return isNaN(ms) ? null : { ms: ms, jour: d, heure: h ? (h[1].length < 2 ? '0' + h[1] : h[1]) + ':' + h[2] : null };
}
/* Un bloc : heure du calcul, et pour chaque rubrique un total ÉGAL à sa liste (sinon la rubrique est dite illisible). */
function rubrique(total, elements) {
  if (total !== elements.length) return { illisible: 'compteur (' + total + ') et liste (' + elements.length + ') en désaccord : rien n\'est servi plutôt qu\'un nombre faux' };
  return { total: total, elements: elements };
}

/* ---------- 1. Dépôts d'appels d'offres EN ÉTUDE dans la fenêtre, à l'heure près ---------- */
function depots(src, nowMs, jours, lien) {
  if (!Array.isArray(src.etudes)) return { calcule_le: iso(nowMs), fenetre_jours: jours, illisible: raison('études', src.etudes) };
  var fin = nowMs + jours * JOUR_MS, E = src.etudes, i;
  /* Chemin 1 — le compteur : un simple décompte sur l'instant de l'échéance. */
  var total = 0, sansDate = 0;
  for (i = 0; i < E.length; i++) { var t = instant(E[i].date_limite, E[i].heure_limite); if (!t) { sansDate++; continue; } if (t.ms >= nowMs && t.ms <= fin) total++; }
  /* Chemin 2 — la liste : chaque étude décrite, puis filtrée sur ses heures restantes. */
  var elements = E.map(function (e) {
    var t = instant(e.date_limite, e.heure_limite); if (!t) return null;
    var pret = e.lignes ? MPEtude.dossierPret(e.lignes) : null;
    return { appel_d_offres: texte(e.ref), objet: texte(e.objet), echeance_jour: t.jour, echeance_heure: t.heure, heures_restantes: Math.floor((t.ms - nowMs) / 3600000),
      etude: e.type === 'pre' ? 'pré-étude' : 'étude complète', dossier_pret: pret ? pret.pret : null, pieces_bloquantes: pret ? pret.bloquantes.length : null,
      additif_a_revoir: !!e.additif, lien: lien.etude(e.veilleId) };
  }).filter(function (x) { return x && x.heures_restantes >= 0 && x.heures_restantes <= jours * 24; })
    .sort(function (a, b) { return a.heures_restantes - b.heures_restantes; });
  return Object.assign({ calcule_le: iso(nowMs), fenetre_jours: jours, sans_date_de_depot: sansDate }, rubrique(total, elements));
}

/* ---------- 2. Pièces du coffre : expirées, qui expirent dans le délai, validité à renseigner ---------- */
function coffre(src, nowMs, joursCoffre, lien) {
  var c = src.coffre;
  if (!c || illisible(c) || !Array.isArray(c.documents)) return { calcule_le: iso(nowMs), fenetre_jours: joursCoffre, illisible: raison('coffre', c) };
  var auj = jourISO(nowMs), lim = jourISO(nowMs + joursCoffre * JOUR_MS), regles = c.regles || {}, docs = c.documents, i;
  /* Chemin 1 — les compteurs, par l'état de chaque pièce (la règle de l'écran : etatPieceCoffre). */
  var n = { expirees: 0, expirent: 0, a_renseigner: 0 };
  for (i = 0; i < docs.length; i++) {
    var d = docs[i]; if (!d || d.archive || !MPEtude.versionCourante(d)) continue;
    var e = MPEtude.etatPieceCoffre(d, null, auj, regles);
    if (e.etat === 'expire') n.expirees++; else if (e.etat === 'a_renseigner') n.a_renseigner++; else if (e.validite && e.validite.date && e.validite.date <= lim) n.expirent++;
  }
  /* Chemin 2 — les listes, par la règle du courrier au directeur (alertesCoffre), indépendante de la première. */
  var A = MPEtude.alertesCoffre(docs, auj, joursCoffre, regles);
  function el(a) { return { piece: texte(a.libelle), fin_de_validite: a.validite || null, jours: a.validite ? Math.round((Date.parse(a.validite + 'T00:00:00Z') - Date.parse(auj + 'T00:00:00Z')) / JOUR_MS) : null, lien: lien.page('coffre') }; }
  return { calcule_le: iso(nowMs), fenetre_jours: joursCoffre,
    expirees: rubrique(n.expirees, A.filter(function (a) { return a.genre === 'expire'; }).map(el)),
    expirent: rubrique(n.expirent, A.filter(function (a) { return a.genre === 'expire_bientot'; }).map(el)),
    a_renseigner: rubrique(n.a_renseigner, A.filter(function (a) { return a.genre === 'a_renseigner'; }).map(el)) };
}

/* ---------- 3. Cautions : la vérité est dans MP (l'ERP lit MP en lecture seule) ---------- */
function cautions(src, nowMs, delaiBanque, lien) {
  if (!Array.isArray(src.cautions)) return { calcule_le: iso(nowMs), verite: 'MP', illisible: raison('cautions', src.cautions) };
  var marches = {}; (Array.isArray(src.marches) ? src.marches : []).forEach(function (m) { marches[String(m.id)] = m; });
  var gm = function (id) { return marches[String(id)] || {}; };
  var rows = MPCaution.unify(src.cautions, Array.isArray(src.aos) ? src.aos : [], gm);
  function el(c, plus) { return Object.assign({ marche_ou_appel_d_offres: texte(c.ref), type: TYPES_CAUTION[c.type] || 'caution', lien: lien.page('cautions') }, plus || {}); }
  var etat = function (c) { return MPCaution.etatCycle(c); };
  /* Chemin 1 — les compteurs : les règles de l'écran Cautions (MPCaution, MPMainlevee). Chemin 2 — les listes : l'état du cycle de chaque caution. */
  var att = MPCaution.enAttenteBanque(rows, nowMs, delaiBanque);
  var attente = rows.filter(function (c) { return etat(c) === 'demande_deposee'; }).map(function (c) {
    var dd = c.demande_banque && c.demande_banque.date_depot, t = dd ? Date.parse(dd) : NaN, j = isNaN(t) ? null : Math.floor((nowMs - t) / JOUR_MS);
    return el(c, { deposee_le: MPEtude.dateISO(dd) || null, jours_ecoules: j, au_dela_du_delai: j != null && j >= att.delai });
  }).sort(function (a, b) { return (b.jours_ecoules == null ? -1 : b.jours_ecoules) - (a.jours_ecoules == null ? -1 : a.jours_ecoules); });
  return { calcule_le: iso(nowMs), verite: 'MP', delai_alerte_banque_jours: att.delai,
    en_attente_de_la_banque: rubrique(att.items.length, attente),
    a_demander_a_la_banque: rubrique(MPCaution.aDemanderBanque(rows, function () { return { ok: true, agence: { id: '-' } }; }).items.length, rows.filter(function (c) { return etat(c) === 'piece_recue'; }).map(function (c) { return el(c); })),
    mainlevee_demandee_au_client: rubrique(MPMainlevee.mainleveesEnAttente(src.cautions).length, rows.filter(function (c) { return c.src === 'col' && c.statut === 'mainlevee_demandee'; }).map(function (c) { return el(c); })),
    liberees_sans_accuse: rubrique(MPCaution.liberationsAJustifier(rows, gm).items.length, rows.filter(function (c) { return MPCaution.aJustifier(c); }).map(function (c) { return el(c); })) };
}

/* ---------- 4. Décisions en attente d'un geste dans MP ---------- */
function decisions(src, nowMs, lien) {
  var out = { calcule_le: iso(nowMs) }, auj = jourISO(nowMs);
  if (Array.isArray(src.etudes)) {
    /* Chemin 1 — le compteur : les études complètes à venir dont le dossier n'est pas prêt. Chemin 2 — la liste : pièce par pièce. */
    var total = 0, elements = [], desaccord = false;
    src.etudes.forEach(function (e) {
      var dep = MPEtude.dateISO(e.date_limite); if (!e.lignes || (dep && dep < auj)) return;
      /* Message 040 : le total des pièces bloquantes vient de la règle de l'écran (dossierPret), leur liste de la boucle ci-dessous ; en désaccord, rien n'est servi. */
      var P = MPEtude.dossierPret(e.lignes);
      if (!P.pret) total++;
      var n = { a_valider: 0, a_signer: 0, a_verifier: 0, a_obtenir: 0, a_completer: 0, demande_prete: 0, expiree: 0 }, autres = 0, detail = [];
      e.lignes.forEach(function (l) {
        var E = MPEtude.ETATS_LIGNE[l.etat] || null, g = (E || {}).groupe || 'manquantes';
        if (g !== 'a_verifier' && g !== 'manquantes' && g !== 'a_completer') return;
        if (n.hasOwnProperty(l.etat)) n[l.etat]++; else autres++;
        detail.push({ piece: texte(l.piece) || 'pièce sans libellé', etat: E ? E.l : 'état non renseigné' });
      });
      if (!detail.length && e.lignes.length) return;
      var t = instant(e.date_limite, e.heure_limite);
      elements.push({ appel_d_offres: texte(e.ref), objet: texte(e.objet), echeance_jour: t ? t.jour : null, echeance_heure: t ? t.heure : null, heures_restantes: t ? Math.floor((t.ms - nowMs) / 3600000) : null,
        pieces: e.lignes.length, a_valider: n.a_valider, a_signer: n.a_signer, a_verifier: n.a_verifier, a_obtenir: n.a_obtenir,
        a_completer: n.a_completer, demande_prete: n.demande_prete, expirees: n.expiree, autres_bloquantes: autres,
        pieces_bloquantes: P.bloquantes.length, detail_bloquantes: detail, lien: lien.etude(e.veilleId) });
      if (P.bloquantes.length !== detail.length) desaccord = true;
    });
    elements.sort(function (a, b) { return (a.heures_restantes == null ? 1e9 : a.heures_restantes) - (b.heures_restantes == null ? 1e9 : b.heures_restantes); });
    out.dossiers_non_prets = desaccord ? { illisible: 'pièces bloquantes : total et liste en désaccord, rien n\'est servi plutôt qu\'un nombre faux' } : rubrique(total, elements);
  } else out.dossiers_non_prets = { illisible: raison('études', src.etudes) };
  var c = src.coffre;
  if (c && !illisible(c) && Array.isArray(c.documents)) {
    var nIa = 0, lIa = [];
    c.documents.forEach(function (d) { if (!d || d.archive) return; var v = MPEtude.versionCourante(d); if (!v) return; var p = MPEtude.propositionsIa(v); if (p.length) nIa++; });
    c.documents.filter(function (d) { return d && !d.archive && MPEtude.versionCourante(d) && MPEtude.propositionsIa(MPEtude.versionCourante(d)).length > 0; })
      .forEach(function (d) { lIa.push({ piece: texte(d.libelle) || MPEtude.libelleDe(MPEtude.COFFRE_TYPES, d.type), a_confirmer: MPEtude.propositionsIa(MPEtude.versionCourante(d)).length, lien: lien.page('coffre') }); });
    out.propositions_a_confirmer = rubrique(nIa, lIa);
  } else out.propositions_a_confirmer = { illisible: raison('coffre', c) };
  return out;
}

/* ---------- 5. Santé de la veille des appels d'offres ---------- */
/* Heures ouvrées écoulées entre deux instants (lundi–vendredi, 08:00–18:00 UTC). */
function heuresOuvrees(deMs, aMs) {
  if (!(aMs > deMs)) return 0;
  var h = 0, t = deMs;
  while (t < aMs) {
    var d = new Date(t), jour = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    if (OUVRE.jours.indexOf(d.getUTCDay()) >= 0) { var a = Math.max(t, jour + OUVRE.debut * 3600000), b = Math.min(aMs, jour + OUVRE.fin * 3600000); if (b > a) h += (b - a) / 3600000; }
    t = jour + JOUR_MS;
  }
  return Math.floor(h);
}
function veille(src, nowMs, lien) {
  var out = { calcule_le: iso(nowMs), lien: lien.page('veille'), heures_ouvrees: 'du lundi au vendredi, de 08:00 à 18:00 UTC' };
  if (!Array.isArray(src.veille)) return Object.assign(out, { illisible: raison('veille', src.veille) });
  var nouveau = null, passage = (src.automatismes || {}).veille_ao;
  src.veille.forEach(function (v) {
    if (v.date_premiere_decouverte && (!nouveau || v.date_premiere_decouverte > nouveau)) nouveau = v.date_premiere_decouverte;
  });
  var tn = nouveau ? Date.parse(nouveau) : NaN;
  /* Date écrite par le robot (message 038), la même que celle de la synthèse. */
  out.dernier_passage_reussi = passage && !illisible(passage) ? String(passage) : null;
  out.dernier_passage_reussi_raison = out.dernier_passage_reussi ? null : passage === undefined || illisible(passage) ? raison('dernier passage réussi du robot', passage) : 'aucun passage réussi reçu : le robot écrit cette date depuis le ' + ECHEC.DEPUIS;
  /* Dernier échec (message 037) : écrit par le robot. Aucun document, source illisible, date illisible : trois cas dits chacun par sa raison. */
  out.dernier_echec = null; out.dernier_echec_cause = null; out.passage_reussi_depuis = null; out.dernier_echec_raison = null;
  if (src.echec_veille === undefined || illisible(src.echec_veille)) out.dernier_echec_raison = raison('dernier échec du robot', src.echec_veille);
  else {
    var ec = ECHEC.lireEchec(src.echec_veille);
    if (!ec) out.dernier_echec_raison = 'aucun échec reçu : le robot transmet ses échecs à MP depuis le ' + ECHEC.DEPUIS;
    else {
      out.dernier_echec = ec.le; out.dernier_echec_cause = ec.cause; out.passage_reussi_depuis = ec.repare;
      if (!ec.le) out.dernier_echec_raison = 'un échec est reçu mais sa date est illisible'; else if (!ec.cause) out.dernier_echec_raison = 'cause non transmise par le robot';
    }
  }
  out.dernier_nouvel_appel_d_offres = nouveau || null;
  out.heures_ouvrees_sans_nouvel_appel_d_offres = isNaN(tn) ? null : heuresOuvrees(tn, nowMs);
  return out;
}

/* ---------- 6. Par marché : pièce signée, cautions et assurances demandées (message 037) ---------- */
/* Chaque réponse est 'oui', 'non', 'sans objet' ou null (non renseigné, avec sa raison). Jamais « non » faute de savoir. */
function reponse(v, pourquoi) { return { reponse: v, raison: pourquoi }; }
function marches(src, nowMs, lien) {
  var out = { calcule_le: iso(nowMs) };
  if (!Array.isArray(src.marches)) return Object.assign(out, { illisible: raison('marchés', src.marches) });
  var cautionsLues = Array.isArray(src.cautions), types = {};
  (cautionsLues ? src.cautions : []).forEach(function (c) {
    if (!c || c.marche_id == null || c.statut === 'annulee') return;
    var k = String(c.marche_id); types[k] = types[k] || {};
    if (c.type === 'bonne_execution' || c.type === 'definitive') types[k].definitive = true;
    if (c.type === 'retenue_garantie' || c.type === 'rg') types[k].retenue = true;
  });
  var inconnu = cautionsLues ? 'non renseigné : ni le contrat lu ni une caution enregistrée ne le disent' : raison('cautions', src.cautions);
  out.a_savoir = 'Pièce signée et assurances demandées : réponses de l\'équipe sur la fiche du marché. Vide = non renseigné ; MP ne répond jamais à sa place.';
  /* Une réponse de l'équipe (message 038), telle quelle ; toute autre valeur vaut « non renseigné ». */
  function equipe(v, quoi) { return ['oui', 'non', 'sans objet'].indexOf(v) >= 0 ? reponse(v, 'répondu par l\'équipe sur la fiche du marché') : reponse(null, 'non renseigné sur la fiche du marché : ' + quoi); }
  return Object.assign(out, rubrique(src.marches.length, src.marches.map(function (m) {
    var t = types[String(m.id)] || {}, cd = m.cautionnement_definitif || {}, rg = m.retenue_garantie || {}, jointe = Array.isArray(m.contrat_pieces) && m.contrat_pieces.length > 0;
    var taux = cd.taux_pct == null || cd.taux_pct === '' ? NaN : Number(cd.taux_pct);
    var delai = cd.delai_depot_jours == null ? m.delai_caution_definitive_jours : cd.delai_depot_jours;
    var def = taux > 0 || Number(delai) > 0 ? reponse('oui', 'demandée par le contrat ou l\'ordre de service confirmé') : t.definitive ? reponse('oui', 'une caution est enregistrée') : taux === 0 ? reponse('sans objet', 'le contrat lu porte un taux de 0 %') : reponse(null, inconnu);
    /* Le champ « garantie » de la fiche vaut 5 % par défaut : il ne prouve rien, il n'est pas lu ici. */
    var ret = t.retenue ? reponse('oui', 'une caution est enregistrée') : rg.applicable === true ? reponse('oui', 'retenue prévue par le contrat lu ; caution possible en remplacement') : rg.applicable === false ? reponse('sans objet', 'le contrat lu ne prévoit pas de retenue de garantie') : reponse(null, inconnu);
    return { marche: texte(m.ref), termine: m.statut === 'termine', piece_du_contrat_jointe: jointe ? 'oui' : 'non',
      piece_signee_jointe: equipe(m.piece_signee, jointe ? 'une pièce du contrat est jointe, sa signature reste à dire' : 'aucune pièce du contrat jointe'),
      caution_definitive_demandee: def, caution_de_retenue_de_garantie_demandee: ret,
      assurances_demandees: equipe(m.assurances_demandees, 'assurances demandées à dire'), lien: lien.page('marches') };
  })));
}

function liens(base) {
  var b = String(base || BASE_DEFAUT).replace(/\/+$/, '');
  /* Un écran : par la page d'entrée, qui survit à une session expirée. Une étude garde son lien direct (la page d'entrée n'accepte aucun identifiant). */
  return { page: function (p) { return b + '/lien.html#' + p; }, etude: function (veilleId) { return veilleId ? b + '/#etude:' + encodeURIComponent(String(veilleId)) : b + '/lien.html#etudes'; } };
}
/* Les listes du cockpit. src = sources chargées par charger.js ; o = { base } (adresse publique de MP). */
function listes(src, nowMs, o) {
  src = src || {}; o = o || {};
  nowMs = typeof nowMs === 'number' ? nowMs : Date.now();
  var p = src.params || {}, jours = joursParam(p.cockpit_jours), jc = Number(p.coffre_rappel_jours), joursCoffre = isFinite(jc) && jc >= 1 && jc <= 365 ? Math.round(jc) : MPEtude.COFFRE_RAPPEL_JOURS, lien = liens(o.base);
  return {
    parametres: { cockpit_jours: jours, coffre_rappel_jours: joursCoffre, ou_les_regler: lien.page('etudes') },
    depots_en_etude: depots(src, nowMs, jours, lien),
    coffre: coffre(src, nowMs, joursCoffre, lien),
    cautions: cautions(src, nowMs, src.delai_alerte_banque_jours, lien),
    decisions: decisions(src, nowMs, lien),
    veille: veille(src, nowMs, lien),
    marches: marches(src, nowMs, lien)
  };
}
/* Forme : aucune clé de montant, de numéro ni de banque ne peut sortir (garde au service et gate). */
var CLES_INTERDITES = /^(montant|montant_ht|num|numero|referenceBanque|banque|agence|agence_id|id|email|personne|nom|par)$/;
function sansInterdit(o) {
  if (Array.isArray(o)) return o.every(sansInterdit);
  if (!o || typeof o !== 'object') return true;
  return Object.keys(o).every(function (k) { return !CLES_INTERDITES.test(k) && sansInterdit(o[k]); });
}
module.exports = { listes: listes, sansInterdit: sansInterdit, heuresOuvrees: heuresOuvrees, instant: instant, joursParam: joursParam, liens: liens, JOURS_DEFAUT: JOURS_DEFAUT, BASE_DEFAUT: BASE_DEFAUT };
