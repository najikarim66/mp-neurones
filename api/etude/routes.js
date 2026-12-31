/* Étude d'AO — routes de l'API MP.
 *   GET  /api/etudes?veilleId=…        études de l'AO (versions), courante complète, coffre, fiche
 *   POST /api/etude-lancer             { veilleId, type: 'complete'|'pre' } → prépare le DCE et soumet le lot
 *   GET  /api/etudes-tick              avance les études en cours + pré-études automatiques (sans entrée, anonyme)
 *   GET  /api/etude-fichier?id=&quoi=  pièce générée (xlsx, docx, pdf, zip) ; &format=html : aperçu HTML d'une pièce Word ; &inline=1 : PDF affiché ; quoi=dce&fichier=<chemin> : pièce du DCE (copie privée de l'étude, DG 06/12/2026)
 *   POST /api/etude-valider            { etudeId, veilleId, quoi: 'moyens_humains'|'references', choix: [...] }
 *   GET/POST /api/etude-params         seuil de pré-étude, plafonds, consommation du mois
 *   GET/POST /api/coffre               documents de la société (liste ; dépôt ou nouvelle version)
 *   GET  /api/coffre-lien?id=&v=       lien de lecture à durée courte (10 min)
 *   POST /api/coffre-modifier          { id, action: modifier | annuler | annuler_version | retablir | garder_saisie | confirmer_ia { v, champs }, … } (Imane 03/12, DG 20/12/2026)
 *   GET  /api/etudes?quoi=a_traiter    rubrique « à traiter » : coffre (expirations, validité à renseigner), échéances J-x des AO en étude, pièces expirant avant un dépôt, additifs
 *   POST /api/coffre-analyser          { id, v } lecture des dates par l'IA (appel séparé de l'étude, un document à la fois)
 *   GET/POST /api/references           références clients de la société (demande du DG 03/12/2026) : liste ; { action: creer | modifier | annuler | retablir |
 *                                      apercu (tableau Excel ou CSV lu, rien d'écrit) | importer (fiches de l'aperçu) | scanner (UNE attestation PDF/JPEG/PNG :
 *                                      déposée dans le coffre, lue par l'IA, fiche « à confirmer ») | confirmer |
 *                                      lot_ouvrir { nom_fichier, mime, contenu } | lot_page { lot_id, page } | lot_assembler { lot_id } (DG 04/12/2026 : un PDF
 *                                      du chargeur contenant plusieurs attestations, découpé en une attestation par fiche) }
 *   GET/POST /api/certifications       certifications techniques des salariés : liste + personnel RH ; mêmes actions, et un scan du certificat (fichier)
 *   GET  /api/certifications-lien?id=  lien de lecture du scan (10 min)
 *   GET  /api/moyens-techniques        note « Moyens humains et techniques » de l'entreprise (Word), pour toute offre, sans étude
 *   GET  /api/references-tableau       tableau des références clients (Word), de la plus récente à la plus ancienne, pour toute offre
 *
 * Exécution asynchrone : lot Anthropic soumis, relevé au tick. Le front n'a AUCUN délai d'attente
 * plus court que le job : il relit l'état tant qu'il est « en cours » (erreur du 07/09 évitée).
 */
"use strict";
const { BlobServiceClient, BlobSASPermissions } = require("@azure/storage-blob");
const MPEtude = require("../etude-calc.js");
const CRH = require("./certifs-rh.js");
const CIMP = require("./certifs-import.js");
const OCRC = require("../lib/ocr-certificat.js");
const DLG = require("./dialogue.js");
const DCE = require("./dce.js");
const APERCU = require("./apercu.js");
const CL = require("./claude.js");
const SO = require("./sorties.js");
const CIA = require("./coffre-ia.js");
const RIA = require("./reference-ia.js");
const LP = require("./lot-pdf.js");

const C_ETUDES = "mp_etudes_ao";        // PK /veilleId
const C_COFFRE = "mp_coffre_docs";      // PK /id
const C_CONFIG = "mp_config";           // PK /id
const B_DCE = "dce-zips";
const C_COURRIERS = "mp_courriers";     // PK /id — courriers au DG décidés par MP, envoyés par le passage de la veille (DG 20/12/2026)
const B_ETUDES = "mp-etudes";
const B_COFFRE = "mp-coffre";
const C_REFERENCES = "mp_references";   // PK /id — références clients (demande du DG 03/12/2026)
const C_CERTIFS = "mp_certifications";  // PK /id — certifications techniques des salariés
const COFFRE_MAX_OCTETS = 15 * 1024 * 1024;
const IMPORT_MAX_LIGNES = 500;
const TYPES_FICHIER = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx" };

const PARAMS_DEFAUT = { id: "etude_params", seuil_pre_etude: 50, pre_etude_active: true, plafond_etude_usd: 20, plafond_mois_usd: 40,
  modele: CL.MODELE_DEFAUT, marge_defaut: 0.3, pre_etude_depuis: null,
  /* Contexte large du dialogue (DG 06/12/2026) : caractères de texte des documents du DCE mis dans le contexte (en cache) ; le reste à la demande. */
  dialogue_documents_chars: 300000,
  /* Kit AO (DG 04/12/2026) : marges par catégorie et coefficient PA du bordereau v4. */
  marges: { active: 0.08, passive: 0.15, service: 0.2 }, coef_pa: 0.75,
  coffre_rappel_jours: MPEtude.COFFRE_RAPPEL_JOURS, coffre_analyse_ia: true,
  /* Import des certificats (boîte MP 015-016) : seuil de « lecture sûre » (sur 100) et limites d'un lot — des paramètres, jamais des valeurs en dur. */
  certificats_seuil_lecture_sure: 80, certificats_lot_max_fichiers: 20, certificats_fichier_max_mo: 10,
  /* DG 20/12/2026 : règle de validité par type de document ({ type: { regle, jours } }, vide = « validité à renseigner ») et seuils des rappels d'échéance d'un AO en étude. */
  coffre_validite: {}, rappels_ao_jours: MPEtude.RAPPELS_AO_JOURS.slice(),
  /* Message 040 (31/12/2026) : rappels suivants d'une pièce qui expire, en plus du premier (coffre_rappel_jours). */
  coffre_rappels_suivants: MPEtude.COFFRE_RAPPELS_SUIVANTS.slice(),
  /* Fenêtre des échéances du cockpit du directeur (message 032) : 7 jours par défaut, de 1 à 60. */
  cockpit_jours: 7 };

function blobSvc() {
  const conn = process.env.STORAGE_CONNECTION_STRING;
  if (!conn) throw new Error("STORAGE_CONNECTION_STRING non configuré côté serveur");
  return BlobServiceClient.fromConnectionString(conn);
}
async function conteneurBlob(nom) { const c = blobSvc().getContainerClient(nom); await c.createIfNotExists(); return c; }
const maintenantISO = () => new Date().toISOString();
const moisCourant = () => new Date().toISOString().slice(0, 7);
const cleRefusCourante = (params) => MPEtude.cleRefus(params, moisCourant(), CL.VERSION_ESTIMATION);
/* Refus d'envoi : statut « refusee », motif, et la clé qui interdit au tick de relancer la même étude en boucle. */
function refuser(etude, params, prefixe, motif) {
  etude.refus = { cle: cleRefusCourante(params), motif, le: maintenantISO() };
  majStatut(etude, "refusee", prefixe + motif);
}

async function lireParams(db) {
  try { const r = (await db.container(C_CONFIG).item("etude_params", "etude_params").read()).resource; return Object.assign({}, PARAMS_DEFAUT, r || {}); }
  catch (e) { return Object.assign({}, PARAMS_DEFAUT); }
}
async function consoMois(db, mois) {
  const r = await db.container(C_ETUDES).items.query({ query: "SELECT VALUE SUM(c.cout_usd) FROM c WHERE c.type_doc = 'etude' AND STARTSWITH(c.soumise_le, @m)", parameters: [{ name: "@m", value: mois }] }).fetchAll();
  return r.resources[0] || 0;
}
async function lireVeille(db, veilleId) {
  const r = await db.container("mp_veille_ao").items.query({ query: "SELECT * FROM c WHERE c.id = @id", parameters: [{ name: "@id", value: veilleId }] }).fetchAll();
  return r.resources[0] || null;
}
async function lireFiche(db, veille) {
  if (!veille) return null;
  const q = veille.ao_id_lie ? { query: "SELECT * FROM c WHERE c.id = @id", parameters: [{ name: "@id", value: veille.ao_id_lie }] }
    : { query: "SELECT * FROM c WHERE c.veille_id = @v", parameters: [{ name: "@v", value: veille.id }] };
  const r = await db.container("mp_aos").items.query(q).fetchAll();
  return r.resources[0] || null;
}
async function etudesDe(db, veilleId) {
  const r = await db.container(C_ETUDES).items.query({ query: "SELECT * FROM c WHERE c.veilleId = @v AND c.type_doc = 'etude' ORDER BY c.version DESC", parameters: [{ name: "@v", value: veilleId }] }).fetchAll();
  return r.resources;
}
/* Dernière étude PRÊTE par AO, champs utiles seulement (le résultat complet n'est relu que pour marquer un additif). */
async function etudesPretes(db) {
  const docs = (await db.container(C_ETUDES).items.query("SELECT c.id, c.veilleId, c.version, c.type, c.ref, c.objet, c.validations, c.resultat.pieces AS pieces, c.additif, c.dce.blob AS dce_blob, c.dce.fichiers AS dce_fichiers FROM c WHERE c.type_doc = 'etude' AND c.statut = 'prete'").fetchAll()).resources;
  const parAo = {};
  for (const e of docs) if (!parAo[e.veilleId] || parAo[e.veilleId].version < e.version) parAo[e.veilleId] = e;
  return Object.keys(parAo).map((k) => parAo[k]);
}
/* Rubrique « à traiter » (DG 20/12/2026) : coffre (expirations, validité à renseigner), échéances J-x des AO en étude, pièces expirant avant un dépôt,
 * additifs au DCE. UNE source (MPEtude.aTraiter) pour l'écran et pour le courrier au DG. */
async function calculerATraiter(db, params, coffre) {
  coffre = coffre || await lireCoffre(db);
  const auj = new Date().toISOString().slice(0, 10), regles = params.coffre_validite || {}, etudes = [];
  for (const et of await etudesPretes(db)) {
    const veille = await lireVeille(db, et.veilleId), fiche = await lireFiche(db, veille);
    const dl = (fiche && fiche.date_limite) || MPEtude.dateISO(veille && veille.date_limite);
    const lignes = et.type === "pre" ? null : (et.pieces || []).map((pc) => MPEtude.ligneDossier(pc, { coffre, dateDepot: dl, aujourdhui: auj, validations: et.validations, regles }));
    etudes.push({ veilleId: et.veilleId, etudeId: et.id, ref: et.ref || (veille && veille.reference_ao) || null, objet: et.objet, date_limite: dl, heure_limite: (fiche && fiche.heure_limite) || (veille && veille.heure_limite) || null, lignes, additif: et.additif || null });
  }
  return MPEtude.aTraiter({ coffre, etudes, aujourdhui: auj, regles, rappel_jours: params.coffre_rappel_jours, rappels: params.rappels_ao_jours, rappels_expiration: params.coffre_rappels_suivants });
}
/* Additif au DCE (DG 20/12/2026) : la veille a re-téléchargé le DCE (autre blob) après l'étude → fichiers comparés par nom et taille, éléments de l'étude
 * cités dans un fichier modifié ou retiré marqués « à revoir ». Un AO par tick ; au-delà de 60 Mo la comparaison n'est pas faite et c'est dit. */
const ADDITIF_MAX_OCTETS = 60 * 1024 * 1024;
async function detecterAdditifs(db, bilan) {
  const C = db.container(C_ETUDES);
  for (const et of await etudesPretes(db)) {
    const veille = await lireVeille(db, et.veilleId);
    if (!veille || !veille.dce_blob_name || !et.dce_blob || veille.dce_blob_name === et.dce_blob) continue;
    if (et.additif && et.additif.blob === veille.dce_blob_name) continue;
    const full = (await C.item(et.id, et.veilleId).read()).resource;
    if (!full) continue;
    let additif;
    if ((veille.dce_size_bytes || 0) > ADDITIF_MAX_OCTETS) {
      additif = { blob: veille.dce_blob_name, telecharge_le: veille.dce_uploaded_at || null, detecte_le: maintenantISO(), change: true, nouveaux: [], modifies: [], retires: [], a_revoir: 0,
        non_compare: "DCE de " + Math.round(veille.dce_size_bytes / 1048576) + " Mo : fichiers non comparés, relancer l'étude sur le nouveau DCE" };
    } else {
      const zip = await blobSvc().getContainerClient(B_DCE).getBlobClient(veille.dce_blob_name).downloadToBuffer();
      const dep = DCE.deplier(zip);
      additif = Object.assign({ blob: veille.dce_blob_name, telecharge_le: veille.dce_uploaded_at || null, detecte_le: maintenantISO() },
        MPEtude.detecterAdditif(et.dce_fichiers || [], dep.fichiers.map((f) => ({ fichier: f.chemin, taille: f.octets.length }))));
      const m = MPEtude.marquerARevoir(full.resultat, additif);
      additif.a_revoir = m.nombre; additif.elements = m.elements;
    }
    full.additif = additif; full.maj_le = maintenantISO();
    await C.items.upsert(full);
    bilan.additif = { ref: full.ref, blob: additif.blob, change: additif.change, a_revoir: additif.a_revoir };
    return;
  }
}
async function lireCoffre(db) {
  const r = await db.container(C_COFFRE).items.query("SELECT * FROM c").fetchAll();
  return r.resources.map((d) => { const o = Object.assign({}, d); Object.keys(o).forEach((k) => { if (k.charAt(0) === "_") delete o[k]; }); return o; });
}
function rendu(doc) { const o = Object.assign({}, doc); Object.keys(o).forEach((k) => { if (k.charAt(0) === "_") delete o[k]; }); return o; }
/* Référentiels : conteneur créé au premier usage (une fois par processus), lecture sans les champs techniques. */
const conteneursPrets = {};
async function conteneurFiches(db, nom) {
  if (!conteneursPrets[nom] && db.containers && db.containers.createIfNotExists) { try { await db.containers.createIfNotExists({ id: nom, partitionKey: { paths: ["/id"] } }); } catch (e) { /* existe déjà ou droits insuffisants : on utilise tel quel */ } conteneursPrets[nom] = true; }
  return db.container(nom);
}
async function lireFiches(db, nom) {
  const C = await conteneurFiches(db, nom);
  const r = await C.items.query("SELECT * FROM c").fetchAll();
  return r.resources.map(rendu);
}
async function marchesTous(db) {
  try { return (await db.container("mp_marches").items.query("SELECT c.id, c.ref, c.titre, c.objet, c.maitre_ouvrage, c.montant, c.statut, c.date_debut, c.date_notification FROM c").fetchAll()).resources; }
  catch (e) { return []; }
}
/* Tableau importé → lignes de cellules (texte, nombre, date AAAA-MM-JJ) ; index = numéro de ligne − 1. xlsx par ExcelJS, csv par le module pur. */
function celluleTexte(v) {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if (Array.isArray(v.richText)) return v.richText.map((x) => x.text || "").join("");
    if (v.result !== undefined) return celluleTexte(v.result);
    if (v.text !== undefined) return celluleTexte(v.text);
    if (v.hyperlink) return String(v.hyperlink);
    return "";
  }
  return typeof v === "number" ? v : String(v);
}
async function lignesTableur(ext, octets) {
  if (ext === "csv" || ext === "txt") {
    let t = octets.toString("utf8"); if (t.indexOf("\uFFFD") >= 0) t = octets.toString("latin1");
    return MPEtude.lireCsv(t);
  }
  if (ext !== "xlsx" && ext !== "xlsm") throw Object.assign(new Error("Format ." + ext + " non lu : fournir un classeur Excel (.xlsx) ou un fichier CSV"), { status: 400 });
  const ExcelJS = require("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(octets);
  const ws = wb.worksheets.find((w) => w.rowCount > 0) || wb.worksheets[0];
  if (!ws) return [];
  const lignes = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => { const vals = row.values, out = []; for (let i = 1; i < vals.length; i++) out.push(celluleTexte(vals[i])); lignes[n - 1] = out; });
  for (let i = 0; i < lignes.length; i++) if (!lignes[i]) lignes[i] = [];
  return lignes;
}
const extensionDe = (nom, mime) => { const m = String(nom || "").toLowerCase().match(/\.([a-z0-9]+)$/); if (m) return m[1]; return TYPES_FICHIER[mime] || (mime === "text/csv" ? "csv" : (mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ? "xlsx" : "")); };

/* ---------- Préparation : DCE → fichiers classés + textes (copie privée pour l'étude) ---------- */
async function preparer(db, etude, veille) {
  const zipC = blobSvc().getContainerClient(B_DCE);
  let zip;
  try { zip = await zipC.getBlobClient(veille.dce_blob_name).downloadToBuffer(); }
  catch (e) { throw new Error("DCE introuvable dans le stockage (" + veille.dce_blob_name + ") : il est effacé 30 jours après son téléchargement, relancer le téléchargement du DCE."); }
  const dep = DCE.deplier(zip);
  const docs = await DCE.lireFichiers(dep.fichiers);
  const cont = await conteneurBlob(B_ETUDES);
  // Copie privée des fichiers étudiés et de leurs textes : le zip du DCE s'efface au bout de 30 jours.
  const base = etude.id + "/";
  for (const d of docs) await cont.getBlockBlobClient(base + "dce/" + d.fichier).uploadData(d.octets);
  const textes = docs.map((d) => ({ fichier: d.fichier, classe: d.classe, lecture: d.lecture, texte: d.texte, pages: d.pages, feuilles: d.feuilles || null }));
  await cont.getBlockBlobClient(base + "textes.json").uploadData(Buffer.from(JSON.stringify(textes)), { blobHTTPHeaders: { blobContentType: "application/json" } });
  etude.dce = {
    blob: veille.dce_blob_name, telecharge_le: veille.dce_uploaded_at || null, taille: veille.dce_size_bytes || zip.length,
    fichiers: docs.map((d) => ({ fichier: d.fichier, classe: d.classe, motif_classe: d.motif_classe, format: d.format, taille: d.taille,
      lecture: d.lecture, motif_lecture: d.motif_lecture, pages_total: d.pages_total, pages_scannees: d.pages_scannees.length, caracteres: d.texte.length })),
    ecartes: dep.ecartes
  };
  return docs;
}
async function lireTextes(etude) {
  const cont = blobSvc().getContainerClient(B_ETUDES);
  const buf = await cont.getBlobClient(etude.id + "/textes.json").downloadToBuffer();
  return JSON.parse(buf.toString("utf8"));
}
async function ecrireTextes(etude, textes) {
  const cont = blobSvc().getContainerClient(B_ETUDES);
  await cont.getBlockBlobClient(etude.id + "/textes.json").uploadData(Buffer.from(JSON.stringify(textes)), { blobHTTPHeaders: { blobContentType: "application/json" } });
}
/* Bordereau tableur : par le nom du fichier, sinon par le contenu (DG 05/12/2026, « BR de PR.xlsx » de l'AO Kénitra classé « autres »). */
function articlesTableur(textes) { return MPEtude.tableurBordereau(textes); }
function majStatut(etude, statut, libelle) {
  etude.statut = statut; etude.statut_libelle = libelle; etude.maj_le = maintenantISO();
  etude.journal = (etude.journal || []).concat([{ le: etude.maj_le, statut, libelle }]).slice(-40);
}

/* Soumet le lot d'analyse (ou d'OCR s'il reste des pages numérisées). Contrôle les plafonds avant tout envoi. */
async function soumettreAnalyse(db, etude, textes, params) {
  const docsEnv = textes.map((t) => Object.assign({ origine: "dce" }, t));
  const bord = articlesTableur(textes);
  etude.bordereau_tableur = bord ? { fichier: bord.fichier, feuilles: bord.feuilles, exclues: bord.exclues, articles: bord.articles.length, motif: bord.motif } : null;
  const { requetes, documents } = CL.requetesEtude(docsEnv, etude.type, { modele: params.modele, typeAo: etude.type_ao, articles: bord ? bord.articles : [] });
  const est = MPEtude.estimerCout(CL.caracteresEnvoyes(requetes), CL.sortieMax(requetes), params.modele, true);
  const pl = MPEtude.controlePlafonds(est + (etude.cout_usd || 0), await consoMois(db, moisCourant()) - (etude.cout_usd || 0), params);
  etude.estimation_usd = est;
  if (!pl.ok) { refuser(etude, params, "Non envoyée : ", pl.motif); return; }
  etude.documents_envoyes = documents.map((d) => ({ fichier: d.fichier, classe: d.classe, lecture: d.lecture, caracteres: d.texte.length }));
  const lot = await CL.soumettre(requetes);
  etude.lots = (etude.lots || []).concat([{ phase: "analyse", id: lot.id, soumis_le: maintenantISO(), requetes: requetes.map((r) => r.custom_id) }]);
  if (!etude.soumise_le) etude.soumise_le = maintenantISO();
  majStatut(etude, "analyse_en_cours", "Analyse envoyée (" + requetes.length + " requête(s), " + pl.motif + ") : en file chez Anthropic");
}
/* Second lot (kit AO, DG 05/12/2026) : marques, références et PA de TOUS les articles quand ils viennent de l'analyse et non d'un tableur.
 * Même contrôle des plafonds que l'analyse (coût déjà engagé compris) ; refusé → l'étude est prête sans produits, le motif est écrit. */
async function soumettreConformite(db, etude, textes, articles, params) {
  const docsEnv = textes.map((t) => Object.assign({ origine: "dce" }, t));
  const { requetes, documents } = CL.requetesConformite(docsEnv, { modele: params.modele, articles });
  const est = MPEtude.estimerCout(CL.caracteresEnvoyes(requetes), CL.sortieMax(requetes), params.modele, true);
  const pl = MPEtude.controlePlafonds(est + (etude.cout_usd || 0), await consoMois(db, moisCourant()) - (etude.cout_usd || 0), params);
  /* Bilan conservé d'un envoi à l'autre (complément) ; les coupures des réponses de conformité refaites ne sont plus citées. */
  etude.conformite = Object.assign({}, etude.conformite || {}, { articles: articles.length, paquets: requetes.length, estimation_usd: est, documents: documents.map((d) => d.fichier), le: maintenantISO() });
  delete etude.conformite.refus;
  if (!pl.ok) { etude.conformite.refus = pl.motif; return false; }
  if (etude.coupures) etude.coupures = etude.coupures.filter((c) => !/^conformite/.test(c));
  const lot = await CL.soumettre(requetes);
  etude.lots = (etude.lots || []).concat([{ phase: "conformite", id: lot.id, soumis_le: maintenantISO(), requetes: requetes.map((r) => r.custom_id) }]);
  majStatut(etude, "analyse_en_cours", "Marques, références et prix d'achat : " + articles.length + " article(s) en " + requetes.length + " paquet(s) (" + pl.motif + ") : en file chez Anthropic");
  return true;
}
function terminer(etude, erreurs, analyseOk) {
  if (erreurs.length) etude.erreurs = (etude.erreurs || []).concat(erreurs);
  etude.terminee_le = maintenantISO();
  etude.duree_s = Math.round((Date.parse(etude.terminee_le) - Date.parse(etude.cree_le)) / 1000);
  const toutes = etude.erreurs || [], coupures = etude.coupures || [];
  const refusConf = etude.conformite && etude.conformite.refus ? " — marques, références et PA non demandés : " + etude.conformite.refus : "";
  const manq = etude.conformite && etude.conformite.manquants ? " — " + etude.conformite.manquants + " article(s) sans produit ni PA : bouton « Compléter par l'IA » du bordereau" : "";
  const coupe = coupures.length ? " — " + coupures.length + " réponse(s) coupée(s) par la limite de sortie (" + coupures.join(", ") + ") : contenu incomplet" : "";
  majStatut(etude, toutes.length && !analyseOk ? "echec" : "prete",
    (toutes.length ? "Terminée avec " + toutes.length + " requête(s) en échec : " + toutes.join(" ; ") : "Étude prête") + coupe + refusConf + manq + " — coût " + (etude.cout_usd || 0).toFixed(2) + " USD");
}
/* Relevé du lot de conformité : produits et PA posés sur les articles déjà relevés ; le résultat de l'analyse est conservé tel quel. */
async function finaliserConformite(etude, res, erreurs, textes) {
  const r = etude.resultat || {}, articles = (r.bordereau && r.bordereau.articles) || [];
  const env = CL.documentsConformite(textes.map((t) => Object.assign({ origine: "dce" }, t)));
  const docsMeta = env.map((d) => ({ fichier: d.fichier, titre: d.fichier, classe: d.classe, pages: d.pages, texte: d.texte }));
  const lignes = Object.keys(res).filter((k) => /^conformite(_\d+)?$/.test(k)).sort((a, b) => (parseInt(a.split("_")[1] || "1", 10) - parseInt(b.split("_")[1] || "1", 10)))
    .reduce((acc, k) => acc.concat(res[k].type === "succeeded" ? MPEtude.lireLignes(res[k].message.content, docsMeta) : []), []);
  const conf = MPEtude.construireResultat(lignes, { clauses: false }).conformite;
  const desig = {}; articles.forEach((a) => { desig[String(a.num)] = a.designation; });
  conf.forEach((c) => { c.designation = desig[String(c.num)] || ""; });
  const nouveaux = {}; conf.forEach((c) => { nouveaux[String(c.num)] = 1; });
  r.conformite = (r.conformite || []).filter((c) => !nouveaux[String(c.num)]).concat(conf);
  MPEtude.appliquerConformite(articles, conf);
  etude.conformite = Object.assign(etude.conformite || {}, { fini_le: maintenantISO(), lignes: r.conformite.length, produits: articles.filter((a) => a.marque || a.reference).length, pa_ia: articles.filter((a) => a.pa_source === "ia").length, manquants: articles.filter((a) => !a.marque && !a.reference).length });
  etude.resultat = r;
  terminer(etude, erreurs, true);
}
async function soumettreOcr(db, etude, docs, params) {
  const aOcr = docs.map((d, i) => ({ d, i })).filter((x) => x.d.lecture === "ocr");
  const requetes = aOcr.map((x) => CL.requeteOcr(Object.assign({ origine: "dce" }, x.d), x.i, params.modele));
  const est = MPEtude.estimerCout(CL.caracteresEnvoyes(requetes), CL.sortieMax(requetes), params.modele, true);
  const pl = MPEtude.controlePlafonds(est, await consoMois(db, moisCourant()), params);
  etude.estimation_usd = est;
  etude.ocr_pages = requetes.reduce((a, r) => a + (r.pages || 0), 0);
  if (!pl.ok) { refuser(etude, params, "OCR non envoyé : ", pl.motif); return; }
  const lot = await CL.soumettre(requetes);
  etude.lots = (etude.lots || []).concat([{ phase: "ocr", id: lot.id, soumis_le: maintenantISO(), requetes: requetes.map((r) => r.custom_id) }]);
  etude.soumise_le = etude.soumise_le || maintenantISO();
  majStatut(etude, "ocr_en_cours", aOcr.length + " fichier(s) numérisé(s), " + etude.ocr_pages + " page(s), envoyés en lecture OCR (" + pl.motif + ") : en file chez Anthropic");
}

async function lancer(db, veille, type, par, params) {
  const anciennes = await etudesDe(db, veille.id);
  const version = (anciennes[0] ? anciennes[0].version : 0) + 1;
  const fiche = await lireFiche(db, veille);
  const etude = {
    id: "etude_" + veille.id + "_v" + version, veilleId: veille.id, type_doc: "etude", version, type,
    aoId: fiche ? fiche.id : null, ref: (fiche && fiche.ref) || veille.reference_ao || null, objet: (fiche && fiche.objet) || veille.objet || null,
    moa: (fiche && fiche.maitre_ouvrage) || veille.acheteur || null, type_ao: (fiche && fiche.type) || String(veille.categorie || "").toLowerCase() || null,
    cree_le: maintenantISO(), cree_par: par, statut: "preparation", statut_libelle: "Préparation du DCE", modele: params.modele, cout_usd: 0, usage: {}, journal: []
  };
  majStatut(etude, "preparation", "Préparation du DCE (dépliage, classement, lecture des fichiers)");
  const C = db.container(C_ETUDES);
  await C.items.create(etude);
  try {
    const docs = await preparer(db, etude, veille);
    if (docs.some((d) => d.lecture === "ocr")) await soumettreOcr(db, etude, docs, params);
    else await soumettreAnalyse(db, etude, docs.map((d) => ({ fichier: d.fichier, classe: d.classe, lecture: d.lecture, texte: d.texte, pages: d.pages, feuilles: d.feuilles || null })), params);
  } catch (e) {
    majStatut(etude, "echec", "Échec : " + e.message);
  }
  await C.items.upsert(etude);
  return etude;
}

/* ---------- Relevé d'un lot terminé ---------- */
function cumulerUsage(etude, usage) {
  const u = etude.usage || {};
  ["input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"].forEach((k) => { u[k] = (u[k] || 0) + (usage[k] || 0); });
  u.cache_creation = u.cache_creation || {};
  const cc = usage.cache_creation || {};
  ["ephemeral_5m_input_tokens", "ephemeral_1h_input_tokens"].forEach((k) => { u.cache_creation[k] = (u.cache_creation[k] || 0) + (cc[k] || 0); });
  etude.usage = u;
  etude.cout_usd = Math.round(((etude.cout_usd || 0) + (MPEtude.coutUsd(usage, etude.modele, true) || 0)) * 10000) / 10000;
}
function texteOcrEnPages(texte) {
  const morceaux = String(texte || "").split(/=== Page \d+ ===/).slice(1);
  return morceaux.length ? morceaux : [String(texte || "")];
}
async function catalogueAchats(db) {
  const erp = db.client.database("erp-db");
  const out = [];
  try {
    const a = await erp.container("gc_articles").items.query("SELECT c.designation, c.reference, c.prix_achat_moyen FROM c WHERE c.prix_achat_moyen > 0").fetchAll();
    a.resources.forEach((x) => out.push({ designation: [x.designation, x.reference].filter(Boolean).join(" "), pa: x.prix_achat_moyen, origine: "conditions d'achat (article " + (x.reference || x.designation) + ")" }));
  } catch (e) { /* ERP indisponible : les articles restent « à consulter » */ }
  try {
    const b = await erp.container("gc_bons_commande").items.query("SELECT c.numero, c.date_commande, c.reference_marche, c.lignes FROM c").fetchAll();
    b.resources.forEach((bc) => (bc.lignes || []).forEach((l) => { if (l.pu_ht > 0) out.push({ designation: [l.designation, l.reference_article].filter(Boolean).join(" "), pa: Math.round(l.pu_ht * (1 - (l.remise_pct || 0) / 100) * 100) / 100, origine: "bon de commande " + (bc.numero || "") + (bc.reference_marche ? " (marché " + bc.reference_marche + ")" : "") + (bc.date_commande ? " du " + MPEtude.dateFR(String(bc.date_commande).slice(0, 10)) : "") }); }));
  } catch (e) { /* idem */ }
  return out;
}
async function finaliser(db, etude, params) {
  const lot = etude.lots[etude.lots.length - 1];
  const res = await CL.resultatsLot(lot.id);
  lot.fini_le = maintenantISO();
  const textes = await DEPS.lireTextes(etude);
  const erreurs = [];
  lot.resultats = [];
  Object.keys(res).forEach((k) => {
    const r = res[k];
    if (r.type === "succeeded") {
      cumulerUsage(etude, r.message.usage || {});
      lot.resultats.push({ requete: k, arret: r.message.stop_reason || null, jetons_sortie: (r.message.usage || {}).output_tokens || null });
      if (r.message.stop_reason === "max_tokens") (etude.coupures = etude.coupures || []).push(k + " (" + ((r.message.usage || {}).output_tokens || "?") + " jetons)");
    } else { lot.resultats.push({ requete: k, arret: r.type }); erreurs.push(k + " : " + r.type + (r.error && r.error.error ? " (" + r.error.error.message + ")" : "")); }
  });
  await DEPS.archiverLot(etude, lot, res);
  if (lot.phase === "ocr") {
    Object.keys(res).forEach((k) => {
      const r = res[k]; if (r.type !== "succeeded") return;
      const i = parseInt(k.replace("ocr_", ""), 10);
      const txt = r.message.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      const tp = DCE.avecPages(texteOcrEnPages(txt));
      textes[i].texte = tp.texte; textes[i].pages = tp.pages; textes[i].lecture = "ocr";
      const f = (etude.dce.fichiers || [])[i]; if (f) { f.lecture = "ocr"; f.motif_lecture = "lu par OCR (transcription des pages numérisées)"; f.caracteres = tp.texte.length; }
    });
    textes.forEach((t, i) => { if (t.lecture === "ocr" && !res["ocr_" + i]) { t.lecture = "non_lu"; } });
    await ecrireTextes(etude, textes);
    if (erreurs.length) etude.erreurs = erreurs;
    await soumettreAnalyse(db, etude, textes, params);
    return;
  }
  if (lot.phase === "conformite") { await finaliserConformite(etude, res, erreurs, textes); return; }
  // Documents tels qu'envoyés (même ordre) : les citations renvoient à leur index.
  const env = CL.documentsEtudies(textes.map((t) => Object.assign({ origine: "dce" }, t)), etude.type === "pre");
  const docsMeta = env.map((d) => ({ fichier: d.fichier, titre: d.fichier, classe: d.classe, pages: d.pages, texte: d.texte }));
  const lignesDe = (k) => (res[k] && res[k].type === "succeeded" ? MPEtude.lireLignes(res[k].message.content, docsMeta) : []);
  const r = MPEtude.construireResultat(lignesDe("analyse"));
  const mem = MPEtude.construireResultat(lignesDe("memoire"), { clauses: false });
  r.memoire = mem.memoire;
  // Bordereau : tableur du DCE (source = feuille et ligne), sinon articles relevés par l'analyse (citations).
  let articles;
  const bord = articlesTableur(textes);
  if (bord && bord.articles.length) articles = bord.articles;
  else articles = MPEtude.construireResultat(lignesDe("bordereau"), { clauses: false }).articles.map((a, i) => Object.assign({ section: null }, a, { num: a.num || String(i + 1) }));
  const cat = await catalogueAchats(db);
  articles.forEach((a) => {
    const m = MPEtude.chercherPA(a.designation, cat);
    a.pa = m ? m.pa : null; a.pa_origine = m ? m.origine + " — « " + m.designation + " » (similarité " + m.score + ")" : null; a.categorie = MPEtude.categorieArticle(a.designation); a.marge = ((params.marges || MPEtude.MARGES_DEFAUT)[a.categorie] != null ? (params.marges || MPEtude.MARGES_DEFAUT)[a.categorie] : params.marge_defaut); a.coef_pa = params.coef_pa != null ? params.coef_pa : MPEtude.COEF_PA_DEFAUT;
  });
  const lignesConf = Object.keys(res).filter((k) => /^conformite(_\d+)?$/.test(k)).sort((a, b) => (parseInt(a.split("_")[1] || "1", 10) - parseInt(b.split("_")[1] || "1", 10))).reduce((acc, k) => acc.concat(lignesDe(k)), []);
  const conf = MPEtude.construireResultat(lignesConf, { clauses: false }).conformite;
  const desig = {}; articles.forEach((a) => { desig[String(a.num)] = a.designation; });
  conf.forEach((c) => { c.designation = desig[String(c.num)] || ""; });
  r.conformite = conf;
  MPEtude.appliquerConformite(articles, conf); /* marque, référence, justification, PA estimé (kit AO, DG 04/12/2026) */
  r.bordereau = { articles, origine: bord && bord.articles.length ? "tableur" : "analyse", fichier: bord ? bord.fichier : null,
    feuilles: bord ? bord.feuilles : [], exclues: bord ? bord.exclues : [], catalogue: cat.length };
  delete r.articles;
  etude.resultat = r;
  // Kit AO (DG 05/12/2026) : articles relevés par l'analyse → marques, références et PA en second lot (le premier ne les connaissait pas).
  if (etude.type !== "pre" && articles.length && !lignesConf.length && res.analyse && res.analyse.type === "succeeded") {
    if (erreurs.length) etude.erreurs = erreurs;
    if (await soumettreConformite(db, etude, textes, articles, params)) return;
    erreurs.length = 0;
  }
  terminer(etude, erreurs, !!res.analyse);
}

async function avancer(db, etude, params) {
  const lot = (etude.lots || [])[(etude.lots || []).length - 1];
  if (!lot) return false;
  const e = await CL.etatLot(lot.id);
  lot.compte = e.compte;
  if (e.statut !== "ended") {
    const min = Math.round((Date.now() - Date.parse(lot.soumis_le)) / 60000);
    etude.statut_libelle = (lot.phase === "ocr" ? "Lecture OCR" : (lot.phase === "conformite" ? "Marques, références et prix d'achat" : "Analyse")) + " en file chez Anthropic depuis " + min + " min (" + (e.compte ? e.compte.succeeded + " sur " + (e.compte.processing + e.compte.succeeded + e.compte.errored + e.compte.canceled + e.compte.expired) + " terminée(s)" : "") + ")";
    etude.maj_le = maintenantISO();
    return true;
  }
  await finaliser(db, etude, params);
  return true;
}

async function tick(db, context) {
  const cfg = db.container(C_CONFIG);
  // Anti-rafale : un tick toutes les 20 s au plus (la route est anonyme et sans entrée).
  let verrou = null;
  try { verrou = (await cfg.item("etude_tick", "etude_tick").read()).resource; } catch (e) { verrou = null; }
  if (verrou && Date.now() - Date.parse(verrou.le) < 20000) return { ok: true, saute: "tick récent" };
  try {
    if (verrou) await cfg.item("etude_tick", "etude_tick").replace({ id: "etude_tick", le: maintenantISO() }, { accessCondition: { type: "IfMatch", condition: verrou._etag } });
    else await cfg.items.create({ id: "etude_tick", le: maintenantISO() });
  } catch (e) { return { ok: true, saute: "tick concurrent" }; }
  const params = await lireParams(db);
  const C = db.container(C_ETUDES);
  const enCours = (await C.items.query("SELECT * FROM c WHERE c.type_doc = 'etude' AND c.statut IN ('ocr_en_cours','analyse_en_cours','preparation')").fetchAll()).resources;
  const bilan = { en_cours: enCours.length, avancees: 0, terminees: 0, pre_lancees: [], pre_ecartees: [] };
  for (const et of enCours) {
    try {
      if (et.statut === "preparation") {
        // Préparation coupée (délai de la requête) : reprise, 3 essais au plus.
        if (Date.now() - Date.parse(et.maj_le) < 180000) continue;
        et.essais_preparation = (et.essais_preparation || 0) + 1;
        if (et.essais_preparation > 3) { majStatut(et, "echec", "Échec : préparation du DCE interrompue 3 fois (DCE trop lourd ?)"); await C.items.upsert(et); continue; }
        const veille = await lireVeille(db, et.veilleId);
        const docs = await preparer(db, et, veille);
        if (docs.some((d) => d.lecture === "ocr")) await soumettreOcr(db, et, docs, params);
        else await soumettreAnalyse(db, et, docs.map((d) => ({ fichier: d.fichier, classe: d.classe, lecture: d.lecture, texte: d.texte, pages: d.pages, feuilles: d.feuilles || null })), params);
      } else {
        await avancer(db, et, params);
      }
      if (et.statut === "prete") bilan.terminees++;
      bilan.avancees++;
      await C.items.upsert(et);
    } catch (e) {
      context.log.error("etude tick " + et.id + " : " + e.message);
    }
  }
  // Pré-études automatiques : DCE prêt, score au-dessus du seuil, pas encore étudié sur CE DCE.
  if (params.pre_etude_active !== false && CL.client()) {
    const depuis = params.pre_etude_depuis || "2026-11-01T00:00:00Z";
    const cands = (await db.container("mp_veille_ao").items.query({ query: "SELECT * FROM c WHERE c.dce_status = 'ready' AND c.dce_uploaded_at >= @d", parameters: [{ name: "@d", value: depuis }] }).fetchAll()).resources;
    let aPurger = null;
    for (const v of cands.slice(0, 20)) {
      const etudesAo = await etudesDe(db, v.id);
      // Purge automatique : premier AO qui garde d'anciennes versions refusées (la dernière reste, voir etudesAPurgerAuto).
      if (!aPurger && MPEtude.etudesAPurgerAuto(etudesAo).purger.length) aPurger = v;
      // Une étude refusée (plafond) ou en échec répété sur CE DCE n'est pas relancée tant que rien n'a changé (clé du refus).
      const deja = MPEtude.motifDejaEtudie(etudesAo, v.dce_blob_name, cleRefusCourante(params));
      const el = MPEtude.eligiblePreEtude(v, params, deja);
      if (!el.ok) { bilan.pre_ecartees.push({ ref: v.reference_ao || "AO sans référence", motif: el.motif }); continue; }
      if (bilan.pre_lancees.length >= 2) { bilan.pre_ecartees.push({ ref: v.reference_ao, motif: "reporté au tick suivant (2 par tick)" }); continue; }
      const e = await lancer(db, v, "pre", "pré-étude automatique", params);
      bilan.pre_lancees.push({ ref: v.reference_ao, statut: e.statut, libelle: e.statut_libelle });
    }
    // Une tranche de purge par tick, seulement si aucune pré-étude n'a été lancée (le tick doit tenir sous 45 s). Archive + audit comme à la main.
    if (aPurger && !bilan.pre_lancees.length) {
      try { const p = await purgerRefusees(db, aPurger.id, true, "purge automatique (tick)", null, true); bilan.purge = { ref: aPurger.reference_ao, supprimes: p.supprimes, reste: p.reste, archive: p.archive, gardees: p.gardees.length }; }
      catch (e) { bilan.purge = { ref: aPurger.reference_ao, erreur: e.message }; context.log.error("purge automatique " + aPurger.id + " : " + e.message); }
    }
  }
  // Lecture IA restée « en attente » (l'appel du navigateur n'a pas abouti) : une version par tick, 2 min après le dépôt.
  try {
    const att = (await lireCoffre(db)).map((d) => ({ d, v: (d.versions || []).find((x) => x.analyse && x.analyse.etat === "en_attente" && Date.now() - Date.parse(x.analyse.le) > 120000) })).find((x) => x.v);
    if (att) bilan.lecture_coffre = { id: att.d.id, v: att.v.v, analyse: await analyserVersionCoffre(db, att.d, att.v.v, params, "lecture IA (tick)") };
  } catch (e) { context.log.error("lecture coffre tick : " + e.message); }
  // Rubrique « à traiter » et courrier au DG (DG 20/12/2026) : décidés ICI, déposés dans mp_courriers, envoyés par le passage de la veille (Graph).
  try {
    await detecterAdditifs(db, bilan);
    const at = await calculerATraiter(db, params);
    bilan.a_traiter = at.total;
    let journal = null;
    try { journal = (await cfg.item("coffre_alerte_journal", "coffre_alerte_journal").read()).resource; } catch (e) { journal = null; }
    journal = journal || { id: "coffre_alerte_journal", envoyes: {} };
    const courrier = MPEtude.courrierDG(at, journal);
    if (courrier) {
      const Cc = await conteneurFiches(db, C_COURRIERS);
      const le = maintenantISO(), id = "courrier_" + Date.now().toString(36);
      await Cc.items.upsert({ id, type_doc: "courrier", destinataire: "dg", sujet: courrier.sujet, texte: courrier.texte, html: courrier.html, cles: courrier.cles, cree_le: le, envoye_le: null });
      journal.envoyes = journal.envoyes || {};
      courrier.cles.forEach((k) => { journal.envoyes[k] = le.slice(0, 10); });
      ["_rid", "_self", "_etag", "_attachments", "_ts"].forEach((k) => { delete journal[k]; });
      await cfg.items.upsert(journal);
      bilan.courrier = { id, nouveaux: courrier.nb_nouveaux, sujet: courrier.sujet };
    }
  } catch (e) { context.log.error("à traiter / courrier DG : " + e.message); bilan.a_traiter_erreur = e.message; }
  return Object.assign({ ok: true }, bilan);
}

/* ---------- Purge des versions refusées (décision DG 01/12/2026) ----------
 * Dry-run par défaut : liste ce qui serait supprimé et ce qui est gardé, ne touche à rien.
 * apply : 1) archive JSON des documents et de la liste des blobs dans mp-etudes/archives/purge-refusees/ ;
 *         2) suppression des blobs de chaque version purgée ; 3) suppression des documents Cosmos ;
 *         4) document d'audit (type_doc « purge ») dans mp_etudes_ao. Si l'archive échoue, rien n'est supprimé.
 * L'API MP coupe à 45 s : chaque appel apply ne traite qu'une TRANCHE (PURGE_LOT) et rend « reste » ; l'appelant rappelle
 * jusqu'à termine = true (première application du 01/12 : 776 blobs en un appel → 500 à 45 s, rien de perdu, archive écrite). */
const PURGE_LOT = { documents: 40, blobs: 200, parallele: 16 };
async function purgerRefusees(db, veilleId, apply, par, cont, auto) {
  const veille = await lireVeille(db, veilleId);
  if (!veille) throw Object.assign(new Error("AO de la veille introuvable"), { status: 404 });
  const C = db.container(C_ETUDES);
  const sel = (auto ? MPEtude.etudesAPurgerAuto : MPEtude.etudesAPurger)(await etudesDe(db, veilleId));
  cont = cont || await conteneurBlob(B_ETUDES);
  const parDoc = [];
  for (const e of sel.purger) {
    const b = [];
    for await (const x of cont.listBlobsFlat({ prefix: e.id + "/" })) b.push({ nom: x.name, octets: (x.properties && x.properties.contentLength) || 0 });
    parDoc.push({ e, blobs: b });
  }
  const tous = parDoc.reduce((a, d) => a.concat(d.blobs), []);
  // Relecture : les versions gardées ont-elles toujours leurs fichiers ? Et quelles purges ont déjà eu lieu (audit + archive présente) ?
  for (const g of sel.gardees) { let n = 0; for await (const x of cont.listBlobsFlat({ prefix: g.id + "/" })) n++; g.blobs = n; }
  const audits = (await C.items.query({ query: "SELECT c.id, c.bilan FROM c WHERE c.veilleId = @v AND c.type_doc = 'purge' ORDER BY c.id", parameters: [{ name: "@v", value: veilleId }] }).fetchAll()).resources;
  const purges = [];
  for (const a of audits) {
    const b = a.bilan || {};
    purges.push({ le: b.le, par: b.par, archive: b.archive || null, archive_presente: b.archive ? await cont.getBlobClient(b.archive).exists() : null, supprimes: b.supprimes || null, reste: b.reste || null });
  }
  const bilan = { veilleId, ref: veille.reference_ao || null, apply: !!apply, auto: !!auto, a_purger: sel.purger.length, versions: sel.purger.map((e) => e.version),
    gardees: sel.gardees, blobs: tous.length, octets: tous.reduce((a, b) => a + b.octets, 0), purges_precedentes: purges, le: maintenantISO(), par };
  if (!apply || !sel.purger.length) return Object.assign(bilan, { termine: !sel.purger.length });
  // Tranche : documents dans l'ordre des versions, tant que les bornes ne sont pas dépassées (au moins un document).
  const tranche = [];
  let nb = 0;
  for (const d of parDoc) { if (tranche.length && (tranche.length >= PURGE_LOT.documents || nb + d.blobs.length > PURGE_LOT.blobs)) break; tranche.push(d); nb += d.blobs.length; }
  const docs = tranche.map((d) => d.e), blobs = tranche.reduce((a, d) => a.concat(d.blobs), []);
  const archive = "archives/purge-refusees/" + String(veilleId).replace(/[^A-Za-z0-9_-]/g, "_") + "-" + bilan.le.replace(/[:.]/g, "-") + ".json";
  await cont.getBlockBlobClient(archive).uploadData(Buffer.from(JSON.stringify({ bilan, tranche: { documents: docs.length, blobs: blobs.length }, documents: docs, blobs })), { blobHTTPHeaders: { blobContentType: "application/json" } });
  bilan.archive = archive;
  let supprBlobs = 0, supprDocs = 0;
  for (let i = 0; i < blobs.length; i += PURGE_LOT.parallele) {
    await Promise.all(blobs.slice(i, i + PURGE_LOT.parallele).map((b) => cont.deleteBlob(b.nom).then(() => { supprBlobs++; })));
  }
  for (const e of docs) { await C.item(e.id, veilleId).delete(); supprDocs++; }
  bilan.supprimes = { blobs: supprBlobs, documents: supprDocs };
  bilan.reste = { documents: sel.purger.length - supprDocs, blobs: tous.length - supprBlobs };
  bilan.termine = bilan.reste.documents === 0 && bilan.reste.blobs === 0;
  await C.items.create({ id: "purge_" + bilan.le.replace(/[:.]/g, "-"), veilleId, type_doc: "purge", bilan });
  return bilan;
}

/* ---------- Pièces générées ---------- */
async function societe(db) {
  try {
    const r = (await db.client.database("erp-db").container("gc_config").items.query("SELECT * FROM c WHERE c.id = 'societe_emettrice'").fetchAll()).resources;
    const s = r.find((x) => x.type === "societe_emettrice") || r[0] || {};
    const o = {}; ["raison_sociale", "forme_juridique", "capital_social", "ice", "if", "rc", "ville_rc", "patente", "cnss", "adresse", "cp", "ville", "tel", "email", "banque", "rib"].forEach((k) => { o[k] = s[k]; });
    return o;
  } catch (e) { return {}; }
}
async function outillage(db) {
  try { return (await db.client.database("erp-db").container("gc_outillage").items.query("SELECT c.categorie, c.designation, c.marque, c.modele, c.etat FROM c WHERE NOT IS_DEFINED(c.etat) OR c.etat != 'rebut'").fetchAll()).resources; }
  catch (e) { return []; }
}
/* Annuaire lu CHEZ RH, de serveur à serveur, à la demande (boîte MP message 016, 22/12/2026 : une seule voie pour l'annuaire) : prénom, nom, poste,
 * statut, et la clé stable de la personne (jamais affichée) qui rattache une certification. Rien n'est gardé. RH illisible : { illisible: raison }. */
async function annuaireRH() {
  let r; try { r = await DEPS.appelRH("mp-certifications", {}); } catch (e) { return { illisible: String((e && e.message) || "RH injoignable").slice(0, 120) }; }
  if (!r || r.status !== 200 || !r.body || !Array.isArray(r.body.personnes)) { const x = CRH.refusRH(r); return { illisible: x.refusee || x.illisible }; }
  return { personnes: r.body.personnes.filter((p) => p && /^[0-9a-f]{16}$/.test(String(p.cle || ""))).map((p) => ({ cle: p.cle, prenom: p.prenom || "", nom: p.nom || "", poste: p.poste || null, statut: p.statut === "actif" ? "actif" : "sorti" })) };
}
/* Personnel actif : l'annuaire de RH, personnes actives seulement ; « id » est la clé stable servie par RH. Annuaire illisible : erreur nommée. */
async function personnel(db) {
  const a = await annuaireRH();
  if (!a.personnes) throw new Error("annuaire illisible chez RH (" + a.illisible + ")");
  return a.personnes.filter((p) => p.statut === "actif").map((p) => ({ id: p.cle, nom: [p.prenom, p.nom].filter((x) => x).join(" ") || "nom non renseigné", poste: p.poste || "fonction non renseignée", matricule: null }))
    .sort((x, y) => (MPEtude.sansAccents(x.nom) < MPEtude.sansAccents(y.nom) ? -1 : 1));
}
/* Ancienne voie (lecture directe de la base), retirée le 22/12/2026 : conservée ici pour mémoire, plus appelée. */
async function personnelBaseRetire(db) {
  // Règle RH d'un salarié en activité (ni suspendu, ni parti, pas de date de sortie passée) : MPEtude.personnelActif, constat DG 03/12/2026.
  const r = await db.container("rh_personnel").items.query("SELECT c.id, c.nom, c.prenom, c.poste, c.matricule, c.statut, c.dateSortie FROM c").fetchAll();
  return MPEtude.personnelActif(r.resources, new Date().toISOString().slice(0, 10));
}
/* Personnel RH avec ses certifications actives (référentiel mp_certifications), état à la date de dépôt. */
function avecCertifications(personnes, certs, dateDepot, auj, jours) {
  return (personnes || []).map((p) => Object.assign({}, p, { certifications: MPEtude.certificationsDe(certs, p).map((c) => Object.assign({}, c, { etat: MPEtude.etatCertification(c, dateDepot, auj, jours) })) }));
}
async function personnelAvecCertifications(db, dateDepot) {
  return avecCertifications(await personnel(db), await lireFiches(db, C_CERTIFS), dateDepot, new Date().toISOString().slice(0, 10), (await lireParams(db)).coffre_rappel_jours);
}
/* Toutes les références de la société (référentiel + marchés MP), triées par proximité avec l'objet ; les 3 premières sont proposées. */
async function referencesPour(db, objet, coffre) {
  return MPEtude.proposerReferences(await lireFiches(db, C_REFERENCES), await marchesTous(db), objet || "", coffre, 3);
}
/* Choix validé (ancien format { ref, objet, maitre_ouvrage, montant } ou nouveau { id, client, marche_ref… }) → ligne complète avec l'attestation vivante. */
function choixReference(ch, toutes, coffre) {
  const p = toutes.find((x) => (ch.id && x.id === ch.id) || ((ch.marche_ref || ch.ref) && x.marche_ref && MPEtude.sansAccents(x.marche_ref) === MPEtude.sansAccents(ch.marche_ref || ch.ref)));
  if (p) return Object.assign({}, p);
  const a = MPEtude.attestationDe(coffre, ch.marche_ref || ch.ref, null);
  return { id: ch.id || null, source: ch.source || "choix", client: ch.client || ch.maitre_ouvrage || "client non renseigné", objet: ch.objet || "objet non renseigné", marche_ref: ch.marche_ref || ch.ref || null, annee: ch.annee || null, montant: ch.montant == null ? null : ch.montant, attestation: a.etat, attestation_coffre_id: a.coffreId };
}
function semainesDe(texte) {
  const t = MPEtude.sansAccents(texte);
  const m = t.match(/(\d+)\s*(?:\(\s*\w+\s*\)\s*)?(mois|semaines?|jours?)/);
  if (!m) return { semaines: 12, texte: "délai non lu : 12 semaines par défaut" };
  const n = parseInt(m[1], 10);
  return { semaines: m[2] === "mois" ? Math.round(n * 4.33) : (m[2].indexOf("semaine") === 0 ? n : Math.ceil(n / 7)), texte: m[0] };
}
async function contextePieces(db, etude) {
  const veille = await lireVeille(db, etude.veilleId);
  const fiche = await lireFiche(db, veille);
  const r = etude.resultat || {};
  const arts = (r.bordereau && r.bordereau.articles) || [];
  const faits = r.faits || {};
  const est = fiche && fiche.budget_estime != null ? fiche.budget_estime : (veille && veille.estimation_mo);
  const valid = etude.validations || {};
  const coffre = await lireCoffre(db);
  const auj = new Date().toISOString().slice(0, 10), dateDepot = fiche ? fiche.date_limite : null;
  const toutesRefs = await referencesPour(db, etude.objet, coffre);
  const refs = valid.references ? valid.references.choix.map((ch) => choixReference(ch, toutesRefs, coffre)) : toutesRefs.filter((p) => p.propose);
  const certs = await lireFiches(db, C_CERTIFS);
  let effectif = []; try { effectif = await personnel(db); } catch (e) { effectif = []; }
  const modeles = ((etude.dce && etude.dce.fichiers) || []).filter((f) => f.classe === "modele").map((f) => f.fichier.split("/").pop());
  const sd = (r.sous_detail || []).map((x) => x.num);
  const params = await lireParams(db), tvaTxt = faits.tva && faits.tva.valeur ? faits.tva.valeur : "";
  const clause = (k) => (r.clauses || []).find((c) => c.cle === k && !c.absent);
  const notesBordereau = [
    tvaTxt ? "Régime de TVA relevé : " + tvaTxt + (faits.tva.article ? " (" + faits.tva.article + ")" : "") : "Régime de TVA non relevé dans le dossier : 20 % appliqué, à vérifier.",
    clause("penalites") ? "Pénalités de retard : " + clause("penalites").valeur + (clause("penalites").article ? " (" + clause("penalites").article + ")" : "") : null,
    faits.caution_provisoire ? "Caution provisoire : " + faits.caution_provisoire.valeur + (faits.caution_provisoire.article ? " (" + faits.caution_provisoire.article + ")" : "") : null,
    clause("revision_prix") ? "Révision des prix : " + clause("revision_prix").valeur : null
  ].filter(Boolean);
  const lourds = arts.filter((a) => a.pa != null).sort((a, b) => b.pa * b.quantite - a.pa * a.quantite).slice(0, 10).map((a) => a.num);
  return {
    ref: etude.ref, objet: etude.objet, moa: etude.moa, societe: await societe(db), estimation: MPEtude.nombre(est), tva: /exon/i.test(tvaTxt) ? 0 : 0.2,
    marges: params.marges || MPEtude.MARGES_DEFAUT, coef_pa: params.coef_pa != null ? params.coef_pa : MPEtude.COEF_PA_DEFAUT, marques: r.marques || [], assomptions: r.assomptions || [], notesBordereau,
    articles: arts, totaux: MPEtude.totauxBordereau(arts, est), memoire: r.memoire || [], conformite: r.conformite || [],
    sousDetail: sd.length ? sd : lourds, sousDetailMotif: sd.length ? "Articles demandés par le RC." : "Le RC ne désigne pas d'articles : les 10 articles les plus lourds (PA × quantité) sont proposés.",
    modeleDce: modeles.join(", "), outillage: await outillage(db), personnel: avecCertifications(valid.moyens_humains ? valid.moyens_humains.choix : [], certs, dateDepot, auj, params.coffre_rappel_jours),
    personnelValide: !!valid.moyens_humains, effectif, references: refs, referencesToutes: toutesRefs, referencesValidees: !!valid.references,
    banque: (fiche && fiche.caution_prov && fiche.caution_prov.banque) || null, cautionMontant: MPEtude.nombre(faits.caution_provisoire && faits.caution_provisoire.valeur) || (fiche && fiche.caution_prov && fiche.caution_prov.montant) || null,
    dateLimite: fiche && fiche.date_limite ? MPEtude.dateFR(fiche.date_limite) + (fiche.heure_limite ? " à " + fiche.heure_limite : "") : (faits.date_limite ? faits.date_limite.valeur : null),
    delai: semainesDe(faits.delai_execution ? faits.delai_execution.valeur : ""), resultat: r, version: etude.version, type: etude.type, typeAo: etude.type_ao || null,
    etudeLe: (etude.terminee_le || etude.cree_le || "").slice(0, 10), dceLe: ((etude.dce && etude.dce.telecharge_le) || "").slice(0, 10),
    ecarts: MPEtude.ecartsFiche(faits, { date_limite: fiche ? fiche.date_limite : (veille && veille.date_limite), heure_limite: fiche ? fiche.heure_limite : (veille && veille.heure_limite), estimation: est }),
    eclaircissements: MPEtude.dateEclaircissements(fiche ? fiche.date_limite : (veille && veille.date_limite), faits.eclaircissements && faits.eclaircissements.valeur),
    coffre, fiche, veille
  };
}
const MIME = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", pdf: "application/pdf", zip: "application/zip" };
/* Pièces du DCE servies telles quelles (DG 06/12/2026) : type par extension, inconnu → octets bruts ; seuls PDF, images et texte s'affichent dans le navigateur. */
const MIME_DCE = Object.assign({ doc: "application/msword", xls: "application/vnd.ms-excel", xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12", txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", tif: "image/tiff", tiff: "image/tiff", dwg: "application/acad", dxf: "application/dxf", rtf: "application/rtf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", rar: "application/vnd.rar", "7z": "application/x-7z-compressed" }, MIME);
const INLINE_DCE = ["pdf", "jpg", "jpeg", "png", "gif", "txt"];
/* Réponse pour une pièce générée (DG 06/12/2026 : « ouvrir et vérifier un document rédigé ») : format=html → aperçu JSON d'une pièce Word
 * (415 nommé pour un autre format) ; inline=1 → PDF affiché par le navigateur ; sinon téléchargement. Pure : la gate l'exécute. */
function reponseFichier(q, buf, nom) {
  const ext = nom.split(".").pop().toLowerCase();
  if (q.format === "html") {
    const a = APERCU.apercuHtml(buf, ext);
    if (!a) return { json: [415, { error: "Aperçu indisponible pour un fichier ." + ext + " (" + nom + ") : ouvrir le fichier", ext, nom }] };
    return { json: [200, Object.assign({ nom, ext, octets: buf.length }, a)] };
  }
  const inline = q.inline === "1" && ext === "pdf";
  return { res: { status: 200, isRaw: true, body: buf, headers: { "Content-Type": MIME[ext] || "application/octet-stream", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": (inline ? "inline" : "attachment") + "; filename*=UTF-8''" + encodeURIComponent(nom), "Cache-Control": "no-store" } } };
}
const PIECES = {
  bordereau: { nom: "Bordereau des prix - detail estimatif.xlsx", dossier: "FINANCIER", gen: async (c) => (await SO.bordereauXlsx(c)).buffer },
  etude: { nom: "Etude AO.docx", dossier: null, gen: (c) => SO.etudeWord(c) },
  declaration_honneur: { nom: "Declaration sur l'honneur.docx", dossier: "ADMINISTRATIF", gen: (c) => SO.declarationHonneur(c) },
  acte_engagement: { nom: "Acte d'engagement.docx", dossier: "FINANCIER", gen: (c) => SO.acteEngagement(c) },
  memoire: { nom: "Note methodologique.docx", dossier: "TECHNIQUE", gen: (c) => SO.memoireWord(c) },
  planning: { nom: "Planning d'execution.pdf", dossier: "TECHNIQUE", gen: async (c) => (await SO.ganttPdf({ ref: c.ref, articles: c.articles, semaines: c.delai.semaines, delaiTexte: c.delai.texte })).buffer },
  moyens_materiels: { nom: "Moyens materiels.docx", dossier: "TECHNIQUE", gen: (c) => SO.moyensMateriels(c) },
  moyens_humains: { nom: "Moyens humains.docx", dossier: "TECHNIQUE", gen: (c) => SO.moyensHumains(c) },
  moyens_humains_techniques: { nom: "Moyens humains et techniques.docx", dossier: "TECHNIQUE", gen: (c) => SO.moyensHumainsTechniques(c) },
  conformite: { nom: "Tableau de conformite.docx", dossier: "TECHNIQUE", gen: (c) => SO.conformiteWord(c) },
  bordereau_references: { nom: "Bordereau des marques et references.docx", dossier: "TECHNIQUE", gen: (c) => SO.bordereauReferencesWord(c) },
  references: { nom: "References.docx", dossier: "TECHNIQUE", gen: (c) => SO.referencesWord(c) },
  sous_detail: { nom: "Sous-detail des prix.xlsx", dossier: "FINANCIER", gen: async (c) => (await SO.bordereauXlsx(c)).buffer },
  bordereau_prix: { nom: "Bordereau des prix - detail estimatif.xlsx", dossier: "FINANCIER", gen: async (c) => (await SO.bordereauXlsx(c)).buffer },
  caution_provisoire: { nom: "Demande de caution provisoire.docx", dossier: "ADMINISTRATIF", gen: (c) => SO.lettreCaution(c) }
};
async function dossierComplet(db, etude, c) {
  const reglesValidite = (await lireParams(db)).coffre_validite || {};
  const lignes = ((etude.resultat || {}).pieces || []).map((pc) => MPEtude.ligneDossier(pc, { coffre: c.coffre, dateDepot: c.fiche ? c.fiche.date_limite : null, aujourdhui: new Date().toISOString().slice(0, 10), validations: etude.validations, regles: reglesValidite }));
  const pieces = [], faits = {};
  const cont = blobSvc().getContainerClient(B_COFFRE);
  for (const l of lignes) {
    const g = PIECES[l.type];
    if (g && !faits[l.type]) {
      faits[l.type] = 1;
      pieces.push({ dossier: l.dossier, nom: g.nom, buffer: await g.gen(c) });
      l.fichier = g.nom;
    } else if (l.origine === "coffre" && l.coffreId) {
      const d = c.coffre.find((x) => x.id === l.coffreId), v = MPEtude.versionCourante(d);
      if (v && !faits["coffre_" + d.id]) {
        faits["coffre_" + d.id] = 1;
        pieces.push({ dossier: l.dossier, nom: (d.libelle || d.type) + " v" + v.v + "." + (v.ext || "pdf"), buffer: await cont.getBlobClient(v.blob).downloadToBuffer() });
        l.fichier = (d.libelle || d.type) + " v" + v.v + "." + (v.ext || "pdf");
      }
    } else if (g) l.fichier = g.nom;
  }
  // Liste de contrôle de dépôt (kit AO, DG 04/12/2026) : à la racine de tout dossier.
  pieces.push({ dossier: null, nom: "Liste de controle de depot.docx", buffer: await SO.checklistWord(c) });
  // Présentation de la société (coffre, DG 04/12/2026) : jointe à TOUT dossier, dans le dossier technique, sous son nom de fichier d'origine.
  const pres = MPEtude.documentPresentation(c.coffre), vPres = pres ? MPEtude.versionCourante(pres) : null;
  if (vPres && !faits["coffre_" + pres.id]) {
    faits["coffre_" + pres.id] = 1;
    const nomPres = (vPres.nom_fichier && /\.[a-z0-9]{2,5}$/i.test(vPres.nom_fichier) ? vPres.nom_fichier : (pres.libelle || "Presentation societe") + "." + (vPres.ext || "pdf")).replace(/[\\/:*?"<>|]/g, "-");
    pieces.push({ dossier: "TECHNIQUE", nom: nomPres, buffer: await cont.getBlobClient(vPres.blob).downloadToBuffer() });
    lignes.filter((l) => /^moyens_/.test(l.type)).forEach((l) => { l.fichier = (l.fichier ? l.fichier + " + " : "") + nomPres; });
  }
  // Références choisies : leur attestation de bonne exécution (coffre) est jointe ; personnel choisi : ses certificats scannés encore valides.
  const sur = (s) => String(s || "").replace(/[\\/:*?"<>|]/g, "-");
  const lRef = lignes.find((l) => l.type === "references"), lMh = lignes.find((l) => l.type === "moyens_humains" || l.type === "moyens_humains_techniques");
  let nbAtt = 0, nbCert = 0, nbCertExp = 0;
  if (lRef && (etude.validations || {}).references) for (const r of c.references || []) {
    const d = r.attestation_coffre_id ? c.coffre.find((x) => x.id === r.attestation_coffre_id) : null, v = d ? MPEtude.versionCourante(d) : null;
    if (!v || faits["coffre_" + d.id]) continue;
    faits["coffre_" + d.id] = 1; nbAtt++;
    pieces.push({ dossier: lRef.dossier, nom: "Attestation de bonne execution - " + sur(r.marche_ref || r.client) + "." + (v.ext || "pdf"), buffer: await cont.getBlobClient(v.blob).downloadToBuffer() });
  }
  if (lMh && (etude.validations || {}).moyens_humains) for (const p of c.personnel || []) for (const ct of p.certifications || []) {
    // Expirée (boîte MP 015) : jamais jointe sans la confirmation écrite et tracée du choix ; jointe, sa pièce porte la mention de l'expiration.
    const pc = faits["cert_" + ct.id] ? null : MPEtude.pieceCertificat(p, ct);
    if (!pc) continue;
    faits["cert_" + ct.id] = 1; nbCert++; if (pc.expiree) nbCertExp++;
    pieces.push({ dossier: lMh.dossier, nom: pc.nom, buffer: await cont.getBlobClient(ct.scan.blob).downloadToBuffer() });
  }
  // Attestations choisies chez RH (écran « Certifications du personnel ») : copiées dans le dossier, l'expirée porte sa mention dans son nom.
  let nbRh = 0, nbRhExp = 0;
  for (const j of ((etude.certifications_rh || {}).jointes || [])) {
    if (!j.blob || faits["rh_" + j.blob]) continue;
    faits["rh_" + j.blob] = 1; nbRh++; if (j.expiree) nbRhExp++;
    pieces.push({ dossier: lMh ? lMh.dossier : "TECHNIQUE", nom: MPEtude.nomPieceCertifRH(j), buffer: await DEPS.lireScanEtude(j.blob) });
  }
  if (lMh && nbRh) lMh.fichier = (lMh.fichier || "") + " + " + nbRh + " attestation(s) de certification lue(s) chez RH" + (nbRhExp ? " (dont " + nbRhExp + " expirée(s), mention portée sur la pièce)" : "");
  if (lRef && nbAtt) lRef.fichier = (lRef.fichier || "") + " + " + nbAtt + " attestation(s) de bonne exécution";
  if (lMh && nbCert) lMh.fichier = (lMh.fichier || "") + " + " + nbCert + " certificat(s) du personnel" + (nbCertExp ? " (dont " + nbCertExp + " expirée(s), jointe(s) sur confirmation écrite, mention portée sur la pièce)" : "");
  return SO.zipDossier({ ref: etude.ref, lignes, pieces });
}

/* ---------- Routeur ---------- */
/* ---------- Coffre : lecture des dates par l'IA (demande d'Imane 03/12/2026) ----------
 * Un document à la fois, par un appel Messages séparé (jamais dans les lots de l'étude : gate etude-coffre-hors-api). La lecture
 * remplit une date VIDE (source « ia ») et signale un écart sur une date saisie, sans jamais la remplacer. Plafond : celui d'une étude.
 * DEPS est remplaçable par la gate (etude-coffre-ia) pour exécuter ce chemin sans réseau. */
const DEPS = {
  lireTextes,
  /* Copie privée d'une pièce du DCE, faite au lancement de l'étude (preparer) : <etude>/dce/<chemin>. */
  lireFichierDce: async function (etude, fichier) { const cont = blobSvc().getContainerClient(B_ETUDES); return cont.getBlobClient(etude.id + "/dce/" + fichier).downloadToBuffer(); },
  archiverLot: async function (etude, lot, res) {
    try { const cont = await conteneurBlob(B_ETUDES); await cont.getBlockBlobClient(etude.id + "/lots/" + lot.id + ".json").uploadData(Buffer.from(JSON.stringify(res)), { blobHTTPHeaders: { blobContentType: "application/json" } }); }
    catch (e) { lot.archive_erreur = e.message; }
  },
  telecharger: (blob) => blobSvc().getContainerClient(B_COFFRE).getBlobClient(blob).downloadToBuffer(),
  appelRH: (action, query) => CRH.appelRHParDefaut(action, query),
  lireScanEtude: (blob) => blobSvc().getContainerClient(B_ETUDES).getBlobClient(blob).downloadToBuffer(),
  lire: (octets, mime, ctx, modele) => CIA.lire(octets, mime, ctx, modele),
  televerser: async (blob, octets, mime) => (await conteneurBlob(B_COFFRE)).getBlockBlobClient(blob).uploadData(octets, { blobHTTPHeaders: { blobContentType: mime } }),
  lireReference: (octets, mime, ctx, modele) => RIA.lire(octets, mime, ctx, modele)
};
/* Lecture IA d'une attestation (ou d'UNE page d'un lot) : { lecture, analyse }. Sans clé, IA coupée ou plafond : analyse nommée, lecture null.
 * `lot` = { page, pages, precedente } ajoute à la consigne le classement de la page (début / suite / vierge). */
async function lireAttestationIA(oct, ext, nomFichier, params, lot) {
  const le = maintenantISO(), mime = MPEtude.LISIBLE_IA[ext], modele = params.modele || CL.MODELE_DEFAUT, est = RIA.estimation(oct.length, ext, modele);
  let lecture = null, analyse;
  if (!CL.client()) analyse = { etat: "desactivee", le, motif: "clé de l'API non configurée : fiche à saisir à la main" };
  else if (params.coffre_analyse_ia === false) analyse = { etat: "desactivee", le, motif: "lecture par l'IA désactivée dans Paramètres" };
  else {
    const ctrl = MPEtude.controlePlafonds(est, 0, { plafond_etude_usd: params.plafond_etude_usd, plafond_mois_usd: params.plafond_mois_usd });
    if (!ctrl.ok) analyse = { etat: "refusee", le, motif: "lecture non envoyée : " + ctrl.motif, estimation_usd: est };
    else {
      try {
        const r = await DEPS.lireReference(oct, mime, Object.assign({ nom_fichier: nomFichier }, lot ? { lot } : {}), modele);
        const cout = MPEtude.coutUsd(r.usage, r.modele || modele);
        if (r.refus) analyse = { etat: "echec", le, motif: r.motif, cout_usd: cout, modele: r.modele || modele, estimation_usd: est };
        else { lecture = r.lecture; analyse = Object.assign({ etat: "lue", le, modele: r.modele || modele, cout_usd: cout, estimation_usd: est, usage: r.usage, texte: r.texte }, r.lecture); }
      } catch (e) { analyse = { etat: "echec", le, motif: "lecture impossible : " + e.message, estimation_usd: est }; }
    }
  }
  return { lecture, analyse };
}
/* Dépôt d'une attestation lue : 1) le document du coffre (type attestation_reference), 2) la fiche de référence « à confirmer » rattachée
 * par l'identifiant du document et par le n° de marché. o = { oct, ext, mime, nom_fichier, lecture, analyse, par, le, lot? }. */
async function enregistrerAttestation(db, o) {
  const le = o.le || maintenantISO(), lecture = o.lecture, analyse = o.analyse, champs = MPEtude.ficheDepuisLecture(lecture, o.nom_fichier);
  const docId = "coffre_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7), blob = docId + "/v1." + o.ext;
  await DEPS.televerser(blob, o.oct, o.mime);
  const doc = { id: docId, type: "attestation_reference", libelle: ("Attestation de bonne exécution — " + (lecture && lecture.client ? lecture.client : "client à confirmer") + (champs.marche_ref ? " (marché " + champs.marche_ref + ")" : "")).slice(0, 200), marche_ref: champs.marche_ref, cree_le: le, cree_par: o.par, origine: o.lot ? "scan_lot" : "scan_references",
    versions: [{ v: 1, blob, ext: o.ext, nom_fichier: String(o.nom_fichier || "").slice(0, 200), taille: o.oct.length, date_emission: lecture && lecture.date_attestation || null, date_validite: null, depose_le: le, depose_par: o.par, analyse: Object.assign({}, analyse, { type_detecte: "Attestation de bonne exécution" }) }] };
  if (doc.versions[0].date_emission) doc.versions[0].date_emission_source = "ia";
  if (o.lot) doc.lot = { id: o.lot.id, pages: o.lot.pages };
  await db.container(C_COFFRE).items.upsert(doc);
  const C = await conteneurFiches(db, C_REFERENCES);
  const r = MPEtude.creerFiche("reference", champs, "ref_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7), o.par, le, "scan");
  if (!r.ok) throw new Error("fiche impossible : " + r.erreur);
  r.fiche.a_confirmer = true; r.fiche.attestation_coffre_id = docId; r.fiche.lecture = Object.assign({ fichier: o.nom_fichier || null, manquants: champs.manquants }, o.lot ? { lot: { id: o.lot.id, pages: o.lot.pages } } : {}, analyse);
  r.fiche.historique.push({ le, par: o.par, action: "lecture_ia", etat: analyse.etat, motif: analyse.motif || null, cout_usd: analyse.cout_usd || null, confiance: lecture ? lecture.confiance : null });
  // Règle DG 04/12/2026 : lecture en confiance haute (client, objet, marché ou montant lus) → confirmée automatiquement, tracé.
  if (analyse.etat === "lue" && MPEtude.confirmationAutomatique(lecture)) {
    r.fiche.a_confirmer = false; r.fiche.confirmation = { le, par: o.par, mode: "automatique", motif: "lecture par l'IA en confiance haute (règle DG 04/12/2026)" };
    r.fiche.historique.push({ le, par: o.par, action: "confirmation", mode: "automatique", motif: r.fiche.confirmation.motif });
  }
  await C.items.create(r.fiche);
  return { fiche: rendu(r.fiche), document: rendu(doc), analyse };
}
/* Doublon au dépôt (doctrine §8) : le marché est déjà au référentiel → pas de seconde fiche. Le fichier devient une nouvelle version du document
 * du coffre de la fiche existante (sauf fichier strictement identique : nom et taille, journalisé sans dépôt), et la lecture complète les champs
 * vides de la fiche (jamais d'écrasement, modification journalisée). */
async function rattacherDoublon(db, existante, o) {
  const le = o.le || maintenantISO(), C = await conteneurFiches(db, C_REFERENCES);
  const rf = await C.item(existante.id, existante.id).read(); const fiche = rf && rf.resource; if (!fiche) return null;
  let doc = null;
  if (fiche.attestation_coffre_id) { try { const rd = await db.container(C_COFFRE).item(fiche.attestation_coffre_id, fiche.attestation_coffre_id).read(); doc = rd && rd.resource; } catch (e) { doc = null; } }
  let stocke = false, version = null;
  if (doc && !doc.archive) {
    const identique = (doc.versions || []).some((v) => v.nom_fichier === String(o.nom_fichier || "").slice(0, 200) && v.taille === o.oct.length);
    if (!identique) {
      const n = (doc.versions || []).length + 1, blob = doc.id + "/v" + n + "." + o.ext;
      await DEPS.televerser(blob, o.oct, o.mime);
      version = { v: n, blob, ext: o.ext, nom_fichier: String(o.nom_fichier || "").slice(0, 200), taille: o.oct.length, date_emission: o.lecture && o.lecture.date_attestation || null, date_validite: null, depose_le: le, depose_par: o.par, analyse: Object.assign({}, o.analyse, { type_detecte: "Attestation de bonne exécution", doublon_de: fiche.id }) };
      if (version.date_emission) version.date_emission_source = "ia";
      (doc.versions = doc.versions || []).push(version); stocke = true;
      await db.container(C_COFFRE).items.upsert(doc);
    }
  }
  const comp = MPEtude.complementsDoublon(fiche, o.lecture);
  if (comp) MPEtude.modifierFiche(fiche, comp, o.par, le);
  /* DG 04/12/2026 « toujours supprimer les doublons » : un marché = une fiche ; si l'attestation déposée est plus récente que celle déjà lue
   * (décompte définitif, avenant, réémission), la fiche prend son montant, sa date de fin et son année, les anciennes valeurs restent dans l'historique. */
  const maj = MPEtude.miseAJourDoublon(fiche, o.lecture);
  if (maj) { MPEtude.modifierFiche(fiche, maj.champs, o.par, le); fiche.lecture = Object.assign({}, fiche.lecture || {}, { date_attestation: maj.date_attestation, fichier_plus_recent: o.nom_fichier || null }); }
  const dh = (v) => v == null ? "non renseigné" : Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " DH";
  const montantLu = o.lecture && o.lecture.montant != null ? Number(o.lecture.montant) : null;
  const ecart = !maj && montantLu != null && fiche.montant != null && Math.round(montantLu) !== Math.round(Number(fiche.montant)) ? ", montant lu " + dh(montantLu) + " différent de la fiche (" + dh(fiche.montant) + ") : fiche gardée, attestation déposée pas plus récente" : "";
  const motif = "déjà au référentiel (" + (fiche.client || "") + (fiche.marche_ref ? ", marché " + fiche.marche_ref : "") + ") : " + (stocke ? "fichier rattaché comme version " + version.v + " de l'attestation" : (doc ? "fichier identique déjà au coffre, non redéposé" : "fiche sans attestation au coffre, fichier non déposé")) + (comp ? ", champs complétés : " + Object.keys(comp).join(", ") : "") + (maj ? ", attestation plus récente (" + MPEtude.dateFR(maj.date_attestation) + ") : fiche mise à jour (" + Object.keys(maj.champs).map((c) => c + " " + (c === "montant" ? dh(maj.anciens[c]) + " → " + dh(maj.champs[c]) : (maj.anciens[c] == null ? "non renseigné" : maj.anciens[c]) + " → " + maj.champs[c])).join(", ") + ")" : ecart);
  (fiche.historique = fiche.historique || []).push({ le, par: o.par, action: "doublon", fichier: o.nom_fichier || null, stocke, version: version ? version.v : null, complements: comp ? Object.keys(comp) : null, mise_a_jour: maj ? { champs: maj.champs, anciens: maj.anciens, date_attestation: maj.date_attestation } : null, montant_lu: montantLu, lot: o.lot ? o.lot : null });
  await C.items.upsert(fiche);
  return { doublon: true, motif, fiche: rendu(fiche), document: doc ? rendu(doc) : null, analyse: o.analyse };
}
async function refsActives(db) { return (await lireFiches(db, C_REFERENCES)).filter((r) => !r.archive); }
/* Scan d'UNE attestation de référence (DG 03/12/2026) : dépôt dans le coffre (type attestation_reference), lecture IA, fiche « à confirmer ».
 * Sans clé ou IA coupée : le document est déposé et la fiche créée vide (à saisir), avec le motif. Plafond : celui d'une étude. */
function octetsFichier(f) {
  const ext = TYPES_FICHIER[f.mime];
  if (!ext) throw Object.assign(new Error("Format refusé (PDF, JPEG ou PNG)"), { status: 400 });
  if (!MPEtude.LISIBLE_IA[ext]) throw Object.assign(new Error("L'IA ne lit que PDF, JPEG et PNG : fichier « " + (f.nom_fichier || ext) + " » à saisir à la main"), { status: 400 });
  const oct = Buffer.from(String(f.contenu || ""), "base64");
  if (!oct.length || oct.length > COFFRE_MAX_OCTETS) throw Object.assign(new Error("Fichier vide ou de plus de 15 Mo"), { status: 400 });
  return { ext, oct };
}
async function scannerAttestation(db, f, params, par) {
  const { ext, oct } = octetsFichier(f);
  const l = await lireAttestationIA(oct, ext, f.nom_fichier, params);
  const o = { oct, ext, mime: f.mime, nom_fichier: f.nom_fichier, lecture: l.lecture, analyse: l.analyse, par, le: l.analyse.le };
  const ex = l.lecture ? MPEtude.trouverDoublonReference(l.lecture, await refsActives(db)) : null;
  if (ex) { const r = await rattacherDoublon(db, ex, o); if (r) return r; }
  return enregistrerAttestation(db, o);
}

/* ---------- Lot scanné (DG 04/12/2026 : « toutes les attestations d'un coup dans le chargeur ») ----------
 * Un PDF, plusieurs attestations à la suite. Trois appels COURTS pilotés par l'écran (fonction SWA limitée à 45 s) :
 *   lot_ouvrir    dépôt de l'original (blob lots/<id>/original.pdf, conservé), nombre de pages, fiche de lot (mp_lots_scan) ;
 *   lot_page      lecture IA d'UNE page (extraite avec pdf-lib), classée début / suite / vierge, mémorisée dans la fiche de lot (rejouable) ;
 *   lot_assembler regroupement (MPEtude.grouperPagesLot), puis par paquets : un PDF par attestation dans le coffre + une fiche « à confirmer ».
 * Une page non lue fait une attestation à part, avec son motif ; une page vierge est écartée et nommée dans le bilan (doctrine §7). */
const C_LOTS = "mp_lots_scan";          // PK /id
const LOT_MAX_PAGES = 200, LOT_GROUPES_PAR_APPEL = 6;
function pagesLues(lot) { return Object.keys(lot.lectures || {}).map((k) => lot.lectures[k]); }
async function lotOuvrir(db, f, par) {
  if (TYPES_FICHIER[f.mime] !== "pdf") throw Object.assign(new Error("Un lot est un PDF sorti du chargeur ; une image ne contient qu'une attestation : la déposer sans la case « lot »"), { status: 400 });
  const { oct } = octetsFichier(f);
  let pages; try { pages = await LP.nombrePages(oct); } catch (e) { throw Object.assign(new Error("PDF illisible : " + e.message), { status: 400 }); }
  if (pages > LOT_MAX_PAGES) throw Object.assign(new Error("Lot de " + pages + " pages : " + LOT_MAX_PAGES + " au plus par passage, scanner en plusieurs lots"), { status: 400 });
  const le = maintenantISO(), id = "lot_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7), blob = "lots/" + id + "/original.pdf";
  await DEPS.televerser(blob, oct, "application/pdf");
  const lot = { id, type_doc: "lot_scan", fichier: String(f.nom_fichier || "").slice(0, 200), taille: oct.length, pages, blob, cree_le: le, cree_par: par, etat: "ouvert", lectures: {}, groupes: null, vierges: [], resultats: [], cout_usd: 0 };
  await (await conteneurFiches(db, C_LOTS)).items.create(lot);
  return { lot_id: id, pages, fichier: lot.fichier };
}
async function lotCharger(db, id) {
  const C = await conteneurFiches(db, C_LOTS);
  const r = await C.item(String(id || ""), String(id || "")).read();
  if (!r || !r.resource) throw Object.assign(new Error("Lot introuvable"), { status: 404 });
  return { C, lot: r.resource };
}
function bilanPage(lot, n) {
  const p = lot.lectures[n], g = MPEtude.grouperPagesLot(pagesLues(lot));
  return { lot_id: lot.id, page: n, pages: lot.pages, lues: Object.keys(lot.lectures).length, etat_page: p.analyse.etat, motif: p.analyse.motif || null, classe: p.lecture ? p.lecture.page : null,
    client: p.lecture ? p.lecture.client : null, attestations_detectees: g.groupes.length, cout_usd: lot.cout_usd };
}
async function lotPage(db, b, params, par) {
  const { C, lot } = await lotCharger(db, b.lot_id), n = parseInt(b.page, 10);
  if (!(n >= 1 && n <= lot.pages)) throw Object.assign(new Error("Page hors du lot (1 à " + lot.pages + ")"), { status: 400 });
  if (lot.lectures[n]) return bilanPage(lot, n);   // rejouable : une page déjà lue n'est pas renvoyée à l'IA
  const original = await DEPS.telecharger(lot.blob), oct = await LP.extrairePages(original, [n]);
  const avant = pagesLues(lot).filter((p) => p.n < n && p.lecture && p.lecture.client).sort((a, c) => c.n - a.n)[0];
  const precedente = avant ? [avant.lecture.client, avant.lecture.objet].filter((x) => x).join(" — ") : null;
  const l = await lireAttestationIA(oct, "pdf", lot.fichier, params, { page: n, pages: lot.pages, precedente });
  lot.lectures[n] = { n, lecture: l.lecture, analyse: l.analyse };
  lot.cout_usd = Math.round(((lot.cout_usd || 0) + (l.analyse.cout_usd || 0)) * 10000) / 10000;
  lot.etat = Object.keys(lot.lectures).length >= lot.pages ? "lu" : "ouvert";
  await C.items.upsert(lot);
  return bilanPage(lot, n);
}
function bilanLot(lot) {
  return { lot_id: lot.id, fichier: lot.fichier, pages: lot.pages, termine: lot.etat === "assemble", fait: (lot.groupes || []).filter((g) => g.fait).length, total: (lot.groupes || []).length, resultats: lot.resultats, vierges: lot.vierges, cout_usd: lot.cout_usd };
}
async function lotAssembler(db, b, par) {
  const { C, lot } = await lotCharger(db, b.lot_id);
  const manquantes = []; for (let i = 1; i <= lot.pages; i++) if (!lot.lectures[i]) manquantes.push(i);
  if (manquantes.length) throw Object.assign(new Error("Pages restantes à lire avant l'assemblage : " + manquantes.slice(0, 10).join(", ") + (manquantes.length > 10 ? "…" : "")), { status: 400 });
  if (!lot.groupes) { const g = MPEtude.grouperPagesLot(pagesLues(lot)); lot.groupes = g.groupes.map((x) => Object.assign({ fait: false }, x)); lot.vierges = g.vierges; }
  const aFaire = lot.groupes.filter((g) => !g.fait).slice(0, LOT_GROUPES_PAR_APPEL);
  if (aFaire.length) {
    const original = await DEPS.telecharger(lot.blob), le = maintenantISO();
    for (const g of aFaire) {
      const oct = await LP.extrairePages(original, g.pages), nom = lot.fichier + " (" + MPEtude.libellePages(g.pages) + ")";
      const analyse = g.lecture ? Object.assign({ etat: "lue", le, cout_usd: g.cout_usd, lot_pages: g.pages }, g.lecture) : { etat: g.etat, le, motif: g.motif, cout_usd: g.cout_usd, lot_pages: g.pages };
      const o = { oct, ext: "pdf", mime: "application/pdf", nom_fichier: nom, lecture: g.lecture, analyse, par, le, lot: { id: lot.id, pages: g.pages } };
      const ex = g.lecture ? MPEtude.trouverDoublonReference(g.lecture, await refsActives(db)) : null;
      let r = ex ? await rattacherDoublon(db, ex, o) : null;
      if (!r) r = await enregistrerAttestation(db, o);
      g.fait = true; g.fiche_id = r.fiche.id; g.coffre_id = r.document ? r.document.id : null;
      lot.resultats.push({ pages: g.pages, fiche_id: r.fiche.id, coffre_id: g.coffre_id, client: r.fiche.client, objet: r.fiche.objet, marche_ref: r.fiche.marche_ref, etat: analyse.etat, motif: r.doublon ? r.motif : (analyse.motif || null), confiance: g.lecture ? g.lecture.confiance : null, doublon: !!r.doublon, confirmee: !r.fiche.a_confirmer });
    }
  }
  lot.etat = lot.groupes.every((g) => g.fait) ? "assemble" : "assemblage";
  await C.items.upsert(lot);
  return bilanLot(lot);
}
async function analyserVersionCoffre(db, doc, numV, params, par) {
  const v = (doc.versions || []).find((x) => String(x.v) === String(numV));
  if (!v) throw Object.assign(new Error("Version introuvable"), { status: 404 });
  const le = maintenantISO(), typeL = MPEtude.libelleDe(MPEtude.COFFRE_TYPES, doc.type), mime = MPEtude.LISIBLE_IA[v.ext];
  if (!mime) v.analyse = { etat: "non_lisible", le, motif: "fichier " + (v.ext || "sans extension") + " : l'IA ne lit que PDF, JPEG et PNG, dates à saisir à la main" };
  else if (params.coffre_analyse_ia === false) v.analyse = { etat: "desactivee", le, motif: "lecture par l'IA désactivée dans Paramètres" };
  else {
    const modele = params.modele || CL.MODELE_DEFAUT;
    const est = CIA.estimation(v.taille || 0, v.ext, modele);
    const ctrl = MPEtude.controlePlafonds(est, 0, { plafond_etude_usd: params.plafond_etude_usd, plafond_mois_usd: params.plafond_mois_usd });
    if (!ctrl.ok) v.analyse = { etat: "refusee", le, motif: "lecture non envoyée : " + ctrl.motif, estimation_usd: est };
    else {
      try {
        const octets = await DEPS.telecharger(v.blob);
        const r = await DEPS.lire(octets, mime, { libelle: doc.libelle, typeLibelle: typeL }, modele);
        const cout = MPEtude.coutUsd(r.usage, r.modele || modele);
        if (r.refus) v.analyse = { etat: "echec", le, motif: r.motif, cout_usd: cout, modele: r.modele || modele, estimation_usd: est };
        else {
          const ap = MPEtude.appliquerLectureCoffre(v, r.lecture);
          v.analyse = Object.assign({ etat: "lue", le, modele: r.modele || modele, cout_usd: cout, estimation_usd: est, usage: r.usage, appliquees: ap.appliquees, propositions: ap.propositions, ecarts: ap.ecarts, texte: r.texte }, r.lecture);
          (doc.historique = doc.historique || []).push({ le, par: par || "lecture IA", action: "lecture_ia", version: v.v,
            changements: [], propositions: ap.propositions.map((k) => ({ champ: k, valeur: r.lecture[k] })), ecarts: ap.ecarts, cout_usd: cout });
        }
      } catch (e) { v.analyse = { etat: "echec", le, motif: "lecture impossible : " + e.message, estimation_usd: est }; }
    }
  }
  await db.container(C_COFFRE).items.upsert(doc);
  return v.analyse;
}

module.exports = async function routesEtude(fn, context, req, outils) {
  const { getDb, getAuthenticatedUser, getRoleFromDb } = outils;
  const db = getDb();
  const json = (status, body) => { context.res = { status, headers: { "Content-Type": "application/json" }, body }; };
  if (fn === "etudesTick") {
    try { json(200, await tick(db, context)); } catch (e) { context.log.error("etudesTick : " + e.message); json(500, { error: e.message }); }
    return true;
  }
  const user = getAuthenticatedUser(req);
  if (!user) { json(401, { error: "Non authentifié" }); return true; }
  const par = user.userDetails;
  try {
    if (fn === "etudes") {
      const veilleId = req.query && req.query.veilleId;
      if (req.query && req.query.quoi === "a_traiter") { json(200, await calculerATraiter(db, await lireParams(db))); return true; }
      if (!veilleId) {
        // Page « Études » (DG 02/12/2026) : toutes les études, une ligne par AO (dernière version), sans le détail des résultats.
        const docs = (await db.container(C_ETUDES).items.query("SELECT c.id, c.veilleId, c.aoId, c.version, c.type, c.statut, c.statut_libelle, c.ref, c.objet, c.moa, c.type_ao, c.cree_le, c.cree_par, c.soumise_le, c.terminee_le, c.maj_le, c.cout_usd, c.estimation_usd, c.dce.telecharge_le AS dce_telecharge_le FROM c WHERE c.type_doc = 'etude'").fetchAll()).resources;
        json(200, { etudes: MPEtude.listeEtudes(docs), mois: moisCourant(), conso_mois_usd: await consoMois(db, moisCourant()) });
        return true;
      }
      const veille = await lireVeille(db, veilleId);
      if (!veille) { json(404, { error: "AO de la veille introuvable" }); return true; }
      const etudes = await etudesDe(db, veilleId);
      const fiche = await lireFiche(db, veille);
      const coffre = await lireCoffre(db);
      const params = await lireParams(db);
      let extras = null;
      if (etudes[0] && etudes[0].statut === "prete") {
        const c = await contextePieces(db, etudes[0]);
        extras = { totaux: c.totaux, ecarts: c.ecarts, eclaircissements: c.eclaircissements, references: c.references, references_toutes: c.referencesToutes, delai: c.delai, sousDetail: c.sousDetail };
      }
      json(200, { veille: rendu(veille), fiche: fiche ? rendu(fiche) : null, courante: etudes[0] ? rendu(etudes[0]) : null, extras,
        versions: etudes.map((e) => ({ id: e.id, version: e.version, type: e.type, statut: e.statut, cree_le: e.cree_le, cree_par: e.cree_par, cout_usd: e.cout_usd, dce: e.dce ? e.dce.blob : null })),
        coffre, regles: params.coffre_validite || {}, cle_configuree: !!CL.client(), params: { marge_defaut: params.marge_defaut, plafond_etude_usd: params.plafond_etude_usd } });
      return true;
    }
    if (fn === "etudeLancer") {
      const b = req.body || {};
      const veille = await lireVeille(db, b.veilleId);
      if (!veille) { json(404, { error: "AO de la veille introuvable" }); return true; }
      if (veille.dce_status !== "ready" || !veille.dce_blob_name) { json(409, { error: "DCE non téléchargé : demander le DCE d'abord (bouton ⬇ de la veille)." }); return true; }
      if (!CL.client()) { json(503, { error: "Clé de l'étude d'AO non configurée côté API (" + CL.NOM_CLE + ")." }); return true; }
      const enCours = (await etudesDe(db, veille.id)).find((e) => ["preparation", "ocr_en_cours", "analyse_en_cours"].indexOf(e.statut) >= 0);
      if (enCours) { json(409, { error: "Une étude est déjà en cours (version " + enCours.version + ")." }); return true; }
      const e = await lancer(db, veille, b.type === "pre" ? "pre" : "complete", par, await lireParams(db));
      json(200, { etude: rendu(e) });
      return true;
    }
    if (fn === "etudeCompleter") {
      const b = req.body || {};
      const C = db.container(C_ETUDES);
      const e = (await C.item(b.etudeId, b.veilleId).read()).resource;
      if (!e || e.statut !== "prete" || e.type === "pre") { json(409, { error: "Étude introuvable ou pas prête : seule une étude complète prête se complète." }); return true; }
      const arts = (e.resultat && e.resultat.bordereau && e.resultat.bordereau.articles) || [];
      if (!arts.length) { json(409, { error: "Aucun article relevé : rien à compléter." }); return true; }
      /* Seuls les articles sans produit repartent (réponses coupées, ou étude antérieure au kit) ; les lignes déjà rendues sont gardées. */
      const manquants = arts.filter((a) => !a.marque && !a.reference);
      if (!manquants.length) { json(409, { error: "Tous les articles ont déjà une marque ou une référence (" + arts.length + ") : relancer l'étude pour les refaire." }); return true; }
      if (!CL.client()) { json(503, { error: "Clé de l'étude d'AO non configurée côté API (" + CL.NOM_CLE + ")." }); return true; }
      const textes = await DEPS.lireTextes(e);
      const ok = await soumettreConformite(db, e, textes, manquants, await lireParams(db));
      e.journal = (e.journal || []).concat([{ le: maintenantISO(), statut: e.statut, libelle: (ok ? "Complément demandé par " : "Complément refusé pour ") + par + (ok ? "" : " : " + e.conformite.refus) }]).slice(-40);
      await C.items.upsert(e);
      if (!ok) { json(409, { error: "Non envoyé : " + e.conformite.refus }); return true; }
      json(200, { etude: rendu(e) });
      return true;
    }
    /* Dialogue avec l'IA sur une étude prête (DG 05/12/2026). GET : fil ; POST { message } : un tour (appel synchrone, 40 s) ;
     * POST { action: "appliquer", index, choix } : applique les propositions cochées, journalisées dans resultat.modifications. */
    if (fn === "etudeDialogue") {
      const q = Object.assign({}, req.query || {}, req.body || {});
      const C = db.container(C_ETUDES);
      const e = (await C.item(q.etudeId, q.veilleId).read()).resource;
      if (!e) { json(404, { error: "Étude introuvable" }); return true; }
      const idD = "dialogue_" + e.id;
      let d = null; try { d = (await C.item(idD, e.veilleId).read()).resource; } catch (x) { d = null; }
      d = d || { id: idD, veilleId: e.veilleId, type_doc: "dialogue", etudeId: e.id, messages: [], cout_usd: 0, cree_le: maintenantISO() };
      if ((req.method || "GET").toUpperCase() === "GET") { json(200, { dialogue: rendu(d), modele: (await lireParams(db)).modele_dialogue || DLG.MODELE_DIALOGUE_DEFAUT }); return true; }
      if (e.statut !== "prete") { json(409, { error: "L'étude n'est pas prête (" + e.statut + ") : le dialogue s'ouvre sur une étude prête." }); return true; }
      const le = maintenantISO();
      if (q.action === "appliquer") {
        const msg = (d.messages || [])[q.index];
        if (!msg || msg.role !== "ia" || !(msg.propositions || []).length) { json(400, { error: "Aucune proposition à cet index" }); return true; }
        const choix = Array.isArray(q.choix) ? q.choix.map(Number) : [];
        const retenues = msg.propositions.filter((p, i) => choix.indexOf(i) >= 0);
        if (!retenues.length) { json(400, { error: "Aucune modification cochée" }); return true; }
        const res = MPEtude.appliquerModifications(e.resultat, retenues, par, le);
        msg.appliquees = (msg.appliquees || []).concat(res.appliquees.map((a) => ({ le, par, type: a.type, num: a.num, cle: a.cle, detail: a.detail })));
        msg.ecartees = (msg.ecartees || []).concat(res.ecartees);
        e.maj_le = le; e.journal = (e.journal || []).concat([{ le, statut: e.statut, libelle: res.appliquees.length + " modification(s) appliquée(s) par " + par + " depuis le dialogue" + (res.ecartees.length ? ", " + res.ecartees.length + " écartée(s)" : "") }]).slice(-40);
        await C.items.upsert(e); await C.items.upsert(d);
        json(200, { dialogue: rendu(d), appliquees: res.appliquees, ecartees: res.ecartees });
        return true;
      }
      const message = String(q.message || "").replace(/^\s+|\s+$/g, "").slice(0, 4000);
      if (!message) { json(400, { error: "Message vide" }); return true; }
      if (!CL.client()) { json(503, { error: "Clé de l'étude d'AO non configurée côté API (" + CL.NOM_CLE + ")." }); return true; }
      const params = await lireParams(db), modele = params.modele_dialogue || DLG.MODELE_DIALOGUE_DEFAUT;
      // Totaux comme dans contextePieces (estimation de la fiche, sinon de la veille), sans lire coffre, références ni personnel : le tour doit tenir en 45 s.
      const veilleD = await lireVeille(db, e.veilleId), ficheD = await lireFiche(db, veilleD), artsD = (e.resultat && e.resultat.bordereau && e.resultat.bordereau.articles) || [];
      const extras = { totaux: MPEtude.totauxBordereau(artsD, ficheD && ficheD.budget_estime != null ? ficheD.budget_estime : (veilleD && veilleD.estimation_mo)),
        pieces: Object.keys(PIECES).map((k) => ({ type: k, nom: PIECES[k].nom, dossier: PIECES[k].dossier })) };
      // Contexte large (DG 06/12/2026) : texte des documents du DCE jusqu'au budget, le reste lisible par l'outil lire_document.
      let textesD = [], textesMotif = null;
      try { textesD = await DEPS.lireTextes(e); } catch (x) { textesMotif = x.message; }
      const budgetDocs = params.dialogue_documents_chars != null ? +params.dialogue_documents_chars : PARAMS_DEFAUT.dialogue_documents_chars;
      extras.documents = textesMotif ? { texte: "DOCUMENTS DU DCE : textes indisponibles (" + textesMotif + ")", inclus: [], exclus: [], caracteres: 0 } : MPEtude.documentsDialogue(textesD, budgetDocs);
      const lireDocument = (inp) => {
        const voulu = String((inp || {}).fichier || ""), nomBas = voulu.split("/").pop().toLowerCase();
        const doc = textesD.find((t) => t.fichier === voulu) || textesD.find((t) => t.fichier.split("/").pop().toLowerCase() === nomBas);
        if (!doc) return { fichier: voulu, pages: null, texte: "Fichier absent du DCE de cette étude : " + (voulu || "(aucun nom)") + ". Fichiers disponibles : " + textesD.map((t) => t.fichier).join(" ; ").slice(0, 3000), coupe: false, motif: "fichier absent" };
        return Object.assign({ fichier: doc.fichier }, MPEtude.extraitDocument(doc, { page_debut: inp.page_debut, page_fin: inp.page_fin, recherche: inp.recherche, max: DLG.LECTURE_MAX_CARACTERES }));
      };
      const ctxTexte = MPEtude.contexteDialogue(e, extras, message);
      const est = MPEtude.estimerCout(ctxTexte.caracteres + message.length + (d.messages || []).slice(-DLG.TOURS_HISTORIQUE * 2).reduce((n, m) => n + (m.texte || "").length, 0), DLG.SORTIE_DIALOGUE, modele, false);
      const pl = MPEtude.controlePlafonds(est + (e.cout_usd || 0), await consoMois(db, moisCourant()) - (e.cout_usd || 0), params);
      if (!pl.ok) { json(409, { error: "Tour non envoyé : " + pl.motif }); return true; }
      d.messages.push({ role: "utilisateur", texte: message, par, le });
      let rep;
      try {
        const t = await DLG.tourDialogue(CL.client(), { modele, contexte: ctxTexte.texte, details: ctxTexte.details, historique: d.messages.slice(0, -1), message, lireDocument });
        rep = { role: "ia", texte: t.texte, propositions: t.propositions, modele: t.modele, cout_usd: t.cout_usd, usage: t.usage, arret: t.arret, contexte: { caracteres: ctxTexte.caracteres, articles: ctxTexte.articles, detailles: ctxTexte.detailles, cache_lu: (t.usage || {}).cache_read_input_tokens || 0, cache_ecrit: (t.usage || {}).cache_creation_input_tokens || 0 }, le: maintenantISO() };
        if (t.arret === "max_tokens") rep.coupe = true;
        if ((t.lectures || []).length) rep.lectures = t.lectures;
        rep.contexte.documents_inclus = extras.documents.inclus.length; rep.contexte.documents_caracteres = extras.documents.caracteres || 0; rep.contexte.appels = t.appels || 1;
        // Documents à ouvrir (DG 06/12/2026) : seuls ceux qui existent ; les autres sont écartés avec motif.
        const vd = DLG.validerDocuments(t.documents, e, extras.pieces);
        if (vd.documents.length) rep.documents = vd.documents;
        if (vd.ecartes.length) rep.documents_ecartes = vd.ecartes;
      } catch (x) {
        const delai = /abort|timeout|timed out/i.test(String(x && (x.name + " " + x.message)));
        rep = { role: "ia", etat: "echec", texte: null, motif: delai ? "Pas de réponse en 40 s (limite de l'API MP) : poser une question plus courte ou viser moins d'articles" : "Appel impossible : " + (x && x.message), modele, cout_usd: 0, le: maintenantISO() };
      }
      d.messages.push(rep); d.cout_usd = Math.round(((d.cout_usd || 0) + (rep.cout_usd || 0)) * 10000) / 10000; d.maj_le = rep.le;
      if (rep.cout_usd) { e.cout_usd = Math.round(((e.cout_usd || 0) + rep.cout_usd) * 10000) / 10000; e.cout_dialogue_usd = Math.round(((e.cout_dialogue_usd || 0) + rep.cout_usd) * 10000) / 10000; await C.items.upsert(e); }
      await C.items.upsert(d);
      json(200, { dialogue: rendu(d) });
      return true;
    }
    if (fn === "etudeValider") {
      const b = req.body || {};
      if (["moyens_humains", "references"].indexOf(b.quoi) < 0 || !Array.isArray(b.choix)) { json(400, { error: "quoi / choix invalides" }); return true; }
      const C = db.container(C_ETUDES);
      const e = (await C.item(b.etudeId, b.veilleId).read()).resource;
      if (!e) { json(404, { error: "Étude introuvable" }); return true; }
      e.validations = e.validations || {};
      let choixValide = b.choix.slice(0, 60);
      if (b.quoi === "moyens_humains") {
        let dateDepot = null; try { const f = await lireFiche(db, await lireVeille(db, e.veilleId)); dateDepot = f ? f.date_limite : null; } catch (x) { dateDepot = null; }
        const v = MPEtude.validerChoixMoyensHumains(choixValide, await personnelAvecCertifications(db, dateDepot));
        if (!v.ok) { json(409, { error: "Choix non enregistré : " + v.erreurs.join(" ; "), erreurs: v.erreurs }); return true; }
        const quand = maintenantISO();
        choixValide = v.choix.map((p) => p.confirmations ? Object.assign({}, p, { confirmations: p.confirmations.map((c) => Object.assign({}, c, { par, le: quand })) }) : p);
      }
      e.validations[b.quoi] = { choix: choixValide, par, le: maintenantISO() };
      await C.items.upsert(e);
      json(200, { ok: true, validations: e.validations });
      return true;
    }
    /* « Importer des certificats » (boîte MP messages 015-016, 22/12/2026) : etude/certifs-import.js. Droits : ceux de la page, toute personne connectée. */
    if (fn === "certificationsImport") {
      const CLOT = await conteneurFiches(db, C_LOTS), CCERT = await conteneurFiches(db, C_CERTIFS);
      const r = await CIMP.traiter(req, {
        par, maintenant: maintenantISO, nouvelId: (p) => p + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7), params: () => lireParams(db),
        lots: { lire: async (id) => { try { return (await CLOT.item(id, id).read()).resource || null; } catch (x) { return null; } }, creer: (l) => CLOT.items.create(l), ecrire: (l) => CLOT.items.upsert(l),
          lister: async () => (await CLOT.items.query("SELECT * FROM c WHERE c.type_doc = 'lot_certificats'").fetchAll()).resources },
        blobs: { ecrire: (nom, oct, mime) => DEPS.televerser(nom, oct, mime), lire: (nom) => DEPS.telecharger(nom) },
        pdf: LP, lire: (oct, mime) => OCRC.lirePageCertificat(oct, mime), lectureDisponible: () => OCRC.disponible(), annuaire: annuaireRH,
        certifications: { lister: () => lireFiches(db, C_CERTIFS), creer: (f) => CCERT.items.create(f) }
      });
      if (r.binaire) context.res = { status: 200, isRaw: true, body: r.binaire.octets, headers: { "Content-Type": r.binaire.mime, "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline; filename=\"" + r.binaire.nom + "\"", "Cache-Control": "no-store" } };
      else { json(r.status, r.body); context.res.headers["Cache-Control"] = "no-store"; }
      return true;
    }
    if (fn === "etudeFichier") {
      const q = req.query || {};
      const C = db.container(C_ETUDES);
      const e = (await C.item(q.id, q.veilleId).read()).resource;
      /* Pièce du DCE (DG 06/12/2026 : « quand je fais l'étude je ne trouve pas les fichiers du dossier d'appel d'offres pour vérifier le CPS ») :
       * la copie privée faite au lancement de l'étude, servie telle quelle, quel que soit le statut de l'étude. Seul un fichier listé dans etude.dce.fichiers
       * est servi (aucun chemin libre). PDF, images et texte s'affichent dans le navigateur (inline : « #page=N » ouvre la page citée) ; le reste se télécharge. */
      if (q.quoi === "dce") {
        if (!e || !e.dce) { json(404, { error: "Étude introuvable ou DCE pas encore déplié par l'étude" }); return true; }
        const f = (e.dce.fichiers || []).find((x) => x.fichier === q.fichier);
        if (!f) { json(404, { error: "Fichier absent du DCE de cette étude : " + String(q.fichier || "(aucun nom)").slice(0, 200) }); return true; }
        let octets;
        try { octets = await DEPS.lireFichierDce(e, f.fichier); }
        catch (x) { json(404, { error: "Copie du fichier introuvable dans le stockage de l'étude (" + f.fichier + ") : " + x.message }); return true; }
        /* Nom servi au navigateur : redressé si la copie a été listée avec l'ancien décodage (le chemin de stockage, lui, reste tel quel). */
        const nomDce = MPEtude.nomFichierLisible(f.fichier).split("/").pop(), extDce = (nomDce.toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || "";
        context.res = { status: 200, isRaw: true, body: octets, headers: { "Content-Type": MIME_DCE[extDce] || "application/octet-stream", "X-Content-Type-Options": "nosniff",
          "Content-Disposition": (INLINE_DCE.indexOf(extDce) >= 0 ? "inline" : "attachment") + "; filename*=UTF-8''" + encodeURIComponent(nomDce), "Cache-Control": "no-store" } };
        return true;
      }
      if (!e || e.statut !== "prete") { json(404, { error: "Étude introuvable ou pas encore prête" }); return true; }
      const c = await contextePieces(db, e);
      let buf, nom;
      if (q.quoi === "dossier") { buf = await dossierComplet(db, e, c); nom = "Dossier de reponse - AO " + String(e.ref || "").replace(/[\\/:*?"<>|]/g, "-") + ".zip"; }
      else if (q.quoi === "personnel") { const dd = c.fiche ? MPEtude.dateISO(c.fiche.date_limite) : null; json(200, { personnel: await personnelAvecCertifications(db, dd), base: dd ? "depot" : "jour", date_reference: dd || new Date().toISOString().slice(0, 10) }); return true; }
      else if (PIECES[q.quoi]) { buf = await PIECES[q.quoi].gen(c); nom = PIECES[q.quoi].nom; }
      else { json(400, { error: "Pièce inconnue" }); return true; }
      const rep = reponseFichier(q, buf, nom);
      if (rep.json) json(rep.json[0], rep.json[1]); else context.res = rep.res;
      return true;
    }
    if (fn === "etudePurger") {
      if ((req.method || "GET").toUpperCase() !== "POST") { json(405, { error: "POST attendu" }); return true; }
      const role = await getRoleFromDb(par);
      if (role !== "dg") { json(403, { error: "Purge des versions refusées : réservée au DG." }); return true; }
      const b = req.body || {};
      if (!b.veilleId) { json(400, { error: "veilleId manquant" }); return true; }
      try { json(200, await purgerRefusees(db, b.veilleId, b.apply === true, par)); }
      catch (e) { json(e.status || 500, { error: e.message }); }
      return true;
    }
    if (fn === "etudeParams") {
      const params = await lireParams(db);
      if ((req.method || "GET").toUpperCase() === "POST") {
        const role = await getRoleFromDb(par);
        if (role !== "dg") { json(403, { error: "Paramètres de l'étude d'AO : réservés au DG." }); return true; }
        const b = req.body || {};
        const num = (v, min, max) => { const n = Number(v); return isFinite(n) && n >= min && n <= max ? n : null; };
        const maj = Object.assign({}, params);
        if (b.seuil_pre_etude != null) { const n = num(b.seuil_pre_etude, 0, 100); if (n == null) { json(400, { error: "Seuil entre 0 et 100" }); return true; } maj.seuil_pre_etude = n; }
        if (b.plafond_etude_usd != null) { const n = num(b.plafond_etude_usd, 0, 50); if (n == null) { json(400, { error: "Plafond par étude entre 0 et 50 USD" }); return true; } maj.plafond_etude_usd = n; }
        if (b.plafond_mois_usd != null) { const n = num(b.plafond_mois_usd, 0, 1000); if (n == null) { json(400, { error: "Plafond mensuel entre 0 et 1000 USD" }); return true; } maj.plafond_mois_usd = n; }
        if (typeof b.pre_etude_active === "boolean") maj.pre_etude_active = b.pre_etude_active;
        /* Kit AO (DG 04/12/2026) : marges par catégorie (0 à 100 %) et coefficient PA (0,3 à 1,5). */
        if (b.marges && typeof b.marges === "object") { const m = {}; for (const k of ["active", "passive", "service"]) { const n = num(b.marges[k], 0, 1); if (n == null) { json(400, { error: "Marge « " + k + " » entre 0 et 100 %" }); return true; } m[k] = n; } maj.marges = m; }
        if (b.coef_pa != null && b.coef_pa !== "") { const n = num(b.coef_pa, 0.3, 1.5); if (n == null) { json(400, { error: "Coefficient PA entre 0,3 et 1,5" }); return true; } maj.coef_pa = n; }
        for (const [cle, min, max, lib] of [["certificats_seuil_lecture_sure", 50, 100, "Seuil de lecture sûre entre 50 et 100"], ["certificats_lot_max_fichiers", 1, 50, "Fichiers par lot entre 1 et 50"], ["certificats_fichier_max_mo", 1, 15, "Taille d'un fichier entre 1 et 15 Mo"]]) {
          if (b[cle] != null && b[cle] !== "") { const n = num(b[cle], min, max); if (n == null) { json(400, { error: lib }); return true; } maj[cle] = Math.round(n); }
        }
        if (b.cockpit_jours != null && b.cockpit_jours !== "") { const nc = num(b.cockpit_jours, 1, 60); if (nc == null) { json(400, { error: "Fenêtre des échéances du cockpit entre 1 et 60 jours" }); return true; } maj.cockpit_jours = Math.round(nc); }
        if (b.coffre_rappel_jours != null && b.coffre_rappel_jours !== "") { const n = num(b.coffre_rappel_jours, 1, 365); if (n == null) { json(400, { error: "Rappel de renouvellement entre 1 et 365 jours" }); return true; } maj.coffre_rappel_jours = Math.round(n); }
        if (Array.isArray(b.coffre_rappels_suivants)) {
          const s = MPEtude.seuilsSaisis(b.coffre_rappels_suivants, 0, 365);
          if (!s) { json(400, { error: "Rappels d'expiration d'un document : des nombres entiers de jours entre 0 et 365, séparés par des virgules" }); return true; }
          maj.coffre_rappels_suivants = s;
        }
        if (typeof b.coffre_analyse_ia === "boolean") maj.coffre_analyse_ia = b.coffre_analyse_ia;
        /* DG 20/12/2026 : règle de validité par type (document | duree + jours | sans_expiration ; vide = à renseigner) et seuils des rappels J-x. */
        if (b.coffre_validite && typeof b.coffre_validite === "object") {
          const reg = {};
          for (const t of Object.keys(b.coffre_validite)) {
            const r = b.coffre_validite[t] || {};
            if (!MPEtude.COFFRE_TYPES.some((x) => x.cle === t)) { json(400, { error: "Type de document inconnu : " + t }); return true; }
            if (!r.regle) continue;
            if (!MPEtude.COFFRE_REGLES.some((x) => x.cle === r.regle)) { json(400, { error: "Règle de validité inconnue pour « " + t + " »" }); return true; }
            if (r.regle === "duree") { const n = num(r.jours, 1, 3650); if (n == null) { json(400, { error: "Durée de validité de « " + MPEtude.libelleDe(MPEtude.COFFRE_TYPES, t) + " » entre 1 et 3650 jours" }); return true; } reg[t] = { regle: "duree", jours: Math.round(n) }; }
            else reg[t] = { regle: r.regle };
          }
          maj.coffre_validite = reg;
        }
        if (Array.isArray(b.rappels_ao_jours)) {
          const s = b.rappels_ao_jours.map((x) => num(x, 0, 60)).filter((x) => x != null).map(Math.round);
          if (!s.length) { json(400, { error: "Rappels d'échéance : au moins un seuil entre 0 et 60 jours" }); return true; }
          maj.rappels_ao_jours = s.filter((x, i) => s.indexOf(x) === i).sort((a, c) => c - a);
        }
        maj.maj_le = maintenantISO(); maj.maj_par = par;
        delete maj._rid; delete maj._self; delete maj._etag; delete maj._attachments; delete maj._ts;
        await db.container(C_CONFIG).items.upsert(maj);
        json(200, { params: maj, conso_mois_usd: await consoMois(db, moisCourant()) });
        return true;
      }
      const mois = moisCourant();
      const liste = (await db.container(C_ETUDES).items.query({ query: "SELECT c.ref, c.type, c.version, c.cout_usd, c.usage, c.statut, c.soumise_le, c.duree_s FROM c WHERE c.type_doc = 'etude' AND STARTSWITH(c.soumise_le, @m)", parameters: [{ name: "@m", value: mois }] }).fetchAll()).resources;
      const sc = (await db.container("mp_veille_ao").items.query("SELECT VALUE c.score FROM c WHERE IS_DEFINED(c.score)").fetchAll()).resources;
      json(200, { params, conso_mois_usd: liste.reduce((a, x) => a + (x.cout_usd || 0), 0), etudes_mois: liste, mois, cle_configuree: !!CL.client(), scores: sc });
      return true;
    }
    if (fn === "coffre") {
      const C = db.container(C_COFFRE);
      const paramsCoffre = await lireParams(db);
      if ((req.method || "GET").toUpperCase() === "GET") { json(200, { documents: await lireCoffre(db), types: MPEtude.COFFRE_TYPES, regles: paramsCoffre.coffre_validite || {}, rappel_jours: paramsCoffre.coffre_rappel_jours, analyse_ia: paramsCoffre.coffre_analyse_ia !== false && !!CL.client() }); return true; }
      const b = req.body || {};
      const ext = TYPES_FICHIER[b.mime];
      if (!ext) { json(400, { error: "Format refusé (PDF, JPEG, PNG ou Word)" }); return true; }
      if (!MPEtude.COFFRE_TYPES.some((t) => t.cle === b.type)) { json(400, { error: "Type de document inconnu" }); return true; }
      const oct = Buffer.from(String(b.contenu || ""), "base64");
      if (!oct.length || oct.length > COFFRE_MAX_OCTETS) { json(400, { error: "Fichier vide ou de plus de 15 Mo" }); return true; }
      if (b.date_validite && !MPEtude.dateISO(b.date_validite)) { json(400, { error: "Date de validité illisible" }); return true; }
      let doc = null;
      if (b.id) { try { doc = (await C.item(b.id, b.id).read()).resource; } catch (e) { doc = null; } if (!doc) { json(404, { error: "Document introuvable" }); return true; } }
      else doc = { id: "coffre_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7), type: b.type, libelle: String(b.libelle || "").slice(0, 200) || MPEtude.libelleDe(MPEtude.COFFRE_TYPES, b.type), marche_ref: b.marche_ref || null, versions: [], cree_le: maintenantISO(), cree_par: par };
      const v = (doc.versions.length ? doc.versions[doc.versions.length - 1].v : 0) + 1;
      const blob = doc.id + "/v" + v + "." + ext;
      await (await conteneurBlob(B_COFFRE)).getBlockBlobClient(blob).uploadData(oct, { blobHTTPHeaders: { blobContentType: b.mime } });
      const version = { v, blob, ext, nom_fichier: String(b.nom_fichier || "").slice(0, 200), taille: oct.length, date_emission: MPEtude.dateISO(b.date_emission), date_validite: MPEtude.dateISO(b.date_validite), depose_le: maintenantISO(), depose_par: par };
      if (version.date_emission) version.date_emission_source = "saisie";
      if (version.date_validite) version.date_validite_source = "saisie";
      if (b.emetteur) { version.emetteur = String(b.emetteur).trim().slice(0, 200) || null; if (version.emetteur) version.emetteur_source = "saisie"; }
      // Lecture des dates par l'IA : marquée « en attente », lancée par le navigateur (POST coffre-analyser) ou par le tick 2 min plus tard.
      const analyseIa = paramsCoffre.coffre_analyse_ia !== false && !!CL.client() && !!MPEtude.LISIBLE_IA[ext];
      if (analyseIa) version.analyse = { etat: "en_attente", le: maintenantISO() };
      doc.versions.push(version);
      await C.items.upsert(doc);
      json(200, { document: rendu(doc), analyse_ia: analyseIa });
      return true;
    }
    if (fn === "coffreModifier") {
      if ((req.method || "GET").toUpperCase() !== "POST") { json(405, { error: "POST attendu" }); return true; }
      const b = req.body || {};
      if (!b.id) { json(400, { error: "id manquant" }); return true; }
      const C = db.container(C_COFFRE);
      let doc = null; try { doc = (await C.item(b.id, b.id).read()).resource; } catch (e) { doc = null; }
      if (!doc) { json(404, { error: "Document introuvable" }); return true; }
      const le = maintenantISO(); let r;
      if (b.action === "annuler") r = MPEtude.annulerDocCoffre(doc, b.motif, par, le);
      else if (b.action === "retablir") r = MPEtude.retablirDocCoffre(doc, par, le);
      else if (b.action === "annuler_version") r = MPEtude.annulerVersionCoffre(doc, b.v, b.motif, par, le);
      else if (b.action === "garder_saisie") r = MPEtude.garderSaisieCoffre(doc, b.v, par, le);
      else if (b.action === "confirmer_ia") r = MPEtude.confirmerLectureCoffre(doc, b.v, Array.isArray(b.champs) ? b.champs : (b.champ ? [b.champ] : null), par, le);
      else if (b.action === "modifier" || !b.action) r = MPEtude.modifierDocCoffre(doc, b, par, le);
      else r = { ok: false, erreur: "Action inconnue : " + b.action };
      if (!r.ok) { json(400, { error: r.erreur }); return true; }
      await C.items.upsert(doc);
      json(200, { document: rendu(doc), changements: r.changements || null });
      return true;
    }
    if (fn === "coffreAnalyser") {
      if ((req.method || "GET").toUpperCase() !== "POST") { json(405, { error: "POST attendu" }); return true; }
      const b = req.body || {};
      let doc = null; try { doc = (await db.container(C_COFFRE).item(b.id, b.id).read()).resource; } catch (e) { doc = null; }
      if (!doc) { json(404, { error: "Document introuvable" }); return true; }
      const vc = MPEtude.versionCourante(doc);
      if (b.v == null && !vc) { json(404, { error: "Aucune version active" }); return true; }
      try { const a = await analyserVersionCoffre(db, doc, b.v == null ? vc.v : b.v, await lireParams(db), par); json(200, { analyse: a, document: rendu(doc) }); }
      catch (e) { json(e.status || 500, { error: e.message }); }
      return true;
    }
    if (fn === "references" || fn === "certifications") {
      const estRef = fn === "references", nomC = estRef ? C_REFERENCES : C_CERTIFS, typeDoc = estRef ? "reference" : "certification";
      const C = await conteneurFiches(db, nomC);
      if ((req.method || "GET").toUpperCase() === "GET") {
        const fiches = await lireFiches(db, nomC);
        if (estRef) { const pr = await lireParams(db); json(200, { references: fiches, analyse_ia: pr.coffre_analyse_ia !== false && !!CL.client() }); return true; }
        // Annuaire illisible chez RH : dit avec sa raison (jamais une liste vide muette) ; le nom se saisit alors à la main.
        let pers = [], annuaireIllisible = null; try { pers = await personnel(db); } catch (e) { pers = []; annuaireIllisible = e.message; }
        json(200, { certifications: fiches, personnel: pers, annuaire_illisible: annuaireIllisible, rappel_jours: (await lireParams(db)).coffre_rappel_jours });
        return true;
      }
      const b = req.body || {}, le = maintenantISO();
      const lire = async (id) => { try { return (await C.item(id, id).read()).resource || null; } catch (e) { return null; } };
      const nouvelId = () => (estRef ? "ref_" : "cert_") + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
      // Scan du certificat (PDF, JPEG, PNG ou Word) : rangé dans le blob du coffre, l'ancien reste dans l'historique.
      const poserScan = async (doc, f) => {
        if (!f || !f.contenu) return null;
        const ext = TYPES_FICHIER[f.mime]; if (!ext) throw Object.assign(new Error("Format du certificat refusé (PDF, JPEG, PNG ou Word)"), { status: 400 });
        const oct = Buffer.from(String(f.contenu || ""), "base64"); if (!oct.length || oct.length > COFFRE_MAX_OCTETS) throw Object.assign(new Error("Fichier vide ou de plus de 15 Mo"), { status: 400 });
        const n = (doc.scans || []).length + 1, blob = "certifications/" + doc.id + "/" + n + "." + ext;
        await (await conteneurBlob(B_COFFRE)).getBlockBlobClient(blob).uploadData(oct, { blobHTTPHeaders: { blobContentType: f.mime } });
        const scan = { n, blob, ext, nom_fichier: String(f.nom_fichier || "").slice(0, 200), taille: oct.length, depose_le: le, depose_par: par };
        (doc.scans = doc.scans || []).push(scan); doc.scan = scan;
        (doc.historique = doc.historique || []).push({ le, par, action: "scan", fichier: scan.nom_fichier, taille: scan.taille });
        return scan;
      };
      if (b.action === "apercu") {
        // Lecture seule du tableau : rien n'est écrit, l'écran montre ce qui serait importé et ce qui est écarté (avec motif).
        const ext = extensionDe(b.nom_fichier, b.mime), oct = Buffer.from(String(b.contenu || ""), "base64");
        if (!oct.length || oct.length > COFFRE_MAX_OCTETS) { json(400, { error: "Fichier vide ou de plus de 15 Mo" }); return true; }
        let lignes; try { lignes = await lignesTableur(ext, oct); } catch (e) { json(e.status || 400, { error: e.message }); return true; }
        const a = MPEtude.lireTableauImport(lignes, estRef ? MPEtude.SCHEMA_REFERENCES : MPEtude.SCHEMA_CERTIFICATIONS);
        if (a.fiches.length > IMPORT_MAX_LIGNES) { a.ecartees = a.ecartees.concat(a.fiches.slice(IMPORT_MAX_LIGNES).map((f) => ({ ligne: f.ligne, motif: "au-delà de " + IMPORT_MAX_LIGNES + " lignes par import : importer le reste dans un second fichier" }))); a.fiches = a.fiches.slice(0, IMPORT_MAX_LIGNES); }
        json(200, Object.assign({ fichier: b.nom_fichier || null, lignes_lues: lignes.length }, a));
        return true;
      }
      if (b.action === "lot_ouvrir" || b.action === "lot_page" || b.action === "lot_assembler") {
        if (!estRef) { json(400, { error: "Le scan ne concerne que les attestations de référence" }); return true; }
        try { json(200, b.action === "lot_ouvrir" ? await lotOuvrir(db, b, par) : b.action === "lot_page" ? await lotPage(db, b, await lireParams(db), par) : await lotAssembler(db, b, par)); } catch (e) { json(e.status || 500, { error: e.message }); }
        return true;
      }
      if (b.action === "scanner") {
        if (!estRef) { json(400, { error: "Le scan ne concerne que les attestations de référence" }); return true; }
        try { json(200, await scannerAttestation(db, b, await lireParams(db), par)); } catch (e) { json(e.status || 500, { error: e.message }); }
        return true;
      }
      if (b.action === "importer") {
        const fiches = Array.isArray(b.fiches) ? b.fiches.slice(0, IMPORT_MAX_LIGNES) : [];
        if (!fiches.length) { json(400, { error: "Aucune fiche à importer" }); return true; }
        const importees = [], ecartees = [];
        for (const f of fiches) {
          const r = MPEtude.creerFiche(typeDoc, f, nouvelId(), par, le, "import");
          if (!r.ok) { ecartees.push({ ligne: f.ligne || null, motif: r.erreur }); continue; }
          r.fiche.import = { fichier: String(b.nom_fichier || "").slice(0, 200) || null, ligne: f.ligne || null, le };
          await C.items.create(r.fiche); importees.push(rendu(r.fiche));
        }
        json(200, { importees, ecartees });
        return true;
      }
      if (b.action === "creer" || !b.action) {
        const r = MPEtude.creerFiche(typeDoc, b, nouvelId(), par, le, "saisie");
        if (!r.ok) { json(400, { error: r.erreur }); return true; }
        try { if (!estRef) await poserScan(r.fiche, b.fichier); } catch (e) { json(e.status || 500, { error: e.message }); return true; }
        await C.items.create(r.fiche);
        json(200, { fiche: rendu(r.fiche) });
        return true;
      }
      if (!b.id) { json(400, { error: "id manquant" }); return true; }
      const doc = await lire(b.id);
      if (!doc) { json(404, { error: "Fiche introuvable" }); return true; }
      let r;
      if (b.action === "modifier") { r = MPEtude.modifierFiche(doc, b, par, le); if (r.ok && estRef && b.confirmer === true && doc.a_confirmer) { const cf = MPEtude.confirmerFiche(doc, par, le); if (!cf.ok) r = cf; } if (r.ok && !estRef && b.fichier) { try { await poserScan(doc, b.fichier); } catch (e) { json(e.status || 500, { error: e.message }); return true; } } }
      else if (b.action === "annuler") r = MPEtude.annulerFiche(doc, b.motif, par, le);
      else if (b.action === "retablir") r = MPEtude.retablirFiche(doc, par, le);
      else if (b.action === "confirmer") r = MPEtude.confirmerFiche(doc, par, le);
      else r = { ok: false, erreur: "Action inconnue : " + b.action };
      if (!r.ok) { json(400, { error: r.erreur }); return true; }
      await C.items.upsert(doc);
      json(200, { fiche: rendu(doc), changements: r.changements || null });
      return true;
    }
    if (fn === "moyensTechniques") {
      // Toute offre, AO ou non : identité et outillage (ERP), effectif (RH), certifications (référentiel), présentation (site public, daté).
      let effectif = []; try { effectif = await personnel(db); } catch (e) { effectif = []; }
      const c = { generique: true, societe: await societe(db), effectif, outillage: await outillage(db), certifications: await lireFiches(db, C_CERTIFS), references: await lireFiches(db, C_REFERENCES), coffre: await lireCoffre(db), destinataire: (req.query || {}).destinataire ? String(req.query.destinataire).slice(0, 200) : null };
      const buf = await SO.moyensHumainsTechniques(c), nom = "Moyens humains et techniques - " + ((c.societe || {}).raison_sociale || "societe").replace(/[\\/:*?"<>|]/g, "-") + ".docx";
      context.res = { status: 200, isRaw: true, body: buf, headers: { "Content-Type": MIME.docx, "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(nom), "Cache-Control": "no-store" } };
      return true;
    }
    if (fn === "referencesTableau") {
      const c = { generique: true, societe: await societe(db), references: await lireFiches(db, C_REFERENCES), coffre: await lireCoffre(db) };
      const buf = await SO.tableauReferencesWord(c), nom = "References clients - " + ((c.societe || {}).raison_sociale || "societe").replace(/[\\/:*?"<>|]/g, "-") + ".docx";
      context.res = { status: 200, isRaw: true, body: buf, headers: { "Content-Type": MIME.docx, "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(nom), "Cache-Control": "no-store" } };
      return true;
    }
    if (fn === "certificationsLien") {
      const q = req.query || {};
      let doc = null; try { doc = (await db.container(C_CERTIFS).item(q.id, q.id).read()).resource; } catch (e) { doc = null; }
      if (!doc || !doc.scan) { json(404, { error: "Aucun fichier joint à cette certification" }); return true; }
      const s = (doc.scans || []).find((x) => String(x.n) === String(q.n)) || doc.scan;
      const url = await blobSvc().getContainerClient(B_COFFRE).getBlobClient(s.blob).generateSasUrl({
        permissions: BlobSASPermissions.parse("r"), expiresOn: new Date(Date.now() + 10 * 60000),
        contentDisposition: "inline; filename*=UTF-8''" + encodeURIComponent((doc.personne_nom || "salarié") + " - " + (doc.intitule || "certification") + "." + s.ext)
      });
      json(200, { url, expire_dans_min: 10 });
      return true;
    }
    if (fn === "coffreLien") {
      const q = req.query || {};
      const doc = (await db.container(C_COFFRE).item(q.id, q.id).read()).resource;
      if (!doc) { json(404, { error: "Document introuvable" }); return true; }
      const v = (doc.versions || []).find((x) => String(x.v) === String(q.v)) || MPEtude.versionCourante(doc);
      const url = await blobSvc().getContainerClient(B_COFFRE).getBlobClient(v.blob).generateSasUrl({
        permissions: BlobSASPermissions.parse("r"), expiresOn: new Date(Date.now() + 10 * 60000),
        contentDisposition: "inline; filename*=UTF-8''" + encodeURIComponent((doc.libelle || "document") + " v" + v.v + "." + v.ext)
      });
      json(200, { url, expire_dans_min: 10 });
      return true;
    }
  } catch (e) {
    context.log.error(fn + " : " + e.message);
    json(500, { error: e.message });
    return true;
  }
  return false;
};
module.exports._interne = { lireParams, calculerATraiter, detecterAdditifs, etudesPretes, C_COURRIERS, MIME_DCE, INLINE_DCE, reponseFichier, preparer, soumettreAnalyse, soumettreOcr, soumettreConformite, finaliserConformite, terminer, articlesTableur, contextePieces, tick, lancer, finaliser, PIECES, semainesDe, catalogueAchats, PARAMS_DEFAUT, texteOcrEnPages, cleRefusCourante, purgerRefusees, PURGE_LOT, analyserVersionCoffre, DEPS,
  lignesTableur, celluleTexte, referencesPour, choixReference, avecCertifications, C_REFERENCES, C_CERTIFS, C_LOTS, IMPORT_MAX_LIGNES, LOT_MAX_PAGES, LOT_GROUPES_PAR_APPEL, scannerAttestation, lireAttestationIA, enregistrerAttestation, rattacherDoublon, lotOuvrir, lotPage, lotAssembler };
