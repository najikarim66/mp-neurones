/* =========================================================================
 * MP - Écran « Relevés banque » (menu Cautions). ES5 strict, 12 px minimum.
 *
 * Import d'un relevé PDF : le texte POSITIONNÉ est extrait dans le navigateur (pdf.js,
 * chargé à la demande), lu par le module pur MPReleves (public/releves-banque.js, le même
 * que le serveur), contrôlé ; l'aperçu montre lignes, écartés, totaux et refus NOMMÉS, les
 * lignes en face de l'image de la page pour correction humaine (cellules éditables, trace).
 * « Importer » envoie pages + corrections + PDF à POST /api/releves-banque : le serveur
 * relit, recontrôle, refuse ou enregistre, rapproche et pose « vue en banque » sur les fiches.
 * Rien n'est écrit tant qu'un contrôle échoue. Jamais d'id technique à l'écran.
 * ========================================================================= */
'use strict';
var RELEVES_PDFJS = {
  src: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  worker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
};
var RELEVES_TYPES_LBL = { CP: 'Provisoire', CD: 'Définitive', RG: 'Retenue de garantie', TRANSIT: 'Transit', DIVERS: 'Divers' };

function relState() {
  if (!S._rel) S._rel = { banque: '', fichier: null, b64: null, pages: null, images: [], lecture: null, corrections: [], resultat: null, voir: null, lecture_en_cours: false };
  return S._rel;
}
function relPeriodeLbl(p) { if (!p || !/^\d{4}-\d{2}$/.test(p)) return 'période non renseignée'; var mois = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']; return mois[parseInt(p.slice(5, 7), 10) - 1] + ' ' + p.slice(0, 4); }
function relMad(n) { return (typeof n === 'number' && isFinite(n)) ? new Intl.NumberFormat('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) : 'non renseigné'; }
function relTxt(s, repli) { return (s === null || s === undefined || s === '') ? '<span style="color:var(--ink-muted);font-style:italic">' + esc(repli || 'non renseigné') + '</span>' : esc(s); }

/* ---------- Style de l'écran (maquette validée le 30/12/2026) : couleurs de la charte seulement ---------- */
var RCM_CSS = '<style>' +
  '.rcm{max-width:1120px;font-size:14px;line-height:1.45;color:var(--charte-encre)}.rcm p{margin:0}' +
  '.rcm h2{font-size:22px;font-weight:600;margin:0 0 2px;color:var(--charte-encre);font-family:inherit}.rcm h3{font-size:16px;font-weight:600;margin:0;color:var(--charte-encre);font-family:inherit}' +
  '.rcm-dim{color:var(--charte-encre2)}.rcm-pt{font-size:13px}.rcm-num{font-variant-numeric:tabular-nums;white-space:nowrap}' +
  '.rcm-carte{background:var(--charte-carte);border:1px solid var(--charte-bord);border-radius:8px;padding:14px;margin-top:14px}' +
  '.rcm-tete{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:8px}' +
  '.rcm-depot{display:grid;grid-template-columns:200px 170px minmax(0,1fr) auto;gap:10px;align-items:end}' +
  '.rcm-depot label{display:block;font-size:13px;color:var(--charte-encre2);margin:0 0 3px}' +
  '.rcm-depot select,.rcm-depot input{font:inherit;width:100%;min-height:40px;padding:8px;border:1px solid var(--charte-bord);border-radius:6px;background:var(--charte-carte);color:var(--charte-encre)}' +
  '.rcm-depot input[type=file]{border:1px dashed var(--charte-marque);background:var(--charte-marque-fond)}' +
  '.rcm-btn{font:inherit;padding:8px 13px;min-height:40px;border-radius:6px;border:1px solid var(--charte-bord);background:var(--charte-carte);color:var(--charte-encre);cursor:pointer}.rcm-btn.sm{font-size:13px;padding:5px 10px;min-height:32px}' +
  '.rcm-btn.prim{background:var(--charte-marque);border-color:var(--charte-marque);color:var(--nav-texte);font-weight:600}.rcm-btn[disabled]{opacity:.5;cursor:not-allowed}' +
  '.rcm-btn:focus-visible,.rcm select:focus-visible,.rcm input:focus-visible,.rcm summary:focus-visible,.rcm-et:focus-visible{outline:3px solid var(--charte-marque-bord);outline-offset:1px}' +
  '.rcm table.rcm-l,.rcm table.rcm-h{width:100%;min-width:0;border-collapse:collapse;font-size:14px}' +
  '.rcm-l th,.rcm-h th{text-align:left;font-size:13px;color:var(--charte-encre2);font-weight:600;padding:6px 8px;border-bottom:1px solid var(--charte-bord);background:transparent;text-transform:none;letter-spacing:0}' +
  '.rcm-l td,.rcm-h td{padding:9px 8px;border-bottom:1px solid var(--charte-bord);vertical-align:top;background:transparent;color:var(--charte-encre);white-space:normal;overflow-wrap:break-word}.rcm-l tr:last-child td,.rcm-h tr:last-child td{border-bottom:0}' +
  '.rcm-l th.d,.rcm-l td.d{text-align:right}' +
  '.rcm-coute{border-color:var(--charte-statut-refus-bord);border-left:5px solid var(--charte-statut-refus-texte)}.rcm-coute h3,.rcm-total{color:var(--charte-statut-refus-texte);font-size:19px;font-weight:600}' +
  '.rcm-et{display:inline-block;padding:2px 9px;border-radius:999px;font:inherit;font-size:13px;font-weight:600;border:1px solid var(--charte-statut-desactive-bord);color:var(--charte-encre);background:var(--charte-statut-desactive-fond);white-space:nowrap}button.rcm-et{cursor:pointer}' +
  '.rcm-et.al{color:var(--charte-statut-alerte-texte);background:var(--charte-statut-alerte-fond);border-color:var(--charte-statut-alerte-bord)}' +
  '.rcm-et.re{color:var(--charte-statut-refus-texte);background:var(--charte-statut-refus-fond);border-color:var(--charte-statut-refus-bord)}' +
  '.rcm-et.ok{color:var(--charte-statut-succes-texte);background:var(--charte-statut-succes-fond);border-color:var(--charte-statut-succes-bord)}' +
  '.rcm-et.vide{color:var(--charte-encre2);background:transparent;border-style:dashed;font-weight:400;white-space:normal}.rcm-et.ici{outline:2px solid var(--charte-marque);outline-offset:2px}' +
  '.rcm summary{cursor:pointer;font-weight:600;font-size:16px}.rcm details[open] summary{margin-bottom:8px}' +
  '.rcm-note{background:var(--charte-marque-fond);border:1px solid var(--charte-marque-bord);border-radius:6px;padding:9px 11px;margin-top:12px;font-size:13px}' +
  '.rcm-note.re{background:var(--charte-statut-refus-fond);border-color:var(--charte-statut-refus-bord);color:var(--charte-statut-refus-texte)}' +
  '@media(max-width:760px){.rcm-depot{grid-template-columns:minmax(0,1fr)}.rcm-depot .rcm-btn{width:100%}.rcm h2{font-size:20px}' +
  '.rcm-l thead,.rcm-h thead{display:none}.rcm-l,.rcm-h,.rcm-l tbody,.rcm-h tbody{display:block}.rcm-l tr,.rcm-h tr{display:block;border-bottom:1px solid var(--charte-bord);padding:8px 0}.rcm-l tr:last-child,.rcm-h tr:last-child{border:0}' +
  '.rcm-l td,.rcm-h td,.rcm-l td.d{display:grid;grid-template-columns:120px minmax(0,1fr);gap:8px;border:0;padding:3px 0;text-align:left}.rcm-l td>.rcm-et,.rcm-h td>.rcm-et{justify-self:start}' +
  '.rcm-l td:before,.rcm-h td:before{content:attr(data-l);font-size:13px;color:var(--charte-encre2)}.rcm-h td:first-child{display:block;font-weight:600}.rcm-h td:first-child:before{content:""}}' +
  '</style>';
var RCM_PAS_LU = 'relevé de cet organisme pas encore lu';
function rcmN(n, un, plusieurs) { return n + ' ' + (n > 1 ? plusieurs : un); }
/* Une cellule : `l` est le libellé repris à gauche de la valeur sur téléphone. */
function rcmTd(l, html, cls) { return '<td data-l="' + esc(l) + '"' + (cls ? ' class="' + cls + '"' : '') + '><div>' + html + '</div></td>'; }
/* Un en-tête précédé de « > » est aligné à droite (montants). */
function rcmTable(entetes, lignes) {
  return '<table class="rcm-l"><thead><tr>' + entetes.map(function (e) { var d = e.charAt(0) === '>'; return '<th' + (d ? ' class="d"' : '') + '>' + esc(d ? e.slice(1) : e) + '</th>'; }).join('') + '</tr></thead><tbody>' + lignes.join('') + '</tbody></table>';
}
function rcmCarte(cle, titre, corps) { return '<section class="rcm-carte" data-releves="groupe-' + cle + '"><div class="rcm-tete"><h3>' + titre + '</h3></div>' + corps + '</section>'; }

/* ---------- Page ---------- */
function pgReleves() {
  var st = relState(), L = st.lecture, doc = st.resultat || st.voir;
  if (!doc && !st.auto && (S.releves || []).length) { st.auto = true; setTimeout(relevesOuvrirDernier, 0); }
  var opts = MPReleves.BANQUES.map(function (b) { return '<option value="' + esc(b) + '"' + (st.banque === b ? ' selected' : '') + '>' + esc(b) + (MPReleves.LECTEURS[b] ? '' : ' (' + RCM_PAS_LU + ')') + '</option>'; }).join('');
  var lus = MPReleves.BANQUES.filter(function (b) { return !!MPReleves.LECTEURS[b]; });
  var pret = !!(L && L.controle && L.controle.ok);
  var etat = st.lecture_en_cours ? 'Lecture du fichier…' : (L && st.fichier ? esc(st.fichier.name) + ' : ' + rcmN(L.lignes.length, 'ligne lue', 'lignes lues') + (L.ecartes.length ? ', ' + rcmN(L.ecartes.length, 'écartée', 'écartées') + ' avec son motif' : '') + (pret ? '. Vérifier ci-dessous, puis Comparer.' : '. Un contrôle refuse le relevé, voir ci-dessous.') : 'Choisir l\'organisme, puis le fichier.');
  var periode = (L && L.periode) || st.periode_saisie || '';
  var depot = '<section class="rcm-carte" data-releves="import"><div class="rcm-tete"><h3>Déposer un relevé</h3></div><div class="rcm-depot">' +
    '<div><label for="rel-banque">Organisme</label><select id="rel-banque" data-releves="banque" onchange="relState().banque=this.value;relevesRelire()"><option value="">Choisir l\'organisme</option>' + opts + '</select></div>' +
    '<div><label for="rel-periode">Mois du relevé</label><input type="month" id="rel-periode" data-releves="periode" value="' + esc(periode) + '"' + (L && L.periode ? ' disabled title="Mois lu dans le relevé"' : '') + ' onchange="relState().periode_saisie=this.value"></div>' +
    '<div><label for="rel-file">Fichier PDF</label><input type="file" id="rel-file" accept="application/pdf,.pdf" data-releves="fichier" onchange="relevesLire()"></div>' +
    '<button class="rcm-btn prim" data-releves="importer" onclick="relevesImporter()"' + (pret ? '' : ' disabled title="' + (L ? 'Un contrôle refuse le relevé' : 'Choisir d\'abord un fichier') + '"') + '>Comparer</button></div>' +
    '<p class="rcm-pt rcm-dim" id="rel-etat" data-releves="etat" style="margin-top:8px">' + etat + '</p>' +
    '<div class="rcm-note"><b>Relevés lus aujourd\'hui :</b> ' + esc(lus.join(' et ')) + ', en PDF. Pour les autres organismes : ' + RCM_PAS_LU + '. Le fichier Excel n\'est pas encore lu non plus.</div></section>';
  return RCM_CSS + '<div class="rcm" data-vue="commissions"><h2>Contrôle mensuel des commissions</h2><p class="rcm-dim">Le relevé de l\'organisme, comparé ligne à ligne avec vos cautions, sur le numéro. Le contrôle signale : il ne change aucune caution.</p>' +
    depot + '<div id="rel-apercu">' + relevesApercuHTML() + '</div>' +
    (st.erreur_voir ? '<div class="rcm-note re" data-releves="erreur">' + esc(st.erreur_voir) + '</div>' : '') +
    '<div id="rel-resultat">' + (doc ? relevesResultatHTML(doc) : '') + '</div>' + relevesMoisHTML(doc) + '</div>';
}
/* Organisme changé après la lecture : le même fichier est relu avec le lecteur du nouvel organisme, jamais comparé avec l'ancien. */
function relevesRelire() {
  var st = relState();
  if (st.pages && st.banque) { st.corrections = []; st.lecture = MPReleves.lire(st.banque, st.pages); } else if (st.pages) st.lecture = null;
  render();
}

/* ---------- Mois par mois : organisme x mois, quatre mois à la fois ---------- */
function relevesMoisListe(decal) {
  var d = new Date(), t = d.getFullYear() * 12 + d.getMonth() - (decal || 0) * 4, out = [], i;
  for (i = 3; i >= 0; i--) { var m = t - i; out.push(Math.floor(m / 12) + '-' + ('0' + (m % 12 + 1)).slice(-2)); }
  return out;
}
/* L'étiquette d'un mois : le constat le plus grave d'abord ; le détail complet est dans l'info-bulle et dans le mois ouvert. */
function relevesMoisEtat(r) {
  var q = r.quatre;
  if (!q) return { c: '', t: 'Déposé', d: 'Déposé : ouvrir le mois pour voir le détail' };
  var p = [];
  if (q.liberees) p.push({ c: 're', t: q.commission_a_tort > 0 ? rcmN(q.liberees, 'libérée facturée', 'libérées facturées') : rcmN(q.liberees, 'libérée au relevé', 'libérées au relevé') });
  if (q.differents) p.push({ c: 'al', t: rcmN(q.differents, 'différente', 'différentes') });
  if (q.absentes) p.push({ c: 'al', t: rcmN(q.absentes, 'absente', 'absentes') });
  if (q.a_verifier) p.push({ c: 'al', t: q.a_verifier + ' à vérifier' });
  if (!p.length) return { c: 'ok', t: 'Rien à signaler', d: 'Rien à signaler' };
  return { c: p[0].c, t: p[0].t, d: p.map(function (x) { return x.t; }).join(', ') };
}
function relevesMoisHTML(doc) {
  var st = relState(), mois = relevesMoisListe(st.decal), an = String(new Date().getFullYear()), rel = S.releves || [];
  function lbl(m) { var t = relPeriodeLbl(m); t = t.charAt(0).toUpperCase() + t.slice(1); return m.slice(0, 4) === an ? t.replace(' ' + an, '') : t; }
  if (S._relevesErreur) return '<section class="rcm-carte" data-releves="historique"><div class="rcm-tete"><h3>Mois par mois</h3></div><div class="rcm-note re">Les relevés déjà déposés n\'ont pas pu être chargés. Recharger la page avant de conclure qu\'un mois manque.</div></section>';
  var corps = MPReleves.BANQUES.map(function (b) {
    return '<tr data-releves="historique-ligne"><td>' + esc(b) + '</td>' + mois.map(function (m) {
      var r = rel.filter(function (x) { return x.banque === b && x.periode === m; })[0];
      if (!r) return '<td data-l="' + esc(lbl(m)) + '"><span class="rcm-et vide">' + (MPReleves.LECTEURS[b] ? 'Non déposé' : 'Pas encore lu') + '</span></td>';
      var e = relevesMoisEtat(r), ici = doc && doc.id === r.id;
      return '<td data-l="' + esc(lbl(m)) + '"><button type="button" class="rcm-et ' + e.c + (ici ? ' ici' : '') + '" data-releves="mois" data-periode="' + esc(m) + '"' + (ici ? ' aria-current="true"' : '') + ' title="' + esc(e.d) + '" onclick="relevesVoir(\'' + esc(r.id) + '\')">' + esc(e.t) + '</button></td>';
    }).join('') + '</tr>';
  }).join('');
  var avant = rel.filter(function (x) { return (x.periode || '') < mois[0]; }).length, apres = rel.filter(function (x) { return x.periode > mois[3]; }).length;
  var nav2 = '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px"><button type="button" class="rcm-btn sm" data-releves="mois-avant" onclick="relState().decal=(relState().decal||0)+1;render()">Mois plus anciens</button>' +
    (st.decal ? '<button type="button" class="rcm-btn sm" data-releves="mois-apres" onclick="relState().decal--;render()">Mois plus récents</button>' : '') +
    '<span class="rcm-pt rcm-dim">' + (avant ? rcmN(avant, 'relevé plus ancien', 'relevés plus anciens') : 'Aucun relevé plus ancien') + (apres ? ', ' + rcmN(apres, 'plus récent', 'plus récents') : '') + '.</span></div>';
  return '<section class="rcm-carte" data-releves="historique"><div class="rcm-tete"><h3>Mois par mois</h3><span class="rcm-dim rcm-pt">Un clic rouvre le mois.</span></div>' +
    '<table class="rcm-h"><thead><tr><th>Organisme</th>' + mois.map(function (m) { return '<th>' + esc(lbl(m)) + '</th>'; }).join('') + '</tr></thead><tbody>' + corps + '</tbody></table>' + nav2 + '</section>';
}

/* ---------- pdf.js : chargement à la demande, extraction des lignes positionnées ---------- */
function relevesChargerPdfjs(cb) {
  if (window.pdfjsLib) { cb(); return; }
  var s = document.createElement('script'); s.src = RELEVES_PDFJS.src;
  s.onload = function () { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = RELEVES_PDFJS.worker; } catch (e) {} cb(); };
  s.onerror = function () { toast('pdf.js n\'a pas pu être chargé (réseau) : lecture impossible', false); var st = relState(); st.lecture_en_cours = false; render(); };
  document.head.appendChild(s);
}
/* Items pdf.js -> lignes { y, items:[{x,str}] } : même y (à 2 unités près) = même ligne, items triés par x. */
function relevesLignesDepuisItems(items) {
  var lignes = [];
  (items || []).forEach(function (it) {
    var str = String(it.str || '').trim(); if (!str) return;
    var x = it.transform ? it.transform[4] : 0, y = it.transform ? it.transform[5] : 0;
    var l = null;
    for (var i = 0; i < lignes.length; i++) { if (Math.abs(lignes[i].y - y) <= 2) { l = lignes[i]; break; } }
    if (!l) { l = { y: y, items: [] }; lignes.push(l); }
    l.items.push({ x: x, str: str, w: (typeof it.width === 'number' ? Math.round(it.width * 10) / 10 : null) });
  });
  lignes.forEach(function (l) { l.items.sort(function (a, b) { return a.x - b.x; }); });
  lignes.sort(function (a, b) { return b.y - a.y; });
  return lignes;
}
function relevesExtraire(pdf, avecImages) {
  var pages = [], images = [], n = pdf.numPages;
  function unePage(i) {
    if (i > n) return Promise.resolve({ pages: pages, images: images });
    return pdf.getPage(i).then(function (page) {
      return page.getTextContent().then(function (tc) {
        pages.push({ numero: i, lignes: relevesLignesDepuisItems(tc.items) });
        if (!avecImages) return null;
        var vp = page.getViewport({ scale: 1.1 });
        var canvas = document.createElement('canvas'); canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
        return page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise.then(function () { images[i - 1] = canvas.toDataURL('image/jpeg', 0.7); }).catch(function () { images[i - 1] = null; });
      });
    }).then(function () { return unePage(i + 1); });
  }
  return unePage(1);
}

/* ---------- Lecture d'un fichier déposé ---------- */
function relevesLire() {
  var st = relState();
  var inp = document.getElementById('rel-file'); var f = inp && inp.files && inp.files[0];
  st.banque = (document.getElementById('rel-banque') || {}).value || st.banque;
  if (!f) return;
  if (!st.banque) { toast('Choisir l\'organisme avant le fichier', false); inp.value = ''; return; }
  st.fichier = { name: f.name, size: f.size, type: f.type }; st.lecture = null; st.pages = null; st.images = []; st.corrections = []; st.resultat = null; st.lecture_en_cours = true;
  render();
  var reader = new FileReader();
  reader.onload = function () {
    var ab = reader.result;
    var bytes = new Uint8Array(ab), bin = '', i;
    for (i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    st.b64 = btoa(bin);
    relevesChargerPdfjs(function () {
      window.pdfjsLib.getDocument({ data: bytes }).promise.then(function (pdf) { return relevesExtraire(pdf, true); }).then(function (r) {
        st.pages = r.pages; st.images = r.images;
        st.lecture = MPReleves.lire(st.banque, st.pages);
        st.lecture_en_cours = false;
        render();
      }).catch(function (e) { st.lecture_en_cours = false; toast('PDF illisible : ' + (e && e.message ? e.message : 'erreur'), false); render(); });
    });
  };
  reader.readAsArrayBuffer(f);
}

/* ---------- Aperçu : lignes, écartés, totaux, contrôles, image de page en face ---------- */
function relevesApercuHTML() {
  var st = relState(), L = st.lecture;
  if (!L) return '';
  var ctl = L.controle || { ok: false, refus: L.refus || [] };
  var refusHTML = ctl.ok
    ? '<div class="badge bs" data-releves="controle" data-etat="ok">Contrôles d\'intégrité : OK — ' + L.lignes.length + ' ligne(s) lue(s)' + (L.ecartes.length ? ', ' + L.ecartes.length + ' écartée(s) nommée(s)' : ', 0 écartée') + '</div>'
    : '<div data-releves="controle" data-etat="refus" style="background:var(--terra-pale);border:1px solid var(--terra-mid);border-radius:5px;padding:10px 12px"><div style="font-weight:600;color:var(--terra)">Relevé NON importable — ' + ctl.refus.length + ' refus nommé(s)</div><ul style="margin:6px 0 0 16px;font-size:12px">' + ctl.refus.map(function (r) { return '<li><b>' + esc(r.code) + '</b> : ' + esc(r.detail) + '</li>'; }).join('') + '</ul><div style="font-size:12px;margin-top:6px;color:var(--ink-soft)">Corriger les cellules en face de l\'image de la page (chaque correction est tracée), ou corriger le fichier et le redéposer. Rien n\'est enregistré tant qu\'un refus subsiste.</div></div>';
  var periodeHTML = L.periode
    ? '<div style="font-size:12px">Période lue dans le document : <b>' + esc(relPeriodeLbl(L.periode)) + '</b></div>'
    : '<div style="font-size:12px">Le mois n\'est pas écrit dans le document : le choisir plus haut, « Mois du relevé ».</div>';
  var totaux = L.totaux || {};
  var totHTML = '<div style="display:flex;gap:18px;flex-wrap:wrap;font-size:12px;margin:8px 0">' +
    (typeof totaux.commissions === 'number' ? '<span>Total commissions du relevé : <b style="font-family:var(--FM)">' + relMad(totaux.commissions) + '</b> (Σ lignes ' + relMad(totaux.commissions_lignes) + (totaux.commissions_ecartees ? ', frais écartés ' + relMad(totaux.commissions_ecartees) : '') + ')</span>' : '') +
    (typeof totaux.encours === 'number' ? '<span>Encours total du document : <b style="font-family:var(--FM)">' + relMad(totaux.encours) + '</b> · ' + totaux.nombre + ' dossier(s) annoncé(s)</span>' : '') +
    (L.banque === 'BMCE Bank' ? '<span>Σ montants lus : <b style="font-family:var(--FM)">' + relMad(totaux.encours_lignes) + '</b></span>' : '') + '</div>';
  var ecartes = L.ecartes.length ? '<details style="margin-top:8px"><summary style="cursor:pointer;font-size:12px">' + L.ecartes.length + ' ligne(s) écartée(s), motif nommé</summary><ul style="font-size:12px;margin:4px 0 0 16px">' + L.ecartes.map(function (e) { return '<li>' + esc(e.texte) + ' — <i>' + esc(e.motif) + '</i></li>'; }).join('') + '</ul></details>' : '<div style="font-size:12px;color:var(--ink-muted)">0 ligne écartée.</div>';
  var pagesHTML = (st.pages || []).map(function (p, pi) {
    var lignesPage = []; L.lignes.forEach(function (l, idx) { if (l.page === p.numero) lignesPage.push({ l: l, idx: idx }); });
    if (!lignesPage.length) return '';
    var img = st.images[pi] ? '<img src="' + st.images[pi] + '" alt="page ' + p.numero + ' du relevé" style="width:100%;border:1px solid var(--line);border-radius:4px">' : '<div style="font-size:12px;color:var(--ink-muted)">Image de la page non disponible.</div>';
    var tbl = '<div class="tw"><table style="font-size:12px"><thead><tr><th>Type</th><th>Référence</th><th>Bénéficiaire</th><th>Marché</th><th>Délivrance</th><th>Montant</th><th>Commission</th></tr></thead><tbody>' + lignesPage.map(function (x) { return relevesLigneEditableHTML(x.l, x.idx); }).join('') + '</tbody></table></div>';
    return '<div style="margin-top:12px"><div style="font-size:12px;font-weight:600;margin-bottom:4px">Page ' + p.numero + ' — ' + lignesPage.length + ' ligne(s)</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:12px;align-items:start">' + img + tbl + '</div></div>';
  }).join('');
  var corr = st.corrections.length ? '<div style="font-size:12px;margin-top:8px" data-releves="corrections">' + st.corrections.length + ' correction(s) humaine(s), tracée(s) à l\'import : ' + st.corrections.map(function (c) { return esc(c.champ) + ' de la ligne ' + (c.index + 1) + ' → ' + esc(String(c.valeur)); }).join(' ; ') + '</div>' : '';
  var bouton = '<div style="margin-top:12px;font-size:12px;color:var(--ink-muted)">Vérifier les lignes, puis « Comparer » en haut de l\'écran. Le serveur relit le document et rejoue les contrôles avant de comparer avec nos cautions ' + esc(L.banque) + '.</div>';
  return '<div class="card" data-releves="apercu"><div class="sh"><div class="st">Aperçu — ' + esc(L.banque) + (st.fichier ? ' · ' + esc(st.fichier.name) : '') + '</div></div>' + refusHTML + '<div style="margin-top:8px">' + periodeHTML + '</div>' + totHTML + ecartes + pagesHTML + corr + bouton + '</div>';
}
function relevesLigneEditableHTML(l, idx) {
  function cell(champ, val, aff) { return '<td contenteditable="true" spellcheck="false" data-idx="' + idx + '" data-champ="' + champ + '" onblur="relevesCorriger(this)" title="Cliquer pour corriger (tracé)" style="min-width:60px">' + (val === null || val === undefined ? '<span style="color:var(--ink-muted);font-style:italic">non lu</span>' : esc(aff !== undefined ? aff : val)) + '</td>'; }
  return '<tr>' + cell('type', l.type, RELEVES_TYPES_LBL[l.type] ? l.type : l.type) + cell('reference', l.reference) + cell('beneficiaire', l.beneficiaire) + cell('marche', l.marche) + cell('date_delivrance', l.date_delivrance, l.date_delivrance ? fdat(l.date_delivrance) : null) + cell('montant', l.montant, l.montant !== null ? relMad(l.montant) + (l.montant_deduit ? ' (déduit)' : '') : null) + cell('commission', l.commission, l.commission !== null ? relMad(l.commission) : null) + '</tr>';
}
/* Cellule corrigée : on enregistre la correction (index, champ, valeur) et on rejoue lecture + corrections. */
function relevesCorriger(td) {
  var st = relState(); if (!st.lecture || !st.pages) return;
  var idx = parseInt(td.getAttribute('data-idx'), 10), champ = td.getAttribute('data-champ');
  var brut = String(td.textContent || '').trim();
  var valeur = brut;
  if (champ === 'montant' || champ === 'commission') { valeur = brut.replace(/\s|MAD|\(déduit\)/g, ''); valeur = valeur === '' || /^non/i.test(brut) ? null : valeur.replace(/\./g, '').replace(',', '.'); if (valeur !== null) { valeur = Number(valeur); if (!isFinite(valeur)) { toast('Montant illisible : « ' + brut + ' »', false); render(); return; } } }
  else if (champ === 'date_delivrance') { var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(brut); valeur = m ? (m[3] + '-' + m[2] + '-' + m[1]) : (/^\d{4}-\d{2}-\d{2}$/.test(brut) ? brut : null); if (brut && !valeur) { toast('Date illisible : « ' + brut + ' » (JJ/MM/AAAA)', false); render(); return; } }
  else if (/^non lu$/i.test(brut) || brut === '') valeur = null;
  st.corrections = st.corrections.filter(function (c) { return !(c.index === idx && c.champ === champ); });
  st.corrections.push({ index: idx, champ: champ, valeur: valeur });
  st.lecture = MPReleves.lire(st.banque, st.pages);
  MPReleves.appliquerCorrections(st.lecture, st.corrections, (S._user && S._user.email) || null);
  render();
}

/* ---------- Import ---------- */
function relevesImporter() {
  var st = relState(); if (!st.lecture || !st.pages) return;
  var periode = st.lecture.periode || st.periode_saisie || (document.getElementById('rel-periode') || {}).value || '';
  if (!st.lecture.periode && !MPReleves.periodeValide(periode)) { toast('Choisir le mois du relevé : il n\'est pas écrit dans le document', false); return; }
  var btn = document.querySelector('[data-releves="importer"]'); if (btn) { btn.disabled = true; btn.textContent = 'Comparaison…'; }
  apiFetch('/api/releves-banque', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ banque: st.banque, periode: periode, nom_original: st.fichier && st.fichier.name, content_type: 'application/pdf', data_base64: st.b64, pages: st.pages, corrections: st.corrections }) })
    .then(function (r) {
      st.resultat = r.releve; st.voir = null; st.erreur_voir = null; st.periode_saisie = ''; st.lecture = null; st.pages = null; st.images = []; st.b64 = null; st.corrections = []; st.fichier = null;
      return apiFetch('/api/releves-banque').then(function (liste) { S.releves = liste || []; S._relevesErreur = false; }).catch(function () { S._relevesErreur = true; });
    })
    .then(function () { return apiList('cautions').then(function (cs) { S.cautions = cs; }).catch(function () {}); })
    .then(function () { toast('Relevé comparé'); render(); })
    .catch(function (e) {
      // apiFetch rejette avec « HTTP <code>: <corps> » : on relit le corps JSON pour nommer le refus.
      var body = null, m = /^HTTP (\d+): ([\s\S]*)$/.exec((e && e.message) || '');
      if (m) { try { body = JSON.parse(m[2]); } catch (x) { body = null; } }
      if (body && body.refus && st.lecture) { st.lecture.controle = { ok: false, refus: body.refus }; toast('Refusé : ' + body.code, false); }
      else toast('Import refusé : ' + (e && e.message ? e.message : 'erreur'), false);
      render();
    });
}

/* ---------- Résultat : les quatre constats (MPReleves.quatreResultats), puis ce qui n'est pas tranché ---------- */
function relevesNumero(f, l) {
  var n = f ? (f.referenceBanque || f.num) : (l && l.reference);
  var alias = f && f.referenceBanque && f.num && MPReleves.normaliserRef(f.num) !== MPReleves.normaliserRef(f.referenceBanque) ? f.num : null;
  var type = f ? (TC[f.type] || (f.type === 'provisoire' ? 'Caution provisoire' : f.type)) : (l && (RELEVES_TYPES_LBL[l.type] || l.type));
  return (n ? '<b class="rcm-num">' + esc(n) + '</b>' : relTxt(null, 'numéro non lu')) + (alias ? ' <span class="rcm-pt rcm-dim">(' + esc(alias) + ')</span>' : '') + (type ? '<br><span class="rcm-pt rcm-dim">' + esc(type) + '</span>' : '');
}
function relevesMarche(f) {
  if (!f) return relTxt(null, 'marché non renseigné');
  var m = f.marcheId ? (S.marches || []).filter(function (x) { return x.id === f.marcheId; })[0] : null, t = m && (m.titre || m.objet);
  return relTxt(f.marche_ref || (m && m.ref), 'marché non renseigné') + (t ? ' — ' + esc(t) : '');
}
function relevesDate(d) { return d ? '<span class="rcm-num">' + fdat(d) + '</span>' : relTxt(null, 'non renseignée'); }
function relevesArgent(n, repli) { return typeof n === 'number' && isFinite(n) ? '<span class="rcm-num">' + relMad(n) + '</span>' : relTxt(null, repli || 'non renseigné'); }
function relevesStatut(f) { return esc((SMC[f.statut] || { l: f.statut || 'état non renseigné' }).l); }
function relevesLigneTxt(l) {
  return [l.beneficiaire ? esc(l.beneficiaire) : relTxt(null, 'bénéficiaire non lu'), l.marche ? 'marché ' + esc(l.marche) + (l.avenant ? ' (avenant n° ' + esc(l.avenant) + ')' : '') : relTxt(null, 'marché non lu'),
    l.date_echeance ? 'remise le ' + fdat(l.date_echeance) + (l.heure_echeance ? ' à ' + esc(l.heure_echeance) : '') : '', l.date_delivrance ? 'émise le ' + fdat(l.date_delivrance) : relTxt(null, 'date non lue'), relevesArgent(l.montant, 'montant non porté') + (l.montant_deduit ? ' (déduit de la commission)' : ''),
    typeof l.commission === 'number' ? 'commission ' + relevesArgent(l.commission) : ''].filter(function (x) { return x; }).join(' · ');
}
function relevesResultatHTML(doc) {
  var rp = doc.rapprochement || {}, q = MPReleves.quatreResultats(rp), enc = rp.encours || {}, mois = relPeriodeLbl(doc.periode), h = '', n;
  /* 1. Libérées chez nous, encore au relevé. Sans commission portée par le relevé, on ne dit pas qu'elles coûtent. */
  n = q.liberees.length;
  if (n) {
    var coute = q.commission_a_tort > 0;
    h += '<section class="rcm-carte rcm-coute" data-releves="groupe-b"><div class="rcm-tete"><div><h3>' + (coute ? rcmN(n, 'caution libérée coûte encore une commission', 'cautions libérées coûtent encore une commission') : rcmN(n, 'caution libérée figure encore sur le relevé', 'cautions libérées figurent encore sur le relevé')) + '</h3><p class="rcm-dim">' +
      (n > 1 ? 'Libérées' : 'Libérée') + ' chez nous, toujours ' + (coute ? (n > 1 ? 'facturées' : 'facturée') + ' par ' : (n > 1 ? 'présentes' : 'présente') + ' chez ') + esc(doc.banque) + ' en ' + esc(mois) + '.' +
      (q.liberees_sans_commission ? ' ' + (q.liberees_sans_commission === n ? 'Ce relevé ne porte pas la commission.' : 'Pour ' + q.liberees_sans_commission + ', le relevé ne porte pas la commission : non comptée dans le total.') : '') + '</p></div>' + (coute ? '<div class="rcm-total rcm-num">' + relMad(q.commission_a_tort) + ' MAD ce mois</div>' : '') + '</div>' +
      rcmTable(['Numéro', 'Marché', 'Libérée le', 'Depuis', '>Montant garanti', '>Commission du mois'], q.liberees.map(function (x) {
        var md = x.mois_depuis_liberation;
        return '<tr>' + rcmTd('Numéro', relevesNumero(x.fiche, x.ligne)) + rcmTd('Marché', relevesMarche(x.fiche)) + rcmTd('Libérée le', relevesDate(x.date_liberation)) +
          rcmTd('Depuis', typeof md === 'number' ? (md > 0 ? '<span class="rcm-et re">' + md + ' mois</span>' : '<span class="rcm-et">Moins d\'un mois</span>') : relTxt(null, 'non calculé')) + rcmTd('Montant garanti', relevesArgent(x.fiche && x.fiche.montant), 'd') + rcmTd('Commission', x.commission === null ? relTxt(null, 'non portée') : '<b>' + relevesArgent(x.commission) + '</b>', 'd') + '</tr>';
      })) + '</section>';
  } else h += rcmCarte('b', 'Aucune caution libérée sur ce relevé', '<p class="rcm-dim">' + esc(doc.banque) + ' ne porte plus rien de libéré chez nous en ' + esc(mois) + '.</p>');
  /* 2. Actives chez nous, absentes du relevé. */
  n = q.absentes.length;
  h += n ? rcmCarte('c', rcmN(n, 'caution active chez nous, absente du relevé', 'cautions actives chez nous, absentes du relevé'), rcmTable(['Numéro', 'Marché', 'État chez nous', '>Montant garanti'], q.absentes.map(function (x) {
    return '<tr>' + rcmTd('Numéro', relevesNumero(x.fiche)) + rcmTd('Marché', relevesMarche(x.fiche)) + rcmTd('État', relevesStatut(x.fiche)) + rcmTd('Montant', relevesArgent(x.fiche.montant), 'd') + '</tr>';
  }))) : rcmCarte('c', 'Aucune caution active absente du relevé', '');
  /* 3. Montant ou date différents : une ligne par écart, les deux valeurs. */
  n = q.differents.length;
  if (n) {
    var ld = [];
    q.differents.forEach(function (x) { x.ecarts.forEach(function (e) {
      var date = e.champ === 'date', v = function (y) { return date ? relevesDate(y) : relevesArgent(y); };
      ld.push('<tr>' + rcmTd('Numéro', relevesNumero(x.fiche, x.ligne)) + rcmTd('Diffère', date ? 'Date d\'émission' : 'Montant') + rcmTd('Sur le relevé', v(e.releve)) + rcmTd('Chez nous', v(e.fiche)) + '</tr>');
    }); });
    h += rcmCarte('differents', rcmN(n, 'caution avec un montant ou une date différents', 'cautions avec un montant ou une date différents'), rcmTable(['Numéro', 'Ce qui diffère', 'Sur le relevé', 'Chez nous'], ld));
  }
  /* 4. Ce que le contrôle ne tranche pas : chaque ligne porte sa raison et ce qu'il y a à faire. */
  var nt = [];
  function ntr(x, cls, tag, pourquoi, faire) { nt.push('<tr>' + rcmTd('Relevé', relevesNumero(null, x.ligne)) + rcmTd('Pourquoi', '<span class="rcm-et ' + cls + '">' + tag + '</span> ' + pourquoi + '<br><span class="rcm-pt rcm-dim">' + relevesLigneTxt(x.ligne) + '</span>') + rcmTd('À faire', faire) + '</tr>'); }
  q.inconnus.forEach(function (x) {
    var i = (rp.inconnues || []).indexOf(x), t = x.ligne.type, hors = t === 'TRANSIT' || t === 'DIVERS';
    if (hors) { ntr(x, '', 'Hors marchés', 'Pas de fiche chez nous, par nature.', 'Rien'); return; }
    ntr(x, 'al', 'Numéro inconnu', 'Aucune caution ne porte ce numéro.', 'Vérifier avec l\'organisme' + (t === 'CD' || t === 'RG' ? '<br><button class="rcm-btn sm" data-releves="creer-fiche" onclick="relevesCreerFiche(\'' + esc(doc.id) + '\',' + i + ')">Créer la fiche</button>' : (t === 'CP' ? '<br><button class="rcm-btn sm" data-releves="creer-ao" onclick="relevesCreerAO(\'' + esc(doc.id) + '\',' + i + ')">Créer l\'AO et sa caution provisoire</button>' : '')));
  });
  q.doublons.forEach(function (x) { ntr(x, 'al', 'En double', 'Ce numéro figure plusieurs fois sur le relevé.', 'Vérifier avec l\'organisme'); });
  q.a_confirmer.forEach(function (x) { var f = x.fiche || {}, num = f.referenceBanque || f.num; ntr(x, 'al', 'À confirmer', 'Numéro différent ; même bénéficiaire et même montant que ' + (num ? '<b>' + esc(num) + '</b>' : 'une de nos cautions, sans numéro') + ' (' + relevesMarche(f) + ', ' + relevesStatut(f) + ').', 'Comparer les deux numéros'); });
  q.mainlevee.forEach(function (x) { ntr(x, '', 'Mainlevée en cours', (x.date_mainlevee ? 'Demandée le ' + fdat(x.date_mainlevee) : 'Date de demande non renseignée') + ', pas encore levée.', 'Rien ce mois'); });
  if (nt.length) h += rcmCarte('inconnues', rcmN(nt.length, 'ligne que le contrôle ne tranche pas', 'lignes que le contrôle ne tranche pas'), rcmTable(['Sur le relevé', 'Pourquoi', 'À faire'], nt));
  /* 5. D'accord, replié ; ce qui n'a pas pu être comparé est dit ligne par ligne. */
  n = q.accord.length;
  var partiel = q.accord.filter(function (x) { return (x.non_comparable || []).length; }).length;
  h += '<details class="rcm-carte" data-releves="groupe-a"><summary>' + (n ? rcmN(n, 'caution d\'accord', 'cautions d\'accord') + (partiel ? ', dont ' + partiel + ' sans montant ou date à comparer' : ' : numéro, montant et date') : 'Aucune caution d\'accord') + '</summary>' + (n ? rcmTable(['Numéro', 'Marché', '>Montant garanti', 'Comparé'], q.accord.map(function (x) {
    var nc = x.non_comparable || [];
    return '<tr>' + rcmTd('Numéro', relevesNumero(x.fiche, x.ligne)) + rcmTd('Marché', relevesMarche(x.fiche)) + rcmTd('Montant', relevesArgent(x.fiche && x.fiche.montant), 'd') + rcmTd('Comparé', nc.length ? esc(nc.join(' ; ')) : 'Numéro, montant et date') + '</tr>';
  })) : '') + '</details>';
  /* Le compte boucle : chaque ligne du relevé est dans un groupe et un seul ; sinon on le dit. */
  var ec = doc.ecartes || [], lus = doc.lignes ? doc.lignes.length : q.lignes, p = [];
  if (q.liberees.length) p.push(rcmN(q.liberees.length, 'libérée', 'libérées'));
  if (q.differents.length) p.push(rcmN(q.differents.length, 'différente', 'différentes'));
  if (nt.length) p.push(rcmN(nt.length, 'non tranchée', 'non tranchées'));
  p.push(n + ' d\'accord'); if (ec.length) p.push(rcmN(ec.length, 'écartée', 'écartées'));
  h += '<p class="rcm-pt rcm-dim" data-releves="compte" style="margin-top:10px">Relevé : ' + rcmN(lus + ec.length, 'ligne', 'lignes') + ' = ' + p.join(' + ') + '.' + (lus !== q.lignes ? ' <b>Le compte ne boucle pas : ' + rcmN(lus, 'ligne lue', 'lignes lues') + ', ' + q.lignes + ' classées.</b>' : '') +
    (doc.importe_le ? ' Déposé le ' + fdat(doc.importe_le) + (doc.importe_par ? ' par ' + esc(doc.importe_par) : '') + ', comparé avec l\'état des cautions à cette date.' : '') + (doc.corrections && doc.corrections.length ? ' ' + rcmN(doc.corrections.length, 'correction saisie', 'corrections saisies') + ' à la main.' : '') + '</p>';
  if (ec.length) h += '<details class="rcm-carte" data-releves="ecartes"><summary>' + rcmN(ec.length, 'ligne écartée, et pourquoi', 'lignes écartées, et pourquoi') + '</summary>' + rcmTable(['Ligne du relevé', 'Motif'], ec.map(function (e) { return '<tr>' + rcmTd('Ligne', esc(e.texte)) + rcmTd('Motif', esc(e.motif)) + '</tr>'; })) + '</details>';
  if (typeof enc.mp === 'number') h += '<details class="rcm-carte" data-releves="encours"><summary>Encours : le relevé et chez nous</summary>' + rcmTable(['Ce qui est compté', '>MAD'], [['Encours du relevé' + (enc.lignes_sans_montant ? ' (' + rcmN(enc.lignes_sans_montant, 'ligne', 'lignes') + ' sans montant)' : ''), enc.banque], ['Encours actif chez nous', enc.mp], ['Écart', enc.ecart]].concat((enc.explication || []).map(function (x) { return [x.signe + ' ' + String(x.libelle).replace(/\s*\([abc]\)\s*/g, ' ').trim(), x.montant]; })).concat([['Reste inexpliqué', enc.reste]]).map(function (x) { return '<tr>' + rcmTd('Compté', esc(x[0])) + rcmTd('MAD', relevesArgent(x[1]), 'd') + '</tr>'; })) + '</details>';
  return '<div data-releves="resultat"><h3 style="margin-top:18px">' + esc(doc.banque) + ', ' + esc(mois) + '</h3>' + h + '</div>';
}
/* À l'ouverture : le mois le plus récent, sans geste. Ne redessine jamais un autre écran ni une saisie en cours. */
function relevesOuvrirDernier() {
  var r = (S.releves || []).slice().sort(function (a, b) { var pa = a.periode || '', pb = b.periode || ''; if (pa !== pb) return pa < pb ? 1 : -1; return ((b.quatre || {}).commission_a_tort || 0) - ((a.quatre || {}).commission_a_tort || 0); })[0];
  if (r) relevesVoir(r.id, true);
}
function relevesVoir(id, auto) {
  var st = relState();
  function fin() { if (!auto) render(); else if (S.page === 'releves' && !st.lecture && !st.lecture_en_cours && !st.banque && !st.periode_saisie) render(); }
  apiFetch('/api/releves-banque?id=' + encodeURIComponent(id)).then(function (doc) {
    if (!doc || !doc.rapprochement) throw new Error('réponse sans contenu');
    if (auto && (st.resultat || st.voir)) return;
    st.voir = doc; st.resultat = null; st.erreur_voir = null; fin();
    if (!auto) { var el = document.getElementById('rel-resultat'); if (el && el.scrollIntoView) el.scrollIntoView(); }
  }).catch(function (e) { st.erreur_voir = 'Le relevé n\'a pas pu être ouvert : ' + (e && e.message ? e.message : 'erreur') + '.'; fin(); });
}


/* « Créer la fiche » depuis une ligne du relevé sans fiche : ouvre le formulaire caution
   pré-rempli (référence complète, alias = référence, type, montant, date, banque) ; le
   marché reste à choisir par l'utilisateur. */
function relevesCreerFiche(releveId, i) {
  var st = relState();
  var doc = (st.resultat && st.resultat.id === releveId) ? st.resultat : ((st.voir && st.voir.id === releveId) ? st.voir : null);
  var x = doc && doc.rapprochement && doc.rapprochement.inconnues && doc.rapprochement.inconnues[i]; if (!x) return;
  var l = x.ligne;
  newCaution();
  setTimeout(function () {
    var set = function (id, val) { var el = document.getElementById(id); if (el && val !== null && val !== undefined) el.value = val; };
    set('cref', l.reference); set('cnum', l.reference); set('cmnt', l.montant); set('cdem', l.date_delivrance);
    set('ctype', l.type === 'RG' ? 'retenue_garantie' : 'bonne_execution');
    var sel = document.getElementById('c_banque'); if (sel) { sel.value = doc.banque; if (sel.value !== doc.banque) { sel.value = '__OTHER__'; set('c_banque_autre', doc.banque); } }
  }, 0);
}

/* « Créer l'AO et sa caution provisoire » depuis une provisoire du relevé sans fiche : ouvre
   le formulaire d'appel d'offres pré-rempli (référence AO lue dans la colonne marché, maître
   d'ouvrage = bénéficiaire, date et heure de remise = échéance lue, caution provisoire : n°,
   montant, date, banque). L'objet reste à saisir : la banque ne l'écrit pas. */
function relevesCreerAO(releveId, i) {
  var st = relState();
  var doc = (st.resultat && st.resultat.id === releveId) ? st.resultat : ((st.voir && st.voir.id === releveId) ? st.voir : null);
  var x = doc && doc.rapprochement && doc.rapprochement.inconnues && doc.rapprochement.inconnues[i]; if (!x) return;
  var l = x.ligne;
  newAO();
  setTimeout(function () {
    var set = function (id, val) { var el = document.getElementById(id); if (el && val !== null && val !== undefined && val !== '') el.value = val; };
    var refAO = (l.marche || '').replace(/\s*lot\s*\d+\s*$/i, '').trim();
    set('aref', refAO); set('amo', l.beneficiaire); set('adlim', l.date_echeance); set('adlimh', l.heure_echeance);
    set('cp_num', l.reference); set('cp_montant', l.montant); set('cp_emission', l.date_delivrance); set('cp_statut', 'active');
    if (typeof showCPForm === 'function' && document.getElementById('cp-form')) showCPForm(); /* la provisoire pré-remplie se montre, elle ne reste pas repliée */
    if (l.lot) set('anotes', 'Lot ' + l.lot + ' (lu sur la liste ' + doc.banque + ')');
    var sel = document.getElementById('cp_banque'); if (sel) { sel.value = doc.banque; if (sel.value !== doc.banque) { sel.value = '__OTHER__'; set('cp_banque_autre', doc.banque); } }
    var obj = document.getElementById('aobjet'); if (obj) { obj.focus(); }
    toast('Appel d\'offres pré-rempli depuis le relevé : saisir l\'objet, puis Enregistrer');
  }, 0);
}

/* ---------- Écran Cautions : « vue en banque <période> » / absence sur deux relevés ---------- */
function vueBanqueHTML(c) {
  if (typeof MPReleves === 'undefined' || !c || !c.banque) return '';
  if (!MPCaution.isBlocked(c)) return '';
  var rel = (S.releves || []).filter(function (r) { return r.banque === c.banque; });
  if (!rel.length) return '';
  var sig = MPReleves.signalAbsence(c, rel);
  if (sig) return '<div style="font-size:12px;color:var(--terra);margin-top:2px" data-vue-banque="absente" title="Relevés importés de ' + esc(c.banque) + '">' + esc(sig) + '</div>';
  var v = c.derniere_vue_banque;
  if (v && v.periode) return '<div style="font-size:12px;color:var(--ink-muted);margin-top:2px" data-vue-banque="vue">vue en banque ' + esc(relPeriodeLbl(v.periode)) + '</div>';
  return '<div style="font-size:12px;color:var(--ink-muted);margin-top:2px" data-vue-banque="jamais">jamais vue sur un relevé importé</div>';
}
