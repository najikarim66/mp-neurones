/* Références clients — lecture d'une ATTESTATION DE BONNE EXÉCUTION (ou PV de réception) par l'IA (demande du DG, 03/12/2026 :
 * « scanner et uploader l'ensemble des références clients »).
 *
 * Même cadre que coffre-ia.js : un fichier à la fois, appel Messages ordinaire (jamais un lot, jamais avec l'étude du DCE : gate
 * etude-coffre-hors-api), UNE ligne par donnée analysée en code par MPEtude.lireReponseReference, modèle = paramètre de l'étude,
 * coût réel sur usage. Ce qui part : le fichier (PDF, JPEG ou PNG) et son nom. Rien d'autre. Ce qui n'est pas lu reste ABSENT :
 * la fiche créée est marquée « à confirmer » et se relit à la main.
 */
"use strict";
const CL = require("./claude.js");
const MPEtude = require("../etude-calc.js");

const SYSTEME = [
  "Tu es l'assistant administratif de NEURONES TECHNOLOGIES (Casablanca), intégrateur d'infrastructures techniques (réseaux, télécoms,",
  "câblage, courant faible, électricité, audiovisuel). On te montre UNE attestation de bonne exécution, une attestation de référence ou un",
  "procès-verbal de réception délivré par un client à NEURONES TECHNOLOGIES. Tu relèves ce que le document dit du marché exécuté.",
  "",
  "Règles absolues :",
  "- Tu ne t'appuies QUE sur le document joint. Ce qui n'y figure pas s'écrit ABSENT. Tu n'inventes ni client, ni montant, ni date.",
  "- Le CLIENT est l'organisme qui a DÉLIVRÉ l'attestation (maître d'ouvrage, donneur d'ordre), jamais NEURONES TECHNOLOGIES.",
  "- Une date se donne au format AAAA-MM-JJ ; une année seule s'écrit AAAA. Un montant se donne en chiffres, en dirhams, sans espace ni",
  "  symbole (ex. 1250000.00) ; si le document dit HT ou TTC, tu le précises dans MONTANT_NATURE.",
  "- Tu réponds en français, UNE ligne par donnée, l'étiquette en majuscules suivie de « : », sans JSON, sans tableau, sans titre,",
  "  et rien d'autre avant ni après."
].join("\n");

const CONSIGNE = [
  "Réponds avec exactement ces lignes, dans cet ordre :",
  "CLIENT: organisme qui délivre l'attestation (maître d'ouvrage), tel qu'écrit",
  "OBJET: objet du marché ou des travaux, tel qu'écrit",
  "MARCHE_REF: numéro ou référence du marché, du bon de commande ou du contrat, ou ABSENT",
  "DATE_DEBUT: AAAA-MM-JJ (ordre de service, début des travaux) ou ABSENT",
  "DATE_FIN: AAAA-MM-JJ (réception, achèvement, livraison) ou ABSENT",
  "ANNEE: AAAA (année d'exécution ou de réception) ou ABSENT",
  "DATE_ATTESTATION: AAAA-MM-JJ (date de signature de l'attestation) ou ABSENT",
  "MONTANT: montant en dirhams en chiffres, ou ABSENT",
  "MONTANT_NATURE: HT | TTC | ABSENT",
  "LIEU: ville ou site d'exécution, ou ABSENT",
  "DOMAINE: nature des prestations en quelques mots (ex. câblage réseau, vidéosurveillance, téléphonie IP)",
  "SIGNATAIRE: fonction du signataire de l'attestation, ou ABSENT",
  "APPRECIATION: ce que le client dit de l'exécution (ex. travaux exécutés à notre entière satisfaction), ou ABSENT",
  "CONFIANCE: haute | moyenne | basse (basse si le document est peu lisible ou si le client n'est pas clairement identifié)",
  "RESUME: une phrase : qui atteste quoi, pour quel marché et quand"
].join("\n");

/* Page d'un LOT (DG 04/12/2026 : toutes les attestations d'un coup dans le chargeur) : l'IA dit d'abord si la page commence une attestation,
 * continue la précédente ou est vierge ; le regroupement se fait en code (MPEtude.grouperPagesLot). */
const CONSIGNE_PAGE = "PAGE: debut | suite | vierge (debut = cette page COMMENCE une attestation : en-tête du client, titre, destinataire ; suite = elle CONTINUE l'attestation de la page précédente, par exemple signature, cachet, fin du texte ; vierge = page blanche, verso vide ou sans contenu utile)";
const SORTIE_MAX = 1024;

function estimation(octets, ext, modele) {
  const pages = ext === "pdf" ? CL.pagesEstimees(octets || 0) : 1;
  return MPEtude.coutUsd({ input_tokens: pages * CL.JETONS_PAGE_PDF + 900, output_tokens: SORTIE_MAX }, modele || CL.MODELE_DEFAUT);
}

function requete(octets, mime, ctx, modele) {
  ctx = ctx || {};
  if (!Object.keys(MPEtude.LISIBLE_IA).some((k) => MPEtude.LISIBLE_IA[k] === mime)) throw new Error("format non lisible par l'IA : " + mime);
  const source = { type: "base64", media_type: mime, data: Buffer.from(octets).toString("base64") };
  let contexte = "Attestation de référence déposée dans MP Manager" + (ctx.nom_fichier ? ", fichier « " + ctx.nom_fichier + " »" : "") + ".";
  let consigne = CONSIGNE;
  if (ctx.lot) {
    contexte = "Page " + ctx.lot.page + " sur " + ctx.lot.pages + " d'un lot scanné où plusieurs attestations se suivent (MP Manager" + (ctx.nom_fichier ? ", fichier « " + ctx.nom_fichier + " »" : "") + "). " +
      (ctx.lot.precedente ? "La page précédente appartient à l'attestation : " + ctx.lot.precedente + "." : "C'est la première page lue du lot.") + " Tu relèves ce qui est écrit SUR CETTE PAGE seulement.";
    consigne = "Réponds avec exactement ces lignes, dans cet ordre :\n" + CONSIGNE_PAGE + "\n" + CONSIGNE.replace(/^Réponds avec exactement ces lignes, dans cet ordre :\n/, "");
  }
  const bloc = mime === "application/pdf" ? { type: "document", source, title: ctx.nom_fichier || "attestation", context: contexte } : { type: "image", source };
  return {
    model: modele || CL.MODELE_DEFAUT, max_tokens: SORTIE_MAX, system: SYSTEME, output_config: { effort: "low" },
    messages: [{ role: "user", content: [bloc, { type: "text", text: contexte + "\n" + consigne }] }]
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
  return { texte, lecture: MPEtude.lireReponseReference(texte), usage: r.usage, modele: r.model || modele, stop_reason: r.stop_reason };
}

module.exports = { SYSTEME, CONSIGNE, CONSIGNE_PAGE, SORTIE_MAX, estimation, requete, lire };
