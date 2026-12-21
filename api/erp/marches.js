/* =========================================================================
 * erp/marches.js — Lecture des marchés et contrats de MP par l'ERP (boîte MP message 006, 21/12/2026). PUR.
 *
 * Forme servie à GET /api/marches-erp (liste des marchés et contrats en cours d'exécution) et ?id=<identifiant> (fiche d'un seul).
 * Destiné au SERVEUR de l'ERP (échéancier de facturation des contrats récurrents) : les montants y sont, c'est la matière de la facture ;
 * ils ne sortent que par la route gardée, jamais vers un navigateur. Ce que MP ne détient pas est rendu « non renseigné » (null + liste
 * `non_renseigne`), jamais deviné. Les dates de commencement et de notification sortent avec leur ORIGINE : une proposition non confirmée
 * (date_echeance_proposee, os_pieces « propose ») ne sort jamais.
 * Gate : test/marches-erp.test.js.
 * ========================================================================= */
'use strict';

const MPOS = require('../ordre-service.js');

const ISO = /^\d{4}-\d{2}-\d{2}$/;
function dateISO(v) { return (typeof v === 'string' && ISO.test(v)) ? v : null; }
function nombre(v) { return (v === null || v === undefined || v === '' || isNaN(+v)) ? null : +v; }
function texte(v) { return (v != null && String(v).trim()) ? String(v).trim() : null; }

const STATUTS_EN_COURS = ['en_cours', 'suspendu'];
const TYPES_MP = { travaux: 'marché de travaux', fournitures: 'marché de fournitures', services: 'marché de services' };

/* Nature : contrat (récurrent, à durée) ou marché ; MP ne porte pas de champ explicite, la nature se lit sur la durée de période. */
function nature(m) { return (nombre(m.duree_mois) > 0 || m.reconduction_tacite === true) ? 'contrat' : 'marche'; }

function dateAvecOrigine(date, source, defaut) { const d = dateISO(date); return d ? { date: d, origine: texte(source) || defaut } : null; }

function resumeMarche(m) {
  const dd = MPOS.datesDerivees(m, [], 0, Date.now());
  return {
    id: String(m.id), reference: texte(m.ref), objet: texte(m.objet) || texte(m.titre), client: texte(m.maitre_ouvrage), type_mp: texte(m.type), type_libelle: TYPES_MP[m.type] || 'non renseigné',
    nature: nature(m), statut: texte(m.statut),
    commencement: dateAvecOrigine(m.date_commencement, m.date_commencement_source, 'saisie'),
    fin_execution_calculee: dateISO(m.date_fin_calculee), fin_periode: dd.fin_periode.date
  };
}

function ficheMarche(m, bordereau, avenants, cautions, nowMs) {
  nowMs = typeof nowMs === 'number' ? nowMs : Date.now();
  const nonRenseigne = [];
  const dd = MPOS.datesDerivees(m, cautions || [], (avenants || []).reduce((s, a) => s + (nombre(a.delai_supplementaire_jours) || 0), 0), nowMs);
  const r = resumeMarche(m);
  const fiche = {
    id: r.id, reference: r.reference, objet: r.objet, client: r.client, type_mp: r.type_mp, type_libelle: r.type_libelle, nature: r.nature, statut: r.statut,
    marche_origine: null, cotraitants: null,
    montant: { valeur: nombre(m.montant), devise: 'MAD', nature: 'non renseigné (MP ne distingue pas HT et TTC sur la fiche)' },
    dates: {
      attribution: dateISO(m.date_attribution),
      notification: dateAvecOrigine(m.date_notification, m.date_notification_source, 'saisie'),
      commencement: r.commencement,
      delai_execution_jours: nombre(m.delai_execution),
      fin_execution_calculee: dd.fin_execution.date, fin_execution_raison: dd.fin_execution.raison,
      duree_mois: nombre(m.duree_mois), reconduction_tacite: m.reconduction_tacite === true,
      fin_periode: dd.fin_periode.date, fin_periode_raison: dd.fin_periode.raison,
      preavis_denonciation_jours: nombre(m.preavis_denonciation_jours),
      limite_denonciation: dd.limite_denonciation.date, limite_denonciation_raison: dd.limite_denonciation.raison,
      reception_provisoire: dateISO(m.date_reception_provisoire),
      reception_definitive: m.reception_definitive_prononcee === true ? dateISO(m.date_reception_definitive_reelle) : null,
      reception_definitive_calculee: dateISO(m.date_reception_definitive)
    },
    facturation: {
      periodicite: null, tva: null, retenue_garantie_pct: nombre(m.garantie), mentions_facture: null, pieces_a_joindre: null,
      delai_garantie_mois: nombre(m.delai_garantie_mois)
    },
    bordereau: null,
    avenants: (avenants || []).map((a) => ({ numero: texte(a.numero), date_signature: dateISO(a.date_signature), objet: texte(a.objet), montant_ht: nombre(a.montant_ht), delai_supplementaire_jours: nombre(a.delai_supplementaire_jours), delai_garantie_mois: nombre(a.delai_garantie_mois) })),
    cautions: { definitives: 0, retenues_garantie: 0 },
    non_renseigne: nonRenseigne
  };
  (cautions || []).forEach((c) => { if (String(c.marcheId != null ? c.marcheId : c.marche_id) !== String(m.id)) return; if (c.type === 'bonne_execution') fiche.cautions.definitives++; else if (c.type === 'retenue_garantie') fiche.cautions.retenues_garantie++; });
  if (bordereau && Array.isArray(bordereau.postes) && bordereau.postes.length) {
    fiche.bordereau = { detenu: true, postes: bordereau.postes.map((p) => ({ numero: texte(p.num), designation: texte(p.designation), unite: texte(p.unite), quantite: nombre(p.quantite), prix_unitaire: nombre(p.pu_initial) })) };
  } else fiche.bordereau = { detenu: false, raison: 'bordereau des prix non détenu par MP pour ce marché' };
  /* Ce que MP ne détient pas, dit nommément (§7). */
  nonRenseigne.push('marche_origine', 'cotraitants', 'facturation.periodicite', 'facturation.tva', 'facturation.mentions_facture', 'facturation.pieces_a_joindre', 'montant.nature');
  if (!fiche.dates.notification) nonRenseigne.push('dates.notification');
  if (!fiche.dates.commencement) nonRenseigne.push('dates.commencement');
  if (fiche.dates.delai_execution_jours == null) nonRenseigne.push('dates.delai_execution_jours');
  if (fiche.dates.duree_mois == null) nonRenseigne.push('dates.duree_mois');
  if (fiche.dates.preavis_denonciation_jours == null) nonRenseigne.push('dates.preavis_denonciation_jours');
  if (!fiche.bordereau.detenu) nonRenseigne.push('bordereau');
  return fiche;
}

function liste(marches, nowMs) {
  return (marches || []).filter((m) => STATUTS_EN_COURS.indexOf(m.statut) >= 0).map(resumeMarche).sort((a, b) => String(a.reference || '').localeCompare(String(b.reference || '')));
}

/* Forme (clés exactes) : la liste et la fiche. */
const FORME_RESUME = ['id', 'reference', 'objet', 'client', 'type_mp', 'type_libelle', 'nature', 'statut', 'commencement', 'fin_execution_calculee', 'fin_periode'];
const FORME_FICHE = ['id', 'reference', 'objet', 'client', 'type_mp', 'type_libelle', 'nature', 'statut', 'marche_origine', 'cotraitants', 'montant', 'dates', 'facturation', 'bordereau', 'avenants', 'cautions', 'non_renseigne'];
function memesCles(o, cles) { return !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join(',') === cles.slice().sort().join(','); }
function formeListeValide(r) { return !!r && typeof r.lu_le === 'string' && Array.isArray(r.marches) && r.marches.every((x) => memesCles(x, FORME_RESUME)) && typeof r.total === 'number' && Array.isArray(r.illisibles); }
function formeFicheValide(r) { return !!r && typeof r.lu_le === 'string' && memesCles(r.marche, FORME_FICHE) && Array.isArray(r.illisibles); }

module.exports = { resumeMarche, ficheMarche, liste, nature, FORME_RESUME, FORME_FICHE, formeListeValide, formeFicheValide, STATUTS_EN_COURS };
