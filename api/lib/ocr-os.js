/**
 * ocr-os.js — Lecture d'UNE page d'un ordre de service / d'une lettre de notification (SERVEUR only).
 *
 * Même chaîne que les actes de caution : même modèle précis (MPMainlevee.MODELE_OCR), même appel (ocr-acte._appelModele),
 * même cache par empreinte (préfixe « os-v1: » : le prompt diffère de celui des actes). FAIL-SOFT : sans ANTHROPIC_API_KEY,
 * { configure:false }. La normalisation (dates AAAA-MM-JJ, états de confiance) vient du module pur ; ici seulement l'appel réseau.
 * Lot « ordre de service » (boîte MP message 005, 21/12/2026).
 */
const MPMainlevee = require("../pv-mainlevee.js");
const ocrActe = require("./ocr-acte.js");

const VERSION_OS = "os-v1";
const PROMPT_OS = [
  "Tu lis UNE page d'un document administratif marocain lié à un marché public ou à un contrat (ordre de service, lettre de notification, autre).",
  "Rends UNIQUEMENT un JSON strict, sans texte autour :",
  '{ "type": "ordre_service" | "notification" | "autre" | "vierge",',
  '  "nature": "commencement" | "arret" | "reprise" | "autre" | null  (nature de l\'ordre de service : commencement des prestations/travaux, arrêt, reprise),',
  '  "numero": <numéro de l\'ordre de service ou de la lettre tel qu\'écrit, sinon null>,',
  '  "reference": <référence du courrier (ex. n° d\'enregistrement, réf. de la lettre), sinon null>,',
  '  "date": <date du document, AAAA-MM-JJ, sinon null>,',
  '  "date_commencement": <date de commencement des prestations ou des travaux, AAAA-MM-JJ : telle qu\'écrite, ou calculée si le texte la définit explicitement par rapport à une autre date (ex. « cinq jours après la date du présent ordre »), sinon null>,',
  '  "deduction": <si date_commencement est calculée, la phrase du document qui la définit et le calcul fait, sinon null>,',
  '  "marche_reference": <numéro ou référence du marché ou du contrat cité (ex. « marché n° 18/2026 »), sinon null>,',
  '  "objet": <objet du marché ou du contrat en quelques mots, sinon null>,',
  '  "confiances": { "type":0-100, "nature":0-100, "numero":0-100, "reference":0-100, "date":0-100, "date_commencement":0-100, "marche_reference":0-100 } }',
  "N'INVENTE JAMAIS une valeur absente : champ illisible → null et confiance 0. 100 = parfaitement lisible ; <80 = incertain.",
  "Une page sans texte utile est « vierge »."
].join("\n");

function _normaliserPage(brut, numeroPage) {
  brut = brut || {}; var cf = brut.confiances || {};
  var iso = function (v) { return (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : null; };
  var txt = function (v) { return (v != null && String(v).trim() && String(v).trim().toLowerCase() !== "null") ? String(v).trim() : null; };
  var type = ["ordre_service", "notification", "autre", "vierge"].indexOf(brut.type) >= 0 ? brut.type : "autre";
  var out = {
    page: numeroPage, type: type, nature: txt(brut.nature), numero: txt(brut.numero), reference: txt(brut.reference), date: iso(brut.date),
    date_commencement: iso(brut.date_commencement), deduction: txt(brut.deduction), marche_reference: txt(brut.marche_reference), objet: txt(brut.objet),
    confiances: {}
  };
  ["type", "nature", "numero", "reference", "date", "date_commencement", "marche_reference"].forEach(function (k) {
    out.confiances[k] = (k !== "type" && out[k] == null) ? "non_lu" : MPMainlevee.etatConfiance(cf[k]);
  });
  return out;
}

/* Lecture d'une page (buffer PDF d'une page, ou image). cacheGet/cacheSet : best-effort (Cosmos). */
async function lirePageOS(buffer, contentType, numeroPage, cacheGet, cacheSet) {
  if (!MPMainlevee.ocrConfigure(process.env.ANTHROPIC_API_KEY)) return { configure: false };
  var hash = ocrActe.hashActe(buffer);
  var cle = VERSION_OS + ":" + MPMainlevee.cleCacheOcr(hash, MPMainlevee.MODELE_OCR);
  if (cacheGet) { try { var hit = await cacheGet(cle); if (hit && hit.resultat) return Object.assign({ configure: true, cache: true, hash: hash }, _normaliserPage(hit.resultat, numeroPage)); } catch (e) {} }
  var brut = await ocrActe._appelModele(buffer, contentType, PROMPT_OS);
  if (cacheSet) { try { await cacheSet(cle, brut); } catch (e) {} }
  return Object.assign({ configure: true, cache: false, hash: hash }, _normaliserPage(brut, numeroPage));
}

module.exports = { lirePageOS, _normaliserPage, PROMPT_OS, VERSION_OS };
