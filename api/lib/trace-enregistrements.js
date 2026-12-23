/* Trace de chaque enregistrement (par délégation du directeur, boîte MP message 030, 23/12/2026).
 *
 * Le 23/12 au matin, le directeur a cru que ses enregistrements ne passaient pas ; MP ne gardait aucune trace d'un enregistrement refusé ou
 * échoué, ni l'heure d'un enregistrement de fiche : la question « mes clics sont-ils passés ? » n'avait pas de réponse sûre.
 *
 * Une ligne par requête qui ÉCRIT (tout sauf GET, HEAD, OPTIONS), posée à la sortie du point d'entrée unique de l'API :
 *   qui, quand, quelle route, quel geste, quelle fiche (identifiant technique, jamais affiché), réussi / refusé / en erreur, le motif d'un refus.
 * JAMAIS une valeur saisie, un montant, un nom de personne autre que l'auteur : du corps de la requête on ne lit que `action` et des identifiants.
 * Conservation : paramètre `trace_conservation_jours` (défaut 90), portée par la durée de vie de chaque ligne (ttl).
 * Une panne de la trace n'empêche JAMAIS un enregistrement : écriture bornée dans le temps, toute erreur avalée.
 * Ne voit pas ce qui n'atteint pas le serveur (réseau coupé, session expirée arrêtée à l'entrée) : cela, seul l'écran le dit. */
"use strict";

const CONTENEUR = "mp_traces", JOURS_DEFAUT = 90, JOURS_MAX = 3650, DELAI_MS = 2000;
const LECTURES = { lister: 1, mesurer: 1, apercu: 1 };          // des POST qui ne font que lire : pas de trace
const GESTES = { POST: "enregistrer", PUT: "enregistrer", PATCH: "enregistrer", DELETE: "supprimer" };
/* Les identifiants qu'une requête peut porter, du plus précis au plus général. Jamais une valeur. */
const CLES_FICHE = ["cautionId", "contratId", "lecture_id", "lot_id", "archiveId", "pieceId", "aoId", "veilleId", "etudeId", "marcheId", "id"];

function jours(n) { const x = Number(n); return Number.isInteger(x) && x >= 1 && x <= JOURS_MAX ? x : JOURS_DEFAUT; }
function texteCourt(v, max) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }
/* Le motif d'un refus : la phrase du serveur, raccourcie, sans nombre long (un montant ou un numéro n'a rien à faire dans la trace). */
function motifDe(corps) {
  if (!corps || typeof corps !== "object") return null;
  const brut = corps.error || corps.erreur || corps.raison || corps.message || (corps.lecture_indisponible ? "lecture automatique indisponible" : "") || (corps.refus ? "refus : " + corps.refus : "");
  const t = texteCourt(brut, 240).replace(/\d[\d\s.,]{5,}\d/g, "…");
  return t || null;
}
function resultatDe(res) {
  if (!res || typeof res.status !== "number") return res && res.body !== undefined && res.status === undefined ? "reussi" : "erreur";
  if (res.status >= 500) return "erreur";
  if (res.status >= 400) return "refuse";
  const b = res.body;
  if (b && typeof b === "object" && !Buffer.isBuffer(b) && (b.ok === false || b.lecture_indisponible === true)) return "refuse";
  return "reussi";
}
function ficheDe(req, corps) {
  const p = (req && req.params) || {}, q = (req && req.query) || {}, b = corps && typeof corps === "object" && !Array.isArray(corps) ? corps : {};
  let id = null, cle = null;
  for (let i = 0; i < CLES_FICHE.length && id == null; i++) { const k = CLES_FICHE[i]; const v = b[k] != null ? b[k] : (q[k] != null ? q[k] : (p[k] != null ? p[k] : null)); if (v != null && (typeof v === "string" || typeof v === "number")) { id = texteCourt(v, 120); cle = k; } }
  return { genre: p.container ? texteCourt(p.container, 60) : null, id: id, par: cle };
}
/* La ligne de trace d'une requête, ou null quand il n'y a rien à tracer (lecture). PUR : exécuté par la gate. */
function ligne(o) {
  const req = o.req || {}, methode = String(req.method || "GET").toUpperCase();
  if (methode === "GET" || methode === "HEAD" || methode === "OPTIONS") return null;
  if (o.fn === "tracesEnregistrements") return null;
  let corps = req.body; if (typeof corps === "string") { try { corps = JSON.parse(corps); } catch (e) { corps = null; } }
  const action = corps && typeof corps === "object" && typeof corps.action === "string" ? texteCourt(corps.action, 40) : null;
  if (action && LECTURES[action]) return null;
  const le = o.maintenant || new Date().toISOString(), resultat = o.exception ? "erreur" : resultatDe(o.res);
  const n = jours(o.jours);
  return {
    id: "tr_" + le.replace(/[^0-9]/g, "").slice(0, 17) + "_" + String(o.alea != null ? o.alea : Math.floor(Math.random() * 1e6)),
    type_doc: "trace_enregistrement", jour: le.slice(0, 10), le: le,
    par: o.auteur ? texteCourt(o.auteur, 120) : "automate (sans personne connectée)",
    route: texteCourt(o.fn, 60), methode: methode, geste: action || GESTES[methode] || "enregistrer",
    fiche: ficheDe(req, corps),
    resultat: resultat, code: o.res && typeof o.res.status === "number" ? o.res.status : (o.exception ? 500 : 200),
    motif: resultat === "reussi" ? null : (o.exception ? texteCourt(o.exception.message || "erreur du serveur", 240) : motifDe(o.res && o.res.body)),
    ttl: n * 86400
  };
}
/* Écrit sans jamais faire échouer l'appelant : borné à DELAI_MS, toute erreur avalée (dite au journal technique par son seul message). */
async function ecrire(doc, deps) {
  if (!doc) return { trace: false, raison: "lecture" };
  let fin = null;
  try {
    const attente = new Promise((ok) => { fin = setTimeout(() => ok({ trace: false, raison: "délai dépassé" }), (deps && deps.delaiMs) || DELAI_MS); });
    const envoi = Promise.resolve().then(() => deps.ecrire(doc)).then(() => ({ trace: true }), (e) => ({ trace: false, raison: String((e && e.message) || e).slice(0, 120) }));
    const r = await Promise.race([envoi, attente]);
    if (!r.trace && deps && deps.avertir) { try { deps.avertir("trace d'enregistrement non écrite : " + r.raison); } catch (e) { /* rien */ } }
    return r;
  } catch (e) { return { trace: false, raison: "erreur" }; } finally { if (fin) clearTimeout(fin); }
}
/* Relecture pour le directeur : des nombres, puis les lignes (auteur, heure, route, geste, résultat, motif) — jamais l'identifiant de la fiche. */
function synthese(lignes, o) {
  o = o || {};
  const L = (lignes || []).filter((x) => x && x.type_doc === "trace_enregistrement").sort((a, b) => (a.le < b.le ? 1 : -1));
  const par = (cle) => { const m = {}; L.forEach((x) => { const k = x[cle] || "non renseigné"; m[k] = (m[k] || 0) + 1; }); return m; };
  const max = o.max || 200;
  return { total: L.length, par_resultat: Object.assign({ reussi: 0, refuse: 0, erreur: 0 }, par("resultat")), par_geste: par("geste"), par_route: par("route"),
    premiere: L.length ? L[L.length - 1].le : null, derniere: L.length ? L[0].le : null, montrees: Math.min(L.length, max), non_montrees: Math.max(0, L.length - max),
    lignes: L.slice(0, max).map((x) => ({ le: x.le, par: x.par, route: x.route, geste: x.geste, resultat: x.resultat, code: x.code, motif: x.motif, fiche_genre: x.fiche ? x.fiche.genre : null, fiche_designee: !!(x.fiche && x.fiche.id), meme_fiche: o.fiche ? !!(x.fiche && x.fiche.id === o.fiche) : undefined })) };
}
module.exports = { ligne, ecrire, synthese, jours, motifDe, resultatDe, ficheDe, CONTENEUR, JOURS_DEFAUT, DELAI_MS };
