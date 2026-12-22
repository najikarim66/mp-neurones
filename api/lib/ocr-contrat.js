/**
 * ocr-contrat.js — Lecture d'UNE page d'un contrat rattaché à un marché (SERVEUR only). Lot « Déposer le contrat (PDF) » (boîte MP message 018, 22/12/2026).
 *
 * Même moyen de lecture que l'ordre de service, les actes et les certificats : même modèle (MPMainlevee.MODELE_OCR), même clé déjà posée,
 * aucune clé nouvelle. Seule la taille de la réponse diffère (une page de bordereau porte beaucoup de lignes). FAIL-SOFT : sans clé,
 * { configure:false } (la saisie à la main reste). Seul le document part vers le service de lecture ; rien de ce qui est lu n'est journalisé,
 * aucun cache ne garde le contenu. Le compte bancaire n'est PAS demandé en valeur : seulement s'il est désigné, et à quel article.
 * La normalisation (nombres, énumérations, « non trouvé » jamais deviné) est dans le module pur contrat-lecture.js.
 */
const MPMainlevee = require("../pv-mainlevee.js");

const SORTIE_MAX = 4096;
const PROMPT_CONTRAT = [
  "Tu lis UNE page d'un contrat marocain rattaché à un marché public (contrat de maintenance, de prestations, convention), éventuellement scannée de travers.",
  "Rends UNIQUEMENT un JSON strict, sans texte autour :",
  '{ "type": "contrat" | "bordereau" | "vierge" | "autre",',
  '  "rubriques": { <nom>: { "valeur": <valeur>, "confiance": 0-100, "article": <article ou clause où la valeur est écrite, ex. "article 7", sinon null> } },',
  '  "lignes": [ { "num": <numéro du prix>, "designation": <désignation>, "unite": <unité>, "quantite": <nombre>, "prix_unitaire_ht": <nombre>, "montant_ht": <nombre>,',
  '               "nature": "forfait_periode" | "au_realise" | null, "plafond_ht": <plafond si la ligne est au réalisé, sinon null>, "confiance": 0-100 } ],',
  '  "totaux": { "total_ht": <nombre>, "tva": <montant de la TVA>, "total_ttc": <nombre>, "confiance": 0-100 } | null,',
  '  "compte_bancaire": { "present": true | false, "article": <article où un compte bancaire est désigné, sinon null> } }',
  "Noms de rubriques possibles, à ne rendre QUE si la valeur est écrite sur cette page :",
  "numero (numéro du contrat), objet, marche_ref (marché d'origine cité), ao_ref (appel d'offres d'origine), client (maître d'ouvrage),",
  "titulaire, groupement (oui|non), mandataire, duree_mois (nombre), reconduction_tacite (oui|non), reconduction_nombre_max (nombre),",
  "reconduction_duree_max_mois (nombre), preavis_valeur (nombre), preavis_unite (jours|mois), periodicite (mensuelle|bimestrielle|trimestrielle|",
  "semestrielle|annuelle|a_la_prestation), terme (echu|a_echoir), tva_pct (nombre), retenue_garantie (oui|non), retenue_garantie_taux_pct (nombre),",
  "cautionnement_taux_pct (nombre), cautionnement_delai_jours (nombre), mentions_facture, pieces_a_joindre, exemplaires (nombre), lieu_depot.",
  "« bordereau » : la page porte des lignes du bordereau des prix ou du détail estimatif ; rends chaque ligne telle qu'écrite, sans rien calculer :",
  "ne déduis ni quantité, ni prix, ni montant, ni total. nature = forfait_periode si le prix est un forfait par mois, trimestre ou an ; au_realise si",
  "le prix se paie à la prestation réalisée (bon de commande, intervention, pièce) — alors plafond_ht si un plafond est écrit.",
  "N'INVENTE JAMAIS : valeur absente ou illisible → ne rends pas la rubrique, ou null. Les nombres sont rendus en nombres (point décimal, sans espace).",
  "Ne rends JAMAIS un numéro de compte, un RIB ni un nom de banque : seulement present et article. 100 = parfaitement lisible ; <80 = incertain."
].join("\n");

async function appel(buffer, contentType) {
  const Anthropic = require("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const source = contentType === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: buffer.toString("base64") } }
    : { type: "image", source: { type: "base64", media_type: contentType, data: buffer.toString("base64") } };
  const resp = await client.messages.create({ model: MPMainlevee.MODELE_OCR, max_tokens: SORTIE_MAX, messages: [{ role: "user", content: [source, { type: "text", text: PROMPT_CONTRAT }] }] });
  let txt = ""; (resp.content || []).forEach((b) => { if (b.type === "text") txt += b.text; });
  if (resp.stop_reason === "max_tokens") throw new Error("réponse du service de lecture coupée (page trop dense)");
  return txt;
}
/* Rend { configure:false } sans clé, sinon { configure:true, brut } ; une erreur du service remonte à l'appelant, qui la nomme. */
async function lirePageContrat(buffer, contentType) {
  if (!MPMainlevee.ocrConfigure(process.env.ANTHROPIC_API_KEY)) return { configure: false };
  return { configure: true, brut: await appel(buffer, contentType) };
}
function disponible() { return !!MPMainlevee.ocrConfigure(process.env.ANTHROPIC_API_KEY); }

module.exports = { lirePageContrat, disponible, PROMPT_CONTRAT, SORTIE_MAX };
