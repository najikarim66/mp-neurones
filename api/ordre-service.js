/* =========================================================================
 * MP - Ordre de service : logique PURE (demande du directeur, boîte MP message 005 du 21/12/2026 :
 * « uploader l'ordre de service de commencement et déduire à partir du PDF de l'OS les dates sans ressaisir »).
 *
 * Chargé par public/index.html (global window.MPOS) ET par l'API (copie api/ordre-service.js, tenue octet à octet
 * par test/module-copy.test.js) ; gate : test/ordre-service.test.js.
 *
 * Règles :
 *  - un PDF peut porter PLUSIEURS documents (lettre de notification + ordre de service) : les lectures page par page
 *    s'assemblent en documents ; une page sans numéro ni référence qui suit un document du même type en est la suite ;
 *  - tout ce qui est lu est une PROPOSITION (confiance portée), jamais acquise sans confirmation humaine ;
 *  - cohérence AVANT de proposer : la référence du marché lue sur le document doit correspondre à celle de la fiche ;
 *    sinon « ce document cite un autre marché », rien n'est proposé ; référence non lue → rien n'est proposé non plus ;
 *  - date de commencement illisible → rien n'est proposé, raison dite ;
 *  - à la confirmation : date de commencement posée avec son origine écrite et sa trace, date de notification de même ;
 *  - les dates qui en découlent se recalculent depuis ce que la fiche connaît ; ce qu'elle ne connaît pas est dit
 *    « à renseigner », jamais deviné.
 * ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MPOS = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DAY = 86400000;
  var ISO = /^\d{4}-\d{2}-\d{2}$/;
  function dateISO(v) { return (typeof v === 'string' && ISO.test(v)) ? v : null; }
  function texte(v) { return (v != null && String(v).trim() && String(v).trim().toLowerCase() !== 'null') ? String(v).trim() : null; }
  function ajouterJours(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function ajouterMois(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); }
  function joursDepuis(iso, nowMs) { return Math.round((Date.parse(iso + 'T00:00:00Z') - nowMs) / DAY); }

  var TYPES_OS = ['commencement', 'arret', 'reprise', 'autre'];
  var LIBELLES_OS = { commencement: 'Ordre de service de commencement', arret: 'Ordre de service d\'arrêt', reprise: 'Ordre de service de reprise', autre: 'Ordre de service (autre)' };
  var TYPES_DOC = ['ordre_service', 'notification', 'autre', 'vierge'];
  var LIBELLES_DOC = { ordre_service: 'ordre de service', notification: 'lettre de notification', autre: 'autre document', vierge: 'page vierge' };
  /* Champs du marché posés ou lus par ce lot : un enregistrement du formulaire marché ne doit jamais les effacer. */
  var CHAMPS_OS_MARCHE = ['os_pieces', 'date_commencement_source', 'date_commencement_confirme_par', 'date_commencement_confirme_le',
    'date_notification', 'date_notification_source', 'date_notification_confirme_par', 'date_notification_confirme_le'];

  /* ---------- Cohérence de référence ---------- */
  function normaliserRef(s) { return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function noyauNumerique(s) { var m = String(s == null ? '' : s).match(/\d+/g); return m ? m.join('/') : ''; }
  function refsCorrespondent(lue, fiche) {
    var a = normaliserRef(lue), b = normaliserRef(fiche);
    if (!a || !b) return false;
    if (a === b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return true;
    var na = noyauNumerique(lue), nb = noyauNumerique(fiche);
    return !!na && na === nb;
  }

  /* ---------- Assemblage des pages en documents ---------- */
  /* pages = [{ page, type, nature, numero, reference, date, date_commencement, deduction, marche_reference, objet, confiances }] */
  function assemblerDocuments(pages) {
    var docs = [], courant = null, vierges = 0;
    (pages || []).slice().sort(function (a, b) { return (a.page || 0) - (b.page || 0); }).forEach(function (p) {
      var type = TYPES_DOC.indexOf(p.type) >= 0 ? p.type : 'autre';
      if (type === 'vierge') { vierges++; return; }
      var suite = courant && courant.type === type && !texte(p.numero) && !texte(p.reference);
      if (!suite) {
        courant = { type: type, pages: [p.page], champs: {}, confiances: {} };
        docs.push(courant);
      } else courant.pages.push(p.page);
      ['nature', 'numero', 'reference', 'date', 'date_commencement', 'deduction', 'marche_reference', 'objet'].forEach(function (k) {
        if (courant.champs[k] == null && p[k] != null) { courant.champs[k] = p[k]; if (p.confiances && p.confiances[k] != null) courant.confiances[k] = p.confiances[k]; }
      });
    });
    return { documents: docs, pagesVierges: vierges };
  }

  function natureOs(doc) { var n = String(doc && doc.champs && doc.champs.nature || '').toLowerCase(); return TYPES_OS.indexOf(n) >= 0 ? n : (/commenc/.test(n) ? 'commencement' : 'autre'); }
  function resumeDocuments(docs) { return docs.map(function (d) { return LIBELLES_DOC[d.type] + ' (page' + (d.pages.length > 1 ? 's ' : ' ') + d.pages.join(', ') + ')'; }).join(' ; ') || 'aucun document reconnu'; }

  /* ---------- Proposition ---------- */
  function proposer(documents, marche) {
    documents = documents || []; marche = marche || {};
    var os = null, notif = null;
    documents.forEach(function (d) { if (!os && d.type === 'ordre_service') os = d; if (!notif && d.type === 'notification') notif = d; });
    if (!os) return { proposition: null, refus: 'sans_os', raison: 'aucun ordre de service reconnu dans le fichier : ' + resumeDocuments(documents) };
    var refLue = texte(os.champs.marche_reference) || (notif ? texte(notif.champs.marche_reference) : null);
    if (!refLue) return { proposition: null, refus: 'reference_non_lue', raison: 'référence du marché non lue sur le document : impossible de vérifier qu\'il concerne cette fiche' };
    if (!refsCorrespondent(refLue, marche.ref)) return { proposition: null, refus: 'autre_marche', raison: 'ce document cite un autre marché que celui de la fiche', reference_lue: refLue };
    var dc = dateISO(os.champs.date_commencement);
    if (!dc) return { proposition: null, refus: 'date_illisible', raison: 'date de commencement illisible sur l\'ordre de service : rien n\'est proposé', reference_lue: refLue };
    return {
      proposition: {
        type_os: natureOs(os), numero: texte(os.champs.numero), reference: texte(os.champs.reference), date: dateISO(os.champs.date),
        date_commencement: dc, deduction: texte(os.champs.deduction), objet: texte(os.champs.objet), pages: os.pages, confiances: os.confiances || {},
        marche_reference_lue: refLue,
        notification: notif ? { reference: texte(notif.champs.reference), date: dateISO(notif.champs.date), pages: notif.pages, confiances: notif.confiances || {} } : null
      },
      refus: null, raison: null
    };
  }

  /* ---------- Date de fin d'exécution (même règle que l'écran : commencement + délai + arrêts + avenants) ---------- */
  function dateFin(dc, delai, os, delaiSup, nowMs) {
    if (!dc || !delai) return null;
    var start = new Date(dc); var d = parseInt(delai, 10) || 0;
    var dSup = parseInt(delaiSup, 10) || 0;
    var sorted = (os || []).slice().sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
    var suspended = 0, arret = null;
    sorted.forEach(function (o) {
      if (o.type === 'arret') arret = new Date(o.date);
      else if (o.type === 'reprise' && arret) { suspended += Math.round((new Date(o.date) - arret) / DAY); arret = null; }
    });
    if (arret) suspended += Math.round(((typeof nowMs === 'number' ? nowMs : Date.now()) - arret) / DAY);
    var fin = new Date(start); fin.setDate(fin.getDate() + d + dSup + suspended);
    return fin.toISOString().slice(0, 10);
  }

  /* ---------- Confirmation ---------- */
  /* saisie = { type_os, numero, reference, date, date_commencement, date_notification, reference_notification } (valeurs confirmées ou corrigées à l'écran). */
  function confirmer(marche, piece, saisie, par, le, delaiSup, nowMs) {
    if (!marche || !piece) return { erreur: 'fiche ou pièce absente' };
    saisie = saisie || {};
    var type = TYPES_OS.indexOf(saisie.type_os) >= 0 ? saisie.type_os : 'autre';
    var dc = dateISO(saisie.date_commencement), dOs = dateISO(saisie.date), dNotif = dateISO(saisie.date_notification);
    if (saisie.date_commencement && !dc) return { erreur: 'date de commencement illisible (AAAA-MM-JJ attendu)' };
    if (type === 'commencement' && !dc) return { erreur: 'date de commencement requise (AAAA-MM-JJ) pour un ordre de service de commencement' };
    if (saisie.date && !dOs) return { erreur: 'date de l\'ordre de service illisible (AAAA-MM-JJ attendu)' };
    if (saisie.date_notification && !dNotif) return { erreur: 'date de notification illisible (AAAA-MM-JJ attendu)' };
    var m = JSON.parse(JSON.stringify(marche));
    var numero = texte(saisie.numero), reference = texte(saisie.reference), refNotif = texte(saisie.reference_notification);
    m.os_pieces = (m.os_pieces || []).map(function (p) {
      if (p.id !== piece.id) return p;
      var q = JSON.parse(JSON.stringify(p));
      q.statut = 'confirme'; q.type_os = type; q.confirme = { numero: numero, reference: reference, date: dOs, date_commencement: dc, date_notification: dNotif, reference_notification: refNotif };
      q.confirme_par = par || null; q.confirme_le = le || null;
      return q;
    });
    if (type === 'commencement') {
      m.date_commencement = dc;
      m.date_commencement_source = 'ordre de service' + (numero ? ' n° ' + numero : '') + (dOs ? ' du ' + dOs : '');
      m.date_commencement_confirme_par = par || null; m.date_commencement_confirme_le = le || null;
    }
    if (dNotif) {
      m.date_notification = dNotif;
      m.date_notification_source = 'lettre de notification' + (refNotif ? ' réf. ' + refNotif : '') + ' du ' + dNotif;
      m.date_notification_confirme_par = par || null; m.date_notification_confirme_le = le || null;
    }
    m.date_fin_calculee = dateFin(m.date_commencement, m.delai_execution, m.ordres_service || [], delaiSup, nowMs);
    return { marche: m, erreur: null };
  }

  /* ---------- Dates dérivées (jamais devinées : chaque absence porte sa raison) ---------- */
  function datesDerivees(marche, cautions, delaiSup, nowMs) {
    marche = marche || {}; nowMs = typeof nowMs === 'number' ? nowMs : Date.now();
    function item(date, raison) { return { date: date || null, raison: date ? null : raison, jours: date ? joursDepuis(date, nowMs) : null }; }
    var dc = dateISO(marche.date_commencement);
    var finExec = dc ? (marche.delai_execution ? item(dateFin(dc, marche.delai_execution, marche.ordres_service || [], delaiSup, nowMs)) : item(null, 'délai d\'exécution à renseigner')) : item(null, 'date de commencement à confirmer');
    var duree = parseInt(marche.duree_mois, 10);
    var finPeriode = dc ? (duree > 0 ? item(ajouterJours(ajouterMois(dc, duree), -1)) : item(null, 'durée de la période (mois) à renseigner')) : item(null, 'date de commencement à confirmer');
    var preavis = parseInt(marche.preavis_denonciation_jours, 10);
    var denonciation = finPeriode.date ? (preavis >= 0 && marche.preavis_denonciation_jours !== '' && marche.preavis_denonciation_jours != null ? item(ajouterJours(finPeriode.date, -preavis)) : item(null, 'préavis de dénonciation (jours) à renseigner')) : item(null, finPeriode.raison);
    var dn = dateISO(marche.date_notification);
    var delaiCaution = parseInt(marche.delai_caution_definitive_jours, 10);
    var limiteCaution = dn ? (delaiCaution > 0 ? item(ajouterJours(dn, delaiCaution)) : item(null, 'délai de dépôt du cautionnement définitif (jours) à renseigner')) : item(null, 'date de notification à confirmer');
    var deposee = (cautions || []).some(function (c) { return String(c.marche_id != null ? c.marche_id : c.marcheId) === String(marche.id) && c.type === 'bonne_execution'; });
    limiteCaution.deposee = deposee;
    return { fin_execution: finExec, fin_periode: finPeriode, reconduction_tacite: marche.reconduction_tacite === true, limite_denonciation: denonciation, limite_caution_definitive: limiteCaution };
  }

  /* Échéances du cautionnement définitif pour l'écran Cautions : marchés dont la limite est connue et non déposée, ou déposée (état dit). */
  function echeancesCautionDefinitive(marches, cautions, nowMs) {
    var out = [];
    (marches || []).forEach(function (m) {
      if (m.statut === 'termine' || m.statut === 'resilie') return;
      var d = datesDerivees(m, cautions, 0, nowMs).limite_caution_definitive;
      if (!d.date) return;
      out.push({ marche_id: m.id, ref: m.ref || '', titre: m.titre || '', date: d.date, jours: d.jours, deposee: d.deposee });
    });
    return out.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
  }

  function libelleConfiance(c) { return c === 'lu' ? 'lecture sûre' : (c === 'douteux' ? 'lecture douteuse' : 'non lu'); }

  return {
    TYPES_OS: TYPES_OS, LIBELLES_OS: LIBELLES_OS, TYPES_DOC: TYPES_DOC, LIBELLES_DOC: LIBELLES_DOC, CHAMPS_OS_MARCHE: CHAMPS_OS_MARCHE,
    dateISO: dateISO, normaliserRef: normaliserRef, refsCorrespondent: refsCorrespondent, assemblerDocuments: assemblerDocuments,
    proposer: proposer, dateFin: dateFin, confirmer: confirmer, datesDerivees: datesDerivees, echeancesCautionDefinitive: echeancesCautionDefinitive,
    libelleConfiance: libelleConfiance, resumeDocuments: resumeDocuments
  };
});
