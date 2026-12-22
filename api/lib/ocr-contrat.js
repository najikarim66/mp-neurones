/**
 * ocr-contrat.js — Lecture d'UNE page d'un contrat rattaché à un marché (SERVEUR only). Lot « Déposer le contrat (PDF) » (boîte MP messages 018-019, 22/12/2026).
 *
 * Même moyen de lecture que l'ordre de service, les actes et les certificats : même modèle (MPMainlevee.MODELE_OCR), même clé déjà posée,
 * aucune clé nouvelle. FAIL-SOFT : sans clé, { configure:false } (la saisie à la main reste). Seul le document part vers le service de
 * lecture ; rien de ce qui est lu n'est journalisé, aucun cache ne garde le contenu. Le compte bancaire n'est PAS demandé en valeur.
 *
 * Un appel de fonction est limité à 45 s : chaque lecture est donc BORNÉE (réponse courte, délai d'abandon). Une page de bordereau trop
 * dense pour une réponse courte est rendue « coupée » : l'appelant la relit alors PAR TRANCHES de lignes (tranche 1, 2, …), chaque tranche
 * tenant dans un appel. Rien n'est jamais complété ni deviné entre deux tranches.
 * La normalisation (nombres, énumérations, « non trouvé » jamais deviné) est dans le module pur contrat-lecture.js.
 */
const MPMainlevee = require("../pv-mainlevee.js");

const SORTIE_MAX = 1800, DELAI_MS = 36000, LIGNES_PAR_TRANCHE = 8;
const FORME = [
  "Rends UNIQUEMENT un JSON strict, sans texte autour :",
  '{ "type": "contrat" | "bordereau" | "vierge" | "autre",',
  '  "rubriques": { <nom>: { "valeur": <valeur>, "confiance": 0-100, "article": <article ou clause où la valeur est écrite, ex. "article 7", sinon null> } },',
  '  "lignes": [ { "num": <numéro du prix>, "designation": <désignation>, "unite": <unité>, "quantite": <nombre>, "prix_unitaire_ht": <nombre>, "montant_ht": <nombre>,',
  '               "nature": "forfait_periode" | "au_realise" | null, "plafond_ht": <plafond si la ligne est au réalisé, sinon null>, "confiance": 0-100 } ],',
  '  "totaux": { "total_ht": <nombre>, "tva": <montant de la TVA>, "total_ttc": <nombre>, "confiance": 0-100 } | null,',
  '  "compte_bancaire": { "present": true | false, "article": <article où un compte bancaire est désigné, sinon null> },',
  '  "lignes_restantes": true | false }'
];
const REGLES = [
  "Noms de rubriques possibles, à ne rendre QUE si la valeur est écrite sur cette page :",
  "numero (numéro du contrat), objet, marche_ref (marché d'origine cité), ao_ref (appel d'offres d'origine), client (maître d'ouvrage),",
  "titulaire, groupement (oui|non), mandataire, duree_mois (nombre), reconduction_tacite (oui|non), reconduction_nombre_max (nombre),",
  "reconduction_duree_max_mois (nombre), preavis_valeur (nombre), preavis_unite (jours|mois), periodicite (mensuelle|bimestrielle|trimestrielle|",
  "semestrielle|annuelle|a_la_prestation), terme (echu|a_echoir), tva_pct (nombre), retenue_garantie (oui|non), retenue_garantie_taux_pct (nombre),",
  "cautionnement_taux_pct (nombre), cautionnement_delai_jours (nombre), mentions_facture, pieces_a_joindre, exemplaires (nombre), lieu_depot.",
  "lieu_depot : SEULEMENT l'endroit où les factures se déposent ou s'envoient (bureau d'ordre, service, adresse), dit par la clause de facturation ou de paiement. Jamais le tribunal compétent, le lieu de règlement des litiges, l'élection de domicile ni le lieu d'exécution des prestations : si la page ne dit pas où déposer les factures, ne rends pas lieu_depot.",
  "objet, client, titulaire, mandataire, numero, marche_ref, ao_ref : rends-les SEULEMENT là où le contrat les définit (page de garde, préambule qui désigne les",
  "parties, article « Objet ») — pas à chaque rappel en en-tête, en pied de page, dans une signature ou un cachet. Recopie le texte tel qu'écrit.",
  "« bordereau » : la page porte des lignes du bordereau des prix ou du détail estimatif ; rends chaque ligne telle qu'écrite, sans rien calculer :",
  "ne déduis ni quantité, ni prix, ni montant, ni total. nature = forfait_periode si le prix est un forfait par mois, trimestre ou an ; au_realise si",
  "le prix se paie à la prestation réalisée (bon de commande, intervention, pièce) — alors plafond_ht si un plafond est écrit.",
  "N'INVENTE JAMAIS : valeur absente ou illisible → ne rends pas la rubrique, ou null. Les nombres sont rendus en nombres (point décimal, sans espace).",
  "Ne rends JAMAIS un numéro de compte, un RIB ni un nom de banque : seulement present et article. 100 = parfaitement lisible ; <80 = incertain."
];
const ENTETE = "Tu lis UNE page d'un contrat marocain rattaché à un marché public (contrat de maintenance, de prestations, convention), éventuellement scannée de travers.";
/* tranche 0 = la page entière ; tranche k >= 1 = seulement les lignes de rang (k-1)×8+1 à k×8, dans l'ordre de la page. */
function consigne(tranche) {
  const k = parseInt(tranche, 10) || 0;
  if (!k) return [ENTETE].concat(FORME, ["lignes_restantes vaut toujours false ici : rends TOUTES les lignes de la page."], REGLES).join("\n");
  const de = (k - 1) * LIGNES_PAR_TRANCHE + 1, a = k * LIGNES_PAR_TRANCHE;
  return [ENTETE].concat(FORME, [
    "Cette page porte beaucoup de lignes : elle est lue PAR TRANCHES. Rends UNIQUEMENT les lignes de prix de rang " + de + " à " + a + " dans l'ordre de la page (la première ligne de prix de la page est de rang 1),",
    "sans en sauter ni en répéter. lignes_restantes = true s'il reste des lignes de prix après le rang " + a + " sur cette page, sinon false.",
    k === 1 ? "Rends aussi les rubriques, les totaux et le compte bancaire de la page." : "Ne rends PAS les rubriques (objet vide {}) ; rends les totaux seulement s'ils sont écrits sur cette page."
  ], REGLES).join("\n");
}

async function appel(buffer, contentType, tranche) {
  const Anthropic = require("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0 });
  const source = contentType === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: buffer.toString("base64") } }
    : { type: "image", source: { type: "base64", media_type: contentType, data: buffer.toString("base64") } };
  const resp = await client.messages.create({ model: MPMainlevee.MODELE_OCR, max_tokens: SORTIE_MAX, messages: [{ role: "user", content: [source, { type: "text", text: consigne(tranche) }] }] }, { timeout: DELAI_MS });
  let txt = ""; (resp.content || []).forEach((b) => { if (b.type === "text") txt += b.text; });
  return { brut: txt, coupe: resp.stop_reason === "max_tokens" };
}
/* Rend { configure:false } sans clé, sinon { configure:true, brut, coupe } ; une erreur ou un délai du service remonte à l'appelant, qui le nomme. */
async function lirePageContrat(buffer, contentType, tranche) {
  if (!MPMainlevee.ocrConfigure(process.env.ANTHROPIC_API_KEY)) return { configure: false };
  const r = await appel(buffer, contentType, tranche);
  return { configure: true, brut: r.brut, coupe: r.coupe };
}
function disponible() { return !!MPMainlevee.ocrConfigure(process.env.ANTHROPIC_API_KEY); }

module.exports = { lirePageContrat, disponible, consigne, SORTIE_MAX, DELAI_MS, LIGNES_PAR_TRANCHE, PROMPT_CONTRAT: consigne(0) };
