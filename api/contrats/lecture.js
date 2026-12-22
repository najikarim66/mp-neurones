/**
 * contrats/lecture.js — « DÉPOSER LE CONTRAT (PDF) » : lecture page par page, rubriques et bordereau proposés, confirmation (boîte MP message 018, 22/12/2026).
 *
 * Demande du directeur : ne plus rien ressaisir dans l'ERP. Le PDF du contrat rattaché est déposé depuis la fiche du marché (« + Contrat
 * rattaché ») ou depuis la fiche d'un contrat ; chaque page est lue par le moyen de lecture déjà en service ; la proposition est montrée en
 * regard de la page ; RIEN n'est écrit sur un contrat avant « Confirmer ». À la confirmation : le contrat est créé (ou complété), le PDF
 * est classé dans ses pièces, chaque valeur garde son origine et qui l'a confirmée. Le compte bancaire n'est jamais repris en donnée.
 *
 *   GET  /api/contrat-lecture                              → lecture disponible, limites
 *   GET  /api/contrat-lecture?lecture_id=                  → la revue (rubriques, bordereau, contrôles, bilan)
 *   GET  /api/contrat-lecture?lecture_id=&quoi=page&page=n → la page n du PDF déposé (affichée par le navigateur)
 *   GET  /api/contrat-lecture?contratId=&pieceId=&quoi=piece → le PDF classé dans les pièces d'un contrat
 *   POST { action: "deposer", marcheId, contratId?, nom_original, content_type, data_base64 }
 *   POST { action: "page", lecture_id, page }               → lecture d'UNE page (appel court : fonction limitée à 45 s)
 *   POST { action: "corriger", lecture_id, saisie }         → valeurs corrigées, lecture choisie quand le document se contredit
 *   POST { action: "confirmer", lecture_id }
 *
 * traiter(req, deps) est pur de toute infrastructure — deps = { par, maintenant(), nouvelId(prefixe), params(), lectures: { lire, creer, ecrire },
 * marches: { lire(id) }, contrats: { lire(id), creer(c), ecrire(c) }, blobs: { ecrire(nom, octets, mime), lire(nom) },
 * pdf: { nombrePages, extrairePages }, lire(octets, mime) → { configure, brut }, lectureDisponible() } — remplaçables par la gate.
 */
"use strict";
const M = require("../contrat-lecture.js");
const MPOS = require("../ordre-service.js");

const err = (status, error, plus) => ({ status, body: Object.assign({ error }, plus || {}) });

async function revue(lec, deps) {
  const prop = M.assembler(Object.keys(lec.lectures || {}).map((k) => lec.lectures[k]));
  const rv = M.revue(prop, lec.saisie, await deps.params(), { marche_ref: lec.marche_ref });
  return { status: 200, body: Object.assign(rv, { lecture: { id: lec.id, fichier: lec.fichier.nom, pages: lec.fichier.pages, lues: Object.keys(lec.lectures || {}).length, cree_le: lec.cree_le, marche_ref: lec.marche_ref, contrat_existant: !!lec.contrat_id, confirmee: lec.confirmee || null },
    pages_non_lues: prop.pages_non_lues, pages_vierges: prop.pages_vierges, pages_sans_rubrique: prop.pages_sans_rubrique, rubriques_def: M.RUBRIQUES, lecture_disponible: !!deps.lectureDisponible() }) };
}

async function traiter(req, deps) {
  const q = (req && req.query) || {}, b = (req && req.body) || {}, post = String((req && req.method) || "GET").toUpperCase() === "POST";
  if (!post && q.quoi === "piece") {
    const c = await deps.contrats.lire(String(q.contratId || "")), p = c ? (c.contrat_pieces || []).find((x) => x.id === q.pieceId) : null;
    if (!p) return err(404, "Pièce introuvable sur ce contrat");
    return { status: 200, binaire: { octets: await deps.blobs.lire(p.blob), mime: "application/pdf", nom: "contrat.pdf" } };
  }
  if (!post && !q.lecture_id) return { status: 200, body: { lecture_disponible: !!deps.lectureDisponible(), limites: { max_pages: M.MAX_PAGES, max_mo: M.MAX_MO } } };

  if (post && b.action === "deposer") {
    const marche = await deps.marches.lire(String(b.marcheId || ""));
    if (!marche) return err(404, "Marché d'origine introuvable");
    let contrat = null;
    if (b.contratId) { contrat = await deps.contrats.lire(String(b.contratId)); if (!contrat || String(contrat.marche_id) !== String(marche.id)) return err(404, "Contrat introuvable sous ce marché"); }
    if (b.content_type !== "application/pdf") return err(400, "Le contrat se dépose en PDF (un PDF scanné convient)");
    const octets = Buffer.from(String(b.data_base64 || ""), "base64");
    if (!octets.length) return err(400, "Fichier vide");
    if (octets.length > M.MAX_MO * 1024 * 1024) return err(400, "Fichier trop lourd : la limite est de " + M.MAX_MO + " Mo");
    let pages; try { pages = await deps.pdf.nombrePages(octets); } catch (e) { return err(400, "PDF illisible : le fichier ne s'ouvre pas"); }
    if (pages < 1) return err(400, "PDF sans page");
    if (pages > M.MAX_PAGES) return err(400, "Trop de pages : " + pages + ", la limite est de " + M.MAX_PAGES + " ; déposer le contrat et son bordereau, sans les annexes");
    // Lecture indisponible : dite AVANT tout dépôt, rien n'est écrit ; la saisie à la main de la fiche contrat reste intacte.
    if (!deps.lectureDisponible()) return { status: 200, body: { lecture_indisponible: true, raison: "Le service de lecture n'est pas disponible : rien n'est déposé. La fiche du contrat se saisit à la main." } };
    const id = deps.nouvelId("leccontrat_"), blob = "contrats-lectures/" + id + "/contrat.pdf";
    await deps.blobs.ecrire(blob, octets, "application/pdf");
    const lec = { id, type_doc: "lecture_contrat", marche_id: String(marche.id), marche_ref: marche.ref || null, contrat_id: contrat ? contrat.id : null, cree_le: deps.maintenant(), cree_par: deps.par,
      fichier: { nom: String(b.nom_original || "contrat.pdf").slice(0, 200), taille: octets.length, pages, blob }, lectures: {}, saisie: {} };
    await deps.lectures.creer(lec);
    return { status: 200, body: { lecture_id: id, pages } };
  }

  const lec = await deps.lectures.lire(String((post ? b.lecture_id : q.lecture_id) || ""));
  if (!lec || lec.type_doc !== "lecture_contrat") return err(404, "Lecture introuvable");

  if (!post) {
    if (q.quoi !== "page") return revue(lec, deps);
    const n = parseInt(q.page, 10);
    if (!(n >= 1 && n <= lec.fichier.pages)) return err(404, "Page hors du document");
    return { status: 200, binaire: { octets: await deps.pdf.extrairePages(await deps.blobs.lire(lec.fichier.blob), [n]), mime: "application/pdf", nom: "contrat-page-" + n + ".pdf" } };
  }
  if (lec.confirmee) return err(409, "Cette lecture est déjà confirmée : la fiche du contrat se modifie dans la fiche du marché");

  if (b.action === "page") {
    const n = parseInt(b.page, 10);
    if (!(n >= 1 && n <= lec.fichier.pages)) return err(400, "Page hors du document (1 à " + lec.fichier.pages + ")");
    if (!lec.lectures[n] || (b.relire === true && lec.lectures[n].echec)) {
      const octets = await deps.pdf.extrairePages(await deps.blobs.lire(lec.fichier.blob), [n]);
      let page;
      try {
        const r = await deps.lire(octets, "application/pdf");
        if (!r || r.configure === false) return { status: 200, body: { lecture_indisponible: true, page: n } };
        const x = M.lireReponsePage(r.brut);
        page = x.illisible ? { n, echec: x.illisible } : Object.assign({ n }, x);
      } catch (e) { page = { n, echec: "page non lue : le service de lecture n'a pas répondu, ou la page est illisible" }; }
      lec.lectures[n] = page;
      await deps.lectures.ecrire(lec);
    }
    return { status: 200, body: { page: n, lues: Object.keys(lec.lectures).length, pages: lec.fichier.pages, echec: lec.lectures[n].echec || null } };
  }

  if (b.action === "corriger") {
    const s = b.saisie && typeof b.saisie === "object" ? b.saisie : {}, S = lec.saisie = lec.saisie || {};
    S.rubriques = S.rubriques || {}; S.choix = S.choix || {}; S.lignes = S.lignes || {};
    for (const k of Object.keys(s.rubriques || {})) { const r = M.rubrique(k); if (!r) return err(400, "Rubrique inconnue : " + k.slice(0, 40)); S.rubriques[k] = s.rubriques[k] == null ? null : String(s.rubriques[k]).slice(0, 2000); delete S.choix[k]; }
    for (const k of Object.keys(s.choix || {})) { if (!M.rubrique(k)) return err(400, "Rubrique inconnue : " + k.slice(0, 40)); S.choix[k] = parseInt(s.choix[k], 10); delete S.rubriques[k]; }
    for (const i of Object.keys(s.lignes || {})) { S.lignes[i] = Object.assign({}, S.lignes[i] || {}); for (const k of Object.keys(s.lignes[i] || {})) if (M.CHAMPS_LIGNE.indexOf(k) >= 0) S.lignes[i][k] = s.lignes[i][k]; }
    if (Array.isArray(s.lignes_retirees)) S.lignes_retirees = s.lignes_retirees.map((x) => parseInt(x, 10)).filter((x) => x >= 0);
    lec.corrige = { par: deps.par, le: deps.maintenant() };
    await deps.lectures.ecrire(lec);
    return revue(lec, deps);
  }

  if (b.action === "confirmer") {
    const lues = Object.keys(lec.lectures || {}).length;
    if (lues < lec.fichier.pages) return err(409, "Lecture inachevée : " + (lec.fichier.pages - lues) + " page(s) restent à lire");
    const rv = (await revue(lec, deps)).body, le = deps.maintenant();
    const champs = M.champsContrat(rv, { par: deps.par, le });
    if (!champs) return err(409, "Rien n'est écrit : " + rv.reste.join(" ; "), { reste: rv.reste });
    const marche = await deps.marches.lire(lec.marche_id);
    if (!marche) return err(404, "Marché d'origine introuvable");
    const piece = { id: "ctr_" + lec.id.slice(-12), blob: lec.fichier.blob, nom_original: lec.fichier.nom, taille: lec.fichier.taille, pages: lec.fichier.pages, depose_par: lec.cree_par, depose_le: lec.cree_le, confirme_par: deps.par, confirme_le: le, lecture_id: lec.id };
    let contrat, cree = false;
    if (lec.contrat_id) {
      const existant = await deps.contrats.lire(lec.contrat_id);
      if (!existant) return err(404, "Contrat introuvable");
      contrat = M.fusionner(existant, champs);
    } else {
      // Création : mêmes règles que la saisie à la main (référence et objet requis, marché d'origine recopié) ; rien n'est posé par défaut.
      const v = MPOS.validerContrat({ marche_id: marche.id, ref: champs.ref, objet: champs.objet, type: "maintenance", periodicite: null, duree_mois: champs.duree_mois, reconduction_tacite: champs.reconduction_tacite,
        preavis_denonciation_jours: champs.preavis_denonciation_jours, delai_caution_definitive_jours: champs.delai_caution_definitive_jours, montant: null, tva_pct: champs.facturation.tva_pct });
      if (v.erreur) return err(409, "Rien n'est écrit : " + v.erreur);
      contrat = M.fusionner(MPOS.nouveauContrat(marche, v.valeurs, deps.nouvelId("contrat_"), deps.par, le), champs);
      contrat.type_source = "lecture"; cree = true;
    }
    contrat.contrat_pieces = (contrat.contrat_pieces || []).filter((p) => p.id !== piece.id).concat([piece]);
    contrat.maj_le = le; contrat.maj_par = deps.par;
    if (cree) await deps.contrats.creer(contrat); else await deps.contrats.ecrire(contrat);
    lec.confirmee = { par: deps.par, le, contrat_id: contrat.id, cree };
    await deps.lectures.ecrire(lec);
    return { status: 200, body: { ok: true, contrat_id: contrat.id, cree, ref: contrat.ref, lignes: contrat.bordereau.lignes.length, ecarts: contrat.bordereau.ecarts.length } };
  }
  return err(400, "Action inconnue");
}

module.exports = { traiter };
