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
  /* Premier lot réel de certificats (23/12/2026) : douze PDF d'une page PROTÉGÉS (chiffrés) ressortaient en page blanche — pdf-lib recopie leurs
   * contenus sans pouvoir les déchiffrer. Tout le document demandé, dans l'ordre : le fichier d'origine est rendu TEL QUEL, jamais réécrit.
   * Une PARTIE d'un PDF protégé ne peut pas être extraite : refus nommé, jamais une page blanche prise pour une page vierge. */
  if (idx.length === total && idx.every((v, k) => v === k)) return Buffer.from(octets);
  if (src.isEncrypted) throw Object.assign(new Error("PDF protégé : ses pages ne peuvent pas être séparées. L'imprimer en PDF (ou le déposer page par page, en image), puis le redéposer"), { status: 400, pdf_protege: true });
  const out = await PDFDocument.create();
  (await out.copyPages(src, idx)).forEach((p) => out.addPage(p));
  return Buffer.from(await out.save({ useObjectStreams: false }));
}
module.exports = { nombrePages, extrairePages };
