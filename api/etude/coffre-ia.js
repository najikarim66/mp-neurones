/* Coffre des documents de la société — lecture des DATES par l'IA (demande d'Imane, 03/12/2026).
 *
 * Un document à la fois, par un appel Messages ordinaire (pas un lot) : le dépôt est interactif, la réponse revient en quelques
 * secondes. Ce module n'est JAMAIS appelé par l'étude du DCE (claude.js, dce.js) et ne touche à aucun lot : gate
 * test/etude-coffre-hors-api.test.js. La réponse suit la convention du projet (UNE ligne par donnée, analysée en code par
 * MPEtude.lireReponseCoffre) ; le modèle est le paramètre « modele » de l'étude ; le coût réel se lit sur usage.
 *
 * Ce qui part : le fichier (PDF, JPEG ou PNG, 15 Mo au plus) et le type déclaré au dépôt. Rien d'autre.
 */
"use strict";
const CL = require("./claude.js");
const MPEtude = require("../etude-calc.js");

const SYSTEME = [
  "Tu es l'assistant administratif de NEURONES TECHNOLOGIES (Casablanca). On te montre UN document administratif de la société :",
  "attestation fiscale, attestation CNSS, registre de commerce, statuts, pouvoirs, certificat de qualification et classification,",
  "certificat ISO ou agrément, attestation de bonne exécution, RIB. Tu relèves ce qu'il atteste et ses dates.",
  "",
  "Règles absolues :",
  "- Tu ne t'appuies QUE sur le document joint. Ce qui n'y figure pas s'écrit ABSENT. Tu n'inventes aucune date.",
  "- Une date se donne au format AAAA-MM-JJ. Si la fin de validité n'est pas écrite mais qu'une durée l'est (« valable six mois »),",
  "  tu la calcules depuis la date d'émission et tu l'indiques comme calculée.",
  "- Tu réponds en français, UNE ligne par donnée, l'étiquette en majuscules suivie de « : », sans JSON, sans tableau, sans titre,",
  "  et rien d'autre avant ni après."
].join("\n");

const CONSIGNE = [
  "Réponds avec exactement ces lignes, dans cet ordre :",
  "TYPE: nature du document telle qu'écrite (ex. Attestation de régularité fiscale)",
  "EMETTEUR: organisme ou autorité qui l'a délivré",
  "SOCIETE: raison sociale du titulaire telle qu'écrite",
  "DATE_EMISSION: AAAA-MM-JJ ou ABSENT",
  "DATE_VALIDITE: AAAA-MM-JJ ou ABSENT (la date de FIN de validité ou d'expiration)",
  "VALIDITE_SOURCE: ecrite (la date figure sur le document) | calculee (déduite d'une durée écrite) | ABSENT",
  "CONFIANCE: haute | moyenne | basse (basse si le document est peu lisible, moyenne si la date est calculée)",
  "RESUME: une phrase : ce que le document atteste et pour quelle période"
].join("\n");

const SORTIE_MAX = 1024;

/* Coût estimé avant envoi : un PDF se compte PAR PAGE (JETONS_PAGE_PDF, jamais au poids), une image vaut une page. */
function estimation(octets, ext, modele) {
  const pages = ext === "pdf" ? CL.pagesEstimees(octets || 0) : 1;
  return MPEtude.coutUsd({ input_tokens: pages * CL.JETONS_PAGE_PDF + 600, output_tokens: SORTIE_MAX }, modele || CL.MODELE_DEFAUT);
}

function requete(octets, mime, ctx, modele) {
  ctx = ctx || {};
  if (!Object.keys(MPEtude.LISIBLE_IA).some((k) => MPEtude.LISIBLE_IA[k] === mime)) throw new Error("format non lisible par l'IA : " + mime);
  const source = { type: "base64", media_type: mime, data: Buffer.from(octets).toString("base64") };
  const contexte = "Pièce du coffre des documents de la société, type déclaré au dépôt : " + (ctx.typeLibelle || "non précisé") + (ctx.libelle ? ", libellé : " + ctx.libelle : "") + ".";
  const bloc = mime === "application/pdf" ? { type: "document", source, title: ctx.libelle || "document", context: contexte } : { type: "image", source };
  return {
    model: modele || CL.MODELE_DEFAUT, max_tokens: SORTIE_MAX, system: SYSTEME, output_config: { effort: "low" },
    messages: [{ role: "user", content: [bloc, { type: "text", text: contexte + "\n" + CONSIGNE }] }]
  };
}

async function lire(octets, mime, ctx, modele, clientApi) {
  const c = clientApi || CL.client();
  if (!c) throw new Error("clé de l'API non configurée côté serveur (" + CL.NOM_CLE + ")");
  const r = await c.messages.create(requete(octets, mime, ctx, modele));
  if (r.stop_reason === "refusal") {
    return { refus: true, motif: "lecture refusée par le modèle" + (r.stop_details && r.stop_details.explanation ? " : " + r.stop_details.explanation : ""), usage: r.usage, modele: r.model || modele };
  }
  const texte = (r.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
  return { texte, lecture: MPEtude.lireReponseCoffre(texte), usage: r.usage, modele: r.model || modele, stop_reason: r.stop_reason };
}

module.exports = { SYSTEME, CONSIGNE, SORTIE_MAX, estimation, requete, lire };
