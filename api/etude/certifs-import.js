/**
 * etude/certifs-import.js — « IMPORTER DES CERTIFICATS » : dépôt en lot, lecture automatique, revue, confirmation (boîte MP 015-016, 22/12/2026).
 *
 * Décision du directeur : les certifications des salariés sont uniquement dans MP. Plusieurs fichiers d'un coup (PDF, JPEG, PNG) ;
 * chaque page est lue par le service de lecture déjà en service (seul le document part, rien de ce qui est lu n'est journalisé) ;
 * une ligne par certificat, sa page gardée comme attestation ; le titulaire lu est rapproché de l'annuaire, lu chez RH à la demande ;
 * RIEN n'entre dans le référentiel avant « Confirmer ». Un fichier refusé ne bloque pas les autres. Une confirmation est ligne par ligne,
 * tout ou rien : l'attestation est copiée, la fiche créée, puis la ligne marquée — une ligne déjà faite n'est jamais refaite.
 *
 *   GET  /api/certifications-import                          → limites, lecture disponible
 *   GET  /api/certifications-import?quoi=lots                → les lots déposés, en NOMBRES seulement (lecture seule, aucun nom)
 *   GET  /api/certifications-import?lot_id=                  → la revue du lot (lignes, bilan, annuaire)
 *   GET  /api/certifications-import?lot_id=&ligne=&quoi=page → la page d'attestation de la ligne (affichée par le navigateur)
 *   POST { action: "ouvrir" }                                 → un lot vide
 *   POST { action: "fichier", lot_id, nom_fichier, mime, contenu }   → fichier accepté, ou refusé avec sa raison (rien d'autre n'est touché)
 *   POST { action: "page", lot_id, fichier, page }           → lecture d'UNE page (appel court : la fonction est limitée à 45 s)
 *   POST { action: "corriger", lot_id, ligne, saisie, sans_fin, personne }
 *   POST { action: "ecarter" | "reprendre", lot_id, ligne }
 *   POST { action: "confirmer", lot_id, lignes, doublons_acceptes }  |  { action: "confirmer_sures", lot_id }
 *
 * traiter(req, deps) est pur de toute infrastructure — deps = { par, maintenant(), params(), nouvelId(prefixe), lots: { lire, creer, ecrire },
 * blobs: { ecrire(nom, octets, mime), lire(nom) }, pdf: { nombrePages, extrairePages }, lire(octets, mime) → { configure, brut },
 * lectureDisponible(), annuaire() → { personnes } | { illisible }, certifications: { lister(), creer(fiche) } } — remplaçables par la gate.
 */
"use strict";
const M = require("../certificats-import.js");
const MPEtude = require("../etude-calc.js");

const PAR_APPEL = 6;
const err = (status, error, plus) => ({ status, body: Object.assign({ error }, plus || {}) });
const ligneDe = (lot, id) => (lot.lignes || []).find((l) => l.id === id) || null;
const fichierDe = (lot, n) => (lot.fichiers || []).find((f) => f.n === Number(n)) || null;

async function lireAnnuaire(deps) {
  let a; try { a = await deps.annuaire(); } catch (e) { a = { illisible: "RH injoignable" }; }
  return a && Array.isArray(a.personnes) ? { personnes: a.personnes, illisible: null } : { personnes: null, illisible: (a && a.illisible) || "annuaire illisible" };
}
/* Ce que l'écran reçoit : jamais le chemin de stockage, jamais la lecture brute. */
async function revue(lot, deps) {
  const P = await deps.params(), A = await lireAnnuaire(deps), existants = await deps.certifications.lister();
  const revues = (lot.lignes || []).map((l) => {
    const r = M.revueLigne(l, A.personnes, existants, P), f = fichierDe(lot, l.fichier) || {};
    return Object.assign(r, { fichier: f.nom || null, ext: f.ext || null, pages: l.pages, pages_fichier: f.pages || null, rang: l.rang, lignes_fichier: (lot.lignes || []).filter((x) => x.fichier === l.fichier).length,
      confirme_par: l.fait ? l.fait.par : null, confirme_le: l.fait ? l.fait.le : null });
  });
  return { status: 200, body: { lot: { id: lot.id, cree_le: lot.cree_le, cree_par: lot.cree_par,
      fichiers: (lot.fichiers || []).map((f) => ({ n: f.n, nom: f.nom, refuse: f.refuse || null, pages: f.pages || null, lues: f.lues || 0, sans_certificat: f.sans_certificat || [], echecs: f.echecs || [] })) },
    lignes: revues, bilan: M.bilan(lot, revues), annuaire: A.personnes ? { personnes: A.personnes.map((p) => ({ cle: p.cle, nom: M.nomFiche(p), poste: p.poste || null, statut: p.statut })) } : { illisible: A.illisible },
    limites: M.params(P), lecture_disponible: !!deps.lectureDisponible() } };
}

async function traiter(req, deps) {
  const q = (req && req.query) || {}, b = (req && req.body) || {}, post = String((req && req.method) || "GET").toUpperCase() === "POST";
  if (!post && q.quoi === "lots") {
    // Relecture des dépôts (boîte MP message 017) : des nombres et des dates techniques, rien d'autre — ni nom, ni intitulé, ni nom de fichier.
    const P = await deps.params(), A = await lireAnnuaire(deps), existants = await deps.certifications.lister();
    const lots = (await deps.lots.lister()).filter((l) => l && l.type_doc === "lot_certificats").sort((x, y) => (x.cree_le < y.cree_le ? 1 : -1));
    return { status: 200, body: { nombre: lots.length, annuaire_illisible: A.personnes ? null : A.illisible, lots: lots.slice(0, 20).map((l) => {
      /* Une ligne confirmée a créé sa fiche : la comparer à elle-même la donnait « doublon », donc jamais sûre (compteur à 0 au premier lot réel). */
      const autres = existants.filter((f) => !(f && f.origine && f.origine.lot_id === l.id));
      const b = M.bilan(l, (l.lignes || []).map((x) => M.revueLigne(x, A.personnes, autres, P)));
      // Comment la lecture a classé les pages restées sans certificat (nombres seulement) — pour dire POURQUOI un certificat ne ressort pas en ligne.
      const classes = { suite: 0, vierge: 0, autre: 0 }; let reclassees = 0;
      (l.fichiers || []).forEach((f) => { (f.sans_certificat || []).forEach((p) => { const x = (f.lectures || {})[p]; const t = x && classes[x.type] != null ? x.type : "autre"; classes[t]++; }); Object.keys(f.lectures || {}).forEach((p) => { if (f.lectures[p] && f.lectures[p].incertain) reclassees++; }); });
      return Object.assign({ cree_le: l.cree_le }, b, { pages_sans_certificat_par_classement: classes, pages_gardees_a_revoir: reclassees, lignes_corrigees: (l.lignes || []).filter((x) => x.corrige).length, pages: (l.fichiers || []).reduce((n, f) => n + (f.pages || 0), 0) });
    }) } };
  }
  if (!post && !q.lot_id) return { status: 200, body: { limites: M.params(await deps.params()), lecture_disponible: !!deps.lectureDisponible() } };
  if (post && b.action === "ouvrir") {
    const lot = { id: deps.nouvelId("lotcert_"), type_doc: "lot_certificats", cree_le: deps.maintenant(), cree_par: deps.par, fichiers: [], lignes: [] };
    await deps.lots.creer(lot);
    return revue(lot, deps);
  }
  const lot = await deps.lots.lire(String((post ? b.lot_id : q.lot_id) || ""));
  if (!lot || lot.type_doc !== "lot_certificats") return err(404, "Lot introuvable");

  if (!post) {
    if (q.quoi !== "page") return revue(lot, deps);
    const l = ligneDe(lot, q.ligne), f = l ? fichierDe(lot, l.fichier) : null;
    if (!l || !f || !f.blob) return err(404, "Page introuvable dans ce lot");
    const original = await deps.blobs.lire(f.blob);
    const octets = f.ext === "pdf" ? await deps.pdf.extrairePages(original, l.pages) : original;
    return { status: 200, binaire: { octets, mime: f.mime, nom: "certificat." + f.ext } };
  }

  if (b.action === "fichier") {
    const octets = Buffer.from(String(b.contenu || ""), "base64"), n = (lot.fichiers || []).length + 1, P = await deps.params();
    // Un fichier que le navigateur n'a pas transmis (trop lourd, autre type) est déclaré par sa taille : il est refusé ici, avec sa raison, et compté dans le lot.
    const c = M.controlerFichier({ nom_fichier: b.nom_fichier, mime: b.mime, taille: octets.length || Number(b.taille_declaree) || 0 }, lot, P);
    let refus = c.ok ? (octets.length ? null : "fichier non transmis") : c.raison, pages = 1;
    if (!refus && c.ext === "pdf") {
      try { pages = await deps.pdf.nombrePages(octets); } catch (e) { refus = "PDF illisible : le fichier ne s'ouvre pas"; }
      if (!refus && pages > M.MAX_PAGES_FICHIER) refus = "trop de pages : " + pages + ", la limite est de " + M.MAX_PAGES_FICHIER + " par fichier";
      if (!refus && pages < 1) refus = "PDF sans page";
    }
    if (refus) { lot.fichiers.push({ n, nom: c.nom, refuse: refus }); await deps.lots.ecrire(lot); return { status: 200, body: { fichier: n, nom: c.nom, refuse: refus } }; }
    const blob = "certificats-lots/" + lot.id + "/" + n + "." + c.ext;
    await deps.blobs.ecrire(blob, octets, b.mime);
    lot.fichiers.push({ n, nom: c.nom, ext: c.ext, mime: b.mime, taille: octets.length, pages, blob, lues: 0, lectures: {} });
    await deps.lots.ecrire(lot);
    return { status: 200, body: { fichier: n, nom: c.nom, pages } };
  }

  if (b.action === "page") {
    const f = fichierDe(lot, b.fichier), p = parseInt(b.page, 10);
    if (!f || f.refuse) return err(404, "Fichier introuvable dans ce lot");
    if (!(p >= 1 && p <= f.pages)) return err(400, "Page hors du fichier (1 à " + f.pages + ")");
    if (!f.lectures[p]) {
      const original = await deps.blobs.lire(f.blob), octets = f.ext === "pdf" ? await deps.pdf.extrairePages(original, [p]) : original;
      let lecture;
      try {
        const r = await deps.lire(octets, f.ext === "pdf" ? "application/pdf" : f.mime);
        // Lecture indisponible : dite, rien n'est lu ni écrit ; la saisie à la main reste.
        if (!r || r.configure === false) return { status: 200, body: { lecture_indisponible: true, fichier: f.n, page: p } };
        const n = M.lireReponse(r.brut);
        lecture = n.illisible ? { n: p, echec: n.illisible } : { n: p, type: n.type, certificats: n.certificats, classement: n.classement, incertain: n.incertain, rendus: n.rendus };
      } catch (e) { lecture = { n: p, echec: e && e.pdf_protege ? e.message : "lecture impossible : le service de lecture n'a pas répondu pour cette page" }; }
      f.lectures[p] = lecture; f.lues = Object.keys(f.lectures).length;
      if (f.lues >= f.pages && !f.assemble) {
        const g = M.lignesDuFichier(Object.keys(f.lectures).map((k) => f.lectures[k]));
        g.lignes.forEach((x, i) => lot.lignes.push({ id: "L" + f.n + "-" + (i + 1), fichier: f.n, pages: x.pages, rang: i + 1, lu: x.lu, confiances: x.confiances }));
        f.sans_certificat = g.sans_certificat; f.echecs = g.echecs; f.assemble = true;
      }
      await deps.lots.ecrire(lot);
    }
    return { status: 200, body: { fichier: f.n, page: p, lues: f.lues, pages: f.pages, termine: !!f.assemble, echec: f.lectures[p].echec || null } };
  }

  if (b.action === "corriger" || b.action === "ecarter" || b.action === "reprendre") {
    const l = ligneDe(lot, b.ligne);
    if (!l) return err(404, "Ligne introuvable dans ce lot");
    if (l.fait) return err(409, "Cette ligne est déjà confirmée : elle se modifie dans la page « Certifications des salariés »");
    if (b.action === "ecarter") l.ecartee = { par: deps.par, le: deps.maintenant() };
    else if (b.action === "reprendre") delete l.ecartee;
    else {
      const s = b.saisie && typeof b.saisie === "object" ? b.saisie : {};
      l.saisie = l.saisie || {};
      for (const k of M.CHAMPS) if (Object.prototype.hasOwnProperty.call(s, k)) {
        const v = s[k] == null ? "" : String(s[k]).trim();
        if (k.indexOf("date_") === 0 && v && !M.dateStricte(v)) return err(400, "Date illisible pour « " + M.LIBELLES[k] + " » : attendu une date réelle, jour, mois et année");
        l.saisie[k] = v || null;
      }
      if (b.sans_fin === true) { l.sans_fin = true; } else if (b.sans_fin === false) delete l.sans_fin;
      if (Object.prototype.hasOwnProperty.call(b, "personne")) {
        const p = b.personne;
        if (!p) delete l.personne;
        else if (p.cle) {
          // Le salarié choisi est revérifié contre l'annuaire lu chez RH : ni son nom ni son statut ne viennent du navigateur.
          const A = await lireAnnuaire(deps);
          if (!A.personnes) return err(409, "Annuaire illisible (" + A.illisible + ") : saisir le nom du salarié à la main");
          const x = A.personnes.find((y) => y.cle === p.cle);
          if (!x) return err(409, "Ce salarié n'est plus dans l'annuaire : relire la liste");
          l.personne = { cle: x.cle, nom: M.nomFiche(x), poste: x.poste || null, statut: x.statut };
        } else {
          const nom = String(p.nom || "").replace(/\s+/g, " ").trim().slice(0, 120);
          if (nom.length < 3) return err(400, "Nom du salarié trop court");
          l.personne = { nom, poste: null, statut: null };
        }
      }
      l.corrige = { par: deps.par, le: deps.maintenant() };
    }
    await deps.lots.ecrire(lot);
    return revue(lot, deps);
  }

  if (b.action === "confirmer" || b.action === "confirmer_sures") {
    const P = await deps.params(), A = await lireAnnuaire(deps), acceptes = Array.isArray(b.doublons_acceptes) ? b.doublons_acceptes : [];
    let cibles;
    if (b.action === "confirmer_sures") { const ex = await deps.certifications.lister(); cibles = (lot.lignes || []).filter((l) => M.revueLigne(l, A.personnes, ex, P).sure).map((l) => l.id); }
    else cibles = (Array.isArray(b.lignes) ? b.lignes : []).filter((id) => ligneDe(lot, id));
    const faites = [], refusees = [];
    let traitees = 0;
    for (const id of cibles) {
      const l = ligneDe(lot, id);
      if (l.fait) continue;
      if (traitees >= PAR_APPEL) break;
      traitees++;
      // Chaque ligne est rejugée au moment d'écrire, contre le référentiel tel qu'il est (un doublon créé par la ligne d'avant se voit).
      const r = M.revueLigne(l, A.personnes, await deps.certifications.lister(), P), f = fichierDe(lot, l.fichier);
      if (b.action === "confirmer_sures" && !r.sure) { refusees.push({ ligne: id, motif: "la ligne n'est plus de lecture sûre" }); continue; }
      const champs = M.ficheDeLigne(l, r, { lot_id: lot.id, fichier: f ? f.nom : null, doublon_accepte: acceptes.indexOf(id) >= 0 });
      if (!champs) { refusees.push({ ligne: id, motif: r.doublon && r.confirmable ? "doublon : écarter, ou confirmer quand même" : "reste à faire : " + (r.reste.join(" ; ") || "ligne écartée") }); continue; }
      const idFiche = deps.nouvelId("cert_"), le = deps.maintenant();
      const c = MPEtude.creerFiche("certification", { personne_id: champs.personne_cle, personne_nom: champs.personne_nom, poste: champs.poste, organisme: champs.organisme, intitule: champs.intitule,
        date_obtention: champs.date_obtention, date_validite: champs.date_validite }, idFiche, deps.par, le, "lecture");
      if (!c.ok) { refusees.push({ ligne: id, motif: c.erreur }); continue; }
      // 1) l'attestation (la ou les pages du certificat), 2) la fiche, 3) la ligne marquée : dans cet ordre, pour qu'une interruption ne laisse aucune fiche sans attestation.
      const original = await deps.blobs.lire(f.blob), octets = f.ext === "pdf" ? await deps.pdf.extrairePages(original, l.pages) : original;
      const blob = "certifications/" + idFiche + "/1." + f.ext;
      await deps.blobs.ecrire(blob, octets, f.mime);
      const scan = { n: 1, blob, ext: f.ext, nom_fichier: String(f.nom || "").slice(0, 200), taille: octets.length, depose_le: le, depose_par: deps.par };
      const fiche = Object.assign(c.fiche, { personne_cle: champs.personne_cle, sans_date_fin: champs.sans_date_fin, origine: champs.origine, confirme_par: deps.par, confirme_le: le, scan, scans: [scan] });
      fiche.historique.push({ le, par: deps.par, action: "scan", fichier: scan.nom_fichier, taille: scan.taille });
      await deps.certifications.creer(fiche);
      l.fait = { fiche_id: idFiche, par: deps.par, le };
      await deps.lots.ecrire(lot);
      faites.push(id);
    }
    const reste = cibles.filter((id) => { const l = ligneDe(lot, id); return !l.fait && faites.indexOf(id) < 0 && !refusees.some((x) => x.ligne === id); }).length;
    const rv = await revue(lot, deps);
    rv.body.confirmation = { faites: faites.length, refusees, reste };
    return rv;
  }
  return err(400, "Action inconnue");
}

module.exports = { traiter, PAR_APPEL };
