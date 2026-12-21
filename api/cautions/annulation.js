/* =========================================================================
 * cautions/annulation.js — POST /api/caution-annulation (décision 011 du 21/12/2026, par délégation du directeur).
 *
 * Une caution ne se SUPPRIME plus en un clic : elle s'ANNULE, avec un motif obligatoire, et part dans une ARCHIVE restaurable
 * (conteneur mp_cautions_annulees, partition marcheId) qui garde la fiche entière, qui a annulé et quand. La fiche quitte mp_cautions :
 * aucun lecteur existant (écrans, cockpit, relance, lecture directe de l'ERP) n'a de drapeau à connaître, et aucune caution existante
 * n'est modifiée par ce lot.
 * Ordre STRICT : (1) archive écrite, (2) décomptes détachés (caution_rg_id) et notés dans l'archive, (3) fiche retirée de mp_cautions.
 * Un échec après (1) laisse la fiche en place ET une archive « annulation_incomplete » : rien n'est perdu.
 *  - annuler  { cautionId, marcheId, motif }
 *  - retablir { archiveId, marcheId }   : la fiche revient telle qu'elle était, tracée ; les décomptes détachés sont rattachés s'ils sont restés libres.
 *  - lister   { }                        : archives encore annulées (pour l'écran, après maquette).
 * Testable sans serveur : traiter(req, deps) avec deps = { db, user, now, apresChangement(marcheId) }.
 * ========================================================================= */
'use strict';

const MPMainlevee = require('../pv-mainlevee.js');

const C_CAUTIONS = 'mp_cautions', C_ARCHIVE = 'mp_cautions_annulees', C_PAIEMENTS = 'mp_paiements';
const MOTIF_MIN = 5;

function rep(status, body) { return { status: status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: body }; }
function motifValide(m) { return typeof m === 'string' && m.trim().length >= MOTIF_MIN; }
function sansSysteme(doc) { const o = {}; Object.keys(doc || {}).forEach((k) => { if (k.charAt(0) !== '_') o[k] = doc[k]; }); return o; }
function libelle(c) { return String((c && (c.referenceBanque || c.num)) || 'non renseigné'); }

async function traiter(req, deps) {
  deps = deps || {};
  if (!MPMainlevee.principalAutorise(deps.user)) return rep(401, { error: 'Authentification requise' });
  if (String((req && req.method) || 'GET').toUpperCase() !== 'POST') return rep(405, { error: 'Method not allowed (use POST)' });
  const body = (req && req.body) || {};
  const action = String(body.action || '').trim();
  if (['annuler', 'retablir', 'lister'].indexOf(action) < 0) return rep(400, { error: 'action inconnue (annuler | retablir | lister)' });
  const db = deps.db, nowMs = typeof deps.now === 'number' ? deps.now : Date.now();
  const le = new Date(nowMs).toISOString(), par = deps.user.userDetails || null;
  if (deps.preparer) await deps.preparer();
  const archC = db.container(C_ARCHIVE), cauC = db.container(C_CAUTIONS);

  if (action === 'lister') {
    let docs = [];
    try { docs = (await archC.items.query("SELECT * FROM c WHERE c.statut = 'annulee'").fetchAll()).resources; } catch (e) { return rep(200, { ok: true, annulees: [], illisible: String(e.message).slice(0, 120) }); }
    return rep(200, { ok: true, annulees: docs.map((a) => ({ archiveId: a.id, marcheId: a.marcheId, caution: libelle(a.caution), type: a.caution && a.caution.type, banque: a.caution && a.caution.banque, montant: a.caution && a.caution.montant, motif: a.motif, annulee_par: a.annulee_par, annulee_le: a.annulee_le })) });
  }

  const marcheId = String(body.marcheId || '').trim();
  if (!marcheId) return rep(400, { error: 'Manquant : marcheId' });

  if (action === 'annuler') {
    const cautionId = String(body.cautionId || '').trim();
    if (!cautionId) return rep(400, { error: 'Manquant : cautionId' });
    if (!motifValide(body.motif)) return rep(400, { error: 'Motif d\'annulation obligatoire (texte libre, ' + MOTIF_MIN + ' caractères au moins)' });
    let caution = null;
    try { caution = (await cauC.item(cautionId, marcheId).read()).resource || null; } catch (e) { caution = null; }
    if (!caution) return rep(404, { error: 'Caution introuvable' });
    const archive = { id: 'ann_' + cautionId + '_' + nowMs.toString(36), type_doc: 'caution_annulee', marcheId: marcheId, cautionId: cautionId, caution: sansSysteme(caution),
      motif: String(body.motif).trim().slice(0, 500), annulee_par: par, annulee_le: le, statut: 'annulation_incomplete', paiements_detaches: [] };
    await archC.items.upsert(archive);                                             // (1) l'archive d'abord
    let paiements = [];
    try { paiements = (await db.container(C_PAIEMENTS).items.query({ query: 'SELECT * FROM c WHERE c.marcheId = @m', parameters: [{ name: '@m', value: marcheId }] }).fetchAll()).resources.filter((p) => String(p.caution_rg_id || '') === cautionId); } catch (e) { paiements = []; }
    for (const p of paiements) { p.caution_rg_id = null; await db.container(C_PAIEMENTS).items.upsert(p); archive.paiements_detaches.push(String(p.id)); }   // (2)
    await cauC.item(cautionId, marcheId).delete();                                 // (3) la fiche quitte mp_cautions
    archive.statut = 'annulee';
    await archC.items.upsert(archive);
    let marcheStatut = null;
    if (deps.apresChangement) { try { marcheStatut = await deps.apresChangement(marcheId); } catch (e) { marcheStatut = null; } }
    return rep(200, { ok: true, caution: libelle(caution), archiveId: archive.id, annulee_le: le, paiements_detaches: archive.paiements_detaches.length, marche_statut: marcheStatut });
  }

  // retablir
  const archiveId = String(body.archiveId || '').trim();
  if (!archiveId) return rep(400, { error: 'Manquant : archiveId' });
  let a = null;
  try { a = (await archC.item(archiveId, marcheId).read()).resource || null; } catch (e) { a = null; }
  if (!a || !a.caution) return rep(404, { error: 'Archive introuvable' });
  if (a.statut === 'retablie') return rep(409, { error: 'Cette caution a déjà été rétablie' });
  let existante = null;
  try { existante = (await cauC.item(a.cautionId, marcheId).read()).resource || null; } catch (e) { existante = null; }
  if (existante && a.statut !== 'annulation_incomplete') return rep(409, { error: 'Une caution porte déjà cet identifiant : rétablissement refusé' });
  if (!existante) {
    const fiche = Object.assign({}, a.caution);
    fiche.retablissements = (Array.isArray(fiche.retablissements) ? fiche.retablissements : []).concat([{ annulee_le: a.annulee_le, annulee_par: a.annulee_par, motif: a.motif, retablie_le: le, retablie_par: par }]);
    await cauC.items.upsert(fiche);
  }
  let rattaches = 0;
  for (const pid of (a.paiements_detaches || [])) {
    try { const p = (await db.container(C_PAIEMENTS).item(pid, marcheId).read()).resource; if (p && !p.caution_rg_id) { p.caution_rg_id = a.cautionId; await db.container(C_PAIEMENTS).items.upsert(p); rattaches++; } } catch (e) { /* décompte disparu ou repris : laissé tel quel */ }
  }
  a.statut = 'retablie'; a.retablie_par = par; a.retablie_le = le;
  await archC.items.upsert(a);
  let marcheStatut = null;
  if (deps.apresChangement) { try { marcheStatut = await deps.apresChangement(marcheId); } catch (e) { marcheStatut = null; } }
  return rep(200, { ok: true, caution: libelle(a.caution), retablie_le: le, paiements_rattaches: rattaches, marche_statut: marcheStatut });
}

module.exports = { traiter, motifValide, MOTIF_MIN, C_ARCHIVE };
