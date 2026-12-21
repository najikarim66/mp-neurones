/* =========================================================================
 * erp/route.js — GET /api/marches-erp (boîte MP message 006, 21/12/2026) : les marchés et contrats de MP lus par l'ERP, par échange
 * entre serveurs, sur le modèle de /api/cockpit-synthese.
 * Garde ACTUELLE (en attendant la décision du directeur sur la garde définitive) : en-tête x-mp-relance-secret, la même clé que
 * /api/relance-hebdo et /api/cockpit-synthese ; sans fail-open ; refus = 401 SANS corps ni indice ; clé ni affichée ni journalisée.
 * Route anonyme au niveau SWA : l'en-tête EST la garde. LECTURE SEULE, aucune écriture.
 *   GET /api/marches-erp            → { lu_le, total, marches:[résumé…], illisibles:[] }   (en cours d'exécution : en_cours, suspendu)
 *   GET /api/marches-erp?id=<id>    → { lu_le, marche:{fiche}, illisibles:[] }              (404 si inconnu)
 * Testable sans serveur : traiter(req, deps) avec deps = { db, secretAttendu, now }.
 * ========================================================================= */
'use strict';

const MPMainlevee = require('../pv-mainlevee.js');
const E = require('./marches.js');

function enteteDe(req) { const h = (req && req.headers) || {}; return h['x-mp-relance-secret'] || h['X-MP-Relance-Secret'] || ''; }
function rep(status, body) { return { status: status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: body }; }
async function lire(fn) { try { return await fn(); } catch (e) { return { erreur: (e && e.code ? 'code ' + e.code : (e && e.name) || 'erreur') + (e && e.message ? ' : ' + String(e.message).slice(0, 120) : '') }; } }
function illisible(x) { return !!(x && !Array.isArray(x) && typeof x === 'object' && x.erreur); }

async function traiter(req, deps) {
  deps = deps || {};
  if (!MPMainlevee.enteteRelanceValide(enteteDe(req), deps.secretAttendu)) return { status: 401 };
  if (String((req && req.method) || 'GET').toUpperCase() !== 'GET') return rep(405, { erreur: 'GET seulement' });
  const nowMs = typeof deps.now === 'number' ? deps.now : Date.now();
  const luLe = new Date(nowMs).toISOString();
  const db = deps.db;
  const id = String((req && req.query && req.query.id) || '').trim();
  const illisibles = [];

  if (!id) {
    const marches = await lire(async () => (await db.container('mp_marches').items.query('SELECT * FROM c').fetchAll()).resources);
    if (illisible(marches)) { illisibles.push({ source: 'marches', raison: marches.erreur }); return rep(200, { lu_le: luLe, total: null, marches: [], illisibles }); }
    const l = E.liste(marches, nowMs);
    const corps = { lu_le: luLe, total: l.length, marches: l, illisibles };
    if (!E.formeListeValide(corps)) return rep(500, { erreur: 'liste hors forme' });
    return rep(200, corps);
  }

  let m = null;
  try { m = (await db.container('mp_marches').item(id, id).read()).resource || null; } catch (e) { m = null; }
  if (!m) return rep(404, { erreur: 'marché introuvable' });
  const [bordereau, avenants, cautions] = await Promise.all([
    lire(async () => { const r = (await db.container('mp_bordereau').items.query({ query: 'SELECT * FROM c WHERE c.marcheId = @m', parameters: [{ name: '@m', value: id }] }).fetchAll()).resources; return r[0] || null; }),
    lire(async () => (await db.container('mp_avenants').items.query({ query: 'SELECT c.numero, c.date_signature, c.objet, c.montant_ht, c.delai_supplementaire_jours, c.delai_garantie_mois FROM c WHERE c.marcheId = @m', parameters: [{ name: '@m', value: id }] }).fetchAll()).resources),
    lire(async () => (await db.container('mp_cautions').items.query({ query: 'SELECT c.id, c.marcheId, c.type, c.statut FROM c WHERE c.marcheId = @m', parameters: [{ name: '@m', value: id }] }).fetchAll()).resources)
  ]);
  if (illisible(bordereau)) illisibles.push({ source: 'bordereau', raison: bordereau.erreur });
  if (illisible(avenants)) illisibles.push({ source: 'avenants', raison: avenants.erreur });
  if (illisible(cautions)) illisibles.push({ source: 'cautions', raison: cautions.erreur });
  const fiche = E.ficheMarche(m, illisible(bordereau) ? null : bordereau, illisible(avenants) ? [] : avenants, illisible(cautions) ? [] : cautions, nowMs);
  /* Une source illisible n'est jamais affirmée « non détenue » : l'état est dit tel quel (§7). */
  if (illisible(bordereau)) { fiche.bordereau = { detenu: null, raison: 'source illisible : ' + bordereau.erreur }; fiche.non_renseigne = fiche.non_renseigne.filter((k) => k !== 'bordereau'); }
  if (illisible(avenants)) fiche.avenants = null;
  if (illisible(cautions)) fiche.cautions = null;
  const corps = { lu_le: luLe, marche: fiche, illisibles };
  if (!E.formeFicheValide(corps)) return rep(500, { erreur: 'fiche hors forme' });
  return rep(200, corps);
}

module.exports = { traiter, enteteDe };
