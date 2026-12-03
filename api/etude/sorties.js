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
/* articles : [{ num, designation, unite, quantite, section, pa, pa_origine, marge, sources }]
   Colonnes : A N° | B Désignation | C Unité | D Qté | E PA HT | F Origine du PA | G Marge | H PU vente HT | I Total HT | J Source.
   Ligne TOTAL TTC : écart avec l'estimation du maître d'ouvrage À DROITE du total (K = libellé, L = formule). */
const COL = { num: 1, des: 2, u: 3, q: 4, pa: 5, orig: 6, marge: 7, pu: 8, tot: 9, src: 10 };
async function bordereauXlsx(ctx) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "MP Manager — étude d'AO";
  wb.created = new Date();
  const ws = wb.addWorksheet("Bordereau", { views: [{ state: "frozen", ySplit: 8 }], pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = [{ width: 8 }, { width: 60 }, { width: 8 }, { width: 10 }, { width: 14 }, { width: 30 }, { width: 9 }, { width: 15 }, { width: 17 }, { width: 34 }, { width: 26 }, { width: 14 }];
  const titre = ws.getCell("A1"); titre.value = "BORDEREAU DES PRIX — DÉTAIL ESTIMATIF (brouillon MP, à relire avant dépôt)"; titre.font = { bold: true, size: 14 };
  ws.getCell("A2").value = "AO n° " + (ctx.ref || "non renseigné") + " — " + (ctx.objet || "");
  ws.getCell("A3").value = "Maître d'ouvrage : " + (ctx.moa || "non renseigné");
  ws.getCell("A4").value = "Marge par défaut"; ws.getCell("B4").value = 0.3; ws.getCell("B4").numFmt = "0%";
  ws.getCell("C4").value = "← la marge se modifie article par article (colonne G) ; le prix de vente (colonne H) est celui du bordereau à remettre.";
  ws.getCell("A5").value = "Estimation MO TTC"; ws.getCell("B5").value = ctx.estimation != null ? ctx.estimation : null; ws.getCell("B5").numFmt = "#,##0.00";
  if (ctx.estimation == null) ws.getCell("C5").value = "estimation absente : à saisir pour calculer l'écart";
  ws.getCell("A6").value = "Taux de TVA"; ws.getCell("B6").value = ctx.tva != null ? ctx.tva : 0.2; ws.getCell("B6").numFmt = "0%";
  const ent = ws.getRow(8);
  ["N°", "Désignation", "Unité", "Quantité", "PA HT estimé", "Origine du PA", "Marge", "PU vente HT (à remettre)", "Total HT", "Source (DCE)"].forEach((t, i) => { ent.getCell(i + 1).value = t; });
  ent.font = { bold: true }; ent.alignment = { wrapText: true, vertical: "middle" };
  ent.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6ECF7" } }; c.border = { bottom: { style: "thin" } }; });
  let r = 9, section = null;
  const premiere = r;
  for (const a of ctx.articles) {
    if (a.section && a.section !== section) {
      section = a.section;
      const s = ws.getRow(r); s.getCell(COL.des).value = section; s.font = { bold: true, color: { argb: "FF1D3A6E" } }; r++;
    }
    const row = ws.getRow(r);
    row.getCell(COL.num).value = a.num;
    row.getCell(COL.des).value = a.designation; row.getCell(COL.des).alignment = { wrapText: true, vertical: "top" };
    row.getCell(COL.u).value = a.unite;
    row.getCell(COL.q).value = a.quantite;
    if (a.pa != null) { row.getCell(COL.pa).value = a.pa; row.getCell(COL.orig).value = a.pa_origine || "non renseignée"; }
    else {
      row.getCell(COL.orig).value = "à consulter";
      row.getCell(COL.pa).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDF1DC" } };
      row.getCell(COL.orig).font = { color: { argb: "FF9A5B00" }, bold: true };
    }
    row.getCell(COL.marge).value = a.marge != null ? a.marge : 0.3;
    row.getCell(COL.marge).numFmt = "0%";
    row.getCell(COL.pu).value = { formula: 'IF(E' + r + '="","",ROUND(E' + r + '*(1+G' + r + '),2))' };
    row.getCell(COL.tot).value = { formula: 'IF(H' + r + '="","",ROUND(D' + r + '*H' + r + ',2))' };
    [COL.pa, COL.pu, COL.tot].forEach((c) => { row.getCell(c).numFmt = "#,##0.00"; });
    const s0 = (a.sources || [])[0];
    row.getCell(COL.src).value = s0 ? (s0.fichier.split("/").pop() + (s0.feuille ? ", feuille " + s0.feuille + ", ligne " + s0.ligne : (s0.page ? ", p. " + s0.page : ""))) : MPEtude.A_VERIFIER;
    row.getCell(COL.src).alignment = { wrapText: true, vertical: "top" };
    r++;
  }
  const derniere = r - 1;
  r++;
  const ht = r, tva = r + 1, ttc = r + 2;
  ws.getCell("H" + ht).value = "TOTAL HT"; ws.getCell("I" + ht).value = { formula: "SUM(I" + premiere + ":I" + derniere + ")" };
  ws.getCell("H" + tva).value = "TVA"; ws.getCell("I" + tva).value = { formula: "ROUND(I" + ht + "*$B$6,2)" };
  ws.getCell("H" + ttc).value = "TOTAL TTC"; ws.getCell("I" + ttc).value = { formula: "I" + ht + "+I" + tva };
  // L'écart avec l'estimation, À DROITE du total TTC (règle du DG).
  ws.getCell("J" + ttc).value = "Écart avec l'estimation du maître d'ouvrage";
  ws.getCell("K" + ttc).value = { formula: 'IF(N($B$5)>0,(I' + ttc + '-$B$5)/$B$5,"estimation absente")' };
  ws.getCell("K" + ttc).numFmt = "+0.00%;-0.00%;0.00%";
  ws.getCell("J" + (ttc + 1)).value = "PA à confirmer (à consulter)";
  // PA encore vides parmi les lignes d'articles (se met à jour quand un PA est saisi).
  ws.getCell("K" + (ttc + 1)).value = { formula: 'SUMPRODUCT((A' + premiere + ':A' + derniere + '<>"")*(E' + premiere + ':E' + derniere + '=""))' };
  [ht, tva, ttc].forEach((x) => { ws.getCell("I" + x).numFmt = "#,##0.00"; ws.getCell("H" + x).font = { bold: true }; ws.getCell("I" + x).font = { bold: true }; });
  ws.getCell("J" + ttc).font = { bold: true }; ws.getCell("K" + ttc).font = { bold: true };

  /* Sous-détail des prix : décompose le PU du bordereau (liens vivants vers la feuille Bordereau). */
  const sd = wb.addWorksheet("Sous-détail");
  sd.columns = [{ width: 8 }, { width: 55 }, { width: 15 }, { width: 18 }, { width: 18 }, { width: 15 }, { width: 30 }];
  sd.getCell("A1").value = "SOUS-DÉTAIL DES PRIX (brouillon MP, à relire)"; sd.getCell("A1").font = { bold: true, size: 13 };
  sd.getCell("A2").value = ctx.sousDetailMotif || "Articles retenus : ceux demandés par le RC, sinon les plus lourds du bordereau.";
  const sh = sd.getRow(4);
  ["N°", "Désignation", "Fourniture HT (PA)", "Pose et main d'œuvre", "Frais et marge", "PU vente HT", "Remarque"].forEach((t, i) => { sh.getCell(i + 1).value = t; });
  sh.font = { bold: true };
  let sr = 5;
  const lignesBordereau = {};
  for (let rr = premiere; rr <= derniere; rr++) { const v = ws.getCell("A" + rr).value; if (v != null && v !== "") lignesBordereau[String(v)] = rr; }
  for (const num of ctx.sousDetail || []) {
    const lr = lignesBordereau[String(num)]; if (!lr) continue;
    sd.getCell("A" + sr).value = num;
    sd.getCell("B" + sr).value = { formula: "Bordereau!B" + lr }; sd.getCell("B" + sr).alignment = { wrapText: true };
    sd.getCell("C" + sr).value = { formula: 'IF(Bordereau!E' + lr + '="","",Bordereau!E' + lr + ')' };
    sd.getCell("D" + sr).value = 0;
    sd.getCell("E" + sr).value = { formula: 'IF(F' + sr + '="","",F' + sr + '-N(C' + sr + ')-D' + sr + ')' };
    sd.getCell("F" + sr).value = { formula: 'Bordereau!H' + lr };
    sd.getCell("G" + sr).value = "pose à compléter";
    ["C", "D", "E", "F"].forEach((c) => { sd.getCell(c + sr).numFmt = "#,##0.00"; });
    sr++;
  }

  /* Synthèse : estimation, notre prix, écart, PA à confirmer — mêmes cellules que le bordereau. */
  const sy = wb.addWorksheet("Synthèse");
  sy.columns = [{ width: 40 }, { width: 22 }];
  sy.getCell("A1").value = "Synthèse du bordereau"; sy.getCell("A1").font = { bold: true, size: 13 };
  sy.getCell("A3").value = "Estimation du maître d'ouvrage (TTC)"; sy.getCell("B3").value = { formula: "Bordereau!B5" };
  sy.getCell("A4").value = "Notre prix (TTC)"; sy.getCell("B4").value = { formula: "Bordereau!I" + ttc };
  sy.getCell("A5").value = "Écart avec l'estimation"; sy.getCell("B5").value = { formula: "Bordereau!K" + ttc };
  sy.getCell("A6").value = "Nombre de PA à confirmer"; sy.getCell("B6").value = { formula: "Bordereau!K" + (ttc + 1) };
  sy.getCell("B3").numFmt = "#,##0.00"; sy.getCell("B4").numFmt = "#,##0.00"; sy.getCell("B5").numFmt = "+0.00%;-0.00%;0.00%";
  const buf = await wb.xlsx.writeBuffer();
  return { buffer: Buffer.from(buf), lignes: { premiere, derniere, ht, tva, ttc } };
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
async function memoireWord(ctx) {
  const enfants = [], sources = [];
  const chap = ctx.memoire || [];
  if (!chap.length) enfants.push(p("La rédaction du mémoire n'a pas été rendue par l'analyse : relancer l'étude.", { color: C.rouge }));
  for (const c of chap) {
    enfants.push(p(c.num + ". " + c.titre, { heading: HeadingLevel.HEADING_1 }));
    for (const para of c.paragraphes) {
      enfants.push(p(para.texte, {}));
      const src = (para.sources || [])[0];
      if (src) sources.push([c.num + ". " + c.titre, String(para.texte).slice(0, 160), src.fichier.split("/").pop() + (src.page ? ", p. " + src.page : ""), "« " + String(src.extrait || "").slice(0, 300) + " »"]);
    }
  }
  return documentWord("Mémoire technique", enfants, ctx, { sousTitre: "Note méthodologique — " + chap.length + " chapitres", sommaire: chap.length > 0, annexe: noteRelecture(sources) });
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
  const lignes = (ctx.conformite || []).map((c) => [c.num, c.designation || "", c.exigence, "Conforme", c.fourniture === "option" ? "Option à prévoir" : "Standard", c.article || MPEtude.A_VERIFIER]);
  return documentWord("Tableau de conformité", [
    p("1. Conformité des fournitures aux prescriptions du CPS", { heading: HeadingLevel.HEADING_1 }),
    p("Une ligne par article du bordereau des prix. Réponse « Conforme » pour chaque exigence ; la colonne Fourniture distingue ce que le produit fournit en standard de ce qui demande une option.", {}),
    lignes.length ? tableau(["N°", "Article", "Exigence du CPS", "Réponse", "Fourniture", "Source"], lignes, [700, 2300, 3600, 1000, 1100, 1100]) : p("Tableau non rendu par l'analyse : relancer l'étude.", { color: C.rouge })
  ], ctx, { sousTitre: "Réponse point par point aux prescriptions techniques" });
}
async function bordereauReferencesWord(ctx) {
  const lignes = (ctx.articles || []).map((a) => [a.num, a.designation, "[marque]", "[référence]"]);
  return documentWord("Bordereau des marques et références", [
    p("1. Marques et références proposées", { heading: HeadingLevel.HEADING_1 }),
    p("Limité aux articles du bordereau des prix : une ligne par prix (" + lignes.length + " lignes).", {}),
    tableau(["N° prix", "Désignation", "Marque", "Référence"], lignes, [800, 5600, 1600, 1700])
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
  bordereauReferencesWord, referencesWord, tableauReferencesWord, ligneReference, lettreCaution, etudeWord, ganttPdf, phasesPlanning, zipDossier, identite, COL, moyensHumainsTechniques, parCategorie, effectifParFonction, certificationsPresentees, SOCIETE };
