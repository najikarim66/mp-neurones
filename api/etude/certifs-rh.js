/**
 * etude/certifs-rh.js — CERTIFICATIONS DES SALARIÉS LUES CHEZ RH POUR LE DOSSIER DE RÉPONSE (boîte MP messages 012 et 013, 21-22/12/2026).
 *
 * RH est la source unique. MP lit de serveur à serveur, à l'ouverture de l'écran, par la clé d'échange DÉJÀ posée entre RH et MP
 * (MP_RELANCE_HEBDO_SECRET, en-tête x-mp-relance-secret) : jamais affichée, jamais journalisée, jamais renvoyée au navigateur.
 * AUCUNE copie durable de l'annuaire : la liste n'est écrite nulle part. Seule l'attestation CHOISIE est copiée dans le stockage de
 * l'étude (<etude>/certifications-rh/…) et notée sur l'étude avec sa trace (qui, quand, confirmation écrite d'une expirée).
 *
 *   GET  /api/certifications-rh?etudeId&veilleId                              → { lecture | illisible | refusee, jointes }
 *   GET  /api/certifications-rh?etudeId&veilleId&quoi=scan&personne&certification → l'attestation, affichée par le navigateur
 *   POST /api/certifications-rh { etudeId, veilleId, action: "joindre", choix: [{ personne, certification, confirmation }] }
 *   POST /api/certifications-rh { etudeId, veilleId, action: "retirer" }
 *
 * traiter(req, deps) est PUR de toute infrastructure : deps = { appelRH(action, query) → { status, body }, lireEtude(id, veilleId),
 * ecrireEtude(e), dateDepot(etude), jours(), ecrireScan(nom, octets, mime), par, maintenant() } — remplaçables par la gate.
 */
"use strict";
const MPEtude = require("../etude-calc.js");

const HOTE_RH = "https://rh-neurones-api-fc.azurewebsites.net/api/data";
const ENTETE = "x-mp-relance-secret";
const DELAI_MS = 20000;
const EXT = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

/* Appel réel de RH. La clé ne quitte jamais cette fonction ; une erreur réseau ne porte ni l'adresse complète ni l'en-tête. */
async function appelRHParDefaut(action, query) {
  const cle = process.env.MP_RELANCE_HEBDO_SECRET;
  if (!cle) return { status: 503, body: { code: "CLE_ECHANGE_ABSENTE_MP" } };
  const u = new URL(process.env.RH_API_DATA_URL || HOTE_RH);
  u.searchParams.set("action", action);
  Object.keys(query || {}).forEach((k) => u.searchParams.set(k, query[k]));
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), DELAI_MS);
  try {
    const r = await fetch(u, { method: "GET", headers: { [ENTETE]: cle, Accept: "application/json" }, signal: ctl.signal });
    let body = null; try { body = await r.json(); } catch (e) { body = null; }
    return { status: r.status, body };
  } catch (e) {
    throw new Error(e && e.name === "AbortError" ? "RH ne répond pas en " + DELAI_MS / 1000 + " s" : "RH injoignable");
  } finally { clearTimeout(t); }
}

/* Un refus de RH, dit en mots : « liaison refusée » (clé) ou « RH illisible » (base, forme, réseau). Jamais une liste vide. */
function refusRH(r) {
  const code = r && r.body && r.body.code ? String(r.body.code).slice(0, 60) : null;
  if (r && (r.status === 401 || code === "CLE_ECHANGE_REFUSEE")) return { refusee: "RH a refusé l'échange : clé d'échange refusée" };
  if (code === "CLE_ECHANGE_ABSENTE") return { refusee: "RH a refusé l'échange : clé d'échange absente côté RH" };
  if (code === "CLE_ECHANGE_ABSENTE_MP") return { refusee: "clé d'échange absente côté MP" };
  if (code === "PERSONNEL_ILLISIBLE") return { illisible: "personnel illisible (raison rendue par RH)" };
  return { illisible: "réponse inattendue de RH (" + (r ? r.status : "aucune") + (code ? ", " + code : "") + ")" };
}

async function lire(deps, etude) {
  let r;
  try { r = await deps.appelRH("mp-certifications", {}); } catch (e) { return { illisible: String((e && e.message) || "RH injoignable").slice(0, 120) }; }
  if (!r || r.status !== 200) return refusRH(r);
  const L = MPEtude.lectureCertifsRH(r.body, { dateDepot: await deps.dateDepot(etude), aujourdhui: deps.maintenant().slice(0, 10), jours: await deps.jours() });
  return L.illisible ? { illisible: L.illisible } : { lecture: L };
}
const jointesDe = (e) => ((e.certifications_rh || {}).jointes || []).map((j) => ({ personne: j.personne_cle, certification: j.certification_cle, personne_nom: j.personne_nom,
  intitule: j.intitule, expiree: !!j.expiree, mention: j.mention || null, jointe_par: j.jointe_par, jointe_le: j.jointe_le, nom: MPEtude.nomPieceCertifRH(j) }));

async function traiter(req, deps) {
  const q = (req && req.query) || {}, b = (req && req.body) || {}, post = String((req && req.method) || "GET").toUpperCase() === "POST";
  const etudeId = post ? b.etudeId : q.etudeId, veilleId = post ? b.veilleId : q.veilleId;
  if (!etudeId || !veilleId) return { status: 400, body: { error: "Étude non désignée" } };
  const e = await deps.lireEtude(etudeId, veilleId);
  if (!e) return { status: 404, body: { error: "Étude introuvable" } };

  if (!post && q.quoi === "scan") {
    if (!/^[0-9a-f]{16}$/.test(String(q.personne || "")) || !/^[0-9a-f]{16}$/.test(String(q.certification || ""))) return { status: 400, body: { error: "Attestation non désignée" } };
    let r; try { r = await deps.appelRH("mp-certification-scan", { personne: q.personne, certification: q.certification }); } catch (x) { return { status: 502, body: { error: "Attestation illisible chez RH : " + x.message } }; }
    if (!r || r.status !== 200 || !r.body || !r.body.contenu) { const m = refusRH(r); return { status: r && r.status === 404 ? 404 : 502, body: { error: r && r.status === 404 ? "Attestation absente chez RH" : (m.refusee || m.illisible) } }; }
    const mime = EXT[r.body.media_type] ? r.body.media_type : "application/octet-stream";
    return { status: 200, binaire: { octets: Buffer.from(String(r.body.contenu), "base64"), mime, nom: "attestation." + (EXT[mime] || "bin") } };
  }

  if (!post) {
    const L = await lire(deps, e);
    return { status: 200, body: Object.assign({ jointes: jointesDe(e), retire: (e.certifications_rh || {}).retire || null }, L) };
  }

  const le = deps.maintenant();
  if (b.action === "retirer") {
    const avant = ((e.certifications_rh || {}).jointes || []).length;
    e.certifications_rh = { jointes: [], retire: { par: deps.par, le, nombre: avant } };
    await deps.ecrireEtude(e);
    return { status: 200, body: { ok: true, jointes: [] } };
  }
  if (b.action !== "joindre") return { status: 400, body: { error: "Action inconnue" } };

  // Le choix est revérifié contre une lecture FRAÎCHE de RH : ni les noms ni les états ne viennent du navigateur.
  const L = await lire(deps, e);
  if (!L.lecture) return { status: 409, body: Object.assign({ error: "Rien n'est joint : " + (L.refusee || L.illisible) }, L) };
  const v = MPEtude.validerChoixCertifsRH(b.choix, L.lecture);
  if (!v.ok) return { status: 409, body: { error: "Rien n'est joint : " + v.erreurs.join(" ; "), erreurs: v.erreurs } };
  if (!v.aJoindre.length) return { status: 400, body: { error: "Aucune attestation cochée" } };
  // Tout ou rien : chaque attestation est lue chez RH et copiée dans le stockage de l'étude AVANT que l'étude soit écrite.
  const jointes = [];
  for (const a of v.aJoindre) {
    let r; try { r = await deps.appelRH("mp-certification-scan", { personne: a.personne_cle, certification: a.certification_cle }); } catch (x) { r = null; }
    if (!r || r.status !== 200 || !r.body || !r.body.contenu || !EXT[r.body.media_type]) return { status: 502, body: { error: "Rien n'est joint : l'attestation « " + a.intitule + " » de " + a.personne_nom + " ne se lit pas chez RH" } };
    const ext = EXT[r.body.media_type], blob = e.id + "/certifications-rh/" + a.personne_cle + "-" + a.certification_cle + "." + ext;
    await deps.ecrireScan(blob, Buffer.from(String(r.body.contenu), "base64"), r.body.media_type);
    jointes.push(Object.assign({}, a, { blob, ext, jointe_par: deps.par, jointe_le: le, confirmation: a.confirmation ? { texte: a.confirmation, par: deps.par, le } : null }));
  }
  e.certifications_rh = { jointes, par: deps.par, le, rh_lu_le: L.lecture.lu_le, base: L.lecture.base, date_reference: L.lecture.date_reference };
  await deps.ecrireEtude(e);
  return { status: 200, body: { ok: true, jointes: jointesDe(e) } };
}

module.exports = { traiter, appelRHParDefaut, refusRH, HOTE_RH, ENTETE };
