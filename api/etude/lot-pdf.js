/* Lot scanné (DG 04/12/2026) : un PDF sorti du chargeur de l'imprimante contient plusieurs attestations à la suite.
 * Ici, uniquement la mécanique PDF (pdf-lib, déjà dépendance des pièces) : compter les pages, extraire des pages dans un nouveau PDF.
 * Le classement des pages (début / suite / vierge) et le regroupement sont dans etude-calc.js (grouperPagesLot), la lecture IA dans
 * reference-ia.js, l'orchestration dans routes.js. */
"use strict";
const { PDFDocument } = require("pdf-lib");

async function charger(octets) { return PDFDocument.load(octets, { ignoreEncryption: true, updateMetadata: false }); }
async function nombrePages(octets) { return (await charger(octets)).getPageCount(); }
/* Nouveau PDF avec les pages demandées (numérotées à partir de 1), dans l'ordre donné. */
async function extrairePages(octets, numeros) {
  const src = await charger(octets), total = src.getPageCount();
  const idx = (numeros || []).map((n) => parseInt(n, 10) - 1).filter((i) => i >= 0 && i < total);
  if (!idx.length) throw Object.assign(new Error("pages hors du document (" + total + " page" + (total > 1 ? "s" : "") + ")"), { status: 400 });
  const out = await PDFDocument.create();
  (await out.copyPages(src, idx)).forEach((p) => out.addPage(p));
  return Buffer.from(await out.save({ useObjectStreams: false }));
}
module.exports = { nombrePages, extrairePages };
