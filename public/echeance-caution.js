/* =========================================================================
 * MP - Échéance des cautions : logique PURE (décision DG par délégation, message 003 du 21/12/2026).
 *
 * Chargé par public/index.html (global window.MPEchCaution) ET par l'API (copie api/echeance-caution.js,
 * tenue octet à octet par test/module-copy.test.js) ; gate : test/echeance-caution.test.js.
 *
 * Règle : l'échéance d'une caution n'est JAMAIS acquise sans confirmation humaine.
 *  1. L'échéance lue sur l'acte de caution (OCR, champ « echeance » + confiance) est une PROPOSITION ;
 *  2. à défaut, pour une retenue de garantie, le marché sert de repli : réception définitive PRONONCÉE
 *     (date réelle), sinon réception définitive CALCULÉE (réception provisoire + délai de garantie), en le disant ;
 *  3. sinon, saisie au formulaire.
 * Une proposition vit dans `date_echeance_proposee` ; `date_echeance` n'est posée QUE par confirmation ou saisie
 * (avec `date_echeance_source`). Les alertes et le compteur `echeanceRenseignee` du cockpit ne lisent que `date_echeance`.
 * Aucune écriture en masse : une proposition se fait caution par caution, depuis l'écran.
 * ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MPEchCaution = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ISO = /^\d{4}-\d{2}-\d{2}$/;
  function dateISO(v) { return (typeof v === 'string' && ISO.test(v)) ? v : null; }

  var SOURCES = { acte: 'acte', marche_reelle: 'marche_reelle', marche_calculee: 'marche_calculee', saisie: 'saisie' };
  var LIBELLES = {
    acte: 'lue sur l\'acte de caution',
    marche_reelle: 'réception définitive prononcée du marché',
    marche_calculee: 'calculée depuis le marché (réception provisoire + délai de garantie)',
    saisie: 'saisie'
  };
  /* Types de caution pour lesquels le marché est un repli (décision 003 : retenues de garantie). */
  var TYPES_REPLI_MARCHE = ['retenue_garantie'];

  function libelleSource(source) {
    var s = String(source || '').replace(/_confirmee$/, '');
    return LIBELLES[s] || 'origine non renseignée';
  }

  /* Proposition depuis la lecture OCR de l'acte : { champs:{ echeance }, confiances:{ echeance } } (sortie de ocr-acte). */
  function propositionDepuisActe(ocr) {
    var d = ocr && ocr.champs ? dateISO(ocr.champs.echeance) : null;
    if (!d) return null;
    var cf = ocr.confiances && ocr.confiances.echeance;
    return { date: d, source: SOURCES.acte, confiance: cf || 'non_lu' };
  }

  /* Repli marché, retenues de garantie seulement : réelle avant calculée. */
  function propositionDepuisMarche(caution, marche) {
    if (!caution || TYPES_REPLI_MARCHE.indexOf(caution.type) < 0 || !marche) return null;
    var reelle = marche.reception_definitive_prononcee === true ? dateISO(marche.date_reception_definitive_reelle) : null;
    if (reelle) return { date: reelle, source: SOURCES.marche_reelle, confiance: 'haute' };
    var calc = dateISO(marche.date_reception_definitive);
    if (calc) return { date: calc, source: SOURCES.marche_calculee, confiance: 'estimee' };
    return null;
  }

  /* Ordre : acte, puis marché. Renvoie { proposition, raison } ; raison nomme ce qui manque quand rien n'est proposé. */
  function proposer(caution, marche, ocr) {
    var pa = propositionDepuisActe(ocr);
    if (pa) return { proposition: pa, raison: null };
    var motifs = [];
    if (!caution || !caution.acte || !caution.acte.blob) motifs.push('acte absent');
    else if (!ocr) motifs.push('acte non lu');
    else motifs.push('aucune échéance lisible sur l\'acte');
    var pm = propositionDepuisMarche(caution, marche);
    if (pm) return { proposition: pm, raison: null };
    if (!caution || TYPES_REPLI_MARCHE.indexOf(caution.type) < 0) motifs.push('pas de repli marché pour ce type de caution');
    else if (!marche) motifs.push('marché introuvable');
    else motifs.push('marché sans réception définitive');
    return { proposition: null, raison: motifs.join(' ; ') + ' : saisie requise' };
  }

  /* État affiché : confirmee (date_echeance posée), proposee (proposition en attente), absente. */
  function etatEcheance(c) {
    c = c || {};
    var d = dateISO(c.date_echeance);
    if (d) return { etat: 'confirmee', date: d, source: c.date_echeance_source || SOURCES.saisie, confiance: null };
    var p = c.date_echeance_proposee;
    var dp = p ? dateISO(p.date) : null;
    if (dp) return { etat: 'proposee', date: dp, source: p.source || null, confiance: p.confiance || null };
    return { etat: 'absente', date: null, source: null, confiance: null };
  }
  function estRenseignee(c) { return !!dateISO(c && c.date_echeance); }

  /* Opérations JSON Patch (Cosmos), chemins ciblés : jamais la fiche entière. */
  function opsProposition(p, le) {
    if (!p || !dateISO(p.date)) return null;
    return [{ op: 'add', path: '/date_echeance_proposee', value: { date: p.date, source: p.source, confiance: p.confiance || null, proposee_le: le || null } }];
  }
  function opsConfirmation(c, par, le) {
    var e = etatEcheance(c);
    if (e.etat !== 'proposee') return null;
    return [
      { op: 'add', path: '/date_echeance', value: e.date },
      { op: 'add', path: '/date_echeance_source', value: e.source + '_confirmee' },
      { op: 'add', path: '/date_echeance_confirmee_par', value: par || null },
      { op: 'add', path: '/date_echeance_confirmee_le', value: le || null },
      { op: 'remove', path: '/date_echeance_proposee' }
    ];
  }
  function opsSaisie(c, date, par, le) {
    var d = dateISO(date);
    if (!d) return null;
    var ops = [
      { op: 'add', path: '/date_echeance', value: d },
      { op: 'add', path: '/date_echeance_source', value: SOURCES.saisie },
      { op: 'add', path: '/date_echeance_confirmee_par', value: par || null },
      { op: 'add', path: '/date_echeance_confirmee_le', value: le || null }
    ];
    if (c && c.date_echeance_proposee !== undefined) ops.push({ op: 'remove', path: '/date_echeance_proposee' });
    return ops;
  }

  /* ---------- Mesure (message 004 du 21/12/2026) : la fonction sert-elle à quelque chose ? LECTURE SEULE ----------
   * cautions = fiches VIVANTES ; marches = marchés ; lectures = { <hash de l'acte>: lecture OCR en cache | null (pas en cache) }.
   * Le hash vit dans le nom du blob (« actes/<sha256>.<ext> ») : aucune lecture du fichier, aucun appel au service d'IA. */
  var ETATS_VIVANTS = ['active', 'mainlevee_demandee', 'mainlevee_recue', 'piece_recue', 'demande_deposee'];
  function estVivante(c) { return !!c && ETATS_VIVANTS.indexOf(c.statut) >= 0; }
  function hashDe(blob) { var m = String(blob || '').match(/([0-9a-f]{64})/); return m ? m[1] : null; }
  function mesurer(cautions, marches, lectures) {
    lectures = lectures || {};
    var parId = {}; (marches || []).forEach(function (m) { parId[String(m.id)] = m; });
    var r = { vivantes: 0, avecActe: 0, sansActe: 0, enCache: 0, horsCache: 0, parType: {},
      repliMarche: { retenuesGarantie: 0, reelle: 0, calculee: 0, aucun: 0 },
      propositions: { acte: 0, marche: 0, saisieRequise: 0, indeterminees: 0 }, confianceActe: { lu: 0, douteux: 0, non_lu: 0 } };
    (cautions || []).forEach(function (c) {
      if (!estVivante(c)) return;
      r.vivantes++;
      var t = c.type || 'type non renseigné';
      var pt = r.parType[t] = r.parType[t] || { total: 0, avecActe: 0, enCache: 0, echeanceLisible: 0, sansEcheance: 0, horsCache: 0 };
      pt.total++;
      var h = hashDe(c.acte && c.acte.blob), lecture = null, enCache = false;
      if (h) { r.avecActe++; pt.avecActe++; lecture = lectures[h]; enCache = lecture !== null && lecture !== undefined; if (enCache) { r.enCache++; pt.enCache++; } else { r.horsCache++; pt.horsCache++; } }
      else r.sansActe++;
      /* Côté serveur la fiche porte `marcheId` (champ Cosmos), côté écran `marche_id` (fromCosmos) : les deux se lisent. */
      var m = parId[String(c.marche_id != null ? c.marche_id : c.marcheId)] || null;
      if (TYPES_REPLI_MARCHE.indexOf(c.type) >= 0) {
        r.repliMarche.retenuesGarantie++;
        var pm = propositionDepuisMarche(c, m);
        if (!pm) r.repliMarche.aucun++; else if (pm.source === SOURCES.marche_reelle) r.repliMarche.reelle++; else r.repliMarche.calculee++;
      }
      if (h && !enCache) { r.propositions.indeterminees++; return; }
      if (enCache) {
        var pa = propositionDepuisActe(lecture);
        if (pa) { pt.echeanceLisible++; r.confianceActe[pa.confiance === 'lu' ? 'lu' : (pa.confiance === 'douteux' ? 'douteux' : 'non_lu')]++; } else pt.sansEcheance++;
      }
      var p = proposer(c, m, enCache ? lecture : null).proposition;
      if (!p) r.propositions.saisieRequise++; else if (p.source === SOURCES.acte) r.propositions.acte++; else r.propositions.marche++;
    });
    return r;
  }

  /* Compteurs (§7 : chaque exclu porte son état). */
  function compter(cautions) {
    var r = { renseignees: 0, proposees: 0, absentes: 0 };
    (cautions || []).forEach(function (c) {
      var e = etatEcheance(c).etat;
      if (e === 'confirmee') r.renseignees++; else if (e === 'proposee') r.proposees++; else r.absentes++;
    });
    return r;
  }

  return {
    SOURCES: SOURCES, TYPES_REPLI_MARCHE: TYPES_REPLI_MARCHE, dateISO: dateISO, libelleSource: libelleSource,
    propositionDepuisActe: propositionDepuisActe, propositionDepuisMarche: propositionDepuisMarche, proposer: proposer,
    etatEcheance: etatEcheance, estRenseignee: estRenseignee,
    opsProposition: opsProposition, opsConfirmation: opsConfirmation, opsSaisie: opsSaisie, compter: compter,
    estVivante: estVivante, hashDe: hashDe, mesurer: mesurer
  };
});
