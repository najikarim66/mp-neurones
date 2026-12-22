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
    /* Préavis lu en MOIS dans le contrat (boîte MP message 018) : la date recule de mois civils, jamais d'un nombre de jours approché. */
    var pm = marche.preavis_denonciation && marche.preavis_denonciation.unite === 'mois' ? parseInt(marche.preavis_denonciation.valeur, 10) : NaN;
    var denonciation = finPeriode.date ? (preavis >= 0 && marche.preavis_denonciation_jours !== '' && marche.preavis_denonciation_jours != null ? item(ajouterJours(finPeriode.date, -preavis)) : (pm > 0 ? item(ajouterMois(finPeriode.date, -pm)) : item(null, 'préavis de dénonciation (jours) à renseigner'))) : item(null, finPeriode.raison);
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

  /* ---------- Contrat rattaché à un marché (boîte MP message 008, 21/12/2026) ----------
   * Un contrat (maintenance, prestations récurrentes) = UNE fiche rattachée à son marché d'origine, conteneur mp_contrats, lisible par
   * l'ERP par la voie existante (lecture directe de la base). Les champs de dates portent les mêmes noms que la fiche marché : l'ordre de
   * service de commencement s'y dépose et datesDerivees s'y applique telle quelle. Ce que MP ne tient pas reste null (jamais deviné). */
  var PERIODICITES = ['mensuelle', 'bimestrielle', 'trimestrielle', 'semestrielle', 'annuelle', 'a_la_prestation'];
  var LIBELLES_PERIODICITE = { mensuelle: 'mensuelle', bimestrielle: 'bimestrielle', trimestrielle: 'trimestrielle', semestrielle: 'semestrielle', annuelle: 'annuelle', a_la_prestation: 'à la prestation' };
  var TYPES_CONTRAT = ['maintenance', 'prestations', 'autre'];
  var LIBELLES_CONTRAT = { maintenance: 'Contrat de maintenance', prestations: 'Contrat de prestations récurrentes', autre: 'Contrat (autre)' };
  function entierOuNull(v, min, max) { if (v === null || v === undefined || v === '') return null; var n = parseInt(v, 10); return (isNaN(n) || n < min || (max != null && n > max)) ? undefined : n; }
  function nombreOuNull(v, min) { if (v === null || v === undefined || v === '') return null; var n = +v; return (isNaN(n) || n < min) ? undefined : n; }
  /* Valide la saisie d'un contrat : { ok, valeurs } ou { erreur }. */
  function validerContrat(s) {
    s = s || {};
    var ref = texte(s.ref), objet = texte(s.objet);
    if (!texte(s.marche_id)) return { erreur: 'marché d\'origine requis' };
    if (!ref) return { erreur: 'référence du contrat requise' };
    if (!objet) return { erreur: 'objet du contrat requis' };
    var type = TYPES_CONTRAT.indexOf(s.type) >= 0 ? s.type : 'maintenance';
    var periodicite = s.periodicite ? (PERIODICITES.indexOf(s.periodicite) >= 0 ? s.periodicite : undefined) : null;
    if (periodicite === undefined) return { erreur: 'périodicité de facturation inconnue' };
    var duree = entierOuNull(s.duree_mois, 1, 240), preavis = entierOuNull(s.preavis_denonciation_jours, 0, 365), delaiCaut = entierOuNull(s.delai_caution_definitive_jours, 0, 365);
    if (duree === undefined) return { erreur: 'durée de la période (mois) illisible' };
    if (preavis === undefined) return { erreur: 'préavis de dénonciation (jours) illisible' };
    if (delaiCaut === undefined) return { erreur: 'délai de dépôt du cautionnement (jours) illisible' };
    var montant = nombreOuNull(s.montant, 0), tva = nombreOuNull(s.tva_pct, 0);
    if (montant === undefined) return { erreur: 'montant illisible' };
    if (tva === undefined || tva > 100) return { erreur: 'taux de TVA illisible' };
    var dn = s.date_notification ? dateISO(s.date_notification) : null, dc = s.date_commencement ? dateISO(s.date_commencement) : null;
    if (s.date_notification && !dn) return { erreur: 'date de notification illisible (AAAA-MM-JJ attendu)' };
    if (s.date_commencement && !dc) return { erreur: 'date de commencement illisible (AAAA-MM-JJ attendu)' };
    return { ok: true, valeurs: { marche_id: String(s.marche_id), ref: ref, objet: objet, type: type, periodicite: periodicite, duree_mois: duree, reconduction_tacite: s.reconduction_tacite === true || s.reconduction_tacite === 'oui',
      preavis_denonciation_jours: preavis, delai_caution_definitive_jours: delaiCaut, montant: montant, tva_pct: tva, mentions_facture: texte(s.mentions_facture), pieces_a_joindre: texte(s.pieces_a_joindre),
      date_notification: dn, date_commencement: dc, statut: ['en_cours', 'termine', 'resilie', 'suspendu'].indexOf(s.statut) >= 0 ? s.statut : 'en_cours' } };
  }
  /* Nouvelle fiche contrat (id fourni par l'appelant). Le client et la référence du marché sont recopiés du marché d'origine pour la lecture ERP. */
  function nouveauContrat(marche, valeurs, id, par, le) {
    var v = valeurs || {};
    return {
      id: String(id), type_doc: 'contrat', type: v.type || 'maintenance', marche_id: String(v.marche_id), marche_ref: texte(marche && marche.ref), client: texte(marche && marche.maitre_ouvrage),
      ref: v.ref, objet: v.objet, statut: v.statut || 'en_cours',
      montant: v.montant, montant_nature: v.montant == null ? null : 'HT',
      date_notification: v.date_notification, date_notification_source: v.date_notification ? 'saisie' : null,
      date_commencement: v.date_commencement, date_commencement_source: v.date_commencement ? 'saisie' : null,
      duree_mois: v.duree_mois, reconduction_tacite: v.reconduction_tacite === true, preavis_denonciation_jours: v.preavis_denonciation_jours, delai_caution_definitive_jours: v.delai_caution_definitive_jours,
      facturation: { periodicite: v.periodicite, tva_pct: v.tva_pct, mentions_facture: v.mentions_facture, pieces_a_joindre: v.pieces_a_joindre },
      bordereau: null, os_pieces: [], ordres_service: [],
      cree_le: le || null, cree_par: par || null
    };
  }
  /* Met à jour une fiche existante avec des valeurs validées ; les champs posés par l'ordre de service (os_pieces, origines) sont préservés. */
  function majContrat(contrat, valeurs) {
    var c = JSON.parse(JSON.stringify(contrat || {})), v = valeurs || {};
    ['ref', 'objet', 'type', 'statut', 'montant', 'duree_mois', 'reconduction_tacite', 'preavis_denonciation_jours', 'delai_caution_definitive_jours'].forEach(function (k) { c[k] = v[k]; });
    c.montant_nature = v.montant == null ? null : 'HT';
    /* Ce que la lecture du contrat a posé en plus (terme, exemplaires, lieu de dépôt…) est préservé : le formulaire ne porte que ses quatre champs. */
    c.facturation = Object.assign({}, c.facturation || {}, { periodicite: v.periodicite, tva_pct: v.tva_pct, mentions_facture: v.mentions_facture, pieces_a_joindre: v.pieces_a_joindre });
    /* Un préavis saisi en jours dans le formulaire remplace un préavis lu en mois. */
    if (v.preavis_denonciation_jours != null && c.preavis_denonciation) c.preavis_denonciation = { valeur: v.preavis_denonciation_jours, unite: 'jours' };
    if ((v.date_notification || null) !== (c.date_notification || null)) { c.date_notification = v.date_notification; c.date_notification_source = v.date_notification ? 'saisie' : null; }
    if ((v.date_commencement || null) !== (c.date_commencement || null)) { c.date_commencement = v.date_commencement; c.date_commencement_source = v.date_commencement ? 'saisie' : null; }
    return c;
  }
  /* Contrat à facturation récurrente porté par une fiche de MARCHÉ (décision du directeur, boîte MP message 023, 22/12/2026).
   * estRecurrent : marché de services, case « Contrat à facturation récurrente » cochée, ou contrat (PDF) déposé et confirmé sur la fiche.
   * CHAMPS_CONTRAT_MARCHE : ce que la lecture du contrat pose sur la fiche hors du formulaire — un enregistrement du formulaire ne les efface jamais. */
  function estRecurrent(m) { return !!(m && (m.type === 'services' || m.facturation_recurrente === true || (m.contrat_pieces || []).length)); }
  var CHAMPS_CONTRAT_MARCHE = ['ref_lu', 'objet_lu', 'marche_ref_lu', 'client_lu', 'ao_ref', 'titulaire', 'groupement', 'mandataire', 'reconduction', 'retenue_garantie', 'cautionnement_definitif',
    'compte_bancaire_mention', 'bordereau', 'origines', 'contrat_pieces', 'contrat_lu_le', 'contrat_lu_par', 'facturation_recurrente_source'];
  /* Doublon de marché (boîte MP messages 021-022, 22/12/2026 : un contrat saisi deux fois comme un marché) : les AUTRES marchés qui portent la même
   * référence pour le même client, sans casse, accents ni ponctuation. Sert à avertir à l'enregistrement ; la personne peut continuer. */
  function marchesDeMemeReference(marches, s) {
    var n = function (x) { return String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, ''); };
    var ref = n(s && s.ref), mo = n(s && s.maitre_ouvrage);
    if (!ref || !mo) return [];
    return (marches || []).filter(function (m) { return m && String(m.id) !== String(s.id) && n(m.ref) === ref && n(m.maitre_ouvrage) === mo; });
  }
  function contratsDe(contrats, marcheId) { return (contrats || []).filter(function (c) { return String(c.marche_id) === String(marcheId); }); }

  return {
    PERIODICITES: PERIODICITES, LIBELLES_PERIODICITE: LIBELLES_PERIODICITE, TYPES_CONTRAT: TYPES_CONTRAT, LIBELLES_CONTRAT: LIBELLES_CONTRAT,
    validerContrat: validerContrat, nouveauContrat: nouveauContrat, majContrat: majContrat, contratsDe: contratsDe, marchesDeMemeReference: marchesDeMemeReference, estRecurrent: estRecurrent, CHAMPS_CONTRAT_MARCHE: CHAMPS_CONTRAT_MARCHE,
    TYPES_OS: TYPES_OS, LIBELLES_OS: LIBELLES_OS, TYPES_DOC: TYPES_DOC, LIBELLES_DOC: LIBELLES_DOC, CHAMPS_OS_MARCHE: CHAMPS_OS_MARCHE,
    dateISO: dateISO, normaliserRef: normaliserRef, refsCorrespondent: refsCorrespondent, assemblerDocuments: assemblerDocuments,
    proposer: proposer, dateFin: dateFin, confirmer: confirmer, datesDerivees: datesDerivees, echeancesCautionDefinitive: echeancesCautionDefinitive,
    libelleConfiance: libelleConfiance, resumeDocuments: resumeDocuments
  };
});
