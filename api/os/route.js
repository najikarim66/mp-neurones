/* =========================================================================
 * os/route.js — POST /api/ordre-service (lot « ordre de service », boîte MP message 005 du 21/12/2026).
 *
 * Actions :
 *  - lire      { marcheId, nom_original, content_type, data_base64 } : lit le fichier PAGE PAR PAGE (PDF : pdf-lib, une page = un
 *               appel au même service que les actes, cache par empreinte), assemble les documents (lettre de notification + ordre
 *               de service dans un même fichier), vérifie la cohérence de la référence avec la fiche, puis — seulement si une
 *               proposition existe — classe le fichier (Blob, conteneur des PV) et pose la PROPOSITION sur la fiche
 *               (marche.os_pieces[], statut « propose »). Refus (autre marché, référence non lue, date illisible, pas d'OS) :
 *               RIEN n'est écrit, la raison est rendue.
 *  - confirmer { marcheId, pieceId, saisie } : valeurs confirmées ou corrigées à l'écran → date de commencement (origine écrite,
 *               trace), date de notification, recalcul de la date de fin ; la pièce passe « confirme ».
 * Règles pures : api/ordre-service.js (MPOS, copie de public/). Testable sans serveur : traiter(req, deps).
 * deps = { db, user, now, hash(buf), blob:{ upload(nom, buf, contentType) }, pdf:{ nombrePages(buf), extrairePages(buf, [n]) },
 *          lirePage(buf, contentType, numeroPage) → lecture d'une page, avenantsDelaiSup(db, marcheId) }
 * ========================================================================= */
'use strict';

const MPMainlevee = require('../pv-mainlevee.js');
const MPOS = require('../ordre-service.js');

const TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const MAX_OCTETS = 20 * 1024 * 1024;
const MAX_PAGES = 8;

function rep(status, body) { return { status: status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: body }; }

async function traiter(req, deps) {
  deps = deps || {};
  if (!MPMainlevee.principalAutorise(deps.user)) return rep(401, { error: 'Authentification requise' });
  if (String((req && req.method) || 'GET').toUpperCase() !== 'POST') return rep(405, { error: 'Method not allowed (use POST)' });
  const body = (req && req.body) || {};
  const action = String(body.action || '').trim();
  /* cible (message 008) : la fiche qui reçoit l'ordre de service — un marché (défaut) ou un contrat rattaché (mp_contrats). Mêmes champs de dates. */
  const cible = String(body.cible || 'marche').trim();
  if (['marche', 'contrat'].indexOf(cible) < 0) return rep(400, { error: 'cible inconnue (marche | contrat)' });
  const marcheId = String(body.marcheId || body.contratId || '').trim();
  if (!marcheId) return rep(400, { error: cible === 'contrat' ? 'Manquant : contratId' : 'Manquant : marcheId' });
  if (['lire', 'confirmer'].indexOf(action) < 0) return rep(400, { error: 'action inconnue (lire | confirmer)' });
  const marchesC = deps.db.container(cible === 'contrat' ? 'mp_contrats' : 'mp_marches');
  let marche = null;
  try { marche = (await marchesC.item(marcheId, marcheId).read()).resource || null; } catch (e) { marche = null; }
  if (!marche) return rep(404, { error: cible === 'contrat' ? 'Contrat introuvable' : 'Marché introuvable' });
  const nowMs = typeof deps.now === 'number' ? deps.now : Date.now();
  const le = new Date(nowMs).toISOString(), par = deps.user.userDetails || null;

  if (action === 'confirmer') {
    const pieceId = String(body.pieceId || '').trim();
    const piece = (marche.os_pieces || []).filter((p) => p.id === pieceId)[0];
    if (!piece) return rep(404, { error: 'Pièce introuvable sur cette fiche' });
    const delaiSup = (cible === 'marche' && deps.avenantsDelaiSup) ? await deps.avenantsDelaiSup(deps.db, marcheId) : 0;
    const r = MPOS.confirmer(marche, piece, body.saisie || {}, par, le, delaiSup, nowMs);
    if (r.erreur) return rep(400, { error: r.erreur });
    await marchesC.items.upsert(r.marche);
    let cautions = [];
    /* Les cautions d'un contrat vivent sur son marché d'origine. */
    const idCautions = cible === 'contrat' ? String(marche.marche_id || '') : marcheId;
    try { cautions = idCautions ? (await deps.db.container('mp_cautions').items.query({ query: 'SELECT c.id, c.marcheId, c.type, c.statut FROM c WHERE c.marcheId = @m', parameters: [{ name: '@m', value: idCautions }] }).fetchAll()).resources : []; } catch (e) { cautions = []; }
    return rep(200, { ok: true, marche: r.marche.ref, date_commencement: r.marche.date_commencement || null, date_commencement_source: r.marche.date_commencement_source || null,
      date_notification: r.marche.date_notification || null, date_fin_calculee: r.marche.date_fin_calculee || null, dates: MPOS.datesDerivees(r.marche, cautions, delaiSup, nowMs) });
  }

  // lire
  const contentType = String(body.content_type || '').trim();
  const ext = TYPES[contentType];
  if (!ext) return rep(400, { error: 'content_type non autorisé (pdf, jpeg ou png)' });
  let buf; try { buf = Buffer.from(String(body.data_base64 || ''), 'base64'); } catch (e) { buf = null; }
  if (!buf || !buf.length) return rep(400, { error: 'Fichier vide ou base64 invalide' });
  if (buf.length > MAX_OCTETS) return rep(400, { error: 'Fichier trop volumineux (max 20 Mo)' });

  const pages = [];
  let nbPages = 1, pagesLues = 1, cache = 0, configure = true;
  if (ext === 'pdf') {
    try { nbPages = await deps.pdf.nombrePages(buf); } catch (e) { return rep(400, { error: 'PDF illisible : ' + String(e.message).slice(0, 120) }); }
    pagesLues = Math.min(nbPages, MAX_PAGES);
    for (let i = 1; i <= pagesLues; i++) {
      const pb = await deps.pdf.extrairePages(buf, [i]);
      const l = await deps.lirePage(pb, 'application/pdf', i);
      if (l && l.configure === false) { configure = false; break; }
      if (l && l.cache) cache++;
      pages.push(l);
    }
  } else {
    const l = await deps.lirePage(buf, contentType, 1);
    if (l && l.configure === false) configure = false; else { if (l && l.cache) cache++; pages.push(l); }
  }
  if (!configure) return rep(200, { ok: false, configure: false, refus: 'ocr_non_configure', raison: 'lecture non configurée côté serveur : saisir les dates à la main' });

  const ass = MPOS.assemblerDocuments(pages);
  const r = MPOS.proposer(ass.documents, marche);
  const resume = { pages: nbPages, pages_lues: pagesLues, pages_vierges: ass.pagesVierges, documents: ass.documents.map((d) => ({ type: d.type, pages: d.pages })), cache: cache };
  if (!r.proposition) return rep(200, Object.assign({ ok: false, refus: r.refus, raison: r.raison, reference_lue: r.reference_lue || null }, resume));

  // Proposition : classement du fichier PUIS inscription sur la fiche (jamais l'inverse).
  const hash = deps.hash(buf);
  const blobName = (cible === 'contrat' ? 'contrats/' : '') + marcheId + '/ordres-service/' + hash + '.' + ext;
  await deps.blob.upload(blobName, buf, contentType);
  const piece = {
    id: 'os_' + hash.slice(0, 16), statut: 'propose', type_os: r.proposition.type_os, lecture: r.proposition,
    piece: { blob: blobName, nom_original: String(body.nom_original || ('ordre-service.' + ext)).slice(0, 200), taille: buf.length, content_type: contentType, depose_le: le, depose_par: par },
    lu_le: le, lu_par: par, pages: nbPages
  };
  marche.os_pieces = (marche.os_pieces || []).filter((p) => p.id !== piece.id).concat([piece]);
  await marchesC.items.upsert(marche);
  return rep(200, Object.assign({ ok: true, piece: { id: piece.id, statut: piece.statut, type_os: piece.type_os, lecture: piece.lecture, nom_original: piece.piece.nom_original } }, resume));
}

module.exports = { traiter, TYPES, MAX_PAGES };
