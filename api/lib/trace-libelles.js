/* Trace des enregistrements — dire le GESTE et l'ÉCRAN avec les mots que la personne voit (boîte MP message 031, 23/12/2026).
 * La page « Derniers enregistrements » du directeur ne montre jamais le nom d'une route ni un identifiant : chaque ligne de trace
 * (route, geste, genre de fiche) est traduite ici. Une route qui écrit sans libellé fait échouer la gate (cliquet) : aucun « nom technique »
 * ne peut arriver à l'écran par oubli. PUR : exécuté par la gate. */
"use strict";

/* Fiches enregistrées par la route générique : conteneur → [écran, ce qui est enregistré]. */
const FICHES = {
  mp_marches: ["Marchés", "la fiche d'un marché"], mp_cautions: ["Cautions bancaires", "une caution"], mp_aos: ["Appels d'offres", "un appel d'offres"],
  mp_paiements: ["Paiements", "un décompte"], mp_avenants: ["Marchés", "un avenant"], mp_contrats: ["Marchés", "un contrat rattaché"],
  mp_indices: ["Indices HCP", "des indices de révision"], mp_bordereau: ["Marchés", "un bordereau de prix"], mp_avancements: ["Marchés", "un avancement"],
  mp_veille_ao: ["Veille AO", "une ligne de la veille"], mp_config: ["Paramètres", "un réglage"], mp_banques: ["Paramètres", "une fiche de banque"],
  mp_releves_banque: ["Relevés banque", "un relevé de banque"], mp_mail_to: ["Paramètres", "les destinataires de la veille"]
};
/* Routes : nom de la fonction → [écran, { geste: phrase }, phrase par défaut]. */
const ROUTES = {
  cautionAnnulation: ["Cautions bancaires", { annuler: "Annuler une caution", retablir: "Rétablir une caution annulée" }, "Annuler ou rétablir une caution"],
  cautionPiece: ["Cautions bancaires", {}, "Joindre une pièce à une caution"],
  cautionDemandeBanque: ["Cautions bancaires", { lettre: "Générer la lettre de demande de mainlevée", depot: "Enregistrer le dépôt de la demande à la banque" }, "Demander une mainlevée à la banque"],
  cautionEcheance: ["Cautions bancaires", { proposer: "Proposer l'échéance d'une caution", confirmer: "Confirmer l'échéance d'une caution", saisir: "Saisir l'échéance d'une caution" }, "Renseigner l'échéance d'une caution"],
  cautionMainlevee: ["Cautions bancaires", {}, "Demander une mainlevée sans procès-verbal"],
  cautionLiberationDirecte: ["Cautions bancaires", {}, "Libérer une caution sans accusé de la banque"],
  cautionProvActe: ["Appels d'offres", {}, "Joindre l'acte d'une caution provisoire"],
  cautionActeOcr: ["Cautions bancaires", {}, "Lire l'acte d'une caution"],
  cautionActeCompare: ["Cautions bancaires", {}, "Comparer l'acte d'une caution à sa fiche"],
  actesMatch: ["Cautions bancaires", {}, "Rapprocher des actes et des cautions"],
  ocrComparaison: ["Cautions bancaires", {}, "Comparer deux lectures d'un acte"],
  banquesReferentiel: ["Paramètres", {}, "Enregistrer une fiche de banque"],
  banquesLectureActes: ["Paramètres", {}, "Lire les agences écrites sur les actes"],
  pvReception: ["Marchés", {}, "Déposer un procès-verbal de réception"],
  ordreService: ["Marchés", { lire: "Déposer et lire un ordre de service", confirmer: "Confirmer un ordre de service" }, "Déposer un ordre de service"],
  contratLecture: ["Marchés", { deposer: "Déposer le contrat (PDF)", deposer_ouvrir: "Déposer le contrat (PDF)", deposer_partie: "Envoyer une partie du contrat (PDF)", deposer_fermer: "Terminer le dépôt du contrat (PDF)",
    page: "Lire une page du contrat", corriger: "Corriger la lecture du contrat", confirmer: "Confirmer la lecture du contrat", abandonner: "Fermer une lecture du contrat sans rien poser" }, "Lire le contrat (PDF)"],
  certificationsImport: ["Certifications des salariés", { ouvrir: "Ouvrir un lot de certificats", fichier: "Déposer un certificat", page: "Lire une page de certificat", corriger: "Corriger un certificat lu",
    ecarter: "Écarter un certificat lu", reprendre: "Reprendre un certificat écarté", confirmer: "Confirmer un certificat", confirmer_sures: "Confirmer les certificats sûrs" }, "Importer des certificats"],
  certifications: ["Certifications des salariés", { creer: "Créer une certification", modifier: "Modifier une certification", annuler: "Annuler une certification", retablir: "Rétablir une certification", importer: "Importer des certifications" }, "Enregistrer une certification"],
  references: ["Références clients", { creer: "Créer une référence", modifier: "Modifier une référence", annuler: "Annuler une référence", retablir: "Rétablir une référence", importer: "Importer des références", scanner: "Déposer une attestation de référence", confirmer: "Confirmer une référence lue" }, "Enregistrer une référence"],
  coffre: ["Documents de la société", {}, "Déposer un document de la société"],
  coffreModifier: ["Documents de la société", { modifier: "Modifier un document", annuler: "Annuler un document", annuler_version: "Annuler une version d'un document", retablir: "Rétablir un document", garder_saisie: "Garder la date saisie", confirmer_ia: "Confirmer une date proposée" }, "Modifier un document de la société"],
  coffreAnalyser: ["Documents de la société", {}, "Lire les dates d'un document"],
  etudeLancer: ["Études d'AO", {}, "Lancer l'étude d'un appel d'offres"],
  etudeValider: ["Études d'AO", {}, "Valider le dossier de réponse"],
  etudeCompleter: ["Études d'AO", {}, "Compléter les articles d'une étude"],
  etudeDialogue: ["Études d'AO", {}, "Dialoguer avec l'IA sur une étude"],
  etudeParams: ["Études d'AO", {}, "Régler les paramètres des études"],
  etudePurger: ["Études d'AO", {}, "Purger les versions refusées d'une étude"],
  etudesTick: ["Études d'AO", {}, "Passage automatique des études"],
  dceTrigger: ["Veille AO", {}, "Demander le dossier de consultation"],
  scrapeTrigger: ["Veille AO", {}, "Relancer la collecte de la veille"],
  relevesBanque: ["Relevés banque", {}, "Enregistrer un relevé de banque"],
  parametresMp: ["Paramètres", {}, "Enregistrer un paramètre"],
  gardeVersionToggle: ["Paramètres", {}, "Basculer la garde de version"],
  relanceHebdo: ["Automatismes", {}, "Relance hebdomadaire"]
};
const INCONNU = { geste: "Geste non répertorié", ecran: "Écran non répertorié" };

function dire(l) {
  if (!l) return INCONNU;
  if (l.route === "data") {
    const f = FICHES[l.fiche && l.fiche.genre];
    if (!f) return { geste: (l.geste === "supprimer" ? "Supprimer" : "Enregistrer") + " une fiche", ecran: INCONNU.ecran };
    return { geste: (l.geste === "supprimer" ? "Supprimer " : "Enregistrer ") + f[1], ecran: f[0] };
  }
  const r = ROUTES[l.route];
  if (!r) return INCONNU;
  return { geste: r[1][l.geste] || r[2], ecran: r[0] };
}
const RESULTATS = { reussi: "Réussi", refuse: "Refusé", erreur: "En erreur" };
/* Ce que montre la page du directeur : rien de plus que la trace, sans route, sans code, sans identifiant.
   Les refus et les erreurs d'abord, puis les réussites ; dans chaque bloc, du plus récent au plus ancien. Filtres : personne, résultat. */
function page(lignes, o) {
  o = o || {};
  const T = (lignes || []).filter((x) => x && x.type_doc === "trace_enregistrement");
  const personnes = Array.from(new Set(T.map((x) => x.par || "non renseigné"))).sort();
  const F = T.filter((x) => (!o.par || (x.par || "non renseigné") === o.par) && (!o.resultat || x.resultat === o.resultat));
  const rang = (x) => (x.resultat === "reussi" ? 1 : 0);
  F.sort((a, b) => rang(a) - rang(b) || (a.le < b.le ? 1 : -1));
  const max = o.max || 300, compte = (L, r) => L.filter((x) => x.resultat === r).length;
  return {
    du_jour: { total: T.length, reussis: compte(T, "reussi"), refuses: compte(T, "refuse"), en_erreur: compte(T, "erreur") },
    filtrees: { total: F.length, reussis: compte(F, "reussi"), refuses: compte(F, "refuse"), en_erreur: compte(F, "erreur") },
    personnes: personnes, montrees: Math.min(F.length, max), non_montrees: Math.max(0, F.length - max),
    lignes: F.slice(0, max).map((x) => { const d = dire(x); return { le: x.le, par: x.par || "non renseigné", geste: d.geste, ecran: d.ecran, resultat: x.resultat, resultat_dit: RESULTATS[x.resultat] || "Non renseigné", motif: x.resultat === "reussi" ? null : (x.motif || null) }; })
  };
}
module.exports = { dire, page, ROUTES, FICHES, INCONNU, RESULTATS };
