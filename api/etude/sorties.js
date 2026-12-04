/* Étude d'AO — pièces générées : bordereau Excel (formules vivantes), brouillons Word, Gantt PDF,
 * export Word de l'étude, dossier complet (zip rangé par dossier, avec sommaire).
 * Tout est BROUILLON : chaque pièce porte la mention « à relire avant dépôt ».
 */
"use strict";
const ExcelJS = require("exceljs");
const docx = require("docx");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");
const { zipSync, strToU8 } = require("fflate");
const MPEtude = require("../etude-calc.js");
const SOCIETE = require("./societe-presentation.js");

const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, HeadingLevel,
  BorderStyle, ShadingType, Footer, Header, PageNumber, LevelFormat, ImageRun, PageBreak, TableOfContents, TabStopType } = docx;
const path = require("path");
const fs = require("fs");

const fmt = (n) => MPEtude.montantFR(n);
const jourFR = (d) => MPEtude.dateFR((d || new Date()).toISOString().slice(0, 10));

/* ========================= BORDEREAU EXCEL ========================= */
/* Format v4 du kit AO (DG 04/12/2026, méthode Kénitra avril 2026), colonnes A–N identiques au modèle du kit, puis la traçabilité MP :
 *   A N° | B Désignation | C Unité | D Qté | E Marque | F Référence 100 % conforme | G PA HT | H Cat. | I Marge % | J BPU calculé |
 *   K BPU override | L BPU final | M Justification de conformité (exigence du CPS) | N Total HT | O Origine du PA | P Source (DCE).
 * Paramètres de pilotage en tête : marges par catégorie (B3-B5, plages nommées marge_active / marge_passive / marge_service), coefficient
 * PA (N3, coef_pa), taux de TVA (N5, taux_tva). Totaux HT / TVA / TTC, écart avec l'estimation À DROITE du TTC (règle du DG), comparaison
 * avec l'estimation du maître d'ouvrage (zone admissible ± 20 %), récapitulatif par catégorie, notes et hypothèses de chiffrage.
 * articles : [{ num, designation, unite, quantite, section, pa, pa_origine, categorie, marge, coef_pa, marque, reference, sources }] */
const COL = { num: 1, des: 2, u: 3, q: 4, marque: 5, refc: 6, pa: 7, cat: 8, marge: 9, bpu: 10, over: 11, bpuf: 12, just: 13, tot: 14, orig: 15, src: 16 };
const JAUNE = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDF1DC" } };
async function bordereauXlsx(ctx) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "MP Manager — étude d'AO";
  wb.created = new Date();
  const ws = wb.addWorksheet("Bordereau", { views: [{ state: "frozen", ySplit: 10 }], pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = [{ width: 6 }, { width: 44 }, { width: 7 }, { width: 8 }, { width: 16 }, { width: 44 }, { width: 14 }, { width: 9 }, { width: 9 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 52 }, { width: 16 }, { width: 34 }, { width: 30 }];
  const marges = Object.assign({}, MPEtude.MARGES_DEFAUT, ctx.marges || {}), coef = ctx.coef_pa != null ? ctx.coef_pa : MPEtude.COEF_PA_DEFAUT, tva = ctx.tva != null ? ctx.tva : 0.2;
  const fusion = (r, a, b) => ws.mergeCells(r, a, r, b);
  const bandeau = (r, txt, o, fin) => { fusion(r, 1, fin || 14); const c = ws.getCell(r, 1); c.value = txt; c.alignment = { wrapText: true, vertical: "middle" }; if (o && o.font) c.font = o.font; if (o && o.fill) c.fill = o.fill; return c; };
  const BLEU = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } }, BLEU_CLAIR = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDEEBF7" } }, GRIS = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  const BLANC_GRAS = { bold: true, color: { argb: "FFFFFFFF" } };
  const nom = (cellule, n) => wb.definedNames.add("Bordereau!" + cellule, n);
  /* 1-5 : paramètres de pilotage */
  bandeau(1, "PARAMÈTRES DE PILOTAGE — marges par catégorie (B3-B5), coefficient PA (N3) et taux de TVA (N5) : modifiables, toutes les formules suivent", { font: BLANC_GRAS, fill: BLEU });
  ws.getCell("A2").value = "Catégorie"; ws.getCell("B2").value = "Marge"; ws.getCell("C2").value = "Description"; ws.getRow(2).font = { bold: true };
  [["active", "Équipements actifs : switch, serveur, onduleur, caméra, antenne, station, logiciel, licence"], ["passive", "Câblage, fibre, baies, panneaux, prises, accessoires, coffrets"], ["service", "Installation, mise en service, intégration, formation, études, génie civil"]].forEach(([k, d], i) => {
    const r = 3 + i; ws.getCell(r, 1).value = k; ws.getCell(r, 2).value = marges[k]; ws.getCell(r, 2).numFmt = "0%"; ws.getCell(r, 2).fill = JAUNE; ws.getCell(r, 3).value = d; nom("$B$" + r, "marge_" + k);
  });
  ws.getCell("L3").value = "Coef PA :"; ws.getCell("L3").font = { bold: true }; ws.getCell("N3").value = coef; ws.getCell("N3").numFmt = "0.00"; ws.getCell("N3").fill = JAUNE; nom("$N$3", "coef_pa");
  ws.getCell("L4").value = "multiplicateur du prix d'achat : 1,00 = tarif, 0,75 = remise négociée";
  ws.getCell("L5").value = "Taux de TVA :"; ws.getCell("L5").font = { bold: true }; ws.getCell("N5").value = tva; ws.getCell("N5").numFmt = "0%"; ws.getCell("N5").fill = JAUNE; nom("$N$5", "taux_tva");
  /* 6-9 : en-tête du bordereau */
  bandeau(6, "ROYAUME DU MAROC – " + (ctx.moa || "maître d'ouvrage non renseigné"), { font: { bold: true } });
  bandeau(7, String(ctx.objet || "").toUpperCase() || "OBJET NON RENSEIGNÉ", { font: { bold: true } });
  bandeau(8, "BORDEREAU DES PRIX – AO N° " + (ctx.ref || "non renseigné") + " – brouillon MP, à relire avant dépôt", { font: { bold: true, size: 13 } });
  const marques = (ctx.marques || []).map((m) => m.imposee + (m.equivalent === true ? " ou équivalent" : (m.equivalent === false ? " (sans équivalence)" : ""))).filter(Boolean);
  bandeau(9, (marques.length ? "Marques imposées par le CPS : " + marques.join(" · ") : "Aucune marque imposée relevée dans le CPS") + " — PA HT (colonne G) : catalogue d'achats, sinon estimation IA ± 25 % (en jaune), à remplacer par les devis fermes avant dépôt", { font: { italic: true, color: { argb: "FF9A5B00" } } });
  /* 10 : en-têtes de colonnes */
  const ent = ws.getRow(10);
  ["N°", "DÉSIGNATION", "Unité", "Qté", "MARQUE", "RÉFÉRENCE 100 % CONFORME (composition)", "PA HT (MAD)", "Cat.", "Marge %", "BPU calculé", "BPU override (facultatif)", "BPU final", "JUSTIFICATION DE CONFORMITÉ — exigence du CPS", "TOTAL HT (MAD)", "Origine du PA", "Source (DCE)"]
    .forEach((t, i) => { const c = ent.getCell(i + 1); c.value = t; c.font = BLANC_GRAS; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D3A6E" } }; c.alignment = { wrapText: true, vertical: "middle" }; });
  ent.height = 30;
  /* articles */
  const conf = {}; (ctx.conformite || []).forEach((x) => { conf[String(x.num)] = x; });
  let r = 11, section = null; const premiere = r;
  for (const a of ctx.articles || []) {
    if (a.section && a.section !== section) { section = a.section; fusion(r, 2, 14); const sc = ws.getCell(r, 2); sc.value = section; sc.font = { bold: true, color: { argb: "FF1D3A6E" } }; sc.fill = BLEU_CLAIR; r++; } /* section : colonne A vide, comme une ligne sans numéro */
    const row = ws.getRow(r);
    row.getCell(COL.num).value = a.num;
    row.getCell(COL.des).value = a.designation; row.getCell(COL.des).alignment = { wrapText: true, vertical: "top" };
    row.getCell(COL.u).value = a.unite;
    row.getCell(COL.q).value = a.quantite;
    row.getCell(COL.marque).value = a.marque || "[à compléter : marque]";
    if (a.pa_source === "ia") row.getCell(COL.pa).fill = JAUNE; /* estimation IA : à remplacer par un devis */
    row.getCell(COL.refc).value = a.reference || "[à compléter : référence proposée et composition]"; row.getCell(COL.refc).alignment = { wrapText: true, vertical: "top" };
    if (a.pa != null) { row.getCell(COL.pa).value = a.pa; row.getCell(COL.orig).value = a.pa_origine || "non renseignée"; }
    else { row.getCell(COL.orig).value = "à consulter"; row.getCell(COL.pa).fill = JAUNE; row.getCell(COL.orig).font = { color: { argb: "FF9A5B00" }, bold: true }; }
    row.getCell(COL.cat).value = a.categorie || MPEtude.categorieArticle(a.designation);
    row.getCell(COL.marge).value = { formula: 'IF(H' + r + '="active",marge_active,IF(H' + r + '="passive",marge_passive,marge_service))' }; row.getCell(COL.marge).numFmt = "0%";
    row.getCell(COL.bpu).value = { formula: 'IF(G' + r + '="","",ROUND(G' + r + '*coef_pa*(1+I' + r + '),2))' };
    row.getCell(COL.over).fill = JAUNE;
    row.getCell(COL.bpuf).value = { formula: 'IF(K' + r + '<>"",K' + r + ',J' + r + ')' }; row.getCell(COL.bpuf).font = { bold: true };
    const cx = conf[String(a.num)];
    row.getCell(COL.just).value = a.justification ? a.justification + (cx ? " — exigence CPS" + (cx.article ? " (" + cx.article + ")" : "") + " : " + cx.exigence : "") : (cx ? "Exigence CPS" + (cx.article ? " (" + cx.article + ")" : "") + " : " + cx.exigence + " — [à compléter : conformité point par point]" : "[à compléter : exigence du CPS non relevée pour ce prix]");
    row.getCell(COL.just).alignment = { wrapText: true, vertical: "top" };
    row.getCell(COL.tot).value = { formula: 'IF(L' + r + '="","",ROUND(D' + r + '*L' + r + ',2))' };
    const s0 = (a.sources || [])[0];
    row.getCell(COL.src).value = s0 ? (s0.fichier.split("/").pop() + (s0.feuille ? ", feuille " + s0.feuille + ", ligne " + s0.ligne : (s0.page ? ", p. " + s0.page : ""))) : MPEtude.A_VERIFIER;
    row.getCell(COL.src).alignment = { wrapText: true, vertical: "top" };
    [COL.pa, COL.bpu, COL.over, COL.bpuf, COL.tot].forEach((c) => { row.getCell(c).numFmt = "#,##0.00"; });
    r++;
  }
  const derniere = r - 1;
  r++;
  /* totaux : libellé fusionné A:M, montant en N ; l'écart avec l'estimation À DROITE du TTC (O libellé, P formule), règle du DG */
  const ht = r, tvaR = r + 1, ttc = r + 2;
  const total = (rr, lib, formule) => { bandeau(rr, lib, { font: { bold: true }, fill: GRIS }, 13); /* libellé A:M, montant en N hors de la fusion */ ws.getCell(rr, 1).alignment = { horizontal: "right" }; const c = ws.getCell(rr, 14); c.value = { formula: formule }; c.numFmt = "#,##0.00"; c.font = { bold: true }; c.fill = GRIS; };
  total(ht, "TOTAL HT", "SUM(N" + premiere + ":N" + derniere + ")");
  total(tvaR, tva ? "TVA (taux en N5)" : "TVA : exonération relevée dans le dossier (taux 0 % en N5)", "ROUND(N" + ht + "*taux_tva,2)");
  total(ttc, "TOTAL TTC", "N" + ht + "+N" + tvaR);
  const est = ttc + 3; /* ligne de l'estimation TTC, nommée est_ttc */
  ws.getCell("O" + ttc).value = "Écart avec l'estimation du maître d'ouvrage"; ws.getCell("O" + ttc).font = { bold: true };
  ws.getCell("P" + ttc).value = { formula: 'IF(N(est_ttc)>0,(N' + ttc + '-est_ttc)/est_ttc,"estimation absente")' }; ws.getCell("P" + ttc).numFmt = "+0.00%;-0.00%;0.00%"; ws.getCell("P" + ttc).font = { bold: true };
  ws.getCell("O" + (ttc + 1)).value = "PA à confirmer (à consulter)";
  ws.getCell("P" + (ttc + 1)).value = { formula: 'SUMPRODUCT((A' + premiere + ':A' + derniere + '<>"")*(G' + premiere + ':G' + derniere + '=""))' };
  /* comparaison avec l'estimation du maître d'ouvrage */
  bandeau(ttc + 2, "COMPARAISON AVEC L'ESTIMATION DU MAÎTRE D'OUVRAGE — zone admissible ± 20 %", { font: BLANC_GRAS, fill: BLEU });
  bandeau(est, "Estimation du maître d'ouvrage TTC (fiche AO ou avis) :" + (ctx.estimation == null ? " absente, à saisir en N" + est : ""), { font: { bold: true } }, 13);
  ws.getCell(est, 14).value = ctx.estimation != null ? ctx.estimation : null; ws.getCell(est, 14).numFmt = "#,##0.00"; ws.getCell(est, 14).fill = JAUNE; nom("$N$" + est, "est_ttc");
  bandeau(est + 1, "Estimation du maître d'ouvrage HT (= TTC / (1 + taux de TVA)) :", { font: { bold: true } }, 13);
  ws.getCell(est + 1, 14).value = { formula: 'IF(N(est_ttc)>0,ROUND(est_ttc/(1+taux_tva),2),"")' }; ws.getCell(est + 1, 14).numFmt = "#,##0.00";
  const cmp = est + 3;
  ["Indicateur", "Estimation MOA", "Notre offre", "Écart MAD", "Écart %"].forEach((t, i) => { const c = ws.getCell(cmp, i + 1); c.value = t; c.font = { bold: true }; c.fill = GRIS; });
  fusion(cmp, 6, 14); ws.getCell(cmp, 6).value = "Statut d'admissibilité (seuils ± 20 % de l'estimation)"; ws.getCell(cmp, 6).font = { bold: true }; ws.getCell(cmp, 6).fill = GRIS;
  const statut = (rr) => 'IF(E' + rr + '="","estimation absente : statut non calculable",IF(E' + rr + '>0.2,"EXCESSIVE : au-dessus de +20 %, rejet probable",IF(E' + rr + '<-0.2,"ANORMALEMENT BASSE : sous -20 %, rejet probable","ADMISSIBLE : dans la zone ± 20 %")))';
  [["Total HT", "N" + (est + 1), "N" + ht], ["Total TTC", "N" + est, "N" + ttc]].forEach(([lib, refEst, refNous], i) => {
    const rr = cmp + 1 + i;
    ws.getCell(rr, 1).value = lib; ws.getCell(rr, 2).value = { formula: 'IF(' + refEst + '="","",' + refEst + ')' }; ws.getCell(rr, 3).value = { formula: refNous };
    ws.getCell(rr, 4).value = { formula: 'IF(B' + rr + '="","",C' + rr + '-B' + rr + ')' }; ws.getCell(rr, 5).value = { formula: 'IF(OR(B' + rr + '="",N(B' + rr + ')=0),"",D' + rr + '/B' + rr + ')' };
    fusion(rr, 6, 14); ws.getCell(rr, 6).value = { formula: statut(rr) }; ws.getCell(rr, 6).font = { bold: true };
    [2, 3, 4].forEach((c) => { ws.getCell(rr, c).numFmt = "#,##0.00"; }); ws.getCell(rr, 5).numFmt = "+0.00%;-0.00%;0.00%";
  });
  const zone = cmp + 4;
  bandeau(zone, "ZONE ADMISSIBLE — repères (TTC)", { font: { bold: true }, fill: BLEU_CLAIR });
  [["Plancher (-20 %)", 0.8, "en dessous : offre anormalement basse, rejet probable"], ["Cible (-7 %)", 0.93, "zone visée : compétitive et rentable"], ["Plafond (+20 %)", 1.2, "au-dessus : offre excessive, rejet probable"]].forEach(([lib, k, note], i) => {
    const rr = zone + 1 + i; ws.getCell(rr, 1).value = lib; ws.getCell(rr, 2).value = { formula: 'IF(N(est_ttc)>0,ROUND(est_ttc*' + k + ',2),"")' }; ws.getCell(rr, 2).numFmt = "#,##0.00"; fusion(rr, 3, 14); ws.getCell(rr, 3).value = note;
  });
  /* récapitulatif par catégorie */
  const rec = zone + 5;
  bandeau(rec, "RÉCAPITULATIF PAR CATÉGORIE", { font: BLANC_GRAS, fill: BLEU });
  ["Catégorie", "Achat HT (PA × coef × qté)", "Vente HT", "Marge MAD", "Marge %", "% du total vente"].forEach((t, i) => { const c = ws.getCell(rec + 1, i + 1); c.value = t; c.font = { bold: true }; c.fill = GRIS; });
  const H = "H" + premiere + ":H" + derniere, Dq = "D" + premiere + ":D" + derniere, G = "G" + premiere + ":G" + derniere, N = "N" + premiere + ":N" + derniere;
  ["active", "passive", "service"].forEach((k, i) => {
    const rr = rec + 2 + i; ws.getCell(rr, 1).value = k;
    ws.getCell(rr, 2).value = { formula: 'SUMPRODUCT((' + H + '="' + k + '")*' + Dq + '*' + G + '*coef_pa)' };
    ws.getCell(rr, 3).value = { formula: 'SUMPRODUCT((' + H + '="' + k + '")*' + N + ')' };
    ws.getCell(rr, 4).value = { formula: 'C' + rr + '-B' + rr }; ws.getCell(rr, 5).value = { formula: 'IF(B' + rr + '=0,"",D' + rr + '/B' + rr + ')' }; ws.getCell(rr, 6).value = { formula: 'IF($N$' + ht + '=0,"",C' + rr + '/$N$' + ht + ')' };
    [2, 3, 4].forEach((c) => { ws.getCell(rr, c).numFmt = "#,##0.00"; }); [5, 6].forEach((c) => { ws.getCell(rr, c).numFmt = "0.00%"; });
  });
  const tot = rec + 5;
  ws.getCell(tot, 1).value = "TOTAL"; ws.getCell(tot, 1).font = { bold: true };
  ws.getCell(tot, 2).value = { formula: "SUM(B" + (rec + 2) + ":B" + (rec + 4) + ")" }; ws.getCell(tot, 3).value = { formula: "SUM(C" + (rec + 2) + ":C" + (rec + 4) + ")" }; ws.getCell(tot, 4).value = { formula: "C" + tot + "-B" + tot }; ws.getCell(tot, 5).value = { formula: 'IF(B' + tot + '=0,"",D' + tot + '/B' + tot + ')' };
  [2, 3, 4].forEach((c) => { ws.getCell(tot, c).numFmt = "#,##0.00"; }); ws.getCell(tot, 5).numFmt = "0.00%";
  /* notes et hypothèses de chiffrage */
  const notes = tot + 2;
  bandeau(notes, "NOTES ET HYPOTHÈSES DE CHIFFRAGE", { font: BLANC_GRAS, fill: BLEU });
  const lignesNotes = [
    "PA HT (colonne G) : prix d'achat du catalogue MP ou « à consulter » — à remplacer par les devis fermes des fournisseurs avant dépôt.",
    "Coef PA (N3) : " + coef.toLocaleString("fr-FR") + " par défaut — à ajuster selon la remise négociée ; marges (B3-B5) : " + Math.round(marges.active * 100) + " % actif, " + Math.round(marges.passive * 100) + " % passif, " + Math.round(marges.service * 100) + " % service — modifiables.",
    "Override BPU (colonne K) : vide = calcul automatique ; saisir un montant pour imposer un prix (négociation, arrondi, prix d'appel).",
    "Catégorie (colonne H) : proposée par MP d'après la désignation — à corriger si besoin, la marge suit."
  ].concat(ctx.notesBordereau || []).concat((ctx.assomptions || []).map((a) => "Hypothèse à confirmer : " + a.hypothese + " — " + a.motif + (a.article ? " (" + a.article + ")" : "")));
  lignesNotes.forEach((t, i) => { bandeau(notes + 1 + i, t, { font: { color: { argb: "FF4A5672" } } }); });

  /* Sous-détail des prix : décompose le BPU final (liens vivants vers la feuille Bordereau). */
  const sd = wb.addWorksheet("Sous-détail");
  sd.columns = [{ width: 8 }, { width: 55 }, { width: 15 }, { width: 18 }, { width: 18 }, { width: 15 }, { width: 30 }];
  sd.getCell("A1").value = "SOUS-DÉTAIL DES PRIX (brouillon MP, à relire)"; sd.getCell("A1").font = { bold: true, size: 13 };
  sd.getCell("A2").value = ctx.sousDetailMotif || "Articles retenus : ceux demandés par le RC, sinon les plus lourds du bordereau.";
  const sh = sd.getRow(4);
  ["N°", "Désignation", "Fourniture HT (PA × coef)", "Pose et main d'œuvre", "Frais et marge", "BPU final HT", "Remarque"].forEach((t, i) => { sh.getCell(i + 1).value = t; });
  sh.font = { bold: true };
  let sr = 5;
  const lignesBordereau = {};
  for (let rr = premiere; rr <= derniere; rr++) { const v = ws.getCell("A" + rr).value; if (v != null && v !== "") lignesBordereau[String(v)] = rr; }
  for (const num of ctx.sousDetail || []) {
    const lr = lignesBordereau[String(num)]; if (!lr) continue;
    sd.getCell("A" + sr).value = num;
    sd.getCell("B" + sr).value = { formula: "Bordereau!B" + lr }; sd.getCell("B" + sr).alignment = { wrapText: true };
    sd.getCell("C" + sr).value = { formula: 'IF(Bordereau!G' + lr + '="","",ROUND(Bordereau!G' + lr + '*coef_pa,2))' };
    sd.getCell("D" + sr).value = 0;
    sd.getCell("E" + sr).value = { formula: 'IF(F' + sr + '="","",F' + sr + '-N(C' + sr + ')-D' + sr + ')' };
    sd.getCell("F" + sr).value = { formula: 'Bordereau!L' + lr };
    sd.getCell("G" + sr).value = "pose à compléter";
    ["C", "D", "E", "F"].forEach((c) => { sd.getCell(c + sr).numFmt = "#,##0.00"; });
    sr++;
  }

  /* Synthèse : estimation, notre prix, écart, statut, PA à confirmer — mêmes cellules que le bordereau. */
  const sy = wb.addWorksheet("Synthèse");
  sy.columns = [{ width: 44 }, { width: 40 }];
  sy.getCell("A1").value = "Synthèse du bordereau"; sy.getCell("A1").font = { bold: true, size: 13 };
  sy.getCell("A3").value = "Estimation du maître d'ouvrage (TTC)"; sy.getCell("B3").value = { formula: "Bordereau!N" + est };
  sy.getCell("A4").value = "Notre prix (TTC)"; sy.getCell("B4").value = { formula: "Bordereau!N" + ttc };
  sy.getCell("A5").value = "Écart avec l'estimation"; sy.getCell("B5").value = { formula: "Bordereau!P" + ttc };
  sy.getCell("A6").value = "Statut d'admissibilité (± 20 %)"; sy.getCell("B6").value = { formula: "Bordereau!F" + (cmp + 2) };
  sy.getCell("A7").value = "Nombre de PA à confirmer"; sy.getCell("B7").value = { formula: "Bordereau!P" + (ttc + 1) };
  sy.getCell("A8").value = "Marge globale (vente HT − achat HT)"; sy.getCell("B8").value = { formula: "Bordereau!D" + tot };
  sy.getCell("B3").numFmt = "#,##0.00"; sy.getCell("B4").numFmt = "#,##0.00"; sy.getCell("B5").numFmt = "+0.00%;-0.00%;0.00%"; sy.getCell("B8").numFmt = "#,##0.00";
  const buf = await wb.xlsx.writeBuffer();
  return { buffer: Buffer.from(buf), lignes: { premiere, derniere, ht, tva: tvaR, ttc, estimation: est, comparaison: cmp + 1, zone, recap: rec + 2, total: tot, notes } };
}

/* ========================= WORD =========================
 * Charte des documents (DG 02/12/2026, alignée sur les mémoires techniques Neurones de 2026 — Kénitra, AO 13/2026) :
 *  - A4, marges 2 cm, Calibri 11 justifié ; titres numérotés bleu foncé (18 / 14 / 12 pt) ;
 *  - tableaux : en-tête bleu foncé sur texte blanc, lignes alternées blanc / gris très clair, bordures gris clair ;
 *  - toute mention « [à compléter …] » ou « [à signer] » ressort sur fond jaune pâle ;
 *  - en-tête « <Document> — Appel d'offres n° <réf> — <maître d'ouvrage> » 9 pt, pied « <Société> | Page x / y | AO <réf> » 9 pt ;
 *  - documents techniques : page de garde (logo, maître d'ouvrage, AO, objet entier, titre, soumissionnaire, date limite),
 *    sommaire sur le mémoire ; formulaires et courriers : papier à en-tête (logo + identité) sans page de garde ;
 *  - les sources du dossier ne figurent plus dans le corps : « Note de relecture interne » en fin de document, à retirer avant dépôt.
 */
const POLICE = "Calibri";
const C = { bleu: "1F4E78", bleu2: "2E75B6", gris: "595959", bord: "D9D9D9", fond: "F8F9FA", jauneFond: "FFF2CC", jauneTexte: "BF8F00", rouge: "B3261E", blanc: "FFFFFF", noir: "000000" };
const LARGEUR = 9638; // 21 cm moins 2 × 2 cm, en DXA
const MARGE = 1134;   // 2 cm
const A_COMPLETER = /\[(à|a) (compléter|completer|signer|confirmer)|\[À COMPLÉTER|\[date\]|\[réf\]|\[société\]|\[banque\]|\[marque\]|\[référence\]|\[nom et prénom|\[qualité\]|\[capital\]|\[adresse\]|\[CNSS\]|\[ville\]|\[RC\]|\[patente\]|\[ICE\]|\[RIB\]|\[montant/;
let LOGO = null;
try { LOGO = fs.readFileSync(path.join(__dirname, "..", "assets", "logo-neurones.png")); } catch (e) { LOGO = null; }

function run(texte, o) {
  o = o || {};
  return new TextRun({ text: String(texte == null ? "" : texte), bold: o.bold, italics: o.italic, size: o.size || 22, font: POLICE, color: o.color, allCaps: o.majuscules });
}
/* Paragraphe. o.heading : style de titre (la mise en forme vient du style). o.note : remarque interne, encadrée jaune.
 * Une mention « [à compléter …] » ressort d'elle-même sur fond jaune (texte doré, gras italique). */
function p(texte, o) {
  o = o || {};
  const t = String(texte == null ? "" : texte);
  if (o.heading) return new Paragraph({ heading: o.heading, alignment: o.align, spacing: o.after != null ? { after: o.after } : undefined, children: [new TextRun({ text: t, font: POLICE })] });
  const encadre = o.note || (!o.brut && A_COMPLETER.test(t));
  return new Paragraph({
    alignment: o.align || (o.center ? AlignmentType.CENTER : AlignmentType.JUSTIFIED),
    spacing: { before: o.before != null ? o.before : (encadre ? 80 : 0), after: o.after != null ? o.after : 120, line: 276 },
    shading: encadre ? { type: ShadingType.CLEAR, color: "auto", fill: C.jauneFond } : undefined,
    border: o.filet ? { bottom: { style: BorderStyle.SINGLE, size: 6, color: C.bleu, space: 4 } } : undefined,
    keepNext: o.keepNext,
    children: [run(t, { bold: encadre ? true : o.bold, italic: encadre ? true : o.italic, size: o.size, color: encadre ? C.jauneTexte : o.color, majuscules: o.majuscules })]
  });
}
function cell(t, w, o) {
  o = o || {};
  const txt = String(t == null ? "" : t);
  const complet = !o.entete && A_COMPLETER.test(txt);
  const bord = (couleur, sz) => ({ style: BorderStyle.SINGLE, size: sz, color: couleur });
  const b = o.entete ? bord(C.bleu, 8) : bord(C.bord, 6);
  return new TableCell({
    width: { size: w, type: WidthType.DXA },
    shading: { type: ShadingType.CLEAR, color: "auto", fill: o.entete ? C.bleu : (complet ? C.jauneFond : (o.fill || (o.alt ? C.fond : C.blanc))) },
    borders: { top: b, bottom: b, left: b, right: b },
    margins: { top: o.entete ? 100 : 80, bottom: o.entete ? 100 : 80, left: 120, right: 120 },
    children: txt.split("\n").map((l) => new Paragraph({ spacing: { after: 0 }, alignment: o.align, children: [run(l, { bold: o.entete || o.bold || complet, italic: complet, size: o.entete ? 22 : 20, color: o.entete ? C.blanc : (complet ? C.jauneTexte : (o.color || C.noir)) })] }))
  });
}
/* Tableau pleine largeur : les largeurs demandées sont ramenées à LARGEUR, en-tête répété, lignes alternées. o.cle : première colonne en gras. */
function tableau(entetes, lignes, largeurs, o) {
  o = o || {};
  const somme = largeurs.reduce((a, b) => a + b, 0);
  const L = largeurs.map((w, i) => (i === largeurs.length - 1 ? LARGEUR - largeurs.slice(0, -1).reduce((a, b) => a + Math.round(b * LARGEUR / somme), 0) : Math.round(w * LARGEUR / somme)));
  const rows = [];
  if (entetes && entetes.length) rows.push(new TableRow({ tableHeader: true, children: entetes.map((e, i) => cell(e, L[i], { entete: true })) }));
  lignes.forEach((l, r) => rows.push(new TableRow({ cantSplit: true, children: l.map((v, i) => cell(v, L[i], { alt: r % 2 === 1, bold: o.cle && i === 0 })) })));
  return new Table({ width: { size: LARGEUR, type: WidthType.DXA }, columnWidths: L, rows });
}
function identite(soc) {
  soc = soc || {};
  const v = (x) => (x == null || x === "" ? "[à compléter]" : String(x));
  return [
    ["Raison sociale", v(soc.raison_sociale) + (soc.forme_juridique ? " (" + soc.forme_juridique + ")" : "")],
    ["Capital social", soc.capital_social != null && soc.capital_social !== "" && MPEtude.nombre(soc.capital_social) != null && /^[\d\s.,]+$/.test(String(soc.capital_social).trim()) ? MPEtude.montantFR(MPEtude.nombre(soc.capital_social)).replace(/,00$/, "") + " DH" : v(soc.capital_social)],
    ["Adresse", v([soc.adresse, soc.cp, soc.ville].filter(Boolean).join(" "))],
    ["Registre de commerce", v(soc.rc) + (soc.ville_rc ? " — " + soc.ville_rc : "")],
    ["ICE", v(soc.ice)], ["Identifiant fiscal", v(soc.if)], ["Patente", v(soc.patente)], ["CNSS", v(soc.cnss)],
    ["RIB", v(soc.rib) + (soc.banque ? " — " + soc.banque : "")]
  ];
}
function logoRun(largeurPx) {
  if (!LOGO) return null;
  const h = Math.round(largeurPx * 360 / 390);
  return new ImageRun({ type: "png", data: LOGO, transformation: { width: largeurPx, height: h }, altText: { title: "Logo", description: "Logo de la société", name: "logo" } });
}
const vide = (after) => new Paragraph({ spacing: { after: after || 0 }, children: [] });
const sautDePage = () => new Paragraph({ children: [new PageBreak()] });

/* Page de garde des documents techniques. */
function pageDeGarde(titre, sousTitre, ctx) {
  const s = ctx.societe || {};
  const l = logoRun(96);
  const out = [];
  if (ctx.generique) {
    /* Document d'entreprise (toute offre, AO ou non) : pas de maître d'ouvrage ni de numéro d'AO, pas de bandeau brouillon. */
    out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 1200, after: 240 }, children: l ? [logoRun(140)] : [run((s.raison_sociale || SOCIETE.nom).toUpperCase(), { bold: true, size: 36, color: C.bleu })] }));
    out.push(p((s.raison_sociale || SOCIETE.nom).toUpperCase(), { center: true, bold: true, size: 30, color: C.bleu, after: 60, brut: true }));
    out.push(p(SOCIETE.accroche, { center: true, italic: true, size: 22, color: C.gris, after: 900, brut: true }));
    out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200, after: 60 }, border: { top: { style: BorderStyle.SINGLE, size: 12, color: C.bleu, space: 10 } }, children: [run(titre, { bold: true, size: 44, color: C.bleu, majuscules: true })] }));
    out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 900 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: C.bleu, space: 10 } }, children: [run(sousTitre || "", { size: 24, color: C.gris })] }));
    out.push(tableau(null, identite(s).filter((x) => !/^(RIB)$/.test(x[0])), [3000, 6638], { cle: true }));
    out.push(vide(300));
    if (ctx.destinataire) out.push(p("Document établi à l'attention de : " + ctx.destinataire, { center: true, size: 22, after: 60, brut: true }));
    out.push(p("Édition du " + jourFR(), { center: true, size: 20, color: C.gris, after: 0, brut: true }));
    out.push(sautDePage());
    return out;
  }
  out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: l ? [l] : [run((s.raison_sociale || "NEURONES TECHNOLOGIES").toUpperCase(), { bold: true, size: 32, color: C.bleu })] }));
  out.push(p("ROYAUME DU MAROC", { center: true, bold: true, size: 30, after: 60, brut: true }));
  out.push(p(String(ctx.moa || "Maître d'ouvrage non renseigné").toUpperCase(), { center: true, bold: true, size: 26, after: 480, brut: true }));
  out.push(p("APPEL D'OFFRES OUVERT", { center: true, bold: true, size: 26, after: 60, brut: true }));
  out.push(p("N° " + (ctx.ref || "non renseigné"), { center: true, bold: true, size: 36, color: C.bleu, after: 200, brut: true }));
  out.push(p(ctx.objet || "Objet non renseigné", { center: true, bold: true, size: 26, after: 600, brut: true }));
  out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200, after: sousTitre ? 60 : 200 },
    border: { top: { style: BorderStyle.SINGLE, size: 12, color: C.bleu, space: 10 }, bottom: sousTitre ? undefined : { style: BorderStyle.SINGLE, size: 12, color: C.bleu, space: 10 } },
    children: [run(titre, { bold: true, size: 44, color: C.bleu, majuscules: true })] }));
  if (sousTitre) out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: C.bleu, space: 10 } }, children: [run(sousTitre, { size: 24, color: C.gris })] }));
  out.push(p("Soumissionnaire", { center: true, size: 22, color: C.gris, after: 40, brut: true }));
  out.push(p((s.raison_sociale || "[à compléter : raison sociale]").toUpperCase(), { center: true, bold: true, size: 32, after: 200 }));
  out.push(tableau(null, identite(s).filter((x) => !/^(RIB)$/.test(x[0])), [3000, 6638], { cle: true }));
  out.push(vide(300));
  if (ctx.dateLimite) out.push(p("Date limite de remise des plis : " + ctx.dateLimite, { center: true, size: 22, after: 60, brut: true }));
  out.push(p("Document établi le " + jourFR() + (ctx.version ? " — version " + ctx.version : ""), { center: true, size: 20, color: C.gris, after: 400, brut: true }));
  out.push(p("Brouillon préparé par MP Manager : relire, compléter les mentions surlignées en jaune, retirer la note de relecture en fin de document et ce bandeau avant dépôt.", { note: true, size: 20 }));
  out.push(sautDePage());
  return out;
}
/* Papier à en-tête des formulaires et courriers (pas de page de garde). */
function enTeteLettre(titre, ctx) {
  const s = ctx.societe || {};
  const l = logoRun(72);
  const idLignes = [s.raison_sociale || "NEURONES TECHNOLOGIES", [s.adresse, s.cp, s.ville].filter(Boolean).join(" "), ["RC " + (s.rc || ""), "ICE " + (s.ice || ""), "IF " + (s.if || ""), "CNSS " + (s.cnss || "")].filter((x) => !/ $/.test(x)).join(" · ")].filter(Boolean);
  const gauche = new TableCell({ width: { size: 1600, type: WidthType.DXA }, borders: sansBord(), children: [new Paragraph({ spacing: { after: 0 }, children: l ? [l] : [run(idLignes[0], { bold: true, color: C.bleu })] })] });
  const droite = new TableCell({ width: { size: LARGEUR - 1600, type: WidthType.DXA }, borders: sansBord(), children: idLignes.map((t, i) => new Paragraph({ spacing: { after: 0 }, children: [run(t, { bold: i === 0, size: i === 0 ? 26 : 18, color: i === 0 ? C.bleu : C.gris })] })) });
  return [
    new Table({ width: { size: LARGEUR, type: WidthType.DXA }, columnWidths: [1600, LARGEUR - 1600], rows: [new TableRow({ children: [gauche, droite] })] }),
    new Paragraph({ spacing: { before: 120, after: 240 }, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: C.bleu, space: 2 } }, children: [] }),
    p(titre, { bold: true, size: 32, color: C.bleu, after: 120, brut: true, align: AlignmentType.LEFT }),
    p("Appel d'offres n° " + (ctx.ref || "non renseigné") + " — " + (ctx.objet || ""), { size: 22, after: 40, brut: true, align: AlignmentType.LEFT }),
    p("Maître d'ouvrage : " + (ctx.moa || "non renseigné"), { size: 22, after: 280, brut: true, align: AlignmentType.LEFT })
  ];
}
function sansBord() { const n = { style: BorderStyle.NONE, size: 0, color: C.blanc }; return { top: n, bottom: n, left: n, right: n }; }

/* Document complet. o.garde (défaut true) : page de garde ; o.sousTitre ; o.sommaire : table des matières ; o.annexe : paragraphes en fin. */
async function documentWord(titre, enfants, ctx, o) {
  o = o || {};
  const s = ctx.societe || {};
  const garde = o.garde !== false;
  const ref = ctx.ref || "non renseigné";
  const corps = [];
  if (garde) corps.push(...pageDeGarde(titre, o.sousTitre, ctx));
  else corps.push(...enTeteLettre(titre, ctx));
  if (o.sommaire) {
    corps.push(p("Sommaire", { bold: true, size: 36, color: C.bleu, brut: true, align: AlignmentType.LEFT, before: 0, after: 240 })); // hors style Titre : ne se liste pas lui-même
    corps.push(new TableOfContents("Sommaire", { hyperlink: true, headingStyleRange: "1-2" }));
    corps.push(sautDePage());
  }
  corps.push(...enfants);
  if (o.annexe && o.annexe.length) { corps.push(sautDePage()); corps.push(...o.annexe); }
  const pied = new Footer({ children: [new Paragraph({
    tabStops: [{ type: TabStopType.CENTER, position: Math.round(LARGEUR / 2) }, { type: TabStopType.RIGHT, position: LARGEUR }],
    border: { top: { style: BorderStyle.SINGLE, size: 6, color: C.bord, space: 4 } }, spacing: { before: 0, after: 0 },
    children: [run(s.raison_sociale || "NEURONES TECHNOLOGIES", { size: 18, color: C.gris }), run("\tPage ", { size: 18, color: C.gris }),
      new TextRun({ children: [PageNumber.CURRENT], size: 18, font: POLICE, color: C.gris }), run(" / ", { size: 18, color: C.gris }),
      new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 18, font: POLICE, color: C.gris }), run(ctx.generique ? "\tÉdition du " + jourFR() : "\tAO " + ref, { size: 18, color: C.gris })] })] });
  const tete = new Header({ children: [new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: C.bleu, space: 4 } }, spacing: { after: 0 },
    children: [run(ctx.generique ? (s.raison_sociale || SOCIETE.nom) + " — " + titre : titre + " — Appel d'offres n° " + ref + " — " + (ctx.moa || "maître d'ouvrage non renseigné"), { size: 18, color: C.gris })] })] });
  const d = new Document({
    creator: "MP Manager", title: ctx.generique ? titre + " — " + (s.raison_sociale || SOCIETE.nom) : titre + " — AO " + ref, description: ctx.objet || "",
    features: { updateFields: !!o.sommaire },
    styles: {
      default: { document: { run: { font: POLICE, size: 22 }, paragraph: { spacing: { after: 120, line: 276 } } },
        heading1: { run: { font: POLICE, size: 36, bold: true, color: C.bleu }, paragraph: { spacing: { before: 480, after: 240 }, keepNext: true, outlineLevel: 0 } },
        heading2: { run: { font: POLICE, size: 28, bold: true, color: C.bleu }, paragraph: { spacing: { before: 360, after: 180 }, keepNext: true, outlineLevel: 1 } },
        heading3: { run: { font: POLICE, size: 24, bold: true, color: C.bleu2 }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, outlineLevel: 2 } },
        title: { run: { font: POLICE, size: 44, bold: true, color: C.bleu }, paragraph: { spacing: { before: 0, after: 240 }, keepNext: true, alignment: AlignmentType.CENTER } } }
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: MARGE, bottom: MARGE, left: MARGE, right: MARGE, header: 567, footer: 567 } }, titlePage: garde },
      headers: garde ? { default: tete, first: new Header({ children: [vide()] }) } : { default: tete },
      footers: garde ? { default: pied, first: new Footer({ children: [vide()] }) } : { default: pied },
      children: corps
    }]
  });
  return Packer.toBuffer(d);
}
/* Note de relecture interne : les citations du dossier qui fondent le document, à retirer avant dépôt. */
function noteRelecture(lignes) {
  if (!lignes.length) return [];
  return [
    p("Note de relecture interne — sources du dossier (à retirer avant dépôt)", { bold: true, size: 36, color: C.bleu, brut: true, align: AlignmentType.LEFT, before: 0, after: 240 }), // hors sommaire : la note se retire avant dépôt
    p("Chaque passage ci-dessous reprend une exigence du dossier de consultation. Cette note sert à la relecture et ne fait pas partie du document remis.", { note: true, size: 20 }),
    tableau(["Chapitre", "Passage", "Source", "Extrait du dossier"], lignes, [1600, 2800, 1800, 3438])
  ];
}
/* Déclaration sur l'honneur : modèle réglementaire générique pré-rempli ; le modèle joint au DCE prime. */
async function declarationHonneur(ctx) {
  const s = ctx.societe || {};
  const lignes = [
    p("Je soussigné : [nom et prénom du signataire], agissant en qualité de [qualité] au nom et pour le compte de " + (s.raison_sociale || "[société]") + ", au capital de " + (s.capital_social || "[capital]") + ",", {}),
    p("adresse du domicile élu : " + ([s.adresse, s.cp, s.ville].filter(Boolean).join(" ") || "[adresse]") + ",", {}),
    p("affiliée à la CNSS sous le n° " + (s.cnss || "[CNSS]") + ", inscrite au registre du commerce de " + (s.ville_rc || "[ville]") + " sous le n° " + (s.rc || "[RC]") + ", n° de patente " + (s.patente || "[patente]") + ", ICE " + (s.ice || "[ICE]") + ", identifiant fiscal " + (s.if || "[IF]") + ",", {}),
    p("titulaire du compte bancaire RIB n° " + (s.rib || "[RIB]") + ",", { after: 200 }),
    p("déclare sur l'honneur :", { bold: true }),
    p("1. m'engager à couvrir, dans les limites fixées dans le cahier des charges, par une police d'assurance, les risques découlant de mon activité professionnelle ;"),
    p("2. que je remplis les conditions prévues par la réglementation des marchés publics pour être admis à concourir ;"),
    p("3. m'engager, si j'envisage de recourir à la sous-traitance, à m'assurer que les sous-traitants remplissent également les conditions prévues par la réglementation et à ne pas sous-traiter plus de la part autorisée du montant du marché, ni le lot ou le corps d'état principal ;"),
    p("4. m'engager à ne pas recourir par moi-même ou par personne interposée à des pratiques de fraude ou de corruption, ni à faire, par moi-même ou par personne interposée, des promesses, des dons ou des présents en vue d'influer sur les procédures de conclusion du marché et de son exécution ;"),
    p("5. ne pas être en situation de conflit d'intérêt ;"),
    p("6. certifier l'exactitude des renseignements contenus dans la présente déclaration sur l'honneur et dans les pièces fournies dans mon dossier de candidature ;"),
    p("7. reconnaître avoir pris connaissance des sanctions prévues par la réglementation des marchés publics, relatives à l'inexactitude de la déclaration sur l'honneur.", { after: 240 }),
    p("Fait à " + (s.ville || "[ville]") + ", le [date]", {}),
    p("Signature et cachet du concurrent : [à signer]", { bold: true, after: 300 }),
    p("Mention de contrôle : texte générique pré-rempli par MP. Le modèle fourni par le maître d'ouvrage dans le DCE prime" + (ctx.modeleDce ? " (" + ctx.modeleDce + ")" : "") + " : le comparer ligne à ligne avant signature.", { note: true, size: 18 })
  ];
  return documentWord("Déclaration sur l'honneur", lignes, ctx, { garde: false });
}
async function acteEngagement(ctx) {
  const s = ctx.societe || {}, t = ctx.totaux || {};
  const montantTxt = (n) => (n ? fmt(n) + " DH (" + MPEtude.montantEnLettres(n) + ")" : "[à compléter : montant du bordereau]");
  const avert = t.sans_pa ? "Attention : " + t.sans_pa + " article(s) sans PA connu (« à consulter ») ne sont pas chiffrés ; le montant ci-dessous est incomplet tant qu'ils ne le sont pas." : null;
  const enfants = [
    p("A — Partie réservée au maître d'ouvrage", { bold: true }),
    p("Appel d'offres ouvert sur offres de prix n° " + (ctx.ref || "[réf]") + " du [date de la séance d'ouverture]."),
    p("Objet du marché : " + (ctx.objet || "[objet]"), { after: 200 }),
    p("B — Partie réservée au concurrent", { bold: true }),
    p("Je soussigné : [nom et prénom], agissant en qualité de [qualité] au nom et pour le compte de " + (s.raison_sociale || "[société]") + ", au capital de " + (s.capital_social || "[capital]") + ", adresse du siège : " + ([s.adresse, s.cp, s.ville].filter(Boolean).join(" ") || "[adresse]") + ", RC " + (s.rc || "[RC]") + " (" + (s.ville_rc || "[ville]") + "), patente " + (s.patente || "[patente]") + ", CNSS " + (s.cnss || "[CNSS]") + ", ICE " + (s.ice || "[ICE]") + ", IF " + (s.if || "[IF]") + ",", {}),
    p("après avoir pris connaissance du dossier d'appel d'offres et apprécié sous ma responsabilité la nature et les difficultés des prestations à exécuter, remets, revêtu de ma signature, un bordereau des prix et un détail estimatif établis conformément aux cadres figurant au dossier d'appel d'offres, et m'engage à exécuter lesdites prestations conformément au cahier des prescriptions spéciales et moyennant les prix que j'ai établis moi-même, lesquels font ressortir :", {}),
    tableau(["", "Montant"], [["Montant hors TVA", montantTxt(t.ht)], ["Taux de la TVA", "20 %"], ["Montant de la TVA", montantTxt(t.tva)], ["Montant TVA comprise", montantTxt(t.ttc)]], [3600, 6100]),
    p("", {}),
    p("Le maître d'ouvrage se libérera des sommes dues en faisant donner crédit au compte n° " + (s.rib || "[RIB]") + " ouvert auprès de " + (s.banque || "[banque]") + ".", {}),
    p("Fait à " + (s.ville || "[ville]") + ", le [date]   —   Signature et cachet : [à signer]", { bold: true, after: 240 }),
    p("Mention de contrôle : le modèle d'acte d'engagement du DCE prime" + (ctx.modeleDce ? " (" + ctx.modeleDce + ")" : "") + ". Montant en lettres calculé par MP à partir du bordereau chiffré, à recontrôler.", { note: true, size: 18 })
  ];
  if (avert) enfants.splice(5, 0, p(avert, { bold: true, color: C.rouge }));
  return documentWord("Acte d'engagement", enfants, ctx, { garde: false });
}
/* ========================= MÉMOIRE TECHNIQUE — format du kit AO ========================= */
/* Kit AO (DG 04/12/2026, méthode Kénitra avril 2026) : 9 chapitres pour un marché de travaux (7 pour fournitures / services), optimisés sur la
 * grille Nt/100 quand le RC en donne une (points affichés dans les titres), cartes de sous-phase (objectif / période / acteurs / livrables /
 * points de contrôle), jalons du CPS replacés dans le planning, démonstration de respect du délai, Gantt hebdomadaire, chemin critique,
 * PERT simplifié, HSE, PAQ, références, annexes avec liste de contrôle avant dépôt. La narration rendue par l'IA (CHAPITRE / PARA) alimente
 * chaque chapitre ; tout ce que MP ne sait pas est écrit « [à compléter par Neurones : …] » et ressort en jaune. Rien n'est inventé. */
const COULEURS_PHASES = ["70AD47", "4472C4", "ED7D31", "FFD966", "A5A5A5", "E94B3C", "7030A0", "9DC3E6"];
/* Position d'une échéance du CPS dans un planning de n semaines : « 7 jours après l'OS » → S1 ; « 15 jours avant la réception provisoire » → S(n-2) ;
 * « 30 jours après la réception provisoire » → RP + 5 semaines ; sans nombre → « à caler ». */
function semaineJalon(echeance, n) {
  const e = MPEtude.sansAccents(String(echeance || "")).toLowerCase();
  const m = e.match(/(\d+)\s*(jours?|j\b|semaines?|sem\b|mois)/);
  if (!m) return { s: null, libelle: "à caler (échéance sans durée chiffrée)" };
  const q = parseInt(m[1], 10), u = m[2];
  const sem = /mois/.test(u) ? Math.ceil(q * 4.33) : (/sem/.test(u) ? q : Math.max(1, Math.ceil(q / 7)));
  const rp = /reception|\brp\b|achevement|fin des travaux/.test(e);
  if (rp && /avant|j\s*-|moins/.test(e)) { const s = Math.max(1, (n || sem + 1) - sem); return { s, libelle: "S" + s + " (" + q + " " + u + " avant la réception)" }; }
  if (rp) return { s: (n || 0) + sem, libelle: "RP + " + sem + " semaine" + (sem > 1 ? "s" : "") + " (S" + ((n || 0) + sem) + ")" };
  return { s: sem, libelle: "S" + sem + (/ordre de service|\bos\b|notification|demarrage|commencement/.test(e) ? " (après l'ordre de service)" : "") };
}
/* Points de la grille du RC par chapitre : encadrement (N1), méthodologie (N2.1), planning (N2.2) ; null si le RC ne note pas ce chapitre. */
function pointsParChapitre(notation) {
  const out = { encadrement: 0, methodologie: 0, planning: 0 }, vu = { encadrement: false, methodologie: false, planning: false };
  (notation || []).forEach((x) => {
    const c = MPEtude.sansAccents(String(x.critere || "")).toLowerCase(), pts = x.points || 0;
    if (/encadrement|personnel|equipe|cadres?|cv\b|moyens humains|n1\b/.test(c)) { out.encadrement += pts; vu.encadrement = true; }
    else if (/planning|delai|calendrier|gantt|n2\.?2/.test(c)) { out.planning += pts; vu.planning = true; }
    else if (/methodolog|organisation|approche|n2\.?1/.test(c)) { out.methodologie += pts; vu.methodologie = true; }
  });
  return { encadrement: vu.encadrement ? out.encadrement : null, methodologie: vu.methodologie ? out.methodologie : null, planning: vu.planning ? out.planning : null };
}
/* Tableau Gantt : une ligne par phase, une colonne par pas (semaine, quinzaine ou mois selon le délai), cases colorées par phase, jalons ★. */
function tableauGantt(phases, semaines, jalons) {
  const n = Math.max(1, semaines || 1), pas = n <= 26 ? 1 : (n <= 52 ? 2 : 4), nb = Math.ceil(n / pas);
  const wLib = 2600, wPer = 1100, wCol = Math.floor((LARGEUR - wLib - wPer) / nb);
  const L = [wLib, wPer].concat(Array(nb).fill(wCol));
  const tete = ["Phase", "Période"].concat(Array.from({ length: nb }, (_, i) => (pas === 1 ? "S" : (pas === 2 ? "Q" : "M")) + (i + 1)));
  const rows = [new TableRow({ tableHeader: true, children: tete.map((t, i) => cell(t, L[i], { entete: true, align: i > 1 ? AlignmentType.CENTER : undefined })) })];
  const marques = {}; (jalons || []).forEach((j) => { if (j.semaine && j.semaine.s) { const k = Math.min(nb - 1, Math.max(0, Math.ceil(j.semaine.s / pas) - 1)); marques[k] = (marques[k] || 0) + 1; } });
  phases.forEach((ph, i) => {
    const deb = Math.floor(ph.debut / pas), fin = Math.max(deb, Math.ceil(ph.fin / pas) - 1), couleur = COULEURS_PHASES[i % COULEURS_PHASES.length];
    const cases = Array.from({ length: nb }, (_, k) => cell(k >= deb && k <= fin ? "" : "", L[k + 2], { fill: k >= deb && k <= fin ? couleur : (i % 2 ? C.fond : C.blanc) }));
    rows.push(new TableRow({ cantSplit: true, children: [cell(ph.nom, L[0], { bold: true, alt: i % 2 === 1 }), cell("S" + (ph.debut + 1) + " – S" + ph.fin, L[1], { alt: i % 2 === 1, align: AlignmentType.CENTER })].concat(cases) }));
  });
  rows.push(new TableRow({ cantSplit: true, children: [cell("Jalons CPS (★)", L[0], { bold: true }), cell(String((jalons || []).filter((j) => j.semaine && j.semaine.s).length) + " jalon(s)", L[1], { align: AlignmentType.CENTER })].concat(Array.from({ length: nb }, (_, k) => cell(marques[k] ? "★" : "", L[k + 2], { align: AlignmentType.CENTER, color: C.rouge, bold: true }))) }));
  return new Table({ width: { size: LARGEUR, type: WidthType.DXA }, columnWidths: L, rows });
}
async function memoireWord(ctx) {
  const r = ctx.resultat || {}, chap = ctx.memoire || [], s = ctx.societe || {}, soc = s.raison_sociale || SOCIETE.nom, faits = r.faits || {};
  const enfants = [], sources = [];
  const H1 = (t) => p(t, { heading: HeadingLevel.HEADING_1 }), H2 = (t) => p(t, { heading: HeadingLevel.HEADING_2 }), H3 = (t) => p(t, { heading: HeadingLevel.HEADING_3 });
  const aCompleter = (t) => p("[à compléter par Neurones : " + t + "]", {});
  const fait = (k) => (faits[k] && faits[k].valeur ? faits[k].valeur + (faits[k].article ? " (" + faits[k].article + ")" : "") : "non relevé dans le dossier — " + MPEtude.A_VERIFIER);
  const art = (x) => x.article || MPEtude.A_VERIFIER;
  const neuf = ctx.typeAo ? (ctx.typeAo !== "fournitures" && ctx.typeAo !== "services") : chap.length !== 7;
  const semaines = (ctx.delai && ctx.delai.semaines) || 0, delaiTexte = (ctx.delai && ctx.delai.texte) || (faits.delai_execution ? faits.delai_execution.valeur : "délai non relevé");
  const articles = ctx.articles || [], phases = semaines ? phasesPlanning(articles, semaines) : [];
  const jalons = (r.jalons || []).map((j) => Object.assign({}, j, { semaine: semaineJalon(j.echeance, semaines) }));
  const pts = pointsParChapitre(r.notation), suffixe = (n, code) => (n != null ? " (" + code + " — " + n + " points)" : "");
  const narration = (num) => { const c = chap.find((x) => String(x.num) === String(num)); if (!c) { enfants.push(aCompleter("texte du chapitre, non rendu par l'analyse")); return; } for (const pa of c.paragraphes) { enfants.push(p(pa.texte, {})); const src = (pa.sources || [])[0]; if (src) sources.push([c.num + ". " + c.titre, String(pa.texte).slice(0, 160), src.fichier.split("/").pop() + (src.page ? ", p. " + src.page : ""), "« " + String(src.extrait || "").slice(0, 300) + " »"]); } };
  const personnel = ctx.personnel || [], outils = ctx.outillage || [], refs = MPEtude.trierReferencesRecentes(ctx.references || []), coffre = ctx.coffre || [];
  const sansJalon = () => enfants.push(p("Aucun jalon contractuel relevé par l'analyse dans le CPS : à vérifier article par article avant dépôt (mémoire d'exécution, échantillons, plans, récolement, garantie).", { color: C.rouge }));

  /* ---- 1. Présentation ---- */
  enfants.push(H1("1. Présentation de l'entreprise"));
  enfants.push(H2("1.1 Identité"));
  enfants.push(tableau(null, identite(s), [3000, 6638], { cle: true }));
  enfants.push(H2("1.2 Qualifications, classifications et certificats"));
  const qualifs = coffre.filter((d) => !d.archive && /^qualification|^certificat/.test(d.type) && MPEtude.versionCourante(d));
  if (qualifs.length) enfants.push(tableau(["Document", "Libellé", "Validité"], qualifs.map((d) => { const v = MPEtude.versionCourante(d); return [MPEtude.libelleDe(MPEtude.COFFRE_TYPES, d.type), d.libelle || "", v.date_validite ? "jusqu'au " + MPEtude.dateFR(v.date_validite) : "sans date de fin"]; }), [3200, 4200, 2238]));
  else enfants.push(aCompleter("certificats de qualification et classification (aucun au coffre des documents)"));
  enfants.push(p("Exigence du dossier : " + fait("qualification") + ".", {}));
  enfants.push(H2("1.3 Domaines d'intervention"));
  enfants.push(tableau(["Domaine", "Prestations"], SOCIETE.domaines.map((d) => [d.nom, d.prestations.join(", ")]), [3000, 6638], { cle: true }));
  enfants.push(H2("1.4 Capacité financière"));
  enfants.push(aCompleter("chiffre d'affaires des trois derniers exercices et attestation bancaire, si le RC les demande"));
  narration(1);

  /* ---- 2. Compréhension ---- */
  enfants.push(H1(neuf ? "2. Compréhension du projet" : "2. Compréhension du besoin"));
  enfants.push(H2("2.1 Données contractuelles"));
  enfants.push(tableau(null, [["Maître d'ouvrage", ctx.moa || "non renseigné"], ["Appel d'offres", (ctx.ref || "non renseigné") + " — " + (ctx.objet || "")], ["Délai d'exécution", fait("delai_execution")], ["Estimation du maître d'ouvrage", fait("estimation")], ["Caution provisoire", fait("caution_provisoire")], ["Visite des lieux", fait("visite_lieux")], ["Date limite de dépôt", fait("date_limite")], ["Validité des offres", fait("validite_offres")], ["Régime de TVA", fait("tva")]], [3000, 6638], { cle: true }));
  enfants.push(H2("2.2 Périmètre technique"));
  const sections = []; for (const a of articles) { const n = a.section || "Prestations"; if (!sections.length || sections[sections.length - 1].nom !== n) sections.push({ nom: n, n: 0 }); sections[sections.length - 1].n++; }
  if (sections.length) enfants.push(tableau(["Sous-ensemble du bordereau", "Nombre de prix"], sections.map((x) => [x.nom, String(x.n)]), [7000, 2638])); else enfants.push(p("Bordereau non lu : périmètre à décrire à la main.", { color: C.rouge }));
  enfants.push(H2("2.3 Marques, normes et certifications imposées"));
  if ((r.marques || []).length) enfants.push(tableau(["Équipement", "Imposé", "Équivalence", "Article"], r.marques.map((m) => [m.equipement, m.imposee, MPEtude.libelleEquivalent(m), art(m)]), [2600, 2600, 2400, 2038])); else enfants.push(p("Aucune marque imposée relevée dans le CPS.", {}));
  enfants.push(H2("2.4 Contraintes et exigences du dossier"));
  const contraintes = (r.eviction || []).map((x) => [ "Admissibilité", x.critere + " : " + x.exigence, art(x)]).concat((r.exigences || []).map((x) => ["Offre technique", x.document + (x.detail ? " — " + x.detail : ""), art(x)]));
  if (r.seuil) contraintes.push(["Notation", "Seuil éliminatoire : " + r.seuil.valeur, r.seuil.article || MPEtude.A_VERIFIER]);
  if (contraintes.length) enfants.push(tableau(["Nature", "Exigence", "Article"], contraintes, [1800, 5800, 2038])); else enfants.push(p("Aucune contrainte particulière relevée au-delà des pièces du RC.", {}));
  narration(2);

  if (neuf) {
    /* ---- 3. Encadrement ---- */
    enfants.push(H1("3. Encadrement technique du projet" + suffixe(pts.encadrement, "N1")));
    enfants.push(H2("3.1 Organigramme du projet"));
    enfants.push(p("Chef de projet (interlocuteur unique du maître d'ouvrage) → chef de chantier → équipes par corps d'état ; responsable qualité et responsable HSE rattachés au chef de projet.", {}));
    enfants.push(aCompleter("organigramme nominatif (schéma) à insérer"));
    enfants.push(H2("3.2 Personnel affecté au marché"));
    if (personnel.length) enfants.push(tableau(["Nom", "Fonction", "Certifications techniques"], personnel.map((x) => [x.nom, x.poste || "non renseignée", certificationsTexte(x.certifications)]), [2800, 2400, 4438]));
    else enfants.push(aCompleter("noms de l'équipe (onglet Dossier → « Choisir les noms ») — CV signés, diplômes certifiés et bordereaux CNSS à joindre"));
    enfants.push(H2("3.3 Fiches des cadres-clés"));
    (personnel.length ? personnel : [{ nom: "[à compléter par Neurones : nom du chef de projet]", poste: "Chef de projet" }, { nom: "[à compléter par Neurones : nom du chef de chantier]", poste: "Chef de chantier" }]).forEach((x) => {
      enfants.push(H3(x.nom + " — " + (x.poste || "fonction à préciser")));
      enfants.push(tableau(null, [["Diplôme", "[à compléter par Neurones : diplôme et année]"], ["Expérience", "[à compléter par Neurones : années d'expérience et postes tenus]"], ["Certifications", certificationsTexte(x.certifications) || "[à compléter par Neurones : certifications]"], ["Références similaires", "[à compléter par Neurones : projets achevés comparables, montants, années]"], ["Pièces à joindre", "CV signé, copie certifiée du diplôme, bordereau CNSS"]], [3000, 6638], { cle: true }));
    });
    narration(3);
  }

  /* ---- 4. Méthodologie ---- */
  const nM = neuf ? 4 : 3;
  enfants.push(H1(nM + ". " + (neuf ? "Méthodologie d'exécution des travaux" : "Solution proposée, conformité et méthodologie") + suffixe(pts.methodologie, "N2.1")));
  if (!neuf && (ctx.conformite || []).length) { enfants.push(H2(nM + ".1 Conformité de la solution au CPS")); enfants.push(tableau(["Prix", "Exigence du CPS", "Réponse", "Article"], ctx.conformite.map((c) => [c.num, c.exigence, "Conforme" + (c.fourniture === "option" ? " (option à prévoir)" : ""), c.article || MPEtude.A_VERIFIER]), [800, 5400, 1800, 1638])); }
  enfants.push(H2(nM + "." + (neuf ? 1 : 2) + " Synthèse des phases"));
  if (phases.length) enfants.push(tableau(["Phase", "Période", "Contenu"], phases.map((ph, i) => ["Phase " + (i + 1) + " — " + ph.nom, "S" + (ph.debut + 1) + " à S" + ph.fin, i === 0 ? "Études d'exécution, plans, échantillons, commandes" : (i === phases.length - 1 ? "Essais, recettes, formation, DOE, réception" : "Exécution des prestations du sous-ensemble, contrôles, attachements")]), [3400, 1600, 4638]));
  else enfants.push(p("Délai d'exécution non relevé dans le dossier : le découpage en phases se cale une fois le délai connu (" + delaiTexte + ").", { color: C.rouge }));
  enfants.push(H2(nM + "." + (neuf ? 2 : 3) + " Jalons contractuels du CPS et position dans le planning"));
  if (jalons.length) enfants.push(tableau(["Jalon", "Échéance (CPS)", "Article", "Position planning", "Sanction"], jalons.map((j) => [j.libelle, j.echeance, art(j), j.semaine.libelle, j.sanction || "aucune mentionnée"]), [2400, 2200, 1200, 2000, 1838])); else sansJalon();
  enfants.push(H2(nM + "." + (neuf ? 3 : 4) + " Phases détaillées"));
  phases.forEach((ph, i) => {
    enfants.push(p("PHASE " + (i + 1) + " — " + ph.nom.toUpperCase() + "   |   S" + (ph.debut + 1) + " à S" + ph.fin, { bold: true, color: C.blanc, brut: true, before: 240, after: 80, align: AlignmentType.LEFT, fill: C.bleu }));
    const dedans = jalons.filter((j) => j.semaine.s && j.semaine.s > ph.debut && j.semaine.s <= ph.fin);
    enfants.push(tableau(null, [["Objectif", i === 0 ? "Préparer et sécuriser l'exécution : études, visas, approvisionnements" : (i === phases.length - 1 ? "Recetter, former, documenter et réceptionner" : "Réaliser « " + ph.nom + " » conformément au CPS, sans reprise")], ["Période", "Semaines " + (ph.debut + 1) + " à " + ph.fin], ["Acteurs principaux", i === 0 ? "Chef de projet, bureau d'études, acheteur" : "Chef de chantier, techniciens, chef de projet"], ["Livrables", i === 0 ? "Plans d'exécution visés, fiches techniques agréées, planning détaillé" : (i === phases.length - 1 ? "PV d'essais, dossier des ouvrages exécutés, PV de réception" : "Attachements, rapports de contrôle, PV d'essais partiels")], ["Points de contrôle / d'arrêt", dedans.length ? dedans.map((j) => j.libelle + " (" + j.semaine.libelle + ")").join(" ; ") : "Revue hebdomadaire d'avancement avec le maître d'ouvrage"]], [3000, 6638], { cle: true }));
  });
  narration(nM);
  if (!neuf) narration(4);

  /* ---- 5. Planning ---- */
  const nP = neuf ? 5 : 4;
  if (neuf) enfants.push(H1("5. Planning des travaux" + suffixe(pts.planning, "N2.2")));
  else enfants.push(H2("4.5 Planning"));
  enfants.push(H2(nP + ".1 Démonstration de respect du délai contractuel"));
  const demo = [["Ordre de service", "S1", "point de départ"], ["Réception provisoire", semaines ? "S" + semaines + " (" + delaiTexte + ")" : "délai non relevé", faits.delai_execution ? "Conforme " + (faits.delai_execution.article || "au CPS") : MPEtude.A_VERIFIER]].concat(jalons.map((j) => [j.libelle, j.semaine.libelle, j.semaine.s ? "Conforme " + art(j) : "à caler — " + art(j)]));
  enfants.push(tableau(["Indicateur", "Position planning", "Conformité CPS"], demo, [3800, 3000, 2838]));
  enfants.push(p("Sécurisation du délai : commandes des matériels critiques dès la première semaine, parallélisation des études et des approvisionnements, marche à blanc avant la réception, fournisseur de secours identifié pour chaque matériel critique, revue d'avancement hebdomadaire avec le maître d'ouvrage.", {}));
  enfants.push(H2(nP + ".2 Planning général (Gantt)"));
  if (phases.length) { enfants.push(p("Une colonne par " + (semaines <= 26 ? "semaine" : (semaines <= 52 ? "quinzaine" : "mois")) + " ; ★ = semaine d'un jalon du CPS.", { size: 18, color: C.gris })); enfants.push(tableauGantt(phases, semaines, jalons)); }
  else enfants.push(p("Gantt à établir une fois le délai connu.", { color: C.rouge }));
  enfants.push(H2(nP + ".3 Chemin critique et PERT simplifié"));
  if (phases.length) enfants.push(tableau(["Tâche", "Durée (sem.)", "Prédécesseur", "Début au plus tôt", "Marge", "Critique"], phases.map((ph, i) => ["T" + (i + 1) + " — " + ph.nom, String(Math.max(1, ph.fin - ph.debut)), i ? "T" + i : "—", "S" + (ph.debut + 1), i === 0 || i === phases.length - 1 ? "0" : String(Math.max(0, (phases[i + 1] ? phases[i + 1].debut : ph.fin) - ph.fin)), i === 0 || i === phases.length - 1 || (phases[i + 1] && phases[i + 1].debut <= ph.fin) ? "★ oui" : "non"]), [3200, 1200, 1400, 1500, 1000, 1338]));
  enfants.push(H2(nP + ".4 Échéancier du matériel et des effectifs"));
  if (sections.length && phases.length) enfants.push(tableau(["Sous-ensemble", "Livraison sur site", "Mise en œuvre"], sections.map((x, i) => { const ph = phases[Math.min(i + 1, phases.length - 1)]; return [x.nom, "S" + Math.max(1, ph.debut), "S" + (ph.debut + 1) + " à S" + ph.fin]; }), [4600, 2400, 2638]));
  enfants.push(aCompleter("évolution des effectifs par trimestre et par poste (chef de chantier, techniciens, câbleurs, électriciens)"));
  narration(nP);

  /* ---- 6. Moyens matériels / 5. Moyens humains et matériels ---- */
  const nMoy = neuf ? 6 : 5;
  enfants.push(H1(nMoy + ". " + (neuf ? "Moyens matériels mobilisés" : "Moyens humains et matériels")));
  if (!neuf) { enfants.push(H2(nMoy + ".1 Personnel affecté")); enfants.push(personnel.length ? tableau(["Nom", "Fonction", "Certifications techniques"], personnel.map((x) => [x.nom, x.poste || "non renseignée", certificationsTexte(x.certifications)]), [2800, 2400, 4438]) : aCompleter("noms de l'équipe (onglet Dossier → « Choisir les noms »)")); enfants.push(H2(nMoy + ".2 Matériel et outillage")); }
  if (outils.length) for (const g of parCategorie(outils)) { enfants.push(H3(g.categorie + " (" + g.outils.length + ")")); enfants.push(tableau(["Désignation", "Marque et modèle", "État"], g.outils.map((o) => [o.designation || "non renseignée", [o.marque, o.modele].filter(Boolean).join(" ") || "non renseignés", etatOutil(o.etat)]), [4400, 3200, 2038])); }
  else enfants.push(p("Inventaire de l'outillage : aucun équipement lu dans l'ERP à la date du " + jourFR() + ".", { color: C.rouge }));
  enfants.push(p("Laboratoire et moyens de test : " + SOCIETE.laboratoire.join(", ") + ". " + SOCIETE.chiffres.vehicules + " véhicules d'intervention, " + SOCIETE.locaux_m2 + " m² de locaux.", {}));
  narration(nMoy);

  if (neuf) {
    /* ---- 7. HSE ---- */
    enfants.push(H1("7. Hygiène, sécurité et environnement"));
    enfants.push(H2("7.1 Organisation et plan de prévention"));
    enfants.push(p("Un plan particulier de sécurité et de protection de la santé (PPSPS) est remis avant tout démarrage ; il couvre l'analyse des risques par tâche, les modes opératoires, la coactivité et le plan de circulation. Un responsable HSE est désigné pour le chantier.", {}));
    enfants.push(aCompleter("nom du responsable HSE et habilitations détenues"));
    enfants.push(H2("7.2 Habilitations électriques et équipements de protection"));
    enfants.push(tableau(["Opération", "Habilitation", "Protection"], [["Travaux hors tension BT", "B1V / B2V, BC pour la consignation", "EPI de base, VAT, cadenas de consignation"], ["Interventions BT", "BR", "Gants isolants, écran facial, tapis isolant"], ["Travaux en hauteur", "Formation échafaudage / nacelle", "Harnais, ligne de vie, périmètre balisé"], ["Câblage et tirage", "Sensibilisation chantier", "Casque, gants, chaussures, lunettes"]], [3200, 3200, 3238]));
    enfants.push(H2("7.3 Suivi, formation et environnement"));
    enfants.push(p("Accueil sécurité de chaque intervenant, quart d'heure sécurité hebdomadaire, registre des incidents et presqu'accidents, tri et évacuation des déchets (câbles, emballages, DEEE) par filières agréées, nettoyage du site en fin de journée.", {}));
    narration(7);
    /* ---- 8. PAQ ---- */
    enfants.push(H1("8. Plan d'assurance qualité"));
    const iso = coffre.filter((d) => !d.archive && d.type === "certificat" && /iso/i.test(d.libelle || ""));
    enfants.push(p(iso.length ? "Système de management certifié : " + iso.map((d) => d.libelle).join(", ") + " (certificat au coffre des documents)." : "[à compléter par Neurones : certificat ISO 9001 ou description du système qualité]", {}));
    enfants.push(H2("8.1 Points d'arrêt et contrôles"));
    const pa = jalons.filter((j) => j.sanction).map((j) => [j.libelle, j.semaine.libelle, j.sanction]);
    enfants.push(tableau(["Point d'arrêt", "Position", "Enjeu"], [["Validation des plans d'exécution", phases.length ? "S" + Math.max(1, phases[0].fin) : "à caler", "aucune pose sans plan visé"], ["Agrément des matériels et échantillons", jalons.find((j) => /echantillon|agrement|materiel/i.test(MPEtude.sansAccents(j.libelle))) ? jalons.find((j) => /echantillon|agrement|materiel/i.test(MPEtude.sansAccents(j.libelle))).semaine.libelle : "avant toute commande", "conformité au CPS et aux marques imposées"], ["Essais et recettes", phases.length ? "S" + (phases[phases.length - 1].debut + 1) : "à caler", "PV d'essais signés avant réception"]].concat(pa), [3600, 2400, 3638]));
    enfants.push(H2("8.2 Traitement des non-conformités et documentation"));
    enfants.push(p("Toute non-conformité est enregistrée, analysée (cause, action corrective, délai), vérifiée à la clôture ; le dossier des ouvrages exécutés rassemble plans de récolement, fiches techniques, rapports de mesure (cuivre, fibre), notices et PV de formation.", {}));
    narration(8);
    /* ---- 9. Références ---- */
    enfants.push(H1("9. Références sur projets similaires"));
  } else {
    enfants.push(H1("6. Garantie, maintenance et qualité"));
    enfants.push(p("Garantie : " + ((r.clauses || []).find((c) => c.cle === "reception" && !c.absent) ? (r.clauses || []).find((c) => c.cle === "reception").valeur : "selon le CPS — à vérifier") + ". Support et maintenance assurés par les équipes de " + soc + " (" + SOCIETE.chiffres.vehicules + " véhicules, deux sites).", {}));
    narration(6);
    enfants.push(H1("7. Références sur projets similaires"));
  }
  if (refs.length) {
    enfants.push(p(refs.length + " référence" + (refs.length > 1 ? "s" : "") + " présentée" + (refs.length > 1 ? "s" : "") + ", de la plus récente à la plus ancienne ; les attestations de bonne exécution sont jointes au dossier.", {}));
    enfants.push(tableau(["Réception", "Client", "Objet", "Marché n°", "Montant TTC", "Attestation"], refs.map((x) => ligneReference(x, coffre)), [1200, 1900, 3200, 1200, 1300, 838]));
  } else enfants.push(aCompleter("références similaires (onglet Dossier → « Choisir les références »)"));
  narration(neuf ? 9 : 7);

  /* ---- Annexes ---- */
  enfants.push(H1("Annexes — liste de contrôle avant dépôt"));
  const pieces = r.pieces || [];
  const groupe = (cle, titre) => { const l = pieces.filter((x) => x.dossier === cle); if (!l.length) return; enfants.push(H2(titre)); enfants.push(tableau(["Pièce", "Article", "Précision"], l.map((x) => [x.piece, x.article || MPEtude.A_VERIFIER, x.precision || ""]), [5000, 1800, 2838])); };
  groupe("ADMINISTRATIF", "A. Dossier administratif"); groupe("TECHNIQUE", "B. Dossier technique"); groupe("ADDITIF", "C. Dossier additif"); groupe("OFFRE_TECHNIQUE", "D. Offre technique"); groupe("FINANCIER", "E. Offre financière");
  enfants.push(H2("F. Liste de contrôle finale"));
  const controle = [
    ["Pièces du RC toutes présentes, signées par le signataire habilité", "RC"],
    ["Offre financière : acte d'engagement = BPDE (chiffres et lettres), aucun prix à zéro", "RC"],
    ["Écart avec l'estimation dans la zone ± 20 % (bordereau MP, feuille Synthèse)", "bordereau"],
    ["Une seule marque par article ; équivalences documentées", "CPS"]
  ].concat((r.exigences || []).map((x) => [x.document + (x.detail ? " — " + x.detail : ""), art(x)])).concat(r.seuil ? [["Note technique au-dessus du seuil : " + r.seuil.valeur, r.seuil.article || MPEtude.A_VERIFIER]] : []).concat((r.eviction || []).map((x) => ["Admissibilité : " + x.critere + " — " + x.exigence, art(x)]));
  enfants.push(tableau(["Point à vérifier", "Source"], controle, [7400, 2238]));
  return documentWord("Mémoire technique", enfants, ctx, { sousTitre: "Note méthodologique — " + (neuf ? 9 : 7) + " chapitres, format du kit AO", sommaire: true, annexe: noteRelecture(sources) });
}
/* Liste de contrôle de dépôt (kit AO, DG 04/12/2026) : pièces du RC par dossier, exigences de forme, admissibilité, seuil de notation,
 * cohérence financière, jalons à préparer dès l'OS. Document interne, à cocher avant le pli ; rien d'inventé : chaque ligne cite son article. */
function lignesControle(r, ctx) {
  const art = (x) => x.article || MPEtude.A_VERIFIER, out = [];
  (r.pieces || []).forEach((x) => out.push([MPEtude.libelleDe(MPEtude.DOSSIERS, x.dossier) || x.dossier, x.piece + (x.precision ? " (" + x.precision + ")" : ""), art(x)]));
  (r.exigences || []).forEach((x) => out.push(["Forme de l'offre", x.document + (x.detail ? " — " + x.detail : ""), art(x)]));
  (r.eviction || []).forEach((x) => out.push(["Admissibilité", x.critere + " : " + x.exigence, art(x)]));
  if (r.seuil) out.push(["Notation", "Note technique au-dessus du seuil : " + r.seuil.valeur, r.seuil.article || MPEtude.A_VERIFIER]);
  (r.marques || []).forEach((m) => out.push(["Conformité", m.equipement + " : " + m.imposee + " — " + MPEtude.libelleEquivalent(m) + ", une seule marque par article", art(m)]));
  out.push(["Offre financière", "Acte d'engagement = bordereau (chiffres et lettres), aucun prix à zéro, bordereau signé", "RC"]);
  out.push(["Offre financière", "Écart avec l'estimation dans la zone ± 20 % (bordereau MP, feuille Synthèse)" + (ctx && ctx.totaux && ctx.totaux.ecart != null ? " — actuellement " + (ctx.totaux.ecart > 0 ? "+" : "") + ctx.totaux.ecart + " %" : ""), "bordereau"]);
  out.push(["Caution provisoire", (r.faits && r.faits.caution_provisoire ? r.faits.caution_provisoire.valeur : "montant à vérifier") + " — récépissé ou caution bancaire dans le pli", r.faits && r.faits.caution_provisoire ? (r.faits.caution_provisoire.article || MPEtude.A_VERIFIER) : MPEtude.A_VERIFIER]);
  out.push(["Dépôt", "Date, heure et lieu : " + [r.faits && r.faits.date_limite && r.faits.date_limite.valeur, r.faits && r.faits.heure_limite && r.faits.heure_limite.valeur, r.faits && r.faits.lieu_depot && r.faits.lieu_depot.valeur].filter(Boolean).join(" ") || "à vérifier", r.faits && r.faits.date_limite ? (r.faits.date_limite.article || MPEtude.A_VERIFIER) : MPEtude.A_VERIFIER]);
  out.push(["Dépôt", "Signature et cachet par le signataire habilité sur chaque pièce qui l'exige ; aucune réserve ni restriction dans l'offre", "RC"]);
  (r.jalons || []).slice(0, 6).forEach((j) => out.push(["Après notification", j.libelle + " : " + j.echeance + (j.sanction ? " (" + j.sanction + ")" : ""), art(j)]));
  return out;
}
async function checklistWord(ctx) {
  const r = ctx.resultat || {}, lignes = lignesControle(r, ctx), enfants = [];
  enfants.push(p("À cocher avant la fermeture du pli. Chaque ligne cite l'article du dossier qui la fonde ; une ligne « à vérifier » n'a pas de source dans l'analyse et se contrôle à la main.", { italic: true }));
  enfants.push(tableau(["Fait", "Dossier", "Point à vérifier", "Source"], lignes.map((l) => ["☐", l[0], l[1], l[2]]), [600, 1800, 5400, 1838]));
  enfants.push(p(lignes.length + " points de contrôle — " + (r.pieces || []).length + " pièces du RC, " + (r.exigences || []).length + " exigences de forme, " + (r.eviction || []).length + " critères d'admissibilité.", { size: 18, color: C.gris }));
  return documentWord("Liste de contrôle de dépôt", enfants, ctx, { garde: false });
}
async function moyensMateriels(ctx) {
  const outils = ctx.outillage || [];
  const lignes = outils.map((o) => [o.categorie || "non renseignée", o.designation || "non renseignée", [o.marque, o.modele].filter(Boolean).join(" ") || "non renseignés", etatOutil(o.etat)]);
  return documentWord("Moyens matériels", [
    p("1. Matériel affecté au chantier", { heading: HeadingLevel.HEADING_1 }),
    p("Liste tirée de l'outillage de Neurones (ERP, lecture seule) le " + jourFR() + " : " + outils.length + " équipement(s).", {}),
    lignes.length ? tableau(["Catégorie", "Désignation", "Marque et modèle", "État"], lignes, [2300, 3600, 2500, 1300]) : p("Aucun outillage enregistré dans l'ERP.", { color: C.rouge }),
    p("À compléter : appareils de test et de certification exigés par le CPS s'ils ne figurent pas dans la liste.", { note: true })
  ], ctx, { sousTitre: "Matériel affecté au chantier" });
}
/* Une ligne par certification : intitulé, organisme, état à la date de dépôt (expirée = nommée, jamais tue). */
function certificationsTexte(certs) {
  if (!certs || !certs.length) return "aucune certification enregistrée";
  return certs.map((c) => MPEtude.libelleCertification(c) + (c.numero ? ", n° " + c.numero : "") + " — " + (c.etat ? c.etat.libelle : (c.date_validite ? "valide jusqu'au " + MPEtude.dateFR(c.date_validite) : "sans date de fin de validité"))).join("\n");
}
async function moyensHumains(ctx) {
  const choix = ctx.personnel || [];
  return documentWord("Moyens humains", [
    p("1. Personnel affecté au marché", { heading: HeadingLevel.HEADING_1 }),
    p(ctx.personnelValide ? "Personnel choisi et validé dans MP ; certifications tirées du référentiel des certifications des salariés à la date du document." : "PROPOSITION non validée : les noms se choisissent dans l'onglet Dossier (« Choisir les noms »).", { bold: !ctx.personnelValide, color: ctx.personnelValide ? undefined : "B3261E" }),
    choix.length ? tableau(["Nom", "Fonction", "Certifications techniques"], choix.map((x) => [x.nom, x.poste || "non renseignée", certificationsTexte(x.certifications)]), [2800, 2400, 4438]) : p("Aucun nom retenu.", {})
  ], ctx, { sousTitre: "Encadrement et personnel affectés au marché" });
}
/* Note « Moyens humains et techniques » (demande du DG 03/12/2026) : UNE pièce, utilisable pour TOUTE offre (AO public, consultation
 * privée, dossier de présentation). Sources, toutes nommées : identité et outillage = ERP ; effectif = RH (lecture seule, nom et fonction) ;
 * présentation, domaines, partenariats, laboratoire, références = site public (api/etude/societe-presentation.js, daté) ; certifications =
 * référentiel MP s'il est renseigné, sinon celles publiées. Mode AO (ctx.ref) : page de garde d'AO, personnel affecté, engagement signé.
 * Mode générique (ctx.generique) : page de garde d'entreprise, effectif complet, pas de bandeau brouillon. */
/* État de l'outillage tel que saisi dans l'ERP (code) → libellé lisible : a_reparer → « à réparer », hors_service → « hors service ». */
function etatOutil(e) { if (e == null || e === "") return "non renseigné"; return String(e).replace(/_/g, " ").replace(/^a /, "à "); }
function parCategorie(outils) {
  const g = {}; const ordre = [];
  for (const o of outils || []) { const k = o.categorie || "Autre matériel"; if (!g[k]) { g[k] = []; ordre.push(k); } g[k].push(o); }
  ordre.sort((a, b) => a.localeCompare(b, "fr"));
  return ordre.map((k) => ({ categorie: k, outils: g[k] }));
}
function effectifParFonction(effectif) {
  const g = {};
  // Regroupement insensible à la casse, aux accents et aux espaces (« Technicien » et « TECHNICIEN » = une ligne), libellé affiché en majuscules.
  for (const p of effectif || []) { const brut = String(p.poste || "").replace(/\s+/g, " ").trim(); const k = brut ? MPEtude.sansAccents(brut).toUpperCase() : "fonction non renseignée"; if (!g[k]) g[k] = { label: brut ? brut.toUpperCase() : "fonction non renseignée", n: 0 }; g[k].n++; }
  return Object.keys(g).sort((a, b) => g[b].n - g[a].n || g[a].label.localeCompare(g[b].label, "fr")).map((k) => [g[k].label, String(g[k].n)]);
}
/* Certifications à présenter : le référentiel MP (fiches actives, regroupées par intitulé avec le nombre de titulaires) s'il contient
 * quelque chose, sinon la liste publiée sur le site. Renvoie { lignes: [[certification, organisme, titulaires]], source }. */
function certificationsPresentees(certs) {
  const actives = (certs || []).filter((c) => c && !c.archive);
  if (actives.length) {
    const g = {};
    for (const c of actives) { const k = MPEtude.libelleCertification(c); if (!g[k]) g[k] = { organisme: c.organisme || "—", noms: [] }; if (c.personne_nom && g[k].noms.indexOf(c.personne_nom) < 0) g[k].noms.push(c.personne_nom); }
    return { source: "référentiel des certifications des salariés (MP)", lignes: Object.keys(g).sort((a, b) => a.localeCompare(b, "fr")).map((k) => [k, g[k].organisme, g[k].noms.length + " collaborateur" + (g[k].noms.length > 1 ? "s" : "")]) };
  }
  return { source: "certifications publiées (" + SOCIETE.source + ")", lignes: SOCIETE.certifications.map((c) => [c.intitule + " — " + c.domaine, c.organisme, c.n + " collaborateur" + (c.n > 1 ? "s" : "")]) };
}
async function moyensHumainsTechniques(ctx) {
  const s = ctx.societe || {}, soc = s.raison_sociale || SOCIETE.nom, G = !!ctx.generique;
  const affectes = ctx.personnel || [], effectif = ctx.effectif || [], outils = ctx.outillage || [];
  const enfants = [];
  /* 1. L'entreprise */
  enfants.push(p("1. L'entreprise", { heading: HeadingLevel.HEADING_1 }));
  enfants.push(p("1.1 Présentation", { heading: HeadingLevel.HEADING_2 }));
  SOCIETE.presentation.forEach((t) => enfants.push(p(t, {})));
  if (!G) enfants.push(p(soc + " présente ci-dessous les moyens humains et techniques qu'elle mobilise pour l'appel d'offres n° " + (ctx.ref || "[réf]") + " ayant pour objet : " + (ctx.objet || "[objet]") + ".", {}));
  enfants.push(p("« " + SOCIETE.citation + " »", { italic: true, center: true, color: C.gris }));
  enfants.push(p("1.2 Identification", { heading: HeadingLevel.HEADING_2 }));
  enfants.push(tableau(null, identite(s).filter((x) => !(G && x[0] === "RIB")), [3000, 6638], { cle: true })); // le RIB ne figure que sur les pièces d'AO
  enfants.push(p("1.3 Implantations", { heading: HeadingLevel.HEADING_2 }));
  enfants.push(tableau(["Site", "Adresse", "Téléphone"], SOCIETE.sites.map((x) => [x.nom + " — " + x.ville, x.adresse, x.tel]), [2200, 5000, 2438]));
  enfants.push(p(SOCIETE.chiffres.sites + " sites, " + SOCIETE.locaux_m2 + " m² de locaux, " + SOCIETE.chiffres.vehicules + " véhicules d'intervention. Courriel : " + SOCIETE.email + ".", {}));
  enfants.push(p("1.4 Domaines d'expertise", { heading: HeadingLevel.HEADING_2 }));
  enfants.push(p(SOCIETE.domaines.length + " domaines couverts en conception, réalisation et maintenance :", {}));
  enfants.push(tableau(["Domaine", "Prestations"], SOCIETE.domaines.map((d) => [d.nom + "\n" + d.accroche, d.prestations.join("\n")]), [2800, 6838], { cle: true }));
  /* 2. Moyens humains */
  enfants.push(p("2. Moyens humains", { heading: HeadingLevel.HEADING_1 }));
  enfants.push(p("2.1 Effectif", { heading: HeadingLevel.HEADING_2 }));
  if (effectif.length) {
    enfants.push(p("Effectif en activité au " + jourFR() + " (registre du personnel, RH) : " + effectif.length + " collaborateur" + (effectif.length > 1 ? "s" : "") + ", répartis comme suit.", {}));
    // Catégories (DG 03/12/2026) : techniciens, ouvriers et chefs de chantier forment une seule ligne « Techniciens » ; le détail des fonctions reste lisible.
    enfants.push(tableau(["Catégorie", "Effectif", "Détail des fonctions"], MPEtude.effectifParCategorie(effectif).map((c) => [c.categorie, String(c.n), c.detail.map((d) => d.fonction + (d.n > 1 ? " (" + d.n + ")" : "")).join(", ")]), [3200, 1200, 5238], { cle: true }));
  } else {
    enfants.push(p("Effectif publié : " + SOCIETE.chiffres.collaborateurs + " collaborateurs (" + SOCIETE.source + ").", {}));
    enfants.push(tableau(["Catégorie", "Effectif"], SOCIETE.effectif_structure.map((x) => [x.categorie, String(x.n)]), [7000, 2638]));
  }
  enfants.push(p("2.2 Organisation", { heading: HeadingLevel.HEADING_2 }));
  enfants.push(p("L'entreprise s'organise en quatre catégories : les ingénieurs (direction technique, conception, chefs de projet), les techniciens spécialisés par domaine (exécution, essais, mise en service), le personnel de maintenance (contrats de maintenance et support) et le personnel administratif (achats, logistique, suivi contractuel et facturation). Structure publiée : " + SOCIETE.effectif_structure.map((x) => x.n + " " + x.categorie.toLowerCase()).join(", ") + ".", {}));
  enfants.push(p("Sur chaque affaire, un chef de projet est l'interlocuteur unique du client : il planifie, coordonne les équipes et les sous-traitants éventuels et rend compte de l'avancement ; un chef de chantier dirige l'exécution sur site et veille au respect des règles de sécurité ; les techniciens réalisent les travaux, les essais et la recette.", {}));
  if (!G) {
    enfants.push(p("2.3 Personnel affecté au marché", { heading: HeadingLevel.HEADING_2 }));
    enfants.push(p(ctx.personnelValide ? "Équipe choisie et validée dans MP pour ce marché, avec ses certifications (référentiel MP, état à la date de dépôt)." : "PROPOSITION non validée : les noms se choisissent dans l'onglet Dossier (« Choisir les noms »).", { bold: !ctx.personnelValide, color: ctx.personnelValide ? undefined : C.rouge }));
    enfants.push(affectes.length ? tableau(["Nom", "Fonction", "Certifications techniques"], affectes.map((x) => [x.nom, x.poste || "non renseignée", certificationsTexte(x.certifications)]), [2800, 2400, 4438]) : p("[à compléter : aucun nom retenu]", {}));
  }
  const cp = certificationsPresentees(ctx.certifications);
  enfants.push(p((G ? "2.3" : "2.4") + " Certifications et habilitations du personnel", { heading: HeadingLevel.HEADING_2 }));
  enfants.push(p("Source : " + cp.source + ".", { size: 18, color: C.gris }));
  enfants.push(tableau(["Certification ou habilitation", "Organisme", "Titulaires"], cp.lignes, [5200, 2400, 2038]));
  enfants.push(p((G ? "2.4" : "2.5") + " Partenariats constructeurs", { heading: HeadingLevel.HEADING_2 }));
  enfants.push(tableau(["Constructeur", "Statut", "Domaine"], SOCIETE.partenariats.map((x) => [x.marque, x.statut, x.domaine]), [2600, 3400, 3638], { cle: true }));
  /* 3. Moyens techniques */
  enfants.push(p("3. Moyens techniques", { heading: HeadingLevel.HEADING_1 }));
  enfants.push(p("3.1 Matériel et outillage", { heading: HeadingLevel.HEADING_2 }));
  if (outils.length) {
    enfants.push(p("Inventaire de l'outillage en service au " + jourFR() + " (gestion du matériel, ERP) : " + outils.length + " équipement" + (outils.length > 1 ? "s" : "") + ", hors matériel réformé.", {}));
    for (const g of parCategorie(outils)) { enfants.push(p(g.categorie + " (" + g.outils.length + ")", { heading: HeadingLevel.HEADING_3 })); enfants.push(tableau(["Désignation", "Marque et modèle", "État"], g.outils.map((o) => [o.designation || "non renseignée", [o.marque, o.modele].filter(Boolean).join(" ") || "non renseignés", etatOutil(o.etat)]), [4600, 3200, 1838])); }
  } else enfants.push(p("Inventaire de l'outillage : aucun équipement lu dans l'ERP à la date du " + jourFR() + ".", { color: C.rouge }));
  enfants.push(p("3.2 Laboratoire et moyens de test", { heading: HeadingLevel.HEADING_2 }));
  enfants.push(p("L'entreprise dispose d'un laboratoire de préparation et de maquettage : " + SOCIETE.laboratoire.join(", ") + ". Les installations de câblage sont certifiées à la livraison (cuivre et fibre), avec remise des rapports de mesure.", {}));
  enfants.push(p("3.3 Moyens logistiques", { heading: HeadingLevel.HEADING_2 }));
  enfants.push(p(SOCIETE.chiffres.vehicules + " véhicules d'intervention, deux sites (siège à Casablanca, agence à Rabat) et " + SOCIETE.locaux_m2 + " m² de locaux (bureaux, laboratoire, stock) permettent d'intervenir sur l'ensemble du territoire.", {}));
  /* 4. Références */
  enfants.push(p("4. Références", { heading: HeadingLevel.HEADING_1 }));
  // Le tableau des références (référentiel MP, de la plus récente à la plus ancienne) d'abord, puis les clients cités sur le site (DG 03/12/2026).
  const refsTri = MPEtude.trierReferencesRecentes(ctx.references || []);
  if (refsTri.length) {
    const nbC = refsTri.filter((r) => r.a_confirmer).length;
    enfants.push(p("4.1 Marchés et prestations réalisés", { heading: HeadingLevel.HEADING_2 }));
    enfants.push(p(refsTri.length + " référence" + (refsTri.length > 1 ? "s" : "") + (G ? " enregistrée" + (refsTri.length > 1 ? "s" : "") + " dans MP" : " présentée" + (refsTri.length > 1 ? "s" : "") + " pour ce marché") + ", de la plus récente à la plus ancienne ; les attestations de bonne exécution du coffre sont jointes sur demande." + (nbC ? " " + nbC + " fiche" + (nbC > 1 ? "s" : "") + " lue" + (nbC > 1 ? "s" : "") + " par l'IA reste" + (nbC > 1 ? "nt" : "") + " à confirmer (nommée" + (nbC > 1 ? "s" : "") + ")." : ""), {}));
    enfants.push(tableau(["Réception", "Client", "Objet", "Marché n°", "Montant TTC", "Attestation"], refsTri.map((r) => ligneReference(r, ctx.coffre)), [1200, 1900, 3200, 1200, 1300, 838]));
  }
  enfants.push(p((refsTri.length ? "4.2 " : "") + "Principaux clients", { heading: refsTri.length ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_2 }));
  enfants.push(p("Plus de trente ans d'activité auprès de l'État, des institutions, des établissements de santé et des grandes entreprises privées. Principaux clients (" + SOCIETE.source + ", secteur privé complété par la direction le 03/12/2026) :", {}));
  enfants.push(tableau(["Secteur", "Clients"], SOCIETE.references.map((r) => [r.secteur, r.clients.join(" · ")]), [2600, 7038], { cle: true }));
  enfants.push(p("Exemple de réalisation : " + SOCIETE.etude_de_cas.titre + " — " + SOCIETE.etude_de_cas.chiffres.join(", ") + " (" + SOCIETE.etude_de_cas.domaines + ").", {}));
  /* 5. Engagement / contact */
  if (!G) {
    enfants.push(p("5. Engagement", { heading: HeadingLevel.HEADING_1 }));
    enfants.push(p(soc + " s'engage à affecter au marché le personnel et le matériel décrits ci-dessus, à les maintenir pendant toute la durée d'exécution et à remplacer sans délai toute personne ou tout équipement indisponible par un équivalent de qualification ou de performance au moins égale, après information du maître d'ouvrage.", {}));
    enfants.push(p("Fait à " + (s.ville || "[ville]") + ", le [date]   —   Signature et cachet : [à signer]", { bold: true, after: 240 }));
  } else {
    enfants.push(p("5. Contact", { heading: HeadingLevel.HEADING_1 }));
    enfants.push(p(soc + " — " + SOCIETE.sites.map((x) => x.nom + " : " + x.adresse + ", tél. " + x.tel).join(" ; ") + ". Courriel : " + SOCIETE.email + ".", {}));
  }
  return documentWord("Moyens humains et techniques", enfants, ctx, { sousTitre: G ? "Présentation de l'entreprise, de ses équipes et de ses moyens" : "Note sur les moyens humains et techniques affectés au marché", sommaire: true });
}
async function conformiteWord(ctx) {
  const lignes = (ctx.conformite || []).map((c) => [c.num, c.designation || "", c.exigence, [c.marque, c.reference].filter(Boolean).join(" — ") || "[à compléter : produit]", "Conforme", c.fourniture === "option" ? "Option à prévoir" : "Standard", c.article || MPEtude.A_VERIFIER]);
  return documentWord("Tableau de conformité", [
    p("1. Conformité des fournitures aux prescriptions du CPS", { heading: HeadingLevel.HEADING_1 }),
    p("Une ligne par article du bordereau des prix. Réponse « Conforme » pour chaque exigence ; la colonne Fourniture distingue ce que le produit fournit en standard de ce qui demande une option.", {}),
    lignes.length ? tableau(["N°", "Article", "Exigence du CPS", "Produit proposé", "Réponse", "Fourniture", "Source"], lignes, [600, 1900, 2800, 2000, 900, 1000, 438]) : p("Tableau non rendu par l'analyse : relancer l'étude.", { color: C.rouge })
  ], ctx, { sousTitre: "Réponse point par point aux prescriptions techniques" });
}
async function bordereauReferencesWord(ctx) {
  /* Kit AO (DG 04/12/2026) : le bordereau non chiffré porte, pour chaque prix, la marque et la référence du produit conforme à 100 % au CPS et sa justification. */
  const lignes = (ctx.articles || []).map((a) => [a.num, a.designation, a.marque || "[marque]", a.reference || "[référence]", a.justification || "[à compléter : conformité point par point]"]);
  const nb = (ctx.articles || []).filter((a) => a.marque && a.reference).length;
  return documentWord("Bordereau des marques et références", [
    p("1. Marques et références proposées", { heading: HeadingLevel.HEADING_1 }),
    p("Bordereau non chiffré : une ligne par prix (" + lignes.length + " lignes) ; " + nb + " produit" + (nb > 1 ? "s" : "") + " proposé" + (nb > 1 ? "s" : "") + " par l'étude, conforme" + (nb > 1 ? "s" : "") + " au descriptif du CPS, à confirmer avec les fiches techniques des fournisseurs avant dépôt.", {}),
    tableau(["N° prix", "Désignation", "Marque", "Référence et composition", "Justification de conformité"], lignes, [700, 2600, 1300, 2400, 2638])
  ], ctx, { sousTitre: "Une ligne par prix du bordereau" });
}
/* Ligne du tableau des références : année, client, objet, marché, montant, attestation ; une fiche à confirmer est nommée telle quelle. */
function ligneReference(r, coffre) {
  const a = MPEtude.attestationDe(coffre || [], r.marche_ref, r.attestation_coffre_id || null);
  const periode = r.date_fin ? MPEtude.dateFR(r.date_fin) : (r.date_debut ? "début " + MPEtude.dateFR(r.date_debut) : (r.annee ? String(r.annee) : "date non renseignée"));
  return [periode, (r.client || "non renseigné") + (r.a_confirmer ? " (à confirmer)" : ""), (r.objet || "") + (r.lieu ? " — " + r.lieu : ""), r.marche_ref || "non renseignée", r.montant != null ? fmt(r.montant) + " DH" : "non renseigné", a.coffreId ? (a.rouge ? "dans le coffre, expirée" : "dans le coffre") : "à joindre"];
}
/* Tableau des références de la société (DG 03/12/2026) : TOUTES les fiches actives, de la plus récente à la plus ancienne, pour toute offre. */
async function tableauReferencesWord(ctx) {
  const refs = MPEtude.trierReferencesRecentes(ctx.references || []), coffre = ctx.coffre || [];
  const annees = refs.map((r) => r.annee).filter((a) => a);
  const nbConf = refs.filter((r) => r.a_confirmer).length, nbAtt = refs.filter((r) => MPEtude.attestationDe(coffre, r.marche_ref, r.attestation_coffre_id || null).coffreId).length;
  const enfants = [];
  enfants.push(p("1. Références de la société", { heading: HeadingLevel.HEADING_1 }));
  enfants.push(p(refs.length ? refs.length + " référence" + (refs.length > 1 ? "s" : "") + (annees.length ? ", de " + Math.max.apply(null, annees) + " à " + Math.min.apply(null, annees) : "") + ", présentées de la plus récente à la plus ancienne ; " + nbAtt + " avec attestation de bonne exécution dans le coffre des documents (jointes sur demande)." + (nbConf ? " " + nbConf + " fiche" + (nbConf > 1 ? "s" : "") + " lue" + (nbConf > 1 ? "s" : "") + " par l'IA reste" + (nbConf > 1 ? "nt" : "") + " à confirmer : nommée" + (nbConf > 1 ? "s" : "") + " dans le tableau." : "") : "Aucune référence enregistrée dans MP : les saisir, les importer ou scanner les attestations dans « Références clients ».", {}));
  if (refs.length) enfants.push(tableau(["Réception", "Client", "Objet", "Marché n°", "Montant TTC", "Attestation"], refs.map((r) => ligneReference(r, coffre)), [1200, 1900, 3200, 1200, 1300, 838]));
  const dom = {}; refs.forEach((r) => { if (r.domaine) dom[r.domaine] = (dom[r.domaine] || 0) + 1; });
  const doms = Object.keys(dom).sort((a, b) => dom[b] - dom[a]);
  if (doms.length) { enfants.push(p("2. Répartition par domaine", { heading: HeadingLevel.HEADING_1 })); enfants.push(tableau(["Domaine", "Références"], doms.map((d) => [d, String(dom[d])]), [7000, 2638])); }
  return documentWord("Références clients", enfants, Object.assign({ generique: !ctx.ref }, ctx), { sousTitre: ctx.ref ? "Références présentées pour l'appel d'offres" : "Marchés et prestations réalisés, du plus récent au plus ancien", sommaire: false });
}
async function referencesWord(ctx) {
  const refs = ctx.references || [];
  return documentWord("Références", [
    p("1. Travaux similaires réalisés", { heading: HeadingLevel.HEADING_1 }),
    p(ctx.referencesValidees ? "Références choisies et validées dans MP parmi celles de la société." : "PROPOSITION non validée : les références les plus proches de l'objet (référentiel des références clients et marchés MP), à choisir dans l'onglet Dossier.", { bold: !ctx.referencesValidees, color: ctx.referencesValidees ? undefined : "B3261E" }),
    refs.length ? tableau(["Client", "Objet", "Référence", "Année", "Montant", "Attestation"], refs.map((r) => [r.client || r.maitre_ouvrage || "non renseigné", r.objet || "", r.marche_ref || r.ref || "non renseignée", r.annee ? String(r.annee) : "non renseignée", r.montant ? fmt(r.montant) + " DH" : "non renseigné", r.attestation || "absente du coffre"]), [1900, 3100, 1300, 900, 1300, 1138]) : p("Aucune référence enregistrée : les saisir dans « Références clients ».", {})
  ], ctx, { sousTitre: "Marchés similaires et attestations" });
}
async function lettreCaution(ctx) {
  const s = ctx.societe || {};
  return documentWord("Demande de caution provisoire", [ /* courrier : papier à en-tête */
    p((s.ville || "[ville]") + ", le " + jourFR(), { align: AlignmentType.RIGHT }),
    p("À l'attention de : " + (ctx.banque || "[banque]") + " — service des engagements par signature", { bold: true }),
    p("Objet : demande d'émission d'une caution provisoire", { bold: true, after: 200 }),
    p("Madame, Monsieur,", {}),
    p("Nous vous prions de bien vouloir émettre, en faveur de " + (ctx.moa || "[maître d'ouvrage]") + ", une caution provisoire d'un montant de " + (ctx.cautionMontant ? fmt(ctx.cautionMontant) + " DH (" + MPEtude.montantEnLettres(ctx.cautionMontant) + ")" : "[montant]") + ", au titre de l'appel d'offres n° " + (ctx.ref || "[réf]") + " ayant pour objet : " + (ctx.objet || "[objet]") + ".", {}),
    p("La date limite de remise des plis est fixée au " + (ctx.dateLimite || "[date]") + ". Nous vous remercions de nous remettre l'original du récépissé avant le [date].", {}),
    p("Veuillez débiter notre compte n° " + (s.rib || "[RIB]") + " des frais correspondants.", {}),
    p("Nous vous prions d'agréer, Madame, Monsieur, nos salutations distinguées.", { after: 300 }),
    p("Pour " + (s.raison_sociale || "[société]") + " — signature et cachet : [à signer]", { bold: true }),
    p("Ce courrier n'est envoyé par personne d'autre que vous : MP le prépare, la banque le reçoit de vos mains.", { note: true, size: 18 })
  ], ctx, { garde: false });
}
/* Export Word de l'étude : avis, synthèse, clauses, pièces, questions, avec leurs sources. */
async function etudeWord(ctx) {
  const r = ctx.resultat || {};
  const srcTxt = (it) => { const e = MPEtude.etatSource(it); return e.etat === "source" ? e.libelle : e.libelle; };
  const extrait = (it) => (MPEtude.aSource(it) ? "« " + it.sources[0].extrait.slice(0, 300) + " »" : "");
  const enfants = [];
  enfants.push(p("Étude du " + MPEtude.dateFR(ctx.etudeLe) + " sur le DCE du " + MPEtude.dateFR(ctx.dceLe) + " — version " + ctx.version + " (" + (ctx.type === "pre" ? "pré-étude" : "étude complète") + ")", { italic: true }));
  enfants.push(p("1. Avis : " + (r.avis ? MPEtude.AVIS[r.avis.decision] : "non rendu"), { bold: true, size: 26 }));
  if (r.avis && r.avis.resume) enfants.push(p(r.avis.resume));
  (r.conditions || []).forEach((c) => enfants.push(p("Condition : " + c.valeur + " (" + srcTxt(c) + ")")));
  (r.raisons || []).forEach((c) => enfants.push(p("Raison : " + c.valeur + " (" + srcTxt(c) + ")")));
  enfants.push(p("2. Fiche synthèse", { bold: true, size: 26 }));
  enfants.push(tableau(["Donnée", "Valeur", "Source", "Extrait exact"], MPEtude.FAITS.map((f) => {
    const it = (r.faits || {})[f.cle];
    return [f.l, it ? it.valeur : "non relevé", it ? srcTxt(it) : MPEtude.A_VERIFIER, it ? extrait(it) : ""];
  }), [2000, 2400, 1900, 3400]));
  if (ctx.ecarts && ctx.ecarts.length) enfants.push(tableau(["Comparaison avec la fiche AO", "Dossier", "Fiche", "Résultat"], ctx.ecarts.map((e) => [e.libelle, e.dossier, e.fiche, e.ecart ? "ÉCART" : (e.incomplet ? "incomplet" : "identique")]), [3000, 2200, 2200, 2300]));
  if (ctx.eclaircissements) enfants.push(p("Date limite des éclaircissements : " + (ctx.eclaircissements.date ? MPEtude.dateFR(ctx.eclaircissements.date) : "non calculable") + " — " + MPEtude.A_VERIFIER + " (" + ctx.eclaircissements.motif + ")", { color: "9A5B00" }));
  enfants.push(p("3. Clauses", { bold: true, size: 26 }));
  enfants.push(tableau(["Clause", "Ce que dit le dossier", "Pour nous", "Source", "Pourquoi"], (r.clauses || []).map((c) => [MPEtude.libelleDe(MPEtude.CLAUSES, c.cle), c.valeur, (MPEtude.VERDICTS[c.verdict] || {}).l || c.verdict, srcTxt(c), c.pourquoi]), [1700, 2600, 1200, 1700, 2500]));
  enfants.push(p("4. Pièces exigées par le RC (" + (r.pieces || []).length + ")", { bold: true, size: 26 }));
  enfants.push(tableau(["Dossier", "Pièce", "Source"], (r.pieces || []).map((x) => [MPEtude.libelleDe(MPEtude.DOSSIERS, x.dossier), x.piece + (x.precision ? " (" + x.precision + ")" : ""), srcTxt(x)]), [2100, 5400, 2200]));
  enfants.push(p("5. Questions au maître d'ouvrage", { bold: true, size: 26 }));
  (r.questions || []).forEach((q, i) => { enfants.push(p((i + 1) + ". " + q.question)); enfants.push(p("Motif : " + q.motif + " — " + srcTxt(q), { size: 18, color: "4A5672" })); });
  /* Kit AO (DG 04/12/2026) : sections de la méthode Kénitra, seulement sur l'étude complète. */
  if (ctx.type !== "pre") {
    const art = (x) => x.article || MPEtude.A_VERIFIER, vide = (titre, quoi) => enfants.push(p(quoi + " : rien de relevé dans le dossier — " + MPEtude.A_VERIFIER + ".", { italic: true }));
    enfants.push(p("6. Jalons contractuels du CPS (" + (r.jalons || []).length + ")", { bold: true, size: 26 }));
    if ((r.jalons || []).length) enfants.push(tableau(["Jalon", "Échéance", "Sanction prévue", "Article", "Source"], r.jalons.map((j) => [j.libelle, j.echeance, j.sanction || "aucune mentionnée", art(j), srcTxt(j)]), [2600, 2000, 1900, 1300, 1838])); else vide("jalons", "Jalons");
    const tot = MPEtude.totalNotation(r.notation);
    enfants.push(p("7. Notation de l'offre technique" + (tot != null ? " (" + tot + " points)" : ""), { bold: true, size: 26 }));
    if ((r.notation || []).length) enfants.push(tableau(["Critère", "Points", "Barème", "Article", "Source"], r.notation.map((n) => [n.critere, n.points != null ? String(n.points) : (n.points_texte || "non chiffré"), n.bareme, art(n), srcTxt(n)]), [2600, 800, 3100, 1300, 1838])); else vide("notation", "Notation");
    enfants.push(p("Seuil éliminatoire : " + (r.seuil ? r.seuil.valeur + " (" + (r.seuil.article || "article non cité") + ", " + srcTxt(r.seuil) + ")" : "aucun seuil relevé — " + MPEtude.A_VERIFIER)));
    enfants.push(p("8. Critères d'éviction (" + (r.eviction || []).length + ")", { bold: true, size: 26 }));
    if ((r.eviction || []).length) enfants.push(tableau(["Critère", "Exigence du dossier", "Article", "Source"], r.eviction.map((x) => [x.critere, x.exigence, art(x), srcTxt(x)]), [2600, 3700, 1500, 1838])); else vide("eviction", "Critères d'éviction");
    enfants.push(p("9. Marques, normes et certifications imposées (" + (r.marques || []).length + ")", { bold: true, size: 26 }));
    if ((r.marques || []).length) enfants.push(tableau(["Équipement", "Imposé", "Équivalence", "Article", "Source"], r.marques.map((m) => [m.equipement, m.imposee, MPEtude.libelleEquivalent(m), art(m), srcTxt(m)]), [2400, 2400, 1800, 1200, 1838])); else vide("marques", "Marques imposées");
    enfants.push(p("10. Contenu exigé de l'offre technique et forme du pli (" + (r.exigences || []).length + ")", { bold: true, size: 26 }));
    if ((r.exigences || []).length) enfants.push(tableau(["Exigence", "Détail", "Article", "Source"], r.exigences.map((x) => [x.document, x.detail, art(x), srcTxt(x)]), [2800, 3500, 1500, 1838])); else vide("exigences", "Exigences de l'offre");
    enfants.push(p("11. Hypothèses à confirmer avant de chiffrer (" + (r.assomptions || []).length + ")", { bold: true, size: 26 }));
    (r.assomptions || []).forEach((a, i) => { enfants.push(p((i + 1) + ". " + a.hypothese)); enfants.push(p("Pourquoi : " + a.motif + " (" + art(a) + ", " + srcTxt(a) + ")", { size: 18, color: "4A5672" })); });
    if (!(r.assomptions || []).length) vide("assomptions", "Hypothèses");
    enfants.push(p("12. Risques et parades (" + (r.risques || []).length + ")", { bold: true, size: 26 }));
    if ((r.risques || []).length) enfants.push(tableau(["Type", "Risque", "Parade", "Article", "Source"], r.risques.map((x) => [MPEtude.RISQUE_TYPES[x.type] || x.type, x.risque, x.parade, art(x), srcTxt(x)]), [1200, 3000, 2800, 1000, 1638])); else vide("risques", "Risques");
  }
  return documentWord("Étude d'AO — brouillon de travail", enfants, ctx, { garde: false });
}

/* ========================= GANTT PDF ========================= */
/* Phases tirées des sections du bordereau, réparties sur le délai d'exécution (en semaines). */
function phasesPlanning(articles, semaines) {
  const sections = [];
  for (const a of articles || []) { const s = a.section || "Travaux"; if (!sections.length || sections[sections.length - 1].nom !== s) sections.push({ nom: s, n: 0 }); sections[sections.length - 1].n++; }
  const total = sections.reduce((x, s) => x + s.n, 0) || 1;
  const util = Math.max(2, semaines - 2);
  const out = [{ nom: "Préparation, études d'exécution, approvisionnements", debut: 0, fin: Math.max(1, Math.round(semaines * 0.15)) }];
  let cur = Math.max(1, Math.round(semaines * 0.1));
  for (const s of sections) {
    const duree = Math.max(1, Math.round(util * s.n / total * 1.6));
    const debut = Math.min(cur, semaines - 2);
    out.push({ nom: s.nom, debut, fin: Math.min(semaines - 1, debut + duree) });
    cur += Math.max(1, Math.round(util * s.n / total * 0.8));
  }
  out.push({ nom: "Essais, mise en service, réception provisoire", debut: Math.max(0, semaines - 2), fin: semaines });
  return out;
}
async function ganttPdf(ctx) {
  const semaines = Math.max(4, ctx.semaines || 12);
  const phases = phasesPlanning(ctx.articles, semaines);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 842, H = 595, page = pdf.addPage([W, H]);
  const ascii = (s) => String(s || "").replace(/[’‘]/g, "'").replace(/[–—]/g, "-").replace(/œ/g, "oe").replace(/Œ/g, "OE").replace(/[^\x20-\x7e -ÿ]/g, " ");
  page.drawText(ascii("Planning d'exécution — AO n° " + (ctx.ref || "")), { x: 30, y: H - 40, size: 16, font: bold });
  page.drawText(ascii("Délai : " + semaines + " semaines (" + (ctx.delaiTexte || "délai du dossier") + "). Phases tirées des sections du bordereau. Brouillon MP, à relire."), { x: 30, y: H - 60, size: 12, font });
  // Libellés de phase ENTIERS, repliés sur plusieurs lignes (jamais tronqués) ; texte en 12 pt.
  const x0 = 290, x1 = W - 30, sw = (x1 - x0) / semaines, LARG = x0 - 40;
  const replier = (txt) => {
    const out = []; let cur = "";
    for (const mot of txt.split(/\s+/)) {
      const essai = cur ? cur + " " + mot : mot;
      if (font.widthOfTextAtSize(essai, 12) > LARG && cur) { out.push(cur); cur = mot; } else cur = essai;
    }
    if (cur) out.push(cur);
    return out;
  };
  const blocs = phases.map((ph) => ({ ph, lignes: replier(ascii(ph.nom)) }));
  const entete = (pg, y0) => {
    for (let s = 0; s < semaines; s++) if (semaines <= 26 || s % 2 === 0) pg.drawText("S" + (s + 1), { x: x0 + s * sw + 2, y: y0 + 12, size: 12, font });
  };
  let pg = page, y = H - 95;
  entete(pg, y);
  blocs.forEach((b, i) => {
    const h = Math.max(22, b.lignes.length * 14 + 8);
    if (y - h < 30) { pg = pdf.addPage([W, H]); y = H - 50; entete(pg, y); }
    b.lignes.forEach((l, k) => pg.drawText(l, { x: 30, y: y - 14 - k * 14, size: 12, font }));
    pg.drawRectangle({ x: x0 + b.ph.debut * sw, y: y - 18, width: Math.max(sw * 0.6, (b.ph.fin - b.ph.debut) * sw), height: 12, color: i === blocs.length - 1 ? rgb(0.12, 0.42, 0.27) : rgb(0.11, 0.23, 0.43) });
    for (let s = 0; s <= semaines; s++) pg.drawLine({ start: { x: x0 + s * sw, y: y }, end: { x: x0 + s * sw, y: y - h }, thickness: 0.3, color: rgb(0.8, 0.82, 0.86) });
    y -= h;
  });
  return { buffer: Buffer.from(await pdf.save()), phases };
}

/* ========================= DOSSIER COMPLET (zip) ========================= */
/* pieces : [{ dossier, nom, buffer }] ; sommaire : lignes du dossier (état, origine). */
function zipDossier(ctx) {
  const arbre = {};
  const DOS = { ADMINISTRATIF: "1 - Dossier administratif", TECHNIQUE: "2 - Dossier technique", ADDITIF: "3 - Dossier additif", OFFRE_TECHNIQUE: "4 - Offre technique", FINANCIER: "5 - Offre financiere" };
  const lignes = ["SOMMAIRE DU DOSSIER DE RÉPONSE — AO n° " + (ctx.ref || ""), "Généré par MP Manager le " + jourFR() + ". BROUILLON : rien n'est déposé sans relecture.", ""];
  const c = MPEtude.compteursDossier(ctx.lignes || []);
  lignes.push("Pièces exigées : " + c.exigees + " · prêtes : " + c.pretes + " · à compléter, signer ou envoyer : " + c.a_completer + " · manquantes ou expirées : " + c.manquantes, "");
  let dossierCourant = null;
  for (const l of ctx.lignes || []) {
    if (l.dossier !== dossierCourant) { dossierCourant = l.dossier; lignes.push("", (DOS[l.dossier] || l.dossier).toUpperCase()); }
    const etat = (MPEtude.ETATS_LIGNE[l.etat] || {}).l || l.etat;
    lignes.push("- " + l.piece + " — " + etat + (l.fichier ? " — fichier : " + l.fichier : " — aucun fichier") + (l.detail ? " — " + l.detail : ""));
  }
  arbre["00 - SOMMAIRE.txt"] = strToU8("﻿" + lignes.join("\r\n"));
  for (const pc of ctx.pieces || []) {
    const d = DOS[pc.dossier] || "6 - Autres";
    arbre[d + "/" + pc.nom.replace(/[\\/:*?"<>|]/g, "_")] = new Uint8Array(pc.buffer);
  }
  return Buffer.from(zipSync(arbre, { level: 6 }));
}

module.exports = { documentWord, noteRelecture, CHARTE: C, bordereauXlsx, declarationHonneur, acteEngagement, memoireWord, moyensMateriels, moyensHumains, conformiteWord,
  bordereauReferencesWord, referencesWord, tableauReferencesWord, ligneReference, lettreCaution, semaineJalon, pointsParChapitre, checklistWord, lignesControle, etudeWord, ganttPdf, phasesPlanning, zipDossier, identite, COL, moyensHumainsTechniques, parCategorie, effectifParFonction, certificationsPresentees, SOCIETE };
