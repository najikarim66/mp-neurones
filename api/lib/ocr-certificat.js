/**
 * ocr-certificat.js — Lecture d'UNE page d'un certificat de salarié (SERVEUR only). Lot « Importer des certificats » (boîte MP 015-016, 22/12/2026).
 *
 * Même chaîne que l'ordre de service et les actes de caution : même modèle (MPMainlevee.MODELE_OCR), même appel (ocr-acte._appelModele),
 * même clé déjà posée. FAIL-SOFT : sans clé, { configure:false } (la saisie à la main reste). Seul le document part vers le service de
 * lecture ; rien de ce qui est lu n'est journalisé ici, et aucun cache ne garde le contenu. La normalisation (dates strictes, confiances,
 * « non lu » jamais deviné) est dans le module pur certificats-import.js.
 */
const MPMainlevee = require("../pv-mainlevee.js");
const ocrActe = require("./ocr-acte.js");

const PROMPT_CERTIFICAT = [
  "Tu lis UNE page d'un document remis à une entreprise marocaine : certificat, attestation de formation, habilitation ou diplôme professionnel d'un salarié.",
  "Rends UNIQUEMENT un JSON strict, sans texte autour :",
  '{ "type": "certificat" | "suite" | "vierge" | "autre",',
  '  "certificats": [ { "titulaire": <prénom et nom de la personne certifiée, tels qu\'écrits, sinon null>,',
  '      "intitule": <intitulé exact de la certification, de la formation ou de l\'habilitation, sinon null>,',
  '      "organisme": <organisme qui délivre (centre de formation, éditeur, constructeur, autorité), sinon null>,',
  '      "date_obtention": <date de délivrance ou d\'obtention, AAAA-MM-JJ, sinon null>,',
  '      "date_validite": <date de fin de validité ou d\'expiration écrite sur le document, AAAA-MM-JJ, sinon null>,',
  '      "confiances": { "titulaire":0-100, "intitule":0-100, "organisme":0-100, "date_obtention":0-100, "date_validite":0-100 } } ] }',
  "« certificat » : la page porte un ou plusieurs certificats (un objet par certificat, dans l'ordre de la page). « suite » : la page continue le",
  "certificat de la page précédente (verso, annexe, signature seule). « vierge » : page sans texte utile. « autre » : tout autre document.",
  "Est un « certificat », en français, en anglais ou en toute autre langue : un certificat ou une attestation de réussite à un examen (« Exam Certificate »,",
  "« Certification », « Certificate of Achievement », « Certificate of Completion »), une certification d'éditeur ou de constructeur, un relevé qui atteste",
  "qu'une personne nommée a réussi ou détient une certification. Un tel document n'est JAMAIS « autre », même sans tampon ni signature manuscrite.",
  "N'INVENTE JAMAIS une valeur absente : champ illisible ou absent → null et confiance 0. Ne calcule aucune date : une durée de validité sans",
  "date de fin écrite laisse date_validite à null. Une date partielle (mois ou année seuls) → null. 100 = parfaitement lisible ; <80 = incertain."
].join("\n");

/* Rend { configure:false } sans clé, sinon { configure:true, brut } ; une erreur du service remonte à l'appelant, qui la nomme. */
async function lirePageCertificat(buffer, contentType) {
  if (!MPMainlevee.ocrConfigure(process.env.ANTHROPIC_API_KEY)) return { configure: false };
  return { configure: true, brut: await ocrActe._appelModele(buffer, contentType, PROMPT_CERTIFICAT) };
}
function disponible() { return !!MPMainlevee.ocrConfigure(process.env.ANTHROPIC_API_KEY); }

module.exports = { lirePageCertificat, disponible, PROMPT_CERTIFICAT };
