/**
 * contrats/lecture.js — « DÉPOSER LE CONTRAT (PDF) » : lecture page par page, rubriques et bordereau proposés, confirmation (boîte MP messages 018-019, 22/12/2026).
 *
 * Demande du directeur : ne plus rien ressaisir dans l'ERP. Le PDF du contrat rattaché est déposé depuis la fiche du marché (« + Contrat
 * rattaché ») ou depuis la fiche d'un contrat ; chaque page est lue par le moyen de lecture déjà en service ; la proposition est montrée en
 * regard de la page ; RIEN n'est écrit sur un contrat avant « Confirmer ». À la confirmation : le contrat est créé (ou complété), le PDF
 * est classé dans ses pièces, chaque valeur garde son origine et qui l'a confirmée. Le compte bancaire n'est jamais repris en donnée.
 *
 * Tout appel est COURT (la fonction est limitée à 45 s) :
 *  - le fichier (un scan pèse vite plus de 10 Mo) est envoyé PAR PARTIES : deposer_ouvrir → deposer_partie × n → deposer_fermer ;
 *    « deposer » (un seul appel) reste pour un petit fichier ;
 *  - une page est lue par appel ; une page de bordereau trop dense est relue PAR TRANCHES de lignes, un appel par tranche.
 *
 *   GET  /api/contrat-lecture                              → lecture disponible, limites
 *   GET  /api/contrat-lecture?quoi=lectures                → les lectures déposées, en NOMBRES seulement (lecture seule, aucun nom, aucun montant)
 *   GET  /api/contrat-lecture?lecture_id=                  → la revue (rubriques, bordereau, contrôles, bilan)
 *   GET  /api/contrat-lecture?lecture_id=&quoi=page&page=n → la page n du PDF déposé (affichée par le navigateur)
 *   GET  /api/contrat-lecture?contratId=&pieceId=&quoi=piece → le PDF classé dans les pièces d'un contrat
 *   POST { action: "deposer", marcheId, contratId?, nom_original, content_type, data_base64 }
 *   POST { action: "deposer_ouvrir", marcheId, contratId?, nom_original, content_type, taille } → lecture_id
 *   POST { action: "deposer_partie", lecture_id, n, data_base64 }   |   { action: "deposer_fermer", lecture_id, parties }
 *   POST { action: "page", lecture_id, page, relire? }      → lecture d'UNE page, ou de sa tranche suivante (réponse : tranche_suivante)
 *   POST { action: "corriger", lecture_id, saisie }         → valeurs corrigées, lecture choisie quand le document se contredit
 *   POST { action: "confirmer", lecture_id }
 *   POST { action: "abandonner", marcheId, motif }        → ferme SANS RIEN POSER les lectures non confirmées de cette fiche (tracé ; PDF et lecture gardés)
 *
 * traiter(req, deps) est pur de toute infrastructure — deps = { par, maintenant(), horloge() ms, nouvelId(prefixe), params(), lectures: { lire, creer,
 * ecrire, lister }, marches: { lire(id) }, contrats: { lire(id), creer(c), ecrire(c) }, blobs: { ecrire(nom, octets, mime), lire(nom),
 * ecrirePartie(nom, n, octets), assembler(nom, parties, mime) }, pdf: { nombrePages, extrairePages }, lire(octets, mime, tranche) → { configure,
 * brut, coupe }, lectureDisponible() } — remplaçables par la gate.
 */
"use strict";
const M = require("../contrat-lecture.js");
const MPOS = require("../ordre-service.js");

const PARTIE_MAX_OCTETS = 4 * 1024 * 1024, PARTIES_MAX = 40, TRANCHES_MAX = 15;
const err = (status, error, plus) => ({ status, body: Object.assign({ error }, plus || {}) });
const horloge = (deps) => (typeof deps.horloge === "function" ? deps.horloge() : Date.now());

/* Sur quoi cette lecture se confirmera, et avec quelles règles (message 024, point 7). Une lecture faite pour un « contrat rattaché » qui n'en vise
 * aucun peut être REPRISE sur la fiche de marché. Jamais corrigée : elle passe aux règles courantes. Déjà corrigée : elle garde les siennes. */
function effectif(lec, cibleDemandee) {
  const s = lec.saisie || {}, touchee = !!(Object.keys(s.rubriques || {}).length || Object.keys(s.choix || {}).length || Object.keys(s.lignes || {}).length || (s.lignes_retirees || []).length);
  const versMarche = cibleDemandee === "marche" && !lec.contrat_id && (lec.cible || "contrat") !== "marche";
  return { cible: versMarche ? "marche" : (lec.cible || "contrat"), regles: versMarche && !touchee ? M.REGLES : (lec.regles || 1), change: versMarche };
}
function appliquerEffectif(lec, cibleDemandee) { const e = effectif(lec, cibleDemandee); if (e.change) { lec.cible = e.cible; lec.regles = e.regles; lec.reprise_sur_marche = true; } return lec; }
async function revue(lec, deps, cibleDemandee) {
  const e = effectif(lec, cibleDemandee);
  const prop = M.assembler(Object.keys(lec.lectures || {}).map((k) => lec.lectures[k]), { regles: e.regles });
  const rv = M.revue(prop, lec.saisie, await deps.params(), { marche_ref: lec.marche_ref, cible: e.cible });
  return { status: 200, body: Object.assign(rv, { lecture: { cible: e.cible, regles: e.regles, marche_id: lec.marche_id, id: lec.id, fichier: lec.fichier.nom, pages: lec.fichier.pages, lues: Object.keys(lec.lectures || {}).length, cree_le: lec.cree_le, marche_ref: lec.marche_ref, contrat_existant: !!lec.contrat_id, confirmee: lec.confirmee || null },
    pages_non_lues: prop.pages_non_lues, pages_vierges: prop.pages_vierges, pages_sans_rubrique: prop.pages_sans_rubrique, rubriques_def: M.RUBRIQUES, lecture_disponible: !!deps.lectureDisponible() }) };
}
/* Contrôles communs au dépôt en un appel et au dépôt par parties. Rend { marche, contrat } ou { refus }. */
async function cibleDuDepot(b, deps) {
  const marche = await deps.marches.lire(String(b.marcheId || ""));
  if (!marche) return { refus: err(404, "Marché d'origine introuvable") };
  let contrat = null;
  if (b.contratId) { contrat = await deps.contrats.lire(String(b.contratId)); if (!contrat || String(contrat.marche_id) !== String(marche.id)) return { refus: err(404, "Contrat introuvable sous ce marché") }; }
  if (b.content_type !== "application/pdf") return { refus: err(400, "Le contrat se dépose en PDF (un PDF scanné convient)") };
  /* cible « marche » (message 023) : le contrat EST la fiche de marché ; la lecture se confirmera sur elle, par les mêmes fonctions. */
  if (b.cible === "marche" && contrat) return { refus: err(400, "Cible ambiguë : une fiche de marché ou un contrat rattaché, pas les deux") };
  return { marche, contrat, cible: b.cible === "marche" ? "marche" : "contrat" };
}
/* Le fichier complet est-il un PDF lisible, dans les limites ? Rend { pages } ou { refus }. */
async function controlerPdf(octets, deps) {
  if (!octets || !octets.length) return { refus: err(400, "Fichier vide") };
  if (octets.length > M.MAX_MO * 1024 * 1024) return { refus: err(400, "Fichier trop lourd : la limite est de " + M.MAX_MO + " Mo") };
  let pages; try { pages = await deps.pdf.nombrePages(octets); } catch (e) { return { refus: err(400, "PDF illisible : le fichier ne s'ouvre pas") }; }
  if (pages < 1) return { refus: err(400, "PDF sans page") };
  if (pages > M.MAX_PAGES) return { refus: err(400, "Trop de pages : " + pages + ", la limite est de " + M.MAX_PAGES + " ; déposer le contrat et son bordereau, sans les annexes") };
  return { pages };
}
const INDISPONIBLE = { status: 200, body: { lecture_indisponible: true, raison: "Le service de lecture n'est pas disponible : rien n'est déposé. La fiche du contrat se saisit à la main." } };
function nouvelleLecture(deps, c, b, id, blob, taille, pages) {
  return { id, type_doc: "lecture_contrat", marche_id: String(c.marche.id), marche_ref: c.marche.ref || null, contrat_id: c.contrat ? c.contrat.id : null, cible: c.cible || "contrat", cree_le: deps.maintenant(), cree_par: deps.par,
    regles: M.REGLES, fichier: { nom: String(b.nom_original || "contrat.pdf").slice(0, 200), taille, pages, blob }, lectures: {}, en_cours: {}, durees: {}, saisie: {} };
}

async function traiter(req, deps) {
  const q = (req && req.query) || {}, b = (req && req.body) || {}, post = String((req && req.method) || "GET").toUpperCase() === "POST";
  if (!post && q.quoi === "piece") {
    const c = q.marcheId ? await deps.marches.lire(String(q.marcheId)) : await deps.contrats.lire(String(q.contratId || "")), p = c ? (c.contrat_pieces || []).find((x) => x.id === q.pieceId) : null;
    if (!p) return err(404, "Pièce introuvable sur cette fiche");
    return { status: 200, binaire: { octets: await deps.blobs.lire(p.blob), mime: "application/pdf", nom: "contrat.pdf" } };
  }
  if (!post && q.quoi === "lectures") {
    // Relecture des dépôts (boîte MP message 019) : des nombres, des oui/non et des dates techniques — ni nom, ni référence, ni nom de fichier, ni montant.
    const P = await deps.params(), L = (await deps.lectures.lister()).filter((l) => l && l.type_doc === "lecture_contrat").sort((x, y) => (x.cree_le < y.cree_le ? 1 : -1));
    const tousContrats = deps.contrats.lister ? await deps.contrats.lister() : [];
    const instant = (id) => { const m = String(id || "").match(/(\d{13})/); return m ? new Date(+m[1]).toISOString() : null; };
    const chiffres = (s) => String(s || "").replace(/\D+/g, " ").trim();
    const fiches = {}; for (const l of L.slice(0, 20)) if (!fiches[l.marche_id]) fiches[l.marche_id] = await deps.marches.lire(l.marche_id);
    return { status: 200, body: { nombre: L.length, lectures: L.slice(0, 20).map((l) => {
      const dur = Object.keys(l.durees || {}).map((k) => l.durees[k]), pagesLues = Object.keys(l.lectures || {}).map((k) => l.lectures[k]);
      const o = { cree_le: l.cree_le, regles: l.regles || 1, cible: l.cible || "contrat", depot: l.depot ? l.depot.mode : "un_appel", depot_parties: l.depot ? l.depot.parties : 1, depot_acheve: l.fichier.pages != null, taille_mo: Math.round((l.fichier.taille || 0) / 1024 / 1024 * 10) / 10,
        pages: l.fichier.pages, pages_lues: pagesLues.filter((p) => !p.echec).length, pages_non_lues: pagesLues.filter((p) => p.echec).length, pages_en_cours: Object.keys(l.en_cours || {}).length,
        pages_par_tranches: pagesLues.filter((p) => p.tranches).length, tranches_max: pagesLues.reduce((n, p) => Math.max(n, p.tranches || 0), 0), relectures: l.relectures || 0,
        duree_max_ms: dur.length ? Math.max.apply(null, dur.map((d) => d.max_ms)) : null, duree_moyenne_ms: dur.length ? Math.round(dur.reduce((n, d) => n + d.total_ms / d.appels, 0) / dur.length) : null, appels: dur.reduce((n, d) => n + d.appels, 0),
        corrigee: !!l.corrige, fermee_sans_rien_poser: !!l.abandonnee, confirmee: !!l.confirmee, contrat_cree: l.confirmee ? !!l.confirmee.cree : null };
      // Sous quelle fiche de marché ce contrat est-il déposé ? (oui/non et dates techniques : aucune référence, aucun nom)
      const fm = fiches[l.marche_id] || null, cr = fm ? instant(fm.id) : null;
      o.fiche_de_depot = fm ? { type: fm.type || null, statut: fm.statut || null, creee_le: cr ? cr.slice(0, 16) + "Z" : null, creee_le_jour_du_depot: !!cr && cr.slice(0, 10) === String(l.cree_le).slice(0, 10), contrats_deja_rattaches: tousContrats.filter((c) => String(c.marche_id) === String(fm.id)).length, sur_contrat_existant: !!l.contrat_id } : { introuvable: true };
      if (l.fichier.pages != null) { const rv = M.revue(M.assembler(pagesLues, { regles: l.regles || 1 }), l.saisie, P, { marche_ref: l.marche_ref, cible: l.cible || "contrat" });
        // Ce qui reste à faire et où le contrat se contredit : noms des rubriques, nombre de lectures et pages — jamais les valeurs.
        const norm = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        o.reste = rv.reste.map((x) => x.replace(/ : .*$/, "")).filter((x, i, a) => a.indexOf(x) === i);
        o.a_choisir_detail = Object.keys(rv.rubriques).filter((k) => rv.rubriques[k].lectures).map((k) => { const X = rv.rubriques[k], V = X.lectures.map((y) => norm(y.valeur)); return { rubrique: k, lectures: X.lectures.length, pages: X.lectures.map((y) => y.page), deja_choisie: X.cadre !== "a_choisir",
          variantes_d_ecriture: V.every((a) => V.every((b) => a.indexOf(b) >= 0 || b.indexOf(a) >= 0)), memes_chiffres: V.every((a) => chiffres(a) === chiffres(V[0])) }; });
        // Ce que donneraient les règles 2 sur cette même lecture (nombres seulement) : sert à vérifier une correction sur le cas réel.
        const r3 = M.assembler(pagesLues, { regles: M.REGLES }).rubriques;
        o.avec_regles_courantes = { a_choisir: Object.keys(r3).filter((k) => r3[k].contradiction && r3[k].proposee == null).length, proposees_d_office: Object.keys(r3).filter((k) => r3[k].proposee != null).map((k) => ({ rubrique: k, d_apres: r3[k].proposee_motif, autres_lectures: r3[k].lectures.length - 1 })) };
        const r2 = M.assembler(pagesLues, { regles: 2 }).rubriques;
        o.avec_regles_2 = { a_choisir: Object.keys(r2).filter((k) => r2[k].contradiction).length, detail: Object.keys(r2).filter((k) => r2[k].contradiction).map((k) => ({ rubrique: k, lectures: r2[k].lectures.length, pages: r2[k].lectures.map((y) => y.page) })) };
        o.non_trouvees_detail = Object.keys(rv.rubriques).filter((k) => rv.rubriques[k].cadre === "non_trouvee");
        o.lignes_a_verifier_motifs = rv.bordereau.lignes.filter((x) => x.a_verifier).map((x) => x.motifs);
        o.marche_cite = { lu: rv.rubriques.marche_ref.valeur != null, alerte: !!rv.alerte_marche, memes_chiffres_que_la_fiche: rv.rubriques.marche_ref.valeur != null && chiffres(rv.rubriques.marche_ref.valeur) === chiffres(l.marche_ref), chiffres_de_la_fiche_dans_le_contrat: rv.rubriques.marche_ref.valeur != null && !!chiffres(l.marche_ref) && chiffres(rv.rubriques.marche_ref.valeur).indexOf(chiffres(l.marche_ref)) >= 0 }; Object.assign(o, { rubriques: { sures: rv.bilan.sures, douteuses: rv.bilan.douteuses, a_la_main: rv.bilan.a_la_main, non_trouvees: rv.bilan.non_trouvees, a_choisir: rv.bilan.a_choisir }, bordereau_present: rv.bordereau.present, lignes: rv.bilan.lignes, lignes_a_verifier: rv.bilan.lignes_a_verifier, ecarts: rv.bilan.ecarts, pages_vierges: rv.bilan.pages_vierges, compte_bancaire_mentionne: !!rv.compte_bancaire, autre_marche_cite: !!rv.alerte_marche, confirmable: rv.confirmable }); }
      return o;
    }) } };
  }
  if (!post && q.quoi === "ouvertes") {
    // Les lectures déjà faites sous une fiche de marché, ni confirmées ni fermées : la fiche propose de les reprendre au lieu de redéposer le PDF.
    const id = String(q.marcheId || "");
    const L = (await deps.lectures.lister()).filter((l) => l && l.type_doc === "lecture_contrat" && String(l.marche_id) === id && !l.confirmee && !l.abandonnee && !l.contrat_id && l.fichier && l.fichier.pages != null).sort((x, y) => (x.cree_le < y.cree_le ? 1 : -1));
    const faites = (await deps.lectures.lister()).filter((l) => l && l.type_doc === "lecture_contrat" && String(l.marche_id) === id && l.confirmee && l.confirmee.cible === "marche").sort((x, y) => (x.confirmee.le < y.confirmee.le ? 1 : -1));
    return { status: 200, body: { confirmees: faites.map((l) => ({ fichier: l.fichier.nom, deposee_le: l.cree_le, confirmee_le: l.confirmee.le, confirmee_par: l.confirmee.par })), ouvertes: L.map((l) => ({ lecture_id: l.id, deposee_le: l.cree_le, fichier: l.fichier.nom, pages: l.fichier.pages, lues: Object.keys(l.lectures || {}).length, corrigee: !!l.corrige, regles_a_la_reprise: effectif(l, "marche").regles })) } };
  }
  if (!post && !q.lecture_id) return { status: 200, body: { lecture_disponible: !!deps.lectureDisponible(), limites: { max_pages: M.MAX_PAGES, max_mo: M.MAX_MO, partie_octets: PARTIE_MAX_OCTETS } } };

  if (post && b.action === "deposer") {
    const c = await cibleDuDepot(b, deps); if (c.refus) return c.refus;
    const octets = Buffer.from(String(b.data_base64 || ""), "base64"), k = await controlerPdf(octets, deps); if (k.refus) return k.refus;
    // Lecture indisponible : dite AVANT tout dépôt, rien n'est écrit ; la saisie à la main de la fiche contrat reste intacte.
    if (!deps.lectureDisponible()) return INDISPONIBLE;
    const id = deps.nouvelId("leccontrat_"), blob = "contrats-lectures/" + id + "/contrat.pdf";
    await deps.blobs.ecrire(blob, octets, "application/pdf");
    await deps.lectures.creer(nouvelleLecture(deps, c, b, id, blob, octets.length, k.pages));
    return { status: 200, body: { lecture_id: id, pages: k.pages } };
  }
  if (post && b.action === "deposer_ouvrir") {
    const c = await cibleDuDepot(b, deps); if (c.refus) return c.refus;
    const taille = Number(b.taille) || 0;
    if (!taille) return err(400, "Fichier vide");
    if (taille > M.MAX_MO * 1024 * 1024) return err(400, "Fichier trop lourd : la limite est de " + M.MAX_MO + " Mo");
    if (!deps.lectureDisponible()) return INDISPONIBLE;
    const id = deps.nouvelId("leccontrat_"), lec = nouvelleLecture(deps, c, b, id, "contrats-lectures/" + id + "/contrat.pdf", taille, null);
    lec.depot = { mode: "parties", parties: 0, recues: [], taille_annoncee: taille };
    await deps.lectures.creer(lec);
    return { status: 200, body: { lecture_id: id, partie_octets: PARTIE_MAX_OCTETS } };
  }

  if (post && b.action === "abandonner") {
    const marcheId = String(b.marcheId || ""), motif = String(b.motif || "").replace(/\s+/g, " ").trim();
    if (b.lecture_id) {
      // UNE lecture, désignée (bouton « Fermer cette lecture sans rien poser » de la fiche) : tracé qui et quand ; le PDF et la lecture restent.
      const une = await deps.lectures.lire(String(b.lecture_id));
      if (!une || une.type_doc !== "lecture_contrat") return err(404, "Lecture introuvable");
      if (marcheId && String(une.marche_id) !== marcheId) return err(409, "Cette lecture n'appartient pas à cette fiche");
      if (une.confirmee) return err(409, "Cette lecture est déjà confirmée : elle ne se ferme pas");
      if (une.abandonnee) return { status: 200, body: { ok: true, fermees: 0, deja_fermees: 1 } };
      une.abandonnee = { par: deps.par, le: deps.maintenant(), motif: (motif.length >= 5 ? motif : "fermée à l'écran, sans rien poser").slice(0, 500) };
      await deps.lectures.ecrire(une);
      return { status: 200, body: { ok: true, fermees: 1, deja_fermees: 0 } };
    }
    if (!marcheId) return err(400, "Fiche de marché non désignée");
    if (motif.length < 5) return err(400, "Motif obligatoire (5 caractères au moins)");
    const toutes = (await deps.lectures.lister()).filter((l) => l && l.type_doc === "lecture_contrat" && String(l.marche_id) === marcheId);
    const ouvertes = toutes.filter((l) => !l.confirmee && !l.abandonnee), le = deps.maintenant();
    for (const l of ouvertes) { l.abandonnee = { par: deps.par, le, motif: motif.slice(0, 500) }; await deps.lectures.ecrire(l); }
    return { status: 200, body: { ok: true, fermees: ouvertes.length, deja_fermees: toutes.filter((l) => l.abandonnee).length - ouvertes.length, confirmees: toutes.filter((l) => l.confirmee).length } };
  }

  const lec = await deps.lectures.lire(String((post ? b.lecture_id : q.lecture_id) || ""));
  if (!lec || lec.type_doc !== "lecture_contrat") return err(404, "Lecture introuvable");

  if (post && (b.action === "deposer_partie" || b.action === "deposer_fermer")) {
    if (!lec.depot || lec.fichier.pages != null) return err(409, "Ce dépôt est déjà achevé");
    if (b.action === "deposer_partie") {
      const n = parseInt(b.n, 10), octets = Buffer.from(String(b.data_base64 || ""), "base64");
      if (!(n >= 1 && n <= PARTIES_MAX)) return err(400, "Partie hors limites (1 à " + PARTIES_MAX + ")");
      if (!octets.length || octets.length > PARTIE_MAX_OCTETS) return err(400, "Partie vide ou trop lourde");
      await deps.blobs.ecrirePartie(lec.fichier.blob, n, octets);
      if (lec.depot.recues.indexOf(n) < 0) lec.depot.recues.push(n);
      await deps.lectures.ecrire(lec);
      return { status: 200, body: { partie: n, recues: lec.depot.recues.length } };
    }
    const parties = parseInt(b.parties, 10);
    for (let i = 1; i <= parties; i++) if (lec.depot.recues.indexOf(i) < 0) return err(409, "Dépôt incomplet : la partie " + i + " sur " + parties + " n'est pas arrivée. Rien n'est lu.");
    if (!(parties >= 1)) return err(400, "Nombre de parties manquant");
    await deps.blobs.assembler(lec.fichier.blob, parties, "application/pdf");
    const octets = await deps.blobs.lire(lec.fichier.blob), k = await controlerPdf(octets, deps);
    if (k.refus) { lec.depot.refuse = k.refus.body.error; await deps.lectures.ecrire(lec); return k.refus; }
    lec.fichier.taille = octets.length; lec.fichier.pages = k.pages; lec.depot.parties = parties;
    await deps.lectures.ecrire(lec);
    return { status: 200, body: { lecture_id: lec.id, pages: k.pages } };
  }
  if (lec.fichier.pages == null) return err(409, "Dépôt inachevé : le fichier n'est pas arrivé en entier. Le déposer de nouveau.");

  if (!post) {
    if (q.quoi !== "page") return revue(lec, deps, q.cible);
    const n = parseInt(q.page, 10);
    if (!(n >= 1 && n <= lec.fichier.pages)) return err(404, "Page hors du document");
    return { status: 200, binaire: { octets: await deps.pdf.extrairePages(await deps.blobs.lire(lec.fichier.blob), [n]), mime: "application/pdf", nom: "contrat-page-" + n + ".pdf" } };
  }
  if (lec.confirmee) return err(409, "Cette lecture est déjà confirmée : la fiche du contrat se modifie dans la fiche du marché");
  if (lec.abandonnee) return err(409, "Cette lecture a été fermée sans rien poser (" + lec.abandonnee.motif + "). Rien n'est écrit. Pour reprendre, déposer le contrat de nouveau.");

  if (b.action === "page") {
    const n = parseInt(b.page, 10);
    if (!(n >= 1 && n <= lec.fichier.pages)) return err(400, "Page hors du document (1 à " + lec.fichier.pages + ")");
    lec.en_cours = lec.en_cours || {}; lec.durees = lec.durees || {};
    if (b.relire === true && lec.lectures[n] && lec.lectures[n].echec) { delete lec.lectures[n]; delete lec.en_cours[n]; lec.relectures = (lec.relectures || 0) + 1; }
    if (lec.lectures[n]) return { status: 200, body: { page: n, lues: Object.keys(lec.lectures).length, pages: lec.fichier.pages, echec: lec.lectures[n].echec || null, tranche_suivante: null } };
    const octets = await deps.pdf.extrairePages(await deps.blobs.lire(lec.fichier.blob), [n]);
    const cours = lec.en_cours[n], tranche = cours ? cours.parties.length + 1 : 0, t0 = horloge(deps);
    let suite = null;
    try {
      const r = await deps.lire(octets, "application/pdf", tranche);
      if (!r || r.configure === false) return { status: 200, body: { lecture_indisponible: true, page: n } };
      const x = r.coupe ? null : M.lireReponsePage(r.brut);
      if (!tranche && r.coupe) { lec.en_cours[n] = { parties: [] }; suite = 1; }                     // page dense : elle sera relue par tranches de lignes
      else if (r.coupe) { delete lec.en_cours[n]; lec.lectures[n] = { n, echec: "page trop dense : sa lecture ne tient pas dans un appel, même découpée" }; }
      else if (x.illisible) { delete lec.en_cours[n]; lec.lectures[n] = { n, echec: x.illisible }; }
      else if (!tranche) lec.lectures[n] = Object.assign({ n }, x);
      else {
        cours.parties.push(x);
        if (x.lignes_restantes && x.lignes.length && cours.parties.length < TRANCHES_MAX) suite = cours.parties.length + 1;
        else if (x.lignes_restantes && x.lignes.length) { delete lec.en_cours[n]; lec.lectures[n] = { n, echec: "page trop dense : plus de " + TRANCHES_MAX + " tranches de lignes" }; }
        else { lec.lectures[n] = Object.assign({ n }, M.fusionnerTranches(cours.parties), { tranches: cours.parties.length }); delete lec.en_cours[n]; }
      }
    } catch (e) { delete lec.en_cours[n]; lec.lectures[n] = { n, echec: "page non lue : le service de lecture n'a pas répondu à temps, ou la page est illisible" }; }
    const ms = Math.max(0, horloge(deps) - t0), d = lec.durees[n] = lec.durees[n] || { appels: 0, total_ms: 0, max_ms: 0 };
    d.appels++; d.total_ms += ms; d.max_ms = Math.max(d.max_ms, ms);
    await deps.lectures.ecrire(lec);
    return { status: 200, body: { page: n, lues: Object.keys(lec.lectures).length, pages: lec.fichier.pages, echec: lec.lectures[n] ? lec.lectures[n].echec || null : null, tranche_suivante: suite } };
  }

  if (b.action === "corriger") {
    appliquerEffectif(lec, b.cible);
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
    appliquerEffectif(lec, b.cible);
    const rv = (await revue(lec, deps)).body, le = deps.maintenant();
    const champs = M.champsContrat(rv, { par: deps.par, le });
    if (!champs) return err(409, "Rien n'est écrit : " + rv.reste.join(" ; "), { reste: rv.reste });
    const marche = await deps.marches.lire(lec.marche_id);
    if (!marche) return err(404, "Marché d'origine introuvable");
    const piece = { id: "ctr_" + lec.id.slice(-12), blob: lec.fichier.blob, nom_original: lec.fichier.nom, taille: lec.fichier.taille, pages: lec.fichier.pages, depose_par: lec.cree_par, depose_le: lec.cree_le, confirme_par: deps.par, confirme_le: le, lecture_id: lec.id };
    if ((lec.cible || "contrat") === "marche") {
      // Le contrat EST la fiche de marché : mêmes champs, mêmes noms ; sa référence et son objet ne sont jamais remplacés ; rien d'autre n'est vidé.
      const fiche = M.fusionner(marche, champs, { cible: "marche" });
      fiche.contrat_pieces = (fiche.contrat_pieces || []).filter((p) => p.id !== piece.id).concat([piece]);
      if (fiche.facturation_recurrente !== true) { fiche.facturation_recurrente = true; fiche.facturation_recurrente_source = "contrat (PDF) déposé et confirmé"; }
      fiche.contrat_lu_le = le; fiche.contrat_lu_par = deps.par;
      await deps.marches.ecrire(fiche);
      lec.confirmee = { par: deps.par, le, cible: "marche", marche_id: fiche.id, cree: false };
      await deps.lectures.ecrire(lec);
      return { status: 200, body: { ok: true, cible: "marche", marche_id: fiche.id, cree: false, lignes: fiche.bordereau.lignes.length, ecarts: fiche.bordereau.ecarts.length } };
    }
    let contrat, cree = false;
    if (lec.contrat_id) {
      const existant = await deps.contrats.lire(lec.contrat_id);
      if (!existant) return err(404, "Contrat introuvable");
      contrat = M.fusionner(existant, champs);
    } else {
      // Création : mêmes règles que la saisie à la main (référence et objet requis, marché d'origine recopié) ; rien n'est posé par défaut.
      // Le montant n'est PAS rempli avec le total lu (décision du message 019) : l'ERP lit bordereau.totaux.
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

module.exports = { traiter, PARTIE_MAX_OCTETS, TRANCHES_MAX };
