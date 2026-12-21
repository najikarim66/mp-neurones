/* =========================================================================
 * cockpit/synthese.js — Synthèse « À traiter aujourd'hui » servie au cockpit du directeur sur rh.neurones.ma
 * (DG 21/12/2026, « échange entre serveurs »). Logique PURE : toutes les entrées sont injectées (données déjà lues,
 * instant « maintenant »), aucune lecture ici. Gate : test/cockpit-synthese.test.js (exécute ce module sur une fixture piégée).
 *
 * Règles :
 *  - la réponse ne porte que des NOMBRES, des BOOLÉENS et des DATES TECHNIQUES (ISO) : aucun nom (client, banque, personne),
 *    aucun montant, aucun numéro de caution ni de marché, aucun identifiant de document ;
 *  - une source illisible est DITE : ses compteurs valent null et la raison est nommée dans `illisibles` — jamais comptée zéro ;
 *  - les règles métier ne sont PAS dupliquées : cautions par MPCaution / MPMainlevee (cautions-calc.js, pv-mainlevee.js),
 *    coffre et dossier de réponse par MPEtude (etude-calc.js), échéances par MPEch (echeances.js) — un seul propriétaire par règle ;
 *  - « en retard » se juge au PASSAGE PRÉVU de l'horaire (dernier créneau échu + tolérance), jamais à l'ancienneté brute.
 *
 * Forme de la réponse (convenue avec la session RH, à la lettre) :
 *  { lu_le, decisions:{ aValider, aSigner, aVerifier, aObtenir, propositionsIA },
 *    echeances:{ aoVeille7, aoVeille30, aoSuivis7, rappelsEtude,
 *                cautions:{ mainleveeBanque, mainleveeClient, libereesSansAccuse, echeanceRenseignee },
 *                coffre:{ actives, expirees, expirant30, aRenseigner } },
 *    automatismes:{ dernierPlanifie, enRetard, detail:[{ nom, dernierReussi, dernierPlanifie, enRetard, source, raison }] },
 *    illisibles:[{ source, raison }] }   ← seul ajout à la forme : porte la raison d'une source illisible.
 * ========================================================================= */
'use strict';

var MPCaution = require('../cautions-calc.js');
var MPMainlevee = require('../pv-mainlevee.js');
var MPEtude = require('../etude-calc.js');
var MPEch = require('../echeances.js');

var JOUR_MS = 86400000;
var TOLERANCE_MIN = 90; /* même tolérance que la garde des passages de la veille (veille-garde.yml) */

/* Horaires des automatismes (UTC — décision DG 11/11/2026, « Casablanca est à UTC »). jours : 0 = dimanche … 6 = samedi. */
var HORAIRES = {
  veille_ao: { jours: [1, 2, 3, 4, 5], heures: ['08:00', '14:00'], tolerance_min: TOLERANCE_MIN, source: 'mp_veille_ao.date_derniere_mise_a_jour (maximum)' },
  relance_hebdo: { jours: [1], heures: ['08:00'], tolerance_min: TOLERANCE_MIN, source: 'rh_jobs_battements.dernierSucces (lecture seule)' }
};

function illisible(src) { return !!(src && typeof src === 'object' && !Array.isArray(src) && src.erreur); }
function raisonDe(src) { return illisible(src) ? String(src.erreur) : null; }
function iso(ms) { return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z'); }
function jourISO(ms) { return new Date(ms).toISOString().slice(0, 10); }

/* Instant d'une échéance (date + heure, fuseau Casablanca par MPEch) ; repli : date seule à minuit UTC ; null si illisible. */
function epochDe(date, heure) {
  if (!date) return null;
  var e = MPEch.echeanceEpoch(date, heure || null);
  if (e && typeof e.epoch === 'number') return e.epoch;
  var t = Date.parse(String(date));
  return isNaN(t) ? null : t;
}

function dansFenetre(epoch, nowMs, jours) { return epoch !== null && epoch >= nowMs && epoch <= nowMs + jours * JOUR_MS; }

/* ---------- Automatismes ---------- */

/* Dernier créneau PRÉVU échu (ISO, secondes) pour un horaire { jours, heures } en UTC, en remontant jusqu'à 8 jours. */
function dernierCreneau(horaire, nowMs) {
  var d = new Date(nowMs), meilleur = null;
  for (var r = 0; r <= 8; r++) {
    var jour = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - r);
    var dow = new Date(jour).getUTCDay();
    if (horaire.jours.indexOf(dow) < 0) continue;
    for (var i = 0; i < horaire.heures.length; i++) {
      var hm = horaire.heures[i].split(':'), t = jour + (+hm[0]) * 3600000 + (+hm[1]) * 60000;
      if (t <= nowMs && (meilleur === null || t > meilleur)) meilleur = t;
    }
    if (meilleur !== null) return meilleur;
  }
  return null;
}

/* État d'un automatisme : en retard si le dernier passage réussi est ANTÉRIEUR au dernier créneau prévu et que la tolérance
 * après ce créneau est écoulée. Dernier passage inconnu → enRetard null, raison nommée (jamais « à l'heure » par défaut). */
function etatAutomatisme(nom, horaire, dernierReussi, nowMs) {
  var creneau = dernierCreneau(horaire, nowMs);
  var out = { nom: nom, dernierReussi: null, dernierPlanifie: creneau === null ? null : iso(creneau), enRetard: null, source: horaire.source, raison: null };
  if (illisible(dernierReussi)) { out.raison = raisonDe(dernierReussi); return out; }
  var t = dernierReussi ? Date.parse(String(dernierReussi)) : NaN;
  if (isNaN(t)) { out.raison = 'dernier passage réussi inconnu'; return out; }
  out.dernierReussi = iso(t);
  if (creneau === null) { out.raison = 'aucun créneau prévu sur 8 jours'; return out; }
  if (t >= creneau) { out.enRetard = false; return out; }
  out.enRetard = nowMs >= creneau + (horaire.tolerance_min || 0) * 60000;
  if (!out.enRetard) out.raison = 'créneau en cours (tolérance ' + (horaire.tolerance_min || 0) + ' min)';
  return out;
}

function automatismes(src, nowMs) {
  src = src || {};
  var detail = [], dernier = null, retard = 0, noms = Object.keys(HORAIRES);
  for (var i = 0; i < noms.length; i++) {
    var e = etatAutomatisme(noms[i], HORAIRES[noms[i]], src[noms[i]] === undefined ? { erreur: 'source non fournie' } : src[noms[i]], nowMs);
    detail.push(e);
    if (e.dernierPlanifie && (!dernier || e.dernierPlanifie > dernier)) dernier = e.dernierPlanifie;
    if (e.enRetard === true) retard++;
  }
  return { dernierPlanifie: dernier, enRetard: retard, detail: detail };
}

/* ---------- Synthèse ---------- */

/* src : { veille: [{date_limite, heure_limite}] , aos: [{statut, date_limite, heure_limite, caution_prov}], cautions: [...],
 *         marches: [{id, statut, termine_le}], coffre: { documents: [...], regles: {} }, etudes: [{ type, date_limite, heure_limite, lignes }],
 *         params: { rappels_ao_jours, coffre_rappel_jours }, automatismes: { veille_ao: iso|{erreur}, relance_hebdo: iso|{erreur} } }
 * Chaque source peut valoir { erreur: '…' } : ses compteurs sont null et la raison est portée dans `illisibles`. */
function synthese(src, nowMs) {
  src = src || {};
  nowMs = typeof nowMs === 'number' ? nowMs : Date.now();
  var auj = jourISO(nowMs), ill = [];
  function marquer(source, s) { ill.push({ source: source, raison: raisonDe(s) || 'source non fournie' }); }

  /* Décisions et rappels : études prêtes. Périmètre des décisions : études COMPLÈTES dont le dépôt n'est pas passé (ou sans date) —
   * une décision sur un AO échu n'est plus à prendre ; les pré-études n'ont pas de dossier. */
  var decisions = { aValider: null, aSigner: null, aVerifier: null, aObtenir: null, propositionsIA: null }, rappelsEtude = null;
  if (Array.isArray(src.etudes)) {
    decisions.aValider = 0; decisions.aSigner = 0; decisions.aVerifier = 0; decisions.aObtenir = 0;
    for (var i = 0; i < src.etudes.length; i++) {
      var et = src.etudes[i], dep = MPEtude.dateISO(et.date_limite);
      if (!et.lignes || (dep && dep < auj)) continue;
      for (var k = 0; k < et.lignes.length; k++) {
        var s = et.lignes[k].etat;
        if (s === 'a_valider') decisions.aValider++;
        else if (s === 'a_signer') decisions.aSigner++;
        else if (s === 'a_verifier') decisions.aVerifier++;
        else if (s === 'a_obtenir') decisions.aObtenir++;
      }
    }
    var regles0 = (src.coffre && !illisible(src.coffre) && src.coffre.regles) || {};
    var coffre0 = (src.coffre && !illisible(src.coffre) && src.coffre.documents) || [];
    var params = src.params || {};
    try {
      rappelsEtude = MPEtude.aTraiter({ coffre: coffre0, etudes: src.etudes, aujourdhui: auj, regles: regles0, rappel_jours: params.coffre_rappel_jours, rappels: params.rappels_ao_jours }).echeances.length;
    } catch (e) { rappelsEtude = null; ill.push({ source: 'rappels_etude', raison: 'calcul des rappels impossible : ' + e.message }); }
  } else marquer('etudes', src.etudes);

  /* Coffre : états par MPEtude.etatPieceCoffre (règles de validité par type, aucune durée supposée). */
  var coffre = { actives: null, expirees: null, expirant30: null, aRenseigner: null };
  if (src.coffre && !illisible(src.coffre) && Array.isArray(src.coffre.documents)) {
    var docs = src.coffre.documents, regles = src.coffre.regles || {}, lim = jourISO(nowMs + 30 * JOUR_MS);
    coffre.actives = 0; coffre.expirees = 0; coffre.expirant30 = 0; coffre.aRenseigner = 0; decisions.propositionsIA = 0;
    for (var j = 0; j < docs.length; j++) {
      var d = docs[j];
      if (!d || d.archive) continue;
      var v = MPEtude.versionCourante(d);
      if (!v) continue;
      coffre.actives++;
      var e = MPEtude.etatPieceCoffre(d, null, auj, regles);
      if (e.etat === 'expire') coffre.expirees++;
      else if (e.etat === 'a_renseigner') coffre.aRenseigner++;
      else if (e.validite && e.validite.date && e.validite.date <= lim) coffre.expirant30++;
      if (MPEtude.propositionsIa(v).length) decisions.propositionsIA++;
    }
  } else marquer('coffre', src.coffre);

  /* AO : veille (dates limites à venir dans 7 et 30 jours) et AO suivis en cours (7 jours). */
  var aoVeille7 = null, aoVeille30 = null, aoSuivis7 = null;
  if (Array.isArray(src.veille)) {
    aoVeille7 = 0; aoVeille30 = 0;
    for (var a = 0; a < src.veille.length; a++) {
      var ep = epochDe(src.veille[a].date_limite, src.veille[a].heure_limite);
      if (dansFenetre(ep, nowMs, 7)) aoVeille7++;
      if (dansFenetre(ep, nowMs, 30)) aoVeille30++;
    }
  } else marquer('veille', src.veille);
  if (Array.isArray(src.aos)) {
    aoSuivis7 = 0;
    for (var b = 0; b < src.aos.length; b++) {
      var ao = src.aos[b];
      if (ao.statut && ao.statut !== 'en_cours') continue;
      if (dansFenetre(epochDe(ao.date_limite, ao.heure_limite), nowMs, 7)) aoSuivis7++;
    }
  } else marquer('aos', src.aos);

  /* Cautions : règles de MPCaution (cycle DG 20/11/2026) et MPMainlevee (file de relance du client). */
  var cautions = { mainleveeBanque: null, mainleveeClient: null, libereesSansAccuse: null, echeanceRenseignee: null };
  if (Array.isArray(src.cautions)) {
    var marches = {}; (Array.isArray(src.marches) ? src.marches : []).forEach(function (m) { marches[String(m.id)] = m; });
    var gm = function (id) { return marches[String(id)] || {}; };
    var rows = MPCaution.unify(src.cautions, Array.isArray(src.aos) ? src.aos : [], gm);
    cautions.mainleveeBanque = MPCaution.aDemanderBanque(rows, function () { return { ok: true, agence: { id: '-' } }; }).items.length;
    cautions.mainleveeClient = MPMainlevee.mainleveesEnAttente(src.cautions).length;
    cautions.libereesSansAccuse = MPCaution.liberationsAJustifier(rows, gm).items.length;
    cautions.echeanceRenseignee = src.cautions.filter(function (c) { return c && c.date_echeance; }).length;
  } else marquer('cautions', src.cautions);

  return {
    lu_le: iso(nowMs),
    decisions: decisions,
    echeances: { aoVeille7: aoVeille7, aoVeille30: aoVeille30, aoSuivis7: aoSuivis7, rappelsEtude: rappelsEtude, cautions: cautions, coffre: coffre },
    automatismes: automatismes(src.automatismes, nowMs),
    illisibles: ill
  };
}

/* Forme de la réponse : clés exactes à chaque niveau (gate et garde au service). */
var FORME = {
  racine: ['lu_le', 'decisions', 'echeances', 'automatismes', 'illisibles'],
  decisions: ['aValider', 'aSigner', 'aVerifier', 'aObtenir', 'propositionsIA'],
  echeances: ['aoVeille7', 'aoVeille30', 'aoSuivis7', 'rappelsEtude', 'cautions', 'coffre'],
  cautions: ['mainleveeBanque', 'mainleveeClient', 'libereesSansAccuse', 'echeanceRenseignee'],
  coffre: ['actives', 'expirees', 'expirant30', 'aRenseigner'],
  automatismes: ['dernierPlanifie', 'enRetard', 'detail'],
  detail: ['nom', 'dernierReussi', 'dernierPlanifie', 'enRetard', 'source', 'raison']
};
function memesCles(o, cles) { return !!o && typeof o === 'object' && Object.keys(o).sort().join(',') === cles.slice().sort().join(','); }
function formeValide(r) {
  if (!memesCles(r, FORME.racine) || !memesCles(r.decisions, FORME.decisions) || !memesCles(r.echeances, FORME.echeances)) return false;
  if (!memesCles(r.echeances.cautions, FORME.cautions) || !memesCles(r.echeances.coffre, FORME.coffre) || !memesCles(r.automatismes, FORME.automatismes)) return false;
  if (!Array.isArray(r.automatismes.detail) || !Array.isArray(r.illisibles)) return false;
  for (var i = 0; i < r.automatismes.detail.length; i++) if (!memesCles(r.automatismes.detail[i], FORME.detail)) return false;
  return true;
}

module.exports = { synthese: synthese, automatismes: automatismes, etatAutomatisme: etatAutomatisme, dernierCreneau: dernierCreneau, HORAIRES: HORAIRES, TOLERANCE_MIN: TOLERANCE_MIN, FORME: FORME, formeValide: formeValide };
