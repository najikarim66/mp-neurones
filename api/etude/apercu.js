/* Étude d'AO — aperçu d'une pièce rédigée, dans MP (DG 06/12/2026 : « dans les documents de l'étude je puisse ouvrir et
 * vérifier un document rédigé »).
 *
 * Les pièces Word sont produites par sorties.js (documentWord) : paragraphes à style (Title, Heading1-3), tableaux à en-tête
 * répété, mentions « [à compléter …] », sauts de page, sommaire (champ Word), logo. L'aperçu convertit word/document.xml en HTML
 * lisible SANS dépendance nouvelle (fflate déjà présent) : titres, paragraphes, gras/italique, tableaux (colspan), listes,
 * sauts de page ; les mentions à compléter ressortent en <mark>. Ce qui n'est pas rendu est NOMMÉ (§7) : logo, page de garde,
 * en-tête/pied, sommaire. Le fichier Word reste la pièce de référence et se télécharge depuis l'aperçu. */
"use strict";

const { unzipSync } = require("fflate");

const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decoder(t) { return String(t).replace(/&(amp|lt|gt|quot|apos);|&#(\d+);|&#x([0-9a-fA-F]+);/g, (m, n, d, h) => n ? ENTITES[n] : String.fromCodePoint(d ? +d : parseInt(h, 16))); }
function esc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

/* Analyseur XML minimal : le XML sort de la bibliothèque docx (bien formé, attributs entre guillemets doubles, ni CDATA ni DTD). */
function parserXml(xml) {
  const racine = { nom: "#", attrs: {}, enfants: [] }; const pile = [racine];
  const re = /<\?[^>]*\?>|<!--[\s\S]*?-->|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[1]) { if (pile.length > 1) pile.pop(); }
    else if (m[2]) {
      const n = { nom: m[2], attrs: {}, enfants: [] }; const ra = /([\w:.-]+)="([^"]*)"/g; let a;
      while ((a = ra.exec(m[3] || ""))) n.attrs[a[1]] = decoder(a[2]);
      pile[pile.length - 1].enfants.push(n); if (!m[4]) pile.push(n);
    } else if (m[5]) {
      const parent = pile[pile.length - 1];
      if (m[5].trim() || parent.nom === "w:t") parent.enfants.push({ nom: "#t", attrs: {}, enfants: [], texte: decoder(m[5]) });
    }
  }
  return racine;
}
const enfant = (n, nom) => (n.enfants || []).find((c) => c.nom === nom);
const actif = (n) => n && n.attrs["w:val"] !== "0" && n.attrs["w:val"] !== "false";

/* Mentions à compléter : même famille que sorties.js (A_COMPLETER), ressorties en <mark> dans le texte déjà échappé. */
const MENTION = /\[(?:à|a|À) (?:compléter|completer|signer|confirmer)[^\]]*\]|\[À COMPLÉTER[^\]]*\]|\[(?:date|réf|société|banque|marque|référence)\]/g;
function marquer(html) { return html.replace(MENTION, (m) => "<mark>" + m + "</mark>"); }

const STYLES = { Title: "h1", Heading1: "h2", Heading2: "h3", Heading3: "h4", Heading4: "h5" };

function rendreRuns(n, st) {
  let h = "";
  (n.enfants || []).forEach((c) => {
    if (c.nom === "w:r") {
      const pr = enfant(c, "w:rPr") || { enfants: [] };
      let t = "";
      (c.enfants || []).forEach((x) => {
        if (x.nom === "w:t") t += esc((x.enfants || []).map((y) => y.texte || "").join(""));
        else if (x.nom === "w:tab") t += " ";
        else if (x.nom === "w:br") { if (x.attrs["w:type"] === "page") { st.pages++; t += "\u0000PAGE\u0000"; } else t += "<br>"; }
        else if (x.nom === "w:drawing" || x.nom === "w:pict") { st.images++; }
        else if (x.nom === "w:sym") t += "•";
      });
      if (!t) return;
      if (actif(enfant(pr, "w:b"))) t = "<strong>" + t + "</strong>";
      if (actif(enfant(pr, "w:i"))) t = "<em>" + t + "</em>";
      if (enfant(pr, "w:u") && enfant(pr, "w:u").attrs["w:val"] !== "none") t = "<u>" + t + "</u>";
      if (enfant(pr, "w:highlight")) t = "<mark>" + t + "</mark>";
      h += t;
    } else if (c.nom === "w:hyperlink" || c.nom === "w:smartTag" || c.nom === "w:ins" || c.nom === "w:sdtContent") h += rendreRuns(c, st);
    else if (c.nom === "w:fldSimple") h += rendreRuns(c, st);
  });
  return h;
}

function rendreParagraphe(n, st) {
  const pPr = enfant(n, "w:pPr") || { enfants: [] };
  const style = (enfant(pPr, "w:pStyle") || { attrs: {} }).attrs["w:val"] || "";
  const texte = rendreRuns(n, st);
  if (texte.indexOf("\u0000PAGE\u0000") >= 0 && !texte.replace(/\u0000PAGE\u0000/g, "").trim()) return { html: '<hr class="et-ap-page">', vide: false };
  const corps = marquer(texte.replace(/\u0000PAGE\u0000/g, '<hr class="et-ap-page">'));
  if (!corps.replace(/<[^>]+>/g, "").trim() && corps.indexOf("<hr") < 0) return { html: "", vide: true };
  if (STYLES[style]) { st.titres++; return { html: "<" + STYLES[style] + ">" + corps + "</" + STYLES[style] + ">", vide: false }; }
  st.paragraphes++;
  if (enfant(pPr, "w:numPr")) return { html: "<li>" + corps + "</li>", vide: false, liste: true };
  const shd = enfant(pPr, "w:shd");
  const note = shd && shd.attrs["w:fill"] && !/^(auto|FFFFFF)$/i.test(shd.attrs["w:fill"]);
  const jc = (enfant(pPr, "w:jc") || { attrs: {} }).attrs["w:val"];
  const cls = [note ? "et-ap-note" : "", jc === "center" ? "et-ap-centre" : (jc === "right" || jc === "end" ? "et-ap-droite" : "")].filter(Boolean).join(" ");
  return { html: "<p" + (cls ? ' class="' + cls + '"' : "") + ">" + corps + "</p>", vide: false };
}

function rendreTableau(n, st) {
  st.tableaux++;
  let h = "<table>";
  (n.enfants || []).filter((r) => r.nom === "w:tr").forEach((r) => {
    const trPr = enfant(r, "w:trPr") || { enfants: [] };
    const entete = !!enfant(trPr, "w:tblHeader");
    h += "<tr>";
    (r.enfants || []).filter((c) => c.nom === "w:tc").forEach((c) => {
      const tcPr = enfant(c, "w:tcPr") || { enfants: [] };
      const span = (enfant(tcPr, "w:gridSpan") || { attrs: {} }).attrs["w:val"];
      const contenu = rendreBlocs(c, st).replace(/^<p>|<\/p>$/g, "").replace(/<\/p><p[^>]*>/g, "<br>");
      h += "<" + (entete ? "th" : "td") + (span && +span > 1 ? ' colspan="' + (+span) + '"' : "") + ">" + contenu + "</" + (entete ? "th" : "td") + ">";
    });
    h += "</tr>";
  });
  return h + "</table>";
}

function rendreBlocs(n, st) {
  let h = "", liste = false;
  (n.enfants || []).forEach((c) => {
    let r = null;
    if (c.nom === "w:p") r = rendreParagraphe(c, st);
    else if (c.nom === "w:tbl") r = { html: rendreTableau(c, st) };
    else if (c.nom === "w:sdt") { st.sommaires++; r = { html: '<p class="et-ap-note">Sommaire : Word le génère à l\'ouverture du fichier (il n\'apparaît pas dans l\'aperçu).</p>' }; }
    else if (c.nom === "w:sectPr" || c.nom === "w:bookmarkStart" || c.nom === "w:bookmarkEnd") return;
    else if (c.enfants && c.enfants.length) r = { html: rendreBlocs(c, st) };
    if (!r || !r.html) return;
    if (r.liste && !liste) { h += "<ul>"; liste = true; } else if (!r.liste && liste) { h += "</ul>"; liste = false; }
    h += r.html;
  });
  if (liste) h += "</ul>";
  return h;
}

/* Aperçu HTML d'un .docx produit par MP. Retourne { html, stats, avertissements } ; lève si le fichier n'est pas un docx lisible. */
function apercuDocx(buf) {
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => f.name === "word/document.xml" });
  const x = z["word/document.xml"];
  if (!x) throw new Error("word/document.xml absent : ce fichier n'est pas un document Word");
  const arbre = parserXml(Buffer.from(x).toString("utf8"));
  const doc = enfant(arbre, "w:document"), body = doc && enfant(doc, "w:body");
  if (!body) throw new Error("corps du document introuvable");
  const st = { paragraphes: 0, titres: 0, tableaux: 0, pages: 0, images: 0, sommaires: 0 };
  const html = rendreBlocs(body, st);
  const avertissements = ["Aperçu de lecture : la mise en page (page de garde, en-tête et pied de page, numéros de page) n'apparaît que dans le fichier Word."];
  if (st.images) avertissements.push(st.images + " image(s) (logo) non affichée(s) dans l'aperçu.");
  if (st.sommaires) avertissements.push("Le sommaire est généré par Word à l'ouverture du fichier.");
  return { html, stats: st, avertissements };
}

/* Point d'entrée par extension : docx → aperçu ; autre → null (PDF : affiché par le navigateur ; Excel : ouvert dans Excel). */
function apercuHtml(buf, ext) {
  if (String(ext).toLowerCase() !== "docx") return null;
  return apercuDocx(buf);
}

module.exports = { apercuHtml, apercuDocx, parserXml, marquer, MENTION, STYLES };
